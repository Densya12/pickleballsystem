import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesktopSidebar, isAddPlayersShortcut, mainItemFor, sessionItemFor } from "./DesktopSidebar";
import { SidebarProvider, SidebarSession } from "./SidebarContext";
import type { ShellData, SidebarSessionInfo } from "./types";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/app/(organizer)/settings/actions", () => ({ signOutAction: vi.fn() }));

const ID = "44444444-4444-4444-4444-444444444444";
const SHELL: ShellData = { clubName: "Pasig Paddlers", userLabel: "Kenji", role: "owner", isAdmin: false };
const LIVE: SidebarSessionInfo = { id: ID, name: "Friday Night", status: "live", queueCount: 7, paymentsBadge: 3, showPayments: true };

function renderSidebar(shell: ShellData | null = SHELL, session?: SidebarSessionInfo) {
  return render(
    <SidebarProvider>
      <DesktopSidebar shell={shell} />
      {session && <SidebarSession info={session} />}
    </SidebarProvider>,
  );
}

function setDesktop(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches, addEventListener: () => {}, removeEventListener: () => {} })));
}

beforeEach(() => {
  pathname = "/";
  setDesktop(true);
});
afterEach(() => vi.unstubAllGlobals());

describe("DesktopSidebar (D39)", () => {
  it("is desktop only: hidden below 1024 px (lg:flex), not printed", () => {
    const { container } = renderSidebar();
    const aside = container.querySelector("aside")!;
    expect(aside.className).toContain("hidden");
    expect(aside.className).toContain("lg:flex");
    expect(aside.className).toContain("w-64");
    expect(aside.className).toContain("print:hidden");
  });

  it("shows the mark, the club, Home · Members · Settings with the active one, and the organizer", () => {
    pathname = "/members/abc";
    renderSidebar();
    expect(screen.getByText("Pasig Paddlers")).toBeInTheDocument();
    const club = screen.getByRole("navigation", { name: "Main menu" });
    expect(within(club).getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
    expect(within(club).getByRole("link", { name: "Members" }).className).toContain("bg-primary");
    expect(within(club).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(within(club).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(within(club).queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.getByText("Kenji")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText("K")).toBeInTheDocument();
  });

  it("Admin under Settings only for admins", () => {
    pathname = "/admin";
    renderSidebar({ ...SHELL, isAdmin: true, role: "organizer" });
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Organizer")).toBeInTheDocument();
  });

  it("D44: a clubless admin can open tournaments without club navigation", () => {
    pathname = "/admin/tournaments/example";
    renderSidebar({ clubName: "Admin", userLabel: "Desk", role: "admin", isAdmin: true });
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(within(nav).getByRole("link", { name: "Tournaments" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
    expect(within(nav).queryByRole("link", { name: "Members" })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });

  it("no session block unless a page registers a session", () => {
    renderSidebar();
    expect(screen.queryByRole("navigation", { name: "Session" })).not.toBeInTheDocument();
  });

  it("a live session: LIVE, its name, + Add players, Courts · Queue (count) · Payments (badge) · Games & standings · Session settings", () => {
    pathname = `/s/${ID}/queue`;
    const openSettings = vi.fn();
    renderSidebar(SHELL, { ...LIVE, openSettings });
    const block = screen.getByRole("navigation", { name: "Session" });
    expect(block).toHaveTextContent("LIVE");
    expect(block).toHaveTextContent("Friday Night");
    expect(within(block).getByRole("button", { name: "Add players" }).className).toContain("bg-primary");
    expect(within(block).getByRole("link", { name: "Courts" })).toHaveAttribute("href", `/s/${ID}`);
    expect(within(block).getByRole("link", { name: "Queue · 7" })).toHaveAttribute("aria-current", "page");
    expect(within(block).getByRole("link", { name: "Payments, 3 to act on" })).toHaveAttribute("href", `/s/${ID}/payments`);
    expect(within(block).getByRole("link", { name: "Games & standings" })).toHaveAttribute("href", `/s/${ID}/games`);
    fireEvent.click(within(block).getByRole("button", { name: "Session settings" }));
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it("free sessions have no Payments; without the More contents, Session settings links to Courts", () => {
    renderSidebar(SHELL, { ...LIVE, showPayments: false, queueCount: null });
    const block = screen.getByRole("navigation", { name: "Session" });
    expect(within(block).queryByRole("link", { name: /Payments/ })).not.toBeInTheDocument();
    expect(within(block).getByRole("link", { name: "Queue" })).toBeInTheDocument();
    expect(within(block).getByRole("link", { name: "Session settings" })).toHaveAttribute("href", `/s/${ID}?settings=1`);
  });

  it("an ended session: its summary (no Add players)", () => {
    pathname = `/s/${ID}`;
    renderSidebar(SHELL, { ...LIVE, status: "ended" });
    const block = screen.getByRole("navigation", { name: "Session" });
    expect(within(block).getByRole("link", { name: "Summary" })).toHaveAttribute("aria-current", "page");
    expect(within(block).queryByRole("button", { name: "Add players" })).not.toBeInTheDocument();
  });

  it("while loading: the club items are real, the club and organizer are skeletons", () => {
    renderSidebar(null);
    expect(screen.getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(screen.queryByText("Owner")).not.toBeInTheDocument();
  });

  it("signed in with no club (no admin, no event yet): the account with its email and Sign out, never a skeleton", () => {
    pathname = "/tournaments";
    const { container } = renderSidebar({ clubName: "My tournaments", userLabel: "Joy Reyes", email: "joy@example.com", role: "account", isAdmin: false, isScorer: false });
    const user = container.querySelector("[data-sidebar-user]") as HTMLElement;
    expect(user.querySelector(".skeleton")).toBeNull();
    expect(container.querySelector("[data-desktop-sidebar] .skeleton")).toBeNull();
    expect(within(user).getByText("Joy Reyes")).toBeInTheDocument();
    expect(within(user).getByText("joy@example.com")).toBeInTheDocument();
    expect(within(user).getByRole("button", { name: "Sign out" })).toHaveAttribute("type", "submit");
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(within(nav).getByRole("link", { name: "Tournaments" })).toHaveAttribute("aria-current", "page");
    // The section is Tournaments, not Club, and Tournaments is the first item.
    expect(within(nav).getByText("Tournaments", { selector: ".section-label" })).toBeInTheDocument();
    expect(within(nav).queryByText("Club")).not.toBeInTheDocument();
    expect(within(nav).getAllByRole("link")[0]).toHaveAccessibleName("Tournaments");
    // Home, Settings and Members would only send this account to Create a club.
    expect(within(nav).queryByRole("link", { name: "Home" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Members" })).not.toBeInTheDocument();
  });

  it("an account with only an email shows it once", () => {
    const { container } = renderSidebar({ clubName: "My tournaments", userLabel: "joy@example.com", email: "joy@example.com", role: "account", isAdmin: false });
    const user = container.querySelector("[data-sidebar-user]") as HTMLElement;
    expect(within(user).getAllByText("joy@example.com")).toHaveLength(1);
  });

  it("club staff get no Sign out in the sidebar (it lives in Settings)", () => {
    renderSidebar();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("below 1024 px there is no session block at all (the tab bar has the +)", () => {
    setDesktop(false);
    renderSidebar(SHELL, LIVE);
    expect(screen.queryByRole("navigation", { name: "Session" })).not.toBeInTheDocument();
    act(() => void fireEvent.keyDown(window, { key: "n" }));
    expect(screen.queryByRole("button", { name: "Add players" })).not.toBeInTheDocument();
  });

  it("N opens Add players on desktop, with the shortcut tip", () => {

    setDesktop(true);
    renderSidebar(SHELL, LIVE);
    act(() => void fireEvent.keyDown(window, { key: "n" }));
    expect(screen.getByRole("button", { name: "Add players" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Shortcut: press N to open Add players.", { selector: "p" })).toBeInTheDocument();
  });
});

describe("Section G: groups and the collapsible rail", () => {
  afterEach(() => {
    document.documentElement.removeAttribute("data-sidebar");
    localStorage.clear();
  });
  const ADMIN: ShellData = { ...SHELL, isAdmin: true, canUseTournaments: true };

  it("brand Pilaball, groups Club and Platform admin, an icon for every item, Tournaments with Beta", () => {
    const { container } = renderSidebar(ADMIN);
    expect(container.querySelector("[data-sidebar-top]")).toHaveTextContent("Pilaball");
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(within(nav).getByText("Club", { selector: ".section-label" })).toBeInTheDocument();
    expect(within(nav).getByText("Platform admin", { selector: ".section-label" })).toBeInTheDocument();
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("data-nav-label"))).toEqual(["Home", "Members", "Settings", "Admin", "Tournaments"]);
    for (const link of links) expect(link.querySelector("svg")).not.toBeNull();
    const tournaments = within(nav).getByRole("link", { name: "Tournaments" });
    expect(tournaments).toHaveAccessibleDescription("Beta");
    expect(tournaments).toHaveAttribute("href", "/admin/tournaments");
    expect(screen.getByText("· Platform admin", { exact: false })).toBeInTheDocument();
  });

  it("an organizer who isn't a platform admin gets no Platform admin group and no Tournaments", () => {
    renderSidebar();
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(within(nav).queryByText("Platform admin")).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Tournaments" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("the sidebar item follows canUseTournaments, not the admin flag alone", () => {
    renderSidebar({ ...ADMIN, canUseTournaments: false });
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    expect(within(nav).getByRole("link", { name: "Admin" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Tournaments" })).not.toBeInTheDocument();
  });

  it("the toggle collapses and expands, says which, and is remembered", () => {
    renderSidebar(ADMIN);
    const collapse = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    expect(collapse).toHaveAttribute("aria-controls", "desktop-sidebar");
    expect(collapse.className).toContain("size-11");
    fireEvent.click(collapse);
    expect(document.documentElement).toHaveAttribute("data-sidebar", "collapsed");
    expect(localStorage.getItem("pilaball-sidebar")).toBe("collapsed");
    const expand = screen.getByRole("button", { name: "Expand sidebar" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(expand);
    expect(document.documentElement).not.toHaveAttribute("data-sidebar");
    expect(localStorage.getItem("pilaball-sidebar")).toBe("expanded");
  });

  it("Cmd/Ctrl+\\ toggles on desktop, but not while typing or on a phone", () => {
    renderSidebar(ADMIN);
    act(() => void fireEvent.keyDown(window, { key: "\\", code: "Backslash", metaKey: true }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    act(() => void fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true }));
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    const field = document.createElement("input");
    document.body.append(field);
    act(() => void fireEvent.keyDown(field, { key: "\\", code: "Backslash", metaKey: true }));
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    field.remove();
    setDesktop(false);
    act(() => void fireEvent.keyDown(window, { key: "\\", code: "Backslash", metaKey: true }));
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
  });

  it("collapsed: labels stay the accessible names; hover and keyboard focus show the label as a tooltip", () => {
    pathname = "/admin/tournaments";
    const { container } = renderSidebar(ADMIN);
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    const nav = screen.getByRole("navigation", { name: "Main menu" });
    const tournaments = within(nav).getByRole("link", { name: "Tournaments" });
    expect(tournaments).toHaveAttribute("aria-current", "page");
    expect(tournaments.className).toContain("bg-primary");
    // The label is still there (clipped and faded on the rail), so it stays the link's name.
    expect(tournaments.querySelector("[data-sidebar-label]")).toHaveTextContent("Tournaments");
    expect(tournaments.querySelector("[data-sidebar-label]")!.closest(".sidebar-fade")).not.toBeNull();
    act(() => tournaments.focus());
    const tip = container.querySelector("[data-sidebar-tip]")!;
    expect(tip).toHaveTextContent("Tournaments · Beta");
    expect(tip).toHaveAttribute("aria-hidden", "true");
    fireEvent.keyDown(tournaments, { key: "Escape" });
    expect(container.querySelector("[data-sidebar-tip]")).toBeNull();
    fireEvent.mouseOver(within(nav).getByRole("link", { name: "Members" }));
    expect(container.querySelector("[data-sidebar-tip]")).toHaveTextContent("Members");
    fireEvent.mouseLeave(container.querySelector("aside")!);
    expect(container.querySelector("[data-sidebar-tip]")).toBeNull();
    // The account: the avatar alone, with its tooltip.
    fireEvent.mouseOver(container.querySelector("[data-sidebar-user] [data-tip]")!);
    expect(container.querySelector("[data-sidebar-tip]")).toHaveTextContent("Kenji · Owner");
  });

  it("expanded: no tooltips", () => {
    const { container } = renderSidebar(ADMIN);
    act(() => screen.getByRole("link", { name: "Members" }).focus());
    expect(container.querySelector("[data-sidebar-tip]")).toBeNull();
  });

  it("one structure both ways: rows keep their icon column, words fade and never wrap, nothing switches layout", () => {
    pathname = `/s/${ID}`;
    const { container } = renderSidebar(ADMIN, LIVE);
    const aside = container.querySelector("aside")!;
    expect(aside.className).toContain("sidebar-width");
    expect(aside.className).toContain("sidebar-collapsed:w-19");
    // Only the width changes with the state: no row, block or icon has a collapsed-only layout.
    expect(aside.querySelectorAll("[class*='sidebar-collapsed:']")).toHaveLength(0);
    const rows = [...aside.querySelectorAll<HTMLElement>("a[data-nav-label], button[data-tip]")];
    expect(rows.length).toBeGreaterThanOrEqual(9);
    for (const row of rows) {
      expect(row.className, row.textContent!).toContain("ml-4");
      expect(row.className).toContain("whitespace-nowrap");
      const icon = row.querySelector("[data-sidebar-icon]")!;
      expect(icon.className).toContain("shrink-0");
      const label = row.querySelector("[data-sidebar-label]")!;
      expect(label.className).toContain("truncate");
      expect(label.className).toContain("[overflow-wrap:normal]");
      expect(label.parentElement!.className).toContain("sidebar-fade");
      expect(label.parentElement!.className).toContain("overflow-hidden");
    }
    // The toggle sits in the icon column; the groups' divider and label share one box (same height).
    expect(screen.getByRole("button", { name: "Collapse sidebar" }).className).toContain("ml-4");
    for (const group of aside.querySelectorAll("[data-sidebar-group]")) {
      expect(group.querySelector(".sidebar-fade")).not.toBeNull();
      expect(group.querySelector(".sidebar-fade-in")).not.toBeNull();
    }
    // Payments' count: one after the label, one on the icon for the rail (both aria-hidden).
    const payments = screen.getByRole("link", { name: "Payments, 3 to act on" });
    expect(payments.querySelector("[data-sidebar-icon] .sidebar-fade-in")).toHaveTextContent("3");
  });
});

describe("sidebar helpers", () => {
  it("mainItemFor", () => {
    expect(mainItemFor("/")).toBe("home");
    expect(mainItemFor("/members")).toBe("members");
    expect(mainItemFor("/members/new")).toBe("members");
    expect(mainItemFor("/settings/archived")).toBe("settings");
    expect(mainItemFor("/admin")).toBe("admin");
    expect(mainItemFor(`/s/${ID}`)).toBeNull();
    expect(mainItemFor("/membersx")).toBeNull();
  });

  it("sessionItemFor", () => {
    expect(sessionItemFor(`/s/${ID}`, ID)).toBe("courts");
    expect(sessionItemFor(`/s/${ID}/queue`, ID)).toBe("queue");
    expect(sessionItemFor(`/s/${ID}/payments`, ID)).toBe("payments");
    expect(sessionItemFor(`/s/${ID}/games`, ID)).toBe("games");
    expect(sessionItemFor(`/s/${ID}/walk-in`, ID)).toBeNull();
    expect(sessionItemFor("/s/other", ID)).toBeNull();
  });

  it("isAddPlayersShortcut: N or n, no modifiers, not repeated, not while typing", () => {
    const button = document.createElement("button");
    const input = document.createElement("input");
    const area = document.createElement("textarea");
    const base = { metaKey: false, ctrlKey: false, altKey: false, repeat: false, target: button };
    expect(isAddPlayersShortcut({ ...base, key: "n" })).toBe(true);
    expect(isAddPlayersShortcut({ ...base, key: "N" })).toBe(true);
    expect(isAddPlayersShortcut({ ...base, key: "m" })).toBe(false);
    expect(isAddPlayersShortcut({ ...base, key: "n", metaKey: true })).toBe(false);
    expect(isAddPlayersShortcut({ ...base, key: "n", ctrlKey: true })).toBe(false);
    expect(isAddPlayersShortcut({ ...base, key: "n", repeat: true })).toBe(false);
    expect(isAddPlayersShortcut({ ...base, key: "n", target: input })).toBe(false);
    expect(isAddPlayersShortcut({ ...base, key: "n", target: area })).toBe(false);
  });
});
