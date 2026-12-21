import { expect, test, type Browser, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { startSession } from "./support/live";
import { signInWithNewClub } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

// Sidebar motion (follow-up to section G, Kenji: "hindi maayos yung animation pag nag-e-extend").
// One structure in both states: icons stay put, words never wrap (they clip and fade), the header and
// footer don't move, and the content's padding changes once instead of on every frame.

const LAPTOP = { width: 1440, height: 900 };
const roster = JSON.stringify(Array.from({ length: 4 }, (_, i) => ({ name: `Team ${i + 1}`, players: [`Player ${i + 1}`] })));

/** Everything about the sidebar that must not jump, read in one go (synchronously, inside the page). */
type Snapshot = {
  width: number;
  padding: number;
  overflow: number;
  icons: number[];
  avatar: number;
  toggle: number;
  logo: number;
  top: [number, number];
  user: [number, number];
  rows: number[];
  wrapped: string[];
  labelOpacity: number;
};

const SNAPSHOT = () => {
  const aside = [...document.querySelectorAll<HTMLElement>("[data-desktop-sidebar]")].find((el) => el.offsetParent !== null || getComputedStyle(el).display !== "none")!;
  const centre = (el: Element) => { const b = el.getBoundingClientRect(); return Math.round((b.left + b.width / 2) * 10) / 10; };
  const lines = (el: Element) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
  };
  const box = (el: Element): [number, number] => { const b = el.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)]; };
  // Words that must stay on one line: row labels, group labels, the brand.
  const words = [...aside.querySelectorAll("[data-sidebar-label], [data-sidebar-group] p, [data-sidebar-top] .text-headline")];
  const firstLabel = aside.querySelector("[data-sidebar-label]")!.parentElement!;
  return {
    width: Math.round(aside.getBoundingClientRect().width * 10) / 10,
    padding: parseFloat(getComputedStyle(document.querySelector("[data-sidebar-content]")!).paddingLeft),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    icons: [...aside.querySelectorAll("[data-sidebar-icon]")].map(centre),
    avatar: centre(aside.querySelector("[data-sidebar-user] [data-tip]")!),
    toggle: centre(aside.querySelector("[data-sidebar-toggle]")!),
    logo: centre(aside.querySelector("[data-sidebar-top] svg")!),
    top: box(aside.querySelector("[data-sidebar-top]")!),
    user: box(aside.querySelector("[data-sidebar-user]")!),
    rows: [...aside.querySelectorAll("[data-sidebar-icon]")].map((el) => Math.round(el.getBoundingClientRect().top)),
    wrapped: words.filter((el) => lines(el) > 1).map((el) => el.textContent ?? ""),
    labelOpacity: Math.round(parseFloat(getComputedStyle(firstLabel).opacity) * 100) / 100,
  };
};

/** Clicks the toggle inside the page and samples ~50 ms and ~150 ms into the transition, then the end state. */
async function toggleAndSample(page: Page): Promise<{ at50: Snapshot; at150: Snapshot; end: Snapshot }> {
  return page.evaluate(async (source) => {
    const snapshot = new Function(`return (${source})()`) as () => Snapshot;
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    ([...document.querySelectorAll<HTMLElement>("[data-sidebar-toggle]")].find((el) => el.offsetParent))!.click();
    const start = performance.now();
    await wait(50 - (performance.now() - start));
    const at50 = snapshot();
    await wait(150 - (performance.now() - start));
    const at150 = snapshot();
    await wait(450);
    return { at50, at150, end: snapshot() };
  }, SNAPSHOT.toString());
}

const still = (page: Page) => page.evaluate(SNAPSHOT) as Promise<Snapshot>;

