import { mkdir } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix, expectNoOverflow, shotPath, type Lang, type Theme } from "./support/layout";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import { expectSlideFits, tvControls } from "./support/tv";

// v22-9 (D48): screen 11 Public board settings, the board's display (UD-9), Back to event for admins
// (backlog 3) and the manual TV (§6, UD-12; supersedes PD-12). Dummy names and example.com only.
const BATCH = "v22-9";
const EVENT = "Dummy Kapatid Cup sa Barangay San Isidro Labrador";
const TV_SIZES = [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }] as const;
const DISPLAYS: { locale: Lang; theme: Theme }[] = [
  { locale: "en", theme: "light" }, { locale: "fil", theme: "dark" }, { locale: "en", theme: "dark" }, { locale: "fil", theme: "light" },
];

/**
 * A drawn, published event with `courts` courts: every court but the last has a called match with
 * long team names (two of every three started with a point, the third "Called"); the last
 * court is free with "Coming up".
 */
/**
 * Team names. "long" (the fit matrix): two long styles with no shared first word, so the cards
 * show them whole, on 2 lines, a step smaller when needed. "shared": every team starts with
 * "Barangay", which court cards hide (v22-9 review).
 */
const PLACES = ["San Nicolas", "San Roque", "Poblacion", "Malolos", "Santa Cruz", "Bagong Silang", "Pinagbuhatan", "Kapitolyo"];
const teamName = (i: number, names: "long" | "shared") => {
  const nn = String(i + 1).padStart(2, "0");
  if (names === "shared") return `Barangay ${PLACES[i % PLACES.length]}${i >= PLACES.length ? ` ${nn}` : ""}`;
  return i % 2 ? `Brgy. San Isidro Labrador Kapatid ${nn}` : `Barangay Malaking Pangalan ng Koponan ${nn}`;
};

async function event(page: Page, courts: number, names: "long" | "shared" = "long", matte = false) {
  const email = uniqueEmail("v22-board-tv");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const calls = Math.max(1, courts - 1), pools = matte ? 8 : Math.ceil(calls / 2) + 1;
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(EVENT)},null,${courts}))`);
  const teams = Array.from({ length: pools * 4 }, (_, i) => ({ name: teamName(i, names), players: matte ? [`Dummy P${i + 1}A`, `Dummy P${i + 1}B`] : [`Dummy Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),${matte ? 2 : 1},(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(${pools}) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  const rev = `(public.tournament_desk_state(${q(id)})->>'revision')::int`;
  const scoreRev = (f: string) => `(select (y->>'score_revision')::int from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') y where (y->>'id')::uuid=${f})`;
  await localAdminRpc(email, `
    select public.admin_tournament_desk(${q(id)},${rev},'settings',${q(JSON.stringify({ courts, rest: 0, points: 11, margin: 2, needed: 1, format: "rally", confirmed: true, ...(matte ? { per_game: [{ game: 1, name: "Intermediate", lineup: "pair" }] } : {}) }))}::jsonb);
    ${matte ? `select public.admin_tournament_lineups(${q(id)},${rev},'save',jsonb_build_object('rows',(select jsonb_agg(jsonb_build_object('team',x->>'id','game',1,'players',jsonb_build_array(1,2))) from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'teams') x)));
    select public.admin_tournament_lineups(${q(id)},${rev},'lock','{}');` : ""}
    do $x$ declare t record; f record; n int := 0; used text[] := '{}'; begin
      for t in select x->>'id' id from jsonb_array_elements((select teams from public.admin_get_tournament(${q(id)}))) x loop
        perform public.admin_tournament_desk(${q(id)},${rev},'arrival',jsonb_build_object('team',t.id,'arrived',true));
      end loop;
      for f in select (x->>'id')::uuid id, x->>'team_a' a, x->>'team_b' b from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') x loop
        exit when n >= ${calls};
        continue when f.a = any(used) or f.b = any(used);
        used := used || f.a || f.b; n := n + 1;
        perform public.admin_tournament_desk(${q(id)},${rev},'call',jsonb_build_object('match',f.id,'court',n));
        if n % 3 <> 0 then
          perform public.tournament_score(f.id,${scoreRev("f.id")},gen_random_uuid(),'start','{}');
          perform public.tournament_score(f.id,${scoreRev("f.id")},gen_random_uuid(),'point','{"side":"a","delta":1}');
        end if;
      end loop;
    end $x$;
    select public.admin_set_tournament_publication(${q(id)},0,true,${matte},${matte})`);
  const { code } = await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
  return { email, id, code };
}

/** UD-9: the board's own language and theme, saved by the admin RPC. */
async function setDisplay(email: string, id: string, locale: Lang, theme: Theme) {
  const p = await localAdminRpc<{ revision: number }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
  await localAdminRpc(email, `select public.admin_set_tournament_board_display(${q(id)},${p.revision},${q(locale)},${q(theme)})`);
}

