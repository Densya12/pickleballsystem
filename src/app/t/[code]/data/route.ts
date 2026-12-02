import { readPublicBoard } from '@/lib/tournament/public-board/read';
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const value = new URL(request.url).searchParams.get('known');
  const known = value && /^\d{1,15}$/.test(value) ? Number(value) : -1;
  const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
  try {
    const data = await readPublicBoard(code, known);
    return Response.json(data, { status: data ? 200 : 404, headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}
