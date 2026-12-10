import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { getAuthUser } from '@/lib/auth/dal';
import { canonicalOrigin } from '@/lib/http/origin';
import { isLocale, LOCALE_COOKIE, PAGE_LANG_ATTR, type Locale } from '@/lib/i18n/locale';
import { qrSvg } from '@/lib/queue/qr';
import { createClient } from '@/lib/supabase/server';
import { pageThemeScript } from '@/lib/theme/theme';
import { readPublicBoard } from './read';
import { TournamentBoard, type AdminBack } from './Board';
import { boardDisplay, displayLocale, validBoardCode } from './types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Backlog 3 (D48): "‹ Back to event" for platform admins only. Admin links to the board add
 * ?desk=<event id>; the bar shows only when the signed-in viewer passes the admin RPC for that
 * event and the event's board is this one. Anyone else gets nothing, and the id reveals nothing.
 */
async function adminBack(code: string, desk: string | string[] | undefined): Promise<AdminBack | null> {
  if (typeof desk !== 'string' || !UUID.test(desk)) return null;
  if (!(await getAuthUser())) return null;
  const db = await createClient();
  const { data, error } = await db.rpc('admin_get_tournament_publication', { p_id: desk });
  if (error || (data as { code?: string | null } | null)?.code !== code) return null;
  return { desk: desk.toLowerCase(), href: `/admin/tournaments/${desk.toLowerCase()}` };
}

export async function PublicBoardContent({ params, searchParams, tv = false }: {
  params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>; tv?: boolean;
}) {
  await connection();
  const [{ code }, query, jar] = await Promise.all([params, searchParams, cookies()]);
  let initial = null;
  try { const data = await readPublicBoard(code); if (data?.kind === 'snapshot') initial = data.board; } catch { /* Poll again in the browser. */ }
  // T7 step 14 (PD-12): the TV shows a QR and the short link, made here (no external service).
  // The link is always the canonical production URL (NEXT_PUBLIC_SITE_URL), never the address the TV was opened from.
  let link: string | undefined, qr: string | null = null;
  if (tv && initial && validBoardCode(code)) {
    link = `${canonicalOrigin()}/t/${code}`;
    try { qr = await qrSvg(link); } catch { qr = null; }
  }
  // UD-9: the viewer's own language, only once they chose one (the cookie); else the board's.
  const cookie = jar.get(LOCALE_COOKIE)?.value;
  const viewer: Locale | null = isLocale(cookie) ? cookie : null;
  const display = boardDisplay(initial);
  const back = initial ? await adminBack(code, query.desk) : null;
  return <>
    {/* Before the first paint, like the root layout's scripts: the board's theme and language (UD-9). */}
    {display && <script dangerouslySetInnerHTML={{ __html: `${pageThemeScript(display.theme, tv)};(function(){var r=document.documentElement;r.setAttribute(${JSON.stringify(PAGE_LANG_ATTR)},${JSON.stringify(displayLocale(display, viewer, tv))});r.lang=${JSON.stringify(displayLocale(display, viewer, tv))}})()` }} />}
    <TournamentBoard key={code} code={code} initial={initial} tv={tv} link={link} qr={qr} viewer={viewer} back={back} />
  </>;
}
