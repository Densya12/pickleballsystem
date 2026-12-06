"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Notice, Toggle } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { RosterTeam } from "@/lib/tournament/roster";
import { applyMapping, columns, detectMapping, firstRow, withHeader, type Layout, type Mapping } from "@/lib/tournament/upload/layout";
import type { Extracted, Grid } from "@/lib/tournament/upload/tabular";
import { UPLOAD_LIMITS, type UploadRow } from "@/lib/tournament/upload/types";
import { importUploadedRosterAction } from "./actions";
import { RosterPreview } from "./RosterPreview";

const select = "min-h-11 w-full rounded-control border border-field bg-surface px-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus";

/**
 * T7 step 13 (Kenji's decision, Dec 5 2026): upload any organizer's list.
 * The file is read on this app's server (T1b, unchanged); the page shows the
 * detected columns, the organizer can change them, then previews and saves
 * through the same checks and import RPC.
 */
export function UploadRoster({ tournamentId, revision, teams, onSaved }: { tournamentId: string; revision: number; teams: RosterTeam[]; onSaved: (n: number) => void }) {
  const { rosterUpload: u, tournament: t, tournamentTeams: m } = useT();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const [found, setFound] = useState<Extracted | null>(null);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  // The heading row each table was detected with (null: none found), for the headings switch (T7-QA-02).
  const [detected, setDetected] = useState<(number | null)[]>([]);
  const [preview, setPreview] = useState<{ rows: UploadRow[]; key: number } | null>(null);
  const [mappingError, setMappingError] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { requestRef.current?.abort(); }, []);
  useEffect(() => {
    let active = true;
    const url = file ? URL.createObjectURL(file) : "";
    queueMicrotask(() => { if (active) setSourceUrl(url); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [file]);

  function choose(next: File | null) {
    requestRef.current?.abort(); requestRef.current = null;
    setFile(next); setFound(null); setMappings([]); setPreview(null); setError(""); setMappingError(""); setReading(false);
    if (next) void read(next);
  }
  async function read(next: File) {
    if (next.size > UPLOAD_LIMITS.bytes) { setError(u.errors.size); return; }
    const controller = new AbortController(); requestRef.current = controller;
    setReading(true);
    try {
      const response = await fetch(`/admin/tournaments/${tournamentId}/roster-file`, { method: "POST", body: next, signal: controller.signal,
        headers: { "Content-Type": "application/octet-stream", "X-Roster-Filename": encodeURIComponent(next.name), "X-Roster-Revision": String(revision) } });
      const result = await response.json() as Partial<Extracted> & { error?: string };
      if (controller.signal.aborted) return;
      if (response.ok && result.grids && result.loose) {
        setFound({ grids: result.grids, loose: result.loose });
        const found = result.grids.map(detectMapping);
        setMappings(found); setDetected(found.map((x) => x.header));
        // Only loose text (no table): nothing to map, straight to the preview.
        if (!result.grids.length) setPreview({ rows: result.loose, key: Date.now() });
      } else setError(result.error ?? u.failed);
    } catch { if (!controller.signal.aborted) setError(u.failed); }
    finally { if (requestRef.current === controller) { setReading(false); requestRef.current = null; } }
  }
  function remap(i: number, next: Mapping) {
    setMappings((all) => all.map((x, j) => (j === i ? next : x)));
    setPreview(null); setMappingError("");
  }
  function showPreview() {
    if (!found) return;
    if (mappings.some((x) => !x.players.length)) { setMappingError(m.choosePlayers); return; }
    setMappingError("");
    setPreview({ rows: [...found.grids.flatMap((g, i) => applyMapping(g, mappings[i])), ...found.loose], key: Date.now() });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-footnote text-muted">{m.uploadHelp}</p>
      <Input label={u.file} type="file" accept=".xlsx,.csv,.docx,.pdf" hint={u.limits} onChange={(e) => choose(e.target.files?.[0] ?? null)} />
      <p className="text-footnote text-muted">{u.privacy}</p>
      {file && sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" download={file.name.toLowerCase().endsWith(".pdf") ? undefined : file.name} className="min-h-11 break-all py-2 text-footnote underline">{u.original}: {file.name}</a>}
      {reading && <p role="status" className="text-footnote font-medium text-secondary">{m.reading}</p>}
      {error && <Notice kind="error">{error}</Notice>}
      {(error === t.stale || error === t.locked) && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}

      {found && found.grids.length > 0 && (
        <section aria-label={m.columnsTitle} className="flex flex-col gap-4 rounded-group bg-surface p-4">
          <div className="flex flex-col gap-1">
            <h3 className="text-title3">{m.columnsTitle}</h3>
            <p className="text-footnote text-muted">{m.columnsHint}</p>
          </div>
          {found.grids.map((grid, i) => (
            <MappingFields key={i} grid={grid} mapping={mappings[i]} detected={detected[i] ?? null} title={found.grids.length > 1 ? u.source(grid.source) || m.theList : null} onChange={(next) => remap(i, next)} />
          ))}
          {found.loose.length > 0 && <p className="text-footnote text-secondary">{m.looseText(found.loose.length)}</p>}
          {mappingError && <Notice kind="error">{mappingError}</Notice>}
          <Button variant="outline" size="md" className="self-start" onClick={showPreview}>{m.previewTeams}</Button>
        </section>
      )}

      {preview && (
        <RosterPreview key={preview.key} initial={preview.rows} existing={teams}
          onSave={async (rows, duplicatesReviewed) => {
            const result = await importUploadedRosterAction(tournamentId, revision, rows, duplicatesReviewed);
            if (!result.error) onSaved(rows.length);
            return result;
          }} />
      )}
    </div>
  );
}

/** One table's mapping: what a row is, the team column, the player columns, and what's left out. */
function MappingFields({ grid, mapping, detected, title, onChange }: { grid: Grid; mapping: Mapping; detected: number | null; title: string | null; onChange: (m: Mapping) => void }) {
  const { tournamentTeams: m } = useT();
  const id = useId();
  const cols = columns(grid, mapping.header);
  const first = firstRow(grid);
  const firstValues = first === null ? "" : grid.rows[first].cells.map((c) => c.text.trim()).filter(Boolean).join(" · ");
  const unused = cols.filter((c) => c.index !== mapping.team && !mapping.players.includes(c.index)).map((c) => c.label);
  const togglePlayer = (index: number, on: boolean) =>
    onChange({ ...mapping, players: on ? [...mapping.players, index] : mapping.players.filter((p) => p !== index) });
  return (
    <div className="flex flex-col gap-4" data-mapping={mapping.layout}>
      {title && <h4 className="font-semibold">{title}</h4>}
      {/* T7-QA-02: always say whether the first row is headings; preset from detection. */}
      <Toggle label={m.headerLabel} description={m.headerHint} checked={mapping.header !== null}
        onCheckedChange={(on) => onChange(withHeader(grid, mapping, on, detected))} />
      {/* When no headings were found, show the row in question so the organizer sees what would become a team. */}
      {detected === null && first !== null && (
        <p className="text-footnote text-secondary [overflow-wrap:anywhere]">
          {mapping.header === null ? m.firstRowTeam(first + 1, firstValues) : m.firstRowHeadings(first + 1, firstValues)}
        </p>
      )}
      {mapping.header === null && <p className="text-footnote text-secondary">{m.noHeader}</p>}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-footnote font-medium text-secondary">{m.rowIs}</legend>
        {(["teams", "players"] as Layout[]).map((layout) => (
          <label key={layout} className="flex min-h-11 items-center gap-3">
            <input type="radio" name={`${id}-layout`} className="size-5 shrink-0 accent-ink" checked={mapping.layout === layout}
              disabled={layout === "players" && mapping.team === null} onChange={() => onChange({ ...mapping, layout })} />
            {m.layouts[layout]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-team`} className="text-footnote font-medium text-secondary">{m.teamColumn}</label>
        <select id={`${id}-team`} className={select} value={mapping.team ?? ""} onChange={(e) => {
          const team = e.target.value === "" ? null : Number(e.target.value);
          onChange({ ...mapping, team, players: mapping.players.filter((p) => p !== team), layout: team === null ? "teams" : mapping.layout });
        }}>
          <option value="">{m.noTeamColumn}</option>
          {cols.map((c) => <option key={c.index} value={c.index}>{m.column(c.label, c.sample)}</option>)}
        </select>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-footnote font-medium text-secondary">{mapping.layout === "players" ? m.nameColumns : m.playerColumns}</legend>
        {cols.filter((c) => c.index !== mapping.team).map((c) => (
          <label key={c.index} className="flex min-h-11 items-center gap-3 [overflow-wrap:anywhere]">
            <input type="checkbox" className="size-5 shrink-0 accent-ink" checked={mapping.players.includes(c.index)} onChange={(e) => togglePlayer(c.index, e.target.checked)} />
            {m.column(c.label, c.sample)}
          </label>
        ))}
      </fieldset>
      {unused.length > 0 && <p className="text-footnote text-muted">{m.notUsed(unused)}</p>}
    </div>
  );
}
