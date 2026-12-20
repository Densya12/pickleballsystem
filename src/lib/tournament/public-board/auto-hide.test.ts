import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTROLS_FIRST_MS, CONTROLS_IDLE_MS, createAutoHide } from "./auto-hide";

/** TP2 (TV polish): the TV's controls show for 8 s, come back on any activity, hide 5 s after the last one, never while held. */
describe("createAutoHide (TP2)", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const make = () => {
    const changes: boolean[] = [];
    const auto = createAutoHide((shown) => changes.push(shown));
    return { auto, changes };
  };

  it("shown when the page opens, hidden after 8 s", () => {
    const { auto, changes } = make();
    expect([CONTROLS_FIRST_MS, CONTROLS_IDLE_MS]).toEqual([8_000, 5_000]);
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(7_999);
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(1);
    expect(auto.shown).toBe(false);
    expect(changes).toEqual([false]);
  });

  it("activity shows them again; they hide 5 s after the last activity", () => {
    const { auto, changes } = make();
    vi.advanceTimersByTime(8_000);
    auto.activity();
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(4_000);
    auto.activity(); // more activity restarts the 5 s
    vi.advanceTimersByTime(4_999);
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(1);
    expect(auto.shown).toBe(false);
    expect(changes).toEqual([false, true, false]);
  });

  it("activity during the first 8 s shortens nothing it shouldn't: 5 s from the last activity", () => {
    const { auto } = make();
    vi.advanceTimersByTime(1_000);
    auto.activity();
    vi.advanceTimersByTime(4_999);
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(1);
    expect(auto.shown).toBe(false);
  });

  it("stays while focus is inside (or a pointer is over them, or the fullscreen error shows); hides 5 s after the last hold goes", () => {
    const { auto } = make();
    auto.hold("focus", true);
    vi.advanceTimersByTime(60_000);
    expect(auto.shown).toBe(true);
    auto.hold("pointer", true);
    auto.hold("focus", false);
    vi.advanceTimersByTime(60_000);
    expect(auto.shown).toBe(true);
    auto.hold("pointer", false);
    vi.advanceTimersByTime(4_999);
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(1);
    expect(auto.shown).toBe(false);
    // A hold that arrives while hidden shows them (the fullscreen error).
    auto.hold("error", true);
    expect(auto.shown).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(auto.shown).toBe(true);
  });

  it("activity while held never starts the timer; turning a hold off twice changes nothing", () => {
    const { auto } = make();
    auto.hold("focus", true);
    auto.activity();
    vi.advanceTimersByTime(60_000);
    expect(auto.shown).toBe(true);
    auto.hold("focus", false);
    auto.hold("focus", false);
    vi.advanceTimersByTime(5_000);
    expect(auto.shown).toBe(false);
  });

  it("dispose stops the timer", () => {
    const { auto, changes } = make();
    auto.dispose();
    vi.advanceTimersByTime(60_000);
    expect(changes).toEqual([]);
  });
});
