import type { Dictionary } from "@/lib/i18n/dictionary";

/** D32: what an organizer invite link can be when someone opens it. */
export type StartStatus = "valid" | "used" | "expired" | "revoked" | "invalid" | "already_allowed";

const STATUSES: readonly StartStatus[] = ["valid", "used", "expired", "revoked", "invalid", "already_allowed"];

export function asStartStatus(value: unknown): StartStatus {
  return STATUSES.includes(value as StartStatus) ? (value as StartStatus) : "invalid";
}

/** The screen's title and body for a status (never who used the link). */
export function startScreen(status: StartStatus, t: Dictionary): { title: string; body: string } {
  switch (status) {
    case "valid":
      return { title: t.start.validTitle, body: t.start.validBody };
    case "already_allowed":
      return { title: t.start.alreadyTitle, body: t.start.alreadyBody };
    case "used":
      return { title: t.start.usedTitle, body: t.start.usedBody };
    case "expired":
      return { title: t.start.expiredTitle, body: t.start.expiredBody };
    case "revoked":
      return { title: t.start.revokedTitle, body: t.start.revokedBody };
    default:
      return { title: t.start.invalidTitle, body: t.start.invalidBody };
  }
}

/** accept_organizer_invite's errors, as the status to show instead (e.g. used between preview and Continue). */
export function statusFromAcceptError(message: string | undefined): Exclude<StartStatus, "valid"> {
  switch (message) {
    case "invite_used":
      return "used";
    case "invite_expired":
      return "expired";
    case "invite_revoked":
      return "revoked";
    default:
      return "invalid";
  }
}

/** Errors from the admin RPCs, in the device's language. */
export function adminErrorMessage(error: { message?: string }, t: Dictionary): string {
  switch (error.message) {
    case "invalid_email":
      return t.admin.invalidEmail;
    case "invalid_note":
      return t.admin.invalidNote;
    case "not_admin":
      return t.admin.notAdmin;
    case "invite_used":
      return t.admin.alreadyUsed;
    case "invite_invalid":
      return t.admin.linkNotFound;
  }
  return t.common.genericError;
}
