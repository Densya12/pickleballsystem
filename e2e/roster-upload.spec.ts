import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral } from "./support/tournament";
import { csvByTeamFixture, excelByPlayerFixture, excelFixture, pdfFixture, wordFixture } from "../src/lib/tournament/upload/fixtures";

/*
 * T1b upload rules (limits, server extraction, review gate, same import RPC), with
 * T7 step 13's flow: upload any list → check the columns → Preview teams → one
 * line per team, problems open → Save N teams (stays enabled, PD-15). Fake names only.
 */
type State={id:string;revision:number;status:string;teams:{id:string;name:string;players:string[]}[]};
const snapshot=(email:string,id:string) => localAdminRpc<State>(email,`select row_to_json(s) from public.admin_get_tournament_state(${sqlLiteral(id)}) s`);
async function setup(page:Page) {
  const email=uniqueEmail("t1b-admin"); makePlatformAdmin(email);
  await signInFrom(page,"/admin/tournaments",email);
  const name=`Upload dummy ${Date.now()}`;
  await page.getByRole("button",{name:"New tournament",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"New tournament draft"});
  await sheet.getByRole("textbox",{name:"Tournament name",exact:true}).fill(name);
  await sheet.getByRole("button",{name:"Create draft",exact:true}).click();
  await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
  // T7: adding teams happens on Teams, from the home's Next card; Upload a list is the default way.
  await page.getByRole("link",{name:"Add teams",exact:true}).click();
  await expect(page.getByRole("heading",{level:1,name:"Teams",exact:true})).toBeVisible();
  await expect(page.getByRole("tab",{name:"Upload",exact:true})).toHaveAttribute("aria-selected","true");
  return {email,id:new URL(page.url()).pathname.split("/").at(-2)!};
}
/** Choosing a file reads it at once. */
async function upload(page:Page,name:string,data:Uint8Array) {
  await page.getByLabel("Roster file",{exact:true}).filter({visible:true}).setInputFiles({name,mimeType:"application/octet-stream",buffer:Buffer.from(data)});
}
const columns=(page:Page) => page.getByRole("region",{name:"Check the columns",exact:true});
const preview=(page:Page) => page.getByRole("form",{name:"Check the teams",exact:true});
/** The summary line is the form's first status; problem notices are statuses too. */
const summary=(page:Page) => preview(page).getByRole("status").first();
const reopenColumns=(page:Page) => page.locator("summary").getByText("Check the columns", { exact: true }).click();
const otherTeams=(page:Page) => preview(page).getByText("Other teams", { exact: true }).click();
async function expectSummary(page: Page, teams: number, players: number, problems: number) {
  await expect(summary(page)).toContainText(`${teams - problems} of ${teams} look right`);
  await expect(summary(page)).toContainText(`${players} ${players === 1 ? "player" : "players"}`);
  await expect(preview(page).getByRole("region", { name: `Needs a look · ${problems}` })).toBeVisible();
}
const save=(page:Page) => preview(page).getByRole("button",{name:/^Save \d+ teams?$/});
async function previewTeams(page:Page) { await columns(page).getByRole("button",{name:"Preview teams",exact:true}).click(); await expect(preview(page)).toBeVisible(); }
const csv=(text:string) => new TextEncoder().encode(text);

test("T1b/T7: a 32-team XLSX (one team per row) previews one line each and saves exact names; no template downloads",async({page}) => {
  test.setTimeout(90_000); await page.setViewportSize({width:390,height:844});
  const {email,id}=await setup(page);
  await expect(page.getByText(/Any list works: one team per row/)).toBeVisible();
  await expect(page.getByRole("link",{name:/template/i})).toHaveCount(0);
  await upload(page,"confirmed.xlsx",await excelFixture());
  await expect(columns(page).getByRole("radio",{name:/^One team/})).toBeChecked();
  await expect(columns(page).getByLabel("Team column",{exact:true})).toHaveValue("0");
  await previewTeams(page);
  await expectSummary(page, 32, 64, 0);
  await otherTeams(page);
  await expect(preview(page).getByRole("listitem",{name:"Barangay 1",exact:true})).toContainText("José 1 · Ma. Niño 1");
  await expect(preview(page).getByLabel("Team or barangay name")).toHaveCount(0);
  expect((await snapshot(email,id)).teams).toHaveLength(0);
  await page.screenshot({path:"test-results/t7-upload-preview-phone.png",animations:"disabled"});
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 32 teams",exact:true})).toBeVisible();
  await expect(page.getByText("32 teams saved.")).toBeVisible();
  await page.reload();
  const saved=await snapshot(email,id);
  expect(saved.teams).toHaveLength(32);
  expect(saved.teams.reduce((n,r) => n+r.players.length,0)).toBe(64);
  expect(saved.teams.find((r) => r.name==="Barangay 1")?.players).toEqual(["José 1","Ma. Niño 1"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:"test-results/t1b-upload-phone.png",animations:"disabled"});
});

