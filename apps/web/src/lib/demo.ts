import type { User } from "../api/auth";

// The API gives every demo visitor an account on this domain. It is a reserved name (.invalid
// can never be a real address), so no real person has it. Keep it equal to SANDBOX_DOMAIN in
// apps/api/src/modules/demo/sandbox.ts.
export const SANDBOX_DOMAIN = "@sandbox.tracklane.invalid";

// Shown in the place of the address, which is made up and says nothing to the visitor.
export const DEMO_ACCOUNT = "Demo workspace · Expires in 24h";

export function accountLine(user: Pick<User, "email">) {
  return isDemoUser(user) ? DEMO_ACCOUNT : user.email;
}

export function isDemoUser(user: Pick<User, "email"> | null | undefined) {
  return !!user && user.email.toLowerCase().endsWith(SANDBOX_DOMAIN);
}
