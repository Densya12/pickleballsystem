import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Sidebar motion: the timing lives in one place, globals.css. A CSS transition uses the timing of the
// state it moves to, so the expand values sit on :root and the collapse values on the collapsed state.
const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

/** The custom properties of the first rule whose selector is exactly `selector` (outside @media). */
function tokens(selector: string, source = css): Record<string, string> {
  const at = source.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  const body = source.slice(source.indexOf("{", at) + 1, source.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--sidebar-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

describe("sidebar motion tokens", () => {
  it("expand: width 220 ms with a fast start and soft landing; labels fade in over 120 ms from 80 ms; the content moves at the end", () => {
    expect(tokens(":root")).toEqual({
      "--sidebar-width-duration": "220ms",
      "--sidebar-width-easing": "cubic-bezier(0.05, 0.7, 0.1, 1)",
      "--sidebar-label-duration": "120ms",
      "--sidebar-label-delay": "80ms",
      "--sidebar-push-delay": "220ms",
    });
  });

  it("collapse: labels fade out in 80 ms at once; width 180 ms, accelerating; the content moves at the start", () => {
    expect(tokens(':root[data-sidebar="collapsed"]')).toEqual({
      "--sidebar-width-duration": "180ms",
      "--sidebar-width-easing": "cubic-bezier(0.3, 0, 0.8, 0.15)",
      "--sidebar-label-duration": "80ms",
      "--sidebar-label-delay": "0ms",
      "--sidebar-push-delay": "0ms",
    });
  });

  it("reduced motion: every duration and delay is zero, both ways", () => {
    const media = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  :root,"));
    const block = media.slice(0, media.indexOf("}\n}") + 3);
    expect(block).toContain(':root[data-sidebar="collapsed"]');
    const values = [...block.matchAll(/(--sidebar-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]);
    expect(Object.fromEntries(values)).toEqual({
      "--sidebar-width-duration": "0ms",
      "--sidebar-label-duration": "0ms",
      "--sidebar-label-delay": "0ms",
      "--sidebar-push-delay": "0ms",
    });
  });

  it("the utilities use the tokens: width, the words' fade, and a one-step push (no per-frame padding)", () => {
    const utility = (name: string) => {
      const at = css.indexOf(`@utility ${name} {`);
      expect(at, name).toBeGreaterThanOrEqual(0);
      return css.slice(at, css.indexOf("\n}", at));
    };
    expect(utility("sidebar-width")).toContain("transition: width var(--sidebar-width-duration) var(--sidebar-width-easing)");
    expect(utility("sidebar-fade")).toContain("opacity var(--sidebar-label-duration) linear var(--sidebar-label-delay)");
    expect(utility("sidebar-fade-in")).toContain("opacity var(--sidebar-label-duration) linear var(--sidebar-label-delay)");
    expect(utility("sidebar-hide")).toContain("visibility: hidden");
    const push = utility("sidebar-push");
    expect(push).toContain("transition-duration: 0s");
    expect(push).toContain("transition-delay: var(--sidebar-push-delay)");
  });

  it("the content wrapper uses the one-step push, never an animated padding or a transform", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/(organizer)/layout.tsx"), "utf8");
    const wrapper = layout.match(/data-sidebar-content="" className="([^"]+)"/)![1];
    expect(wrapper).toContain("sidebar-push");
    expect(wrapper).not.toMatch(/transition-\[padding\]|duration-|transform|translate/);
  });
});
