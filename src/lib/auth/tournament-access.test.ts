import { describe, expect, it } from "vitest";
import { canUseTournaments } from "./tournament-access";

describe("canUseTournaments (section G)", () => {
  it("is today's rule: platform admins only", () => {
    expect(canUseTournaments({ isAdmin: true })).toBe(true);
    expect(canUseTournaments({ isAdmin: false })).toBe(false);
  });
});
