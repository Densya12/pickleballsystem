import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardPoller, type BoardFetch } from './poller';
import { gameInfo, gamesWon, type PublicBoard, type PublicMatch, type BoardResponse } from './types';
const code = 'a'.repeat(32);
const board = (version: number) => ({ code, version } as PublicBoard);
const snapshot = (version: number): BoardResponse => ({ kind: 'snapshot', code, version, board: board(version) });
const tick = async () => { await vi.advanceTimersByTimeAsync(0); };
afterEach(() => vi.useRealTimers());
describe('public board polling', () => {
  it('never overlaps, even when an aborted slow request ignores its signal; reconnect discards the old result', async () => {
    vi.useFakeTimers();
    const resolvers: ((value: BoardResponse | null) => void)[] = [];
    const fetch = vi.fn<BoardFetch>(() => new Promise(resolve => resolvers.push(resolve)));
    const change = vi.fn(), p = new BoardPoller(code, board(3), fetch, change);
    p.start(); p.refresh(); p.refresh();
    expect(fetch).toHaveBeenCalledTimes(1);
    resolvers[0](snapshot(4)); await tick();
    expect(fetch).toHaveBeenCalledTimes(2); expect(change).not.toHaveBeenCalled();
    resolvers[1](snapshot(5)); await tick(); expect(p.state.board?.version).toBe(5);
    p.stop();
  });
  it('retains data on network failure and older responses; authoritative unpublishing removes it', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn<BoardFetch>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(snapshot(1)).mockResolvedValueOnce(null).mockResolvedValueOnce(snapshot(4));
    const p = new BoardPoller(code, board(3), fetch, vi.fn());
    p.start(); await tick(); expect(p.state.delayed).toBe(true); expect(p.state.board?.version).toBe(3);
    p.refresh(); await tick(); expect(p.state.board?.version).toBe(3); expect(p.state.delayed).toBe(true);
    p.refresh(); await tick(); expect(p.state.board).toBeNull(); expect(p.state.unavailable).toBe(true);
    p.refresh(); await tick(); expect(p.state.board?.version).toBe(4); expect(p.state.delayed).toBe(false); p.stop();
  });
  it('polls after completion, keeps successful-check time for unchanged responses, stops all future work', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn<BoardFetch>().mockResolvedValue({ kind: 'unchanged', code, version: 3 });
    const p = new BoardPoller(code, board(3), fetch, vi.fn()); p.start(); await tick(); const first = p.state.checkedAt;
    await vi.advanceTimersByTimeAsync(2000); expect(fetch).toHaveBeenCalledTimes(2); expect(p.state.checkedAt).toBeGreaterThan(first!);
    p.stop(); await vi.advanceTimersByTimeAsync(20000); expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('rejects cross-event responses and malformed codes without exposing another board', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn<BoardFetch>().mockResolvedValue({ ...snapshot(4), code: 'b'.repeat(32) });
    const p = new BoardPoller(code, board(3), fetch, vi.fn()); p.start(); await tick(); expect(p.state.board?.version).toBe(3); expect(p.state.delayed).toBe(true); p.stop();
    const invalid = new BoardPoller('../admin', null, fetch, vi.fn()); invalid.start(); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('a stopped lifecycle cannot replace the next lifecycle snapshot', async () => {
    vi.useFakeTimers(); let resolve!: (r: BoardResponse) => void;
    const fetch = vi.fn<BoardFetch>().mockImplementationOnce(() => new Promise(r => { resolve = r; })).mockResolvedValue(snapshot(7));
    const p = new BoardPoller(code, board(3), fetch, vi.fn()); p.start(); p.stop(); p.start();
    resolve(snapshot(4)); await tick(); expect(p.state.board?.version).toBe(7); p.stop();
  });
});
it('counts completed games under saved rules, separately from current points and administrative winner', () => {
  const m = { games: [{ a: 11, b: 9 }, { a: 12, b: 13 }, { a: 4, b: 2 }], rules: { points: 11, margin: 2, games: 2 }, winner: 'administrative-winner' } as PublicMatch;
  expect(gamesWon(m)).toEqual([1, 0]); expect(gamesWon({ ...m, rules: null })).toEqual([0, 0]);
});
it('T8: counts each game under its own target and names it', () => {
  const m = { games: [{ a: 11, b: 3 }, { a: 3, b: 11 }, { a: 15, b: 11 }], rules: { points: 11, margin: 2, games: 2, per_game: [{ game: 1, name: 'Open Doubles' }, { game: 3, name: 'Deciding game', points: 21 }] } } as PublicMatch;
  expect(gamesWon(m)).toEqual([1, 1]);
  expect(gamesWon({ ...m, games: [...m.games.slice(0, 2), { a: 21, b: 15 }] })).toEqual([2, 1]);
  // In play, the game on court doesn't count yet (it may be a Game over? game past its target).
  expect(gamesWon({ ...m, status: 'playing', games: [...m.games.slice(0, 2), { a: 23, b: 21 }] })).toEqual([1, 1]);
  expect(gameInfo(m, 1)).toEqual({ name: 'Open Doubles', to: null });
  expect(gameInfo(m, 2)).toEqual({ name: null, to: null });
  expect(gameInfo(m, 3)).toEqual({ name: 'Deciding game', to: 21 });
});
