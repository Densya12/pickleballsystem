import type { Cell, Grid, SourceRow } from "./tabular";
import type { ExtractionIssue, UploadRow } from "./types";

/**
 * T7 step 13 (Kenji's decision, Dec 5 2026): read any organizer's list.
 * Two layouts: one team per row (team, then its players), or one player per
 * row with a team column (blank team cells continue the team above, as in
 * merged cells). The organizer sees the detected mapping and can change it
 * before the preview; nothing here saves anything, and the saved rows go
 * through the same validation and import RPC as before.
 */
export type Layout = "teams" | "players";
export type Mapping = {
  /** Index of the header row in grid.rows, or null when the list has no header row. */
  header: number | null;
  layout: Layout;
  /** The team column, or null when there is none (then the preview asks for team names). */
  team: number | null;
  /** Player columns. One team per row: one player each. One player per row: joined into one name (e.g. First name + Last name). */
  players: number[];
  /**
   * T8 batch 5: the optional Category column. One player per row: that player's category. One team
   * per row: one category per player, in player order, separated by commas. Absent or null: none.
   */
  category?: number | null;
};
export type Column = { index: number; label: string; sample: string };

const norm = (s: string) => s.trim().toLowerCase().replace(/[:.]+$/g, "").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ");
const TEAM_HEADER = /^(team|teams|team name|team\/barangay|barangay\/team|team or barangay|team\/barangay name|barangay|brgy|barangay name|club|club name|team\/club|club\/team|koponan|pangalan ng team|group|grupo|pair|pares|squad)$/;
const PLAYER_HEADER = /^((player|players|member|members|partner|participant|participants|athlete|captain|kalahok|name|names|pangalan|full name|complete name|player name|player's name|name of player)( ?#? ?\d+)?( name)?|first name|given name|last name|surname|family name|middle name|middle initial|m\.?i|apelyido)$/;
const OTHER_HEADER = /^(no|#|number|count|contact|contact no|contact number|phone|phone no|mobile|mobile no|mobile number|cell|cellphone|email|e-mail|email address|age|edad|birthday|gender|sex|paid|payment|bayad|fee|amount|remarks|notes?|category|division|event|level|skill|skill level|dupr|rating|seed|shirt|shirt size|size|date|time|address|city|municipality|status|signature|registered|registration)$/;
const isNumbering = (s: string) => /^\d{1,3}[.)]?$/.test(s.trim());
const CATEGORY_HEADER = /^(category|categories|player category|level|levels|skill|skill level|division|kategorya|antas)$/;
const kind = (text: string) => {
  const h = norm(text);
  if (!h) return null;
  if (TEAM_HEADER.test(h)) return "team";
  if (PLAYER_HEADER.test(h)) return "player";
  if (OTHER_HEADER.test(h)) return "other";
  return null;
};
const nonEmpty = (row: SourceRow) => row.cells.some((c) => c.text.trim());
/** The rows under the header (a title above it isn't data), or every row of a list without one. */
const dataRows = (grid: Grid, header: number | null) => grid.rows.filter((r, i) => (header === null || i > header) && nonEmpty(r));
const playerNumber = (text: string) => Number(/(\d+)/.exec(text)?.[1] ?? NaN);

/** Columns that hold anything, labelled by their header (or "B" for a list without one), with a sample value. */
export function columns(grid: Grid, header: number | null): Column[] {
  const width = Math.max(0, ...grid.rows.map((r) => r.cells.length));
  const head = header === null ? null : grid.rows[header];
  const data = dataRows(grid, header);
  return Array.from({ length: width }, (_, index) => {
    const label = head?.cells[index]?.text.trim() || letter(index);
    const sample = data.find((r) => r.cells[index]?.text.trim())?.cells[index].text.trim() ?? "";
    return { index, label, sample };
  }).filter((c) => (head?.cells[c.index]?.text.trim() ?? "") || c.sample);
}
export const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** True when a line reads like column names (used by the PDF reader to find its columns). */
export const isHeaderRow = (cells: Cell[]) => findHeader([{ cells, source: {} }]) === 0;

/** The first of the top rows whose cells read like column names: at least two, or a team column with anything else. */
function findHeader(rows: SourceRow[]): number | null {
  let seen = 0;
  for (let i = 0; i < rows.length && seen < 6; i++) {
    if (!nonEmpty(rows[i])) continue;
    seen++;
    const kinds = rows[i].cells.map((c) => kind(c.text));
    const known = kinds.filter(Boolean).length;
    const filled = rows[i].cells.filter((c) => c.text.trim()).length;
    if ((known >= 2 && known * 2 >= filled) || (known && known === filled)) return i;
    if (kinds.includes("team") && filled >= 2) return i;
  }
  return null;
}

/** The first row with any text: the row the "First row is column headings" switch is about (T7-QA-02). */
export const firstRow = (grid: Grid): number | null => {
  const i = grid.rows.findIndex(nonEmpty);
  return i < 0 ? null : i;
};

/**
 * T7-QA-02: the organizer says whether the list has a heading row. On: the
 * detected heading row, or else the first row, is read as headings (never a
 * team). Off: every row is data. The chosen columns and layout stay as they are.
 */
export function withHeader(grid: Grid, mapping: Mapping, on: boolean, detected: number | null): Mapping {
  const header = on ? detected ?? firstRow(grid) : null;
  const width = columns(grid, header).length;
  const team = mapping.team !== null && mapping.team < width ? mapping.team : null;
  const category = mapping.category != null && mapping.category < width && mapping.category !== team ? mapping.category : null;
  return { ...mapping, header, team, players: mapping.players.filter((p) => p < width && p !== team && p !== category), ...(category !== null ? { category } : { category: undefined }) };
}

/** Detects the header, the team and player columns, and whether rows are teams or players. */
export function detectMapping(grid: Grid, { category: withCategory = false }: { category?: boolean } = {}): Mapping {
  const header = findHeader(grid.rows);
  const cols = columns(grid, header);
  const data = dataRows(grid, header);
  let team: number | null = null;
  let players: number[] = [];
  if (header !== null) {
    const cells = grid.rows[header].cells;
    team = cols.find((c) => kind(cells[c.index]?.text ?? "") === "team")?.index ?? null;
    const named = cols.filter((c) => kind(cells[c.index]?.text ?? "") === "player");
    // "Player 2, Team, Player 1": numbered player columns keep their numbers' order.
    players = named.every((c) => !Number.isNaN(playerNumber(c.label)))
      ? [...named].sort((a, b) => playerNumber(a.label) - playerNumber(b.label)).map((c) => c.index)
      : named.map((c) => c.index);
    if (team === null) {
      team = cols.find((c) => !players.includes(c.index) && kind(cells[c.index]?.text ?? "") === null)?.index ?? null;
    }
    if (!players.length) players = cols.filter((c) => c.index !== team && kind(cells[c.index]?.text ?? "") !== "other").map((c) => c.index);
    // T8 batch 5: a "Category" or "Level" heading is offered as the category column (used only when the event has categories).
    const category = !withCategory ? undefined : cols.find((c) => c.index !== team && !players.includes(c.index) && CATEGORY_HEADER.test(norm(cells[c.index]?.text ?? "")))?.index;
    if (category !== undefined) return { header, team, players, category, layout: guessLayout(grid, header, team, players) };
  } else {
    // No header: skip a numbering column; the first text column is the team, the rest are players.
    const text = cols.filter((c) => !data.every((r) => !r.cells[c.index]?.text.trim() || isNumbering(r.cells[c.index].text)));
    team = text[0]?.index ?? null;
    players = text.slice(1).map((c) => c.index);
  }
  return { header, team, players, layout: guessLayout(grid, header, team, players) };
}

/**
 * One player per row when the team column repeats or is left blank under a team
 * (merged cells), and the row has a single name; otherwise one team per row.
 */
export function guessLayout(grid: Grid, header: number | null, team: number | null, players: number[]): Layout {
  if (team === null || !players.length) return "teams";
  const head = header === null ? null : grid.rows[header].cells;
  if (head && players.filter((p) => /\d/.test(head[p]?.text ?? "")).length >= 2) return "teams";
  const data = dataRows(grid, header);
  const seen = new Set<string>();
  let grouped = 0;
  let started = false;
  for (const row of data) {
    const name = norm(row.cells[team]?.text ?? "");
    const hasPlayer = players.some((p) => row.cells[p]?.text.trim());
    if (!name) { if (started && hasPlayer) grouped++; continue; }
    started = true;
    if (seen.has(name)) grouped++;
    seen.add(name);
  }
  return grouped > 0 && grouped * 3 >= data.length ? "players" : "teams";
}

const cellIssues = (cells: (Cell | undefined)[]): ExtractionIssue[] => cells.flatMap((c) => (c?.issue ? [c.issue] : []));
const value = (c: Cell | undefined) => (c?.issue === "formula" ? "" : c?.text ?? "");
const original = (row: SourceRow) => row.cells.map((c) => c.text).join(" | ");

/** The preview rows for a table under a mapping. Unmapped columns are left out on purpose: the organizer chose them. */
export function applyMapping(grid: Grid, mapping: Mapping): UploadRow[] {
  const data = dataRows(grid, mapping.header);
  return mapping.layout === "players" && mapping.team !== null ? byPlayer(data, mapping.team, mapping.players, mapping.category ?? null) : byTeam(data, mapping);
}

/** One team per row: the category cell lists one category per player, in player order. */
const splitCategories = (text: string) => text.split(/[,;/|\r\n]+/).map((c) => c.trim());

function byTeam(data: SourceRow[], { team, players: columns, category }: Mapping): UploadRow[] {
  return data.flatMap((row) => {
    const mapped = [team, ...columns].map((i) => (i === null ? undefined : row.cells[i]));
    if (!mapped.some((c) => c?.text.trim())) return [];
    const flags: ExtractionIssue[] = [...(row.issues ?? []), ...cellIssues(mapped)];
    // Only empty TRAILING player cells are left out. A blank between names stays, and is invalid.
    const players = columns.map((i) => value(row.cells[i]));
    while (players.length && !players.at(-1)!.trim()) players.pop();
    if (columns.some((i) => row.cells[i]?.merged)) flags.push("layout");
    let name = team === null ? "" : value(row.cells[team]);
    if (/\r|\n/.test(name)) { name = ""; flags.push("layout"); }
    if (players.some((p) => /\r|\n/.test(p))) flags.push("layout");
    const names = players.flatMap((p) => p.split(/\r?\n/));
    const entry: UploadRow["entry"] = { name, players: names };
    if (category != null) {
      const cells = splitCategories(value(row.cells[category]));
      entry.categories = names.map((_, i) => cells[i] || null);
    }
    return [{ entry, source: row.source, original: original(row), issues: [...new Set(flags)], reviewed: false }];
  });
}

function byPlayer(data: SourceRow[], team: number, columns: number[], category: number | null): UploadRow[] {
  const groups: UploadRow[] = [];
  const byName = new Map<string, UploadRow>();
  let current: UploadRow | null = null;
  for (const row of data) {
    const name = value(row.cells[team]).trim();
    const player = columns.map((i) => value(row.cells[i]).trim()).filter(Boolean).join(" ");
    const flags: ExtractionIssue[] = [...(row.issues ?? []), ...cellIssues([row.cells[team], ...columns.map((i) => row.cells[i])])];
    if (!name && !player) continue;
    if (name) {
      const key = norm(name);
      current = byName.get(key) ?? null;
      if (!current) {
        current = { entry: { name, players: [] }, source: row.source, original: "", issues: [], reviewed: false };
        byName.set(key, current);
        groups.push(current);
      }
    } else if (!current) {
      // A name with no team above it: the organizer has to say which team.
      current = { entry: { name: "", players: [] }, source: row.source, original: "", issues: ["layout"], reviewed: false };
      groups.push(current);
    }
    if (player) {
      const names = player.split(/\r?\n/);
      if (category !== null) {
        // The row's category belongs to its player; rows before it without one stay unset.
        const label = value(row.cells[category]).trim() || null;
        current.entry.categories = [...current.entry.players.map((_, i) => current!.entry.categories?.[i] ?? null), ...names.map(() => label)];
      }
      current.entry.players.push(...names);
    }
    if (/\r|\n/.test(player)) flags.push("layout");
    current.original = current.original ? `${current.original}\n${original(row)}` : original(row);
    current.issues = [...new Set([...current.issues, ...flags])];
  }
  return groups;
}
