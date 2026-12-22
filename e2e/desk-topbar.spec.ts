import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

// fix-desk-topbar (Kenji, Dec 21): on a laptop the sticky top bar floated over the large title ("Courts"
// showing through the compact bar, a lone "Saved" chip top right). On a laptop the bar is never see-through
// over the title: the small title shows only once the title is out of view, the bar is then opaque with its
// hairline across the page column, the save chip sits in the header row before scrolling, and nothing jumps.

const SIZES = [{ width: 1440, height: 900 }, { width: 1280, height: 800 }] as const;

type Rect = { top: number; bottom: number; left: number; right: number };
type Step = {
  y: number;
  mode: string;
  titled: boolean;
  /** The large title's text lines still visible: on screen and not under an opaque bar. */
  visibleLines: Rect[];
  h1: Rect;
  surface: Rect;
  /** How much the bar's background shows: its alpha times its opacity (0 = see-through, 1 = opaque). */
  paint: number;
  hairline: number;
  column: Rect;
  /** The row's visible actions (chip, buttons, Back), the small title excluded. */
  actions: Rect[];
  chip: Rect | null;
  small: { shown: boolean; rect: Rect; contrast: number } | null;
  overflow: number;
};

/** Everything the checks need, read in one go inside the page (synchronously, after the bar has settled). */
const READ = () => {
  const box = (el: Element) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
  const seen = (el: Element) => (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const h1 = [...document.querySelectorAll("[data-page-title]")].find(seen)!;
  const shell = h1.closest("[data-page-shell]")!;
  const bar = shell.querySelector<HTMLElement>(":scope > [data-top-bar]")!;
  const overlay = bar.dataset.topBar === "overlay";
  const surface = overlay ? bar.firstElementChild as HTMLElement : bar;
  const style = getComputedStyle(surface);
  const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
  const alpha = (value: string) => { const c = rgb(value); return c.length > 3 ? c[3] : c.length ? 1 : 0; };
  const paint = alpha(style.backgroundColor) * parseFloat(style.opacity);
  const s = box(surface);
  // An opaque bar hides what is under it; a see-through one hides nothing.
  const coveredTo = paint >= 0.999 ? s.bottom : 0;
  const range = document.createRange();
  range.selectNodeContents(h1);
  const visibleLines = [...range.getClientRects()]
    .filter((r) => r.width > 0)
    .map((r) => ({ top: Math.max(r.top, coveredTo, 0), bottom: Math.min(r.bottom, window.innerHeight), left: r.left, right: r.right }))
    .filter((r) => r.bottom - r.top > 0.5);
  const row = bar.querySelector("[data-small-title]")?.parentElement ?? bar.querySelector(".relative");
  const actions = row ? [...row.children].filter((el) => !el.hasAttribute("data-small-title") && seen(el) && el.getBoundingClientRect().width > 0).map(box) : [];
  const chipEl = [...bar.querySelectorAll("[data-sync], [role=status]")].find(seen);
  const smallEl = bar.querySelector<HTMLElement>("[data-small-title]");
  const luminance = (value: string) => {
    const [r, g, b] = rgb(value).slice(0, 3).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const smallStyle = smallEl ? getComputedStyle(smallEl) : null;
  const smallBg = smallStyle && alpha(smallStyle.backgroundColor) > 0 ? smallStyle.backgroundColor : style.backgroundColor;
  return {
    y: Math.round(window.scrollY),
    mode: overlay ? "overlay" : bar.dataset.desktop ?? "row",
    titled: bar.dataset.titled === "true",
    visibleLines,
    h1: box(h1),
    surface: s,
    paint,
    hairline: alpha(style.borderBottomColor) * parseFloat(style.opacity) * (parseFloat(style.borderBottomWidth) > 0 ? 1 : 0),
    column: box(shell.querySelector("main")!),
    actions,
    chip: chipEl ? box(chipEl) : null,
    small: smallEl && smallStyle ? {
      shown: parseFloat(smallStyle.opacity) > 0 && getComputedStyle(smallEl, "::before").content !== "none",
      rect: box(smallEl),
      contrast: contrast(smallStyle.color, smallBg),
    } : null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  } satisfies Step;
};

const meets = (a: Rect, b: Rect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

/** Scrolls down in small steps, letting the bar settle (its fade is 150 ms) before each check. */
async function scrollAndCheck(page: Page, where: string, limit = 220) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const steps: Step[] = [];
  for (let y = 0; y <= Math.min(max, limit); y += 6) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await page.waitForTimeout(220);
    steps.push(await page.evaluate(READ) as Step);
  }
  const rest = steps[0];
  expect(rest.overflow, `${where}: no sideways scroll`).toBeLessThanOrEqual(0);
  if (rest.mode === "header" && rest.chip) {
    // Before scrolling the save chip sits in the header row: level with the title, right of it.
    const centre = (rest.chip.top + rest.chip.bottom) / 2;
    expect(centre, `${where}: chip level with the title`).toBeGreaterThanOrEqual(rest.h1.top);
    expect(centre).toBeLessThanOrEqual(rest.h1.bottom);
  }
  for (const [i, step] of steps.entries()) {
    const at = `${where} at y=${step.y}`;
    // The bar never covers the part of the title you can still see.
    for (const line of step.visibleLines) {
      if (step.paint > 0) expect(meets(step.surface, line), `${at}: the bar over the visible title`).toBe(false);
      for (const action of step.actions) expect(meets(action, line), `${at}: an action over the title`).toBe(false);
    }
    // The small title only once the large one is out of view.
    if (step.small?.shown) expect(step.visibleLines, `${at}: small title while the title shows`).toEqual([]);
    // A bar that isn't above the title appears only after the title has fully scrolled away.
    if (step.mode !== "row" && step.paint > 0) expect(step.h1.bottom, `${at}: bar before the title left`).toBeLessThanOrEqual(0.5);
    if (step.titled) {
      // The compact bar: opaque, with its hairline, across the page column; the small title readable on it.
      expect(step.paint, `${at}: opaque`).toBeGreaterThanOrEqual(0.999);
      expect(step.hairline, `${at}: hairline`).toBeGreaterThan(0);
      expect(step.surface.left, `${at}: spans the column`).toBeLessThanOrEqual(step.column.left + 0.5);
      expect(step.surface.right).toBeGreaterThanOrEqual(step.column.right - 0.5);
      expect(step.surface.top).toBeLessThanOrEqual(0.5);
      if (step.small?.shown) {
        expect(step.small.contrast, `${at}: small title contrast`).toBeGreaterThanOrEqual(4.5);
        if (step.chip) {
          const mid = (r: Rect) => (r.top + r.bottom) / 2;
          expect(Math.abs(mid(step.chip) - mid(step.small.rect)), `${at}: chip and small title aligned`).toBeLessThanOrEqual(1);
        }
      }
    }
    // Nothing jumps: the chip keeps its x and only ever moves up (with the page, then it stays at the top).
    const before = steps[i - 1];
    if (before?.chip && step.chip) {
      expect(Math.abs(step.chip.left - before.chip.left), `${at}: chip x`).toBeLessThanOrEqual(0.5);
      expect(step.chip.top, `${at}: chip y`).toBeLessThanOrEqual(before.chip.top + 0.5);
    }
  }
  return steps;
}

async function laptop(page: Page, size: (typeof SIZES)[number], collapsed: boolean) {
  await page.setViewportSize(size);
  const now = await page.locator("html").getAttribute("data-sidebar");
  if ((now === "collapsed") !== collapsed) {
    await page.keyboard.press("ControlOrMeta+Backslash");
    if (collapsed) await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
    else await expect(page.locator("html")).not.toHaveAttribute("data-sidebar", "collapsed");
    await page.waitForTimeout(400);
  }
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("[data-page-title]").filter({ visible: true }).first()).toBeVisible();
  await page.waitForLoadState("networkidle"); // hydrated: the bar's observers are running
}