/** A device whose own language and theme are the opposite of `locale` and `theme`. */
async function opposite(browser: Browser, origin: string, size: { width: number; height: number }, locale: Lang, theme: Theme) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  await context.addCookies([{ name: "opq-lang", value: locale === "fil" ? "en" : "fil", url: origin }]);
  await context.addInitScript((t) => { try { localStorage.setItem("pilaball-theme", t); } catch { /* none */ } }, theme === "dark" ? "light" : "dark");
  return context;
}

/**
 * v22 §6: the whole TV fits the screen (`scrollHeight <= clientHeight`), and every court card sits
 * inside it, clear of the header and the footer, with all of its content inside the card (a name may
 * end in "…" by design, but nothing spills out). TV polish 2: the controls pill sits in the header's second
 * line and never touches the event name, the Now calling marker, a court card or the Later row.
 */
async function tvFits(tv: Page): Promise<string[]> {
  return tv.evaluate(() => {
    const issues: string[] = [];
    const root = document.documentElement, main = document.querySelector("main")!;
    if (root.scrollHeight > root.clientHeight + 1) issues.push(`page scrolls: ${root.scrollHeight} > ${root.clientHeight}`);
    if (root.scrollWidth > root.clientWidth + 1) issues.push(`page scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`);
    if (main.scrollHeight > main.clientHeight + 1) issues.push(`board overflows: ${main.scrollHeight} > ${main.clientHeight}`);
    const box = (el: Element | null) => el?.getBoundingClientRect() ?? null;
    const header = box(main.querySelector(":scope > header")), footer = box(main.querySelector(":scope > footer")), pill = box(main.querySelector("nav[data-tv-glass]"));
    const apart = (a: DOMRect, b: DOMRect | null) => !b || a.bottom <= b.top + 1 || a.top >= b.bottom - 1 || a.right <= b.left + 1 || a.left >= b.right - 1;
    for (const el of main.querySelectorAll(":scope > header h1, [data-calling-marker], [data-later], [data-court]"))
      if (pill && !apart(pill, el.getBoundingClientRect())) issues.push(`the controls touch ${el.getAttribute("aria-label") ?? el.tagName}`);
    for (const card of document.querySelectorAll<HTMLElement>("[data-court]")) {
      const r = card.getBoundingClientRect(), name = card.getAttribute("aria-label");
      if (r.top < 0 || r.left < 0 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1) issues.push(`${name} is off screen`);
      for (const [label, other] of [["header", header], ["footer", footer]] as const) if (!apart(r, other)) issues.push(`${name} overlaps the ${label}`);
      if (card.scrollHeight > card.clientHeight + 1) issues.push(`${name} cuts off its content (${card.scrollHeight} > ${card.clientHeight})`);
      // Team names: at most 2 lines (a step smaller first, then "…").
      for (const team of card.querySelectorAll<HTMLElement>("[data-name-step]")) {
        // Boxes are measured after the TV's zoom (1.5× on 1080p); line-height is not.
        const zoom = parseFloat(main.style.zoom) || 1;
        const lines = team.getBoundingClientRect().height / (parseFloat(getComputedStyle(team).lineHeight) * zoom);
        if (lines > 2.05) issues.push(`${name}: a team name takes ${lines.toFixed(1)} lines`);
        const suffixPart = team.querySelector("[data-name-suffix]")?.getBoundingClientRect();
        const nameBox = team.getBoundingClientRect();
        if (suffixPart && (suffixPart.left < nameBox.left - 1 || suffixPart.right > nameBox.right + 1)) {
          issues.push(`${name}: the suffix leaves the name box`);
        }
        // A 1–2 letter last word ("A", "14") stays on the line of the word before it (keepSuffix).
        const walk = document.createTreeWalker(team, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          if (node.parentElement?.closest(".sr-only")) continue;
          const text = node.textContent ?? "", m = /\S\u00a0(\S{1,2})$/.exec(text);
          if (!m) continue;
          const at = text.length - m[1].length, box = (from: number) => { const range = document.createRange(); range.setStart(node!, from); range.setEnd(node!, from + 1); return range.getBoundingClientRect(); };
          const suffix = box(text.length - 1), boundary = team.getBoundingClientRect();
          if (suffix.left < boundary.left - 1 || suffix.right > boundary.right + 1) {
            issues.push(`${name}: suffix "${m[1]}" leaves step ${team.getAttribute("data-name-step")} name box [${boundary.left}, ${boundary.right}] at [${suffix.left}, ${suffix.right}]`);
          }
          if (Math.abs(box(at - 2).top - box(at).top) > 2) issues.push(`${name}: "${m[1]}" sits alone on its own line`);
        }
      }
      for (const el of card.querySelectorAll<HTMLElement>("h2, span, p")) {
        if (el.closest("svg") || !el.textContent?.trim()) continue;
        // Inside a team name's 2-line box, lines past the "…" are hidden by design; the box itself is checked.
        if (el.parentElement?.closest("[data-name-step]")) continue;
        const e = el.getBoundingClientRect();
        if (e.top < r.top - 1 || e.bottom > r.bottom + 1 || e.left < r.left - 1 || e.right > r.right + 1) issues.push(`${name}: "${el.textContent.trim().slice(0, 30)}" spills out of the card`);
      }
    }
    return issues;
  });
}

