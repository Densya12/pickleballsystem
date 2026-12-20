/**
 * TP2 (TV polish): the TV's controls hide themselves. They show for CONTROLS_FIRST_MS after the page
 * opens, come back on any activity (a pointer, a touch, the wheel, any key on a keyboard or remote)
 * and hide again CONTROLS_IDLE_MS after the last one. While a hold is on (keyboard focus inside the
 * controls, a pointer over them, the fullscreen error showing) they never hide. Plain timers, no
 * React: Board.tsx wires it to the page and tests drive it with fake timers (auto-hide.test.ts).
 * This replaces the old rule "the controls are always there" (v22 §6).
 */
export const CONTROLS_FIRST_MS = 8_000;
export const CONTROLS_IDLE_MS = 5_000;

export type HoldReason = 'focus' | 'pointer' | 'error';

export type AutoHide = {
  /** Activity anywhere: show the controls and restart the idle timer. */
  activity(): void;
  /** Turn a reason to keep the controls on screen on or off; when the last one goes, the idle timer starts. */
  hold(reason: HoldReason, on: boolean): void;
  dispose(): void;
  readonly shown: boolean;
};

export function createAutoHide(onChange: (shown: boolean) => void, { first = CONTROLS_FIRST_MS, idle = CONTROLS_IDLE_MS } = {}): AutoHide {
  let shown = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const holds = new Set<HoldReason>();
  const set = (next: boolean) => { if (next !== shown) { shown = next; onChange(next); } };
  const stop = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const start = (ms: number) => { stop(); if (!holds.size) timer = setTimeout(() => { timer = null; if (!holds.size) set(false); }, ms); };
  start(first);
  return {
    activity() { set(true); start(idle); },
    hold(reason, on) {
      if (on === holds.has(reason)) return;
      if (on) { holds.add(reason); stop(); set(true); return; }
      holds.delete(reason);
      if (!holds.size) start(idle);
    },
    dispose: stop,
    get shown() { return shown; },
  };
}
