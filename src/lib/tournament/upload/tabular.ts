import { RosterFileError, UPLOAD_LIMITS, type ExtractionIssue, type SourceRef, type UploadRow } from "./types";

export type Cell = { text: string; issue?: ExtractionIssue };
export type SourceRow = { cells: Cell[]; source: SourceRef; issues?: ExtractionIssue[] };
const header = (s: string) => s.trim().toLowerCase().replace(/\s*\/\s*/g,"/").replace(/\s+/g," ");
const teamHeaders = new Set(["team/barangay","team / barangay","team","barangay","team name","team or barangay","team/barangay name"]);
export function headerMap(cells: Cell[]): { team: number; players: number[] } | null {
  const teams = cells.map((c,i) => teamHeaders.has(header(c.text)) ? i : -1).filter((i) => i >= 0);
  const players = cells.map((c,i) => ({ i, match: /^player\s*(\d+)$/i.exec(c.text.trim()) })).filter((p) => p.match);
  if (teams.length !== 1 || !players.length || players.some((p) => +p.match![1] < 1 || +p.match![1] > 64) || new Set(players.map((p) => +p.match![1])).size !== players.length) return null;
  return { team: teams[0], players: players.sort((a,b) => +a.match![1] - +b.match![1]).map((p) => p.i) };
}
export function tableRows(source: SourceRow[]): UploadRow[] {
  if (source.length > UPLOAD_LIMITS.sourceRows) throw new RosterFileError("limit");
  let mapping: ReturnType<typeof headerMap> = null;
  const rows: UploadRow[] = [];
  for (const item of source) {
    if (item.cells.length > 65) throw new RosterFileError("limit");
    if (!item.cells.some((c) => c.text.trim() || c.issue) && !item.issues?.length) continue;
    const found = headerMap(item.cells);
    if (found) { mapping = found; continue; }
    const flags: ExtractionIssue[] = [...(item.issues ?? []), ...item.cells.flatMap((c) => c.issue ? [c.issue] : [])];
    if (!mapping) flags.push("headers");
    const teamIndex = mapping?.team ?? 0;
    const playerIndexes = mapping?.players ?? item.cells.map((_,i) => i).filter((i) => i !== teamIndex);
    // Only empty TRAILING player cells are omitted. Internal blanks remain invalid.
    const players = playerIndexes.map((i) => item.cells[i]?.issue === "formula" ? "" : item.cells[i]?.text ?? "");
    while (players.length && !players.at(-1)!.trim()) players.pop();
    const mapped = new Set([teamIndex,...playerIndexes]);
    if (item.cells.some((c,i) => !mapped.has(i) && c.text.trim())) flags.push("extra");
    const team = item.cells[teamIndex];
    let name = team?.issue === "formula" ? "" : team?.text ?? "";
    if (/\r|\n/.test(name)) { name = ""; flags.push("layout"); }
    if (players.some((p) => /\r|\n/.test(p))) flags.push("layout");
    rows.push({ entry: { name, players: players.flatMap((p) => p.split(/\r?\n/)) }, source: item.source,
      original: item.cells.map((c) => c.text).join(" | "), issues: [...new Set(flags)], reviewed: false });
  }
  return rows;
}
export function unstructured(original: string, source: SourceRef): UploadRow {
  return { entry: { name: "", players: [] }, original, source, issues: ["unstructured"], reviewed: false };
}
