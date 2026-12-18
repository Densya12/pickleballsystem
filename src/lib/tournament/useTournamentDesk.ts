"use client";
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createClient} from '@/lib/supabase/client';
import {addToOutbox,emptyOutbox,loadOutbox,patchOutboxItem,removeFromOutbox,subscribeOutbox} from '@/lib/outbox/store';
import {replayOutbox,type OutboxItem} from '@/lib/outbox/rules';
import type {Json} from '@/lib/supabase/database.types';
import type {DeskMatch,DeskState} from './desk';
import {DeskCopy,type DeskPollResponse} from './deskPoll';
import {isError} from './errors';
function subscribeOnline(cb:()=>void){window.addEventListener('online',cb);window.addEventListener('offline',cb);return()=>{window.removeEventListener('online',cb);window.removeEventListener('offline',cb);};}
export function nextScoreRevision(match:DeskMatch,items:OutboxItem[]) {
 const last=items.filter(i=>i.args.match===match.id).at(-1);
 return last?Number(last.args.revision)+1:match.score_revision;
}
export function useTournamentDesk(initial:DeskState,userId:string){
 const db=useState(createClient)[0];
 const [state,setState]=useState<DeskState|null>(initial);
 const [busy,setBusy]=useState(false);
 const key=`t3:${userId}:${initial.id}`;
 const items=useSyncExternalStore(subscribeOutbox,()=>loadOutbox(key),emptyOutbox);
 const online=useSyncExternalStore(subscribeOnline,()=>navigator.onLine,()=>true);
 const running=useRef(false);
 const acceptedRevisions=useRef(new Map<string,number>());
 // Batch C (P1): poll with tournament_desk_poll. The copy sends the fingerprints it holds and gets back
 // only what changed (or "unchanged"). The score log comes only while a page that shows it is open.
 const copy=useState(()=>new DeskCopy(initial))[0];
 const auditWatchers=useRef(0);
 const poll=useCallback(async()=>{
  if(!navigator.onLine)return;
  const {data,error}=await db.rpc('tournament_desk_poll',{p_id:initial.id,p_known:copy.knownFor() as unknown as Json,p_audit:auditWatchers.current>0}).abortSignal(AbortSignal.timeout(10_000));
  if(error){
   // T1: our two codes exactly; the regex is only for platform messages ("JWT expired", "permission denied").
   if(isError(error.message,'tournament_forbidden')||isError(error.message,'tournament_not_drawn')||/JWT|permission|token/i.test(error.message)){
    setState(null);
    for(const i of loadOutbox(key))patchOutboxItem(key,i.id,{blocked:'tournament_forbidden'});
   }
   return;
  }
  const latest=copy.apply(data as unknown as DeskPollResponse);
  if(!latest)return;
  for(const match of latest.fixtures)acceptedRevisions.current.set(match.id,Math.max(match.score_revision,acceptedRevisions.current.get(match.id)??0));
  setState(previous=>({...latest,fixtures:latest.fixtures.map(match=>{const old=previous?.fixtures.find(f=>f.id===match.id);return old&&old.score_revision>match.score_revision?{...old,ineligible:match.ineligible,attendance:match.attendance}:match;})}));
  return latest;
 },[db,initial.id,key,copy]);
 // One refresh at a time (each gives up after 10 s, so a lost request never blocks the next): a request while one runs queues one more after it (never two waiting), so an
 // older answer can't land after a newer one and every caller gets an answer from after its request.
 const chain=useRef<Promise<unknown>>(Promise.resolve());
 const queued=useRef<Promise<DeskState|undefined>|null>(null);
 const refresh=useCallback(()=>{
  if(queued.current)return queued.current;
  const next=chain.current.catch(()=>undefined).then(()=>{queued.current=null;return poll();});
  queued.current=next;chain.current=next;
  return next;
 },[poll]);
 /** For a page that shows the score log: polls include it while the page is open. Returns the cleanup. */
 const watchAudit=useCallback(()=>{
  auditWatchers.current++;void refresh().catch(()=>{});
  return()=>{auditWatchers.current--;};
 },[refresh]);
 const replay=useCallback(async()=>{
  if(!navigator.onLine || running.current)return;
  running.current=true;
  const run=async()=>{
   const queued=loadOutbox(key);
   for(const match of new Set(queued.map(i=>i.args.match))){
    const group=loadOutbox(key).filter(i=>i.args.match===match);
    if(group.some(i=>i.args.blocked))continue;
    const result=await replayOutbox(group,async i=>{
     const {data,error}=await db.rpc('tournament_score',{p_match:String(i.args.match),p_revision:Number(i.args.revision),p_request:i.id,p_kind:String(i.args.kind),p_args:JSON.parse(String(i.args.payload)) as Json});
     if(error){
      if(!error.code || /fetch|network|timeout/i.test(error.message))throw new TypeError(error.message);
      return {error:error.message};
     }
     const saved=data as unknown as DeskMatch;
     acceptedRevisions.current.set(saved.id,Math.max(saved.score_revision,acceptedRevisions.current.get(saved.id)??0));
     setState(previous=>previous?{...previous,fixtures:previous.fixtures.map(f=>f.id===saved.id&&f.score_revision<saved.score_revision?{...f,...saved}:f)}:null);
     return {};
    },i=>removeFromOutbox(key,i.id));
    if(result.status==='failed')patchOutboxItem(key,result.item.id,{blocked:result.message});
    if(result.status==='offline')break;
   }
   await refresh();
  };
  try{if(navigator.locks)await navigator.locks.request(`opq-outbox-${key}`,run);else await run();}
  finally{running.current=false;}
 },[db,key,refresh]);
 useEffect(()=>{
  const tick=()=>{void replay().catch(()=>{});void refresh().catch(()=>{});};
  tick();const timer=setInterval(tick,2000);window.addEventListener('online',tick);
  return()=>{clearInterval(timer);window.removeEventListener('online',tick);};
 },[replay,refresh]);
 function score(match:DeskMatch,kind:string,args:Json={}){
  const pending=loadOutbox(key);
  if(pending.some(i=>i.args.match===match.id && i.args.blocked))return;
  addToOutbox({id:crypto.randomUUID(),sessionId:key,kind:'tournament_score',createdAt:Date.now(),label:kind,
   args:{match:match.id,revision:String(nextScoreRevision({...match,score_revision:Math.max(match.score_revision,acceptedRevisions.current.get(match.id)??0)},pending)),kind,payload:JSON.stringify(args)}});
  void replay().catch(()=>{});
 }
 /** A desk change (T3 admin_tournament_desk). Resolves to null when saved, else the error (a database code, 'offline' or 'error'). */
 async function desk(kind:string,args:Json,revision?:number):Promise<string|null>{
  if(!state || !navigator.onLine)return 'offline';
  setBusy(true);
  try{
   const {error}=await db.rpc('admin_tournament_desk',{p_id:state.id,p_revision:revision??state.revision,p_kind:kind,p_args:args});
   await refresh();return error?error.message:null;
  }catch{return 'error';}finally{setBusy(false);}
 }
 /**
  * Line-ups (admin_tournament_lineups): 'save' or 'lock'. Resolves to the error code, or null when saved; `changed` counts saved line-ups.
  * Like the Setup forms (T7 pattern C), other desk changes (arrivals, calls) don't block it: on a stale revision it reloads and
  * tries once more, but only when the line-ups themselves are as this screen saw them.
  */
 async function lineups(kind:'save'|'lock',args:Json,revision?:number):Promise<{error:string|null;changed:number}>{
  if(!state || !navigator.onLine)return{error:'offline',changed:0};
  setBusy(true);
  const seen=JSON.stringify(state.lineups??null);
  const send=(rev:number)=>db.rpc('admin_tournament_lineups',{p_id:state.id,p_revision:rev,p_kind:kind,p_args:args});
  try{
   let {data,error}=await send(revision??state.revision);
   if(error && isError(error.message,'tournament_stale')){
    const {data:fresh}=await db.rpc('tournament_desk_state',{p_id:state.id});
    const latest=fresh as unknown as DeskState|null;
    if(latest && JSON.stringify(latest.lineups??null)===seen)({data,error}=await send(latest.revision));
   }
   await refresh();
   return error?{error:error.message,changed:0}:{error:null,changed:Number((data as {changed?:number}|null)?.changed??0)};
  }catch{return{error:'error',changed:0};}finally{setBusy(false);}
 }
 function discard(match:string){for(const i of loadOutbox(key).filter(i=>i.args.match===match))removeFromOutbox(key,i.id);void refresh();}
 return{state,online,items,busy,score,desk,lineups,discard,refresh,watchAudit};
}
