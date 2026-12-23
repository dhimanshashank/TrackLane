import { ApiError } from "../../api/client";

// What a person reads when a write on the item screen fails. The API says "iteration"; the
// screens say "round".
export function writeErrorText(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "NO_OPEN_ITERATION":
        return "This item has no open round. Start a new round first.";
      case "ITERATION_CLOSED":
        return "This round is closed, so it cannot change.";
      case "ALREADY_EXISTS":
        return "This reference is already on the round.";
      case "NOT_ENTRY_AUTHOR":
        return "Only the author can edit this entry.";
      case "ENTRY_NOT_FOUND":
        return "This entry does not exist any more.";
      case "WORK_ITEM_NOT_FOUND":
        return "This item does not exist any more.";
      case "NETWORK":
        return "Cannot reach the server. Check your connection and try again.";
      case "TOO_MANY_REQUESTS":
        return "Too many requests. Try again in a minute.";
      case "VALIDATION_ERROR":
        return "The server did not accept this. Check the text and try again.";
    }
  }
  return "Something went wrong. Try again in a moment.";
}
