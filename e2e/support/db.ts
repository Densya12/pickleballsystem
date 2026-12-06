import { execFileSync } from "node:child_process";

/**
 * D31 (invite-only pilot): e2e organizers who create clubs must be on the
 * allowlist, which only the database owner can edit. The tests add their own
 * generated example.com addresses to the LOCAL stack's database through its
 * container (`npx supabase start`), as the owner of Pilaball does in the SQL
 * editor. Nothing here can reach a cloud project.
 */
const CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_PickleBallSystem";
const TEST_EMAIL = /^[a-z0-9._+-]+@example\.com$/i;

function sql(statement: string): void {
  execFileSync("docker", ["exec", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", statement], {
    stdio: ["ignore", "ignore", "pipe"],
  });
}

function checked(email: string): string {
  if (!TEST_EMAIL.test(email)) throw new Error(`Only generated example.com test addresses can be allowlisted (got ${email})`);
  return email.toLowerCase();
}

/** Adds a test organizer to private.organizer_allowlist (local database). */
export function allowlistOrganizer(email: string): void {
  sql(`insert into private.organizer_allowlist (email, note) values ('${checked(email)}', 'e2e') on conflict (email) do nothing`);
}

/** Removes a test organizer from the allowlist (their clubs stay). */
export function removeFromAllowlist(email: string): void {
  sql(`delete from private.organizer_allowlist where email = '${checked(email)}'`);
}

/** D32: makes a test organizer a platform admin (local database), as the owner does once in the SQL editor. */
export function makePlatformAdmin(email: string): void {
  sql(`insert into private.platform_admins (email) values ('${checked(email)}') on conflict (email) do nothing`);
}

/** Emulate the full_name claim supplied by Google, on a dummy account only. */
export function setTestAccountName(email: string, name: string): void {
  const value = name.replaceAll("'", "''");
  sql(`update auth.users set raw_user_meta_data = raw_user_meta_data || jsonb_build_object('full_name', '${value}') where email = '${checked(email)}'`);
}
