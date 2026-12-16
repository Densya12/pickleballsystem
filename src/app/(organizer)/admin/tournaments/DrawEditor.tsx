"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BottomSheet, Button, Notice, RadioGroup, SearchField } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import {
  changeOrder, drawPlaces, placeTeam, resumeDraw, returnTeam, startDraw, swapPlaces, undoDraw, type BowlDraw,
} from "@/lib/tournament/bowl-draw";
import { fixtureCount, makePools, poolLabel, poolSizes, validDrawConfig } from "@/lib/tournament/draw";
import { cardNames } from "@/lib/tournament/public-board/names";
import type { RosterTeam } from "@/lib/tournament/roster";
import { confirmDrawAction } from "./actions";
import { DrawPlaces } from "./DrawPlaces";
import { useDrawSnapshot, writeDrawSnapshot } from "./useDrawSnapshot";

function Stepper({ label, value, max, onChange }: {
  label: string; value: string; max: number; onChange: (value: string) => void;
}) {
  const { tournament: { bowl: b } } = useT();
  const field = useId();
  const number = Number(value);
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2.5">
    <label htmlFor={field} className="text-body font-medium [overflow-wrap:anywhere]">{label}</label>
    <div className="flex max-w-full items-center gap-1">
      <Button variant="chip" size="md" className="min-w-11 px-2" aria-label={b.minus(label)}
        disabled={number <= 1} onClick={() => onChange(String(Math.min(max, number - 1)))}>−</Button>
      <input id={field} type="number" inputMode="numeric" min={1} max={max} value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-14 min-w-0 rounded-control border border-field bg-surface px-1 text-center text-body tabular-nums focus-visible:outline-3 focus-visible:outline-focus [&::-webkit-inner-spin-button]:appearance-none" />
      <Button variant="chip" size="md" className="min-w-11 px-2" aria-label={b.plus(label)}
        disabled={number >= max} onClick={() => onChange(String(Math.max(1, number + 1)))}>+</Button>
    </div>
  </div>;
}

const searchKey = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const teamOrder = new Intl.Collator("fil", { sensitivity: "base", numeric: true });
type Step = "format" | "entry" | "review";

