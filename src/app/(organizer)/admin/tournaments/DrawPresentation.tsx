"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { drawPlaces, resumeDraw } from "@/lib/tournament/bowl-draw";
import type { SavedDraw } from "@/lib/tournament/draw";
import { poolLabel, poolSizes } from "@/lib/tournament/draw";
import { cardNames } from "@/lib/tournament/public-board/names";
import type { RosterTeam } from "@/lib/tournament/roster";
import { useT } from "@/lib/i18n/client";
import { DrawPlaces } from "./DrawPlaces";
import { useDrawSnapshot } from "./useDrawSnapshot";

const HIGHLIGHT_MS = 5_000;

export function DrawPresentation({ id, name, revision, teams, saved }: {
  id: string; name: string; revision: number; teams: RosterTeam[]; saved: SavedDraw | null;
}) {
  const { tournament: t } = useT();
  const b = t.bowl;
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const raw = useDrawSnapshot(id);
  const working = resumeDraw(raw ?? null, revision, teams.map((team) => team.id));
  const receivedDraft = useRef(false);
  const hasDraft = working !== null;
  const [clock, setClock] = useState(() => Date.now());
  const latest = saved ? undefined : working?.lastPlacement;
  const expiresAt = latest ? latest.at + HIGHLIGHT_MS : 0;
  useEffect(() => {
    if (!expiresAt) return;
    const remaining = Math.max(0, Math.min(HIGHLIGHT_MS, expiresAt - Date.now()));
    const timer = window.setTimeout(() => setClock(expiresAt), remaining);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useEffect(() => {
    if (hasDraft) receivedDraft.current = true;
    else if (raw === null && receivedDraft.current) {
      receivedDraft.current = false;
      router.refresh();
    }
  }, [hasDraft, raw, router]);

  const names = new Map(teams.map((team) => [team.id, team.name]));
  const shorten = cardNames(teams.map((team) => team.name));
  const label = (team: string, short = false) => short ? shorten(names.get(team) ?? "") : names.get(team) ?? "";
  const slots = saved?.pools.flatMap((pool) => pool.team_ids) ?? working?.slots ?? [];
  const sizes = saved?.pools.map((pool) => pool.team_ids.length) ?? poolSizes(teams.length, working?.pools ?? 0);
  const highlighted = latest && expiresAt > clock ? latest.index : undefined;
  const place = highlighted === undefined ? undefined : drawPlaces(sizes)[highlighted];
  const newTeam = highlighted === undefined ? null : slots[highlighted];
  const href = `/admin/tournaments/${id}/draw`;
  return <dialog ref={ref} aria-labelledby="presentation-title" onCancel={(event) => { event.preventDefault(); router.push(href); }}
    className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-auto border-0 bg-hero p-0 text-on-hero">
    <div className="draw-projector mx-auto grid gap-2 px-4 py-3 lg:px-6 2xl:gap-3 2xl:px-9 2xl:py-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-subhead">{b.presentation}</p>
          <h1 id="presentation-title" className="text-title1 font-semibold">{name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-title2 font-semibold tabular-nums">{saved ? t.drawn : b.progress(slots.filter(Boolean).length, teams.length)}</p>
          <Button href={href} variant="lime" size="md">{b.backToDraw}</Button>
        </div>
      </header>
      <div aria-live="polite" aria-atomic="true" className="draw-projector-banner grid min-w-0 items-center">
        {place && newTeam && <p key={expiresAt} data-draw-announcement
          className="draw-projector-announcement rounded-card bg-accent px-3 py-1.5 text-center font-bold text-on-accent [overflow-wrap:anywhere]">
          {b.placedIn(label(newTeam, true), t.pool(poolLabel(place.pool)))}
        </p>}
      </div>
      {sizes.length ? <DrawPlaces presentation highlighted={highlighted} sizes={sizes} slots={slots} active={saved ? null : working?.cursor ?? null} label={label} />
        : raw !== undefined && <p className="text-title2">{b.presentEmpty}</p>}
    </div>
  </dialog>;
}
