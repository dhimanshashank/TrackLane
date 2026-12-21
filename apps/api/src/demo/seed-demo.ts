import type { Database } from "@tracklane/db";
import * as authService from "../modules/auth/auth.service";
import { signupSchema } from "../modules/auth/auth.schemas";
import * as entryService from "../modules/entries/entries.service";
import { addEntrySchema } from "../modules/entries/entries.schemas";
import * as gitRefService from "../modules/git-refs/git-refs.service";
import { addGitRefSchema } from "../modules/git-refs/git-refs.schemas";
import * as iterationService from "../modules/iterations/iterations.service";
import { startIterationSchema } from "../modules/iterations/iterations.schemas";
import * as stageService from "../modules/stages/stages.service";
import * as itemService from "../modules/work-items/work-items.service";
import { createWorkItemSchema } from "../modules/work-items/work-items.schemas";
import * as workspaceRepo from "../modules/workspaces/workspaces.repository";
import * as workspaceService from "../modules/workspaces/workspaces.service";

// Every word here is made up. The public demo must never show real work.
const REPO_WEB = "acme/shop-web";
const REPO_API = "acme/shop-api";

// Removes the demo account and everything in its workspaces, and nothing else.
async function removeAccount(db: Database, email: string) {
  const owner = db.selectFrom("users").select("id").where("email", "=", email);
  await db.deleteFrom("workspaces").where("created_by", "in", owner).execute();
  await db.deleteFrom("users").where("email", "=", email).execute();
}

// Writes through the same services as the API, so history looks exactly like real use.
export async function seedDemo(db: Database, account: { email: string; password: string }) {
  const input = signupSchema.parse({ ...account, first_name: "Demo" });
  await removeAccount(db, input.email);

  const { user, token } = await authService.signup(db, input, { userAgent: null, ip: null });
  await authService.logout(db, token); // nobody is using the session that sign-up made

  const [personal] = await workspaceRepo.listWorkspacesForUser(db, user.id);
  const workspace = await workspaceService.updateWorkspace(db, personal!, user.id, {
    name: "Demo Studio",
    key_prefix: "DEMO",
  });

  const create = (body: object) =>
    itemService.createWorkItem(db, workspace, user.id, createWorkItemSchema.parse(body));
  const log = (number: number, body: object) =>
    entryService.addEntry(db, workspace, user.id, number, addEntrySchema.parse(body));
  const addRef = (number: number, body: object) =>
    gitRefService.addGitRef(db, workspace, user.id, number, addGitRefSchema.parse(body));
  const finish = async (item: Awaited<ReturnType<typeof create>>, count: number) => {
    for (const stage of item.iteration.stages.slice(0, count)) {
      await stageService.updateStage(db, workspace, user.id, item.number, stage.id, {
        status: "done",
      });
    }
  };
  const setStatus = (number: number, status: "done" | "blocked") =>
    itemService.updateWorkItem(db, workspace, user.id, number, { status });

  // The order matters: the list shows the item written to last at the top.

  // A finished item.
  const webhooks = await create({
    title: "Retry failed payment webhooks",
    description: "Orders stayed unpaid when the provider's callback timed out.",
    branch: { repo: REPO_API, ref: "feat/webhook-retries" },
    stages: ["Design", "Build", "Test", "Release"],
  });
  await log(webhooks.number, {
    kind: "decision",
    body: "Retry with exponential backoff, at most five times. Store the provider's event id so a repeat delivery changes nothing.",
  });
  await addRef(webhooks.number, {
    kind: "merge_request",
    repo: REPO_API,
    ref: "41",
    title: "Retry failed webhooks",
    mr_state: "merged",
  });
  await finish(webhooks, 4);
  await setStatus(webhooks.number, "done");

  // A blocked item.
  const report = await create({
    title: "CSV export for monthly reports",
    branch: { repo: REPO_API, ref: "feat/report-export" },
    stages: ["Query", "Export endpoint", "Download button"],
    clickup_task_id: "DEMO-CU-1",
  });
  await finish(report, 1);
  await log(report.number, {
    kind: "blocker",
    body: "Finance has not confirmed which columns the file needs. Asked on Monday.",
    blocked_stage_id: report.iteration.stages[1]!.id,
  });
  await setStatus(report.number, "blocked");

  // A new item with nothing written yet.
  await create({ title: "Dark theme for the settings pages", stages: ["Tokens", "Screens"] });

  // An item in its second round of work.
  const search = await create({
    title: "Filters on the order search screen",
    branch: { repo: REPO_WEB, ref: "feat/order-filters" },
    stages: ["API contract", "Filter panel", "Empty states"],
  });
  await finish(search, 3);
  await iterationService.startIteration(
    db,
    workspace,
    user.id,
    search.number,
    startIterationSchema.parse({
      type: "ui_fixes",
      why: "QA found that the date filter overlaps the results on small screens.",
      branch: { repo: REPO_WEB, ref: "fix/filter-overlap" },
    }),
  );
  await stageService.addStage(db, workspace, user.id, search.number, { name: "Fix layout" });
  await log(search.number, {
    kind: "progress",
    body: "Reproduced at 375 px. The panel needs to become a bottom sheet below 640 px.",
  });

  // The item to pick up next.
  const limits = await create({
    title: "Rate limit the public API",
    branch: { repo: REPO_API, ref: "feat/rate-limits" },
    stages: ["Pick limits", "Middleware", "Tests", "Docs"],
  });
  await finish(limits, 2);
  await addRef(limits.number, {
    kind: "commit",
    repo: REPO_API,
    ref: "4f2a9c1",
    title: "Add limiter middleware",
  });
  await log(limits.number, {
    kind: "context",
    body: "Limits are per API key, not per IP, because several customers share one office address.",
  });
  await log(limits.number, {
    kind: "progress",
    body: "Middleware works locally. Next: tests for the 429 response and the Retry-After header.",
  });

  return { user, workspace };
}