test("T7 step 13: a made-up master list, one player per row with merged team cells, is detected; the mapping can be changed",async({page}) => {
  test.setTimeout(90_000); await page.setViewportSize({width:390,height:844});
  const {email,id}=await setup(page);
  await upload(page,"master-list.xlsx",await excelByPlayerFixture(16));
  await expect(columns(page).getByRole("radio",{name:/^One player/})).toBeChecked();
  await expect(columns(page).getByLabel("Team column",{exact:true})).toHaveValue("1");
  await expect(columns(page).getByRole("checkbox",{name:"Player (e.g. Ana Dummy 1)"})).toBeChecked();
  await expect(columns(page)).toContainText("Not used: No., Contact No.");
  await page.screenshot({path:"test-results/t7-upload-columns-phone.png",animations:"disabled"});
  await previewTeams(page);
  await expectSummary(page, 16, 32, 0);
  await otherTeams(page);
  await expect(preview(page).getByRole("listitem",{name:"Brgy. Dummy 1",exact:true})).toContainText("Ana Dummy 1 · Ben Dummy 1");
  // Read as one team per row instead, every player row becomes a team and every row sits on a merged
  // team cell, so all 32 open to be checked: the preview follows the mapping.
  await reopenColumns(page);
  await columns(page).getByRole("radio",{name:/^One team/}).check();
  await expect(preview(page)).toHaveCount(0);
  await previewTeams(page);
  await expectSummary(page, 32, 32, 32);
  await reopenColumns(page);
  await columns(page).getByRole("radio",{name:/^One player/}).check();
  await previewTeams(page);
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 16 teams",exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams.find((t) => t.name==="Brgy. Dummy 16")?.players).toEqual(["Ana Dummy 16","Ben Dummy 16"]);
});

test("T7 step 13: a CSV with the organizer's own headings (Barangay, Captain, Partner) and other columns",async({page}) => {
  const {email,id}=await setup(page);
  await upload(page,"list.csv",csvByTeamFixture(8));
  await expect(columns(page).getByLabel("Team column",{exact:true})).toHaveValue("1");
  await expect(columns(page).getByRole("checkbox",{name:"Captain (e.g. Carla Dummy 1)"})).toBeChecked();
  await expect(columns(page).getByRole("checkbox",{name:"Partner (e.g. Dan Dummy 1)"})).toBeChecked();
  await expect(columns(page)).toContainText("Not used: #, Category, Paid");
  // A mapping without players is caught before the preview.
  await columns(page).getByRole("checkbox",{name:"Captain (e.g. Carla Dummy 1)"}).uncheck();
  await columns(page).getByRole("checkbox",{name:"Partner (e.g. Dan Dummy 1)"}).uncheck();
  await columns(page).getByRole("button",{name:"Preview teams"}).click();
  await expect(columns(page).getByText("Choose at least one player column.")).toBeVisible();
  await columns(page).getByRole("checkbox",{name:"Captain (e.g. Carla Dummy 1)"}).check();
  await columns(page).getByRole("checkbox",{name:"Partner (e.g. Dan Dummy 1)"}).check();
  await previewTeams(page);
  await expectSummary(page, 8, 16, 0);
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 8 teams",exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams.find((t) => t.name==="Dummy Team 8")?.players).toEqual(["Carla Dummy 8","Dan Dummy 8"]);
});

