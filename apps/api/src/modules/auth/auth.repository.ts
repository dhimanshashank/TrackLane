import type { Insertable } from "kysely";
import type { Database, DB } from "@tracklane/db";

type NewUser = Insertable<DB["users"]>;
type NewSession = Insertable<DB["sessions"]>;

const PUBLIC_USER_COLUMNS = ["id", "email", "first_name", "last_name"] as const;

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
