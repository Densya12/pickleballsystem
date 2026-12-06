"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BottomSheet, Button, Input, Notice, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { fixtureCount, makePools, poolLabel, poolSizes, roundRobin, swapTeam, validDrawConfig, type Pool } from "@/lib/tournament/draw";
import type { RosterTeam } from "@/lib/tournament/roster";
import { confirmDrawAction } from "./actions";
import { DrawView } from "./DrawView";

type Preview = { pools: Pool[]; requestId: string };
export function DrawEditor({ id, revision, teams }: { id: string; revision: number; teams: RosterTeam[] }) {
  const { tournament: t } = useT();
  const router = useRouter();
  const [poolCount, setPoolCount] = useState(String(Math.min(8, Math.max(1, Math.floor(teams.length / 2)))));
  const [qualifiers, setQualifiers] = useState("2");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const sizes = poolSizes(teams.length, Number(poolCount));
  const valid = validDrawConfig(teams.length, Number(poolCount), Number(qualifiers));
  const total = sizes.reduce((sum, size) => sum + fixtureCount(size), 0);
  const fixtures = preview?.pools.flatMap((p) => roundRobin(p.team_ids, p.number)) ?? [];

  function generate(random: boolean) {
    const pools = makePools(teams.map((team) => team.id), Number(poolCount), random
      ? () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000 : undefined);
    setPreview({ pools, requestId: crypto.randomUUID() });
    setError("");
  }

  return <div className="flex flex-col gap-6">
    <Section id="draw-config" label={t.drawTitle}>
      <p className="mb-2 text-footnote text-muted">{t.drawHint}</p>
      <p className="mb-4 text-footnote text-muted">{t.sample}</p>
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
        <Input label={t.poolCount} type="number" min={1} max={32} step={1} inputMode="numeric" value={poolCount}
          onChange={(e) => { setPoolCount(e.target.value); setPreview(null); setError(""); }} />
        <Input label={t.qualifiers} type="number" min={1} max={64} step={1} inputMode="numeric" value={qualifiers}
          onChange={(e) => { setQualifiers(e.target.value); setPreview(null); setError(""); }} />
        {!valid && <Notice kind="error">{t.configError}</Notice>}
        {sizes.length > 0 && <section aria-label={t.sizesTitle}>
          <h3 className="text-footnote font-semibold">{t.sizesTitle}</h3>
          <ul className="mt-2 flex flex-col gap-1 text-footnote">
            {sizes.map((size, i) => <li key={i}>{t.pool(poolLabel(i))}: {t.poolSummary(size, fixtureCount(size))}</li>)}
          </ul>
        </section>}
        {valid && <p className="text-footnote font-semibold" role="status">{t.drawSummary(total, sizes.length * Number(qualifiers))}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!valid} onClick={() => generate(true)}>{t.randomDraw}</Button>
          <Button variant="outline" disabled={!valid} onClick={() => generate(false)}>{t.manualDraw}</Button>
        </div>
      </fieldset>
    </Section>
    {error && <Notice kind="error">{error}</Notice>}
    {error && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}
    {preview && <Section id="draw-preview" label={t.previewPools}>
      <fieldset disabled={pending} className="min-w-0">
        <DrawView pools={preview.pools} fixtures={fixtures} teams={teams} onSwap={(pool, slot, teamId) => {
          setPreview({ pools: swapTeam(preview.pools, pool, slot, teamId), requestId: crypto.randomUUID() });
          setError("");
        }} />
        <Button variant="primary" size="lg" fullWidth className="mt-5" onClick={() => setConfirm(true)}>{t.reviewDraw}</Button>
      </fieldset>
    </Section>}
    <BottomSheet open={confirm} onClose={() => setConfirm(false)} title={t.confirmTitle}>
      <p className="text-footnote">{t.confirmBody}</p>
      <Button disabled={pending} onClick={() => {
        if (!preview) return;
        start(async () => {
          try {
            const result = await confirmDrawAction(id, revision, preview.requestId, Number(qualifiers), preview.pools.map((p) => p.team_ids));
            if (result.error) { setError(result.error); setConfirm(false); }
            // T7 (deferred from Batch B): back on the event home, whose Next card now says "Set scoring rules".
            else router.push(`/admin/tournaments/${id}`);
          } catch { setError(t.drawError); setConfirm(false); }
        });
      }}>{pending ? t.confirming : t.confirmDraw}</Button>
      <Button variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>{t.cancel}</Button>
    </BottomSheet>
  </div>;
}
