import { en } from '@/lib/i18n/dictionary';
import { BoardSkeleton } from '@/lib/tournament/public-board/Skeleton';
import { Suspense } from 'react';
import { PublicBoardContent } from '@/lib/tournament/public-board/Page';
export const metadata = { title: en.publicBoard.title, robots: { index: false, follow: false } };
export default function Page({ params }: { params: Promise<{ code: string }> }) {
  return <Suspense fallback={<BoardSkeleton />}><PublicBoardContent params={params} /></Suspense>;
}
