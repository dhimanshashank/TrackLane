import { randomBytes, randomUUID } from "node:crypto";
import type { Database } from "@tracklane/db";
import { seedDemo } from "../../demo/seed-demo";
import { HttpError } from "../../lib/errors";
import * as authService from "../auth/auth.service";

// One visitor, one private copy of the demo data. Nothing a visitor does reaches anybody else.
export const SANDBOX_DOMAIN = "@sandbox.tracklane.invalid";
export const SANDBOX_LIFETIME_HOURS = 24;
// Seeding writes about 100 rows. The cap keeps a flood of visitors from filling the database.
export const MAX_SANDBOXES = 100;

const LIKE_SANDBOX = `sandbox-%${SANDBOX_DOMAIN}`;

export async function countSandboxes(db: Database) {
  const row = await db
    .selectFrom("users")
    .select((eb) => eb.cast<number>(eb.fn.countAll(), "integer").as("n"))
    .where("email", "like", LIKE_SANDBOX)
    .executeTakeFirstOrThrow();
  return row.n;
}

export async function createSandbox(
  db: Database,
  meta: authService.SessionMeta,
  limit: number = MAX_SANDBOXES,
) {
  if ((await countSandboxes(db)) >= limit) {
    throw new HttpError(503, "DEMO_BUSY", "The demo is busy. Try again in a few minutes.");
  }

  const email = `sandbox-${randomUUID()}${SANDBOX_DOMAIN}`;
  // Nobody needs this password: the visitor gets a session, and the account is deleted in a day.
  const password = randomBytes(24).toString("base64url");

  const { workspace } = await seedDemo(db, { email, password });
  const { user, token } = await authService.login(
    db,
    { email, password, stay_signed_in: false },
    meta,
  );

  return { user, workspace, token };
}

// Removes sandboxes older than the lifetime. Workspaces first: their creator column has no
// cascade, and deleting a workspace takes its items, rounds, entries and events with it.
export async function deleteExpiredSandboxes(db: Database, now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - SANDBOX_LIFETIME_HOURS * 60 * 60 * 1000);

  return db.transaction().execute(async (trx) => {
    const old = trx
      .selectFrom("users")
      .select("id")
      .where("email", "like", LIKE_SANDBOX)
      .where("created_at", "<", cutoff);

    await trx.deleteFrom("workspaces").where("created_by", "in", old).execute();
    const result = await trx
      .deleteFrom("users")
      .where("email", "like", LIKE_SANDBOX)
      .where("created_at", "<", cutoff)
      .executeTakeFirstOrThrow();
    return Number(result.numDeletedRows);
  });
}
