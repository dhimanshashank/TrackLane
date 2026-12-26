import { describe, expect, it } from "vitest";
import {
  branchHint,
  branchToSave,
  buildCreateBody,
  EMPTY_FORM,
  parseStages,
  slug,
  suggestBranch,
  validateNewItem,
  type NewItemForm,
} from "./new-item";

const form = (overrides: Partial<NewItemForm> = {}): NewItemForm => ({
  ...EMPTY_FORM,
  title: "Export reports as PDF",
  ...overrides,
});

describe("slug and suggestBranch", () => {
  it("makes a short, safe name from the title", () => {
    expect(slug("Export reports as PDF, now!")).toBe("export-reports-as-pdf-now");
    expect(slug("  --Fix: the (very) long title that goes on  ")).toBe("fix-the-very-long-title");
  });

  it("starts with the prefix of the round type and adds the ClickUp id", () => {
    expect(suggestBranch("Empty report", "bug_fix", "")).toBe("fix/empty-report");
    expect(suggestBranch("Empty report", "initial_integration", "")).toBe("feat/empty-report");
    expect(suggestBranch("Empty report", "improvement", "")).toBe("perf/empty-report");
    expect(suggestBranch("Empty report", "bug_fix", " CU-86c1 ")).toBe("fix/CU-86c1-empty-report");
  });

  it("gives nothing when the title gives no slug", () => {
    expect(suggestBranch("", "bug_fix", "")).toBe("");
    expect(suggestBranch("日本語", "bug_fix", "")).toBe("");
  });
});

describe("parseStages", () => {
  it("trims each line and drops blank lines", () => {
    expect(parseStages(" Plan \n\n  \nBuild\n")).toEqual(["Plan", "Build"]);
    expect(parseStages("")).toEqual([]);
  });
});

describe("branchToSave and branchHint", () => {
  it("drops a branch that only follows the title while there is no repository", () => {
    expect(branchToSave(form())).toBe("");
    expect(branchHint(form())).toBe("Optional. Needs a repository");
  });

  it("saves the suggestion when there is a repository", () => {
    expect(branchToSave(form({ repo: "acme/web" }))).toBe("feat/export-reports-as-pdf");
    expect(branchHint(form({ repo: "acme/web" }))).toBe("From the title");
  });

  it("keeps a branch that the person typed, and an empty one means no branch", () => {
    expect(branchToSave(form({ branch: " my/branch ", repo: "acme/web" }))).toBe("my/branch");
    expect(branchToSave(form({ branch: "", repo: "acme/web" }))).toBe("");
    expect(branchHint(form({ branch: "my/branch", repo: "acme/web" }))).toBe("Edited");
    expect(branchHint(form({ branch: "my/branch" }))).toBe("Enter a repository to link it");
  });
});

describe("validateNewItem", () => {
  it("needs a title", () => {
    expect(validateNewItem(form({ title: "   " })).title).toBe("Give it a title first.");
    expect(validateNewItem(form()).title).toBeUndefined();
  });

  it("asks for the repository when the person typed a branch", () => {
    expect(validateNewItem(form({ branch: "my/branch" })).repo).toBe(
      "Enter a repository to link this branch.",
    );
    expect(validateNewItem(form({ branch: "my/branch", repo: "acme/web" })).repo).toBeUndefined();
    // A branch that only follows the title is dropped, so it needs no repository.
    expect(validateNewItem(form()).repo).toBeUndefined();
  });

  it("checks the same limits as the API", () => {
    expect(validateNewItem(form({ title: "x".repeat(201) })).title).toBeDefined();
    expect(validateNewItem(form({ title: "x".repeat(200) })).title).toBeUndefined();
    expect(validateNewItem(form({ clickup: "x".repeat(101) })).clickup_task_id).toBeDefined();
    expect(validateNewItem(form({ stages: "x\n".repeat(51) })).stages).toBeDefined();
    expect(validateNewItem(form({ stages: "x\n".repeat(50) })).stages).toBeUndefined();
    expect(validateNewItem(form({ stages: "y".repeat(201) })).stages).toBeDefined();
  });
});

describe("buildCreateBody", () => {
  it("leaves out the branch and the ClickUp id when they are empty", () => {
    expect(buildCreateBody(form({ type: "bug_fix", stages: "Plan\nTest" }))).toEqual({
      title: "Export reports as PDF",
      iteration_type: "bug_fix",
      stages: ["Plan", "Test"],
    });
  });

  it("sends the branch with its repository, and trims everything", () => {
    expect(
      buildCreateBody(form({ title: "  Title  ", repo: " acme/web ", clickup: " CU-1 " })),
    ).toEqual({
      title: "Title",
      iteration_type: "initial_integration",
      branch: { repo: "acme/web", ref: "feat/CU-1-title" },
      clickup_task_id: "CU-1",
      stages: [],
    });
  });
});
