import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { checkMatrix, doubleText, expectNoOverflow, LANGS, PHONE_WIDTHS, setDevice, settled, shotPath, TEXT_SIZES, THEMES } from "./support/layout";
import { dictionaries } from "../src/lib/i18n/dictionary";

const BATCH = process.env.V22_SCREENSHOT_BATCH ?? "v22-2";
test.describe.configure({ timeout: 8 * 60_000 });

test("chrome reference fits every phone, language, theme and text size", { tag: "@fit" }, async ({ page }) => {
  expect(await checkMatrix(page, BATCH, "chrome", "/design-system")).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await setDevice(page, "en", "light"); await page.goto("/design-system"); await settled(page);
  const back = page.locator('[data-top-bar]:visible').getByRole("link", { name: "Home", exact: true });
  expect(Math.round((await back.boundingBox())!.height)).toBe(44);
  expect(Math.round((await page.locator('[data-top-bar]:visible').boundingBox())!.height)).toBe(53); // 52 + hairline
  await expect(back).toHaveClass(/glass/);
});

test("medium and large sheets fit at 200% text; Close stays visible while the body scrolls", { tag: "@fit" }, async ({ page }) => {
  const problems: string[] = [];
  for (const viewport of PHONE_WIDTHS) for (const lang of LANGS) for (const theme of THEMES) for (const text of TEXT_SIZES) {
    const t = dictionaries[lang];
    await page.setViewportSize(viewport);
    await page.goto("/design-system"); await setDevice(page, lang, theme);
    await page.goto("/design-system"); await settled(page); if (text === 200) await doubleText(page);
    for (const size of ["medium", "large"] as const) {
      await page.getByRole("button", { name: size === "medium" ? t.chrome.medium : t.chrome.large, exact: true }).click();
      const sheet = page.getByRole("dialog", { name: t.chrome.sheet, exact: true });
      await expect(sheet).toHaveAttribute("aria-modal", "true");
      const box = (await sheet.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(size === "medium" ? 7 : 0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - (size === "medium" ? 7 : 0));
      const close = sheet.getByRole("button", { name: t.common.close, exact: true });
      await expect(close).toBeInViewport();
      await sheet.locator(".overflow-y-auto").evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expect(close).toBeInViewport();
      await sheet.screenshot({ path: shotPath(BATCH, `sheet-${size}-${viewport.width}-${lang}-${theme}-${text}`) });
      try { await expectNoOverflow(page, `${size} ${viewport.width} ${lang} ${theme} ${text}`); } catch (error) { problems.push(String(error)); }
      await close.click(); await expect(sheet).not.toBeVisible();
    }
  }
  expect(problems).toEqual([]);
});

test("sheets trap focus, return it, close with Escape, swipe and ×; action menus share the same chrome", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/design-system");
  const trigger = page.getByRole("button", { name: "Open medium sheet", exact: true });
  await trigger.click(); const sheet = page.getByRole("dialog", { name: "Choose players", exact: true });
  const close = sheet.getByRole("button", { name: "Close", exact: true });
  await close.focus(); await page.keyboard.press("Shift+Tab");
  await expect(sheet.getByRole("button", { name: "Dummy player 30", exact: true })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(close).toBeFocused();
  await page.keyboard.press("Escape"); await expect(sheet).not.toBeVisible(); await expect(trigger).toBeFocused();
  await trigger.click(); const grip = (await sheet.locator("[data-sheet-handle]").boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 6); await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 130, { steps: 8 }); await page.mouse.up();
  await expect(sheet).not.toBeVisible();
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Actions", exact: true });
  await menu.getByRole("button", { name: "Open large sheet", exact: true }).click();
  await expect(sheet).toHaveAttribute("data-sheet", "large"); await expect(menu).not.toBeVisible();
  await page.keyboard.press("Escape"); await expect(sheet).not.toBeVisible();
  // A short landscape must keep the close action on screen, not inside the body scroller.
  await page.setViewportSize({ width: 844, height: 390 }); await trigger.click();
  // Team names can make a subtitle very long. It belongs in the scroll body, not above it.
  await sheet.locator('p[id]').evaluate(el => { el.textContent = "Dummy long team name ñ ".repeat(30); });
  await expect(close).toBeInViewport();
  await sheet.getByRole("button", { name: "Dummy player 30", exact: true }).scrollIntoViewIfNeeded();
  await expect(sheet.getByRole("button", { name: "Dummy player 30", exact: true })).toBeInViewport();
  await expect(close).toBeInViewport(); await expectNoOverflow(page, "landscape sheet");
  await page.screenshot({ path: shotPath(BATCH, "sheet-landscape") }); await close.click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await expect(menu).toBeVisible(); const menuBox = (await menu.boundingBox())!;
  expect(Math.round(menuBox.width)).toBe(360);
  expect(Math.abs(menuBox.x + menuBox.width / 2 - 720)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: shotPath(BATCH, "action-menu-desktop") });
  await menu.getByRole("button", { name: "Close", exact: true }).click();
  await expect(menu).not.toBeVisible();
});

