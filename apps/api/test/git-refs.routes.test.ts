import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { db, send, newUser, newUserWithItem, laterEvents } = useTestApp("@gitrefs.example.test");

const MR = { kind: "merge_request", repo: "tracklane/web", ref: "12" };

async function newUserWithMr() {
  const user = await newUserWithItem();
  const res = await send("POST", `${user.itemUrl}/git-refs`, user.token, MR);
  const gitRef = res.json().git_ref;
  return { ...user, gitRef, refUrl: `${user.itemUrl}/git-refs/${gitRef.id}` };
}

const storedRefs = (itemId: string) =>
  db.selectFrom("git_refs").selectAll().where("work_item_id", "=", itemId).execute();

describe("POST /items/:number/git-refs (U29)", () => {
  it("attaches a commit to the open iteration and writes an event", async () => {
    const { token, itemUrl, itemId, iterationId } = await newUserWithItem();

    const res = await send("POST", `${itemUrl}/git-refs`, token, {
      kind: "commit",
      repo: "tracklane/web",
      ref: "  ABC1234  ",
      title: "Add the login form",
    });

    expect(res.statusCode).toBe(201);
    const gitRef = res.json().git_ref;
    expect(gitRef).toMatchObject({ kind: "commit", ref: "abc1234", mr_state: null });
    expect(await laterEvents(itemId)).toEqual([
      {
        action: "git_ref.added",
        iteration_id: iterationId,
        payload: {
          git_ref_id: gitRef.id,
          after: { kind: "commit", repo: "tracklane/web", ref: "abc1234" },
        },
      },
    ]);
  });

  it("starts a merge request as open", async () => {
    const { gitRef } = await newUserWithMr();

    expect(gitRef).toMatchObject({ kind: "merge_request", ref: "12", mr_state: "open" });
  });

  it("returns 409 for the same ref twice in one iteration", async () => {
    const { token, itemUrl, itemId } = await newUserWithMr();

    const res = await send("POST", `${itemUrl}/git-refs`, token, MR);

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("ALREADY_EXISTS");
    expect(await laterEvents(itemId)).toHaveLength(1);
  });

  it.each([
    ["a commit ref that isn't a SHA", { kind: "commit", repo: "a/b", ref: "main" }],
    ["a merge request ref that isn't a number", { kind: "merge_request", repo: "a/b", ref: "x" }],
    ["a state on a branch", { kind: "branch", repo: "a/b", ref: "main", mr_state: "open" }],
    ["an unknown kind", { kind: "tag", repo: "a/b", ref: "v1" }],
    ["a javascript: URL", { kind: "branch", repo: "a/b", ref: "x", url: "javascript:alert(1)" }],
  ])("returns 400 for %s", async (_name, payload) => {
    const { token, itemUrl, itemId } = await newUserWithItem();

    const res = await send("POST", `${itemUrl}/git-refs`, token, payload);

    expect(res.statusCode).toBe(400);
    expect(await storedRefs(itemId)).toHaveLength(1); // only the branch from create
  });

  it("returns 409 NO_OPEN_ITERATION when the item is done", async () => {
    const { token, itemUrl } = await newUserWithItem();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("POST", `${itemUrl}/git-refs`, token, MR);

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("NO_OPEN_ITERATION");
  });

  it("returns 404 to a non-member", async () => {
    const { itemUrl, itemId } = await newUserWithItem();
    const stranger = await newUser();

    const res = await send("POST", `${itemUrl}/git-refs`, stranger.token, MR);

    expect(res.statusCode).toBe(404);
    expect(await storedRefs(itemId)).toHaveLength(1);
  });
});

describe("PATCH /items/:number/git-refs/:refId (U30)", () => {
  it("changes the state and writes the old and new value", async () => {
    const { token, refUrl, gitRef, itemId } = await newUserWithMr();

    const res = await send("PATCH", refUrl, token, { mr_state: "merged" });

    expect(res.statusCode).toBe(200);
    expect(res.json().git_ref).toEqual({ ...gitRef, mr_state: "merged" });
    expect((await laterEvents(itemId))[1]).toMatchObject({
      action: "git_ref.updated",
      payload: {
        git_ref_id: gitRef.id,
        before: { mr_state: "open" },
        after: { mr_state: "merged" },
      },
    });
  });

  it("writes nothing when the state is the same", async () => {
    const { token, refUrl, itemId } = await newUserWithMr();

    const res = await send("PATCH", refUrl, token, { mr_state: "open" });

    expect(res.statusCode).toBe(200);
    expect(await laterEvents(itemId)).toHaveLength(1);
  });

  it("can merge after the iteration is closed", async () => {
    const { token, itemUrl, refUrl } = await newUserWithMr();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("PATCH", refUrl, token, { mr_state: "merged" });

    expect(res.statusCode).toBe(200);
  });

  it("returns 409 for a ref that isn't a merge request", async () => {
    const { token, itemUrl, itemId } = await newUserWithItem();
    const branch = (await storedRefs(itemId))[0]!;

    const res = await send("PATCH", `${itemUrl}/git-refs/${branch.id}`, token, {
      mr_state: "merged",
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("NOT_A_MERGE_REQUEST");
  });

  it("returns 404 for another item's ref", async () => {
    const { token, itemsUrl, gitRef, itemId } = await newUserWithMr();
    await send("POST", itemsUrl, token, { title: "Other" });

    const res = await send("PATCH", `${itemsUrl}/2/git-refs/${gitRef.id}`, token, {
      mr_state: "merged",
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("GIT_REF_NOT_FOUND");
    expect((await storedRefs(itemId)).map((ref) => ref.mr_state)).toContain("open");
  });
});
