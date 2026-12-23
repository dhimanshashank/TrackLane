import type { User } from "../api/auth";

// The API gives every demo visitor an account on this domain. It is a reserved name (.invalid
// can never be a real address), so no real person has it. Keep it equal to SANDBOX_DOMAIN in
// apps/api/src/modules/demo/sandbox.ts.
export const SANDBOX_DOMAIN = "@sandbox.tracklane.invalid";

export function isDemoUser(user: Pick<User, "email"> | null | undefined) {
  return !!user && user.email.toLowerCase().endsWith(SANDBOX_DOMAIN);
}
