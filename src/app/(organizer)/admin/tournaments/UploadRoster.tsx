"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice, Toggle } from "@/components/ui";
import { FileField } from "@/components/ui/FileField";
import { useT } from "@/lib/i18n/client";
import { matchCategory, NO_CATEGORIES, type EventCategories, type RosterTeam } from "@/lib/tournament/roster";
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
/** T8 batch 5: the file's category cells as the event's labels; cells that aren't one are left unset and listed. */
function withCategories(rows: UploadRow[], labels: string[]): UploadRow[] {
  return rows.map((row) => {
    if (!row.entry.categories) return row;
    if (!labels.length) return { ...row, entry: { name: row.entry.name, players: row.entry.players } };
    const unknown = new Set<string>();
    const categories = row.entry.categories.map((raw) => {
      const label = matchCategory(raw, labels);
      if (raw?.trim() && !label) unknown.add(raw.trim());
      return label;
    });
    return { ...row, entry: { ...row.entry, categories }, ...(unknown.size ? { unknownCategories: [...unknown] } : {}) };
  });
}

export function UploadRoster({ tournamentId, revision, teams, onSaved, expectedPlayers = null, categories = NO_CATEGORIES }: {
  tournamentId: string; revision: number; teams: RosterTeam[]; expectedPlayers?: number | null; categories?: EventCategories; onSaved: (n: number) => void;
}) {
  const { rosterUpload: u, tournament: t, tournamentTeams: m } = useT();
  const router = useRouter();
  const mappingPanel = useRef<HTMLDetailsElement>(null);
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
        // The Category column is only looked for when the event has categories (T8 batch 5).
        const found = result.grids.map((grid) => detectMapping(grid, { category: categories.labels.length > 0 }));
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
    if (mappingPanel.current) mappingPanel.current.open = false;
    setPreview({ rows: withCategories([...found.grids.flatMap((g, i) => applyMapping(g, mappings[i])), ...found.loose], categories.labels), key: Date.now() });
  }

  return (
    <div className="flex flex-col gap-4">
      {!file && <p className="text-footnote text-muted">{m.uploadHelp}</p>}
      <FileField label={u.file} choose={m.chooseFile} replace={m.replaceFile} file={file} accept=".xlsx,.csv,.docx,.pdf" hint={u.limits} showHint={!found} onChange={choose}
        detail={file ? [
          file.size < 1024 ? `${file.size} B` : `${Math.ceil(file.size / 1024)} KB`,
          found && m.fileRows(found.grids.reduce((n, grid) => n + grid.rows.length, found.loose.length)),
        ].filter(Boolean).join(" · ") : undefined} />
      {!found && <p className="text-footnote text-muted">{u.privacy}</p>}
      {file && sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" download={file.name.toLowerCase().endsWith(".pdf") ? undefined : file.name} className="inline-flex min-h-11 items-center self-start text-footnote text-tint underline">{u.original}</a>}
      {reading && <p role="status" className="text-footnote font-medium text-secondary">{m.reading}</p>}
      {error && <Notice kind="error">{error}</Notice>}
      {(error === t.stale || error === t.locked) && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}

      {found && found.grids.length > 0 && (
        <details key={file?.name} ref={mappingPanel} open className="rounded-group bg-surface">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-title3 font-semibold">{m.columnsTitle}</summary>
          <section aria-label={m.columnsTitle} className="flex min-w-0 flex-col gap-4 px-4 pb-4">
            <p className="text-footnote text-muted">{m.columnsHint}</p>
            {found.grids.map((grid, i) => (
              <MappingFields key={i} grid={grid} mapping={mappings[i]} detected={detected[i] ?? null} withCategory={categories.labels.length > 0} title={found.grids.length > 1 ? u.source(grid.source) || m.theList : null} onChange={(next) => remap(i, next)} />
            ))}
            {found.loose.length > 0 && <p className="text-footnote text-secondary">{m.looseText(found.loose.length)}</p>}
            {mappingError && <Notice kind="error">{mappingError}</Notice>}
            <Button variant="outline" size="md" className="self-start" onClick={showPreview}>{m.previewTeams}</Button>
          </section>
        </details>
      )}

      {preview && (
        <RosterPreview key={preview.key} initial={preview.rows} existing={teams} expectedPlayers={expectedPlayers} categories={categories}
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
function MappingFields({ grid, mapping, detected, title, withCategory, onChange }: { grid: Grid; mapping: Mapping; detected: number | null; title: string | null; withCategory: boolean; onChange: (m: Mapping) => void }) {
  const { tournamentTeams: m } = useT();
  const id = useId();
  const cols = columns(grid, mapping.header);
  const first = firstRow(grid);
  const firstValues = first === null ? "" : grid.rows[first].cells.map((c) => c.text.trim()).filter(Boolean).join(" · ");
  const unused = cols.filter((c) => c.index !== mapping.team && c.index !== mapping.category && !mapping.players.includes(c.index)).map((c) => c.label);
  const togglePlayer = (index: number, on: boolean) =>
    onChange({ ...mapping, players: on ? [...mapping.players, index] : mapping.players.filter((p) => p !== index) });
  return (
    <div className="flex flex-col gap-4" data-mapping={mapping.layout}>
      {title && <h4 className="font-semibold [overflow-wrap:anywhere]">{title}</h4>}
      {/* T7-QA-02: always say whether the first row is headings; preset from detection. */}
      <Toggle className="rounded-control bg-info px-3" label={m.headerLabel} description={m.headerHint} checked={mapping.header !== null}
        onCheckedChange={(on) => onChange(withHeader(grid, mapping, on, detected))} />
      {/* When no headings were found, show the row in question so the organizer sees what would become a team. */}
      {detected === null && first !== null && (
        <p className="text-footnote text-secondary [overflow-wrap:anywhere]">
          {mapping.header === null ? m.firstRowTeam(first + 1, firstValues) : m.firstRowHeadings(first + 1, firstValues)}
        </p>
      )}
      {mapping.header === null && <p className="text-footnote text-secondary">{m.noHeader}</p>}
      <fieldset className="min-w-0 rounded-control bg-info px-3 pb-1">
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
      <fieldset className="min-w-0 divide-y divide-separator rounded-control bg-info px-3 pb-1">
        <legend className="mb-1 text-footnote font-medium text-secondary">{mapping.layout === "players" ? m.nameColumns : m.playerColumns}</legend>
        {cols.filter((c) => c.index !== mapping.team && c.index !== mapping.category).map((c) => (
          <label key={c.index} className="flex min-h-11 items-center gap-3 [overflow-wrap:anywhere]">
            <input type="checkbox" className="size-5 shrink-0 accent-ink" checked={mapping.players.includes(c.index)} onChange={(e) => togglePlayer(c.index, e.target.checked)} />
            {m.column(c.label, c.sample)}
          </label>
        ))}
      </fieldset>
      {withCategory && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-category`} className="text-footnote font-medium text-secondary">{m.categoryColumn}</label>
          <select id={`${id}-category`} className={select} value={mapping.category ?? ""} aria-describedby={mapping.layout === "teams" ? `${id}-category-hint` : undefined}
            onChange={(e) => {
              const category = e.target.value === "" ? undefined : Number(e.target.value);
              onChange({ ...mapping, category, players: mapping.players.filter((p) => p !== category) });
            }}>
            <option value="">{m.noCategoryColumn}</option>
            {cols.filter((c) => c.index !== mapping.team).map((c) => <option key={c.index} value={c.index}>{m.column(c.label, c.sample)}</option>)}
          </select>
          {mapping.layout === "teams" && <p id={`${id}-category-hint`} className="text-footnote text-muted">{m.categoryColumnHint}</p>}
        </div>
      )}
      {!withCategory && (() => {
        // T8 batch 5: a Category or Level column with no categories yet would be dropped; say where to add them.
        const found = detectMapping(grid, { category: true }).category;
        const label = found === undefined || found === null ? null : cols.find((c) => c.index === found)?.label;
        return label ? <p className="text-footnote text-secondary [overflow-wrap:anywhere]"><a href="#categories" className="text-tint underline">{m.categoryColumnFound(label)}</a></p> : null;
      })()}
      {unused.length > 0 && <p className="text-footnote text-muted [overflow-wrap:anywhere]">{m.notUsed(unused)}</p>}
    </div>
  );
}
