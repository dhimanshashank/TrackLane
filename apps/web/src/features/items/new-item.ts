import type { CreateItemInput, IterationType } from "../../api/work-items";

// The same limits as the API (work-items.schemas.ts, branch.ts, stage-name.ts). The API stays the
// authority: this only saves a round trip and puts the error next to the field.
const MAX_TITLE = 200;
const MAX_BRANCH = 500;
const MAX_CLICKUP = 100;
const MAX_STAGES = 50;
const MAX_STAGE_NAME = 200;

export type NewItemForm = {
  title: string;
  type: IterationType;
  // null = follow the title. A string, even an empty one, is what the person typed.
  branch: string | null;
  repo: string;
  clickup: string;
  stages: string;
};

// The names are the API's field names, so a server error finds its field.
export const NEW_ITEM_FIELDS = ["title", "branch", "repo", "clickup_task_id", "stages"] as const;
export type NewItemField = (typeof NEW_ITEM_FIELDS)[number];
export type NewItemErrors = Partial<Record<NewItemField, string>>;

export const EMPTY_FORM: NewItemForm = {
  title: "",
  type: "initial_integration",
  branch: null,
  repo: "",
  clickup: "",
  stages: "",
};

// The start of a branch name for each type of round.
const BRANCH_PREFIX = {
  initial_integration: "feat",
  ui_fixes: "fix",
  improvement: "perf",
  bug_fix: "fix",
  requirement_update: "feat",
} as const satisfies Record<IterationType, string>;

export function slug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .split("-")
    .slice(0, 5)
    .join("-");
}

// "fix/CU-86c1-empty-dataset". Nothing until there is a title that gives a slug.
export function suggestBranch(title: string, type: IterationType, clickup: string) {
  const name = slug(title);
  if (!name) return "";
  const task = clickup.trim().replace(/[^A-Za-z0-9_-]+/g, "-");
  return `${BRANCH_PREFIX[type]}/${task ? `${task}-` : ""}${name}`;
}

// What the branch field shows. The name follows the title, but only when there is a repository to
// link it to. Without one the name is a placeholder: a filled field must never be dropped.
export function shownBranch(form: NewItemForm) {
  if (form.branch !== null) return form.branch;
  return form.repo.trim() ? suggestBranch(form.title, form.type, form.clickup) : "";
}

export function branchPlaceholder(form: NewItemForm) {
  return suggestBranch(form.title, form.type, form.clickup) || "feat/short-name";
}

// What is saved is what the field shows. The API needs a repository with every branch, and
// validateNewItem asks for it.
export function branchToSave(form: NewItemForm) {
  return shownBranch(form).trim();
}

// The note under the branch field.
export function branchHint(form: NewItemForm) {
  if (!form.repo.trim()) {
    return form.branch?.trim() ? "Enter a repository to link it" : "Optional. Needs a repository";
  }
  return form.branch === null ? "From the title" : "Edited";
}

// One stage per line. Blank lines are not stages.
export function parseStages(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function validateNewItem(form: NewItemForm): NewItemErrors {
  const errors: NewItemErrors = {};

  const title = form.title.trim();
  if (!title) errors.title = "Give it a title first.";
  else if (title.length > MAX_TITLE) errors.title = `Use at most ${MAX_TITLE} characters.`;

  const branch = branchToSave(form);
  if (branch.length > MAX_BRANCH) errors.branch = `Use at most ${MAX_BRANCH} characters.`;
  if (branch && !form.repo.trim()) errors.repo = "Enter a repository to link this branch.";
  if (form.repo.trim().length > MAX_BRANCH) errors.repo = `Use at most ${MAX_BRANCH} characters.`;

  if (form.clickup.trim().length > MAX_CLICKUP) {
    errors.clickup_task_id = `Use at most ${MAX_CLICKUP} characters.`;
  }

  const stages = parseStages(form.stages);
  if (stages.length > MAX_STAGES) errors.stages = `Use at most ${MAX_STAGES} stages.`;
  else if (stages.some((name) => name.length > MAX_STAGE_NAME)) {
    errors.stages = `A stage can have at most ${MAX_STAGE_NAME} characters.`;
  }

  return errors;
}

// Call this only for a form that passed validateNewItem.
export function buildCreateBody(form: NewItemForm): CreateItemInput {
  const branch = branchToSave(form);
  const clickup = form.clickup.trim();
  return {
    title: form.title.trim(),
    iteration_type: form.type,
    ...(branch ? { branch: { repo: form.repo.trim(), ref: branch } } : {}),
    ...(clickup ? { clickup_task_id: clickup } : {}),
    stages: parseStages(form.stages),
  };
}
