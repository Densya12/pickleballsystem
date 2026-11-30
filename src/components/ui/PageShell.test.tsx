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

describe("PageShell widths (D38)", () => {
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
