import { ListSkeleton } from '../../Skeleton';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { BackLink, PageShell } from '@/components/ui';
import { getT } from '@/lib/i18n/server';
import { isLocale } from '@/lib/i18n/locale';
import { originFromHeaders } from '@/lib/http/origin';
import { qrSvg } from '@/lib/queue/qr';
import { requireTournamentAdmin } from '@/lib/tournament/admin';
import { PublicationForm } from './PublicationForm';
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<ListSkeleton />}><Content params={params} /></Suspense>;
}
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, db, t, h] = await Promise.all([params, requireTournamentAdmin(), getT(), headers()]);
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const [{ data, error }, { data: event }] = await Promise.all([db.rpc('admin_get_tournament_publication', { p_id: id }), db.rpc('admin_get_tournament_state', { p_id: id })]);
  if (error || !data || !event?.[0]) notFound();
  const name = event[0].name;
  const config = data as { code: string | null; enabled: boolean; show_players: boolean; revision: number; locale: string; theme: string };
  const p = t.publicBoard, url = config.code ? `${originFromHeaders(h)}/t/${config.code}` : null;
  const svg = url && config.enabled ? await qrSvg(url) : null;
  // Screen 11 (D48): "‹ Overview", the event's name as the kicker.
  return <PageShell title={t.tournamentFlow.rows.board} eyebrow={name} subtitle={config.enabled ? p.published : p.unpublished}
    top={<BackLink href={`/admin/tournaments/${id}`} label={t.tournamentFlow.tabs.overview} />}>
    <PublicationForm id={id} revision={config.revision} enabled={config.enabled} showPlayers={config.show_players} url={url} qr={svg}
      locale={isLocale(config.locale) ? config.locale : 'en'} theme={config.theme === 'dark' ? 'dark' : 'light'} />
  </PageShell>;
}
