"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionMenu, BottomSheet, Button, IconButton, Notice } from "@/components/ui";
import { MoreIcon } from "@/components/ui/icons";
import { useT } from "@/lib/i18n/client";
import { manageTournamentAction } from "./actions";

export type ManageEvent = {
  id: string;
  name: string;
  revision: number;
  phase: string;
  archived_at: string | null;
  team_count: number;
  event_date?: string | null;
};

export type ManageKind = "delete" | "archive" | "restore";

export function manageKind(event: ManageEvent): ManageKind {
  return event.archived_at ? "restore" : event.phase === "draft" ? "delete" : "archive";
}

export function TournamentActionMenu({ event, onClose, onSelect }: {
  event: ManageEvent;
  onClose: () => void;
  onSelect: (kind: ManageKind) => void;
}) {
  const m = useT().tournament.management;
  const kind = manageKind(event);
  return <ActionMenu
    open onClose={onClose} title={event.name}
    actions={[{ key: kind, label: m[kind], destructive: kind === "delete", onSelect: () => onSelect(kind) }]}
  />;
}

export function TournamentActionSheet({ event, kind, onClose, onSaved }: {
  event: ManageEvent;
  kind: ManageKind;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const d = useT().tournament;
  const m = d.management;
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const title = kind === "delete" ? m.deleteTitle : kind === "restore" ? m.restore : m.archiveTitle;
  const body = kind === "delete" ? m.deleteBody(event.name, d.count(event.team_count))
    : kind === "archive" ? m.archiveBody(event.name) : event.name;

  return <BottomSheet open onClose={onClose} title={title} subtitle={body}>
    {kind === "archive" && event.phase !== "finished" && (
      <p className="text-center font-semibold [overflow-wrap:anywhere]">{m.unfinished(event.name)}</p>
    )}
    {error && <Notice kind="error">{error}</Notice>}
    <Button fullWidth variant={kind === "delete" ? "danger-outline" : "primary"} disabled={pending} onClick={() => {
      start(async () => {
        try {
          const result = await manageTournamentAction(kind, event.id, event.revision);
          if (result.error) setError(result.error);
          else {
            onClose();
            onSaved?.();
          }
        } catch {
          setError(d.error);
        }
      });
    }}>{pending ? d.saving : m[kind]}</Button>
    <Button size="md" variant="ghost" onClick={onClose}>{d.cancel}</Button>
  </BottomSheet>;
}

/** Screen 03's toolbar menu. Event layout and navigation are unchanged in v22-4. */
export function TournamentEventMenu({ event }: { event: ManageEvent }) {
  const m = useT().tournament.management;
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [action, setAction] = useState<{ event: ManageEvent; kind: ManageKind } | null>(null);
  return <>
    <IconButton label={m.actions(event.name)} aria-haspopup="dialog" onClick={() => setMenu(true)}>
      <MoreIcon className="size-5" />
    </IconButton>
    {menu && <TournamentActionMenu event={event} onClose={() => setMenu(false)} onSelect={(kind) => setAction({ event, kind })} />}
    {action && <TournamentActionSheet {...action} onClose={() => setAction(null)} onSaved={action.kind === "delete" ? () => router.replace("/admin/tournaments") : undefined} />}
  </>;
}
