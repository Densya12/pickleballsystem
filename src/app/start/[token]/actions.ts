"use server";

import { redirect } from "next/navigation";
import { statusFromAcceptError, type StartStatus } from "@/lib/admin/messages";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export type ContinueState = { status?: Exclude<StartStatus, "valid"> };

/**
 * D32 "Continue": adds the signed-in email to the organizer allowlist and uses
 * up the link, then the create form. Already allowed: the link is left unused
 * and /club/new sends them on (the form, or Home if they have a club).
 */
export async function acceptOrganizerInviteAction(token: string): Promise<ContinueState> {
  await requireUser(`/start/${encodeURIComponent(token)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_organizer_invite", { p_token: token });
  // Used, expired or revoked since the page opened: show that screen instead.
  if (error) return { status: statusFromAcceptError(error.message) };
  redirect("/club/new");
}
