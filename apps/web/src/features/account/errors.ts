import { ApiError } from "../../api/client";

// What a person reads when a save on Settings or Profile fails.
export function saveErrorText(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "PASSWORD_REQUIRED":
        return "Enter your current password to change your email.";
      case "WRONG_PASSWORD":
        return "That password is not right.";
      case "EMAIL_TAKEN":
        return "An account with this email already exists.";
      case "NOT_WORKSPACE_OWNER":
        return "Only the owner can change the workspace.";
      case "TOO_MANY_REQUESTS":
        return error.retryAfter
          ? `Too many attempts. Try again in ${error.retryAfter} seconds.`
          : "Too many attempts. Try again in a minute.";
      case "NETWORK":
        return "Cannot reach the server. Check your connection and try again.";
      case "VALIDATION_ERROR":
        return "The server did not accept this. Check the fields and try again.";
    }
  }
  return "Something went wrong. Try again in a moment.";
}

// Which field a code belongs to, so the message sits next to it.
export function errorField(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  switch (error.code) {
    case "PASSWORD_REQUIRED":
    case "WRONG_PASSWORD":
      return "current_password";
    case "EMAIL_TAKEN":
      return "email";
  }
  return undefined;
}
