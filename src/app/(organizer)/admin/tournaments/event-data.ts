import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getT } from "@/lib/i18n/server";
import { requireTournamentAdmin } from "@/lib/tournament/admin";

export const readEventSummary = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const db = await requireTournamentAdmin();
  const { data, error } = await db.rpc("admin_tournament_list", {}, { get: true }).eq("id", id).maybeSingle();
  if (error) throw new Error((await getT()).tournament.loadError);
  if (!data) notFound();
  return data;
});
