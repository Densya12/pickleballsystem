import { readPublicBoard } from '@/lib/tournament/public-board/read';
import { SharedBoards } from '@/lib/tournament/public-board/shared';

/** Batch C: one copy of each board per server instance, so a change is fetched from Supabase once, not once per phone. */
const boards = new SharedBoards(readPublicBoard);

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const value = new URL(request.url).searchParams.get('known');
  const known = value && /^\d{1,15}$/.test(value) ? Number(value) : -1;
  const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
  try {
    const { data, source } = await boards.get(code, known);
    // Where the answer came from (the server's copy or the database); the scale rehearsal measures it.
    return Response.json(data, { status: data ? 200 : 404, headers: { ...headers, 'x-board-source': source } });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}
