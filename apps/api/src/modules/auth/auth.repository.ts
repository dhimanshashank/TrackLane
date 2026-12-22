import type { Insertable, Selectable, UpdateObject } from "kysely";
import { sql, type Database, type DB } from "@tracklane/db";

type NewUser = Insertable<DB["users"]>;
type NewSession = Insertable<DB["sessions"]>;

const PUBLIC_USER_COLUMNS = ["id", "email", "first_name", "last_name"] as const;

export type PublicUser = Pick<Selectable<DB["users"]>, (typeof PUBLIC_USER_COLUMNS)[number]>;

export async function insertUser(db: Database, values: NewUser) {
  return db
    .insertInto("users")
    .values(values)
    .returning(PUBLIC_USER_COLUMNS)
    .executeTakeFirstOrThrow();
}

export async function findUserByEmail(db: Database, email: string) {
  return db
    .selectFrom("users")
    .select([...PUBLIC_USER_COLUMNS, "password_hash"])
    .where("email", "=", email)
    .executeTakeFirst();
}

export async function insertSession(db: Database, values: NewSession) {
  return db.insertInto("sessions").values(values).execute();
}

export async function deleteSessionsByTokenHash(db: Database, tokenHash: string) {
  return db.deleteFrom("sessions").where("token_hash", "=", tokenHash).execute();
}

export async function findSessionUser(db: Database, tokenHash: string) {
  return db
    .selectFrom("sessions")
    .innerJoin("users", "users.id", "sessions.user_id")
    .select(["users.id", "users.email", "users.first_name", "users.last_name"])
    .where("sessions.token_hash", "=", tokenHash)
    .where("sessions.expires_at", ">", new Date())
    .executeTakeFirst();
}

export async function deleteExpiredSessions(db: Database) {
  const result = await db
    .deleteFrom("sessions")
    .where("expires_at", "<=", new Date())
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

export async function findUserWithPasswordById(db: Database, userId: string) {
  return db
    .selectFrom("users")
    .select([...PUBLIC_USER_COLUMNS, "password_hash"])
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
}

export async function updateUser(db: Database, userId: string, changes: UpdateObject<DB, "users">) {
  return db
    .updateTable("users")
    .set({ ...changes, updated_at: sql<Date>`now()` })
    .where("id", "=", userId)
    .returning(PUBLIC_USER_COLUMNS)
    .executeTakeFirstOrThrow();
}

// Sessions that can still be used, newest first. The token hash never leaves the database.
export async function listLiveSessions(db: Database, userId: string) {
  return db
    .selectFrom("sessions")
    .select(["id", "token_hash", "user_agent", "ip", "created_at", "last_seen_at", "expires_at"])
    .where("user_id", "=", userId)
    .where("expires_at", ">", new Date())
    .orderBy("created_at", "desc")
    .execute();
}

// Every session of the user except the one with this token hash.
export async function deleteOtherSessions(db: Database, userId: string, keepTokenHash: string) {
  const result = await db
    .deleteFrom("sessions")
    .where("user_id", "=", userId)
    .where("token_hash", "!=", keepTokenHash)
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}
