import { describe, expect, it } from "vitest";
import { en, fil } from "@/lib/i18n/dictionary";
import { adminErrorMessage, asStartStatus, startScreen, statusFromAcceptError } from "./messages";

describe("D32: organizer invite link screens (English and Taglish)", () => {
  it.each([
    ["valid", "You're invited to run a club on Pilaball", "Continue to set up your club. It takes a minute."],
    ["already_allowed", "You already have access", "You can create your club or open it from Home."],
    ["used", "This link was already used", "Each invite link works once."],
    ["expired", "This link has expired", "Invite links work for 7 days."],
    ["revoked", "This link was turned off", "The person who sent it turned it off."],
    ["invalid", "This link doesn't work", "It may be incomplete. Check that you copied the whole link."],
  ] as const)("%s", (status, title, body) => {
    expect(startScreen(status, en)).toEqual({ title, body });
  });

  it("Taglish", () => {
    expect(startScreen("valid", fil).title).toBe("Inimbitahan kang magpatakbo ng club sa Pilaball");
    expect(startScreen("used", fil).title).toBe("Nagamit na ang link na ito");
    expect(startScreen("already_allowed", fil).title).toBe("May access ka na");
    expect(fil.start.askNewLink).toBe("Humingi ng bagong link sa nagpadala.");
  });

  it("never says who used a link", () => {
    for (const status of ["used", "expired", "revoked", "invalid"] as const) {
      const { title, body } = startScreen(status, en);
      expect(`${title} ${body}`).not.toMatch(/@|by /);
    }
  });

  it("unknown statuses are invalid; accept errors become the matching screen", () => {
    expect(asStartStatus("valid")).toBe("valid");
    expect(asStartStatus("surprise")).toBe("invalid");
    expect(asStartStatus(null)).toBe("invalid");
    expect(statusFromAcceptError("invite_used")).toBe("used");
    expect(statusFromAcceptError("invite_expired")).toBe("expired");
    expect(statusFromAcceptError("invite_revoked")).toBe("revoked");
    expect(statusFromAcceptError("invite_invalid")).toBe("invalid");
    expect(statusFromAcceptError("not_organizer_account")).toBe("invalid");
  });
});

describe("D32: admin messages", () => {
  it.each([
    ["invalid_email", en.admin.invalidEmail],
    ["invalid_note", en.admin.invalidNote],
    ["not_admin", en.admin.notAdmin],
    ["invite_used", en.admin.alreadyUsed],
    ["invite_invalid", en.admin.linkNotFound],
    ["fetch failed", en.common.genericError],
  ])("%s", (message, expected) => expect(adminErrorMessage({ message }, en)).toBe(expected));

  it("the admin page's words in both languages", () => {
    expect(en.admin.statusUsed("person@example.com")).toBe("Used by person@example.com");
    expect(fil.admin.statusUsed("person@example.com")).toBe("Ginamit ni person@example.com");
    expect([en.admin.statusUnused, en.admin.statusExpired, en.admin.statusRevoked]).toEqual(["Unused", "Expired", "Revoked"]);
    expect(en.admin.removeWarning).toBe("They won't be able to create new clubs. Clubs they already have stay as they are.");
    expect(fil.admin.removeWarning).toBe("Hindi na siya makakagawa ng bagong club. Mananatili ang mga club na mayroon na siya.");
    expect(en.admin.addedMessage("a@example.com")).toBe("a@example.com can now create a club.");
  });
});
