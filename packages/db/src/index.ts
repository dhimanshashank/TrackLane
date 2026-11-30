import type { Kysely } from "kysely";
import type { DB } from "./types.generated";

export { createDb } from "./client";
export type { DB } from "./types.generated";
export type Database = Kysely<DB>;
export { sql } from "kysely";