test("glass keeps AA text over hero/lime and becomes opaque for accessibility and without the enhancement", async ({ page, context }) => {
  const measurements: unknown[] = [];
  for (const theme of THEMES) {
    await page.goto("/design-system"); await setDevice(page, "en", theme);
    await page.goto("/design-system"); await settled(page);
    const contrast = await page.locator("[data-glass-backdrop]").evaluateAll(elements => {
      const rgb = (v: string) => v.match(/[\d.]+/g)!.map(Number);
      const luminance = (c: number[]) => c.slice(0, 3).map(v => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; }).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
      return elements.flatMap(el => {
        const behind = rgb(getComputedStyle(el.getAttribute("data-glass-backdrop") === "lime" ? el.querySelector("button")! : el).backgroundColor);
        return [...el.querySelectorAll("a")].map(a => {
          const css = getComputedStyle(a), bg = rgb(css.backgroundColor), fg = rgb(css.color), alpha = bg[3] ?? 1;
          const result = bg.slice(0, 3).map((v, i) => alpha * v + (1 - alpha) * behind[i]);
          const l1 = luminance(fg), l2 = luminance(result);
          return { behind: el.getAttribute("data-glass-backdrop"), color: css.color, alpha, contrast: (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05) };
        });
      });
    });
    for (const reading of contrast) { expect(reading.alpha).toBe(theme === "light" ? .78 : .86); expect(reading.contrast).toBeGreaterThanOrEqual(4.5); }
    measurements.push({ theme, contrast });
    await page.locator("#chrome").screenshot({ path: shotPath(BATCH, `contrast-${theme}`) });
    const cdp = await context.newCDPSession(page);
    for (const feature of ["prefers-reduced-transparency", "prefers-contrast"]) {
      await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: feature, value: feature === "prefers-contrast" ? "more" : "reduce" }] });
      expect(await page.evaluate(([f, v]) => matchMedia(`(${f}: ${v})`).matches, [feature, feature === "prefers-contrast" ? "more" : "reduce"])).toBe(true);
      const css = await page.locator('[data-glass-backdrop="hero"] a').first().evaluate(e => ({ bg: getComputedStyle(e).backgroundColor, filter: getComputedStyle(e).backdropFilter }));
      expect(css.filter).toBe("none"); expect(css.bg).not.toMatch(/rgba/);
      measurements.push({ theme, feature, ...css });
    }
    await cdp.send("Emulation.setEmulatedMedia", { features: [] }); await cdp.detach();
    // Simulate an engine not applying the positive @supports enhancement. The base cascade must stand alone.
    const removed = await page.evaluate(() => {
      let count = 0;
      const visit = (owner: CSSStyleSheet | CSSGroupingRule) => {
        for (let i = owner.cssRules.length - 1; i >= 0; i--) {
          const rule = owner.cssRules[i];
          if (rule instanceof CSSSupportsRule && /backdrop-filter/.test(rule.conditionText)) { owner.deleteRule(i); count++; }
          else if ("cssRules" in rule) visit(rule as CSSGroupingRule);
        }
      };
      for (const sheet of document.styleSheets) { try { visit(sheet); } catch { /* Cross-origin fonts are unrelated. */ } }
      return count;
    });
    expect(removed).toBeGreaterThan(0);
    const fallback = await page.locator('[data-glass-backdrop="hero"] a').first().evaluate(e => ({ bg: getComputedStyle(e).backgroundColor, filter: getComputedStyle(e).backdropFilter }));
    expect(fallback.filter).toBe("none"); expect(fallback.bg).not.toMatch(/rgba/);
    measurements.push({ theme, unsupportedEnhancement: fallback });
  }
  writeFileSync(shotPath(BATCH, "glass-results").replace(/\.png$/, ".json"), JSON.stringify(measurements, null, 2));
});