test("v22-9 Public board settings (screen 11) fit, with the names consent and the QR sheet", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(240_000);
  const { id } = await event(page, 2);
  expect(await checkMatrix(page, BATCH, "board-settings", `/admin/tournaments/${id}/board`, async (lang, text) => {
    const fil = lang === "fil";
    await expect(page.getByRole("link", { name: "Overview" })).toBeVisible();
    await expect(page.getByRole("switch", { name: fil ? "Naka-publish" : "Published" })).toBeChecked();
    await expect(page.getByLabel(fil ? "Wika" : "Language")).toHaveValue("en");
    await expect(page.getByRole("group", { name: fil ? "Tema" : "Theme" }).getByRole("radio")).toHaveCount(2);
    await expect(page.locator("iframe")).toHaveCount(0);
    // Turning names on asks for the players' consent in place.
    await page.getByRole("switch", { name: fil ? "Mga pangalan ng player" : "Player names" }).click();
    await expect(page.getByRole("button", { name: fil ? "I-save ang player names" : "Save player names" })).toBeVisible();
    await expectNoOverflow(page, `Board settings with the consent, ${lang} at ${text}%`);
    await page.getByRole("button", { name: fil ? "Ipakita ang QR code" : "Show QR code" }).click();
    const sheet = page.getByRole("dialog", { name: fil ? "QR code ng board" : "Board QR code" });
    await expect(
      sheet.getByRole("img", {
        name: fil ? "I-scan para buksan ang public tournament board" : "Scan to open the public tournament board",
        exact: true,
      }),
    ).toBeVisible();
    await expectNoOverflow(page, `QR sheet, ${lang} at ${text}%`);
    await sheet.getByRole("button", { name: fil ? "Isara" : "Close" }).click();
    await expect(sheet).toBeHidden();
  })).toEqual([]);
});

for (const courts of [2, 6, 8, 12, 16, 17]) {
  test(`v22-9 TV fits ${courts} courts at 1280×720 and 1920×1080, EN and TL, light and dark (the board's display)`, { tag: "@fit" }, async ({ page, browser }) => {
    test.setTimeout(300_000);
    const { email, id, code } = await event(page, courts);
    const origin = new URL(page.url()).origin;
    const problems: string[] = [];
    for (const { locale, theme } of DISPLAYS) {
      await setDisplay(email, id, locale, theme);
      for (const size of TV_SIZES) {
        const context = await opposite(browser, origin, size, locale, theme);
        const tv = await context.newPage();
        try {
          await tv.goto(`/t/${code}/tv`);
          await expect(tv.locator("[data-court]").first()).toBeVisible();
          await tv.evaluate(() => document.fonts.ready);
          // UD-9: the TV shows the board's language and theme, not the device's.
          await expect(tv.locator("html")).toHaveAttribute("data-theme", theme);
          await expect(tv.locator("html")).toHaveAttribute("lang", locale);
          const pages = Math.ceil(courts / 8);
          const perPage = Math.ceil(courts / pages);
          for (let n = 1; n <= pages; n++) {
            if (n > 1) {
              await tv.keyboard.press("ArrowRight");
              await expect(tv.getByTestId("tv-page")).toHaveText(`${locale === "fil" ? "Mga court" : "Courts"} · ${n} / ${pages}`);
            }
            const shown = await tv.locator("[data-court]").count();
            expect(shown, `${courts} courts, page ${n}`).toBe(Math.min(perPage, courts - (n - 1) * perPage));
            const name = `tv-${courts}-courts-${size.width}-${locale}-${theme}${pages > 1 ? `-page-${n}` : ""}`;
            for (const issue of await tvFits(tv)) problems.push(`${name}: ${issue}`);
            await tv.screenshot({ path: shotPath(BATCH, name), animations: "disabled" });
          }
        } finally { await context.close(); }
      }
    }
    expect(problems).toEqual([]);
  });
}

