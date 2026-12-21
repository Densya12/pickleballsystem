"use server";

import { refresh } from "next/cache";
import { queueErrorMessage } from "@/lib/queue/messages";
import { createClient } from "@/lib/supabase/server";
import { authorizeSession } from "./authorize";
import type { QueueActionResult } from "./queue-actions";

export type OpenPlayTarget = {
  playerId: string;
  courtId?: string;
  gameId?: string;
  lineup?: string[];
  queuePos?: number;
};

export async function suggestReplacementAction(sessionId: string, target: OpenPlayTarget) {
  const { t, error: denied } = await authorizeSession(sessionId);
  if (denied) return { error: denied };
  const db = await createClient();
  const { data, error } = await db.rpc("suggest_open_play_replacement", {
    p_session_id: sessionId,
    p_player_id: target.playerId,
    p_court_id: target.courtId,
    p_game_id: target.gameId,
  });
  return error ? { error: queueErrorMessage(error, t) } : { playerId: data };
}

export async function openPlayControlAction(
  sessionId: string,
  operationId: string,
  kind: "not_here" | "replace",
  target: OpenPlayTarget,
  replacement?: { id: string; queuePos?: number },
  confirmed = false,
): Promise<QueueActionResult> {
  const { t, error: denied } = await authorizeSession(sessionId);
  if (denied) return { error: denied };
  const db = await createClient();
  const { data, error } = await db.rpc("open_play_control", {
    p_session_id: sessionId,
    p_operation_id: operationId,
    p_kind: kind,
    p_player_id: target.playerId,
    p_court_id: target.courtId,
    p_game_id: target.gameId,
    p_lineup: target.lineup,
    p_queue_pos: target.queuePos,
    p_replacement_id: replacement?.id,
    p_replacement_pos: replacement?.queuePos,
    p_confirmed: confirmed,
  });
  if (error) {
    refresh();
    return { error: queueErrorMessage(error, t), code: error.message };
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.outgoing !== "string") {
    return { error: t.live.unexpected };
  }

  refresh();
  if (data.duplicate === true) return {};
  const court = typeof data.court === "string" ? data.court : "";
  const incoming = typeof data.incoming === "string" ? data.incoming : "";
  const banner = kind === "not_here"
    ? data.cancelled === true
      ? t.live.op1Cancelled(data.outgoing, court)
      : t.live.op1Absent(data.outgoing, incoming, court)
    : t.live.op1Replaced(data.outgoing, incoming);
  return { banner, undo: { banner: t.live.op1Undone, operationId } };
}