/** Icons, the logo, the toggle and the avatar sit at the rail's centre (38 px), within 1 px, in every sample. */
function expectStill(sample: Snapshot, rest: Snapshot, where: string) {
  expect(sample.wrapped, `${where}: no word wraps`).toEqual([]);
  expect(sample.icons.length, where).toBe(rest.icons.length);
  for (const [i, x] of sample.icons.entries()) expect(Math.abs(x - 38), `${where}: icon ${i} at x ${x}`).toBeLessThanOrEqual(1);
  for (const [name, x] of [["logo", sample.logo], ["toggle", sample.toggle], ["avatar", sample.avatar]] as const) {
    expect(Math.abs(x - 38), `${where}: ${name} at x ${x}`).toBeLessThanOrEqual(1);
  }
  expect(sample.rows, `${where}: rows keep their height`).toEqual(rest.rows);
  expect(sample.top, `${where}: header`).toEqual(rest.top);
  expect(sample.user, `${where}: footer`).toEqual(rest.user);
  expect(sample.overflow, `${where}: no horizontal scroll`).toBeLessThanOrEqual(0);
}

async function laptop(browser: Browser, reducedMotion: "reduce" | "no-preference" = "no-preference") {
  const context = await browser.newContext({ viewport: LAPTOP, isMobile: false, hasTouch: false, reducedMotion });
  return context.newPage();
}

/** Collapses then expands on the current page, checking the timeline and that nothing moves. */
async function checkBothWays(page: Page, where: string) {
  // Wait until the sidebar has finished loading (the session's rows arrive after the page).
  let previous = "";
  await expect.poll(async () => {
    const now = JSON.stringify((await still(page)).rows);
    const same = now === previous;
    previous = now;
    return same;
  }, { intervals: [500], timeout: 10_000 }).toBe(true);
  const expanded = await still(page);
  expect(expanded.width).toBe(256);
  expect(expanded.wrapped).toEqual([]);

  const collapse = await toggleAndSample(page);
  // Collapse: the words fade out at once, the width is on its way, and the content moved once, at the start.
  expect(collapse.at50.width, `${where}: collapsing at 50 ms`).toBeGreaterThan(76);
  expect(collapse.at50.width).toBeLessThan(256);
  expect(collapse.at50.padding, `${where}: the content moved at the start`).toBe(76);
  expect(collapse.at150.labelOpacity, `${where}: words gone by 150 ms`).toBe(0);
  expect(collapse.end.width).toBe(76);
  for (const [name, sample] of [["collapse 50 ms", collapse.at50], ["collapse 150 ms", collapse.at150], ["collapsed", collapse.end]] as const) {
    expectStill(sample, expanded, `${where}, ${name}`);
  }

  const expand = await toggleAndSample(page);
  // Expand: the width grows over the content, the words wait 80 ms, the content moves once, at the end.
  expect(expand.at50.width, `${where}: expanding at 50 ms`).toBeGreaterThan(76);
  expect(expand.at50.width).toBeLessThan(256);
  expect(expand.at50.labelOpacity, `${where}: words wait until 80 ms`).toBe(0);
  expect(expand.at50.padding, `${where}: the content waits for the end`).toBe(76);
  expect(expand.at150.padding).toBe(76);
  expect(expand.end.padding).toBe(256);
  expect(expand.end.labelOpacity).toBe(1);
  expect(expand.end.width).toBe(256);
  for (const [name, sample] of [["expand 50 ms", expand.at50], ["expand 150 ms", expand.at150], ["expanded", expand.end]] as const) {
    expectStill(sample, expanded, `${where}, ${name}`);
  }
}