test("Matte boards follow the organizer theme while the phone language stays viewer-controlled", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { email, id, code } = await event(page, 2);
  const saved = async () => {
    const p = await localAdminRpc<{ locale: string; theme: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
    return `${p.locale} ${p.theme}`;
  };
  // Screen 11: Language and Theme save at once, with the same revision as the other board settings.
  await page.goto(`/admin/tournaments/${id}/board`);
  await page.getByLabel("Language").selectOption("fil");
  await expect(page.getByRole("status").filter({ hasText: "Display saved." })).toBeVisible();
  await expect.poll(saved).toBe("fil light");
  // The page is now in English still (the admin's own language); the theme radio group saves too.
  await expect(page.getByRole("group", { name: "Theme" })).toBeEnabled();
  await page.getByRole("group", { name: "Theme" }).getByRole("radio", { name: "Dark" }).check();
  await expect.poll(saved).toBe("fil dark");
  await page.reload();
  await expect(page.getByLabel("Language")).toHaveValue("fil");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  const origin = new URL(page.url()).origin;

  // The TV, on a device set to English and Light: the board's Taglish and Dark.
  const tvContext = await opposite(browser, origin, { width: 1280, height: 720 }, "fil", "dark");
  // A fresh phone: no language or theme of its own yet.
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const tv = await tvContext.newPage();
    await tv.goto(`/t/${code}/tv`);
    await expect(tv.locator("html")).toHaveAttribute("lang", "fil");
    await expect(tv.locator("html")).toHaveAttribute("data-theme", "dark");
    const row = await tvControls(tv);
    await expect(row).toHaveAccessibleName("Mga control ng TV");
    await expect(row.getByRole("button", { name: "Mga court", exact: true })).toHaveAttribute("aria-pressed", "true");
    // D48: the selected view is ink on the selected fill; the others have none.
    await expect(row.getByRole("button", { name: "Mga court", exact: true })).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(row.getByRole("button", { name: "Mga pool", exact: true })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

    const phone = await phoneContext.newPage();
    await phone.goto(`/t/${code}`);
    await expect(phone.locator("html")).toHaveAttribute("lang", "fil");
    await expect(phone.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(phone.getByRole("tab", { name: "Mga court" })).toBeVisible();
    // The viewer's own choice wins on their device, and stays after a reload.
    await phone.getByRole("radio", { name: "English" }).click();
    await expect(phone.getByRole("tab", { name: "Courts" })).toBeVisible();
    await expect(phone.locator("html")).toHaveAttribute("lang", "en");
    await expect(phone.locator("[data-theme-toggle]")).toHaveCount(0);
    await phone.evaluate(() => localStorage.setItem("pilaball-theme", "light"));
    await phone.reload();
    await expect(phone.getByRole("tab", { name: "Courts" })).toBeVisible();
    await expect(phone.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(phone.locator("html")).toHaveAttribute("lang", "en");
    // The TV still follows the board, and picks up a new display on its next poll.
    await page.getByLabel("Language").selectOption("en");
    await expect(page.getByRole("status").filter({ hasText: "Display saved." })).toBeVisible();
    await expect(tv.locator("html")).toHaveAttribute("lang", "en", { timeout: 10_000 });
    await expect(await tvControls(tv)).toHaveAccessibleName("TV controls");
    await expect(tv.locator("html")).toHaveAttribute("data-theme", "dark");
  } finally { await Promise.all([tvContext.close(), phoneContext.close()]); }
});

test("v22-9 Back to event: only a platform admin of this event sees it, on the phone and the TV (backlog 3)", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { email, id, code } = await event(page, 2);
  const other = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament('Dummy other cup',null,1))`);
  // The admin's way in: screen 11's Open TV view ↗ carries ?desk=<event id>.
  await page.goto(`/admin/tournaments/${id}/board`);
  const tvHref = await page.getByRole("link", { name: "Open TV view (opens in a new tab)" }).getAttribute("href");
  expect(tvHref).toMatch(new RegExp(`/t/${code}/tv\\?desk=${id}$`));
  await page.goto(new URL(tvHref!).pathname + new URL(tvHref!).search);
  // TP2: the Back link hides with the controls; a key brings both back. TV polish 2: it is the controls' first item, focusable,
  // and the header keeps no space for it: the event name starts at the courts' left edge.
  const pill = await tvControls(page);
  const back = page.getByRole("link", { name: `Back to ${EVENT}` });
  await expect(back).toHaveAttribute("href", `/admin/tournaments/${id}`);
  await expect(pill.getByRole("link", { name: `Back to ${EVENT}` })).toHaveCount(0);
  await expect(back).toHaveText(`Back to ${EVENT}`);
  await back.focus();
  await expect(back).toBeFocused();
  const [nameBox, gridBox] = [(await page.locator("main > header h1").boundingBox())!, (await page.locator('[data-court="1"]').boundingBox())!];
  expect(Math.abs(nameBox.x - gridBox.x), `event name ${nameBox.x} vs courts ${gridBox.x}`).toBeLessThanOrEqual(2);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect((await tvControls(page)).getByRole("link", { name: "Open phone board" })).toHaveCount(0);
  await page.goto(`/t/${code}?desk=${id}`);
  const bar = page.getByRole("navigation", { name: "Tournament desk" });
  await bar.getByRole("link", { name: `Back to ${EVENT}` }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}$`));
  await expect(page.getByRole("heading", { level: 1, name: EVENT })).toBeVisible();

  // Nothing for the admin without ?desk, or with another event's id.
  for (const query of ["", `?desk=${other}`, "?desk=not-an-id"]) {
    await page.goto(`/t/${code}${query}`);
    await expect(page.getByRole("heading", { level: 1, name: EVENT })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Back to/ })).toHaveCount(0);
  }
  // Nothing for a signed-out viewer or a signed-in organizer who isn't an admin, even with the event's id.
  const anon = await browser.newContext();
  const organizer = await browser.newContext();
  try {
    const a = await anon.newPage(), o = await organizer.newPage();
    await signInWithNewClub(o, "v22-board-organizer", "Dummy Board Club");
    for (const viewer of [a, o]) {
      for (const path of [`/t/${code}?desk=${id}`, `/t/${code}/tv?desk=${id}`]) {
        await viewer.goto(path);
        await expect(viewer.getByRole("heading", { level: 1, name: EVENT })).toBeVisible();
        await expect(viewer.getByRole("link", { name: /^Back to/ })).toHaveCount(0);
        await expect(viewer.getByRole("navigation", { name: "Tournament desk" })).toHaveCount(0);
      }
    }
  } finally { await Promise.all([anon.close(), organizer.close()]); }
});

