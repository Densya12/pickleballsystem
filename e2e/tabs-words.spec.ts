import { expect, test, type Page } from "@playwright/test";
import { makePlatformAdmin } from "./support/db";
import { capturePage, doubleText, LANGS, overflowIssues, settled, setDevice, shotPath, TEXT_SIZES } from "./support/layout";
import { signInFrom, uniqueEmail } from "./support/organizer";
import { localAdminRpc, sqlLiteral as q } from "./support/tournament";

/**
 * Batch C (scale rehearsal P2-2): tab labels never break inside a word ("Court / s", "Knocko / ut").
 * The phone board's Courts · Pools · Bracket and the desk Standings' Pools · Knockout, at 360, 390 and
 * 430 px and at 1024 and 1440 px, in English and Taglish, at 100 % and 200 % text. The rule itself is in
 * overflowIssues (e2e/support/layout.ts), so every fit test checks it; this spec covers the two screens
 * where the rehearsal saw it, at the desktop widths too. Dummy names and example.com only.
 */
const WIDTHS = [360, 390, 430, 1024, 1440];

/** Headings on these two screens (the event name, "Court 1") wrap between words, never inside one: the
 * shared rule covers tabs only, so other screens' older headings aren't judged here. */
function brokenHeadingWords(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll("main h1, main h2")) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const m of (node.textContent ?? "").matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, m.index!);
          range.setEnd(node, m.index! + m[0].length);
          const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
          if (lines.size > 1) out.push(`heading breaks inside a word: "${el.textContent?.trim().slice(0, 40)}" ("${m[0]}" on ${lines.size} lines)`);
        }
      }
    }
    return out;
  });
}

async function event(page: Page) {
  const email = uniqueEmail("batch-c-tabs");
  makePlatformAdmin(email);
  await signInFrom(page, "/admin/tournaments", email);
  const id = await localAdminRpc<string>(email, `select to_jsonb(public.admin_create_tournament(${q("Dummy Kapatid Cup tabs")},null,4))`);
  const teams = Array.from({ length: 16 }, (_, i) => ({ name: `Barangay Dummy ${String(i + 1).padStart(2, "0")} A`, players: [`Dummy Player ${i + 1}`] }));
  await localAdminRpc(email, `select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,${q(JSON.stringify(teams))}::jsonb))`);
  await localAdminRpc(email, `select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),2,(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(4) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  await localAdminRpc(email, `select public.admin_set_tournament_publication(${q(id)},0,true,false)`);
  const { code } = await localAdminRpc<{ code: string }>(email, `select public.admin_get_tournament_publication(${q(id)})`);
  return { id, code };
}

test("Batch C: tab labels and headings never break inside a word (phone board and desk Standings, 360–1440 px, EN and TL, 100 and 200 % text)", { tag: "@fit" }, async ({ page }) => {
  test.setTimeout(300_000);
  const { id, code } = await event(page);
  const screens = [
    { name: "phone-board", url: `/t/${code}`, tabs: ["Courts", "Pools", "Bracket"] },
    { name: "desk-standings", url: `/admin/tournaments/${id}/standings`, tabs: ["Pools", "Knockout"] },
  ];
  const problems: string[] = [];
  for (const screen of screens) {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width < 640 ? 844 : 900 });
      for (const lang of LANGS) {
        await page.goto(screen.url);
        await setDevice(page, lang, "light");
        for (const text of TEXT_SIZES) {
          await page.goto(screen.url);
          await settled(page);
          await expect(page.getByRole("tab").first()).toBeVisible();
          if (lang === "en") await expect(page.getByRole("tab")).toHaveText(screen.tabs);
          if (text === 200) await doubleText(page);
          const name = `${screen.name}-${width}-${lang}${text === 200 ? "-200" : ""}`;
          await capturePage(page, shotPath("batch-c-tabs", name));
          for (const issue of await overflowIssues(page)) if (/tab label|control outside/.test(issue)) problems.push(`${name}: ${issue}`);
          for (const issue of await brokenHeadingWords(page)) problems.push(`${name}: ${issue}`);
        }
      }
    }
  }
  expect(problems).toEqual([]);
});
