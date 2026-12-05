import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { signInFrom, signInWithNewClub, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral } from "./support/tournament";
import { excelFixture, pdfFixture, wordFixture } from "../src/lib/tournament/upload/fixtures";

type State={id:string;revision:number;status:string;teams:{id:string;name:string;players:string[]}[]};
const snapshot=(email:string,id:string) => localAdminRpc<State>(email,`select row_to_json(s) from public.admin_get_tournament_state(${sqlLiteral(id)}) s`);
async function setup(page:Page) {
  const email=uniqueEmail("t1b-admin"); makePlatformAdmin(email);
  await signInFrom(page,"/admin/tournaments",email);
  const name=`Upload dummy ${Date.now()}`;
  await page.getByRole("button",{name:"New",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"New tournament draft"});
  await sheet.getByRole("textbox",{name:"Tournament name",exact:true}).fill(name);
  await sheet.getByRole("button",{name:"Create draft",exact:true}).click();
  await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
  // T7: adding teams happens on Teams, from the home's Next card.
  await page.getByRole("link",{name:"Add teams",exact:true}).click();
  await expect(page.getByRole("heading",{level:1,name:"Teams",exact:true})).toBeVisible();
  return {email,id:new URL(page.url()).pathname.split("/").at(-2)!};
}
async function upload(page:Page,name:string,data:Uint8Array) {
  await page.getByLabel("Roster file",{exact:true}).filter({visible:true}).setInputFiles({name,mimeType:"application/octet-stream",buffer:Buffer.from(data)});
  await page.getByRole("button",{name:"Extract preview",exact:true}).click();
}
const uploaded=(page:Page) => page.getByRole("region",{name:"Review uploaded roster",exact:true});
const save=(page:Page) => page.getByRole("button",{name:"Save reviewed teams",exact:true});
const csv=(text:string) => new TextEncoder().encode(text);

test("T1b: 32-team XLSX previews 64 players, downloads templates, saves exact names, and reloads",async({page}) => {
  test.setTimeout(90_000); await page.setViewportSize({width:390,height:844});
  const {email,id}=await setup(page);
  for(const name of ["Download Excel template","Download CSV template"]) {
    const download=page.waitForEvent("download"); await page.getByRole("link",{name,exact:true}).click();
    expect((await download).suggestedFilename()).toMatch(/roster-template\.(xlsx|csv)/);
  }
  await upload(page,"confirmed.xlsx",await excelFixture());
  await expect(uploaded(page).getByText("32 teams · 64 players",{exact:true})).toBeVisible();
  await expect(uploaded(page).getByRole("group",{name:"Row 1",exact:true})).toContainText("Sheet Confirmed names · Row 2");
  expect((await snapshot(email,id)).teams).toHaveLength(0);
  await expect(save(page)).toBeEnabled(); await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 32 teams",exact:true})).toBeVisible();
  await page.reload();
  const saved=await snapshot(email,id);
  expect(saved.teams).toHaveLength(32);
  expect(saved.teams.reduce((n,r) => n+r.players.length,0)).toBe(64);
  expect(saved.teams.find((r) => r.name==="Barangay 1")?.players).toEqual(["José 1","Ma. Niño 1"]);
  await expect(page.getByLabel("Roster file",{exact:true}).filter({visible:true})).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("region",{name:"Upload roster",exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:"test-results/t1b-upload-phone.png",animations:"disabled"});
});
for(const format of ["docx","pdf"] as const) test(`T1b: ${format} table retains names and associations with editable review`,async({page}) => {
  const {email,id}=await setup(page);
  await upload(page,`names.${format}`,format==="docx" ? wordFixture() : await pdfFixture());
  await expect(uploaded(page).getByText("2 teams · 4 players",{exact:true})).toBeVisible();
  const first=uploaded(page).getByRole("group",{name:"Row 1",exact:true});
  await expect(first.getByRole("textbox",{name:"Team or barangay name",exact:true})).toHaveValue("Barangay Niño");
  await expect(first.getByRole("textbox",{name:"Player names",exact:true})).toHaveValue("José Dela Cruz\nAna María");
  if(format==="pdf") {
    await expect(save(page)).toBeDisabled();
    const reviews=uploaded(page).getByRole("checkbox",{name:"I compared this row with the source and checked the names and grouping.",exact:true});
    await expect(reviews).toHaveCount(2);
    await reviews.nth(0).check(); await reviews.nth(1).check();
  }
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 2 teams",exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams.find((r) => r.name==="Barangay Niño")?.players).toEqual(["José Dela Cruz","Ana María"]);
});

