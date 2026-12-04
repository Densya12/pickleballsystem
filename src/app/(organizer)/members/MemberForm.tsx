"use client";

import { useActionState, useRef } from "react";
import { Card, FormFooter, Input, RadioGroup, SaveButton } from "@/components/ui";
import { useFocusFirstError } from "@/lib/forms/useFocusFirstError";
import { useT } from "@/lib/i18n/client";
import { isNetworkError } from "@/lib/outbox/rules";
import { duesChoices, NOTES_MAX, type DuesStatus, type Member } from "@/lib/members/members";
import { LevelPicker } from "@/components/level/LevelPicker";
import { PLAYER_NAME_MAX, type Level } from "@/lib/queue/players";
import { saveMemberAction, type MemberFormState } from "./actions";

/**
 * Add or edit a member: name, level, dues, notes; one main button, kept at the bottom
 * (T7 pattern C). Field errors by their field, the first one focused; other errors above
 * Save. A save opens Members, which says "… is saved."
 */
export function MemberForm({ member }: { member: Member | null }) {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<MemberFormState, FormData>(async (previous, formData) => {
    try {
      return (await saveMemberAction(member?.id ?? null, previous, formData)) ?? previous;
    } catch (caught) {
      // A redirect (the save worked) or a real error goes on; no signal keeps what was typed.
      if (!isNetworkError(caught)) throw caught;
      const values = Object.fromEntries([...formData].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
      return { error: t.common.saveNetworkError, values };
    }
  }, {});
  const value = (field: "display_name" | "level" | "dues_status" | "notes", fallback: string) => state.values?.[field] ?? fallback;
  const errors = state.fieldErrors ?? {};
  useFocusFirstError(formRef, state, Object.keys(errors).length > 0);

  return (
    <form ref={formRef} action={formAction} noValidate className="flex flex-col gap-3">
      <Card className="flex flex-col gap-4">
        <Input
          label={t.members.name}
          name="display_name"
          required
          maxLength={PLAYER_NAME_MAX}
          autoComplete="off"
          defaultValue={value("display_name", member?.name ?? "")}
          error={errors.display_name}
        />
        <LevelPicker
          legend={t.members.level}
          name="level"
          defaultValue={value("level", member?.level ?? "unsure") as Level}
          error={errors.level}
        />
        <RadioGroup
          legend={t.members.dues}
          name="dues_status"
          look="segmented"
          options={duesChoices(t)}
          defaultValue={value("dues_status", member?.duesStatus ?? "none") as DuesStatus}
          error={errors.dues_status}
        />
        <Input
          label={t.members.notes}
          labelNote={t.common.optional}
          name="notes"
          maxLength={NOTES_MAX}
          autoComplete="off"
          placeholder={t.members.notesPlaceholder}
          defaultValue={value("notes", member?.notes ?? "")}
          error={errors.notes}
        />
      </Card>
      <FormFooter error={state.error}>
        <SaveButton pending={pending} />
      </FormFooter>
    </form>
  );
}
