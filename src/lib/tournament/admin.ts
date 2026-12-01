import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

/** D44: no club membership required. Every caller still uses a checked database RPC. */
export async function requireTournamentAdmin() {
  await requireUser("/admin/tournaments");
  const db = await createClient();
  const { data, error } = await db.rpc("is_platform_admin");
  if (error || data !== true) notFound();
  return db;
}
