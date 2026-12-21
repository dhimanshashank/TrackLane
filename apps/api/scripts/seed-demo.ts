import { createDb } from "@tracklane/db";
import { seedDemo } from "../src/demo/seed-demo";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const email = process.env.DEMO_EMAIL ?? "demo@tracklane.example";
const password = process.env.DEMO_PASSWORD;
if (!password) throw new Error("DEMO_PASSWORD is not set: choose a password for the demo account");

const db = createDb(url);
try {
  const { workspace } = await seedDemo(db, { email, password });
  console.log(`Demo data is ready. Sign in as ${email} to see "${workspace.name}".`);
} finally {
  await db.destroy();
}
