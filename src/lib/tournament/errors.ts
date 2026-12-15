/**
 * T1 (TUX-01): a database error in words, by its exact code.
 *
 * Our functions fail with `raise exception 'some_code'`, and PostgREST passes
 * that text through as the error message, so the code is the whole message.
 * Never match by substring: "advancement_rules_required" contains
 * "rules_required", and a substring match showed the wrong advice.
 */
export const errorCode = (raw: string | null | undefined): string => (raw ?? "").trim();

/** Is this error exactly this code? */
export const isError = (raw: string | null | undefined, code: string): boolean => errorCode(raw) === code;

/** The words for this exact code, else the fallback. */
export function errorText<T>(raw: string | null | undefined, table: Readonly<Record<string, T>>, fallback: T): T {
  const code = errorCode(raw);
  return Object.prototype.hasOwnProperty.call(table, code) ? table[code] : fallback;
}
