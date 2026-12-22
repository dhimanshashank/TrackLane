import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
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

// Vitest has no global hooks by default, so Testing Library cannot clean up by itself.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  // The stores keep a copy in memory. It must not carry over to the next test.
  resetPinsCache();
  resetSidebarFromStorage();
});
