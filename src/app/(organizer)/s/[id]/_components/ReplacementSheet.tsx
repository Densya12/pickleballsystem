"use client";

import { useEffect, useState } from "react";
import { BottomSheet, Button, Notice, SearchField } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { isCallable, type CallRules } from "@/lib/player/state";
import type { QueueEntry } from "@/lib/queue/data";
import { openPlayControlAction, suggestReplacementAction, type OpenPlayTarget } from "../_lib/open-play-actions";
import { useSessionFrame } from "./SessionFrame";

export type ReplacementTarget = OpenPlayTarget & { name: string };

export function ReplacementSheet({ target, queue, rules, onClose }: {
  target: ReplacementTarget;
  queue: readonly QueueEntry[];
  rules: CallRules;
  onClose: () => void;
}) {
  const t = useT();
  const { sessionId, busy, online, runOnline } = useSessionFrame();
  const [suggestion, setSuggestion] = useState<{ playerId?: string | null; error?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!online) return;
    let current = true;
    void suggestReplacementAction(sessionId, target).then((result) => {
      if (current) setSuggestion(result);
    }).catch(() => {
      if (current) setSuggestion({ error: t.live.onlineOnly });
    });
    return () => { current = false; };
  }, [online, sessionId, target, t.live.onlineOnly]);

  const candidates = queue.filter((p) => p.id !== target.playerId && isCallable(p, rules));
  const choice = candidates.find((p) => p.id === (selected ?? suggestion?.playerId));
  const search = query.trim().toLocaleLowerCase();
  const shown = candidates.filter((p) => p.name.toLocaleLowerCase().includes(search));
  async function save() {
    if (!choice || submitting) return;
    setSubmitting(true);
    const operationId = crypto.randomUUID();
    if (await runOnline(() => openPlayControlAction(sessionId, operationId, "replace", target,
      { id: choice.id, queuePos: choice.queueKey }, Boolean(target.gameId)), t.live.op1NeedsSignal)) onClose();
    setSubmitting(false);
  }

  return (
    <BottomSheet open onClose={onClose} title={t.live.op1Replace} subtitle={t.live.op1ReplaceName(target.name)} size="large"
      footer={<Button size="md" fullWidth disabled={!choice || busy || submitting}
        aria-label={choice ? t.live.op1ConfirmReplacement(choice.name) : undefined} onClick={() => void save()}>
        {t.live.op1Confirm}
      </Button>}
    >
      {target.gameId && <Notice kind="info">{t.live.op1FinalLineup}</Notice>}
      {!online && <Notice kind="error">{t.live.op1NeedsSignal}</Notice>}
      {suggestion?.error && <Notice kind="error">{suggestion.error}</Notice>}
      {target.courtId && choice && suggestion?.playerId && choice.id !== suggestion.playerId && (
        <p className="text-footnote text-secondary">{t.live.op1LevelWarning}</p>
      )}
      <SearchField label={t.live.op1Search} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      {!shown.length && <p className="text-subhead text-secondary">{t.live.op1NoCandidate}</p>}
      <div role="group" aria-label={t.live.op1Search} className="grid gap-1">
        {shown.map((p) => (
          <Button key={p.id} variant={choice?.id === p.id ? "secondary" : "ghost"} size="md" fullWidth
            className="justify-start text-left" aria-pressed={choice?.id === p.id} onClick={() => setSelected(p.id)}>
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {p.name}{p.id === suggestion?.playerId && <span className="block text-footnote text-secondary">{t.live.op1Suggested}</span>}
            </span>
          </Button>
        ))}
      </div>
    </BottomSheet>
  );
}
