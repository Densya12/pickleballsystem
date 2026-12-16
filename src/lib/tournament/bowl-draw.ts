import { poolSizes, validDrawConfig, type Pool } from "./draw";

export type DrawOrder = "pool" | "rotation";
type Placement = { slots: (string | null)[]; cursor: number | null };
export type BowlDraw = Placement & {
  pools: number;
  qualifiers: number;
  order: DrawOrder;
  history: Placement[];
  mode: "bowl" | "random";
  lastPlacement?: { index: number; at: number };
};

export function drawPlaces(sizes: number[]) {
  return sizes.flatMap((size, pool) => Array.from({ length: size }, (_, slot) => ({ pool, slot })));
}

function nextEmpty(slots: Placement["slots"], sizes: number[], order: DrawOrder, after?: number) {
  const places = drawPlaces(sizes).map((place, index) => ({ ...place, index }));
  if (order === "rotation") places.sort((a, b) => a.slot - b.slot || a.pool - b.pool);
  const start = after === undefined ? 0 : places.findIndex(({ index }) => index === after) + 1;
  return [...places.slice(start), ...places.slice(0, start)].find(({ index }) => slots[index] === null)?.index ?? null;
}

export function startDraw(count: number, pools: number, qualifiers: number, random?: Pool[]): BowlDraw {
  return {
    pools, qualifiers, order: "pool", history: [],
    slots: random ? random.flatMap((pool) => pool.team_ids) : Array<string | null>(count).fill(null),
    cursor: random ? null : 0,
    mode: random ? "random" : "bowl",
  };
}

export function changeOrder(draw: BowlDraw, order: DrawOrder): BowlDraw {
  return { ...draw, order, cursor: nextEmpty(draw.slots, poolSizes(draw.slots.length, draw.pools), order) };
}

function record(draw: BowlDraw, slots: Placement["slots"], cursor: Placement["cursor"]): BowlDraw {
  return { ...draw, slots, cursor, lastPlacement: undefined, history: [...draw.history.slice(-63), { slots: draw.slots, cursor: draw.cursor }] };
}

export function placeTeam(draw: BowlDraw, team: string, at?: number): BowlDraw {
  if (draw.cursor === null || draw.slots[draw.cursor] !== null || draw.slots.includes(team)) return draw;
  const slots = [...draw.slots];
  slots[draw.cursor] = team;
  return {
    ...record(draw, slots, nextEmpty(slots, poolSizes(slots.length, draw.pools), draw.order, draw.cursor)),
    lastPlacement: at === undefined ? undefined : { index: draw.cursor, at },
  };
}

export function returnTeam(draw: BowlDraw, index: number): BowlDraw {
  if (!draw.slots[index]) return draw;
  const slots = [...draw.slots];
  slots[index] = null;
  return record(draw, slots, index);
}

export function swapPlaces(draw: BowlDraw, first: number, second: number): BowlDraw {
  if (first === second || !draw.slots[first] || !draw.slots[second]) return draw;
  const slots = [...draw.slots];
  [slots[first], slots[second]] = [slots[second], slots[first]];
  return record(draw, slots, draw.cursor);
}

export function undoDraw(draw: BowlDraw): BowlDraw {
  const previous = draw.history.at(-1);
  return previous ? { ...draw, ...previous, lastPlacement: undefined, history: draw.history.slice(0, -1) } : draw;
}

export function drawStorageKey(id: string) {
  return `pilaball:bowl-draw:${id}`;
}

type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readDrawSnapshot(key: string, storage: StorageAccess) {
  try { return storage.getItem(key); } catch { return null; }
}

export function saveDrawSnapshot(key: string, revision: number, draw: BowlDraw | null, storage: StorageAccess) {
  try {
    if (draw) storage.setItem(key, JSON.stringify({ revision, draw }));
    else storage.removeItem(key);
    return true;
  } catch { return false; }
}

export function resumeDraw(raw: string | null, revision: number, ids: string[]): BowlDraw | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    const draw = saved?.draw as BowlDraw | undefined;
    if (!draw || saved.revision !== revision || !validDrawConfig(ids.length, draw.pools, draw.qualifiers)
      || (draw.mode !== "bowl" && draw.mode !== "random") || (draw.order !== "pool" && draw.order !== "rotation")
      || !Array.isArray(draw.history) || draw.history.length > 64) return null;

    const roster = new Set(ids);
    const validPlacement = (placement: Placement | null) => {
      if (!Array.isArray(placement?.slots) || placement.slots.length !== ids.length) return false;
      const placed = placement.slots.filter((id) => id !== null);
      return new Set(placed).size === placed.length && placed.every((id) => roster.has(id))
        && (placement.cursor === null ? placed.length === ids.length
          : Number.isInteger(placement.cursor) && placement.slots[placement.cursor] === null);
    };
    if (!validPlacement(draw) || !draw.history.every(validPlacement)) return null;
    const latest = draw.lastPlacement;
    if (latest && (!Number.isInteger(latest.index) || !draw.slots[latest.index] || !Number.isFinite(latest.at))) return null;
    return draw;
  } catch { return null; }
}
