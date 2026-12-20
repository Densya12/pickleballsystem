/**
 * Court-card team names (v22-9 review): when every team in the event starts with the same
 * word(s) ("Barangay", "Brgy.", "Barangay San"), court cards hide them, so "Barangay San
 * Nicolas" shows as "San Nicolas". T8 batch 4: the TV's pool tables use the same rule. The
 * full name stays everywhere else (the phone board's Pools, the desk's Standings, the
 * bracket, the Now calling banner) and in the accessible name.
 *
 * Words match ignoring case and trailing punctuation ("Brgy." = "brgy" = "BRGY,"). Every
 * name keeps at least one word, and a word with a letter: "Barangay Malaking Pangalan 01"
 * keeps "Pangalan 01" rather than a bare "01", and "Team 1" / "Team 2" stay as they are.
 */
const word = (w: string) => w.toLocaleLowerCase().replace(/[.,;:]+$/u, '');
const letter = /\p{L}/u;
const words = (name: string) => name.trim().split(/\s+/u).filter(Boolean);

/** How many leading words all the names share (0 when they don't, or with fewer than two names). */
export function sharedPrefixWords(names: readonly string[]): number {
  if (names.length < 2) return 0;
  const all = names.map(words);
  // Each name keeps at least one word.
  let k = Math.min(...all.map(w => w.length)) - 1;
  for (let i = 0; i < k; i++) {
    if (!all.every(w => word(w[i]) === word(all[0][i]))) { k = i; break; }
  }
  // ...and a letter in what is left.
  while (k > 0 && !all.every(w => letter.test(w.slice(k).join(' ')))) k--;
  return Math.max(0, k);
}

/** The name without its first `k` words (spacing inside the rest kept as typed). */
export function withoutPrefix(name: string, k: number): string {
  if (k <= 0) return name;
  return name.trim().replace(new RegExp(`^(?:\\S+\\s+){${k}}`, 'u'), '');
}

/** A court card's name for each team: `short(name)` drops the event's shared prefix. */
export function cardNames(names: readonly string[]): (name: string) => string {
  const k = sharedPrefixWords(names);
  const known = new Set(names);
  return (name: string) => (k && known.has(name) ? withoutPrefix(name, k) : name);
}

/**
 * Display only: a team's last word of 1–2 characters ("A", "B", "II", "01") stays on the line of the
 * word before it, joined by a no-break space, so "Bagumbayan A" never wraps to "Bagumbayan" / "A".
 * Stored names, search, sorting and the screen-reader name keep the plain name.
 */
export const keepSuffix = (name: string): string => name.replace(/(\S) +(\S{1,2})$/u, '$1\u00a0$2');

/**
 * TQ5: a name split before its 1–2 character last word (the same rule as `keepSuffix`):
 * "Pinagbuhatan A" → ["Pinagbuhatan", "A"]; null when there is no such word. A TV court card uses it
 * when a name can't fit even at its smallest type step: the base is cut with "…" and the suffix is
 * kept ("Pinagbuha… A"), so the two are never split.
 */
export function splitSuffix(name: string): [string, string] | null {
  const m = name.match(/^(.*\S)[ \u00a0]+(\S{1,2})$/u);
  return m ? [m[1], m[2]] : null;
}