/** A drawn event with 32 teams in 8 pools on 16 courts: Courts and Arrivals scroll well past the title. */
async function longEvent(email: string) {
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(`Topbar dummy ${Date.now()}`)},'2027-01-24',2))`);
  const teams = Array.from({ length: 32 }, (_, i) => ({ name: `Team ${String(i + 1).padStart(2, "0")}`, players: [`Dummy ${i + 1} A`, `Dummy ${i + 1} B`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id' order by x->>'name')ids from(select x,ntile(8) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  await localAdminRpc(email, `select public.admin_tournament_desk(${q(id)},2,'settings','{"courts":16,"rest":0,"points":11,"margin":2,"needed":1,"format":"rally","confirmed":true}'); select 'true'::jsonb`);
  return id;
}

test("desk top bar on a laptop: Courts, Arrivals and Tournaments never show the bar over the title (both sizes, sidebar open and collapsed)", async ({ browser }) => {
  test.setTimeout(420_000);
  const context = await browser.newContext({ viewport: SIZES[0], isMobile: false, hasTouch: false });
  const page = await context.newPage();
  const email = await signInWithNewClub(page, "topbar", "Topbar Club");
  makePlatformAdmin(email);
  const id = await longEvent(email);
  const pages = [["Courts", `/admin/tournaments/${id}/desk`], ["Arrivals", `/admin/tournaments/${id}/desk/arrivals`], ["Tournaments", "/admin/tournaments"]] as const;
  for (const size of SIZES) {
    for (const collapsed of [false, true]) {
      for (const [name, url] of pages) {
        await open(page, url);
        await laptop(page, size, collapsed);
        const where = `${name} ${size.width}×${size.height} ${collapsed ? "collapsed" : "open"}`;
        const steps = await scrollAndCheck(page, where);
        // Each page scrolls its title away, so the compact bar is checked too, not only its absence.
        expect(steps.some((step) => step.titled && step.small?.shown), `${where}: the compact bar appeared`).toBe(true);
        if (name !== "Tournaments") expect(steps[0].mode, where).toBe("header");
        if (name === "Courts") await page.screenshot({ path: `test-results/desk-topbar-courts-${size.width}-${collapsed ? "collapsed" : "open"}.png` });
      }
    }
  }
  await context.close();
});

test("top bar on a laptop: every other organizer page with a top row or a small title", async ({ browser }) => {
  test.setTimeout(420_000);
  const context = await browser.newContext({ viewport: SIZES[0], isMobile: false, hasTouch: false });
  const page = await context.newPage();
  const email = await signInWithNewClub(page, "topbar-all", "Topbar Club");
  makePlatformAdmin(email);
  await startSession(page, "Topbar Night", { courts: 2 });
  const session = new URL(page.url()).pathname.match(/\/s\/[^/]+/)![0];
  const id = await longEvent(email);
  const pages = [
    `/admin/tournaments/${id}`, `/admin/tournaments/${id}/standings`, `/admin/tournaments/${id}/setup`,
    "/", "/settings", "/members", "/admin", session, `${session}/queue`, `${session}/payments`,
  ];
  for (const [size, collapsed] of [[SIZES[0], false], [SIZES[1], true]] as const) {
    for (const url of pages) {
      await open(page, url);
      await laptop(page, size, collapsed);
      await scrollAndCheck(page, `${url} ${size.width} ${collapsed ? "collapsed" : "open"}`);
    }
  }
  await context.close();
});

test("phones never change: the desk's bar is the row above the title and stays see-through", async ({ page }) => {
  test.setTimeout(180_000);
  const email = await signInWithNewClub(page, "topbar-phone", "Topbar Club");
  makePlatformAdmin(email);
  const id = await longEvent(email);
  await open(page, `/admin/tournaments/${id}/desk`);
  const bar = page.locator("[data-top-bar]").filter({ visible: true });
  // The row takes its 52 px + hairline above the title, as before.
  expect(Math.round((await bar.boundingBox())!.height)).toBe(53);
  const title = page.locator("[data-page-title]").filter({ visible: true });
  expect(Math.round((await title.boundingBox())!.y)).toBeGreaterThanOrEqual(53);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(bar).toHaveAttribute("data-titled", "true");
  await page.waitForTimeout(250);
  expect(await bar.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
});
