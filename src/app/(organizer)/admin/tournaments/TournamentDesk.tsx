"use client";
import {useId,useState} from 'react';
import {BackLink,Button,Card,Input,Notice,PageShell,Section} from '@/components/ui';
import {useLocale,useT} from '@/lib/i18n/client';
import {announcementText,createSpeaker} from '@/lib/tagatawag/announce';
import {gameWinner,matchWinner,type DeskMatch,type DeskState} from '@/lib/tournament/desk';
import {useTournamentDesk} from '@/lib/tournament/useTournamentDesk';
import type {Json} from '@/lib/supabase/database.types';
import type {OutboxItem} from '@/lib/outbox/rules';
export function TournamentDesk({initial,userId}:{initial:DeskState;userId:string}){
 const t=useT();const d=t.tournamentDesk;const locale=useLocale();
 const flow=useTournamentDesk(initial,userId);const {state,items}=flow;
 const [court,setCourt]=useState(1);const [notice,setNotice]=useState('');
 const [settingsRevision,setSettingsRevision]=useState(initial.revision);
 const [settingsKey,setSettingsKey]=useState(0);
 function message(raw:string){return Object.entries(d.errors).find(([code])=>raw.includes(code))?.[1]??(raw==='offline'?d.offline:d.error);}
 if(!state)return <PageShell title={d.title}><Notice kind="error">{d.unavailable}</Notice></PageShell>;
 const disabled=flow.busy||!flow.online;
 async function desk(kind:string,args:Json,revision?:number){if(await flow.desk(kind,args,revision)){setNotice(d.saved);if(kind==='settings')setSettingsRevision((revision??state!.revision)+1);}else setNotice('');}
 function speak(m:DeskMatch){if('speechSynthesis'in window)createSpeaker(window.speechSynthesis,window.SpeechSynthesisUtterance,locale)(announcementText(`${d.court} ${m.court_number}`,[m.name_a,m.name_b],t),()=>{});}
 return <PageShell title={state.name} subtitle={state.admin?d.title:d.scorer} width="wide" top={<BackLink href={state.admin?`/admin/tournaments/${state.id}`:'/tournaments'} label={state.admin?t.tournament.title:d.events}/>}>
 <div className="flex flex-col gap-6">
 {state.admin&&<Button href={`/admin/tournaments/${state.id}/advancement`} variant="outline" size="md">{t.advancement.title}</Button>}
 <p role="status">{flow.online?d.online:d.offline} · {d.pending}: {items.length}</p>
 {flow.error&&<Notice kind="error">{message(flow.error)}</Notice>}{notice&&<Notice kind="success">{notice}</Notice>}
 <Button variant="outline" size="md" onClick={()=>void flow.refresh().then(saved=>{if(saved){setSettingsRevision(saved.revision);setSettingsKey(k=>k+1);}})}>{d.refresh}</Button>
 {state.admin&&<><nav aria-label={d.title} className="flex flex-wrap gap-4 text-sm font-semibold"><a className="touch-target underline" href="#tournament-courts">{d.courtsTitle}</a><a className="touch-target underline" href="#arrival">{d.arrival}</a><a className="touch-target underline" href="#scorers">{d.assignments}</a><a className="touch-target underline" href="#operations">{d.settings}</a></nav><Notice kind="info">{d.unresolved}</Notice></>}
 {state.admin&&<>
 <Section id="operations" label={d.settings}><p className="mb-3 text-sm text-muted">{d.provisional}</p>
 <form key={settingsKey} className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void desk('settings',{courts:Number(f.get('courts')),rest:Number(f.get('rest')),points:Number(f.get('points')),margin:Number(f.get('margin')),needed:Number(f.get('needed')),format:String(f.get('format')),confirmed:f.get('confirmed')==='on'},settingsRevision);}}>
 <Input label={d.courts} name="courts" type="number" required min={1} max={64} defaultValue={state.court_count??1}/>
 <Input label={d.rest} name="rest" type="number" required min={0} max={86400} defaultValue={state.rest}/>
 <Input label={d.points} name="points" type="number" required min={1} max={99} defaultValue={state.points??11}/>
 <Input label={d.margin} name="margin" type="number" required min={1} max={10} defaultValue={state.margin??2}/>
 <Input label={d.needed} name="needed" type="number" required min={1} max={5} defaultValue={state.needed??2}/>
 <label className="flex flex-col gap-2 text-sm">{d.format}<select className="min-h-11 rounded-control border border-field bg-surface px-3" name="format" defaultValue={state.format??'side_out'}><option value="side_out">{d.side_out}</option><option value="rally">{d.rally}</option></select></label>
 <label className="flex min-h-11 items-center gap-3 sm:col-span-2"><input name="confirmed" type="checkbox" defaultChecked={state.confirmed}/>{d.confirmed}</label>
 <p className="text-sm text-muted sm:col-span-2">{d.snapshot}</p><Button disabled={disabled} type="submit" variant="outline" size="md">{d.save}</Button>
 </form></Section>
 <Section id="arrival" label={d.arrival}><p className="mb-3 text-sm text-muted">{d.arrivalHint}</p><ul className="divide-y divide-hairline">{state.teams.map(team=><li key={team.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="font-medium">{team.name}</p><p className="text-sm text-muted">{team.arrived?d.arrived:d.absent}</p></div><Button size="sm" variant="outline" disabled={disabled||state.fixtures.some(f=>['called','playing'].includes(f.status)&&[f.team_a,f.team_b].includes(team.id))} onClick={()=>void desk('arrival',{team:team.id,arrived:!team.arrived})}>{team.arrived?d.unmark:d.mark}</Button></li>)}</ul></Section>
 <Section id="scorers" label={d.assignments}><p className="mb-3 text-sm text-muted">{d.scorerHint}</p><Button href={`/tournaments/${state.id}`} variant="outline" size="md">{d.scoringLink}</Button>
 <form className="mt-3 flex flex-col gap-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void desk('assign',{court,email:String(f.get('email'))});}}>
 <label className="flex flex-col gap-2">{d.court}<select aria-label={d.court} value={court} onChange={e=>setCourt(Number(e.target.value))} className="min-h-11 rounded-control border border-field bg-surface px-3">{Array.from({length:state.court_count??1},(_,i)=><option key={i} value={i+1}>{d.court} {i+1}</option>)}</select></label>
 <Input name="email" label={d.email} type="email" required/><Button disabled={disabled} variant="outline" size="md" type="submit">{d.assign}</Button></form>
 <ul className="divide-y divide-hairline">{state.assignments.map(s=><li key={s.court} className="flex flex-wrap items-center gap-2 py-3"><span className="min-w-0 break-all">{d.court} {s.court} · {s.user}</span><Button disabled={disabled} variant="danger" size="sm" onClick={()=>void desk('assign',{court:s.court,email:''})}>{d.revoke}</Button></li>)}</ul>
 </Section></>}
 <Section id="tournament-courts" label={d.courtsTitle}><div className="grid gap-4 lg:grid-cols-2">{Array.from({length:state.court_count??0},(_,i)=>i+1).filter(c=>state.admin||state.assignments.some(s=>s.court===c)).map(c=>{
 const match=state.fixtures.find(f=>f.court_number===c&&['called','playing'].includes(f.status));
 return <Card key={c} className="flex flex-col gap-3"><h2 className="font-display text-xl">{d.court} {c}</h2>{match?<>
 <ScoreCard match={match} admin={state.admin} advancement={state.advancement_confirmed?state.id:undefined} items={items} score={flow.score} discard={flow.discard}/>
 {state.admin&&match.status==='called'&&<Button size="md" variant="danger-outline" disabled={disabled} onClick={()=>void desk('cancel',{match:match.id})}>{d.cancel}</Button>}
 <Button size="md" variant="outline" onClick={()=>speak(match)}>{d.speak}</Button>
 </>:<p>{d.free}</p>}</Card>;
 })}</div></Section>
 {state.admin&&<Section id="scheduled-fixtures" label={d.scheduled}><p className="mb-3 text-sm text-muted">{d.snapshot}</p><div className="divide-y divide-hairline">{state.fixtures.filter(f=>f.status==='scheduled').map(f=><div key={f.id} className="flex flex-col gap-2 py-3" data-testid={`fixture-${f.id}`}><p className="font-medium">{f.name_a} · {f.name_b}</p>{state.fixtures.find(m=>m.status==='scheduled'&&!m.ineligible)?.id===f.id&&<p className="font-semibold">{d.suggested}</p>}<p className="text-sm text-muted">{f.stage&&f.stage!=='pool'?t.advancement.labels[f.stage]:`${d.pool} ${f.pool_number}`} · {d.round} {f.round_number}</p>{f.ineligible?<p>{d.reasons[f.ineligible as keyof typeof d.reasons]??d.error}</p>:<Button variant="outline" size="md" disabled={disabled||!state.court_count||state.fixtures.some(m=>m.court_number===court&&['called','playing'].includes(m.status))} onClick={()=>void desk('call',{match:f.id,court})}>{d.call} · {d.court} {court}</Button>}</div>)}</div></Section>}
 <Section id="finished-fixtures" label={d.finished}><div className="flex flex-col gap-4">{state.fixtures.filter(f=>f.status==='finished').map(f=><ScoreCard key={f.id} match={f} admin={state.admin} advancement={state.advancement_confirmed?state.id:undefined} items={items} score={flow.score} discard={flow.discard}/>)}</div></Section>
 {!state.admin&&!state.fixtures.length&&<p>{d.noMatches}</p>}
 {state.admin&&<Section id="score-audit" label={d.audit}><ol className="divide-y divide-hairline">{state.audit.map(a=><li key={a.request_id} className="py-3 text-sm [overflow-wrap:anywhere]"><p>{a.created_at} · {a.actor} · {d.actions[a.payload.kind as keyof typeof d.actions]??a.payload.kind}</p><p>{d.before}: {a.before_value.games.map((g,i)=>`${d.game} ${i+1}: ${g.a}–${g.b}`).join(' · ')||'—'} → {d.after}: {a.after_value.games.map((g,i)=>`${d.game} ${i+1}: ${g.a}–${g.b}`).join(' · ')||'—'}</p></li>)}</ol></Section>}
 </div></PageShell>;
}
function ScoreCard({match:m,admin,advancement,items,score,discard}:{match:DeskMatch;admin:boolean;advancement?:string;items:OutboxItem[];score:(m:DeskMatch,kind:string,args?:Json)=>void;discard:(id:string)=>void}){
 const t=useT();const d=t.tournamentDesk;const uid=useId();const [correcting,setCorrecting]=useState(false);const [invalid,setInvalid]=useState(false);
 const queue=items.filter(i=>i.args.match===m.id);const blocked=queue.find(i=>i.args.blocked);const g=m.games.at(-1);const r=m.scoring_rules;
 const blockReason=blocked?Object.entries(d.errors).find(([code])=>String(blocked.args.blocked).includes(code))?.[1]:null;
 const won=r?matchWinner(m.games,r):null;const complete=g&&r?gameWinner(g,r):null;
 return <div className="flex flex-col gap-3 [overflow-wrap:anywhere]" role="group" aria-label={`${m.name_a} vs ${m.name_b}`}>
 <h3 className="font-semibold">{m.name_a} · {m.name_b}</h3><p>{d[m.status]}</p>
 {r&&<p className="text-sm text-muted">{d.rules}: {d.points} {r.points} · {d.margin} {r.margin} · {d.needed} {r.games} · {r.format==='rally'?d.rally:d.side_out}</p>}
 {m.games.map((game,i)=><p key={i} data-testid={`score-${m.id}-${i}`}>{d.game} {i+1}: {game.a} – {game.b}</p>)}
 {m.winner&&<p className="font-semibold">{d.winner}: {m.winner===m.team_a?m.name_a:m.name_b}</p>}
 {!!queue.length&&<p role="status">{d.pending}: {queue.length}</p>}
 {blocked&&<Notice kind="error"><p>{d.conflict}</p>{blockReason&&<p>{blockReason}</p>}<Button size="md" variant="outline" onClick={()=>discard(m.id)}>{d.discard}</Button></Notice>}
 {m.status==='called'&&<Button variant="outline" disabled={!!blocked||!!queue.length} onClick={()=>score(m,'start')}>{d.start}</Button>}
 {m.status==='playing'&&<>
 <p>{d.game} {m.games.length}</p><div className="grid grid-cols-2 gap-3">{(['a','b'] as const).map(side=><div key={side} className="flex flex-col gap-2"><p className="font-medium">{side==='a'?m.name_a:m.name_b}</p>
 <Button className="min-h-20 whitespace-normal" size="lg" variant="lime" disabled={!!blocked||!!complete} aria-label={`${d.plus}: ${side==='a'?m.name_a:m.name_b}`} onClick={()=>score(m,'point',{side,delta:1})}>+1</Button>
 <Button variant="outline" size="md" disabled={!!blocked||(!queue.length&&(g?.[side]??0)===0)} aria-label={`${d.minus}: ${side==='a'?m.name_a:m.name_b}`} onClick={()=>score(m,'point',{side,delta:-1})}>−1</Button></div>)}</div>
 {complete&&!won&&<Button variant="outline" size="md" disabled={!!blocked||!!queue.length} onClick={()=>score(m,'next')}>{d.next}</Button>}
 {won&&<Button disabled={!!blocked||!!queue.length} variant="outline" size="md" onClick={()=>{if(window.confirm(d.finalConfirm))score(m,'finalize');}}>{d.finalize}</Button>}
 </>}
 {m.administrative_kind&&<p>{t.advancement.administrative}: {t.advancement[m.administrative_kind]}</p>}
 {admin&&m.status==='finished'&&advancement&&!m.administrative_kind&&<Button variant="outline" size="md" href={`/admin/tournaments/${advancement}/advancement?match=${m.id}`}>{t.advancement.corrections}</Button>}
 {admin&&m.status==='finished'&&!advancement&&!m.administrative_kind&&<><Button size="md" variant="outline" onClick={()=>setCorrecting(!correcting)}>{d.correction}</Button>{correcting&&<form className="flex flex-col gap-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const rows=String(f.get('scores')).trim().split('\n');if(!rows.every(row=>/^\s*\d+\s*,\s*\d+\s*$/.test(row))){setInvalid(true);return;}setInvalid(false);score(m,'correct',{games:rows.map(row=>{const [a,b]=row.split(',').map(Number);return {a,b};}),reason:String(f.get('reason'))});setCorrecting(false);}}>
 <p className="text-sm text-muted">{d.correctionHint}</p><label htmlFor={`${uid}-scores`}>{d.result}</label><textarea id={`${uid}-scores`} name="scores" required className="min-h-24 rounded-control border border-field bg-surface p-3" defaultValue={m.games.map(g=>`${g.a}, ${g.b}`).join('\n')}/>
 <Input name="reason" label={d.reason} required maxLength={500}/>{invalid&&<Notice kind="error">{d.errors.invalid_score}</Notice>}<Button disabled={!!blocked||!!queue.length} size="md" variant="outline" type="submit">{d.correct}</Button></form>}</>}
 </div>;
}
