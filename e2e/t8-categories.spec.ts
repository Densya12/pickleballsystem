import { expect, test, type Page } from "@playwright/test";
import { dictionaries as dictionary } from "../src/lib/i18n/dictionary";
import { makePlatformAdmin } from "./support/db";
import { checkMatrix } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

/*
 * T8 batch 5 (RD-13): player categories and the "Each team has…" rule. The rule warns in words
 * and never blocks Save. Dummy names only.
 */
const BATCH = "t8-b5";
test.use({ deviceScaleFactor: 1 });

async function draft(page: Page, name: string) {
  const email = uniqueEmail("t8-categories");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q(name)},null,2))`);
  return { email, id };
}

type SavedTeam = { name: string; players: string[]; categories?: (string | null)[] };

test("T8 batch 5: set categories and a rule, upload a Category column, see one advisory, save, and fix it from Teams", async ({ page }) => {
  test.setTimeout(120_000);
  const { email, id } = await draft(page, "Dummy T8 categories");
  const m = dictionary.en.tournamentTeams;
  const t = dictionary.en.tournament;
  await page.goto(`/admin/tournaments/${id}/teams`);

  // Setup › Teams: none by default; add two labels and a 3 + 3 rule.
  const form = page.getByRole("form", { name: m.categoriesTitle });
  await expect(form.getByText(m.noCategories)).toBeVisible();
  await form.getByRole("button", { name: m.addCategory }).click();
  await expect(form.getByRole("textbox", { name: m.categoryLabel(1) })).toBeFocused();
  await form.getByRole("textbox", { name: m.categoryLabel(1) }).fill("Intermediate");
  // Polish batch A: the second label comes from a quick-pick chip (one tap); a chip already in the list is disabled.
  await expect(form.getByRole("button", { name: m.quickAdded("Intermediate") })).toBeDisabled();
  await form.getByRole("button", { name: m.quickAdd("Beginner") }).click();
  await expect(form.getByRole("textbox", { name: m.categoryLabel(2) })).toHaveValue("Beginner");
  await expect(form.getByRole("button", { name: m.quickAdded("Beginner") })).toBeDisabled();
  await form.getByRole("switch", { name: m.ruleLabel }).check();
  for (let i = 0; i < 3; i++) {
    await form.getByRole("button", { name: m.more("Intermediate") }).click();
    await form.getByRole("button", { name: m.more("Beginner") }).click();
  }
  await expect(form.getByText(m.ruleTotal(6))).toBeVisible();
  await form.getByRole("button", { name: m.saveCategories }).click();
  await expect(page.getByText(m.categoriesSaved)).toBeVisible();
  const saved = await localAdminRpc<{ player_categories: string[]; team_composition: Record<string, number> }>(email,
    `select to_jsonb(t) from public.admin_list_tournaments() t where id = ${q(id)}`);
  expect(saved.player_categories).toEqual(["Intermediate", "Beginner"]);
  expect(saved.team_composition).toEqual({ Intermediate: 3, Beginner: 3 });

  // Upload: one player per row with a Category column (any case). Squad B is 2 + 4.
  const csv = [
    "Team,Player,Category",
    ...["Intermediate", "Intermediate", "intermediate", "Beginner", "Beginner", "Beginner"].map((c, i) => `Dummy Squad A,Dummy A${i + 1},${c}`),
    ...["Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner", "Beginner"].map((c, i) => `Dummy Squad B,Dummy B${i + 1},${c}`),
  ].join("\n");
  await page.getByLabel(dictionary.en.rosterUpload.file, { exact: true }).setInputFiles({ name: "dummy-squads.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const columns = page.getByRole("region", { name: m.columnsTitle });
  await expect(columns.getByRole("combobox", { name: m.categoryColumn })).toHaveValue("2");
  await columns.getByRole("button", { name: m.previewTeams }).click();
  const preview = page.getByRole("form", { name: m.previewTitle });
  await expect(preview.getByRole("heading", { name: m.lookRight(1, 2) })).toBeVisible();
  const problems = preview.getByRole("region", { name: m.needsLook(1) });
  await expect(problems.getByRole("listitem")).toHaveCount(1);
  await expect(problems).toContainText("2 Intermediate, 4 Beginner — rule says 3 + 3");
  await expect(preview.getByText(m.ruleChecked, { exact: false })).toBeVisible();
  // Advisory only: Save stays enabled and saves both squads as they are.
  await preview.getByRole("button", { name: m.save(2) }).click();
  await expect(page.getByText(m.savedTeams(2))).toBeVisible();
  let teams = await localAdminRpc<SavedTeam[]>(email, `select teams from public.admin_get_tournament_state(${q(id)})`);
  expect(teams.find((team) => team.name === "Dummy Squad A")?.categories).toEqual(["Intermediate", "Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner"]);
  expect(teams.find((team) => team.name === "Dummy Squad B")?.categories).toEqual(["Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner", "Beginner"]);

  // Teams: a warning chip on Squad B only; fix one player's category from Edit.
  const roster = page.getByRole("region", { name: new RegExp(`^${t.roster}`) });
  const squadB = roster.getByRole("listitem", { name: "Dummy Squad B" });
  await expect(squadB.locator("[data-composition]")).toHaveText("2 Intermediate, 4 Beginner — rule says 3 + 3");
  await expect(roster.getByRole("listitem", { name: "Dummy Squad A" }).locator("[data-composition]")).toHaveCount(0);
  await expect(squadB).toContainText("Dummy B1 (Intermediate)");
  await squadB.getByRole("button", { name: m.editTeam("Dummy Squad B") }).click();
  const edit = page.getByRole("form", { name: m.editTeam("Dummy Squad B") });
  await edit.getByRole("combobox", { name: m.playerCategory("Dummy B3") }).selectOption("Intermediate");
  await expect(edit.locator("[data-composition]")).toHaveCount(0);
  await edit.getByRole("button", { name: t.saveEntry }).click();
  await expect(page.getByText(m.teamSaved)).toBeVisible();
  await expect(roster.getByRole("listitem", { name: "Dummy Squad B" }).locator("[data-composition]")).toHaveCount(0);
  teams = await localAdminRpc<SavedTeam[]>(email, `select teams from public.admin_get_tournament_state(${q(id)})`);
  expect(teams.find((team) => team.name === "Dummy Squad B")?.categories).toEqual(["Intermediate", "Intermediate", "Intermediate", "Beginner", "Beginner", "Beginner"]);
});

/*
 * fix-categories-upload: saving categories bumps the revision, and the Teams editor remounts on the
 * new one. "Categories saved" used to show ~70 ms before the refreshed page landed, so a file chosen
 * right after it was read without the new categories and then dropped by the remount. A slow
 * connection stretches that gap (the action's result is a small first chunk; the refreshed page
 * follows): adding teams is locked while the save is in flight, "saved" shows once the page has the
 * new categories, and a file chosen at once survives through to the saved teams.
 */
test("fix-categories-upload: save categories, then choose a file at once, then upload: nothing is dropped", async ({ page }) => {
  test.setTimeout(120_000);
  const { email, id } = await draft(page, "Dummy categories then upload");
  const m = dictionary.en.tournamentTeams;
  await page.goto(`/admin/tournaments/${id}/teams`);
  const form = page.getByRole("form", { name: m.categoriesTitle });
  await form.getByRole("button", { name: m.quickAdd("Intermediate") }).click();
  await form.getByRole("button", { name: m.quickAdd("Beginner") }).click();

  const file = page.getByLabel(dictionary.en.rosterUpload.file, { exact: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: 4 * 1024, uploadThroughput: -1 });
  await form.getByRole("button", { name: m.saveCategories }).click();
  // In flight: the save says so, and adding teams waits for it in words.
  await expect(form.getByRole("button", { name: dictionary.en.common.saving })).toBeDisabled();
  await expect(page.getByText(m.categoriesSaving)).toBeVisible();
  await expect(file).toBeDisabled();

  // The moment it says saved, choose the file (no reload, no wait).
  await expect(page.getByText(m.categoriesSaved)).toBeVisible();
  const csv = ["Team,Player,Category", "Dummy Squad A,Dummy A1,Intermediate", "Dummy Squad A,Dummy A2,Beginner",
    "Dummy Squad B,Dummy B1,Beginner", "Dummy Squad B,Dummy B2,Intermediate"].join("\n");
  await file.setInputFiles({ name: "dummy-squads.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await expect(page.getByText(m.categoriesSaving)).toHaveCount(0);

  const columns = page.getByRole("region", { name: m.columnsTitle });
  await expect(columns.getByRole("combobox", { name: m.categoryColumn })).toHaveValue("2");
  await columns.getByRole("button", { name: m.previewTeams }).click();
  const preview = page.getByRole("form", { name: m.previewTitle });
  await preview.getByRole("button", { name: m.save(2) }).click();
  await expect(page.getByText(m.savedTeams(2))).toBeVisible();
  const teams = await localAdminRpc<SavedTeam[]>(email, `select teams from public.admin_get_tournament_state(${q(id)})`);
  expect(teams.find((team) => team.name === "Dummy Squad A")?.categories).toEqual(["Intermediate", "Beginner"]);
  expect(teams.find((team) => team.name === "Dummy Squad B")?.categories).toEqual(["Beginner", "Intermediate"]);
});

test("T8 batch 5: Teams with categories, a rule and a warning chip fits every phone, language, theme and text size", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(240_000);
  const { email, id } = await draft(page, "Dummy T8 categories fit");
  // The RPC returns nothing; the text cast gives the helper a JSON value to read.
  await localAdminRpc(email, `select to_jsonb(public.admin_update_tournament(${q(id)},0,'Dummy T8 categories fit',null,2,
    '["Intermediate","Beginner Level Long Label"]','{"Intermediate":3,"Beginner Level Long Label":3}')::text)`);
  const teams = [
    { name: "Dummy Barangay Squad Matches", players: ["Dummy A1", "Dummy A2", "Dummy A3", "Dummy A4", "Dummy A5", "Dummy A6"],
      categories: ["Intermediate", "Intermediate", "Intermediate", "Beginner Level Long Label", "Beginner Level Long Label", "Beginner Level Long Label"] },
    { name: "Dummy Barangay Squad Breaks The Rule", players: ["Dummy B1", "Dummy B2", "Dummy B3", "Dummy B4", "Dummy B5", "Dummy B6"],
      categories: ["Intermediate", "Intermediate", null, "Beginner Level Long Label", "Beginner Level Long Label", "Beginner Level Long Label"] },
  ];
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},1,${q(JSON.stringify(teams))}))`);
  expect(await checkMatrix(page, BATCH, "teams-categories", `/admin/tournaments/${id}/teams`, async (locale) => {
    const m = dictionary[locale].tournamentTeams;
    await expect(page.locator("[data-composition]")).toHaveCount(1);
    await expect(page.getByRole("switch", { name: m.ruleLabel })).toBeChecked();
  })).toEqual([]);
});
