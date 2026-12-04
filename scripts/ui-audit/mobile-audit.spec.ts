import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { makePlatformAdmin, allowlistOrganizer } from "../../e2e/support/db";
import { addMember, court, endSession, openShowQr, SESSION_URL } from "../../e2e/support/live";
import { signInNewOrganizer, signInWithEmail, uniqueEmail } from "../../e2e/support/organizer";
import { keyboardChecks, layoutChecks, type Finding } from "./mobile-checks";

/**
 * Phase R mobile audit (docs/qa/2026-11-mobile-responsive.md). Seeds a club with
 * stress data through the app's own screens (bulk walk-ins through the same
 * add_walk_in RPC, as the organizer, in the local database only), then checks
 * every screen at 7 phone viewports in English and Taglish, a short-keyboard
 * case for screens with text inputs, and the sheets. Screenshots only where a
 * check fails: docs/qa/img/r-<phase>-*.png. Results: docs/qa/r-mobile-<phase>.json.
 *
 *   npx supabase start
 *   AUDIT_PHASE=before PORT=3100 npx playwright test -c scripts/ui-audit/playwright.config.ts mobile-audit
 */

const PHASE = process.env.AUDIT_PHASE ?? "before";
const IMG = path.resolve(__dirname, "../../docs/qa/img");
const OUT = path.resolve(__dirname, `../../docs/qa/r-mobile-${PHASE}.json`);

const VIEWPORTS = [
  ["320x568", 320, 568],
  ["360x800", 360, 800],
  ["375x667", 375, 667],
  ["390x844", 390, 844],
  ["430x932", 430, 932],
  ["667x375", 667, 375],
  ["844x390", 844, 390],
] as const;
const KEYBOARD = { width: 360, height: 340 };

const PHONE: BrowserContextOptions = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
};

const LONG_CLUB = "Samahan ng mga Manlalaro ng Pickleball sa Lungsod ng Pasig";
const LONG_SESSION = "Biyernes ng Gabi Open Play sa Covered Court ng Barangay";
const LONG_NAME = "Maria Fernanda Dela Cruz-Santiago";
const LONG_WALK_INS = ["Juan Miguel Ramos-Villanueva III", "Ma. Concepcion Bautista-Macaraeg", "Francisco Emmanuel Delos Reyes"];

type Row = { screen: string; viewport: string; lang: "en" | "fil"; check: string; detail: string; shot?: string };
const rows: Row[] = [];
const covered: { screen: string; viewport: string; lang: string; findings: number }[] = [];

function sql(statement: string): string {
  return execFileSync("docker", ["exec", "supabase_db_PickleBallSystem", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", "-c", statement], {
    encoding: "utf8",
  }).trim();
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
}

