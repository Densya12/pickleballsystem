import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { chipLabels, MiniCourt } from "./MiniCourt";

const four = [
  { id: "1", name: "Dino Reyes" },
  { id: "2", name: "Carlo Mendoza" },
  { id: "3", name: "Bong Santos" },
  { id: "4", name: "Fe Castillo", notReady: true },
];

describe("MiniCourt", () => {
  it("doubles: four chips in call order (1 top-left, 2 bottom-left, 3 top-right, 4 bottom-right)", () => {
    const { container } = render(<MiniCourt format="doubles" players={four} />);
    const chips = [...container.querySelectorAll("[data-chip]")] as HTMLElement[];
    expect(chips.map((c) => c.textContent)).toEqual(["Dino", "Carlo", "Bong", "Fe"]);
    expect(chips.map((c) => [c.style.left, c.style.top])).toEqual([
      ["17%", "25%"],
      ["17%", "75%"],
      ["83%", "25%"],
      ["83%", "75%"],
    ]);
    expect(chips[3]).toHaveAttribute("data-chip", "not-ready");
  });

  it("singles: one chip per side, centered", () => {
    const { container } = render(<MiniCourt format="singles" players={[{ id: "a", name: "Hector" }, { id: "b", name: "Ivy", highlight: true }]} />);
    const chips = [...container.querySelectorAll("[data-chip]")] as HTMLElement[];
    expect(chips).toHaveLength(2);
    expect(chips.map((c) => c.style.top)).toEqual(["50%", "50%"]);
    expect(chips[1]).toHaveAttribute("data-chip", "me");
  });

  it("draws the court (surface, kitchens, net) and is decorative", () => {
    const { container } = render(<MiniCourt format="doubles" players={[]} />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    // Colors are CSS variables (globals.css), re-lit in the dark theme (D34).
    expect(container.querySelector<SVGRectElement>('rect[width="440"]')?.style.fill).toBe("var(--court-green)");
    expect(container.querySelector<SVGRectElement>('rect[x="150"][width="140"]')?.style.fill).toBe("var(--court-kitchen)");
    expect(container.querySelector('path[d="M220 0V200"]')).toHaveAttribute("stroke-width", "5");
    expect(container.querySelectorAll("[data-chip]")).toHaveLength(0);
  });

  it('tone="tv" (the TV board only) draws from the TV\'s own variables, with even 2 px lines and a 4 px net', () => {
    const { container } = render(<MiniCourt format="singles" players={[]} fill tone="tv" />);
    const tv = container.querySelector('[data-tone="tv"]')!;
    expect(tv).not.toBeNull();
    expect(tv.querySelector<SVGRectElement>('rect[width="440"]')?.style.fill).toBe("var(--tv-court-fill)");
    expect(tv.querySelector<SVGRectElement>('rect[x="150"][width="140"]')?.style.fill).toBe("var(--tv-court-kitchen)");
    expect(tv.querySelector<SVGRectElement>('rect[x="6"]')?.style.stroke).toBe("var(--tv-court-outline)");
    expect(tv.querySelector<SVGPathElement>('path[d="M150 6V194M290 6V194"]')?.style.stroke).toBe("var(--tv-court-kitchen-line)");
    expect(tv.querySelector<SVGPathElement>('path[d="M6 100H150M290 100H434"]')?.style.stroke).toBe("var(--tv-court-service-line)");
    const net = tv.querySelector<SVGPathElement>('path[d="M220 0V200"]')!;
    expect(net.style.stroke).toBe("var(--tv-court-net)");
    expect(net).toHaveAttribute("stroke-width", "4");
    for (const line of tv.querySelectorAll("rect[x='6'], path")) expect(line).toHaveAttribute("vector-effect", "non-scaling-stroke");
    // Open play's court never uses the TV's variables.
    const { container: plain } = render(<MiniCourt format="singles" players={[]} fill />);
    expect(plain.querySelector('[data-tone="tv"]')).toBeNull();
    expect(plain.innerHTML).not.toContain("--tv-");
  });

  it("chip labels are first names, unless two clash", () => {
    expect(chipLabels(["Ana Lopez", "Ana Reyes", "Ben Cruz"])).toEqual(["Ana Lopez", "Ana Reyes", "Ben"]);
  });
});