test("v22-9 court cards hide the event's shared prefix (every team starts with Barangay); the full names stay for screen readers and in Pools", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { code } = await event(page, 6, "shared");
  const viewer = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    // The TV: "San Nicolas" on the card, "Barangay San Nicolas" for screen readers.
    const tv = await viewer.newPage();
    await tv.goto(`/t/${code}/tv`);
    const names = tv.locator('[data-court="1"] [data-name-step]');
    await expect(names).toHaveCount(2);
    const shown = await names.locator(":scope > [aria-hidden]").allTextContents();
    const full = await names.locator(":scope > .sr-only").allTextContents();
    expect(shown).toHaveLength(2);
    for (const [i, n] of shown.entries()) {
      expect(n).not.toMatch(/^Barangay/);
      // On screen the team number stays with the word before it (a no-break space); screen readers get the plain name.
      expect(n).not.toMatch(/ \S{1,2}$/);
      expect(full[i]).toBe(`Barangay ${n.replace(/\u00a0/g, " ")}`);
    }
    // A called court ("Called") has one "vs" between the names; a court in play has none.
    const called = tv.locator("[data-court]").filter({ hasText: "Called" }).first();
    await expect(called.getByText("vs", { exact: true })).toHaveCount(1);
    await expect(tv.locator('[data-court="1"]').getByText("vs", { exact: true })).toHaveCount(0);

    // The phone board's card too; its Pools table keeps the full names.
    const phone = await viewer.newPage();
    await phone.goto(`/t/${code}`);
    const card = phone.getByRole("article", { name: "Court 1", exact: true });
    await expect(card.getByText(full[0], { exact: true })).toHaveClass(/sr-only/);
    await expect(card.getByText(shown[0], { exact: true }).first()).toBeVisible();
    await phone.getByRole("tab", { name: "Pools", exact: true }).click();
    await expect(phone.getByRole("region", { name: "Pool A", exact: true })).toContainText("Barangay ");
  } finally { await viewer.close(); }
});

