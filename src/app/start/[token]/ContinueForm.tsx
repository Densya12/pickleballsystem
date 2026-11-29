"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { acceptOrganizerInviteAction, type ContinueState } from "./actions";
import { StartStatusScreen } from "./StartStatusScreen";

/** "Continue" on a valid link. If the link stopped working meanwhile, its screen replaces the button. */
export function ContinueForm({ token }: { token: string }) {
  const t = useT();
  const [state, formAction, pending] = useActionState<ContinueState, FormData>(() => acceptOrganizerInviteAction(token), {});
  if (state.status) return <StartStatusScreen status={state.status} withTitle />;
  return (
    <form action={formAction}>
      <Button type="submit" size="lg" fullWidth disabled={pending}>
        {pending ? t.start.continuing : t.start.continue}
      </Button>
    </form>
  );
}
