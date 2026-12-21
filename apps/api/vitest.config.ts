import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./test/test-database";

// Load the root .env so integration tests know where Postgres and Redis are.
// In CI there is no .env file; the environment provides the variables instead.
const envPath = new URL("../../.env", import.meta.url);
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

// Tests never touch the development database: they use "<name>_test" on the same server.
process.env.DATABASE_URL = testDatabaseUrl(process.env.DATABASE_URL);

export default defineConfig({ test: { globalSetup: "./test/global-setup.ts" } });