test("T1b: ambiguous grouping and duplicates require review; any edit/file replacement clears acknowledgements",async({page}) => {
  const {email,id}=await setup(page);
  await localAdminRpc(email,`select public.admin_import_tournament_teams(${sqlLiteral(id)},0,'[{"name":"North","players":["Ana"]}]')`);
  await page.reload();
  await upload(page,"names.csv",csv("North,Ana,Bea"));
  await expect(uploaded(page)).toBeVisible(); await expect(save(page)).toBeDisabled();
  const rowReview=uploaded(page).getByRole("checkbox",{name:"I compared this row with the source and checked the names and grouping.",exact:true});
  const duplicates=uploaded(page).getByRole("checkbox",{name:"I reviewed the possible duplicates and want to keep them.",exact:true});
  await rowReview.check(); await duplicates.check(); await expect(save(page)).toBeEnabled();
  await uploaded(page).getByRole("textbox",{name:"Team or barangay name",exact:true}).fill("South");
  await expect(rowReview).not.toBeChecked(); await expect(duplicates).not.toBeChecked();
  await expect(save(page)).toBeDisabled();
  await rowReview.check(); await duplicates.check();
  await page.getByLabel("Roster file",{exact:true}).filter({visible:true}).setInputFiles({name:"replacement.csv",mimeType:"text/csv",buffer:Buffer.from("Team,Player 1\nWest,Cai")});
  await expect(uploaded(page)).toHaveCount(0);
  expect((await snapshot(email,id)).teams).toHaveLength(1);
});

test("T1b: missing fields and roster limits block import; parsing errors and scans leave saved roster intact",async({page}) => {
  const {email,id}=await setup(page);
  await upload(page,"bad.csv",csv("Team,Player 1,Player 2\n,Ana,Bea\nGood,,Cai"));
  await expect(uploaded(page).getByText("Enter a name of 1–120 characters.",{exact:true})).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await uploaded(page).getByRole("group",{name:"Row 1",exact:true}).getByRole("textbox",{name:"Team or barangay name",exact:true}).fill("North");
  await uploaded(page).getByRole("group",{name:"Row 2",exact:true}).getByRole("textbox",{name:"Player names",exact:true}).fill("Dan\nCai");
  await save(page).click();
  await expect(page.getByRole("region",{name:"Teams · 2 teams",exact:true})).toBeVisible();
  const initial=await snapshot(email,id);
  await upload(page,"too-many.xlsx",await excelFixture(64));
  await expect(uploaded(page).getByText("A draft can have up to 64 teams. Import 1–64 rows within the remaining space.",{exact:true})).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await upload(page,"broken.xlsx",csv("not a spreadsheet"));
  await expect(page.getByText(/This file could not be read/)).toBeVisible();
  await expect(uploaded(page)).toHaveCount(0);
  await upload(page,"scanned.pdf",await pdfFixture(true));
  await expect(page.getByText(/OCR is not included/)).toBeVisible();
  expect(await snapshot(email,id)).toEqual(initial);
});

test("T1b: server rejects stale previews and uploads after draw confirmation",async({page}) => {
  const {email,id}=await setup(page);
  const data="Team,Player 1\nA,Player A\nB,Player B\nC,Player C\nD,Player D";
  await upload(page,"names.csv",csv(data));
  await expect(uploaded(page)).toBeVisible();
  await localAdminRpc(email,`select to_json(public.admin_update_tournament(${sqlLiteral(id)},0,'Changed'))`);
  await save(page).click();
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.",{exact:true})).toBeVisible();
  expect((await snapshot(email,id)).teams).toHaveLength(0);
  await page.getByRole("button",{name:"Reload draft",exact:true}).click();
  await expect(page.getByRole("link",{name:"Changed",exact:true})).toBeVisible();
  await expect(page.getByText("This draft changed on another screen. Reload before editing again.",{exact:true})).toHaveCount(0);
  await upload(page,"names.csv",csv(data)); await expect(uploaded(page)).toBeVisible();
  const entries=JSON.stringify(["A","B","C","D"].map((name) => ({name,players:[`Player ${name}`]})));
  await localAdminRpc(email,`select public.admin_import_tournament_teams(${sqlLiteral(id)},1,${sqlLiteral(entries)}::jsonb)`);
  const before=await snapshot(email,id); const pools=JSON.stringify([before.teams.map((t) => t.id)]);
  await localAdminRpc(email,`select public.admin_confirm_tournament_draw(${sqlLiteral(id)},${before.revision},${sqlLiteral(crypto.randomUUID())},2,${sqlLiteral(pools)}::jsonb)`);
  await save(page).click();
  await expect(page.getByText("The draw is confirmed. The teams and pool assignments are locked.",{exact:true})).toBeVisible();
  const result=await page.request.post(`/admin/tournaments/${id}/roster-file`,{headers:{Origin:new URL(page.url()).origin,"X-Roster-Filename":"names.csv","X-Roster-Revision":String(before.revision)},data});
  expect(result.status()).toBe(409);
  const template=await page.request.get(`/admin/tournaments/${id}/roster-template?format=xlsx`); expect(template.status()).toBe(409);
  await page.reload(); await expect(page.getByLabel("Roster file",{exact:true}).filter({visible:true})).toHaveCount(0);
});

test("T1b: regular organizers cannot use extraction or template endpoints",async({page}) => {
  await signInWithNewClub(page,"t1b-denied","Dummy upload club");
  const id=crypto.randomUUID();
  const extract=await page.request.post(`/admin/tournaments/${id}/roster-file`,{headers:{Origin:new URL(page.url()).origin,"X-Roster-Filename":"a.csv","X-Roster-Revision":"0"},data:"Team,Player 1\nA,Ana"});
  expect(extract.status()).toBe(403);
  expect((await extract.json()).error).toBe("Only platform admins can upload rosters.");
  expect((await page.request.get(`/admin/tournaments/${id}/roster-template?format=csv`)).status()).toBe(403);
});
