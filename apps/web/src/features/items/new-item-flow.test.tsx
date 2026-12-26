import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import { itemsPath, makeRow, NO_COUNTS } from "../../test/fixtures";
import { renderApp } from "../../test/render";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};
const CREATE = "POST /workspaces/w1/items";

// The list is empty until an item is created. Then it has the new row.
function app(extra: Record<string, Handler> = {}) {
  let created = false;
  const mocks = mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () =>
      json(200, { counts: { ...NO_COUNTS, in_progress: created ? 1 : 0 } }),
    [itemsPath("w1", "active")]: () =>
      json(200, {
        items: created ? [makeRow(1, { title: "Fix empty report", key: "DEMO-1" })] : [],
        next_cursor: null,
      }),
    [CREATE]: () => {
      created = true;
      return json(201, { item: { id: "i1", number: 1, key: "DEMO-1", title: "Fix empty report" } });
    },
    ...extra,
  });
  return mocks;
}

const posts = (calls: { method: string; path: string; body: unknown }[]) =>
  calls.filter((call) => call.method === "POST" && call.path === "/workspaces/w1/items");

async function openDrawer() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "New work item" }));
  const dialog = await screen.findByRole("dialog", { name: "New work item" });
  return { user, drawer: within(dialog) };
}

describe("opening and closing", () => {
  it("opens from the button with the focus on the title, and Cancel closes it", async () => {
    app();
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    expect(document.activeElement).toBe(drawer.getByLabelText("Title"));
    await user.click(drawer.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the draft after Cancel", async () => {
    app();
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "Half written");
    await user.click(drawer.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "New work item" }));

    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Half written");
  });

  it("opens with the n key, but not while a person types in a field", async () => {
    app();
    renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Active work" });

    await user.keyboard("n");
    const title = (await screen.findByLabelText("Title")) as HTMLInputElement;

    await user.type(title, "n");
    expect(title.value).toBe("n");
  });
});

describe("creating an item", () => {
  it("shows an error and sends nothing when the title is empty", async () => {
    const { calls } = app();
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.click(drawer.getByRole("button", { name: "Start work item" }));

    expect(drawer.getByText("Give it a title first.")).toBeTruthy();
    expect(document.activeElement).toBe(drawer.getByLabelText("Title"));
    expect(posts(calls)).toHaveLength(0);
  });

  it("sends the right body, closes the drawer and shows the new row", async () => {
    const { calls } = app();
    const { router } = renderApp("/w/w1?status=blocked");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "  Fix empty report ");
    await user.click(drawer.getByRole("radio", { name: "Bug fix" }));
    await user.type(drawer.getByLabelText("Stages one per line"), "Plan{Enter}{Enter}Test");
    expect(drawer.getByText("Round 1 opens with 2 stages")).toBeTruthy();
    await user.click(drawer.getByRole("button", { name: "Start work item" }));

    // No repository, so the branch that follows the title is not sent.
    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    expect(posts(calls)[0]?.body).toEqual({
      title: "Fix empty report",
      iteration_type: "bug_fix",
      stages: ["Plan", "Test"],
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // The new item is in the active list, so the page goes there from the blocked tab.
    expect(router.state.location.search).toBe("");
    const row = await screen.findByRole("link", { name: /DEMO-1 Fix empty report/ });
    expect(row.getAttribute("data-fresh")).toBe("true");
    // The counts reload too.
    await waitFor(() =>
      expect(calls.filter((call) => call.path.endsWith("/items/counts")).length).toBeGreaterThan(1),
    );
  });

  it("sends the branch with its repository, and offers the repository again", async () => {
    const { calls } = app();
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "Fix empty report");
    await user.click(drawer.getByRole("radio", { name: "Bug fix" }));
    // Without a repository the name is only an example in the empty field: it would not be saved.
    const branch = drawer.getByLabelText("Branch") as HTMLInputElement;
    expect([branch.value, branch.placeholder]).toEqual(["", "fix/fix-empty-report"]);
    await user.type(drawer.getByLabelText("Repository"), "acme/web");
    await user.type(drawer.getByLabelText(/ClickUp ID/), "CU-86c1");
    expect((drawer.getByLabelText("Branch") as HTMLInputElement).value).toBe(
      "fix/CU-86c1-fix-empty-report",
    );
    await user.click(drawer.getByRole("button", { name: "Start work item" }));

    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    expect(posts(calls)[0]?.body).toEqual({
      title: "Fix empty report",
      iteration_type: "bug_fix",
      branch: { repo: "acme/web", ref: "fix/CU-86c1-fix-empty-report" },
      clickup_task_id: "CU-86c1",
      stages: [],
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(localStorage.getItem("tl-repo:w1")).toBe("acme/web");
    await user.click(screen.getByRole("button", { name: "New work item" }));
    // A new item starts empty, but the repository stays.
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Repository") as HTMLInputElement).value).toBe("acme/web");
  });

  it("asks for the repository when the person typed a branch", async () => {
    const { calls } = app();
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "Fix empty report");
    await user.clear(drawer.getByLabelText("Branch"));
    await user.type(drawer.getByLabelText("Branch"), "my/branch");
    await user.click(drawer.getByRole("button", { name: "Start work item" }));

    expect(drawer.getByText("Enter a repository to link this branch.")).toBeTruthy();
    expect(document.activeElement).toBe(drawer.getByLabelText("Repository"));
    expect(posts(calls)).toHaveLength(0);
  });

  it("makes one item when the person submits twice while the request runs", async () => {
    let release: (response: Response) => void = () => {};
    const { calls } = app({
      [CREATE]: () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "Fix empty report{Enter}");
    await waitFor(() => expect(posts(calls)).toHaveLength(1));
    await user.type(drawer.getByLabelText("Title"), "{Enter}");
    // The button is disabled, but a submit can come from elsewhere. The form must refuse it too.
    const form = screen.getByRole("dialog").querySelector("form");
    if (!form) throw new Error("The drawer has no form");
    fireEvent.submit(form);

    expect(posts(calls)).toHaveLength(1);
    expect((drawer.getByRole("button", { name: "Starting" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    release(json(201, { item: { id: "i1", number: 1, key: "DEMO-1", title: "x" } }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("when the server refuses", () => {
  it("shows the field error, keeps what was typed, and clears the error on the next edit", async () => {
    app({
      [CREATE]: () =>
        apiError(
          400,
          "VALIDATION_ERROR",
          "x",
          {},
          { formErrors: [], fieldErrors: { title: ["bad"] } },
        ),
    });
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "Fix empty report");
    await user.click(drawer.getByRole("button", { name: "Start work item" }));

    await drawer.findByText("Check this field.");
    expect((drawer.getByLabelText("Title") as HTMLInputElement).value).toBe("Fix empty report");

    await user.type(drawer.getByLabelText("Title"), "!");
    expect(drawer.queryByText("Check this field.")).toBeNull();
  });

  it("shows a banner on a server error, keeps the drawer open, and a second try works", async () => {
    let fail = true;
    app({
      [CREATE]: () => {
        if (fail) return apiError(500, "INTERNAL", "Boom");
        return json(201, { item: { id: "i1", number: 1, key: "DEMO-1", title: "x" } });
      },
    });
    renderApp("/w/w1");
    const { user, drawer } = await openDrawer();

    await user.type(drawer.getByLabelText("Title"), "Fix empty report");
    await user.click(drawer.getByRole("button", { name: "Start work item" }));
    await drawer.findByText("Something went wrong");
    expect(screen.getByRole("dialog")).toBeTruthy();

    fail = false;
    await user.click(drawer.getByRole("button", { name: "Start work item" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
