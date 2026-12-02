import { connection } from 'next/server';
import { readPublicBoard } from './read';
import { TournamentBoard } from './Board';
export async function PublicBoardContent({ params, tv = false }: { params: Promise<{ code: string }>; tv?: boolean }) {
  await connection();
  const { code } = await params;
  let initial = null;
  try { const data = await readPublicBoard(code); if (data?.kind === 'snapshot') initial = data.board; } catch { /* Poll again in the browser. */ }
  return <TournamentBoard key={code} code={code} initial={initial} tv={tv} />;
}
