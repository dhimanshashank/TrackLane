import { ApiError } from "../../api/client";

// What the person is told when the demo cannot start. The wording says what happened and what
// to do next, like every other error in the app.
export function demoProblem(error: unknown): { title: string; text: string } {
  if (error instanceof ApiError) {
    if (error.code === "TOO_MANY_REQUESTS") {
      const minutes = error.retryAfter ? Math.max(1, Math.ceil(error.retryAfter / 60)) : null;
      return {
        title: "Too many demos from this network",
        text: minutes ? `Try again in about ${minutes} min.` : "Try again in a while.",
      };
    }
    if (error.code === "DEMO_BUSY") {
      return { title: "The demo is busy", text: "Try again in a few minutes." };
    }
    if (error.status === 404) {
      return { title: "The live demo is not open here", text: "You can still create an account." };
    }
    if (error.code === "NETWORK") {
      return { title: "Cannot reach the server", text: "Check your connection and try again." };
    }
  }
  return { title: "Something went wrong", text: "Try again in a moment." };
}