test("T7-QA-02: unfamiliar headings (Delegation / Starter One / Starter Two): the headings switch keeps row 1 from becoming a team",async({page}) => {
  await page.setViewportSize({width:390,height:844});
  const {email,id}=await setup(page);
  // The CSV from Codex's QA report (docs/qa/tournament/QA-EVIDENCE-2026-12-05/odd-header.csv).
  await upload(page,"odd-header.csv",csv("Delegation,Starter One,Starter Two\nQA Odd A,Dummy A1,Dummy A2\nQA Odd B,Dummy B1,Dummy B2\n"));
  const headings=columns(page).getByRole("switch",{name:"First row is column headings",exact:true});
  await expect(headings).not.toBeChecked();
  await expect(columns(page).getByText("Row 1 will be a team: Delegation · Starter One · Starter Two",{exact:true})).toBeVisible();
  await page.screenshot({path:"test-results/t7-qa02-headings-off.png",animations:"disabled"});
  await headings.click();
  await expect(headings).toBeChecked();
  await expect(columns(page).getByText("Row 1 is read as headings: Delegation · Starter One · Starter Two",{exact:true})).toBeVisible();
  await expect(columns(page).getByLabel("Team column",{exact:true})).toHaveValue("0");
  await expect(columns(page).getByRole("checkbox",{name:"Starter One (e.g. Dummy A1)"})).toBeChecked();
  await previewTeams(page);
  await expectSummary(page, 2, 4, 0);
  await expect(preview(page).getByRole("listitem",{name:"Delegation",exact:true})).toHaveCount(0);
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 2 teams",exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams.map((t) => t.name).sort()).toEqual(["QA Odd A","QA Odd B"]);
});

for(const format of ["docx","pdf"] as const) test(`T1b: ${format} table retains names and associations`,async({page}) => {
  const {email,id}=await setup(page);
  await upload(page,`names.${format}`,format==="docx" ? wordFixture() : await pdfFixture());
  await previewTeams(page);
  if(format==="docx") {
    await expectSummary(page, 2, 4, 0);
    await otherTeams(page);
    await expect(preview(page).getByRole("listitem",{name:"Barangay Niño",exact:true})).toContainText("José Dela Cruz · Ana María");
  } else {
    // PDF columns come from text positions: every row opens to be compared, and Save says so until ticked.
    await expectSummary(page, 2, 4, 2);
    const first=preview(page).getByRole("listitem",{name:"Barangay Niño",exact:true});
    await first.getByRole("button", { name: "Fix Barangay Niño" }).click();
    await expect(first.getByRole("textbox",{name:"Team or barangay name",exact:true})).toHaveValue("Barangay Niño");
    await expect(first.getByRole("textbox",{name:"Player names",exact:true})).toHaveValue("José Dela Cruz\nAna María");
    await expect(save(page)).toBeEnabled(); await save(page).click();
    await expect(preview(page).getByText("Review every marked extraction issue before saving.")).toBeVisible();
    expect((await snapshot(email,id)).teams).toHaveLength(0);
    const reviews=preview(page).getByRole("checkbox",{name:"I compared this row with the source and checked the names and grouping.",exact:true});
    await expect(reviews).toHaveCount(2);
    await reviews.nth(0).check(); await reviews.nth(1).check();
  }
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 2 teams",exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams.find((r) => r.name==="Barangay Niño")?.players).toEqual(["José Dela Cruz","Ana María"]);
});

test("T1b: duplicates need the tick; any edit or a new file clears it",async({page}) => {
  const {email,id}=await setup(page);
  await localAdminRpc(email,`select public.admin_import_tournament_teams(${sqlLiteral(id)},0,'[{"name":"North","players":["Ana"]}]')`);
  await page.reload();
  await upload(page,"names.csv",csv("North,Ana,Bea"));
  await expect(columns(page)).toContainText("This list has no header row");
  await previewTeams(page);
  await expectSummary(page, 1, 2, 1);
  await expect(preview(page).getByText(/This team name appears more than once/)).toBeVisible();
  await save(page).click();
  await expect(preview(page).getByText("Review the possible duplicates before saving.")).toBeVisible();
  const duplicates=preview(page).getByRole("checkbox",{name:"I reviewed the possible duplicates and want to keep them.",exact:true});
  await duplicates.check();
  await preview(page).getByRole("textbox",{name:"Team or barangay name",exact:true}).fill("South");
  await expect(duplicates).not.toBeChecked();
  await duplicates.check();
  await page.getByLabel("Roster file",{exact:true}).filter({visible:true}).setInputFiles({name:"replacement.csv",mimeType:"text/csv",buffer:Buffer.from("Team,Player 1\nWest,Cai")});
  await expect(preview(page)).toHaveCount(0);
  expect((await snapshot(email,id)).teams).toHaveLength(1);
});

