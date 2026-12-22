import { ApiError } from "../../api/client";

export type FormFeedback = {
  banner?: { title: string; text: string };
  signInLink?: boolean;
  retryAfter?: number;
  // Server field name -> message
  fieldErrors: Record<string, string>;
};

// The API's 400 body: { error: { details: { formErrors, fieldErrors: { email: ["..."] } } } }.
function readFieldErrors(details: unknown) {
  const result: Record<string, string> = {};
  if (typeof details !== "object" || details === null || !("fieldErrors" in details)) return result;

  const fieldErrors = details.fieldErrors;
  if (typeof fieldErrors !== "object" || fieldErrors === null) return result;

  for (const [name, messages] of Object.entries(fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) result[name] = "Check this field.";
  }
  return result;
}

// Turns any error from sign-in or sign-up into what the form shows.
export function toFormFeedback(error: unknown): FormFeedback {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "INVALID_CREDENTIALS":
        return {
          banner: { title: "Invalid email or password", text: "Check both and try again." },
          fieldErrors: {},
        };
      case "EMAIL_TAKEN":
        return {
          banner: { title: "An account with this email already exists", text: "" },
          signInLink: true,
          fieldErrors: {},
        };
      case "TOO_MANY_REQUESTS":
        return {
          banner: {
            title: "Too many attempts",
            text: error.retryAfter
              ? `Try again in ${error.retryAfter} seconds.`
              : "Try again in a minute.",
          },
          retryAfter: error.retryAfter,
          fieldErrors: {},
        };
      case "WORKSPACE_LIMIT_REACHED":
        return {
          banner: {
            title: "You have reached the limit",
            text: "You can own up to 10 workspaces. Use one of them, or ask us to raise it.",
          },
          fieldErrors: {},
        };
      case "VALIDATION_ERROR": {
        const fieldErrors = readFieldErrors(error.details);
        if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
        break;
      }
      case "NETWORK":
        return {
          banner: {
            title: "Cannot reach the server",
            text: "Check your connection and try again.",
          },
          fieldErrors: {},
        };
    }
  }

  return {
    banner: { title: "Something went wrong", text: "Try again in a moment." },
    fieldErrors: {},
  };
}
