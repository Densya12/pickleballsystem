// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * TV themes (D1): the two looks of the TV board, read from globals.css as built, and every new text on
 * its background checked for contrast in both themes: normal text 4.5:1, scores (big and bold) 3:1.
 * Light is "Line court" (`.tv-board`), dark is "Night court" (`:root[data-theme="dark"] .tv-board`).
 */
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
const palettes = {
  light: { ...theme, ...block(".tv-board") },
  dark: { ...theme, ...darkRoot, ...block(".tv-board"), ...block(':root[data-theme="dark"] .tv-board') },
};
const panels = {
  light: palettes.light,
  dark: { ...palettes.dark, ...block(':root[data-theme="dark"] .tv-board [data-tv-panel]') },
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
  const bg = color(`var(${bgName})`, vars);
  const fg = over(color(`var(${fgName})`, vars), bg);
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

describe("TV themes: the two looks (D1)", () => {
  it("Line court (light): a white court in faint lines, an ink net, ink text; the leader ink, the other grey, a tie both ink", () => {
    const l = palettes.light;
    expect(color(l["--tv-court-fill"], l)).toEqual([255, 255, 255, 1]);
    expect(l["--tv-court-kitchen"]).toBe("#f1f9e1");
    expect(l["--tv-court-outline"]).toBe("#c9cec6");
    expect([l["--tv-court-kitchen-line"], l["--tv-court-service-line"]]).toEqual(["#dde1d9", "#dde1d9"]);
    expect(l["--tv-court-net"]).toBe("#111412");
    expect(color(l["--tv-court-text"], l)).toEqual(color("#111412", l));
    expect([l["--tv-score-lead"], l["--tv-score-trail"], l["--tv-score-tie"]]).toEqual(["#111412", "#858b86", "#111412"]);
    // Lime is never text on white.
    for (const k of ["--tv-court-text", "--tv-score-lead", "--tv-score-trail", "--tv-score-tie"]) expect(color(l[k], l)).not.toEqual(color("#c9f26b", l));
  });

  it("Night court (dark): the green court, white lines (side 45 %, service 30 %) and net; white text; the leader lime, the other white 55 %, a tie both white", () => {
    const d = palettes.dark;
    expect([d["--tv-court-fill"], d["--tv-court-kitchen"]]).toEqual(["#24583d", "#2e6b4a"]);
    expect(color(d["--tv-court-outline"], d)).toEqual([255, 255, 255, 0.45]);
    expect(color(d["--tv-court-kitchen-line"], d)).toEqual([255, 255, 255, 0.45]);
    expect(color(d["--tv-court-service-line"], d)).toEqual([255, 255, 255, 0.3]);
    expect(d["--tv-court-net"]).toBe("#ffffff");
    expect(d["--tv-court-text"]).toBe("#ffffff");
    expect(color(d["--tv-score-lead"], d)).toEqual(color("#c9f26b", d));
    expect(color(d["--tv-score-trail"], d)).toEqual([255, 255, 255, 0.55]);
    expect(d["--tv-score-tie"]).toBe("#ffffff");
    expect(d["--tv-panel"]).toBe("#1a3326");
  });

  for (const name of ["light", "dark"] as const) {
    it(`${name}: every new text on its background meets contrast (names 4.5:1, scores 3:1, the marker 4.5:1, Pools panels 4.5:1)`, () => {
      const v = palettes[name], p = panels[name];
      const checks: [string, number, number][] = [
        ["names and players on the court", contrast("--tv-court-text", "--tv-court-fill", v), 4.5],
        ["leading score", contrast("--tv-score-lead", "--tv-court-fill", v), 3],
        ["trailing score", contrast("--tv-score-trail", "--tv-court-fill", v), 3],
        ["tied score", contrast("--tv-score-tie", "--tv-court-fill", v), 3],
        ["Now calling marker (dark text on amber)", contrast("--text-color-on-accent", "--background-color-warn-dot", v), 4.5],
        ["Go to Court N on the card", contrast("--text-color-secondary", "--background-color-surface", v), 4.5],
        ["Pools panel text", contrast("--tv-panel-text", "--tv-panel", p), 4.5],
        ["Pools panel muted", contrast("--text-color-muted", "--tv-panel", p), 4.5],
        ["Pools panel secondary", contrast("--text-color-secondary", "--tv-panel", p), 4.5],
        ["Pools panel warn (Called, Tie)", contrast("--text-color-warn", "--tv-panel", p), 4.5],
        ["Pools panel danger", contrast("--text-color-danger", "--tv-panel", p), 4.5],
        ["Not eligible chip", contrast("--text-color-secondary", "--background-color-chip", p), 4.5],
      ];
      const failing = checks.filter(([, ratio, min]) => ratio < min).map(([what, ratio, min]) => `${what}: ${ratio.toFixed(2)} < ${min}`);
      expect(failing).toEqual([]);
    });
  }
});
