import "server-only";
import { getAuthUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { isError } from "@/lib/tournament/errors";

/** Parsing and template routes use the same database-enforced admin/draft boundary as saving. */
export async function uploadAccess(id: string, revision?: number): Promise<Response | null> {
  const t = await getT();
  if (!await getAuthUser()) return Response.json({error:t.rosterUpload.forbidden},{status:401});
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return Response.json({error:t.tournament.notFound},{status:404});
  const db = await createClient();
  const {data,error} = await db.rpc("admin_get_tournament_state",{p_id:id});
  if (error) { const forbidden = isError(error.message, "not_admin"); return Response.json({error:forbidden ? t.rosterUpload.forbidden : t.tournament.loadError},{status:forbidden ? 403 : 500}); }
  const state = data?.[0];
  if (!state) return Response.json({error:t.tournament.notFound},{status:404});
  if (state.status !== "draft") return Response.json({error:t.tournament.locked},{status:409});
  if (revision !== undefined && revision !== state.revision) return Response.json({error:t.tournament.stale},{status:409});
  return null;
}
