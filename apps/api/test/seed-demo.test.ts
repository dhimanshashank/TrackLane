import { beforeAll, describe, expect, it } from "vitest";
import { seedDemo } from "../src/demo/seed-demo";
import { useTestApp } from "./helpers";

const DOMAIN = "@seed.example.test";
const { db, app, send } = useTestApp(DOMAIN);
const account = { email: `demo${DOMAIN}`, password: "demo-password-123" };

async function signIn() {
  const res = await app.inject({ method: "POST", url: "/auth/login", payload: account });
  return res.cookies[0]!.value;
}

const workspaces = async (token: string) =>
  (await send("GET", "/workspaces", token)).json().workspaces as { id: string; name: string }[];

describe("demo data", () => {
  let token: string;
  let base: string;

  beforeAll(async () => {
    // Twice: a second run must replace the data, not add to it or fail.
    await seedDemo(db, account);
    await seedDemo(db, account);
    token = await signIn();
    base = `/workspaces/${(await workspaces(token))[0]!.id}`;
  });

  it("makes one workspace for the demo account", async () => {
    expect(await workspaces(token)).toMatchObject([{ name: "Demo Studio", key_prefix: "DEMO" }]);
  });

  it("has items in every status", async () => {
    const res = await send("GET", `${base}/items/counts`, token);

    expect(res.json()).toEqual({ counts: { in_progress: 3, blocked: 1, done: 1 } });
  });

  it("puts the item to pick up at the top of the list", async () => {
    const res = await send("GET", `${base}/items?status=active`, token);

    expect(res.json().items[0]).toMatchObject({
      title: "Rate limit the public API",
      stage_progress: { done: 2, total: 4 },
      next_stage: { name: "Tests" },
      branch: { ref: "feat/rate-limits" },
      last_entry: { kind: "progress" },
    });
  });

  it("shows a second iteration with its own branch", async () => {
    const res = await send("GET", `${base}/items?limit=100`, token);
    const rows = res.json().items as { title: string }[];

    expect(rows.find((row) => row.title.startsWith("Filters"))).toMatchObject({
      current_iteration: { position: 2, type: "ui_fixes" },
      branch: { ref: "fix/filter-overlap" },
    });
  });
});
