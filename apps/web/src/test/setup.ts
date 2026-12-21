import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Vitest has no global hooks by default, so Testing Library cannot clean up by itself.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
