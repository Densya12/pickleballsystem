import {Suspense} from 'react';
import {requireUser} from '@/lib/auth/dal';
import {createClient} from '@/lib/supabase/server';
import {getT} from '@/lib/i18n/server';
import {BackLink,ListGroup,ListRow,PageShell,RowText} from '@/components/ui';
import type {DeskState} from '@/lib/tournament/desk';
import {TournamentSkeleton} from '../admin/tournaments/Skeleton';
/**
 * T7: a scorer's tournaments; each opens straight on their court (step 11) and
 * says which court it is ("Kapatid Cup · Court 2"). The court comes from the
 * event's desk state, which shows a scorer only their own assignment (PD-9).
 */
export default function Page(){return <Suspense fallback={<TournamentSkeleton/>}><Content/></Suspense>;}
async function Content(){
 const user=await requireUser('/tournaments');const db=await createClient();const t=await getT();
 const {data}=await db.rpc('tournament_scorer_events');const events=(data??[]) as {id:string;name:string}[];
 const courts=await Promise.all(events.map(async e=>{
  const {data:state}=await db.rpc('tournament_desk_state',{p_id:e.id});
  return ((state as unknown as DeskState|null)?.assignments??[]).filter(a=>a.user===user.id).map(a=>a.court).sort((a,b)=>a-b);
 }));
 return <PageShell title={t.tournamentCourts.myTournaments} top={<BackLink href="/" label={t.nav.home}/>}>
 {events.length?<ListGroup>{events.map((e,i)=><ListRow key={e.id} href={`/tournaments/${e.id}`}>
  <RowText title={e.name} detail={courts[i].length?t.tournamentCourts.courtsLine(courts[i]):undefined}/></ListRow>)}</ListGroup>:<p className="text-muted">{t.tournamentDesk.empty}</p>}</PageShell>;
}
