import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { send, newUser } = useTestApp("@listtype.example.test");

// TL-1 initial_integration. TL-2 bug_fix. TL-3 starts as ui_fixes, then moves to improvement.
async function setup() {
  const user = await newUser();
  const make = (body: Record<string, unknown>) => send("POST", user.itemsUrl, user.token, body);
  await make({ title: "One" });
  await make({ title: "Two", iteration_type: "bug_fix" });
  await make({ title: "Three", iteration_type: "ui_fixes" });
  await send("POST", `${user.itemsUrl}/3/iterations`, user.token, {
    type: "improvement",
    why: "Next",
  });
  return user;
}

const numbers = (res: { json: () => { items: { number: number }[] } }) =>
  res
    .json()
    .items.map((i) => i.number)
    .sort();

describe("GET /items?type=", () => {
  it("matches the type of the newest iteration", async () => {
    const { token, itemsUrl } = await setup();

    expect(numbers(await send("GET", `${itemsUrl}?type=bug_fix`, token))).toEqual([2]);
    expect(numbers(await send("GET", `${itemsUrl}?type=improvement`, token))).toEqual([3]);
    expect(numbers(await send("GET", `${itemsUrl}?type=initial_integration`, token))).toEqual([1]);
  });

  it("does not match an older iteration", async () => {
    const { token, itemsUrl } = await setup();
    expect(numbers(await send("GET", `${itemsUrl}?type=ui_fixes`, token))).toEqual([]);
  });

  it("combines with status", async () => {
    const { token, itemsUrl } = await setup();
    await send("PATCH", `${itemsUrl}/2`, token, { status: "done" });

    expect(numbers(await send("GET", `${itemsUrl}?type=bug_fix&status=active`, token))).toEqual([]);
    expect(numbers(await send("GET", `${itemsUrl}?type=bug_fix&status=done`, token))).toEqual([2]);
  });

  it("pages through a filtered list without repeats", async () => {
    const { token, itemsUrl } = await newUser();
    for (let i = 0; i < 5; i++) {
      await send("POST", itemsUrl, token, { title: `Bug ${i}`, iteration_type: "bug_fix" });
      await send("POST", itemsUrl, token, {
        title: `Req ${i}`,
        iteration_type: "requirement_update",
      });
    }

    const first = (await send("GET", `${itemsUrl}?type=bug_fix&limit=2`, token)).json();
    const second = (
      await send("GET", `${itemsUrl}?type=bug_fix&limit=2&cursor=${first.next_cursor}`, token)
    ).json();

    const all = [...first.items, ...second.items].map((i: { number: number }) => i.number);
    expect(new Set(all).size).toBe(4);
    expect(first.next_cursor).not.toBeNull();
  });

  it("rejects an unknown type", async () => {
    const { token, itemsUrl } = await newUser();
    expect((await send("GET", `${itemsUrl}?type=nope`, token)).statusCode).toBe(400);
  });
});
