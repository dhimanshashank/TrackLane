import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tips } from "./Tips";

const tip = () => document.getElementById("tip")!;
const shown = () => (tip().dataset.open ? tip().textContent : null);
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const over = (element: Element, pointerType = "mouse") =>
  fireEvent(element, new PointerEvent("pointerover", { bubbles: true, pointerType }));

function setup() {
  render(
    <>
      <button data-tip="Keep this item in the sidebar">
        <i data-testid="inside">Pin</i>
      </button>
      <button aria-label="Mark as blocked" data-tip="Mark as blocked" />
      <button>Plain</button>
      <Tips />
    </>,
  );
  return screen.getByRole("button", { name: "Pin" });
}

describe("the tooltip", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("waits for a pointer that stays, and goes away with it", () => {
    const pin = setup();
    over(screen.getByTestId("inside"));
    wait(300);
    expect(shown()).toBeNull();
    wait(200);
    expect(shown()).toBe("Keep this item in the sidebar");
    expect(pin.getAttribute("aria-describedby")).toBe("tip");

    over(screen.getByText("Plain"));
    expect(shown()).toBeNull();
    expect(pin.hasAttribute("aria-describedby")).toBe(false);
  });

  it("does not wait a second time on the next control", () => {
    setup();
    over(screen.getByTestId("inside"));
    wait(500);
    over(screen.getByRole("button", { name: "Mark as blocked" }));
    wait(1);
    expect(shown()).toBe("Mark as blocked");
  });

  it("does not repeat the name of a button to a screen reader", () => {
    setup();
    const block = screen.getByRole("button", { name: "Mark as blocked" });
    over(block);
    wait(500);
    expect(shown()).toBe("Mark as blocked");
    expect(block.hasAttribute("aria-describedby")).toBe(false);
  });

  it("shows at once for the keyboard, and Escape closes it", () => {
    const pin = setup();
    act(() => pin.focus());
    expect(shown()).toBe("Keep this item in the sidebar");
    fireEvent.keyDown(pin, { key: "Escape" });
    expect(shown()).toBeNull();
  });

  it("stays away after a press and for touch", () => {
    const pin = setup();
    over(pin);
    fireEvent.pointerDown(pin);
    wait(1000);
    expect(shown()).toBeNull();
    over(screen.getByText("Plain"));
    over(pin, "touch");
    wait(1000);
    expect(shown()).toBeNull();
  });
});
