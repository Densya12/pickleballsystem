import {Suspense} from 'react';
import {requireUser} from '@/lib/auth/dal';
import {createClient} from '@/lib/supabase/server';
import {getT} from '@/lib/i18n/server';
import {BackLink,Button,PageShell} from '@/components/ui';
import {TournamentSkeleton} from '../admin/tournaments/Skeleton';
export default function Page(){return <Suspense fallback={<TournamentSkeleton/>}><Content/></Suspense>;}
async function Content(){
 await requireUser('/tournaments');const db=await createClient();const t=await getT();
 const {data}=await db.rpc('tournament_scorer_events');const events=(data??[]) as {id:string;name:string}[];
 return <PageShell title={t.tournamentDesk.events} top={<BackLink href="/" label={t.nav.home}/>}>
 <div className="flex flex-col gap-3">{events.length?events.map(e=><Button key={e.id} href={`/tournaments/${e.id}`} variant="outline">{e.name}</Button>):<p>{t.tournamentDesk.empty}</p>}</div></PageShell>;
}
