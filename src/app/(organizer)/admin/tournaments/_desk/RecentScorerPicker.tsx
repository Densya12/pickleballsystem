"use client";

import { useEffect, useState } from "react";
import { BottomSheet, Button, Notice, SearchField } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";

type Candidate = { name: string | null; email: string };

export function RecentScorerPicker({ onClose, onPick }: { onClose: () => void; onPick: (email: string) => void }) {
  const { tournamentFlow: f } = useT();
  const [query, setQuery] = useState("");
  const search = query.trim();
  const [results, setResults] = useState<{ search: string; accounts: Candidate[] | null } | null>(null);
  const matches = results?.search === search ? results : null;

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { data, error } = await createClient().rpc("admin_recent_tournament_scorers", { p_search: search }).abortSignal(abort.signal);
        if (!abort.signal.aborted) setResults({ search, accounts: error ? null : data });
      } catch {
        if (!abort.signal.aborted) setResults({ search, accounts: null });
      }
    }, search ? 180 : 0);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [search]);

  return <BottomSheet open size="large" title={f.recentScorers} subtitle={f.recentScorersHint} onClose={onClose}>
    <SearchField label={f.searchScorers} value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
    {!matches ? <p role="status" className="text-subhead text-secondary">{f.searchingScorers}</p>
      : !matches.accounts ? <Notice kind="error">{f.recentScorersError}</Notice>
      : matches.accounts.length === 0 ? <p className="text-subhead text-secondary">{f.noRecentScorers}</p>
      : <ul className="divide-y divide-hairline rounded-group bg-surface">
        {matches.accounts.map(({ name, email }) => <li key={email}>
          <Button variant="ghost" size="md" fullWidth className="items-start justify-start" onClick={() => onPick(email)}>
            <span className="min-w-0 text-left [overflow-wrap:anywhere]">
              {name && <span className="block font-semibold">{name}</span>}
              <span className={name ? "block text-subhead text-secondary" : undefined}>{email}</span>
            </span>
          </Button>
        </li>)}
      </ul>}
  </BottomSheet>;
}
