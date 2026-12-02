'use client';
import { useEffect, useRef, useState } from 'react';
import { BoardPoller, type BoardState } from './poller';
import type { PublicBoard } from './types';
export function useBoard(code: string, initial: PublicBoard | null) {
  const [state, setState] = useState<BoardState>({ board: initial, delayed: false, checkedAt: null, unavailable: !initial });
  const current = useRef(state);
  const poller = useRef<BoardPoller | null>(null);
  useEffect(() => {
    const p = new BoardPoller(code, current.current.board, async (code, known, signal) => {
      const response = await fetch(`/t/${code}/data?known=${known}`, { signal, cache: 'no-store' });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('delayed');
      return response.json();
    }, next => { current.current = next; setState(next); });
    p.state = current.current;
    poller.current = p;
    const refresh = () => p.refresh();
    const offline = () => { const next = { ...current.current, delayed: true }; current.current = next; setState(next); };
    p.start(); window.addEventListener('online', refresh); window.addEventListener('focus', refresh); window.addEventListener('offline', offline);
    return () => { p.stop(); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); window.removeEventListener('offline', offline); };
  }, [code]);
  return { ...state, refresh: () => poller.current?.refresh() };
}
