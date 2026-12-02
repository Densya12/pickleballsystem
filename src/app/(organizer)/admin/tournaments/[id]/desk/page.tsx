import {Suspense} from 'react';
import {requireTournamentAdmin} from '@/lib/tournament/admin';
import ScorerPage from '../../../../tournaments/[id]/page';
import {TournamentSkeleton} from '../../Skeleton';
export default function Page({params}:{params:Promise<{id:string}>}){
 return <Suspense fallback={<TournamentSkeleton/>}><Content params={params}/></Suspense>;
}
async function Content({params}:{params:Promise<{id:string}>}){
 await requireTournamentAdmin();
 return <ScorerPage params={params}/>;
}
