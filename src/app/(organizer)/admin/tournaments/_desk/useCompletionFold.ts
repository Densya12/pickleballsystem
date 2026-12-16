"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const FOLD_MS = 30_000;

/** Keep a newly completed card in place until it leaves the viewport or has been idle for 30 seconds. */
export function useCompletionFold(complete: string[], enabled: boolean, cards: RefObject<Map<string, HTMLLIElement>>) {
  const signature = complete.join(",");
  const [state, setState] = useState(() => ({ signature, folded: new Set(complete) }));
  if (signature !== state.signature) {
    setState({ signature, folded: new Set(complete.filter((id) => state.folded.has(id))) });
  }
  const waiting = complete.filter((id) => !state.folded.has(id)).join(",");
  const timestamps = useRef(new Map<string, number>());
  const pointers = useRef(new Set<number>());

  useEffect(() => {
    if (!enabled) return;
    const down = (event: PointerEvent) => pointers.current.add(event.pointerId);
    const up = (event: PointerEvent) => pointers.current.delete(event.pointerId);
    const clear = () => pointers.current.clear();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("blur", clear);
      clear();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      timestamps.current.clear();
      return;
    }
    const ids = waiting ? waiting.split(",") : [];
    for (const id of timestamps.current.keys()) if (!ids.includes(id)) timestamps.current.delete(id);
    if (!ids.length) return;
    for (const id of ids) if (!timestamps.current.has(id)) timestamps.current.set(id, Date.now());

    function fold() {
      if (pointers.current.size) return;
      const now = Date.now();
      const ready: string[] = [];
      for (const id of ids) {
        const card = cards.current.get(id);
        if (card?.contains(document.activeElement) && document.activeElement?.matches(":focus-visible")) continue;
        const shell = card?.closest("[data-page-shell]");
        const top = shell?.querySelector("[data-top-bar]")?.getBoundingClientRect().bottom ?? 0;
        const bottom = shell?.querySelector(":scope > nav")?.getBoundingClientRect().top ?? window.innerHeight;
        const bounds = card?.getBoundingClientRect();
        if (!bounds || bounds.bottom <= top || bounds.top >= bottom
          || now - (timestamps.current.get(id) ?? now) >= FOLD_MS) ready.push(id);
      }
      if (ready.length) setState((current) => {
        const valid = new Set(current.signature.split(","));
        const added = ready.filter((id) => valid.has(id) && !current.folded.has(id));
        return added.length ? { ...current, folded: new Set([...current.folded, ...added]) } : current;
      });
    }

    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(fold);
    for (const id of ids) {
      const card = cards.current.get(id);
      if (card) observer?.observe(card);
    }
    const timer = window.setInterval(fold, 100);
    return () => {
      observer?.disconnect();
      window.clearInterval(timer);
    };
  }, [cards, enabled, waiting]);

  return state.folded;
}
