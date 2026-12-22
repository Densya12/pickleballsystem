import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("PageShell top bar on a laptop (fix-desk-topbar: never see-through over the title)", () => {
  type Seen = { margin: string; callback: IntersectionObserverCallback; target?: Element };
  let seen: Seen[] = [];

  function stubBrowser(laptop: boolean) {
    seen = [];
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: laptop && query.includes("1024px"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    window.matchMedia = globalThis.matchMedia;
    vi.stubGlobal("IntersectionObserver", class {
      entry: Seen;
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.entry = { callback, margin: options?.rootMargin ?? "" };
        seen.push(this.entry);
      }
      observe(target: Element) { this.entry.target = target; }
      disconnect() {}
    });
  }

  /** The rootMargin of the observer that watches the large title. */
  const titleMargin = () => seen.find((s) => s.target?.hasAttribute("data-page-title"))?.margin;

  afterEach(() => vi.unstubAllGlobals());

  it("a row with Back stays above the title and counts the title gone once it is under the (opaque) bar", () => {
    stubBrowser(true);
    const { container } = render(<PageShell top={<a href="/settings">Settings</a>} title="Club details"><p>Content</p></PageShell>);
    const bar = container.querySelector<HTMLElement>("[data-top-bar]")!;
    expect(bar.dataset.desktop).toBe("row");
    expect(bar.className).not.toContain("lg:-mb-");
    expect(titleMargin()).toBe("-52px 0px 0px 0px");
    // Scrolled: opaque on laptop, so the title is hidden under the bar, never seen through it.
    const sentinel = seen.find((s) => s.target?.hasAttribute("data-top-sentinel"))!;
    act(() => sentinel.callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(bar.className).toContain("lg:bg-page");
    expect(bar.className).toContain("border-hairline");
  });

  it("topInHeader: the row sits beside the title and the bar appears only once the title is off the screen", () => {
    stubBrowser(true);
    const { container } = render(
      <PageShell top={<span className="ml-auto">All saved</span>} topInHeader title="Courts" subtitle="1 playing"><p>Content</p></PageShell>,
    );
    const bar = container.querySelector<HTMLElement>("[data-top-bar]")!;
    expect(bar.dataset.desktop).toBe("header");
    // No room of its own: the header moves up beside it (26 px down, the title's line), clicks go through to the header.
    for (const name of ["lg:mt-6.5", "lg:-mb-[53px]", "lg:pointer-events-none", "lg:border-transparent"]) expect(bar.className).toContain(name);
    expect(bar.className).not.toContain("lg:bg-page");
    expect(bar.querySelector("[data-small-title]")!.parentElement!.className).toContain("lg:[&>:not([data-small-title])]:pointer-events-auto");
    // The header keeps room on the right for the row's actions.
    expect(screen.getByRole("heading", { level: 1 }).closest("header")!.firstElementChild!.className).toContain("lg:pr-48");
    expect(titleMargin()).toBe("-0px 0px 0px 0px");
    const title = seen.find((s) => s.target?.hasAttribute("data-page-title"))!;
    // Under the bar but still on the screen: not gone.
    act(() => title.callback([{ isIntersecting: true, boundingClientRect: { top: 10 } } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(bar.dataset.titled).toBeUndefined();
    // Off the screen: the bar is opaque, with its hairline and the small title.
    act(() => title.callback([{ isIntersecting: false, boundingClientRect: { top: -45 } } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(bar.dataset.titled).toBe("true");
    expect(bar.className).toContain("lg:bg-page");
    expect(bar.className).toContain("lg:border-hairline");
    // (The small title's room is measured from layout, which jsdom hasn't: e2e/desk-topbar.spec.ts checks it.)
  });

  it("topBelowDesktop: the row is hidden on laptop but the bar stays for the small title (no lg:hidden bar)", () => {
    stubBrowser(true);
    const { container } = render(<PageShell top={<a href="/settings">Settings</a>} topBelowDesktop title="Tournaments"><p>Content</p></PageShell>);
    const bar = container.querySelector<HTMLElement>("[data-top-bar]")!;
    expect(bar.dataset.desktop).toBe("hidden");
    expect(bar.className).not.toContain("lg:hidden");
    expect(bar.querySelector("[data-small-title]")!.parentElement!.className).toContain("lg:[&>:not([data-small-title])]:hidden");
    expect(titleMargin()).toBe("-0px 0px 0px 0px");
  });

  it("without a top row the overlay is opaque on laptop and waits until the title is off the screen", () => {
    stubBrowser(true);
    const { container } = render(<PageShell title="Settings"><p>Content</p></PageShell>);
    expect(container.querySelector('[data-top-bar="overlay"] > div')!.className).toContain("lg:bg-page");
    expect(titleMargin()).toBe("-0px 0px 0px 0px");
  });

  it("phones never change: every bar counts the title gone once it is under the 52 px bar", () => {
    stubBrowser(false);
    render(<PageShell top={<span className="ml-auto">All saved</span>} topInHeader title="Courts"><p>Content</p></PageShell>);
    expect(titleMargin()).toBe("-52px 0px 0px 0px");
  });
});
