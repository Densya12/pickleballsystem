/**
 * Philippine mobile numbers (T7 pattern D). One parser for the form (as you
 * type) and the Server Action (on save).
 *
 * Accepted, with spaces, dashes, dots or brackets anywhere:
 *   0917 123 4567 · +63 917 123 4567 · 63 917 123 4567 · 917 123 4567
 * All are stored as 09171234567: the format the database already enforces
 * (clubs_gcash_number_format: ^09[0-9]{9}$). No network-prefix checks: numbers
 * move between networks.
 */

export type PhMobileError = "length" | "landline" | "chars";
export type PhMobileResult = { ok: true; value: string } | { ok: false; error: PhMobileError };

const SEPARATORS = /[\s\-().]/g;

/** Blank → null (the field is optional); otherwise the stored 09XXXXXXXXX or why it isn't a mobile number. */
export function parsePhMobile(raw: string | null | undefined): PhMobileResult | null {
  const compact = (raw ?? "").replace(SEPARATORS, "");
  if (compact === "") return null;
  const plus = compact.startsWith("+");
  const digits = plus ? compact.slice(1) : compact;
  if (!/^\d+$/.test(digits)) return { ok: false, error: "chars" };

  let local = digits;
  if (digits.startsWith("63") && digits.length >= 11) local = `0${digits.slice(2)}`; // +63 917…, 63 917…
  else if (plus) return { ok: false, error: "length" }; // another country, or +63 cut short
  else if (digits.length === 10 && digits.startsWith("9")) local = `0${digits}`; // 917 123 4567

  if (/^09\d{9}$/.test(local)) return { ok: true, value: local };
  // Area codes 02–08 (Metro Manila is 02): a landline, not a mobile.
  if (/^0[2-8]/.test(local)) return { ok: false, error: "landline" };
  return { ok: false, error: "length" };
}

/** 09171234567 → "0917 123 4567". */
export function formatPhMobile(stored: string): string {
  return /^09\d{9}$/.test(stored) ? `${stored.slice(0, 4)} ${stored.slice(4, 7)} ${stored.slice(7)}` : stored;
}

const group = (digits: string, sizes: number[]): string => {
  const parts: string[] = [];
  let at = 0;
  for (const [i, size] of sizes.entries()) {
    // The last group keeps any extra digits, so a number that is too long still shows them all.
    const part = i === sizes.length - 1 ? digits.slice(at) : digits.slice(at, at + size);
    if (part) parts.push(part);
    at += size;
  }
  return parts.join(" ");
};

/**
 * Spaces as you type: "0917 123 4567", "+63 917 123 4567", "917 123 4567".
 * Never drops or adds a digit (a number that is too long shows its extra
 * digits, and Save says what's wrong). Anything with letters is left as typed.
 */
export function formatPhMobileAsYouType(raw: string): string {
  if (/[^\d\s\-().+]/.test(raw)) return raw;
  const plus = raw.trimStart().startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (digits === "") return plus ? "+" : "";
  if (plus || digits.startsWith("63")) {
    if (!"63".startsWith(digits.slice(0, 2)) && !digits.startsWith("63")) return `${plus ? "+" : ""}${digits}`;
    if (digits.length <= 2) return `${plus ? "+" : ""}${digits}`;
    return `${plus ? "+" : ""}63 ${group(digits.slice(2), [3, 3, 4])}`;
  }
  if (digits.startsWith("0")) return group(digits, [4, 3, 4]);
  if (digits.startsWith("9")) return group(digits, [3, 3, 4]);
  return digits;
}
