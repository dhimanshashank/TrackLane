import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { db, send, newUser } = useTestApp("@settings.example.test");

const events = (workspaceId: string) =>
  db
    .selectFrom("events")
    .select(["action", "payload"])
    .where("workspace_id", "=", workspaceId)
    .where("action", "=", "workspace.updated")
    .execute();

const stored = (workspaceId: string) =>
  db
    .selectFrom("workspaces")
    .select(["name", "key_prefix"])
    .where("id", "=", workspaceId)
    .executeTakeFirstOrThrow();

describe("PATCH /workspaces/:workspaceId (U5)", () => {
  it("changes name and prefix, and item keys follow", async () => {
    const { token, workspaceId, itemsUrl } = await newUser();
    await send("POST", itemsUrl, token, { title: "Item" });

    const res = await send("PATCH", `/workspaces/${workspaceId}`, token, {
      name: "  Acme  ",
      key_prefix: "acm",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().workspace).toMatchObject({ name: "Acme", key_prefix: "ACM", role: "owner" });
    expect((await send("GET", `${itemsUrl}/1`, token)).json().item.key).toBe("ACM-1");
    expect(await events(workspaceId)).toMatchObject([
      {
        payload: {
          before: { name: "Test's workspace", key_prefix: "TL" },
          after: { name: "Acme", key_prefix: "ACM" },
        },
      },
    ]);
  });

  it("writes nothing when nothing changes", async () => {
    const { token, workspaceId } = await newUser();

    const res = await send("PATCH", `/workspaces/${workspaceId}`, token, { key_prefix: "TL" });

    expect(res.statusCode).toBe(200);
    expect(await events(workspaceId)).toEqual([]);
  });

  it.each([
    ["an empty body", {}],
    ["a blank name", { name: " " }],
    ["a one-letter prefix", { key_prefix: "A" }],
    ["a prefix with digits", { key_prefix: "A1" }],
    ["a long prefix", { key_prefix: "ABCDEF" }],
  ])("returns 400 for %s", async (_name, payload) => {
    const { token, workspaceId } = await newUser();

    const res = await send("PATCH", `/workspaces/${workspaceId}`, token, payload);

    expect(res.statusCode).toBe(400);
  });

  it("returns 403 to a member who isn't the owner", async () => {
    const { workspaceId } = await newUser();
    const member = await newUser();
    const memberId = (await send("GET", "/auth/me", member.token)).json().user.id;
    await db
      .insertInto("workspace_members")
      .values({ workspace_id: workspaceId, user_id: memberId, role: "member" })
      .execute();

    const res = await send("PATCH", `/workspaces/${workspaceId}`, member.token, { name: "Mine" });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("NOT_WORKSPACE_OWNER");
    expect((await stored(workspaceId)).name).toBe("Test's workspace");
  });

  it("returns 404 to a non-member", async () => {
    const { workspaceId } = await newUser();
    const stranger = await newUser();

    const res = await send("PATCH", `/workspaces/${workspaceId}`, stranger.token, { name: "X" });

    expect(res.statusCode).toBe(404);
    expect((await stored(workspaceId)).name).toBe("Test's workspace");
  });
});