async function record(page: Page, screen: string, viewport: string, lang: "en" | "fil", findings: Finding[]) {
  covered.push({ screen, viewport, lang, findings: findings.length });
  if (findings.length === 0) return;
  const slug = `${screen}-${viewport}${lang === "fil" ? "-tl" : ""}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const shot = `r-${PHASE}-${slug}.png`;
  await page.screenshot({ path: path.join(IMG, shot) });
  for (const f of findings) rows.push({ screen, viewport, lang, check: f.check, detail: f.detail, shot });
}

async function setLang(page: Page, lang: "en" | "fil") {
  await page.context().addCookies([{ name: "opq-lang", value: lang, domain: "localhost", path: "/" }]);
}

/** Every viewport for one screen. `open` brings the page to the state to check (navigate, open a sheet). */
async function sweep(page: Page, screen: string, open: () => Promise<void>, opts: { keyboard?: boolean } = {}) {
  for (const lang of ["en", "fil"] as const) {
    await setLang(page, lang);
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await open();
    } catch (error) {
      // Record and go on: one screen that can't be opened shouldn't stop the audit.
      rows.push({ screen, viewport: "-", lang, check: "x", detail: `could not open: ${String(error).split("\n")[0].slice(0, 160)}` });
      continue;
    }
    for (const [name, width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await record(page, screen, name, lang, await layoutChecks(page));
    }
    if (opts.keyboard) {
      await page.setViewportSize(KEYBOARD);
      await settle(page);
      await record(page, screen, "360x340 keyboard", lang, await keyboardChecks(page));
    }
  }
  await setLang(page, "en");
  await page.setViewportSize({ width: 390, height: 844 });
}

const go = (page: Page, url: string, ready?: () => Promise<unknown>) => async () => {
  await page.goto(url);
  await expect(page.locator("h1").first()).toBeVisible();
  if (ready) await ready();
};

async function phone(browser: Browser): Promise<Page> {
  return (await browser.newContext(PHONE)).newPage();
}

async function checkIn(player: Page, joinPath: string, name: string, reference?: string) {
  await player.goto(joinPath);
  await player.getByLabel("Name", { exact: true }).fill(name);
  await player.getByRole("button", { name: "Join queue" }).click();
  await expect(player.getByTestId("position").or(player.getByRole("alert").filter({ hasText: "You're up" }))).toBeVisible();
  if (reference) {
    await player.getByRole("button", { name: "Add reference number" }).click();
    await player.getByLabel("Reference number").fill(reference);
    await player.getByRole("button", { name: "Send reference" }).click();
    await expect(player.locator('[data-payment="pending"]')).toBeVisible();
  }
}

test("Phase R: mobile audit of every screen", async ({ page: organizer, browser }) => {
  test.setTimeout(3_600_000);
  await mkdir(IMG, { recursive: true });
  await organizer.setViewportSize({ width: 390, height: 844 });

  // --- Seed: owner (also admin) with a long club name and payment details --------------------
  const ownerEmail = uniqueEmail("r-owner");
  allowlistOrganizer(ownerEmail);
  makePlatformAdmin(ownerEmail);
  await signInNewOrganizer(organizer, ownerEmail);
  await organizer.getByLabel("Club name").fill(LONG_CLUB);
  await organizer.getByRole("button", { name: "Create club" }).click();
  await expect(organizer.getByRole("heading", { level: 1, name: LONG_CLUB })).toBeVisible();
  await organizer.goto("/settings/club");
  await organizer.getByLabel("Account name").fill("Juan Dela Cruz Santos");
  await organizer.getByLabel("Account number").fill("0917 123 4567");
  await organizer.getByRole("button", { name: "Save" }).first().click();
  await expect(organizer.getByText("Saved.")).toBeVisible();
  await addMember(organizer, LONG_NAME, { level: "Level 4" });
  await addMember(organizer, "Bong Santos", { level: "Level 2" });

  // An archived and an ended session (Past, Settings › Archived sessions, the summary).
  const quick = async (name: string) => {
    await organizer.goto("/sessions/new");
    await organizer.getByLabel("Session name").fill(name);
    await organizer.getByRole("button", { name: "Fewer courts" }).click();
    await organizer.getByRole("button", { name: "Start session" }).click();
    await expect(organizer).toHaveURL(SESSION_URL);
    const url = organizer.url();
    await endSession(organizer);
    return url;
  };
  const archivedUrl = await quick("Martes Open Play (archived)");
  await organizer.getByRole("button", { name: "Archive session" }).click();
  await expect(organizer.locator('[data-archive-control="archived"]')).toBeVisible();
  const endedUrl = await quick(LONG_SESSION.replace("Biyernes", "Huwebes"));
  void archivedUrl;

  // A draft.
  await organizer.goto("/sessions/new");
  await organizer.getByLabel("Session name").fill("Sabado Smash Draft Session");
  await organizer.getByRole("button", { name: "Save as draft" }).click();
  await expect(organizer.getByRole("heading", { level: 1, name: LONG_CLUB })).toBeVisible();

  // The live session: 8 courts, ₱10,000, pay first.
  await organizer.goto("/sessions/new");
  await organizer.getByLabel("Session name").fill(LONG_SESSION);
  for (let i = 0; i < 6; i++) await organizer.getByRole("button", { name: "More courts" }).click();
  await organizer.getByLabel("Fee per player (₱)").fill("10000");
  await organizer.getByRole("switch", { name: "Pay before queueing" }).check();
  await organizer.getByRole("radio", { name: /^Fair line/ }).check();
  await organizer.getByRole("radio", { name: /^Wait for me/ }).check();
  await organizer.getByRole("button", { name: "Start session" }).click();
  await expect(organizer).toHaveURL(SESSION_URL);
  const liveUrl = organizer.url();
  const sessionId = liveUrl.split("/s/")[1];
  await openShowQr(organizer);
  const joinPath = new URL((await organizer.getByText(/\/j\/[A-Z2-9]{6}(?:[A-Z2-9]{2})?$/).textContent())!).pathname;

  // Phones: Called (first in line), Paused, then 140 walk-ins, then Held (unpaid) and the long name (3-digit place).
  const called = await phone(browser);
  await checkIn(called, joinPath, "Carlo Mendoza", "9000000011");
  const paused = await phone(browser);
  await checkIn(paused, joinPath, "Paula Reyes", "9000000012");
  await paused.getByRole("button", { name: "Take a break" }).click();
  await expect(paused.getByRole("heading", { level: 1, name: "You're resting" })).toBeVisible();

  const ownerId = sql(`select id from auth.users where email = '${ownerEmail}'`);
  const names = [...LONG_WALK_INS, ...Array.from({ length: 137 }, (_, i) => `Walk-in ${String(i + 1).padStart(3, "0")}`)];
  sql(
    `begin; select set_config('request.jwt.claims', json_build_object('sub', '${ownerId}', 'role', 'authenticated', 'email', '${ownerEmail}')::text, true); ` +
      `set local role authenticated; ` +
      `select public.add_walk_in('${sessionId}', n, 'unsure', 'cash_received') from unnest(array[${names.map((n) => `'${n}'`).join(",")}]) n; commit;`,
  );
  const held = await phone(browser);
  await checkIn(held, joinPath, "Hector Cruz");
  const queued = await phone(browser);
  await checkIn(queued, joinPath, LONG_NAME, "9000000013");

  // Call all 8 courts; finish one game for Games & standings.
  await organizer.goto(liveUrl);
  for (let n = 1; n <= 8; n++) await court(organizer, `Court ${n}`).getByRole("button", { name: /^Call next \d$/ }).click();
  await expect(called.getByRole("alert").filter({ hasText: "You're up" })).toBeVisible({ timeout: 15_000 });
  await organizer.getByRole("button", { name: "Done on Court 2" }).click();
  await court(organizer, "Court 2").getByRole("group", { name: "Who won?" }).getByRole("button", { name: "Skip (no winner)" }).click();

  // Invite links: a co-organizer link and an organizer (admin) link, opened by someone without a club.
  await organizer.goto("/settings/organizers");
  const inviteText = organizer.getByText(/\/invite\/[A-Za-z0-9_-]{43}$/).first();
  await expect(async () => {
    if ((await inviteText.count()) === 0) await organizer.getByRole("button", { name: "Create invite link" }).click();
    await expect(inviteText).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const invitePath = new URL((await inviteText.textContent())!).pathname;
  await organizer.goto("/admin");
  await organizer.getByRole("region", { name: "New invite link" }).getByLabel(/^Note/).fill("Phase R audit link");
  await organizer.getByRole("button", { name: "Create link" }).click();
  const startPath = new URL((await organizer.getByTestId("new-link").locator("p.break-all").textContent())!.trim()).pathname;
  const memberHref = await (async () => {
    await organizer.goto("/members");
    return organizer.getByRole("link", { name: new RegExp(LONG_NAME) }).getAttribute("href");
  })();

  const newbie = await phone(browser); // allowlisted, no club yet: the create-club form
  const newbieEmail = uniqueEmail("r-newbie");
  allowlistOrganizer(newbieEmail);
  await signInWithEmail(newbie, newbieEmail);
  const guest = await phone(browser); // not on the list: invite and start links
  await signInWithEmail(guest, uniqueEmail("r-guest"));
  const signedOut = await phone(browser);
  const visitor = await phone(browser); // the check-in form

  // --- Sweep -----------------------------------------------------------------------------------
  await sweep(signedOut, "Login", go(signedOut, "/login"));
  await sweep(signedOut, "Login (email)", async () => {
    await signedOut.goto("/login");
    await signedOut.getByRole("button", { name: /^(Use email instead|Email na lang ang gamitin)$/ }).click();
  }, { keyboard: true });
  await sweep(newbie, "Club new", go(newbie, "/club/new"), { keyboard: true });
  await sweep(organizer, "Home", go(organizer, "/"));
  await sweep(organizer, "New session", go(organizer, "/sessions/new"), { keyboard: true });
  await sweep(organizer, "Courts", go(organizer, liveUrl, () => expect(court(organizer, "Court 8")).toBeVisible()));
  await sweep(organizer, "Queue", go(organizer, `${liveUrl}/queue`));
  await sweep(organizer, "Payments", go(organizer, `${liveUrl}/payments`));
  await sweep(organizer, "Games and standings", go(organizer, `${liveUrl}/games`));
  // Sheets open with language-neutral selectors (the Taglish pass has other button names).
  const openSheet = (button: () => ReturnType<Page["locator"]>) => async () => {
    await organizer.goto(liveUrl);
    await expect(court(organizer, "Court 8")).toBeVisible();
    await expect(button()).toBeEnabled();
    await button().click();
    await expect(organizer.locator("dialog[open]")).toBeVisible();
  };
  await sweep(organizer, "Add players sheet", openSheet(() => organizer.locator("[data-tab-center] button")));
  await organizer.keyboard.press("Escape");
  await sweep(organizer, "More sheet", openSheet(() => organizer.locator("nav.fixed button", { hasText: /^(More|Iba pa)$/ })));
  await organizer.keyboard.press("Escape");
  await sweep(organizer, "Walk-in", go(organizer, `${liveUrl}/walk-in`), { keyboard: true });
  await sweep(organizer, "Session QR", go(organizer, `${liveUrl}/qr`));
  await sweep(organizer, "Summary", go(organizer, endedUrl));
  await sweep(organizer, "Members", go(organizer, "/members"), { keyboard: true });
  await sweep(organizer, "Member edit", go(organizer, memberHref!), { keyboard: true });
  await sweep(organizer, "Settings", go(organizer, "/settings"));
  await sweep(organizer, "Archived sessions", go(organizer, "/settings/archived"));
  await sweep(organizer, "Admin", go(organizer, "/admin"), { keyboard: true });
  await sweep(organizer, "Guide", go(organizer, "/guide"));
  await sweep(signedOut, "Club QR entry", go(signedOut, "/c/ZZZZZZ"));
  await sweep(visitor, "Check-in", go(visitor, joinPath), { keyboard: true });
  await sweep(queued, "My place (queued)", go(queued, `${joinPath}/me`, () => expect(queued.getByTestId("position")).toBeVisible()));
  await sweep(called, "My place (called)", go(called, `${joinPath}/me`));
  await sweep(held, "My place (held)", go(held, `${joinPath}/me`));
  await sweep(paused, "My place (paused)", go(paused, `${joinPath}/me`));
  await sweep(queued, "Courts (player)", go(queued, `${joinPath}/courts`));
  await sweep(guest, "Invite", go(guest, invitePath));
  await sweep(guest, "Start", go(guest, startPath));
  await sweep(signedOut, "Terms", go(signedOut, "/terms"));
  await sweep(signedOut, "Privacy", go(signedOut, "/privacy"));

  // Dark: layout is the same by construction (tokens only); one spot check at 320x568.
  await organizer.evaluate(() => {
    localStorage.setItem("pilaball-theme", "dark");
    window.dispatchEvent(new Event("pilaball:theme-change"));
  });
  await organizer.setViewportSize({ width: 320, height: 568 });
  await organizer.goto(liveUrl);
  await expect(court(organizer, "Court 8")).toBeVisible();
  await settle(organizer);
  await record(organizer, "Courts (dark)", "320x568", "en", await layoutChecks(organizer));

  await writeFile(OUT, `${JSON.stringify({ phase: PHASE, covered, rows }, null, 2)}\n`);
  for (const p of [called, paused, held, queued, newbie, guest, signedOut, visitor]) await p.context().close();
});
