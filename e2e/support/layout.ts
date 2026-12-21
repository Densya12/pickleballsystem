import { expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * v22 layout checks (PROPOSAL §2.4). Screenshots go to test-results/v22/<batch>/, never docs/qa/img/.
 */

export type Lang = "en" | "fil";
export type Theme = "light" | "dark";
export const PHONE_WIDTHS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const;
export const LANGS: Lang[] = ["en", "fil"];
export const THEMES: Theme[] = ["light", "dark"];
/** 100 % and 200 % text: the root font size, which is what the browser's text-size setting changes (rem tokens). */
export const TEXT_SIZES = [100, 200] as const;

/**
 * What doesn't fit on screen, in words. Empty when everything fits:
 * - the page doesn't scroll sideways;
 * - every control (link, button, field, switch, tab) is fully inside the viewport;
 * - a tab's label never breaks inside a word (Batch C);
 * - no text is cut: a text line never ends past the viewport, and never past an ancestor that
 *   clips it (overflow hidden/clip), unless that ancestor cuts on purpose with an ellipsis or a
 *   line clamp (truncate, line-clamp-*), or the text sits in a horizontal scroller (tables).
 */
export async function overflowIssues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const issues: string[] = [];
    const describe = (el: Element) => {
      const text = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 50);
      return `<${el.tagName.toLowerCase()}> "${text}"`;
    };
    const hidden = (el: Element) => {
      if (el.closest(".sr-only, dialog:not([open]), [hidden], [inert]")) return true;
      // The body of a closed <details> isn't shown (only its summary is).
      if (el.closest("details:not([open])") && !el.closest("summary")) return true;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return true;
      }
      const r = el.getBoundingClientRect();
      return r.width === 0 || r.height === 0;
    };
    const inScroller = (el: Element) => {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if ((o === "auto" || o === "scroll") && a.scrollWidth > a.clientWidth + 1) return true;
      }
      return false;
    };
    // A sheet keeps its header outside a deliberately scrollable body. Offscreen rows
    // there are reachable by scrolling; hidden/clip alone (e.g. a broken TV) is not an exemption.
    const inVerticalScroller = (el: Element) => {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(a).overflowY) && a.scrollHeight > a.clientHeight + 1) return true;
      }
      return false;
    };
    const cutsOnPurpose = (el: Element) => {
      const s = getComputedStyle(el);
      return s.textOverflow === "ellipsis" || (s.webkitLineClamp !== "none" && s.webkitLineClamp !== "");
    };

    if (document.documentElement.scrollWidth > W + 1) issues.push(`the page scrolls sideways: ${document.documentElement.scrollWidth} px wide on a ${W} px screen`);

    for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=tab]")) {
      if (hidden(el) || inScroller(el)) continue;
      const r = el.getBoundingClientRect();
      // Native checkboxes drawn as switches sit inside their row; the row is the control people see.
      if (r.left < -1 || r.right > W + 1) issues.push(`control outside the screen: ${describe(el)} at ${Math.round(r.left)}–${Math.round(r.right)} of ${W}`);
    }

    // Batch C (P2-2): a tab label may wrap between words, never inside one ("Court / s").
    for (const tab of document.querySelectorAll("[role=tab]")) {
      if (hidden(tab)) continue;
      const words = document.createTreeWalker(tab, NodeFilter.SHOW_TEXT);
      for (let node = words.nextNode(); node; node = words.nextNode()) {
        for (const m of (node.textContent ?? "").matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, m.index!);
          range.setEnd(node, m.index! + m[0].length);
          const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
          if (lines.size > 1) issues.push(`tab label breaks inside a word: ${describe(tab)} ("${m[0]}" on ${lines.size} lines)`);
        }
      }
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const seen = new Set<Element>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || seen.has(parent) || ["SCRIPT", "STYLE", "NOSCRIPT", "TITLE"].includes(parent.tagName) || hidden(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      if (!rects.length) continue;
      let right = Math.max(...rects.map((r) => r.right));
      let left = Math.min(...rects.map((r) => r.left));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      if (inScroller(parent)) continue;
      // Clipped on purpose (an ellipsis or a line clamp): the text shows only inside that box.
      let cut = false;
      for (let a: Element | null = parent; a && a !== document.body; a = a.parentElement) {
        if (cutsOnPurpose(a)) {
          const box = a.getBoundingClientRect();
          right = Math.min(right, box.right);
          left = Math.max(left, box.left);
          cut = true;
          break;
        }
      }
      if (right > W + 1 || left < -1) {
        seen.add(parent);
        issues.push(`text past the screen edge: ${describe(parent)} ends at ${Math.round(right)} of ${W}`);
        continue;
      }
      if (cut) continue;
      for (let a: Element | null = parent; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        const clipsX = s.overflowX === "hidden" || s.overflowX === "clip";
        const clipsY = s.overflowY === "hidden" || s.overflowY === "clip";
        if (!clipsX && !clipsY) continue;
        const box = a.getBoundingClientRect();
        if ((clipsX && (right > box.right + 1 || left < box.left - 1)) || (clipsY && !inVerticalScroller(parent) && bottom > box.bottom + 1)) {
          seen.add(parent);
          issues.push(`text cut by ${describe(a)}: ${describe(parent)}`);
          break;
        }
      }
    }
    return [...new Set(issues)];
  });
}

