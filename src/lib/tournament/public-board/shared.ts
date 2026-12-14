import type { BoardResponse, PublicBoard } from './types';

/**
 * Batch C (P1): one copy of each board per server, shared by every TV and phone it serves.
 *
 * Before, each phone's poll asked the database with that phone's version, so every change sent the
 * whole snapshot (about 64 KB on a 32-team event) from Supabase once per phone. Now the server asks
 * with the version it already holds: the database says "unchanged" (about 100 bytes) unless the board
 * really changed, and the copy answers the phones. Every request still asks the database, so
 * unpublishing takes effect on the next poll, as before, and the answer to the phone is exactly
 * what the database would have said to it.
 */
const MAX_BOARDS = 50;
type Copy = { version: number; board: PublicBoard };
export type SharedRead = { data: BoardResponse | null; source: 'cache' | 'db' };
type Read = (code: string, known: number) => Promise<BoardResponse | null>;

export class SharedBoards {
  private copies = new Map<string, Copy>();
  constructor(private read: Read, private max = MAX_BOARDS) {}

  async get(code: string, known: number): Promise<SharedRead> {
    const held = this.copies.get(code);
    const data = await this.read(code, held?.version ?? known);
    if (!data) { this.copies.delete(code); return { data: null, source: 'db' }; }
    if (data.kind === 'snapshot') {
      this.remember(code, { version: data.version, board: data.board });
      return { data: data.version === known ? { kind: 'unchanged', code: data.code, version: data.version } : data, source: 'db' };
    }
    if (held && data.version === held.version) {
      return { data: known === held.version ? data : { kind: 'snapshot', code: data.code, version: held.version, board: held.board }, source: 'cache' };
    }
    return { data, source: 'db' };
  }

  private remember(code: string, copy: Copy) {
    this.copies.delete(code);
    this.copies.set(code, copy);
    if (this.copies.size > this.max) this.copies.delete(this.copies.keys().next().value!);
  }
}
