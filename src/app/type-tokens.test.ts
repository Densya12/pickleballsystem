// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * v22 (D48): one type scale. Tailwind silently ignores a class it doesn't know, so a size that was
 * removed from globals.css would quietly fall back to the body size. This test keeps the scale
 * checked, not only written: only the role classes defined in globals.css may be used.
 */
const SRC = join(process.cwd(), "src");
const SELF = join("src", "app", "type-tokens.test.ts");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const files = sourceFiles(SRC)
  .map((path) => ({ rel: relative(process.cwd(), path), text: readFileSync(path, "utf8") }))
  .filter((f) => f.rel !== SELF);

/** Every `pattern` match, as "file:line  match". */
function find(pattern: RegExp, keep: (rel: string) => boolean = () => true): string[] {
  return files.flatMap(({ rel, text }) =>
    keep(rel)
      ? text.split("\n").flatMap((line, i) => [...line.matchAll(pattern)].map((m) => `${rel}:${i + 1}  ${m[0]}`))
      : [],
  );
}

const css = readFileSync(join(SRC, "app", "globals.css"), "utf8");
const theme = css.slice(css.indexOf("@theme {"), css.indexOf("\n}\n", css.indexOf("@theme {")));

describe("type scale (v22, D48)", () => {
  it("defines the v22 roles and switches Tailwind's own sizes off", () => {
    expect(theme).toContain("--text-*: initial;");
    const roles = [...theme.matchAll(/^\s*--text-([a-z0-9-]+):/gm)].map((m) => m[1]).filter((r) => r !== "*" && !r.startsWith("color-") && !r.includes("--"));
    expect(roles).toEqual([
      "large-title",
      "title1",
      "title2",
      "title3",
      "headline",
      "body",
      "subhead",
      "footnote",
      "caption",
      "display-score",
      "display-scorer",
      "display-court",
      "display-number",
    ]);
    // Body is 17 and the page title 34 (in rem, so the browser's text size scales them).
    expect(theme).toMatch(/--text-body: 1\.0625rem;/);
    expect(theme).toMatch(/--text-large-title: 2\.125rem;/);
    // Tab bar labels follow the text size up to 15 px (iOS caps them too).
    expect(theme).toMatch(/--text-caption: min\(0\.6875rem, 15px\);/);
  });

  it("uses no removed size class (D19's xs, sm, lg, xl, 2xl, 3xl) or Tailwind default size", () => {
    expect(find(/(?<![\w-])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g)).toEqual([]);
  });

  it("uses no one-off text-[..] size", () => {
    expect(find(/(?<![\w-])text-\[(?:length:)?[\d.]+(?:px|rem|em|pt|%)?\]/g)).toEqual([]);
  });

  it("retires Space Grotesk from the UI: no font-display or title-large; the wordmark has its own font", () => {
    expect(find(/(?<![\w-])(?:font-display|title-large)(?![\w-])/g)).toEqual([]);
    expect(find(/(?<![\w-])font-wordmark(?![\w-])/g).map((hit) => hit.split(":")[0])).toEqual([join("src", "components", "brand", "Wordmark.tsx")]);
  });

  it("keeps Caption 11 for the tab bar labels only", () => {
    const nav = join("src", "components", "nav") + sep;
    expect(find(/(?<![\w-])text-caption(?![\w-])/g, (rel) => !rel.startsWith(nav))).toEqual([]);
  });

  it("keeps the large title in PageShell (and the screens drawn without it: sign-in, You're up, errors)", () => {
    const allowed = [
      join("src", "components", "ui", "PageShell.tsx"),
      join("src", "components", "ui", "Skeleton.tsx"),
    ];
    const hits = find(/(?<![\w-])text-large-title(?![\w-])/g, (rel) => !allowed.includes(rel)).map((hit) => hit.split(":")[0]);
    // Each of these draws its own title outside PageShell (full-bleed hero, print, error boundary, TV), or shows the role (design system).
    expect([...new Set(hits)].sort()).toEqual(
      [
        join("src", "app", "(organizer)", "s", "[id]", "qr", "page.tsx"),
        join("src", "app", "(organizer)", "settings", "ClubQrCard.tsx"),
        join("src", "app", "design-system", "page.tsx"),
        join("src", "app", "global-error.tsx"),
        join("src", "app", "j", "[code]", "me", "PlayerView.tsx"),
        join("src", "app", "login", "page.tsx"),
        join("src", "components", "ui", "Skeleton.test.tsx"),
        join("src", "lib", "tournament", "public-board", "Board.tsx"),
        join("src", "lib", "tournament", "public-board", "tv.tsx"),
      ].sort(),
    );
  });
});
