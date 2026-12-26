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

// React only logs these, and the page still draws. A test must fail.
// The same key twice: extra copies. A form inside a form: the browser drops the inner one, and
// its button reloads the page instead of saving.
const MISTAKES = ["two children with the same key", "cannot be a descendant of"];
let mistakes: string[] = [];
beforeEach(() => {
  mistakes = [];
  const original = console.error.bind(console);
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    const text = args[0];
    if (typeof text === "string" && MISTAKES.some((mistake) => text.includes(mistake))) {
      mistakes.push(args.map(String).join(" "));
    }
    original(...(args as []));
  });
});

// Vitest has no global hooks by default, so Testing Library cannot clean up by itself.
afterEach(() => {
  const nested = document.querySelectorAll("main main, form form").length;
  cleanup();
  vi.restoreAllMocks();
  expect(mistakes, "React logged a mistake in the page").toEqual([]);
  expect(nested, "a <main> or a <form> inside another one").toBe(0);
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  // The stores keep a copy in memory. It must not carry over to the next test.
  resetPinsCache();
  resetSidebarFromStorage();
});
