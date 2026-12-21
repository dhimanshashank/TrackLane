import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FileMigrationProvider, Migrator } from "kysely/migration";
import type { Kysely } from "kysely";

// One definition of where the migrations are, for the migrate command and for the tests.
export function createMigrator(db: Kysely<any>) {
  return new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(import.meta.dirname, "../migrations"),
      import: (filePath) => import(pathToFileURL(filePath).href),
    }),
  });
}