test("Matte TV controls stay clear and hide on idle while the ticker scrolls at the set speed", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { id, code } = await event(page, 6, "shared");
  // As the event's admin (Back in the controls), with the longest event name and a match called (the Now calling marker).
  const viewer = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, storageState: await page.context().storageState() });
  try {
    const tv = await viewer.newPage();
    // The test clock drives the 8 s and 5 s timers and the 8 s sets; the fade is real time, so assertions wait for it.
    await tv.clock.install();
    await tv.goto(`/t/${code}/tv?desk=${id}`);
    const pill = tv.locator("main nav[data-tv-glass]");
    await expect(pill).toBeVisible();
    await expect(tv.getByRole("navigation", { name: "TV controls" })).toBeVisible();
    const grid = async () => (await tv.locator('[data-court="1"]').boundingBox())!;
    const before = await grid();

    // The controls take the header's second line: the live line hides meanwhile; the pill starts at the event name's left edge,
    // which is the courts' left edge (Back is the pill's first item, so the header keeps no space for it).
    const live = tv.locator("main > header [data-live-line]");
    await expect(live).toBeVisible();
    await expect(tv.getByRole("link", { name: `Back to ${EVENT}` })).toBeVisible();
    await expect(tv.locator("[data-calling-marker]")).toBeVisible();
    const [p, h1] = [(await pill.boundingBox())!, (await tv.locator("main > header h1").boundingBox())!];
    expect(p.x).toBeGreaterThanOrEqual(h1.x + h1.width);
    expect(Math.abs(h1.x - before.x), `event name ${h1.x} vs courts ${before.x}`).toBeLessThanOrEqual(2);
    // It touches nothing: no court card, not Later, not the Now calling marker, not the event name.
    const touching = (also = "") => tv.evaluate((extra) => {
      const p = document.querySelector("main nav[data-tv-glass]")!.getBoundingClientRect();
      return [...document.querySelectorAll(`main > header h1, [data-calling-marker], [data-later], [data-court]${extra}`)]
        .filter(el => { const r = el.getBoundingClientRect(); return !(r.bottom <= p.top || r.top >= p.bottom || r.right <= p.left || r.left >= p.right); })
        .map(el => el.getAttribute("aria-label") ?? el.tagName);
    }, also);
    expect(await touching()).toEqual([]);
    const headerBox = async () => (await tv.locator("main > header").boundingBox())!;
    const shownHeader = await headerBox();
    // TQ3: glass, a 16 px blur and a 1 px hairline; nothing else on the board is glass.
    await expect(pill).toHaveCSS("backdrop-filter", "blur(18px) saturate(1.6)");
    await expect(pill).toHaveCSS("border-top-width", "1px");
    expect(await tv.evaluate(() => [...document.querySelectorAll("main *")].filter(el => getComputedStyle(el).backdropFilter !== "none").length)).toBe(2);

    // TP2: after 8 s with no activity the pill hides and the live line comes back; nothing on the board moves, the header keeps its height.
    await tv.clock.runFor(8_000);
    await expect(pill).toBeHidden();
    await expect(live).toBeVisible();
    expect(await headerBox()).toEqual(shownHeader);
    await expect(pill).toHaveCSS("opacity", "0");
    await expect(pill).toHaveCSS("pointer-events", "none");
    expect(await grid()).toEqual(before);
    await expect(tv.getByRole("navigation", { name: "TV controls" })).toHaveCount(0);
    // Any key brings it back (a remote's OK); 5 s after the last activity it hides again.
    await tv.keyboard.press("Enter");
    await expect(pill).toBeVisible();
    expect(await grid()).toEqual(before);
    await tv.clock.runFor(5_000);
    await expect(pill).toBeHidden();
    // The arrows still page while it is hidden. On Pools the pill never touches the stage bar or a table either.
    await tv.keyboard.press("ArrowRight");
    await expect(tv.locator("main")).toHaveAttribute("data-view", "pools");
    await expect(pill).toBeVisible();
    expect(await touching(", main section[aria-label]")).toEqual([]);
    await tv.keyboard.press("Home");
    await expect(tv.locator("main")).toHaveAttribute("data-view", "courts");
    await tv.clock.runFor(5_000);
    await expect(pill).toBeHidden();

    // Tab moves keyboard focus into the pill; while it is there the pill never hides.
    let inside = false;
    for (let i = 0; i < 8 && !inside; i++) {
      await tv.keyboard.press("Tab");
      inside = await tv.evaluate(() => !!document.activeElement?.closest("nav[data-tv-glass]"));
    }
    expect(inside, "Tab reaches the controls").toBe(true);
    await expect(pill).toBeVisible();
    await tv.clock.runFor(60_000);
    await expect(pill).toBeVisible();
    await expect(tv.locator(":focus")).toBeVisible();
    // Focus leaves (Escape does nothing here, so blur it): 5 s later the pill hides.
    await tv.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await tv.clock.runFor(5_000);
    await expect(pill).toBeHidden();

    // TP5: the free court (Court 6) is the court drawn faded with "Next here" and the match.
    const free = tv.locator('[data-court="6"]');
    await expect(free).toHaveAttribute("data-status", "free");
    await expect(free.locator("[data-free-court]")).toHaveClass(/matte-well/);
    await expect(free).toContainText("Next here");
    // What a match shows on screen: the short name (the sr-only full name is for screen readers).
    const nextHere = await free.locator("[data-court-text] span.font-semibold").first().evaluate((el) => (el.querySelector("[aria-hidden]") ?? el).textContent!.trim());

    const ticker = tv.getByRole("group", { name: "Coming up", exact: true });
    const items = ticker.locator("[data-later-item]");
    await expect(items).toHaveCount(18);
    await expect(items.nth(1)).toContainText("Waiting for a court");
    const seen = await items.locator("p").evaluateAll(els => els.map(el => (el.querySelector("[aria-hidden]") ?? el).textContent!.trim()));
    expect(seen).not.toContain(nextHere);
    expect(await ticker.evaluate(el => !!el.closest("[aria-live]") || !!el.querySelector("[aria-live]"))).toBe(false);
    const track = ticker.locator("[data-marquee]");
    await expect(track).toHaveCSS("animation-play-state", "running");
    await tv.keyboard.press("Space");
    await expect(pill).toBeVisible();
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await tv.keyboard.press("Space");
    await expect(track).toHaveCSS("animation-play-state", "running");
    await ticker.hover();
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await pill.hover();
    await expect(track).toHaveCSS("animation-play-state", "running");
    await pill.getByRole("button", { name: "Follow on your phone" }).click();
    await expect(tv.getByRole("dialog")).toBeVisible();
    await expect(track).toHaveCSS("animation-play-state", "paused");
    await tv.keyboard.press("Escape");
    await expect(tv.getByRole("dialog")).toBeHidden();
    await expect(track).toHaveCSS("animation-play-state", "running");
    const speed = () => track.evaluate(el => el.getBoundingClientRect().width / 2 / parseFloat(getComputedStyle(el).animationDuration));
    await expect.poll(async () => Math.round(await speed())).toBe(40);
    // The footer row is one fixed height (44 px at 720p), as before.
    expect((await tv.locator("main > footer").boundingBox())!.height).toBe(44);
    await tv.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(async () => Math.round(await speed())).toBe(60);
  } finally { await viewer.close(); }

  // Reduced motion: the sets swap and the pill shows and hides without a fade.
  const still = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, reducedMotion: "reduce" });
  try {
    const tv = await still.newPage();
    await tv.clock.install();
    await tv.goto(`/t/${code}/tv`);
    const later = tv.getByRole("group", { name: "Coming up", exact: true });
    await expect(later.locator("[data-later-item]")).toHaveCount(3);
    await expect(later.locator("[data-marquee]")).toHaveCount(0);
    // No fade: the app's reduced-motion rule leaves at most 0.01 ms (globals.css), so nothing visibly fades.
    const fade = (l: import("@playwright/test").Locator) => l.evaluate(el => Math.max(...getComputedStyle(el).transitionDuration.split(",").map(parseFloat)));
    expect(await fade(later.locator("ol"))).toBeLessThan(0.001);
    expect(await fade(tv.locator("main nav[data-tv-glass]"))).toBeLessThan(0.001);
    await tv.clock.runFor(16_000);
    await expect(later.locator("[data-later-page] [aria-hidden]")).toHaveText("2/6");
    expect(await fade(later.locator("ol"))).toBeLessThan(0.001);
  } finally { await still.close(); }
});


