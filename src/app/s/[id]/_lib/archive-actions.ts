"use server";

import { refresh } from "next/cache";
import { sessionErrorMessage } from "@/lib/session/messages";
import { createClient } from "@/lib/supabase/server";
import { authorizeSession } from "./authorize";
import type { SessionActionResult } from "./session-actions";

/**
 * D35: archive an ended session (Home › Past, the summary page) or restore it.
 * Re-checks the user and that they can see the session; the RPCs check staff,
 * organizer accounts and that the session has ended.
 */
export async function archiveSessionAction(sessionId: string): Promise<SessionActionResult> {
  return change("archive_session", sessionId);
}

export async function unarchiveSessionAction(sessionId: string): Promise<SessionActionResult> {
  return change("unarchive_session", sessionId);
}

async function change(rpc: "archive_session" | "unarchive_session", sessionId: string): Promise<SessionActionResult> {
  const { t, error: denied } = await authorizeSession(sessionId);
  if (denied) return { error: denied };

  const supabase = await createClient();
  const { error } = await supabase.rpc(rpc, { p_session_id: sessionId });
  if (error) return { error: sessionErrorMessage(error, t) };

  refresh();
  return {};
}
