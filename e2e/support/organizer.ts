import { expect, type Page } from "@playwright/test";
import { allowlistOrganizer } from "./db";

/**
 * Signed-in e2e flows use the local Supabase stack (`npx supabase start`).
 * Sign-in goes through the real magic-link flow: the link is read from the
 * local Mailpit inbox, so no service-role key or test-only route is needed.
 */
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function magicLinkFor(email: string): Promise<string> {
  const query = encodeURIComponent(`to:"${email}"`);
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}&limit=1`);
        const { messages } = (await search.json()) as { messages: { ID: string }[] };
        if (!messages?.length) return undefined;
        const message = await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`);
        const { HTML } = (await message.json()) as { HTML: string };
        link = /href="([^"]*token_hash=[^"]*)"/.exec(HTML)?.[1]?.replaceAll("&amp;", "&");
        return link;
      },
      { message: `magic link email for ${email} (is the local stack running?)`, timeout: 15_000 },
    )
    .toBeTruthy();
  return link!;
}

/**
 * Signs in a new organizer with an email magic link. Ends on /club/new: the
 * form when the email is allowlisted (D31), otherwise the invite-only screen.
 */
export async function signInNewOrganizer(page: Page, email: string): Promise<void> {
  await signInWithEmail(page, email);
  await expect(page).toHaveURL(/\/club\/new$/);
}

/** The magic-link sign-in itself; ends wherever the app sends the user (Home for staff). */
export async function signInWithEmail(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  // D22: Google is the main action; email is one tap away.
  await page.getByRole("button", { name: "Use email instead" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText(email, { exact: true })).toBeVisible();

  await page.goto(await magicLinkFor(email));
}

/**
 * Opens a private link signed out (e.g. /start/<token>): the app sends them to
 * Sign in with ?next=, and the email link brings them back to it.
 */
export async function signInFrom(page: Page, path: string, email: string): Promise<void> {
  await page.goto(path);
  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
  expect(new URL(page.url()).searchParams.get("next")).toBe(path);
  await page.getByRole("button", { name: "Use email instead" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.goto(await magicLinkFor(email));
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
}

/** New organizer (allowlisted, D31) with a new club. Ends on Home. Returns the email. */
export async function signInWithNewClub(page: Page, prefix: string, clubName: string): Promise<string> {
  const email = uniqueEmail(prefix);
  allowlistOrganizer(email);
  await signInNewOrganizer(page, email);
  await page.getByLabel("Club name").fill(clubName);
  await page.getByRole("button", { name: "Create club" }).click();
  await expectHomeClub(page, clubName);
  return email;
}

/** The greeting is the heading; the club name is the signed-in Home subtitle. */
export async function expectHomeClub(page: Page, clubName: string, timeout?: number): Promise<void> {
  await expect(page).toHaveURL(/\/$/, { timeout });
  await expect(page.locator("[data-home-club]")).toHaveText(clubName, { timeout });
}
