import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

// Sign out lives in the account menu at the foot of the sidebar.
export async function signOutFromMenu(user: UserEvent) {
  await user.click(await screen.findByRole("button", { name: /^Account:/ }));
  await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
}
