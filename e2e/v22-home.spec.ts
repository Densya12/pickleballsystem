import { expect, test } from "@playwright/test";
import { makePlatformAdmin, setTestAccountName } from "./support/db";
import { checkMatrix, doubleText, expectNoOverflow, setDevice, shotPath } from "./support/layout";
import { addMember, endSession, startSession } from "./support/live";
import { expectHomeClub, signInFrom, signInWithEmail, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";
import type { DeskState } from "../src/lib/tournament/desk";

const BATCH = "v22-3";

test("Home and Settings fit in every phone combination on an account without a name", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(6 * 60_000);
  const email = await signInWithNewClub(page, "v22-nameless", "Dummy Walk-in Club");

  expect(await checkMatrix(page, BATCH, "home-no-name", "/", async (lang) => {
    await expect(page.getByRole("heading", { level: 1, name: lang === "en" ? "Hi there" : "Kumusta", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveText("V");
    await expect(page.getByRole("link", { name: "Members", exact: true }))
      .toHaveAccessibleDescription(lang === "en" ? "No members yet" : "Wala pang member");
    await expect(page.locator("#upcoming")).toHaveCount(0);
  })).toEqual([]);
  expect(await checkMatrix(page, BATCH, "settings-no-name", "/settings", async () => {
    await expect(page.getByRole("list", { name: "Account" }).getByText(email, { exact: true })).toBeVisible();
  })).toEqual([]);
});

test("Home and Settings fit with a long first name and club name in every phone combination", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(6 * 60_000);
  const club = "Barangay San Isidro Ñorte Community Pickleball Association";
  const firstName = "MaríaConcepciónEsperanzaBuenaventura";
  const email = await signInWithNewClub(page, "v22-home", club);
  await expect(page.getByRole("heading", { level: 1, name: "Hi there", exact: true })).toBeVisible();
  const avatar = page.getByRole("link", { name: "Settings", exact: true });
  await expect(avatar).toHaveText("V");
  setTestAccountName(email, `${firstName} Santos`);
  await page.context().clearCookies();
  await signInWithEmail(page, email);
  await expectHomeClub(page, club);
  const heading = page.getByRole("heading", { level: 1, name: `Hi, ${firstName} Santos`, exact: true });
  await expect(heading).toBeVisible();
  await expect(avatar).toHaveText("M");
  await expect(page.locator("header time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator("nav.fixed")).toHaveCount(0);

  await avatar.click();
  const account = page.getByRole("list", { name: "Account" });
  await expect(account).toContainText(`${firstName} Santos`);
  await expect(account).toContainText(email);
  await expect(account.getByRole("link")).toHaveCount(0);
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: "Members", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expectHomeClub(page, club);

  await addMember(page, "Dummy Member One");
  await addMember(page, "Dummy Member Two");
  await page.goto("/");
  await page.getByRole("link", { name: "New session", exact: true }).click();
  const draftName = "Biyernes na Open Play sa Covered Court";
  await page.getByLabel("Session name").fill(draftName);
  await page.getByRole("button", { name: "Save as draft", exact: true }).click();
  await expectHomeClub(page, club);

  expect(await checkMatrix(page, BATCH, "home-long-names", "/", async (lang, text) => {
    await expect(heading).toBeVisible();
    const printedGreeting = heading.locator(".line-clamp-2");
    await expect(printedGreeting).toHaveText(`Hi, ${firstName}`);
    await expect(printedGreeting).toHaveCSS("-webkit-line-clamp", "2");
    expect(await printedGreeting.evaluate((el) => el.clientHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
    const sectionTitles = page.locator("#upcoming h2, #past h2");
    await expect(sectionTitles).toHaveText(lang === "en" ? ["Upcoming", "Recent sessions"] : ["Mga susunod", "Mga nakaraang session"]);
    for (const title of await sectionTitles.all()) await expect(title).toHaveCSS("font-weight", "600");
    const upcoming = page.locator("#upcoming");
    await expect(upcoming.getByRole("link")).toHaveCount(1);
    await expect(upcoming.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^(Repeat|Ulitin):/ })).toHaveCount(0);
    if (lang === "fil" && page.viewportSize()?.width === 390) {
      const draftTitle = upcoming.getByText(draftName, { exact: true });
      await expect(draftTitle).toBeVisible();
      const bounds = await draftTitle.evaluate((el) => ({
        height: el.clientHeight,
        contentHeight: el.scrollHeight,
        lineHeight: parseFloat(getComputedStyle(el).lineHeight),
      }));
      expect(bounds.height).toBeLessThanOrEqual(2 * bounds.lineHeight + 1);
      if (text === 100) expect(bounds.contentHeight).toBeLessThanOrEqual(bounds.height + 1);
    }
    await expect(page.getByRole("link", { name: "Members", exact: true }))
      .toHaveAccessibleDescription(lang === "en" ? "2 members" : "2 na member");
    const newSession = page.getByRole("link", { name: lang === "en" ? "New session" : "Bagong open play", exact: true });
    await expect(newSession).toHaveAccessibleDescription(lang === "en" ? "Open play" : "");
    if (lang === "fil") await expect(newSession).toHaveText("Bagong open play");
  })).toEqual([]);
  expect(await checkMatrix(page, BATCH, "settings-long-account", "/settings", async () => {
    await expect(account).toContainText(`${firstName} Santos`);
  })).toEqual([]);

  makePlatformAdmin(email);
  await page.setViewportSize({ width: 360, height: 800 });
  await setDevice(page, "en", "dark");
  await page.goto("/");
  const tournaments = page.getByRole("link", { name: "Tournaments", exact: true });
  await expect(tournaments).toBeVisible();
  const newSessionTile = page.getByRole("link", { name: "New session", exact: true });
  const membersTile = page.getByRole("link", { name: "Members", exact: true });
  const newSession = (await newSessionTile.boundingBox())!;
  const members = (await membersTile.boundingBox())!;
  const third = (await tournaments.boundingBox())!;
  expect(members.y).toBe(newSession.y);
  expect(Math.abs(third.width - (members.x + members.width - newSession.x))).toBeLessThan(1);
  expect(third.y).toBeGreaterThanOrEqual(newSession.y + newSession.height);
  const upcomingDateBadge = page.locator("#upcoming time");
  await expect(upcomingDateBadge).toBeVisible();

  await doubleText(page);
  expect(await heading.locator(".line-clamp-2").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const stackedNew = (await newSessionTile.boundingBox())!;
  const stackedMembers = (await membersTile.boundingBox())!;
  const stackedThird = (await tournaments.boundingBox())!;
  expect(stackedMembers.y).toBeGreaterThanOrEqual(stackedNew.y + stackedNew.height);
  expect(stackedThird.y).toBeGreaterThanOrEqual(stackedMembers.y + stackedMembers.height);
  expect(stackedThird.width).toBe(stackedNew.width);
  await expect(upcomingDateBadge).toBeHidden();
  await expectNoOverflow(page, "club admin Home, three tiles at 360 px and 200% text");
  await page.screenshot({ path: shotPath(BATCH, "home-admin-three-tiles-360-dark-200"), fullPage: true });
});

test("Home shows four recent sessions, See all reveals the list, and Repeat copies the newest", async ({ page }) => {
  test.setTimeout(120_000);
  await signInWithNewClub(page, "v22-history", "Dummy History Club");
  for (let i = 1; i <= 5; i++) {
    await startSession(page, `Dummy session ${i}`, { courts: i === 5 ? 3 : 1 });
    await endSession(page);
    await page.goto("/");
  }
  await page.getByRole("link", { name: "New session", exact: true }).click();
  await page.getByLabel("Session name").fill("Newer draft");
  await page.getByRole("button", { name: "Save as draft", exact: true }).click();
  const upcoming = page.getByRole("region", { name: "Upcoming" });
  await expect(upcoming.getByRole("link")).toHaveCount(1);
  await expect(upcoming.getByRole("link")).toContainText("Newer draft");

  const recent = page.getByRole("region", { name: "Recent sessions" });
  await expect(recent.getByRole("listitem")).toHaveCount(4);
  await expect(recent.getByRole("listitem").first()).toContainText("Dummy session 5");
  await expect(page.getByRole("link", { name: /^Repeat:/ })).toHaveCount(1);
  await expect(recent.getByRole("listitem").first().getByRole("link", { name: "Repeat: Dummy session 5" })).toBeVisible();
  await recent.getByRole("button", { name: "See all" }).click();
  await expect(recent.getByRole("listitem")).toHaveCount(5);
  await expect(recent.getByRole("listitem").last()).toContainText("Dummy session 1");
  await recent.getByRole("button", { name: "Show less" }).click();
  await expect(recent.getByRole("listitem")).toHaveCount(4);

  await setDevice(page, "fil", "light");
  await page.reload();
  const repeat = page.getByRole("link", { name: /^Ulitin:/ });
  await expect(repeat).toHaveCount(1);
  await expect(repeat).toHaveAccessibleName("Ulitin: Dummy session 5");
  await repeat.click();
  await expect(page.getByLabel("Pangalan ng session", { exact: true })).toHaveValue("Dummy session 5");
  await expect(page.getByText("3 courts", { exact: true })).toBeVisible();
});

test("clubless admin and scorer both get Home, with a live hero and direct single-court access", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const admin = uniqueEmail("v22-role-admin");
  makePlatformAdmin(admin);
  await signInWithEmail(page, admin);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Hi there", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tournaments", exact: true })).toHaveAttribute("href", "/admin/tournaments");
  await expect(page.getByRole("link", { name: "New session" })).toHaveCount(0);
  const id = await localAdminRpc<string>(admin, "select to_jsonb(public.admin_create_tournament('Dummy Home Cup'))");
  const teams = ["North", "South", "East", "West"].map((name) => ({ name, players: [`Dummy ${name}`] }));
  await localAdminRpc(admin, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(admin, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
  const op = async (kind: string, args: unknown) => {
    const state = await localAdminRpc<DeskState>(admin, `select public.tournament_desk_state(${q(id)})`);
    await localAdminRpc(admin, `select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);
  };
  await op("settings", { courts: 2, rest: 0, points: 11, margin: 2, needed: 1, format: "rally", confirmed: true });
  const expectedTotal = await localAdminRpc<number>(admin, "select to_jsonb(count(*)) from public.admin_list_tournaments()");
  await page.reload();
  const hero = page.locator("[data-home-live-tournament]");
  await expect(hero.getByText("Live tournament")).toBeVisible();
  const tournaments = page.getByRole("link", { name: "Tournaments", exact: true });
  // Other workers may create more events. The displayed total must include all already counted.
  const total = (await tournaments.innerText()).match(/(\d+) total/);
  expect(Number(total?.[1])).toBeGreaterThanOrEqual(expectedTotal);
  await expect(hero.getByRole("link", { name: "Open tournament" })).toHaveAttribute("href", /^\/admin\/tournaments\/[0-9a-f-]+$/);
  await page.screenshot({ path: shotPath(BATCH, "home-clubless-admin"), fullPage: true });
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("list", { name: "Account" })).toContainText(admin);
  await expect(page.getByRole("link", { name: "Club details" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toBeVisible();

  const scorer = uniqueEmail("v22-role-scorer");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const phone = await context.newPage();
    await signInFrom(phone, "/tournaments", scorer);
    await op("assign", { court: 2, email: scorer });
    await phone.goto("/");
    await expect(phone.getByRole("heading", { level: 1, name: "Hi there", exact: true })).toBeVisible();
    await phone.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(phone.getByRole("list", { name: "Account" })).toContainText(scorer);
    await phone.getByRole("link", { name: "Home", exact: true }).click();
    const card = phone.getByRole("link", { name: /Your court.*Court 2.*Dummy Home Cup/ });
    await expect(card).toHaveAttribute("href", `/tournaments/${id}?court=2`);
    await phone.screenshot({ path: shotPath(BATCH, "home-clubless-scorer"), fullPage: true });
    await card.click();
    await expect(phone.getByRole("heading", { level: 1, name: "Court 2" })).toBeVisible();

    await op("assign", { court: 1, email: scorer });
    await phone.goto("/");
    await expect(phone.getByRole("link", { name: "Tournaments", exact: true })).toHaveAttribute("href", "/tournaments");
    await expect(card).toHaveCount(0);
  } finally {
    await context.close();
  }
});
