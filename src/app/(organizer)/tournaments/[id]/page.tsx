import {Suspense} from 'react';
import {notFound} from 'next/navigation';
import {requireUser} from '@/lib/auth/dal';
import {createClient} from '@/lib/supabase/server';
import type {DeskState} from '@/lib/tournament/desk';
import {PageShell, Skeleton, SkeletonLine, SkeletonRegion} from '@/components/ui';
import {ScorerScreen} from '../../admin/tournaments/_desk/ScorerScreen';
type Props={params:Promise<{id:string}>;searchParams:Promise<{court?:string}>};
export default function Page(props:Props){return <Suspense fallback={
  <PageShell titleSkeleton={148} subtitle={<SkeletonLine width="70%" />}
    top={<><SkeletonLine width={96} /><SkeletonLine width={72} /></>}>
    <SkeletonRegion className="flex flex-col gap-3 sm:landscape:flex-row">
      <Skeleton className="min-h-[clamp(11rem,32dvh,19rem)] min-w-0 flex-1 rounded-sheet" />
      <Skeleton className="min-h-[clamp(11rem,32dvh,19rem)] min-w-0 flex-1 rounded-sheet" />
    </SkeletonRegion>
  </PageShell>
 }><Content {...props}/></Suspense>;}
async function Content({params,searchParams}:Props){
 const [{id},{court}]=await Promise.all([params,searchParams]);const user=await requireUser(`/tournaments/${id}`);
 if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))notFound();
 const db=await createClient();const {data,error}=await db.rpc('tournament_desk_state',{p_id:id});
 if(error||!data)notFound();
 // T7 step 11: ?court=N opens that court (the desk's Score button); otherwise the scorer's busiest court.
 const n=Number(court);
 return <ScorerScreen initial={data as unknown as DeskState} userId={user.id} court={Number.isInteger(n)&&n>0?n:undefined}/>;
}
