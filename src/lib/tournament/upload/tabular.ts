import type { ExtractionIssue, SourceRef, UploadRow } from "./types";

/** One cell as found in the file: its exact text, never evaluated (formulas stay text). */
export type Cell = { text: string; issue?: ExtractionIssue; merged?: boolean };
export type SourceRow = { cells: Cell[]; source: SourceRef; issues?: ExtractionIssue[] };
/**
 * T7 step 13: one table found in a file (a sheet, a Word table, the PDF's
 * columns, a CSV). The organizer's column mapping turns it into teams.
 */
export type Grid = { source: SourceRef; rows: SourceRow[] };
/** What a file holds: its tables, and loose text that isn't in a table (Word paragraphs, PDF lines above a header). */
export type Extracted = { grids: Grid[]; loose: UploadRow[] };

export function unstructured(original: string, source: SourceRef): UploadRow {
  return { entry: { name: "", players: [] }, original, source, issues: ["unstructured"], reviewed: false };
}