export async function expectNoOverflow(page: Page, where: string): Promise<void> {
  const issues = await overflowIssues(page);
  expect(issues, `${where}: everything fits`).toEqual([]);
}

/** Language (cookie, D20) and theme (localStorage, D34) for this device, before the next load. The page must be on the app. */
export async function setDevice(page: Page, lang: Lang, theme: Theme): Promise<void> {
  const { origin } = new URL(page.url());
  await page.context().addCookies([{ name: "opq-lang", value: lang, url: origin }]);
  await page.evaluate((t) => localStorage.setItem("pilaball-theme", t), theme);
}

/** Twice the text size: the root font size at 200 % (every token is in rem). */
export async function doubleText(page: Page): Promise<void> {
  await page.addStyleTag({ content: "html{font-size:200% !important}" });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

export function shotPath(batch: string, name: string): string {
  const path = join("test-results", "v22", batch, `${name}.png`);
  mkdirSync(dirname(path), { recursive: true });
  return path;
}

/**
 * A full-page screenshot, or the viewport when the page is very tall (the local database keeps every
 * e2e run's tournaments, so the admin list grows to tens of thousands of px; Chromium can't capture
 * that). The overflow check still reads the whole page.
 */
export async function capturePage(page: Page, path: string): Promise<void> {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path, fullPage: height <= 12_000 });
}

/** Waits until the first load is done: a page title and no skeleton left (the design system's own skeleton demo aside). */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator("h1").filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".skeleton:not(#skeleton .skeleton)").filter({ visible: true })).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

/**
 * The §2.4 matrix for one screen: 360/390/430 px × EN/TL × light/dark × 100/200 % text.
 * Every combination is checked; a screenshot of each goes to test-results/v22/<batch>/.
 * Collects every problem first, so one run lists them all.
 */
export async function checkMatrix(
  page: Page,
  batch: string,
  screen: string,
  url: string,
  verify?: (lang: Lang, text: (typeof TEXT_SIZES)[number]) => Promise<void>,
  sizes: readonly { width: number; height: number }[] = PHONE_WIDTHS,
  applyDisplay?: (lang: Lang, theme: Theme) => Promise<void>,
): Promise<string[]> {
  const problems: string[] = [];
  if (!page.url().startsWith("http")) await page.goto(url);
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const lang of LANGS) {
      for (const theme of THEMES) {
        await applyDisplay?.(lang, theme);
        await setDevice(page, lang, theme);
        for (const text of TEXT_SIZES) {
          await page.goto(url);
          await settled(page);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          if (text === 200) await doubleText(page);
          await verify?.(lang, text);
          const name = `${screen}-${size.width}-${lang}-${theme}${text === 200 ? "-200" : ""}`;
          await capturePage(page, shotPath(batch, name));
          for (const issue of await overflowIssues(page)) problems.push(`${name}: ${issue}`);
        }
      }
    }
  }
  return problems;
}
