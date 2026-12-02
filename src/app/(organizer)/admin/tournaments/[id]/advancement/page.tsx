import {Suspense} from 'react';
import {notFound} from 'next/navigation';
import {requireTournamentAdmin} from '@/lib/tournament/admin';
import type {AdvancementState} from '@/lib/tournament/advancement/types';
import {TournamentSkeleton} from '../../Skeleton';
import {AdvancementEditor} from '../../AdvancementEditor';
export default function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{match?:string}>}){return <Suspense fallback={<TournamentSkeleton/>}><Content params={params} searchParams={searchParams}/></Suspense>;}
async function Content({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{match?:string}>}){const {id}=await params;const db=await requireTournamentAdmin();if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))notFound();const {data,error}=await db.rpc('admin_tournament_advancement',{p_id:id});if(error||!data)notFound();const {data:draw}=await db.rpc("admin_get_tournament_state",{p_id:id});const q=(draw?.[0]?.draw as {qualifiers_per_pool:number}|null)?.qualifiers_per_pool??1;return <AdvancementEditor initial={data as unknown as AdvancementState} qualifiersPerPool={q} initialMatch={(await searchParams).match}/>;}
