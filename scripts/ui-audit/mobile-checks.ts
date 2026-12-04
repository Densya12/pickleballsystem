import type { Page } from "@playwright/test";

/**
 * Phase R layout checks, run in the page (see docs/qa/2026-11-mobile-responsive.md):
 *  a. no horizontal scroll
 *  b. no clipped, cut-off or overlapping text (display numbers included)
 *  c. touch targets at least 44 px (touch-target counts as 44) and not overlapping
 *  d. the last item can be scrolled above the fixed tab bar / sticky footer
 *  e. an open sheet fits the screen: it scrolls inside and its last button is reachable
 *  f. a focused text input is visible and not covered (run on a short "keyboard" viewport)
 */
export type Check = "a" | "b" | "c" | "d" | "e" | "f";
export type Finding = { check: Check; detail: string; rect?: { x: number; y: number; w: number; h: number } };

/** Checks a–e on what the page shows now. With an open modal dialog, only the dialog is checked for b, c and e. */
export async function layoutChecks(page: Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const findings: { check: string; detail: string; rect?: { x: number; y: number; w: number; h: number } }[] = [];
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const box = (r: DOMRect) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    const label = (el: Element) => {
      const text = (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      return `${el.tagName.toLowerCase()}${text ? ` "${text.slice(0, 60)}"` : ""}`;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      // Inside a closed <details> (not its summary): not rendered.
      const closed = el.closest("details:not([open])");
      if (closed && !el.closest("summary")) return false;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return e === el && el.tagName === "INPUT";
        if (e.hasAttribute("hidden")) return false;
      }
      return true;
    };
    const srOnly = (el: Element) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.position === "absolute" && (s.clip === "rect(0px, 0px, 0px, 0px)" || s.clipPath === "inset(50%)") ) return true;
      }
      return false;
    };
    const inFixed = (el: Element) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const p = getComputedStyle(e).position;
        if (p === "fixed" || p === "sticky") return true;
      }
      return false;
    };
    const dialog = document.querySelector("dialog[open]");
    const scope: Element = dialog ?? document.body;

    // a. Horizontal scroll.
    const overflow = document.documentElement.scrollWidth - vw;
    if (overflow > 0) {
      const wide = [...document.body.querySelectorAll("*")]
        .filter((e) => visible(e) && e.getBoundingClientRect().right > vw + 1)
        .sort((x, y) => y.getBoundingClientRect().right - x.getBoundingClientRect().right)[0];
      findings.push({ check: "a", detail: `page scrolls sideways by ${overflow}px${wide ? `; widest: ${label(wide)}` : ""}`, rect: wide ? box(wide.getBoundingClientRect()) : undefined });
    }

    // b. Text: leaves with their own text.
    const texts = [...scope.querySelectorAll("*")].filter(
      (el) => visible(el) && !srOnly(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim() !== ""),
    );
    for (const el of texts) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) findings.push({ check: "b", detail: `text runs off the screen: ${label(el)}`, rect: box(r) });
      const s = getComputedStyle(el);
      const clipsX = (st: CSSStyleDeclaration) => st.overflowX === "hidden" || st.overflowX === "clip";
      if (el.scrollWidth > el.clientWidth + 1 && clipsX(s)) {
        if (s.textOverflow === "ellipsis") {
          const full = el.closest("[title],[aria-label]");
          if (!full) findings.push({ check: "b", detail: `truncated without the full text: ${label(el)}`, rect: box(r) });
        } else findings.push({ check: "b", detail: `text clipped: ${label(el)}`, rect: box(r) });
      }
      // Clipped by an ancestor that hides overflow (without ellipsis).
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const as = getComputedStyle(a);
        if (clipsX(as) || as.overflowY === "hidden" || as.overflowY === "clip") {
          const ar = a.getBoundingClientRect();
          if (ar.width > 0 && (r.right > ar.right + 2 || r.bottom > ar.bottom + 2) && s.textOverflow !== "ellipsis" && !a.matches("[data-leaving] *, [data-leaving]")) {
            findings.push({ check: "b", detail: `text cut off by its box: ${label(el)}`, rect: box(r) });
          }
          break;
        }
      }
    }
    // Overlapping text (both scrolling with the page, or both in the same fixed layer).
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const x = texts[i], y = texts[j];
        if (x.contains(y) || y.contains(x)) continue;
        if (inFixed(x) !== inFixed(y)) continue;
        // A wrapped inline element's box spans its lines; compare its line boxes instead.
        const boxes = (e: Element) => (getComputedStyle(e).display === "inline" ? [...e.getClientRects()] : [e.getBoundingClientRect()]);
        const hit = boxes(x).some((p) =>
          boxes(y).some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3),
        );
        if (hit) findings.push({ check: "b", detail: `text overlaps: ${label(x)} / ${label(y)}`, rect: box(x.getBoundingClientRect()) });
      }
    }

    // c. Touch targets.
    const targets = [...scope.querySelectorAll('a[href], button, [role="button"], input:not([type="hidden"]), select, textarea, summary')].filter(
      (el) => visible(el) && !(el as HTMLButtonElement).disabled,
    );
    for (const el of targets) {
      // Links inside running text are exempt (WCAG 2.5.8 inline exception).
      if (el.tagName === "A" && getComputedStyle(el).display === "inline" && el.parentElement && el.parentElement.innerText.trim() !== (el as HTMLElement).innerText.trim()) continue;
      // A control inside a label (e.g. a switch row): the label is the tap target.
      const host = el.tagName === "INPUT" ? el.closest("label") : null;
      const r = (host ?? el).getBoundingClientRect();
      const grow = el.closest(".touch-target") ? 44 : 0;
      const w = Math.max(r.width, grow), h = Math.max(r.height, grow);
      if (w < 43.5 || h < 43.5) findings.push({ check: "c", detail: `target ${Math.round(r.width)}×${Math.round(r.height)}: ${label(el)}`, rect: box(r) });
    }
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        const x = targets[i], y = targets[j];
        if (x.contains(y) || y.contains(x) || x.closest("label")?.contains(y) || y.closest("label")?.contains(x)) continue;
        if (inFixed(x) !== inFixed(y)) continue;
        const boxes = (e: Element) => (getComputedStyle(e).display === "inline" ? [...e.getClientRects()] : [e.getBoundingClientRect()]);
        const hit = boxes(x).some((p) =>
          boxes(y).some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2),
        );
        if (hit) findings.push({ check: "c", detail: `targets overlap: ${label(x)} / ${label(y)}`, rect: box(x.getBoundingClientRect()) });
      }
    }

    // d. The last item can be scrolled above the tab bar / sticky footer.
    if (!dialog) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const bar = [...document.querySelectorAll("nav")].find((n) => getComputedStyle(n).position === "fixed" && visible(n));
      const footer = [...document.querySelectorAll("footer")].find((f) => getComputedStyle(f).position === "sticky" && visible(f));
      let limit = vh;
      if (bar) {
        limit = Math.min(limit, bar.getBoundingClientRect().top);
        for (const b of bar.querySelectorAll("button, a")) limit = Math.min(limit, b.getBoundingClientRect().top);
      }
      if (footer) limit = Math.min(limit, footer.getBoundingClientRect().top);
      const main = document.querySelector("main");
      if (main) {
        let last: Element | null = null;
        let bottom = -Infinity;
        for (const el of main.querySelectorAll("*")) {
          if (!visible(el) || srOnly(el)) continue;
          const isLeaf = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim() !== "") || el.matches("button, a, input, img, svg");
          if (!isLeaf) continue;
          const r = el.getBoundingClientRect();
          if (r.bottom > bottom) { bottom = r.bottom; last = el; }
        }
        if (last && bottom > limit + 1) findings.push({ check: "d", detail: `last item ends ${Math.round(bottom - limit)}px under the ${bar ? "tab bar" : "footer"}: ${label(last)}`, rect: box(last.getBoundingClientRect()) });
      }
      window.scrollTo(0, 0);
    }

    // e. An open sheet fits: inside the screen, scrolls when taller, last button reachable.
    if (dialog) {
      const r = dialog.getBoundingClientRect();
      if (r.top < -1 || r.bottom > vh + 1) findings.push({ check: "e", detail: `sheet is ${Math.round(r.height)}px tall on a ${vh}px screen and goes off it`, rect: box(r) });
      const s = getComputedStyle(dialog);
      if (dialog.scrollHeight > dialog.clientHeight + 1 && !/(auto|scroll)/.test(s.overflowY)) findings.push({ check: "e", detail: "sheet content is taller than the sheet but does not scroll" });
      const buttons = [...dialog.querySelectorAll("button, a[href]")].filter(visible);
      const lastButton = buttons[buttons.length - 1] as HTMLElement | undefined;
      if (lastButton) {
        lastButton.scrollIntoView({ block: "nearest" });
        const b = lastButton.getBoundingClientRect();
        if (b.bottom > Math.min(vh, r.bottom) + 1 || b.top < Math.max(0, r.top) - 1) findings.push({ check: "e", detail: `last button can't be reached: ${label(lastButton)}`, rect: box(b) });
        dialog.scrollTop = 0;
      }
    }
    return findings as Finding[];
  });
}

/** f. Focus each text input on a short viewport: it must be on screen and not covered. */
export async function keyboardChecks(page: Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const findings: { check: string; detail: string; rect?: { x: number; y: number; w: number; h: number } }[] = [];
    const vh = window.innerHeight;
    const inputs = [
      ...document.querySelectorAll<HTMLElement>(
        'input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="search"], input[type="datetime-local"], input:not([type]), textarea',
      ),
    ].filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden");
    for (const el of inputs) {
      el.focus();
      el.scrollIntoView({ block: "nearest" });
      const r = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || el.getAttribute("name") || "input";
      const box = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      if (r.top < -1 || r.bottom > vh + 1) {
        findings.push({ check: "f", detail: `focused "${name.trim()}" is off screen (top ${Math.round(r.top)}, bottom ${Math.round(r.bottom)}, screen ${vh})`, rect: box });
        continue;
      }
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) findings.push({ check: "f", detail: `focused "${name.trim()}" is covered by ${hit.tagName.toLowerCase()}`, rect: box });
    }
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
    return findings as Finding[];
  });
}
