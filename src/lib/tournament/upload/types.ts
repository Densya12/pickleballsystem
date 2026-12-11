import { checkRoster, type RosterEntry } from "../roster";

export const UPLOAD_LIMITS = { bytes: 3 * 1024 * 1024, expanded: 12 * 1024 * 1024, rows: 100, sourceRows: 200, pages: 20, sheets: 10, text: 100_000 } as const;
export type ExtractionIssue = "headers" | "layout" | "extra" | "nonText" | "formula" | "unstructured" | "pdfLayout";
export type SourceRef = { sheet?: string; part?: string; row?: number; page?: number; table?: number; paragraph?: number };
export type UploadRow = {
  entry: RosterEntry; source: SourceRef; original: string; issues: ExtractionIssue[]; reviewed: boolean;
  /** T8 batch 5: category cells that aren't one of the event's labels (left unset; advisory only). */
  unknownCategories?: string[];
};
export type UploadErrorCode = "type" | "size" | "limit" | "corrupt" | "empty" | "scanned" | "encoding";
export class RosterFileError extends Error {
  constructor(public readonly code: UploadErrorCode) { super(code); }
}
export const issues: ExtractionIssue[] = ["headers","layout","extra","nonText","formula","unstructured","pdfLayout"];
export function reviewError(rows: UploadRow[], existing: RosterEntry[], duplicatesReviewed: boolean): "limit" | "invalid" | "issues" | "duplicates" | null {
  if (!rows.length || rows.length > UPLOAD_LIMITS.rows || rows.length + existing.length > 64) return "limit";
  const checked = checkRoster(rows.map((r) => r.entry), existing);
  if (checked.some((r) => r.errors.length)) return "invalid";
  if (rows.some((r) => r.issues.length && !r.reviewed)) return "issues";
  if (checked.some((r) => r.duplicate) && !duplicatesReviewed) return "duplicates";
  return null;
}
export function validReviewPayload(value: unknown): value is UploadRow[] {
  return Array.isArray(value) && value.length <= UPLOAD_LIMITS.rows && value.every((r) => r && typeof r === "object" &&
    typeof r.original === "string" && r.original.length <= UPLOAD_LIMITS.text && r.source && typeof r.source === "object" && !Array.isArray(r.source) && typeof r.entry?.name === "string" && Array.isArray(r.entry.players) && r.entry.players.length <= 64 && r.entry.players.every((p: unknown) => typeof p === "string") &&
    (r.entry.categories === undefined || (Array.isArray(r.entry.categories) && r.entry.categories.length <= r.entry.players.length &&
      r.entry.categories.every((c: unknown) => c === null || (typeof c === "string" && c.length <= 100)))) &&
    (r.unknownCategories === undefined || (Array.isArray(r.unknownCategories) && r.unknownCategories.length <= 64 && r.unknownCategories.every((c: unknown) => typeof c === "string"))) &&
    Array.isArray(r.issues) && r.issues.length <= issues.length && r.issues.every((i: ExtractionIssue) => issues.includes(i)) && typeof r.reviewed === "boolean");
}
