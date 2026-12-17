import { expect, test, type Page } from "@playwright/test";
import type { DeskMatch } from "../src/lib/tournament/desk";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

/**
 * Batch C (P1): the desk asks "has anything changed?" every 2 s (tournament_desk_poll) instead of
 * downloading the whole desk state, and the Standings tab re-fetches the advancement model only when
 * that poll brings a change the standings depend on (no more fixed 3 s fetch). Both must stay live:
 * - a point saved from a scorer's phone shows on the desk's court card within about 2 s;
 * - a finished match shows on the Standings tab within about 3 s.
 * Scores are sent the way a scorer phone sends them (tournament_score), from outside the desk's
 * browser, so only the desk's own polling can bring them in. Dummy names and example.com only.
 */
async function event(page: Page, points: number) {
  const email = uniqueEmail("batch-c-latency");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q("Dummy Kapatid Cup latency")},null,4))`);
  const teams = Array.from({ length: 4 }, (_, i) => ({ name: `Barangay Dummy ${i + 1} A`, players: [`Dummy Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_agg(ids) from(select jsonb_agg(x->>'id')ids from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)b)))`);
  const rev = `(public.tournament_desk_state(${q(id)})->>'revision')::int`;
  await localAdminRpc(email, `
    select public.admin_tournament_desk(${q(id)},${rev},'settings',${q(JSON.stringify({ courts: 1, rest: 0, points, margin: 1, needed: 1, format: "rally", confirmed: true }))}::jsonb);
    do $x$ declare t record; begin
      for t in select x->>'id' id from jsonb_array_elements((select teams from public.admin_get_tournament(${q(id)}))) x loop
        perform public.admin_tournament_desk(${q(id)},${rev},'arrival',jsonb_build_object('team',t.id,'arrived',true));
      end loop;
    end $x$;
    select 1`);
  const ids = await localAdminRpc<string[]>(email, `select jsonb_agg(x->'id') from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') x`);
  const fixture = (match: string) => localAdminRpc<DeskMatch>(email,
    `select x from jsonb_array_elements(public.tournament_desk_state(${q(id)})->'fixtures') x where x->>'id' = ${q(match)}`);
  const score = (m: DeskMatch, kind: string, args: unknown = {}) =>
    localAdminRpc<DeskMatch>(email, `select public.tournament_score(${q(m.id)},${m.score_revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`);
  const call = (match: string) => localAdminRpc(email, `select public.admin_tournament_desk(${q(id)},${rev},'call',${q(JSON.stringify({ match, court: 1 }))}::jsonb); select 1`);
  return { id, ids, fixture, score, call };
}

const summary = (ms: number[]) => {
  const sorted = [...ms].sort((a, b) => a - b);
  return { p50: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1)! };
};

test("Batch C: a scorer's point shows on the desk within ~2 s (desk polls only what changed)", async ({ page }) => {
  test.setTimeout(120_000);
  const { id, ids, fixture, score, call } = await event(page, 21);
  await call(ids[0]);
  let m = await score(await fixture(ids[0]), "start");

  await page.goto(`/admin/tournaments/${id}/desk`);
  const card = page.getByRole("region", { name: "Court 1", exact: true }).filter({ visible: true });
  const shown = () => card.locator(".text-display-score").allTextContents();
  await expect.poll(shown).toEqual(["0", "0"]);

  const ms: number[] = [];
  for (let point = 1; point <= 12; point++) {
    m = await score(m, "point", { side: "a", delta: 1 });
    const saved = Date.now();
    await expect.poll(shown, { intervals: [25], timeout: 6_000 }).toEqual([String(point), "0"]);
    ms.push(Date.now() - saved);
    // Spread the points over the poll cycle, so the numbers aren't all the same phase.
    await page.waitForTimeout(333 * (point % 6));
  }
  const { p50, max } = summary(ms);
  console.log(`Batch C desk latency, scorer point saved → desk court card (ms): ${JSON.stringify(ms)} · p50 ${p50} · max ${max}`);
  // 2 s between polls, plus the poll's own round trip and the render.
  expect(max).toBeLessThan(2_600);
});

test("Batch C: a finished match shows on the Standings tab within ~3 s (fetched on change, not every 3 s)", async ({ page }) => {
  test.setTimeout(120_000);
  const { id, ids, fixture, score, call } = await event(page, 2);
  await page.goto(`/admin/tournaments/${id}/standings`);
  const played = page.getByRole("region", { name: "Pools", exact: true }).getByText(/^\d+ of 6 played$/);
  await expect(played).toHaveText("0 of 6 played");

  const ms: number[] = [];
  for (const [n, match] of ids.entries()) {
    await call(match);
    let m = await score(await fixture(match), "start");
    m = await score(m, "point", { side: "a", delta: 1 });
    m = await score(m, "point", { side: "a", delta: 1 });
    await score(m, "finalize");
    const saved = Date.now();
    await expect(played).toHaveText(`${n + 1} of 6 played`, { timeout: 8_000 });
    ms.push(Date.now() - saved);
    await page.waitForTimeout(400 * (n % 5));
  }
  const { p50, max } = summary(ms);
  console.log(`Batch C standings latency, result saved → Standings "N of 6 played" (ms): ${JSON.stringify(ms)} · p50 ${p50} · max ${max}`);
  // The desk's 2 s poll, then the advancement fetch.
  expect(max).toBeLessThan(3_600);
});
