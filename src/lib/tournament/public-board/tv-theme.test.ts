// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");

/** The custom properties of the first rule whose selector is exactly `selector`. */
function block(selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule ${selector}`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const theme = block("@theme");
const darkRoot = block(':root[data-theme="dark"]');
const matte = block(".matte-board");
const palettes = {
  light: { ...theme, ...matte },
  dark: { ...theme, ...darkRoot, ...matte, ...block(':root[data-theme="dark"] .matte-board') },
};

type Rgba = [number, number, number, number];
function color(value: string, vars: Record<string, string>): Rgba {
  const v = value.match(/^var\((--[\w-]+)\)$/);
  if (v) return color(vars[v[1]] ?? (() => { throw new Error(`unknown ${v[1]}`); })(), vars);
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as Rgba;
  const rgb = value.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] ? Number(rgb[4]) : 1];
  throw new Error(`can't read ${value}`);
}
const over = (fg: Rgba, bg: Rgba): Rgba => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1) as Rgba;
const luminance = ([r, g, b]: Rgba) => {
  const l = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
};
function contrast(fgName: string, bgName: string, vars: Record<string, string>) {
  // A see-through fill (the selected button) is read over the page it sits on.
  const raw = color(`var(${bgName})`, vars);
  const bg = raw[3] < 1 ? over(raw, color("var(--background-color-page)", vars)) : raw;
  const fg = over(color(`var(${fgName})`, vars), bg);
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const pairs = [
  ["Title and card text", "--text-color-ink", "--background-color-surface", 4.5],
  ["Event title on canvas", "--text-color-ink", "--background-color-page", 4.5],
  ["Meta and Back on canvas", "--text-color-muted", "--background-color-page", 4.5],
  ["Secondary on cards", "--text-color-secondary", "--background-color-surface", 4.5],
  ["Muted on cards", "--text-color-muted", "--background-color-surface", 4.5],
  ["Free court hint", "--text-color-muted", "--matte-well", 4.5],
  ["Free pill and muted chip", "--text-color-muted", "--background-color-chip", 4.5],
  ["Playing and on-court badge", "--text-color-on-accent", "--background-color-accent", 4.5],
  ["Called and tie text", "--text-color-warn", "--background-color-warn", 4.5],
  ["Call banner and marker", "--text-color-on-accent", "--background-color-warn-dot", 4.5],
  ["Call and review text on card", "--text-color-danger", "--background-color-surface", 4.5],
  ["Delayed/review on canvas", "--text-color-danger", "--background-color-page", 4.5],
  ["Court names and line-ups", "--tv-court-text", "--tv-court-fill", 4.5],
  ["Leading score", "--tv-score-lead", "--tv-court-fill", 3],
  ["Trailing score", "--tv-score-trail", "--tv-court-fill", 3],
  ["Trailing score on phone card", "--tv-score-trail", "--background-color-surface", 3],
  ["Tied score", "--tv-score-tie", "--tv-court-fill", 3],
  ["Champion and vs badge", "--text-color-on-hero", "--background-color-hero", 4.5],
  ["Selected pool chip", "--text-color-on-primary", "--background-color-primary", 4.5],
  ["Selected nav item", "--text-color-ink", "--background-color-selected", 4.5],
  ["Ink on glass over canvas", "--text-color-ink", "--matte-glass", 4.5],
] as const;

describe("Matte public board", () => {
  it("uses the exact approved page and card palettes", () => {
    expect([palettes.light["--background-color-page"], palettes.light["--background-color-surface"], palettes.light["--text-color-ink"], palettes.light["--text-color-secondary"], palettes.light["--border-color-hairline"]]).toEqual(["#f3f4f6", "#ffffff", "#111827", "#6b7280", "#e5e7eb"]);
    expect([palettes.dark["--background-color-page"], palettes.dark["--background-color-surface"], palettes.dark["--text-color-ink"], palettes.dark["--text-color-secondary"], palettes.dark["--border-color-hairline"]]).toEqual(["#0e1014", "#161920", "#f3f4f6", "#9ca3af", "rgb(255 255 255 / 0.08)"]);
  });
  for (const theme of ["light", "dark"] as const) {
    it(`${theme}: every board text role meets its contrast minimum`, () => {
      const vars = palettes[theme];
      const recorded = pairs.map(([label, fg, bg, min]) => [label, contrast(fg, bg, vars), min] as const);
      if (process.env.MATTE_CONTRAST_TABLE) {
        for (const [label, ratio] of recorded) console.log(`CONTRAST|${theme}|${label}|${ratio.toFixed(2)}`);
      }
      expect(recorded.filter(([, value, min]) => value < min)).toEqual([]);
    });
    it(`${theme}: glass text meets 4.5:1 over pure black or pure white`, () => {
      const vars = palettes[theme];
      for (const behind of ["#000000", "#ffffff"]) {
        const solid = over(color("var(--matte-glass)", vars), color(behind, vars));
        const ink = luminance(color("var(--text-color-ink)", vars)), fill = luminance(solid);
        expect((Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
