import {Suspense} from 'react';
import {requireUser} from '@/lib/auth/dal';
import {createClient} from '@/lib/supabase/server';
import {getT} from '@/lib/i18n/server';
import {BackLink,ListGroup,ListRow,PageShell,RowText} from '@/components/ui';
import {TournamentSkeleton} from '../admin/tournaments/Skeleton';
/** T7: a scorer's tournaments; each opens straight on their court (step 11). */
export default function Page(){return <Suspense fallback={<TournamentSkeleton/>}><Content/></Suspense>;}
async function Content(){
 await requireUser('/tournaments');const db=await createClient();const t=await getT();
 const {data}=await db.rpc('tournament_scorer_events');const events=(data??[]) as {id:string;name:string}[];
 return <PageShell title={t.tournamentCourts.myTournaments} top={<BackLink href="/" label={t.nav.home}/>}>
 {events.length?<ListGroup>{events.map(e=><ListRow key={e.id} href={`/tournaments/${e.id}`}><RowText title={e.name}/></ListRow>)}</ListGroup>:<p className="text-muted">{t.tournamentDesk.empty}</p>}</PageShell>;
}
