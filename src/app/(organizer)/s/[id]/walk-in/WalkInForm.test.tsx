import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const send = vi.fn();
vi.mock("../_lib/outbox-send", () => ({ sendOrganizerAction: (...args: unknown[]) => send(...args) }));
const addWalkIn = vi.fn();
vi.mock("../_lib/walk-in-actions", () => ({ addWalkInAction: (...args: unknown[]) => addWalkIn(...args) }));

import { loadOutbox } from "@/lib/outbox/store";
import { WalkInForm } from "./WalkInForm";

const GCASH = { method: "gcash" as const, otherName: null, accountName: "Juan", accountNumber: "09171234567", cashAccepted: true };

const MEMBERS = [
  { id: "m1", name: "Ana Reyes", level: "4", duesStatus: "paid", notes: null },
  { id: "m2", name: "Ben Cruz", level: "2", duesStatus: "none", notes: null },
];

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });
}

beforeEach(() => {
  window.localStorage.clear();
  setOnline(true);
  for (const fn of Object.values(router)) fn.mockReset();
  send.mockReset().mockResolvedValue({});
  addWalkIn.mockReset().mockResolvedValue({ playerId: "p1" });
});
afterEach(() => setOnline(true));

describe("WalkInForm", () => {
  it("has no payment choice picked when there is a fee", () => {
    render(<WalkInForm sessionId="s1" fee={150} payTo={GCASH} />);
    expect(screen.getByRole("group", { name: "Payment · ₱150" })).toBeInTheDocument();
    for (const name of ["Paid cash", "GCash", "Pay later"]) {
      expect(screen.getByRole("radio", { name: new RegExp(`^${name}`) })).not.toBeChecked();
    }
  });

  it("won't add the walk-in until a payment choice is picked", async () => {
    render(<WalkInForm sessionId="s1" fee={150} payTo={GCASH} />);
    await userEvent.type(screen.getByLabelText("Name"), "Tito Boy");
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));

    expect(screen.getByRole("group", { name: "Payment · ₱150" })).toHaveAccessibleDescription("Choose how they'll pay.");
    expect(addWalkIn).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("radio", { name: "Paid cash" }));
    expect(screen.queryByText("Choose how they'll pay.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(addWalkIn).toHaveBeenCalledTimes(1);
    const [sessionId, request] = addWalkIn.mock.calls[0];
    expect(sessionId).toBe("s1");
    expect(request).toMatchObject({ display_name: "Tito Boy", level: "unsure", payment: "cash_received", memberId: null });
    expect(request.clientId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("GCash needs a valid reference before submitting", async () => {
    render(<WalkInForm sessionId="s1" fee={150} payTo={GCASH} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ana");
    await userEvent.click(screen.getByRole("radio", { name: /^GCash/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(screen.getByText(/That reference doesn't look right/)).toBeInTheDocument();
    expect(addWalkIn).not.toHaveBeenCalled();
  });

  it("Maya without cash: the choice says Maya, there is no cash choice, and nothing says GCash", () => {
    const { container } = render(<WalkInForm sessionId="s1" fee={150} payTo={{ ...GCASH, method: "maya", cashAccepted: false }} />);
    expect(screen.getByRole("radio", { name: /^Maya/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^Paid cash/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Pay later/ })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/gcash/i);
  });

  it("a free session has no payment step", async () => {
    render(<WalkInForm sessionId="s1" fee={0} payTo={GCASH} />);
    expect(screen.queryByRole("group", { name: /Payment/ })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Name"), "Libre Lito");
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(addWalkIn).toHaveBeenCalledTimes(1);
  });

  it("From members: fills name and level, and links the member", async () => {
    render(<WalkInForm sessionId="s1" fee={0} payTo={GCASH} members={MEMBERS} />);
    await userEvent.type(screen.getByLabelText("From members"), "rey");
    await userEvent.click(screen.getByRole("button", { name: /Ana Reyes/ }));
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Ana Reyes");
    expect(screen.getByRole("radio", { name: "Level 4" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(addWalkIn.mock.calls[0][1]).toMatchObject({ display_name: "Ana Reyes", level: "4", memberId: "m1" });
  });

  it("shows the server's field errors", async () => {
    addWalkIn.mockResolvedValue({ fieldErrors: { display_name: "Too short." } });
    render(<WalkInForm sessionId="s1" fee={0} payTo={GCASH} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ab");
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(await screen.findByText("Too short.")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("keeps the offline form and retries the same draft after reconnect", async () => {
    setOnline(false);
    render(<WalkInForm sessionId="s1" fee={150} payTo={GCASH} />);
    await userEvent.type(screen.getByLabelText("Name"), "Tito Boy");
    await userEvent.click(screen.getByRole("radio", { name: "Pay later" }));
    const submit = screen.getByRole("button", { name: "Add to queue" });
    await userEvent.click(submit);
    expect(screen.getByText("You're offline. The player wasn't added yet. Try again when you have signal.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Tito Boy");
    expect(screen.getByRole("radio", { name: "Pay later" })).toBeChecked();
    expect(addWalkIn).not.toHaveBeenCalled();
    expect(loadOutbox("s1")).toHaveLength(0);
    expect(router.replace).not.toHaveBeenCalled();

    setOnline(true);
    await userEvent.click(submit);
    expect(router.replace).toHaveBeenCalledWith("/s/s1/queue?added=p1");
  });

  it("retains the retry key when the connection drops before the response", async () => {
    addWalkIn.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<WalkInForm sessionId="s1" fee={0} payTo={GCASH} />);
    await userEvent.type(screen.getByLabelText("Name"), "Lito");
    const submit = screen.getByRole("button", { name: "Add to queue" });
    await userEvent.click(submit);
    expect(await screen.findByText("Couldn't confirm that the player was added. Try again when you have signal.")).toBeInTheDocument();
    expect(loadOutbox("s1")).toHaveLength(0);
    expect(router.replace).not.toHaveBeenCalled();
    await userEvent.click(submit);
    expect(addWalkIn.mock.calls[1][1].clientId).toBe(addWalkIn.mock.calls[0][1].clientId);
    expect(router.replace).toHaveBeenCalledWith("/s/s1/queue?added=p1");
  });

  it("QA-05: a name already in line is a warning the organizer can override", async () => {
    render(<WalkInForm sessionId="s1" fee={0} payTo={GCASH} inLine={["Mark Santos"]} />);
    await userEvent.type(screen.getByLabelText("Name"), "  mark  santos");
    await userEvent.click(screen.getByRole("button", { name: "Add to queue" }));
    expect(screen.getByText("mark santos is already in line. Add a last initial, or tap Add anyway.")).toBeInTheDocument();
    expect(addWalkIn).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Add anyway" }));
    expect(addWalkIn).toHaveBeenCalledTimes(1);
  });
});
