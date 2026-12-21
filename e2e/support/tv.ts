import { expect, type Page } from "@playwright/test";

const CONTROLS = /^(TV controls|Mga control ng TV)$/;

/**
 * TP2 (TV polish): the TV's controls hide after 8 s without activity (and leave the accessibility
 * tree while hidden). A key brings them back for 5 s, as a remote's button would: Shift, which the
 * TV does nothing else with. Returns the controls (TQ2: the floating pill under the header).
 */
export async function tvControls(tv: Page) {
  await tv.keyboard.press('Shift');
  return tv.getByRole('navigation', { name: CONTROLS });
}

/**
 * T7-QA-01 and the v15 TV board: every court card, pool table, bracket card and
 * section on screen (the Follow view's QR section too) sits fully inside the
 * viewport (1920×1080 or 1280×720), shows all its content (nothing cut off
 * inside it), and stays clear of the header and the footer. TV polish 2: the controls pill sits in the
 * header's second line; shown or hidden (hidden, it keeps its box), it never touches the event name,
 * the Now calling marker, a court card, a pool table, the stage bar, a bracket card or the Later row.
 */
export async function expectSlideFits(tv: Page) {
  const { width, height } = tv.viewportSize()!;
  // Measure at rest: the Now calling banner slides in with a CSS transition (real time, not the test clock).
  await tv.evaluate(() => Promise.all(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished.catch(() => null))));
  const slideName = await tv.locator('main').getAttribute('data-view');
  const header = await tv.locator('main > header').boundingBox();
  const footer = await tv.locator('main > footer').boundingBox();
  // TQ2: the pill, measured whether it shows or not (hidden, it keeps its box: it is found by its place, not its role).
  const pill = await tv.locator('main nav[data-tv-glass]').evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  // The Now calling banner (data-call) lives in the header; it is checked below, not as a card.
  const cards = tv.locator('main').locator('[data-court], [data-bracket-node], section[aria-label]:not([data-call])');
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
  const clear = (box: { x: number; y: number; width: number; height: number }, other: typeof box | null) =>
    !other || box.x + box.width <= other.x || box.y + box.height <= other.y || box.x >= other.x + other.width || box.y >= other.y + other.height;
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    const box = await card.boundingBox();
    expect(box, `${slideName} ${width}×${height} card ${i} has no box: ${(await card.evaluate(el => el.outerHTML)).slice(0, 300)}`).not.toBeNull();
    if (!box) return;
    const where = `${slideName} ${width}×${height} card ${i} (${await card.getAttribute('aria-label')}): ${JSON.stringify(box)}`;
    expect(box.x, where).toBeGreaterThanOrEqual(0); expect(box.y, where).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, where).toBeLessThanOrEqual(width); expect(box.y + box.height, where).toBeLessThanOrEqual(height);
    expect(clear(box, header), `${where} overlaps the header`).toBe(true);
    expect(clear(box, footer), `${where} overlaps the footer`).toBe(true);
    const inner = await card.evaluate(el => ({ scroll: [el.scrollWidth, el.scrollHeight], client: [el.clientWidth, el.clientHeight] }));
    expect(inner.scroll[1] <= inner.client[1] + 1 && inner.scroll[0] <= inner.client[0] + 1, `${where} cuts off its content: ${JSON.stringify(inner)}`).toBe(true);
  }
  const under = await tv.locator('main > header h1, main [data-live-line], main [data-calling-marker], main [data-later], main [data-court], main [data-bracket-node], main section[aria-label]:not([data-call])')
    .evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { what: e.getAttribute('aria-label') ?? e.tagName, box: { x: r.x, y: r.y, width: r.width, height: r.height } }; }));
  for (const { what, box } of under) expect(clear(pill, box), `${slideName} ${width}×${height}: the controls ${JSON.stringify(pill)} touch ${what} ${JSON.stringify(box)}`).toBe(true);
  // Batch C (P2-1): Now calling sits inside the header and never covers a court card, pool table or bracket card.
  const banner = tv.locator('main section[data-call]');
  if (await banner.count()) {
    const box = (await banner.boundingBox())!;
    expect(header, 'a header to hold Now calling').not.toBeNull();
    const inside = box.x >= header!.x - 1 && box.y >= header!.y - 1 && box.x + box.width <= header!.x + header!.width + 1 && box.y + box.height <= header!.y + header!.height + 1;
    expect(inside, `${slideName} ${width}×${height}: Now calling ${JSON.stringify(box)} stays inside the header ${JSON.stringify(header)}`).toBe(true);
    for (let i = 0; i < count; i++) {
      const other = await cards.nth(i).boundingBox();
      expect(clear(box, other), `${slideName} ${width}×${height}: Now calling covers card ${i} (${await cards.nth(i).getAttribute('aria-label')})`).toBe(true);
    }
  }
  expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
}
