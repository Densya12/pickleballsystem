import { validBoardCode, type BoardResponse, type PublicBoard } from './types';
export type BoardState = { board: PublicBoard | null; delayed: boolean; checkedAt: number | null; unavailable: boolean };
export type BoardFetch = (code: string, known: number, signal: AbortSignal) => Promise<BoardResponse | null>;
/** One request at a time. Aborted requests must settle before a reconnect request starts. */
export class BoardPoller {
  private active = false;
  private epoch = 0;
  private pending = false;
  private inFlight = false;
  private controller?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  state: BoardState;
  constructor(private code: string, initial: PublicBoard | null, private fetchBoard: BoardFetch,
    private changed: (state: BoardState) => void, private interval = 2000) {
    this.state = { board: initial, delayed: false, checkedAt: null, unavailable: !initial };
  }
  start() { if (this.active || !validBoardCode(this.code)) return; this.active = true; this.refresh(); }
  stop() { this.active = false; this.epoch++; this.pending = false; clearTimeout(this.timer); this.controller?.abort(); }
  refresh() {
    if (!this.active) return;
    clearTimeout(this.timer); this.epoch++; this.pending = true;
    this.controller?.abort();
    if (!this.inFlight) void this.run();
  }
  private async run() {
    this.inFlight = true; this.pending = false;
    const epoch = this.epoch;
    const controller = new AbortController(); this.controller = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await this.fetchBoard(this.code, this.state.board?.version ?? -1, controller.signal);
      if (!this.active || epoch !== this.epoch) return;
      if (response && (response.code !== this.code || response.version < (this.state.board?.version ?? -1))) throw new Error('stale');
      if (response?.kind === 'unchanged' && response.version !== this.state.board?.version) throw new Error('missing snapshot');
      if (response?.kind === 'snapshot' && (response.board.code !== this.code || response.board.version !== response.version)) throw new Error('invalid snapshot');
      this.state = { board: response?.kind === 'snapshot' ? response.board : response ? this.state.board : null,
        delayed: false, checkedAt: Date.now(), unavailable: !response };
      this.changed(this.state);
    } catch {
      if (this.active && epoch === this.epoch) { this.state = { ...this.state, delayed: true }; this.changed(this.state); }
    } finally {
      clearTimeout(timeout); this.inFlight = false;
      if (this.active) {
        if (this.pending) void this.run();
        else this.timer = setTimeout(() => this.refresh(), this.interval);
      }
    }
  }
}
