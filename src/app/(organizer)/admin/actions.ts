"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { adminErrorMessage } from "@/lib/admin/messages";
import { requireUser } from "@/lib/auth/dal";
import { originFromHeaders } from "@/lib/http/origin";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

/**
 * D32 admin actions. Each one re-checks the user here; the database checks
 * that they are an admin (not_admin) and validates the input.
 */

export type AdminResult = { error?: string; banner?: string };
export type NewLinkResult = AdminResult & { link?: { url: string; expiresAt: string } };

export async function createInviteLinkAction(note: string): Promise<NewLinkResult> {
  await requireUser("/admin");
  const [t, supabase, headerList] = await Promise.all([getT(), createClient(), headers()]);
  const { data, error } = await supabase.rpc("admin_create_organizer_invite", { p_note: note.trim() || undefined });
  const row = data?.[0];
  if (error || !row) return { error: adminErrorMessage(error ?? {}, t) };
  refresh();
  return { link: { url: `${originFromHeaders(headerList)}/start/${row.token}`, expiresAt: row.expires_at } };
}

export async function revokeInviteLinkAction(id: string): Promise<AdminResult> {
  await requireUser("/admin");
  const [t, supabase] = await Promise.all([getT(), createClient()]);
  const { error } = await supabase.rpc("admin_revoke_organizer_invite", { p_id: id });
  if (error) return { error: adminErrorMessage(error, t) };
  refresh();
  return { banner: t.admin.revoked };
}

export async function addToAllowlistAction(email: string, note: string): Promise<AdminResult> {
  await requireUser("/admin");
  const [t, supabase] = await Promise.all([getT(), createClient()]);
  const clean = email.trim().toLowerCase();
  const { data: added, error } = await supabase.rpc("admin_add_to_allowlist", { p_email: clean, p_note: note.trim() || undefined });
  if (error) return { error: adminErrorMessage(error, t) };
  refresh();
  return { banner: added ? t.admin.addedMessage(clean) : t.admin.alreadyListed(clean) };
}

export async function removeFromAllowlistAction(email: string): Promise<AdminResult> {
  await requireUser("/admin");
  const [t, supabase] = await Promise.all([getT(), createClient()]);
  const { error } = await supabase.rpc("admin_remove_from_allowlist", { p_email: email });
  if (error) return { error: adminErrorMessage(error, t) };
  refresh();
  return { banner: t.admin.removedMessage(email) };
}
