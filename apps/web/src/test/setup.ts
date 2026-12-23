import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { resetPinsCache } from "../lib/pins";
import { resetSidebarFromStorage } from "../lib/sidebar";

// jsdom has no showModal() and close() on <dialog>. This keeps the "open" attribute in step,
// which is all that the tests need. The browser does the rest (focus trap, Escape, backdrop).
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

// findBy and waitFor give up after 1 s by default. With the API tests running at the same time
// (pnpm test runs both packages in parallel) the item page can need longer than that.
configure({ asyncUtilTimeout: 5000 });

// React only logs a duplicate key: the page still draws, with extra copies. A test must fail.
let keyWarnings: string[] = [];
beforeEach(() => {
  keyWarnings = [];
  const original = console.error.bind(console);
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("two children with the same key")) {
      keyWarnings.push(String(args[args.length - 1]));
    }
    original(...(args as []));
  });
});

// Vitest has no global hooks by default, so Testing Library cannot clean up by itself.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  expect(keyWarnings, "React drew two children with the same key").toEqual([]);
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  // The stores keep a copy in memory. It must not carry over to the next test.
  resetPinsCache();
  resetSidebarFromStorage();
});
