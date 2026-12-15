import { describe, expect, it } from "vitest";
import { errorCode, errorText, isError } from "./errors";

describe("error codes (T1, TUX-01)", () => {
  const table = { rules_required: "scoring", advancement_rules_required: "knockout rules" };

  it("matches the whole code, never a part of it", () => {
    expect(errorText("advancement_rules_required", table, "?")).toBe("knockout rules");
    expect(errorText("rules_required", table, "?")).toBe("scoring");
    expect(errorText("not_rules_required_at_all", table, "?")).toBe("?");
  });

  it("ignores surrounding spaces and falls back for unknown or empty errors", () => {
    expect(errorCode("  tournament_stale \n")).toBe("tournament_stale");
    expect(errorText(undefined, table, "?")).toBe("?");
    expect(errorText("JWT expired", table, "?")).toBe("?");
  });

  it("doesn't treat object keys like toString as codes", () => {
    expect(errorText("toString", table, "?")).toBe("?");
    expect(errorText("constructor", table, "?")).toBe("?");
  });

  it("isError compares exactly", () => {
    expect(isError("tournament_stale", "tournament_stale")).toBe(true);
    expect(isError("tournament_stale_extra", "tournament_stale")).toBe(false);
    expect(isError("tournament_not_draft", "not_draft")).toBe(false);
  });
});