test("sidebar motion: icons never move, words never wrap, header and footer stay, the content moves once", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await laptop(browser);
  const email = await signInWithNewClub(page, "motion", "Motion Club");
  makePlatformAdmin(email);
  await startSession(page, "Motion Night", { courts: 2 });
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-desktop-sidebar]").filter({ visible: true }).getByRole("button", { name: "Add players" })).toBeVisible();
  await checkBothWays(page, "open-play Courts");

  // The desk: the event's rows (Back, Overview…Setup, Teams…Details) behave the same.
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(`Motion dummy ${Date.now()}`)},'2027-01-24',2))`);
  await localAdminRpc(email, `select public.admin_import_tournament_teams(${q(id)},0,${q(roster)}); select 'true'::jsonb`);
  await localAdminRpc(email, `
    select public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,
      (select jsonb_build_array(jsonb_agg(team->'id')) from public.admin_get_tournament_state(${q(id)}) s, jsonb_array_elements(s.teams) team));
    select public.admin_tournament_desk(${q(id)},2,'settings','{"courts":2,"rest":0,"points":11,"margin":2,"needed":1,"format":"rally","confirmed":true}');
    select 'true'::jsonb`);
  await page.goto(`/admin/tournaments/${id}/desk`);
  await expect(page.locator("[data-sidebar-event]").filter({ visible: true })).toBeVisible();
  await checkBothWays(page, "desk");

  // The scorer screen fits both ways too.
  await page.goto(`/tournaments/${id}`);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible();
  for (const state of ["expanded", "collapsed"]) {
    expect((await still(page)).overflow, `scorer, ${state}`).toBeLessThanOrEqual(0);
    await page.keyboard.press("ControlOrMeta+Backslash");
    await page.waitForTimeout(400);
  }

  // A reload while collapsed: the first paint is already the rail. Every transition that starts from the
  // first moment is recorded; none may be the sidebar's or the content's.
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
  await page.addInitScript(() => {
    const runs: string[] = [];
    (window as unknown as { sidebarRuns: string[] }).sidebarRuns = runs;
    document.addEventListener("transitionrun", (e) => {
      const el = e.target as Element;
      if (el.closest("[data-desktop-sidebar], [data-sidebar-content]") === el || el.closest("[data-desktop-sidebar]")) runs.push(`${el.tagName}.${e.propertyName}`);
    }, true);
  });
  await page.reload({ waitUntil: "load" });
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true }).first()).toBeVisible();
  await page.waitForTimeout(500);
  const first = await page.evaluate(() => ({
    width: document.querySelector("[data-desktop-sidebar]")!.getBoundingClientRect().width,
    runs: (window as unknown as { sidebarRuns: string[] }).sidebarRuns,
  }));
  expect(first).toEqual({ width: 76, runs: [] });
});

test("sidebar motion: with reduced motion the sidebar swaps at once, no transition", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await laptop(browser, "reduce");
  await signInWithNewClub(page, "motion-rm", "Motion Club");
  await page.goto("/");
  const sidebar = page.locator("[data-desktop-sidebar]").filter({ visible: true });
  await expect(sidebar.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
  await page.waitForLoadState("networkidle"); // hydrated: the toggle's handler is attached
  const swap = () => page.evaluate(async () => {
    const aside = document.querySelector<HTMLElement>("[data-desktop-sidebar]")!;
    ([...document.querySelectorAll<HTMLElement>("[data-sidebar-toggle]")].find((el) => el.offsetParent))!.click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const label = aside.querySelector("[data-sidebar-label]")!.parentElement!;
    return {
      width: aside.getBoundingClientRect().width,
      padding: parseFloat(getComputedStyle(document.querySelector("[data-sidebar-content]")!).paddingLeft),
      opacity: getComputedStyle(label).opacity,
      // The page's reduced-motion rule leaves 0.01 ms at most; the sidebar's delays are zero.
      durations: [aside, label].map((el) => parseFloat(getComputedStyle(el).transitionDuration) * 1000),
      delay: parseFloat(getComputedStyle(label).transitionDelay),
      // Transitions of the sidebar or the content (anything else on the page may still be settling).
      running: document.getAnimations().filter((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target;
        return a instanceof CSSTransition && !!target?.closest("[data-desktop-sidebar], [data-sidebar-content]") && !target.closest("main");
      }).length,
    };
  });
  const collapsed = await swap();
  expect(collapsed).toMatchObject({ width: 76, padding: 76, opacity: "0", delay: 0, running: 0 });
  for (const ms of collapsed.durations) expect(ms).toBeLessThanOrEqual(0.01);
  const expanded = await swap();
  expect(expanded).toMatchObject({ width: 256, padding: 256, opacity: "1", delay: 0, running: 0 });
});
