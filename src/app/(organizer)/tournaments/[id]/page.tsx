import {Suspense} from 'react';
import {notFound} from 'next/navigation';
import {requireUser} from '@/lib/auth/dal';
import {createClient} from '@/lib/supabase/server';
import type {DeskState} from '@/lib/tournament/desk';
import {TournamentSkeleton} from '../../admin/tournaments/Skeleton';
import {TournamentDesk} from '../../admin/tournaments/TournamentDesk';
export default function Page({params}:{params:Promise<{id:string}>}){return <Suspense fallback={<TournamentSkeleton/>}><Content params={params}/></Suspense>;}
async function Content({params}:{params:Promise<{id:string}>}){
 const {id}=await params;const user=await requireUser(`/tournaments/${id}`);
 if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))notFound();
 const db=await createClient();const {data,error}=await db.rpc('tournament_desk_state',{p_id:id});
 if(error||!data)notFound();
 return <TournamentDesk initial={data as unknown as DeskState} userId={user.id}/>;
}
