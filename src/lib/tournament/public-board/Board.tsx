'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { LanguageSwitch } from '@/components/i18n/LanguageSwitch';
import { Button } from '@/components/ui';
import { useT } from '@/lib/i18n/client';
import { poolLabel } from '@/lib/tournament/draw';
import { gamesWon, type PublicBoard, type PublicMatch, type PublicSource } from './types';
import { useBoard } from './useBoard';
type View = 'courts' | 'upcoming' | 'results' | 'standings' | 'bracket';
const views: View[] = ['courts', 'upcoming', 'results', 'standings', 'bracket'];
const card = 'min-w-0 rounded-card bg-surface p-4 [overflow-wrap:anywhere]';

export function TournamentBoard({ code, initial, tv = false }: { code: string; initial: PublicBoard | null; tv?: boolean }) {
  const t = useT(), p = t.publicBoard, a = t.advancement;
  const { board, delayed, checkedAt, refresh } = useBoard(code, initial);
  const [view, setView] = useState<View>('courts');
  const [page, setPage] = useState(0), [round, setRound] = useState(0);
  const [auto, setAuto] = useState(false), [full, setFull] = useState(false), [fullError, setFullError] = useState(false);
  useEffect(() => { const listener = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', listener); return () => document.removeEventListener('fullscreenchange', listener); }, []);
  const name = (ref: string | null) => board?.teams.find(x => x.ref === ref)?.name ?? p.pending;
  const stage = (label: string) => a.labels[label as keyof typeof a.labels] ?? label;
  const pendingSource = (source: PublicSource) => {
    if (source.bye) return a.bye;
    if (source.seed) return `${a.seed} ${source.seed}`;
    const node = board?.bracket.find(n => n.ref === source.from);
    return node ? `${source.outcome === 'loser' ? a.loserOf : a.winnerOf} ${stage(node.stage)} ${node.position}` : p.pending;
  };
  const team = (ref: string) => {
    const entry = board?.teams.find(x => x.ref === ref);
    return <><span className="block font-semibold">{name(ref)}</span>{entry?.players && <span className={`block text-muted ${tv ? 'text-xl line-clamp-2' : 'text-sm'}`}>{entry.players.join(' · ')}</span>}</>;
  };
  function matchCard(m: PublicMatch, label?: string) {
    const wins = gamesWon(m), current = m.games.at(-1);
    return <article key={m.ref} data-testid={`public-match-${m.ref}`} className={`${card} ${tv ? 'text-2xl' : 'text-body'}`}>
      <p className={`${tv ? 'text-xl' : 'text-sm'} text-muted`}>{label ?? `${m.pool ? t.tournament.pool(poolLabel(m.pool - 1)) : stage(m.stage)} · ${p.round} ${m.round}`} · {t.tournamentDesk[m.status]}</p>
      {m.court && <p>{p.court} {m.court}</p>}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
        <div>{team(m.a)}</div><strong className={tv ? 'text-display-number tabular-nums' : 'text-3xl tabular-nums'}>{current?.a ?? '–'}</strong>
        <div>{team(m.b)}</div><strong className={tv ? 'text-display-number tabular-nums' : 'text-3xl tabular-nums'}>{current?.b ?? '–'}</strong>
      </div>
      <p data-testid={`public-score-${m.ref}`} className="mt-2 font-medium">{current ? `${p.game} ${m.games.length}: ${current.a} – ${current.b}` : p.notStarted}</p>
      <p>{p.gamesWon}: {wins[0]} – {wins[1]}</p>
      {m.games.length > 1 && <p className={tv ? 'text-xl' : 'text-sm'}>{p.actual}: {m.games.map((g, i) => `${p.game} ${i + 1}: ${g.a}–${g.b}`).join(' · ')}</p>}
      {m.winner && <p className="mt-2 font-semibold">{p.winner}: {name(m.winner)}</p>}
      {m.outcome && <div className="mt-2 rounded-control bg-subtle p-2">
        <p>{a.administrative}: {a[m.outcome.kind as 'forfeit' | 'retirement' | 'withdrawal'] ?? m.outcome.kind}</p>
        <p>{p.actual}: {m.games.length ? m.games.map(g => `${g.a}–${g.b}`).join(' · ') : '–'}</p>
        <p>{a.awarded}: {m.outcome.reported_games?.map(g => `${g.a}–${g.b}`).join(' · ') || '–'}</p>
      </div>}
      {m.needs_review && <p className="mt-2 text-danger">{p.review}</p>}
    </article>;
  }
  let items: ReactNode[] = [];
  const rounds = [...new Set(board?.bracket.map(n => n.round) ?? [])].sort((a, b) => a - b);
  const selectedRound = rounds[Math.min(round, Math.max(0, rounds.length - 1))];
  if (board) {
    if (view === 'courts') items = Array.from({ length: Math.max(board.event.courts, ...board.matches.filter(m => m.status === 'called' || m.status === 'playing').map(m => m.court ?? 0)) }, (_, i) => i + 1).sort((a, b) => {
      const active = (court: number) => board.matches.some(m => m.court === court && (m.status === 'called' || m.status === 'playing'));
      return Number(active(b)) - Number(active(a)) || a - b;
    }).map(i => {
      const m = board.matches.find(m => m.court === i && (m.status === 'called' || m.status === 'playing'));
      return m ? matchCard(m) : <article key={`court-${i}`} className={card}><h2 className="text-2xl font-semibold">{p.court} {i}</h2><p>{p.available}</p></article>;
    });
    if (view === 'upcoming') items = board.up_next.flatMap(x => { const m = board.matches.find(m => m.ref === x.match); return m ? [matchCard(m, x.kind === 'called' ? p.called : p.suggestion)] : []; });
    if (view === 'results') items = [...board.matches].filter(m => m.status === 'finished').sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? '')).map(m => matchCard(m));
    if (view === 'standings') items = board.standings.flatMap(pool => {
      const chunks = tv ? Array.from({ length: Math.ceil(pool.rows.length / 3) }, (_, i) => pool.rows.slice(i * 3, i * 3 + 3)) : [pool.rows];
      return chunks.map((rows, chunk) => <section key={`${pool.number}-${chunk}`} className={card}>
        <h2 className="text-2xl font-semibold">{t.tournament.pool(poolLabel(pool.number - 1))}{chunks.length > 1 ? ` · ${chunk + 1}/${chunks.length}` : ''}</h2>
        {!pool.complete && <p>{p.unsettled}</p>}
        <ol className="divide-y divide-hairline">{rows.map(row => <li key={row.team} className="py-3">
          <p className={`${tv ? 'text-2xl' : 'text-lg'} font-semibold`}>{row.rank ?? '–'}. {name(row.team)}</p>
          <p>{a.played}: {row.played} · {a.wins}: {row.wins} · {a.losses}: {row.losses}</p>
          <p>{a.scored}: {row.scored} · {a.conceded}: {row.conceded} · {a.difference}: {row.difference}</p>
          {row.unresolved && <p className="text-danger">{a.unresolved}</p>}{!row.eligible && <p>{a.excluded}</p>}
          {board.qualifiers.some(q => q.team === row.team) && <p className="font-semibold">{p.qualified}</p>}
        </li>)}</ol>
      </section>);
    });
    if (view === 'bracket') items = board.bracket.filter(n => n.round === selectedRound).map(n => <article key={n.ref} className={card}>
      <h2 className="text-2xl font-semibold">{stage(n.stage)} {n.position}</h2>
      <p className="mt-3 font-semibold">{n.a ? name(n.a) : pendingSource(n.source_a)}</p>
      <p className="my-2">{p.versus}</p><p className="font-semibold">{n.b ? name(n.b) : pendingSource(n.source_b)}</p>
      {n.bye && <p className="mt-3">{p.bye}</p>}{n.winner && <p className="mt-3">{p.winner}: {name(n.winner)}</p>}
      {n.director_reviewed && <p>{p.resolved}</p>}
      {n.match && (() => { const m = board.matches.find(m => m.ref === n.match); return m ? <p className="mt-3">{t.tournamentDesk[m.status]} · {p.actual}: {m.games.map(g => `${g.a}–${g.b}`).join(' · ') || '–'}</p> : null; })()}
    </article>);
  }
  if (board && view === 'results') items.push(...board.outcomes.filter(o => !o.match).map((o, i) => <article key={`outcome-${i}`} className={card}><h2 className="text-2xl font-semibold">{name(o.team)}</h2><p>{a.administrative}: {a[o.kind]}</p><p>{o.stage === 'pool' ? a.labels.pool : a.bracket}</p></article>));
  const size = tv ? 2 : 12;
  const pages = Math.max(1, Math.ceil(items.length / size)), visiblePage = Math.min(page, pages - 1);
  useEffect(() => { if (!auto || !tv) return; const timer = setInterval(() => setPage(n => (n + 1) % pages), 12000); return () => clearInterval(timer); }, [auto, tv, pages]);
  async function fullscreen() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); setFullError(false); } catch { setFullError(true); } }
  return <main className={`min-h-dvh bg-page text-ink ${tv ? 'p-8 text-xl' : 'mx-auto max-w-3xl p-4 text-body'} [overflow-wrap:anywhere]`}>
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h1 className="text-3xl font-semibold">{board?.event.name ?? p.title}</h1>
        {board?.event.date && <p>{board.event.date}</p>}
        <p role="status" className={delayed ? 'text-danger' : 'text-muted'}>{delayed ? p.delayed : checkedAt ? p.connected : p.waiting}</p>
        <p className={tv ? 'text-xl' : 'text-sm'}>{p.checked}: {checkedAt ? new Date(checkedAt).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila' }) : '–'}</p>
        <p className={tv ? 'text-xl text-muted' : 'text-xs text-muted'}>{p.polling}</p>
      </div>
      <div className={`flex flex-wrap gap-2 ${tv ? '[&_button]:text-xl [&_a]:text-xl' : ''}`}><div className={tv ? '[&_button]:min-w-14 [&_button]:whitespace-nowrap' : ''}><LanguageSwitch /></div><Button variant="outline" size="md" onClick={refresh}>{p.refresh}</Button>
        <Button variant="outline" size="md" href={`/t/${code}${tv ? '' : '/tv'}`}>{tv ? p.phone : p.tv}</Button>
        {tv && <Button variant="outline" size="md" onClick={fullscreen}>{full ? p.exitFullscreen : p.fullscreen}</Button>}
      </div>
    </header>
    {tv && <p className="mb-3 text-muted">{fullError ? p.fullscreenError : p.hdmi}</p>}
    {!board ? <section className={card}><h2 className="text-2xl font-semibold">{p.unavailable}</h2><p>{p.unavailableHint}</p></section> : <>
      <nav aria-label={p.title} className={`mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5 ${tv ? '[&_button]:text-xl' : ''}`}>{views.map(v => <Button key={v} size="md" variant={v === view ? 'primary' : 'outline'} aria-pressed={v === view} onClick={() => { setView(v); setPage(0); }}>{p[v]}</Button>)}</nav>
      {board.champion && <p className="mb-4 text-2xl font-semibold">{a.champion}: {name(board.champion)}</p>}
      {board.qualification_pending && <p className="mb-4 text-danger">{p.review}</p>}
      {view === 'upcoming' && <p className="mb-4">{p.orderHint}</p>}
      {(view === 'standings' || view === 'bracket') && <div className="mb-4">
        {(!board.rules_confirmed || !board.standings.every(p => p.complete)) && <p>{p.provisional}</p>}
        <p>{p.qualification}: {p[board.qualification_state as 'ready'] ?? p.director_review}</p>
        {board.director_reviewed && <p>{p.resolved}</p>}
      </div>}
      {view === 'bracket' && rounds.length > 0 && <label className="mb-4 flex min-h-11 items-center gap-3">{p.round}
        <select aria-label={p.round} className="min-h-11 rounded-control border border-quiet bg-surface px-3" value={selectedRound} onChange={e => { setRound(rounds.indexOf(Number(e.target.value))); setPage(0); }}>{rounds.map(r => <option key={r} value={r}>{p.round} {r}</option>)}</select>
      </label>}
      <div className={`grid gap-4 ${tv ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {items.slice(visiblePage * size, (visiblePage + 1) * size)}
      </div>
      {!items.length && <p className={card}>{view === 'bracket' ? a.noBracket : p.empty}</p>}
      {(pages > 1 || tv) && <footer className={`mt-4 flex flex-wrap items-center justify-center gap-3 ${tv ? '[&_button]:text-xl' : ''}`}>
        <Button size="md" variant="outline" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)}>{p.previous}</Button>
        <span>{p.page} {visiblePage + 1} / {pages}</span><Button size="md" variant="outline" disabled={visiblePage === pages - 1} onClick={() => setPage(visiblePage + 1)}>{p.next}</Button>
        {tv && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} />{p.auto}</label>}
      </footer>}
    </>}
  </main>;
}
