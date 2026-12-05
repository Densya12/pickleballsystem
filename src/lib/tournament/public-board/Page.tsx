import { headers } from 'next/headers';
import { connection } from 'next/server';
import { originFromHeaders } from '@/lib/http/origin';
import { qrSvg } from '@/lib/queue/qr';
import { readPublicBoard } from './read';
import { TournamentBoard } from './Board';
import { validBoardCode } from './types';
export async function PublicBoardContent({ params, tv = false }: { params: Promise<{ code: string }>; tv?: boolean }) {
  await connection();
  const { code } = await params;
  let initial = null;
  try { const data = await readPublicBoard(code); if (data?.kind === 'snapshot') initial = data.board; } catch { /* Poll again in the browser. */ }
  // T7 step 14 (PD-12): the TV shows a QR and the short link in a corner, made here (no external service).
  let link: string | undefined, qr: string | null = null;
  if (tv && initial && validBoardCode(code)) {
    link = `${originFromHeaders(await headers())}/t/${code}`;
    try { qr = await qrSvg(link); } catch { qr = null; }
  }
  return <TournamentBoard key={code} code={code} initial={initial} tv={tv} link={link} qr={qr} />;
}
