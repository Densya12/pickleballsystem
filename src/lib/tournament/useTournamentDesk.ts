"use client";
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createClient} from '@/lib/supabase/client';
import {addToOutbox,emptyOutbox,loadOutbox,patchOutboxItem,removeFromOutbox,subscribeOutbox} from '@/lib/outbox/store';
import {replayOutbox,type OutboxItem} from '@/lib/outbox/rules';
import type {Json} from '@/lib/supabase/database.types';
import type {DeskMatch,DeskState} from './desk';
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
 const refresh=useCallback(async()=>{
  if(!navigator.onLine)return;
  const {data,error}=await db.rpc('tournament_desk_state',{p_id:initial.id});
  if(error){
   if(/forbidden|not_drawn|JWT|permission|token/i.test(error.message)){
    setState(null);
    for(const i of loadOutbox(key))patchOutboxItem(key,i.id,{blocked:'tournament_forbidden'});
   }
   return;
  }
  const latest=data as unknown as DeskState;
  for(const match of latest.fixtures)acceptedRevisions.current.set(match.id,Math.max(match.score_revision,acceptedRevisions.current.get(match.id)??0));
  setState(previous=>({...latest,fixtures:latest.fixtures.map(match=>{const old=previous?.fixtures.find(f=>f.id===match.id);return old&&old.score_revision>match.score_revision?{...old,ineligible:match.ineligible}:match;})}));
  return latest;
 },[db,initial.id,key]);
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
 function discard(match:string){for(const i of loadOutbox(key).filter(i=>i.args.match===match))removeFromOutbox(key,i.id);void refresh();}
 return{state,online,items,busy,score,desk,discard,refresh};
}
