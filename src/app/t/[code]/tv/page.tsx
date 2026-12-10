import { en } from '@/lib/i18n/dictionary';
import { BoardSkeleton } from '@/lib/tournament/public-board/Skeleton';
import { Suspense } from 'react';
import { PublicBoardContent } from '@/lib/tournament/public-board/Page';
export const metadata = { title: en.publicBoard.tv, robots: { index: false, follow: false } };
export default function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<BoardSkeleton />}><PublicBoardContent params={params} searchParams={searchParams} tv /></Suspense>;
}