test("T1b: missing names and the 64-team limit are said on Save; unreadable and scanned files leave the roster intact",async({page}) => {
  const {email,id}=await setup(page);
  await upload(page,"bad.csv",csv("Team,Player 1,Player 2\n,Ana,Bea\nGood,,Cai"));
  await previewTeams(page);
  await expectSummary(page, 2, 3, 2);
  await expect(save(page)).toBeEnabled(); await save(page).click();
  await expect(preview(page).getByText("Fix the open rows before saving. Nothing has been saved yet.")).toBeVisible();
  await expect(preview(page).getByRole("textbox",{name:"Team or barangay name",exact:true}).first()).toBeFocused();
  await preview(page).getByRole("listitem",{name:"Row 1",exact:true}).getByRole("textbox",{name:"Team or barangay name",exact:true}).fill("North");
  await preview(page).getByRole("listitem",{name:"Good",exact:true}).getByRole("textbox",{name:"Player names",exact:true}).fill("Dan\nCai");
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 2 teams",exact:true})).toBeVisible();
  const initial=await snapshot(email,id);
  await upload(page,"too-many.xlsx",await excelFixture(64));
  await previewTeams(page);
  await expect(preview(page).getByText("A draft can have up to 64 teams. Import 1–64 rows within the remaining space.").first()).toBeVisible();
  await save(page).click();
  await expect(preview(page).locator("[data-form-error]")).toHaveText("A draft can have up to 64 teams. Import 1–64 rows within the remaining space.");
  await upload(page,"broken.xlsx",csv("not a spreadsheet"));
  await expect(page.getByText(/This file could not be read/)).toBeVisible();
  await expect(preview(page)).toHaveCount(0);
  await upload(page,"scanned.pdf",await pdfFixture(true));
  await expect(page.getByText(/OCR is not included/)).toBeVisible();
  expect(await snapshot(email,id)).toEqual(initial);
});

test("T1b: server rejects stale previews and uploads after draw confirmation; the template route is gone",async({page}) => {
  const {email,id}=await setup(page);
  const data="Team,Player 1\nA,Player A\nB,Player B\nC,Player C\nD,Player D";
  await upload(page,"names.csv",csv(data));
  await previewTeams(page);
  await localAdminRpc(email,`select to_json(public.admin_update_tournament(${sqlLiteral(id)},0,'Changed'))`);
  await save(page).click();
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.",{exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams).toHaveLength(0);
  await page.getByRole("button",{name:"Reload draft",exact:true}).click();
  await expect(page.getByRole("link",{name:"Overview",exact:true})).toHaveAttribute("href", `/admin/tournaments/${id}`);
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.",{exact:true})).toHaveCount(0);
  await upload(page,"names.csv",csv(data)); await previewTeams(page);
  const entries=JSON.stringify(["A","B","C","D"].map((name) => ({name,players:[`Player ${name}`]})));
  await localAdminRpc(email,`select public.admin_import_tournament_teams(${sqlLiteral(id)},1,${sqlLiteral(entries)}::jsonb)`);
  const before=await snapshot(email,id); const pools=JSON.stringify([before.teams.map((t) => t.id)]);
  await localAdminRpc(email,`select public.admin_confirm_tournament_draw(${sqlLiteral(id)},${before.revision},${sqlLiteral(crypto.randomUUID())},2,${sqlLiteral(pools)}::jsonb)`);
  await save(page).click();
  await expect(page.getByText("The draw is confirmed. The teams and pool assignments are locked.",{exact:true})).toBeVisible();
  const result=await page.request.post(`/admin/tournaments/${id}/roster-file`,{headers:{Origin:new URL(page.url()).origin,"X-Roster-Filename":"names.csv","X-Roster-Revision":String(before.revision)},data});
  expect(result.status()).toBe(409);
  expect((await page.request.get(`/admin/tournaments/${id}/roster-template?format=xlsx`)).status()).toBe(404);
  await page.reload(); await expect(page.getByLabel("Roster file",{exact:true}).filter({visible:true})).toHaveCount(0);
});

test("T1b: regular organizers cannot use the extraction endpoint",async({page}) => {
  await signInWithNewClub(page,"t1b-denied","Dummy upload club");
  const id=crypto.randomUUID();
  const extract=await page.request.post(`/admin/tournaments/${id}/roster-file`,{headers:{Origin:new URL(page.url()).origin,"X-Roster-Filename":"a.csv","X-Roster-Revision":"0"},data:"Team,Player 1\nA,Ana"});
  expect(extract.status()).toBe(403);
  expect((await extract.json()).error).toBe("Only platform admins can upload rosters.");
});
