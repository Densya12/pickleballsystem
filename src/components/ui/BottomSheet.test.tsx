import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BottomSheet } from "./BottomSheet";

// jsdom has no showModal; this checks the responsive classes (the switch is CSS).
describe("BottomSheet (D39: sheet on phones and tablets, centered dialog on desktop)", () => {
  function sheet() {
    const { container } = render(
      <BottomSheet open onClose={() => {}} title="Add players">
        <p>Body</p>
      </BottomSheet>,
    );
    return container.querySelector("dialog")!;
  }

  it("phones: a full-width sheet from the bottom, as before", () => {
    const classes = sheet().className.split(/\s+/);
    for (const c of ["fixed", "inset-x-0", "top-auto", "bottom-0", "max-w-app", "rounded-t-[24px]", "backdrop:bg-scrim"]) expect(classes).toContain(c);
  });

  it("tablets: still a bottom sheet, capped at 560 px", () => {
    expect(sheet().className.split(/\s+/)).toContain("sm:max-w-[560px]");
  });

  it("desktop: centered (inset 0 + auto margins), fully rounded, scrolls when tall; no drag handle", () => {
    const dialog = sheet();
    const classes = dialog.className.split(/\s+/);
    for (const c of ["lg:inset-0", "lg:m-auto", "lg:h-fit", "lg:rounded-[24px]", "lg:overflow-y-auto"]) expect(classes).toContain(c);
    expect(dialog.querySelector("span[aria-hidden='true']")?.className).toContain("lg:hidden");
  });
});
