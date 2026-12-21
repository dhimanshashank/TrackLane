import { createDb, sql } from "@tracklane/db";
import { createMigrator } from "@tracklane/db/migrator";
import { testDatabaseUrl } from "./test-database";

// Runs once before all test files: create the test database if needed, then migrate it.
export default async function setup() {
  const url = new URL(testDatabaseUrl(process.env.DATABASE_URL));
  const name = url.pathname.slice(1);

  // You can't create a database while connected to it, so connect to the built-in one.
  const serverUrl = new URL(url);
  serverUrl.pathname = "/postgres";
  const server = createDb(serverUrl.toString());
  try {
    const found = await sql`select 1 from pg_database where datname = ${name}`.execute(server);
    if (found.rows.length === 0) await sql`create database ${sql.id(name)}`.execute(server);
  } finally {
    await server.destroy();
  }

  const db = createDb(url.toString());
  try {
    const { error } = await createMigrator(db).migrateToLatest();
    if (error) throw error;
  } finally {
    await db.destroy();
  }
}