export function DrawEditor({ id, revision, teams }: { id: string; revision: number; teams: RosterTeam[] }) {
  const { tournament: t } = useT();
  const b = t.bowl;
  const router = useRouter();
  const [poolCount, setPoolCount] = useState(String(Math.min(8, Math.max(1, Math.floor(teams.length / 2)))));
  const [qualifiers, setQualifiers] = useState("2");
  const [step, setStep] = useState<Step>("format");
  const [dismissedResume, dismissResume] = useState(false);
  const [working, setWorking] = useState<BowlDraw | null>(null);
  const [replaced, setReplaced] = useState<"bowl" | "random" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [pending, start] = useTransition();
  const requestId = useRef<string | null>(null);
  const searchInput = useRef<HTMLDivElement>(null);
  const ids = teams.map((team) => team.id);
  const raw = useDrawSnapshot(id);
  const saved = resumeDraw(raw ?? null, revision, ids);
  const sizes = poolSizes(teams.length, step === "format" ? Number(poolCount) : working?.pools ?? 0);
  const total = sizes.reduce((sum, size) => sum + fixtureCount(size), 0);
  const valid = validDrawConfig(teams.length, Number(poolCount), Number(qualifiers));
  const minSize = Math.min(...sizes);
  const uneven = sizes.some((size) => size !== minSize);
  const shortName = cardNames(teams.map((team) => team.name));
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const label = (team: string, short = false) => short ? shortName(names.get(team) ?? "") : names.get(team) ?? "";
  const placed = new Set(working?.slots.filter((team) => team !== null));
  const active = working?.cursor == null ? null : drawPlaces(sizes)[working.cursor];
  const activeCode = active ? `${poolLabel(active.pool)}${active.slot + 1}` : null;

  function update(draw: BowlDraw) {
    setWorking(draw);
    setError("");
    requestId.current = null;
    setStorageError(!writeDrawSnapshot(id, revision, draw));
  }

  function generate(mode: "bowl" | "random") {
    const random = mode === "random" ? makePools(ids, Number(poolCount),
      () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000) : undefined;
    update(startDraw(ids.length, Number(poolCount), Number(qualifiers), random));
    setSelected(null);
    setQuery("");
    goTo(random ? "review" : "entry");
    setReplaced(null);
  }

  function resume(draw: BowlDraw) {
    setPoolCount(String(draw.pools));
    setQualifiers(String(draw.qualifiers));
    setWorking(draw);
    setSelected(null);
    setQuery("");
    goTo(draw.mode === "random" ? "review" : "entry");
  }

  function chooseMode(mode: "bowl" | "random") {
    if (working && placed.size) {
      if (working.mode === mode && working.pools === Number(poolCount) && working.qualifiers === Number(qualifiers)) resume(working);
      else setReplaced(mode);
    } else generate(mode);
  }

  function lock() {
    if (!working || placed.size !== teams.length) return;
    const draw = working;
    const key = requestId.current ?? crypto.randomUUID();
    requestId.current = key;
    let offset = 0;
    const pools = sizes.map((size) => {
      const teamIds = draw.slots.slice(offset, offset + size) as string[];
      offset += size;
      return teamIds;
    });
    start(async () => {
      try {
        const result = await confirmDrawAction(id, revision, key, draw.qualifiers, pools);
        if (result.error) {
          setError(result.error);
          setConfirm(false);
        } else {
          writeDrawSnapshot(id, revision, null);
          window.scrollTo(0, 0);
          router.refresh();
        }
      } catch {
        setError(t.drawError);
        setConfirm(false);
      }
    });
  }

  const summary = valid && b.summary(teams.length, sizes.length, uneven ? null : minSize, total, sizes.length * Number(qualifiers));
  const previewSummary = step !== "format" && working
    ? b.summary(teams.length, sizes.length, uneven ? null : minSize, total, sizes.length * working.qualifiers) : null;
  function goTo(next: Step) {
    setStep(next);
    window.scrollTo(0, 0);
  }

  const remaining = teams
    .filter((team) => !placed.has(team.id) && searchKey(team.name).includes(searchKey(query)))
    .sort((left, right) => teamOrder.compare(shortName(left.name), shortName(right.name))
      || teamOrder.compare(left.name, right.name) || left.id.localeCompare(right.id));
  const chooseSlot = (index: number) => {
    if (!working) return;
    if (step === "entry") {
      update(working.slots[index] ? returnTeam(working, index) : { ...working, cursor: index });
    } else if (selected === null) {
      setSelected(index);
    } else {
      if (selected !== index) update(swapPlaces(working, selected, index));
      setSelected(null);
    }
  };

  return <div className="flex flex-col gap-4">
    {storageError && <Notice kind="warning">{b.storageError}</Notice>}
    {error && <div className="flex flex-wrap items-center gap-2">
      <Notice kind="error">{error}</Notice>
      <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>
    </div>}
    {step === "format" && <section aria-label={b.format} className="grid max-w-2xl gap-3">
      <h2 className="text-title3 font-semibold">{b.format}</h2>
      <div className="divide-y divide-hairline rounded-group bg-surface px-4">
        <Stepper label={t.poolCount} value={poolCount} max={Math.max(1, Math.floor(teams.length / 2))} onChange={setPoolCount} />
        <Stepper label={t.qualifiers} value={qualifiers} max={sizes.length ? minSize : 1} onChange={setQualifiers} />
      </div>
      {summary ? <p role="status" className="text-headline">{summary}</p> : <Notice kind="error">{t.configError}</Notice>}
      {uneven && <Notice kind="warning">{b.uneven(sizes)}</Notice>}
      {valid && Number(qualifiers) === minSize && <Notice kind="warning">{b.unsafeResize}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!valid || raw === undefined} onClick={() => chooseMode("bowl")}>{b.bowl}</Button>
        <Button variant="outline" disabled={!valid || raw === undefined} onClick={() => chooseMode("random")}>{b.random}</Button>
      </div>
    </section>}
    {step !== "format" && working && <section aria-label={step === "review" ? b.review : b.bowl} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-title3 font-semibold">{step === "review" ? b.review : b.bowl}</h2>
          <p className="text-subhead text-secondary">{previewSummary}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="chip" size="md" disabled={pending} onClick={() => goTo("format")}>{b.configure}</Button>
          {working.mode === "bowl" && <Button href={`/admin/tournaments/${id}/draw?present=1`} prefetch={false}
            target="_blank" rel="noopener" variant="outline" size="md" aria-label={b.present}>
            <span className="lg:hidden">{b.projector}</span><span className="hidden lg:inline">{b.present}</span>
          </Button>}
        </div>
      </div>
      {step === "entry" ? <>
        <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
          <aside aria-label={b.available} className="sticky top-[calc(53px+env(safe-area-inset-top))] z-10 grid min-w-0 gap-2 rounded-card bg-page pb-2 lg:col-start-2 lg:row-start-1 lg:bg-surface lg:p-3">
            <p role="status" className="flex flex-wrap justify-between gap-x-2 text-headline">
              <span>{b.progress(placed.size, teams.length)}</span>
              {activeCode && <span className="text-subhead">{b.active(activeCode)}</span>}
            </p>
            <RadioGroup look="segmented" className="max-w-lg" name="bowl-order" legend={b.order} value={working.order}
              options={[{ value: "pool", label: b.poolOrder }, { value: "rotation", label: b.rotation }]}
              onValueChange={(order) => update(changeOrder(working, order))} />
            {placed.size === teams.length ? <p className="text-subhead">{b.allPlaced}</p> : <>
              <div ref={searchInput}>
                <SearchField label={b.search} value={query} onChange={(event) => setQuery(event.target.value)} />
              </div>
              <div className="grid max-h-[min(22svh,10rem)] min-w-0 grid-cols-2 content-start gap-1 overflow-y-auto overscroll-contain p-1 lg:max-h-[48svh]">
                {remaining.map((team) => (
                  <Button key={team.id} variant="chip" size="md" aria-label={b.placeLabel(team.name)}
                    className="min-w-0 px-2"
                    onClick={(event) => {
                      update(placeTeam(working, team.id, Date.now()));
                      setQuery("");
                      if (event.detail === 0) searchInput.current?.querySelector("input")?.focus();
                    }}>{label(team.id, true)}</Button>
                ))}
                {query && !remaining.length &&
                  <p className="col-span-full text-subhead">{b.noMatches}</p>}
              </div>
            </>}
            <div className="flex flex-wrap gap-2">
              <Button variant="chip" size="md" disabled={!working.history.length} onClick={() => update(undoDraw(working))}>{b.undo}</Button>
              <Button size="md" disabled={placed.size !== teams.length}
                onClick={() => { setSelected(null); goTo("review"); }}>{b.review}</Button>
            </div>
          </aside>
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <DrawPlaces sizes={sizes} slots={working.slots} active={working.cursor} label={label} onPlace={chooseSlot} />
          </div>
        </div>
      </> : <>
        <p className="text-subhead text-secondary">{b.selectSwap}</p>
        <fieldset disabled={pending} className="min-w-0">
          <DrawPlaces sizes={sizes} slots={working.slots} active={null} selected={selected} label={label} onPlace={chooseSlot} />
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending} onClick={() => setConfirm(true)}>{b.lock}</Button>
          {working.mode === "bowl" ?
            <Button variant="outline" disabled={pending} onClick={() => goTo("entry")}>{b.backToEntry}</Button> :
            <Button variant="outline" disabled={pending} onClick={() => setReplaced("random")}>{b.reroll}</Button>}
        </div>
      </>}
    </section>}
    <BottomSheet open={step === "format" && !working && !dismissedResume && Boolean(saved)} onClose={() => { if (saved) resume(saved); }} title={b.resumeTitle}>
      {saved && <p>{b.progress(saved.slots.filter(Boolean).length, teams.length)}</p>}
      <Button onClick={() => { if (saved) resume(saved); }}>{b.resume}</Button>
      <Button variant="outline" onClick={() => { dismissResume(true); setStorageError(!writeDrawSnapshot(id, revision, null)); }}>{b.startOver}</Button>
    </BottomSheet>
    <BottomSheet open={replaced !== null} onClose={() => setReplaced(null)} title={b.replaceTitle}>
      <p>{step === "review" ? b.reshuffleBody : b.replaceBody}</p>
      <Button onClick={() => { if (replaced) generate(replaced); }}>{b.replace}</Button>
      <Button variant="outline" onClick={() => setReplaced(null)}>{t.cancel}</Button>
    </BottomSheet>
    <BottomSheet open={confirm} onClose={() => setConfirm(false)} title={t.confirmTitle}>
      <p className="text-subhead">{t.confirmBody}</p>
      <Button disabled={pending} onClick={lock}>{pending ? t.confirming : t.confirmDraw}</Button>
      <Button variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>{t.cancel}</Button>
    </BottomSheet>
  </div>;
}