test("Matte court and pool capture, QR focus and copy, and 390 px phone navigation", { tag: "@fit" }, async ({ page, browser }) => {
  test.setTimeout(240_000);
  const { email, id, code } = await event(page, 8, "shared", true);
  const out = "work/matte-ticker-speed";
  await mkdir(out, { recursive: true });
  const origin = new URL(page.url()).origin;
  for (const theme of ["light", "dark"] as const) {
    await setDisplay(email, id, "en", theme);
    const sizes = [...TV_SIZES, { width: 1440, height: 900 }];
    for (const size of sizes) {
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: false, hasTouch: false, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"], storageState: await page.context().storageState() });
      try {
        const tv = await context.newPage();
        await tv.clock.install();
        await tv.goto(`/t/${code}/tv?desk=${id}`);
        const header = tv.locator("main > header"), pill = tv.locator("nav[data-tv-glass]");
        const court = tv.locator('[data-court="1"]');
        await expect(court.locator("[data-lineup-side]")).toHaveCount(2);
        await expect(tv.locator('[data-court][data-status="called"]').first()).toBeVisible();
        await expect(tv.locator("[data-calling-marker]")).toBeVisible();
        await expect(tv.locator("main")).toHaveCSS("background-color", theme === "light" ? "rgb(243, 244, 246)" : "rgb(14, 16, 20)");
        await expect(pill.getByRole("link", { name: "Open phone board" })).toHaveCount(0);
        await expect(tv.locator("[data-theme-toggle]")).toHaveCount(0);
        for (const view of ["courts", "pools"] as const) {
          await tv.keyboard.press(view === "courts" ? "1" : "2");
          await expect(tv.locator("main")).toHaveAttribute("data-view", view);
          await expect(pill).toBeVisible();
          await expectSlideFits(tv);
          if (view === "courts") await expect.poll(() => tvFits(tv)).toEqual([]);
          const box = await header.boundingBox();
          const dashed = await tv.locator("main :not(svg *)").evaluateAll(els => els.filter(el => {
            const style = getComputedStyle(el);
            return [style.borderTopStyle, style.borderRightStyle, style.borderBottomStyle, style.borderLeftStyle].some(s => s === "dashed" || s === "dotted");
          }).length);
          expect(dashed).toBe(0);
          await tv.screenshot({ path: `${out}/tv-${size.width}-${theme}-${view}-shown.png` });
          await tv.clock.runFor(8_000);
          await expect(pill).toBeHidden();
          expect(await header.boundingBox()).toEqual(box);
          await expectSlideFits(tv);
          await tv.screenshot({ path: `${out}/tv-${size.width}-${theme}-${view}-hidden.png` });
        }
        if (size.width === 1920) {
          await expect(tv.getByTestId("tv-page")).toHaveText("Pools · 1 / 2");
          await expect(tv.locator("[data-pool-name]").first()).toBeVisible();
          await expect(tv.getByRole("columnheader", { name: "Status" })).toHaveCount(4);
          await expect(tv.getByText("Court 1", { exact: true }).first()).toBeVisible();
          const ratio = await tv.locator("[data-pools-per-page]").evaluate(grid => {
            const names = [...grid.querySelectorAll<HTMLElement>("[data-pool-name]")];
            const width = grid.clientWidth;
            const card = grid.querySelector("section")!;
            const name = names[0].closest("td")!;
            const other = (card.clientWidth - name.clientWidth);
            const canvas = document.createElement("canvas").getContext("2d")!;
            canvas.font = getComputedStyle(names[0]).font;
            return { eightNameSpaceAt1080: Math.round(((width - 48) / 4 - other) * 1.5),
              widestNameAt1080: Math.round(Math.max(...names.map(el => canvas.measureText(el.querySelector("[aria-hidden]")?.textContent ?? el.textContent ?? "").width)) * 1.5) };
          });
          console.log("MATTE POOL FIT", theme, JSON.stringify(ratio));
          expect(ratio.eightNameSpaceAt1080).toBeLessThan(ratio.widestNameAt1080);
          await tv.keyboard.press("1");
          const font = async (selector: string) => court.locator(selector).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize) * Number((el.closest("main") as HTMLElement).style.zoom));
          expect(await font("[data-score-tone]")).toBeGreaterThanOrEqual(72);
          expect(await font("[data-name-step]")).toBeGreaterThanOrEqual(22);
          expect(await font("h2")).toBeGreaterThanOrEqual(24);
          expect(await font("[data-testid^=public-score]")).toBeGreaterThanOrEqual(18);
          const follow = (await tvControls(tv)).getByRole("button", { name: "Follow on your phone" });
          await follow.click();
          const dialog = tv.getByRole("dialog", { name: "Follow on your phone" });
          await expect(dialog.getByRole("img")).toBeVisible();
          for (let step = 0; step < 6; step++) {
            await tv.keyboard.press("Tab");
            expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
          }
          await dialog.getByRole("button", { name: "Copy link" }).click();
          await expect(dialog.getByRole("status")).toHaveText("Link copied");
          expect(await tv.evaluate(() => navigator.clipboard.readText())).toBe(await dialog.getByRole("link").getAttribute("href"));
          await tv.screenshot({ path: `${out}/tv-${theme}-qr.png` });
          await tv.keyboard.press("Escape");
          await expect(follow).toBeFocused();
          await follow.click();
          await dialog.getByRole("button", { name: "Close" }).click();
          await expect(dialog).toBeHidden();
          await follow.click();
          await tv.mouse.click(2, 2);
          await expect(dialog).toBeHidden();
          await tv.emulateMedia({ contrast: "more", reducedMotion: "reduce" });
          await expect(pill).toHaveCSS("backdrop-filter", "none");
        }
      } finally { await context.close(); }
    }
    for (const locale of ["en", "fil"] as const) {
      await setDisplay(email, id, locale, theme);
      const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
      try {
        await phone.clock.install();
        await phone.goto(`${origin}/t/${code}`);
        await expect(phone.locator("[data-theme-toggle]")).toHaveCount(0);
        if (locale === "en") {
          const playing = phone.locator('[data-court="1"][data-status="playing"]');
          const called = phone.locator('[data-court][data-status="called"]').first();
          const free = phone.locator('[data-court][data-status="free"]').first();
          await expect(playing.locator("[data-score-tone]")).toHaveText(["1", "0"]);
          await expect(playing.locator('[data-score-tone="trail"]')).toHaveText("0");
          await expect(playing.locator("[data-lineup-side]")).toHaveCount(2);
          await expect(playing.getByText("Games 0–0 · Game 1 · Intermediate", { exact: true })).toBeVisible();
          await expect(playing.getByText(/^Pool [A-H] · Round \d+$/)).toBeVisible();
          await expect(playing).not.toContainText(/G1 · Players|Game 1:|Games won:/);
          await expect(playing).toHaveCSS("outline-style", "none");
          await expect(called.getByText(/^Go to Court \d+$/)).toBeVisible();
          await expect(called.locator("[data-lineup-side]")).toHaveCount(2);
          await expect(called).not.toHaveCSS("box-shadow", "none");
          await expect(free.getByText("Next here", { exact: true })).toBeVisible();
          await phone.screenshot({ path: `${out}/phone-390-${theme}-courts.png` });
          for (const [status, card] of [["playing", playing], ["called", called], ["free", free]] as const) {
            await card.screenshot({ path: `${out}/phone-390-${theme}-${status}.png` });
          }
        }
        for (const width of [360, 390, 430]) for (const zoom of [100, 200]) {
          await phone.setViewportSize({ width, height: 844 });
          await phone.locator("html").evaluate((el, percent) => { el.style.fontSize = `${percent}%`; }, zoom);
          await phone.getByRole("tab", { name: locale === "en" ? "Courts" : "Mga court" }).click();
          await expectNoOverflow(phone, `Matte Courts ${theme} ${locale} ${width}/${zoom}`);
          await phone.getByRole("tab", { name: locale === "en" ? "Pools" : "Mga pool" }).click();
          await expectNoOverflow(phone, `Matte Pools ${theme} ${locale} ${width}/${zoom}`);
          if (width === 390 && zoom === 100 && locale === "en") await phone.screenshot({ path: `${out}/phone-390-${theme}-pools.png` });
          await phone.getByRole("button", { name: "Court 1", exact: true }).first().click();
          const highlighted = phone.locator('[data-court="1"]');
          await expect(highlighted).toHaveAttribute("data-highlighted", "true");
          await expect(highlighted).toBeFocused();
          const selection = highlighted.getByText(locale === "en" ? "Selected from Pools" : "Pinili sa Mga pool", { exact: true });
          await expect(selection).toBeVisible();
          await expect(highlighted).toHaveCSS("outline-style", "solid");
          await phone.clock.runFor(2500);
          await expect(selection).toHaveCount(0);
          await expect(highlighted).toHaveCSS("outline-style", "none");
        }
      } finally { await phone.close(); }
    }
  }
});
