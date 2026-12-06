import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageShell } from "./PageShell";

describe("PageShell", () => {
  it("renders the top row, a large title, content and the main button", () => {
    render(
      <PageShell top={<span>Home</span>} eyebrow="Biyernes Night" title="Courts" subtitle="Live" footer={<button type="button">Start</button>}>
        <p>Content</p>
      </PageShell>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Courts" })).toBeInTheDocument();
    expect(screen.getByText("Biyernes Night")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Content");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Start");
  });

  it("pads the content so nothing hides behind a tab bar", () => {
    render(
      <PageShell tabBar={<nav aria-label="Main menu" />}>
        <p>Content</p>
      </PageShell>,
    );
    expect(screen.getByRole("main").className).toMatch(/pb-\[calc\(7rem\+env\(safe-area-inset-bottom\)\)\]/);
    expect(screen.getByRole("navigation", { name: "Main menu" })).toBeInTheDocument();
  });
});

describe("PageShell widths (D39)", () => {
  const mainClass = (width?: "readable" | "wide" | "narrow") => {
    const { unmount } = render(
      <PageShell width={width}>
        <p>Content</p>
      </PageShell>,
    );
    const className = screen.getByRole("main").className;
    unmount();
    return className;
  };

  it("phones keep the 430 px column for every width", () => {
    for (const width of [undefined, "readable", "wide", "narrow"] as const) expect(mainClass(width)).toContain("max-w-app");
  });

  it("readable (default): 720 px on tablets, a ~640 px column (plus 32 px sides) on desktop", () => {
    expect(mainClass()).toContain("sm:max-w-[720px]");
    expect(mainClass()).toContain("lg:max-w-[704px]");
    expect(mainClass()).toContain("lg:px-8");
  });

  it("wide: lists use up to ~1200 px on desktop", () => {
    expect(mainClass("wide")).toContain("lg:max-w-[1264px]");
  });

  it("narrow: player pages stay a phone column up to 480 px", () => {
    expect(mainClass("narrow")).toContain("sm:max-w-[480px]");
    expect(mainClass("narrow")).not.toContain("lg:");
  });

  it("the tab bar's bottom padding goes on desktop (the sidebar replaces it)", () => {
    render(
      <PageShell tabBar={<nav aria-label="Main menu" />}>
        <p>Content</p>
      </PageShell>,
    );
    expect(screen.getByRole("main").className).toContain("lg:pb-10");
  });
});

describe("PageShell sticky top bar (T7 pattern B)", () => {
  it("keeps the top row in a sticky bar, with the large title as the only heading", () => {
    const { container } = render(
      <PageShell top={<a href="/settings">Settings</a>} title="Club details">
        <p>Content</p>
      </PageShell>,
    );
    const bar = container.querySelector("[data-top-bar]");
    expect(bar).not.toBeNull();
    expect(bar!.className).toContain("sticky");
    expect(bar!.className).toContain("top-0");
    expect(bar).toContainElement(screen.getByRole("link", { name: "Settings" }));
    // The small title is drawn by CSS from an attribute: no second copy of the text.
    const small = bar!.querySelector("[data-small-title]");
    expect(small).toHaveAttribute("data-small-title", "Club details");
    expect(small).toHaveAttribute("aria-hidden", "true");
    expect(small).toHaveTextContent("");
    expect(screen.getAllByText("Club details")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("no hairline and no small title before scrolling", () => {
    const { container } = render(
      <PageShell top={<span>Back</span>} title="Members">
        <p>Content</p>
      </PageShell>,
    );
    const bar = container.querySelector("[data-top-bar]")!;
    expect(bar.className).toContain("border-transparent");
    expect(bar.querySelector("[data-small-title]")!.className).toContain("opacity-0");
  });

  it("a title that isn't text needs smallTitle; without a top row the bar is an overlay that takes no space", () => {
    const { container } = render(
      <PageShell title={<span>Settings</span>} smallTitle="Settings">
        <p>Content</p>
      </PageShell>,
    );
    const bar = container.querySelector('[data-top-bar="overlay"]');
    expect(bar).not.toBeNull();
    expect(bar!.className).toContain("h-0");
    expect(bar!.querySelector("[data-small-title]")).toHaveAttribute("data-small-title", "Settings");
  });
});
