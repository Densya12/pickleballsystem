import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import type { DeskState } from "@/lib/tournament/desk";
import { requireTournamentAdmin } from "@/lib/tournament/admin";
import { DeskProvider } from "../../_desk/DeskContext";
import { DeskSidebar } from "../../_desk/DeskFrame";
import { DeskSkeleton } from "../../_desk/DeskSkeleton";

/*
 * T7 (D46, PD-1): the live desk's tabs (Courts, Arrivals, Standings, Setup)
 * and Setup's forms share one desk: loaded once here, then refreshed every
 * 2 seconds by DeskProvider while you move between them.
 */
export default function DeskLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  return <Suspense fallback={<DeskSkeleton />}><Desk params={params}>{children}</Desk></Suspense>;
}

async function Desk({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const [{ id }, db] = await Promise.all([params, requireTournamentAdmin()]);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [user, { data, error }, summary] = await Promise.all([
    requireUser(`/admin/tournaments/${id}/desk`),
    db.rpc("tournament_desk_state", { p_id: id }),
    db.rpc("admin_tournament_list", {}, { get: true }).eq("id", id).maybeSingle(),
  ]);
  if (error || !data || summary.error || !summary.data) notFound();
  return (
    <DeskProvider initial={data as unknown as DeskState} userId={user.id} management={summary.data}>
      <DeskSidebar />
      {children}
    </DeskProvider>
  );
}
