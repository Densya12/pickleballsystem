import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";

describe("Button", () => {
  it("renders a <button> with type=button by default", () => {
    render(<Button>Join queue</Button>);
    const button = screen.getByRole("button", { name: "Join queue" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
  });

  it("renders a link when href is given", () => {
    render(<Button href="/design-system">View</Button>);
    const link = screen.getByRole("link", { name: "View" });
    expect(link).toHaveAttribute("href", "/design-system");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("supports the disabled state", () => {
    render(<Button disabled>Full</Button>);
    expect(screen.getByRole("button", { name: "Full" })).toBeDisabled();
  });

  it("main button: ink, 52px (D19), by default", () => {
    render(<Button fullWidth>Start session</Button>);
    expect(screen.getByRole("button", { name: "Start session" })).toHaveClass("bg-primary", "min-h-[52px]", "w-full");
  });

  it("lime pill for the key row action, 40px", () => {
    render(
      <Button variant="lime" size="pill">
        Done
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Done" })).toHaveClass("bg-accent", "min-h-10", "rounded-button");
  });

  it("v22: every size is a capsule, and no label is kept on one line by force (it wraps instead of leaving the screen)", () => {
    render(
      <>
        <Button fullWidth>Send final result</Button>
        <Button size="md">Choose another match</Button>
        <Button size="sm">Call</Button>
      </>,
    );
    const main = screen.getByRole("button", { name: "Send final result" });
    const md = screen.getByRole("button", { name: "Choose another match" });
    const sm = screen.getByRole("button", { name: "Call" });
    for (const el of [main, md, sm]) expect(el).toHaveClass("rounded-button");
    for (const el of [main, md, sm]) expect(el).not.toHaveClass("whitespace-nowrap");
    expect(main).toHaveClass("text-headline");
    expect(sm).toHaveClass("text-subhead");
  });

  it("36px buttons keep a 44px touch area", () => {
    render(
      <Button variant="outline" size="sm">
        Cash
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Cash" })).toHaveClass("touch-target", "min-h-9");
  });

  it("40px pills (+ Walk-in, Done, Call next, Need N more) keep a 44×44 touch area without growing (QA-11)", () => {
    render(
      <>
        <Button variant="lime" size="pill">
          Call next 4
        </Button>
        <Button href="/s/1/walk-in" size="pill">
          + Walk-in
        </Button>
      </>,
    );
    for (const el of [screen.getByRole("button", { name: "Call next 4" }), screen.getByRole("link", { name: "+ Walk-in" })]) {
      expect(el).toHaveClass("touch-target", "min-h-10");
      expect(el.className).not.toMatch(/min-h-11|h-11/);
    }
  });
});
