import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral } from "./support/tournament";
import { roundRobin, type SavedDraw } from "../src/lib/tournament/draw";

type State = { id: string; revision: number; status: string; teams: { id: string; name: string }[]; draw: SavedDraw | null };
const rosterText = (count: number) => Array.from({ length: count }, (_, i) => `Dummy ${String(i+1).padStart(2,"0")} | Player ${i+1}`).join("\n");
const state = (email: string, id: string) => localAdminRpc<State>(email, `select row_to_json(s) from public.admin_get_tournament_state(${sqlLiteral(id)}) s`);

async function setup(page: Page, count: number) {
  const email = uniqueEmail("t2-admin");
  makePlatformAdmin(email);
  await signInFrom(page,"/admin/tournaments",email);
  const name = `Dummy draw ${Date.now()}`;
  await page.getByRole("button",{name:"New tournament",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"New tournament draft"});
  await sheet.getByRole("textbox",{name:"Tournament name",exact:true}).fill(name);
  await sheet.getByRole("button",{name:"Create draft",exact:true}).click();
  await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
  // T7: the home's Next card leads to Teams, then back to the home for the draw.
  await page.getByRole("link",{name:"Add teams",exact:true}).click();
  await expect(page.getByRole("heading",{level:1,name:"Teams",exact:true})).toBeVisible();
  await page.getByRole("tab",{name:"Paste",exact:true}).click();
  await page.getByRole("textbox",{name:"Roster text",exact:true}).fill(rosterText(count));
  await page.getByRole("button",{name:"Preview roster",exact:true}).click();
  await page.getByRole("button",{name:`Save ${count} teams`,exact:true}).click();
  await expect(page.getByRole("region",{name:`Teams · ${count} teams`,exact:true})).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-2)!;
  await page.getByRole("link",{name:"Overview",exact:true}).click();
  await expect(page.getByText(`${count} teams ready.`,{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Preview the draw",exact:true}).click();
  await expect(page.getByRole("heading",{level:1,name:"Pool draw",exact:true})).toBeVisible();
  return { email,id };
}

async function preview(page: Page, pools: number, qualifiers = 2, random = false) {
  await page.getByRole("spinbutton",{name:"Number of pools",exact:true}).fill(String(pools));
  await page.getByRole("spinbutton",{name:"Teams advancing per pool",exact:true}).fill(String(qualifiers));
  await page.getByRole("button",{name:random ? "Random preview" : "Manual preview",exact:true}).click();
  return page.getByRole("region",{name:"Preview pools",exact:true});
}
async function confirm(page: Page) {
  await page.getByRole("button",{name:"Review and confirm draw",exact:true}).click();
  const dialog = page.getByRole("dialog",{name:"Lock this draw?",exact:true});
  await expect(dialog).toContainText("The teams, pool assignments and draw settings will lock.");
  await dialog.getByRole("button",{name:"Confirm and lock draw",exact:true}).click();
}
/** T7: a confirmed draw goes back to the event home, which now says what's next; the draw page shows it locked. */
async function confirmed(page: Page, id: string) {
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}$`));
  await expect(page.getByText("Set the scoring rules before the first match.",{exact:true})).toBeVisible();
  await page.goto(`/admin/tournaments/${id}/draw`);
  await expect(page.getByText("The draw is confirmed. The teams and pool assignments are locked.",{exact:true})).toBeVisible();
}

test("T2: 32-team manual/random previews preserve roster; confirm locks, saves 8 pools/48 fixtures, and survives reload",async ({page}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({width:390,height:844});
  const {email,id} = await setup(page,32);
  const initial = await state(email,id);
  await expect(page.getByRole("status")).toHaveText("48 pool matches · 16 teams will qualify");
  const sizes = page.getByRole("region",{name:"Resulting pool sizes",exact:true});
  await expect(sizes.getByRole("listitem")).toHaveCount(8);
  await page.getByRole("spinbutton",{name:"Teams advancing per pool",exact:true}).fill("5");
  await expect(page.getByRole("button",{name:"Random preview",exact:true})).toBeDisabled();
  await page.getByRole("spinbutton",{name:"Number of pools",exact:true}).fill("17");
  await expect(page.getByRole("button",{name:"Manual preview",exact:true})).toBeDisabled();
  const pools = await preview(page,8,2,true);
  await expect(pools.getByRole("combobox")).toHaveCount(32);
  await page.getByRole("button",{name:"Random preview",exact:true}).click();
  await preview(page,8);
  const a = pools.getByRole("combobox",{name:"Pool A, slot 1",exact:true});
  const b = pools.getByRole("combobox",{name:"Pool B, slot 1",exact:true});
  const aId = await a.inputValue(); const bId = await b.inputValue();
  await a.selectOption(bId);
  await expect(b).toHaveValue(aId);
  const assignments = await pools.getByRole("combobox").evaluateAll((nodes) => nodes.map((n) => (n as HTMLSelectElement).value));
  expect(new Set(assignments).size).toBe(32);
  expect(await state(email,id)).toEqual(initial);
  await page.getByRole("button",{name:"Review and confirm draw",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Cancel",exact:true}).click();
  expect(await state(email,id)).toEqual(initial);
  await confirm(page);
  await confirmed(page,id);
  await page.reload();
  const saved = await state(email,id);
  expect(saved.status).toBe("drawn");
  expect(saved.teams).toEqual(initial.teams);
  expect(saved.draw?.pools).toHaveLength(8);
  expect(saved.draw?.fixtures).toHaveLength(48);
  const signature = (f: SavedDraw["fixtures"][number]) => `${f.pool_number}/${f.round_number}/${[f.team_a,f.team_b].sort().join("/")}`;
  expect(saved.draw!.fixtures.map(signature).sort()).toEqual(saved.draw!.pools.flatMap((p) => roundRobin(p.team_ids,p.number)).map(signature).sort());
  expect(saved.draw?.pools[0].team_ids[0]).toBe(bId);
  const poolA = page.getByRole("region",{name:"Pool A",exact:true});
  await poolA.getByText("Round-robin matches",{exact:true}).click();
  await expect(poolA.getByRole("heading",{name:/Round \d/})).toHaveCount(3);
  await expect(poolA.getByText(/ vs /)).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:"test-results/t2-confirmed-phone.png",animations:"disabled"});
  // T7: the home now says what's next; Teams is read-only, by pool, and Event details can't be edited.
  await page.goto(`/admin/tournaments/${id}`);
  await expect(page.getByText("Set the scoring rules before the first match.",{exact:true})).toBeVisible();
  await page.goto(`/admin/tournaments/${id}/teams`);
  await expect(page.getByRole("button",{name:"Add team",exact:true})).toHaveCount(0);
  await expect(page.getByRole("region",{name:"Pool A",exact:true}).getByRole("listitem")).toHaveCount(4);
  await page.goto(`/admin/tournaments/${id}/details`);
  await expect(page.getByRole("button",{name:"Save",exact:true})).toHaveCount(0);
});

test("T2: 30 teams give six pools of four and two of three, with idle rounds",async ({page}) => {
  test.setTimeout(120_000);
  const {email,id} = await setup(page,30);
  await preview(page,8);
  await expect(page.getByRole("status")).toHaveText("42 pool matches · 16 teams will qualify");
  await confirm(page);
  await confirmed(page,id);
  const saved = await state(email,id);
  expect(saved.draw?.pools.map((p) => p.team_ids.length)).toEqual([4,4,4,4,4,4,3,3]);
  expect(saved.draw?.fixtures).toHaveLength(42);
  const signature = (f: SavedDraw["fixtures"][number]) => `${f.pool_number}/${f.round_number}/${[f.team_a,f.team_b].sort().join("/")}`;
  expect(saved.draw!.fixtures.map(signature).sort()).toEqual(saved.draw!.pools.flatMap((p) => roundRobin(p.team_ids,p.number)).map(signature).sort());
  const odd = page.getByRole("region",{name:"Pool H",exact:true});
  await odd.getByText("Round-robin matches",{exact:true}).click();
  await expect(odd.getByText(/idle this round/)).toHaveCount(3);
  await expect(odd.getByText(/ vs /)).toHaveCount(3);
});

test("T2: stale preview refuses confirmation and preserves the roster",async ({page}) => {
  const {email,id} = await setup(page,4);
  await preview(page,1);
  const second = await page.context().newPage();
  await second.goto(`/admin/tournaments/${id}/details`);
  await second.getByRole("spinbutton",{name:"Court count Optional",exact:true}).fill("3");
  await second.getByRole("button",{name:"Save",exact:true}).click();
  await expect(second.getByRole("status").filter({hasText:"Event details saved."})).toBeVisible();
  await confirm(page);
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.",{exact:true})).toBeVisible();
  const unchanged = await state(email,id);
  expect(unchanged.status).toBe("draft");
  expect(unchanged.draw).toBeNull();
  expect(unchanged.teams).toHaveLength(4);
  await page.getByRole("button",{name:"Reload draft",exact:true}).click();
  // The editor re-mounts with the newer draft; wait for that before previewing again.
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.",{exact:true})).toHaveCount(0);
  await preview(page,1);
  await confirm(page);
  await confirmed(page,id);
  await second.close();
});

test("T2: concurrent exact confirmations and retries produce one six-fixture schedule",async ({page}) => {
  const {email,id} = await setup(page,4);
  const before = await state(email,id);
  const requestId = crypto.randomUUID();
  const pools = JSON.stringify([before.teams.map((t) => t.id)]);
  const statement = `select public.admin_confirm_tournament_draw(${sqlLiteral(id)},${before.revision},${sqlLiteral(requestId)},2,${sqlLiteral(pools)}::jsonb)`;
  const results = await Promise.all([localAdminRpc<number>(email,statement),localAdminRpc<number>(email,statement)]);
  expect(results).toEqual([6,6]);
  expect(await localAdminRpc<number>(email,statement)).toBe(6);
  const after = await state(email,id);
  expect(after.revision).toBe(before.revision+1);
  expect(after.draw?.pools).toHaveLength(1);
  expect(after.draw?.fixtures).toHaveLength(6);
  // Competing admins can submit distinct request IDs; only one draw may win.
  const competingId = await localAdminRpc<string>(email,"select to_json(public.admin_create_tournament('Dummy competing draw'))");
  await localAdminRpc(email,`select public.admin_import_tournament_teams(${sqlLiteral(competingId)},0,'[{"name":"A","players":["A1"]},{"name":"B","players":["B1"]},{"name":"C","players":["C1"]},{"name":"D","players":["D1"]}]')`);
  const competing = await state(email,competingId);
  const payload = sqlLiteral(JSON.stringify([competing.teams.map((t) => t.id)]));
  const attempts = await Promise.allSettled([crypto.randomUUID(),crypto.randomUUID()].map((key) =>
    localAdminRpc(email,`select public.admin_confirm_tournament_draw(${sqlLiteral(competingId)},1,${sqlLiteral(key)},2,${payload}::jsonb)`)));
  expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(attempts.filter((r) => r.status === "rejected")).toHaveLength(1);
  const rejection = attempts.find((r) => r.status === "rejected");
  expect(String(rejection?.status === "rejected" ? rejection.reason : "")).toContain("tournament_not_draft");
  expect((await state(email,competingId)).draw?.fixtures).toHaveLength(6);
  await page.reload();
  await expect(page.getByText("The draw is confirmed. The teams and pool assignments are locked.",{exact:true})).toBeVisible();
});

test("T2: regular organizer cannot open a draw page",async ({page}) => {
  await signInWithNewClub(page,"t2-denied","Dummy organizer club");
  await page.goto("/admin/tournaments/00000000-0000-0000-0000-000000000001/draw");
  await expect(page.getByRole("heading",{name:"This page can't be found",exact:true})).toBeVisible();
});
