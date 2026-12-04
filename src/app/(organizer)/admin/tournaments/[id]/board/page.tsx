import { BoardSkeleton } from '@/lib/tournament/public-board/Skeleton';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { BackLink, Button, PageShell } from '@/components/ui';
import { getT } from '@/lib/i18n/server';
import { originFromHeaders } from '@/lib/http/origin';
import { qrSvg } from '@/lib/queue/qr';
import { requireTournamentAdmin } from '@/lib/tournament/admin';
import { PublicationForm } from './PublicationForm';
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<BoardSkeleton />}><Content params={params} /></Suspense>;
}
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, db, t, h] = await Promise.all([params, requireTournamentAdmin(), getT(), headers()]);
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const [{ data, error }, { data: event }] = await Promise.all([db.rpc('admin_get_tournament_publication', { p_id: id }), db.rpc('admin_get_tournament_state', { p_id: id })]);
  if (error || !data || !event?.[0]) notFound();
  const name = event[0].name;
  const config = data as { code: string | null; enabled: boolean; show_players: boolean; revision: number };
  const p = t.publicBoard, url = config.code ? `${originFromHeaders(h)}/t/${config.code}` : null;
  const svg = url ? await qrSvg(url) : null;
  return <PageShell title={p.title} top={<BackLink href={`/admin/tournaments/${id}`} label={name} />}>
    <div className="flex flex-col gap-5">
      <p className="font-semibold">{config.enabled ? p.published : p.unpublished}</p>
      <PublicationForm key={config.revision} id={id} revision={config.revision} enabled={config.enabled} showPlayers={config.show_players} />
      {url && <>
        <p className="break-all">{url}</p><Button href={url} variant="outline">{p.phone}</Button><Button href={`${url}/tv`} variant="outline">{p.tv}</Button>
        {svg && <div role="img" aria-label={p.qr} className="mx-auto w-full max-w-64 rounded-control bg-qr p-3 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />}
      </>}
    </div>
  </PageShell>;
}
