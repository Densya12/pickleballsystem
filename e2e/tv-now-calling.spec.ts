import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

/**
 * Batch C (scale rehearsal P2-1): the TV's Now calling with 8 courts called at once, at 1920×1080.
 * - One banner, "Now calling · Courts 1–8", not eight banners in a queue.
 * - It never covers a court card or a pool table (and its title); it sits over the header.
 * - A call whose match has started leaves the banner at once ("Courts 2–8").
 * Screenshots go to test-results/batch-c/ (SHOT=before|after names them; "after" by default).
 * Dummy names and example.com only.
 */
const SHOT = process.env.SHOT ?? "after";
const OUT = "test-results/batch-c";
const TV = { width: 1920, height: 1080 };

async function event(page: Page) {
  const email = uniqueEmail("batch-c-tv");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q("Dummy Kapatid Cup · 8 courts")},null,8))`);
  const words = ["Bituin", "Dagat", "Ulap", "Bundok", "Ilog", "Araw", "Buwan", "Hangin", "Lawin", "Maya", "Pinya", "Mangga", "Saging", "Duhat", "Narra", "Molave"];
  const teams = words.map((w, i) => ({ name: `Barangay ${w} A`, players: [`Dummy Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(4) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  const rev = `(public.tournament_desk_state(${q(id)})->>'revision')::int`;
  await localAdminRpc(email, `
    select public.admin_tournament_desk(${q(id)},${rev},'settings',${q(JSON.stringify({ courts: 8, rest: 0, points: 11, margin: 2, needed: 1, format: "rally", confirmed: true }))}::jsonb);
    do $x$ declare t record; begin
      for t in select x->>'id' id from jsonb_array_elements((select teams from public.admin_get_tournament(${q(id)}))) x loop
        perform public.admin_tournament_desk(${q(id)},${rev},'arrival',jsonb_build_object('team',t.id,'arrived',true));
      end loop;
    end $x$;
    select public.admin_set_tournament_publication(${q(id)},0,true,false)`);
  const { code } = await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
  return { email, id, code, rev };
}

/** The banner's box must not touch any court card, pool table or bracket card on screen. */
async function coveredBy(tv: Page) {
  const banner = await tv.getByRole("region", { name: "Now calling", exact: true }).boundingBox();
  if (!banner) return [];
  const boxes = await tv.locator("main [data-court], main [data-bracket-node], main section[aria-label^='Pool ']").evaluateAll(els =>
    els.map(el => { const r = el.getBoundingClientRect(); return { name: el.getAttribute("aria-label") ?? el.getAttribute("data-court") ?? "", x: r.x, y: r.y, width: r.width, height: r.height }; }));
  return boxes.filter(b => !(b.x + b.width <= banner.x || b.y + b.height <= banner.y || b.x >= banner.x + banner.width || b.y >= banner.y + banner.height)).map(b => b.name);
}

test("Batch C: 8 courts called at once make one TV banner, \"Courts 1–8\", that covers no court, pool or bracket", async ({ page, browser }) => {
  test.setTimeout(180_000);
  mkdirSync(OUT, { recursive: true });
  const { email, id, code, rev } = await event(page);
  const context = await browser.newContext({ viewport: TV, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  const tv = await context.newPage();
  try {
    await tv.goto(`/t/${code}/tv`);
    await expect(tv.locator("main")).toHaveAttribute("data-view", "courts");
    await expect(tv.locator("main [data-court]")).toHaveCount(8);

    // The desk calls 8 matches, 16 different teams, on Courts 1–8, in one go.
    await localAdminRpc(email, `
      do $x$ declare f record; n int := 0; used text[] := '{}'; begin
        for f in select (x->>'id')::uuid id, x->>'team_a' a, x->>'team_b' b from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') x loop
          exit when n >= 8;
          continue when f.a = any(used) or f.b = any(used);
          used := used || f.a || f.b; n := n + 1;
          perform public.admin_tournament_desk(${q(id)},${rev},'call',jsonb_build_object('match',f.id,'court',n));
        end loop;
      end $x$;
      select 1`);
    const banner = tv.getByRole("region", { name: "Now calling", exact: true });
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await tv.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => null))));
    await tv.screenshot({ path: `${OUT}/tv-8-courts-called-courts-${SHOT}.png`, animations: "disabled" });
    const onCourts = await coveredBy(tv);
    const text = await banner.textContent();

    // Within the banner's 10 s: Court 1's match starts (its call must leave the banner), and the TV moves to Pools.
    const first = await localAdminRpc<{ id: string; score_revision: number }>(email,
      `select x from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') x where (x->>'court_number')::int = 1`);
    await localAdminRpc(email, `select public.tournament_score(${q(first.id)},${first.score_revision},gen_random_uuid(),'start','{}')`);
    await tv.keyboard.press("ArrowRight");
    await expect(tv.locator("main")).toHaveAttribute("data-view", "pools");
    await tv.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => null))));
    await tv.screenshot({ path: `${OUT}/tv-8-courts-called-pools-${SHOT}.png`, animations: "disabled" });
    const onPools = await coveredBy(tv);

    // One banner for all eight, announced with every court and match; nothing on the board under it.
    expect(text).toContain("Courts 1–8");
    expect(text).toContain("Teams, go to your courts");
    expect(onCourts, "court cards under the banner").toEqual([]);
    expect(onPools, "pool tables under the banner").toEqual([]);
    expect(await banner.evaluate(el => !!el.closest("header"))).toBe(true);
    // The started match left the banner at the next poll.
    await expect(banner).toContainText("Courts 2–8", { timeout: 6_000 });
    await expect(banner.getByRole("listitem")).toHaveCount(7);
    await tv.screenshot({ path: `${OUT}/tv-8-courts-one-started-${SHOT}.png`, animations: "disabled" });
    // Then it goes, and no queue of old calls follows.
    await expect(banner).toHaveCount(0, { timeout: 15_000 });
    await tv.waitForTimeout(4_000);
    await expect(banner).toHaveCount(0);
  } finally {
    await context.close();
  }
});
