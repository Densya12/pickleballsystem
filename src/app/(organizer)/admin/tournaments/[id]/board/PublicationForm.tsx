'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Notice } from '@/components/ui';
import { useT } from '@/lib/i18n/client';
import { savePublication } from './actions';
export function PublicationForm({ id, revision, enabled, showPlayers }: { id: string; revision: number; enabled: boolean; showPlayers: boolean }) {
  const p = useT().publicBoard, router = useRouter();
  const [on, setOn] = useState(enabled), [players, setPlayers] = useState(showPlayers), [consent, setConsent] = useState(false);
  const [error, setError] = useState(false), [pending, start] = useTransition();
  return <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); start(async () => {
    try { const result = await savePublication(id, revision, on, players, consent); if (!result.ok) setError(true); else router.refresh(); } catch { setError(true); }
  }); }}>
    <p>{p.privacy}</p><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} />{p.enabled}</label>
    <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={players} onChange={e => { setPlayers(e.target.checked); setConsent(false); }} />{p.players}</label>
    {players && !showPlayers && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />{p.consent}</label>}
    {error && <Notice kind="error">{p.error}</Notice>}
    <Button type="submit" disabled={pending || (players && !showPlayers && !consent)}>{p.save}</Button>
  </form>;
}
