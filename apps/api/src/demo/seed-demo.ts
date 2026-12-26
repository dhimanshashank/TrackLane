import { sql, type Database } from "@tracklane/db";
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
import { Timeline, workday } from "./timeline";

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
export async function seedDemo(
  db: Database,
  account: { email: string; password: string },
  now: Date = new Date(),
) {
  const input = signupSchema.parse({ ...account, first_name: "Demo" });
  await removeAccount(db, input.email);

  const timeline = new Timeline(db);
  // ago(3, "10:30"): that time, three working days ago.
  const ago = <T>(days: number, time: string, work: () => Promise<T>) =>
    timeline.at(workday(now, days, time), work);
  const minutesAgo = <T>(minutes: number, work: () => Promise<T>) =>
    timeline.at(new Date(now.getTime() - minutes * 60_000), work);

  // The account itself keeps the real time: a sandbox is deleted by the age of its user.
  const { user, workspace } = await ago(20, "04:00", async () => {
    const { user, token } = await authService.signup(db, input, { userAgent: null, ip: null });
    await authService.logout(db, token); // nobody is using the session that sign-up made

    const [personal] = await workspaceRepo.listWorkspacesForUser(db, user.id);
    const workspace = await workspaceService.updateWorkspace(db, personal!, user.id, {
      name: "Demo Studio",
      key_prefix: "DEMO",
    });
    return { user, workspace };
  });

  type Stage = { id: string };
  const create = (body: object) =>
    itemService.createWorkItem(db, workspace, user.id, createWorkItemSchema.parse(body));
  const log = (number: number, body: object) =>
    entryService.addEntry(db, workspace, user.id, number, addEntrySchema.parse(body));
  const addRef = (number: number, body: object) =>
    gitRefService.addGitRef(db, workspace, user.id, number, addGitRefSchema.parse(body));
  const commit = (number: number, repo: string, ref: string, title: string) =>
    addRef(number, { kind: "commit", repo, ref, title });
  const mergeRequest = (
    number: number,
    repo: string,
    ref: string,
    title: string,
    mr_state: "open" | "merged",
  ) => addRef(number, { kind: "merge_request", repo, ref, title, mr_state });
  const startRound = (number: number, body: object) =>
    iterationService.startIteration(
      db,
      workspace,
      user.id,
      number,
      startIterationSchema.parse(body),
    );
  const summarize = (number: number, position: number, summary: string) =>
    iterationService.updateIteration(db, workspace, user.id, number, position, { summary });
  const addStage = (number: number, name: string) =>
    stageService.addStage(db, workspace, user.id, number, { name });
  const setStage = (number: number, stage: Stage, status: "in_progress" | "done") =>
    stageService.updateStage(db, workspace, user.id, number, stage.id, { status });
  const setStatus = (number: number, status: "done" | "blocked") =>
    itemService.updateWorkItem(db, workspace, user.id, number, { status });

  // From old to new. The list shows the item written to last at the top.

  // ---- Export reports as PDF, round 1. This is the item of the landing page, with four rounds. ----
  const pdf = await ago(19, "05:10", () =>
    create({
      title: "Export reports as PDF",
      description: "Finance prints the monthly report. The browser's print dialog cuts it in half.",
      branch: { repo: REPO_API, ref: "feat/pdf-export" },
      stages: ["Render worker", "Export endpoint", "Download button"],
    }),
  );
  await ago(19, "06:40", () =>
    log(pdf.number, {
      kind: "decision",
      body: "Render on the server with Puppeteer, so scheduled exports produce the same file as the button.",
    }),
  );
  await ago(18, "09:25", async () => {
    await commit(pdf.number, REPO_API, "3e9a1f0", "Add PDF export endpoint and render queue");
    await setStage(pdf.number, pdf.iteration.stages[0]!, "done");
    await setStage(pdf.number, pdf.iteration.stages[1]!, "done");
  });
  await ago(17, "07:50", async () => {
    await commit(pdf.number, REPO_WEB, "b71c2d4", "Download button in the report header");
    await setStage(pdf.number, pdf.iteration.stages[2]!, "done");
  });
  await ago(17, "10:15", async () => {
    await mergeRequest(pdf.number, REPO_API, "412", "PDF export for reports", "merged");
    await summarize(pdf.number, 1, "PDF export endpoint, rendered on the server and queued.");
  });

  // ---- Retry failed payment webhooks: finished in one round. ----
  const webhooks = await ago(16, "05:30", () =>
    create({
      title: "Retry failed payment webhooks",
      description: "Orders stayed unpaid when the provider's callback timed out.",
      branch: { repo: REPO_API, ref: "feat/webhook-retries" },
      stages: ["Design", "Build", "Test", "Release"],
    }),
  );
  await ago(16, "08:05", async () => {
    await log(webhooks.number, {
      kind: "decision",
      body: "Retry with exponential backoff, at most five times. Store the provider's event id so a repeat delivery changes nothing.",
    });
    await setStage(webhooks.number, webhooks.iteration.stages[0]!, "done");
  });

  // ---- PDF, round 2. ----
  const pdfFixes = await ago(15, "04:45", async () => {
    await startRound(pdf.number, {
      type: "ui_fixes",
      why: "QA sent a screenshot of table rows cut in half at the end of a page.",
      branch: { repo: REPO_API, ref: "fix/pdf-table-breaks" },
    });
    return [
      await addStage(pdf.number, "Reproduce split rows"),
      await addStage(pdf.number, "Repeat the table header"),
    ];
  });
  await ago(14, "06:20", async () => {
    for (const stage of pdfFixes) await setStage(pdf.number, stage, "done");
    await commit(pdf.number, REPO_API, "91fe7a3", "Repeat thead on each page");
    await mergeRequest(pdf.number, REPO_API, "418", "Keep table rows together", "merged");
    await summarize(pdf.number, 2, "Rows stay whole, and every page repeats the table header.");
  });

  await ago(12, "09:40", async () => {
    await mergeRequest(webhooks.number, REPO_API, "421", "Retry failed webhooks", "merged");
    for (const stage of webhooks.iteration.stages.slice(1)) {
      await setStage(webhooks.number, stage, "done");
    }
    await log(webhooks.number, {
      kind: "progress",
      body: "Released. Two callbacks failed overnight and both went through on the second try.",
    });
    await summarize(webhooks.number, 1, "Failed callbacks retry up to five times.");
    await setStatus(webhooks.number, "done");
  });

  // ---- PDF, round 3. It closes with one stage not finished. ----
  const pdfStream = await ago(10, "05:05", async () => {
    await startRound(pdf.number, {
      type: "improvement",
      why: "The worker holds the whole file in memory. Three large reports at once restarted it.",
      branch: { repo: REPO_API, ref: "perf/stream-pdf" },
    });
    return [
      await addStage(pdf.number, "Measure memory"),
      await addStage(pdf.number, "Pipe the stream"),
      await addStage(pdf.number, "Verify on staging"),
    ];
  });
  await ago(9, "08:30", async () => {
    await log(pdf.number, {
      kind: "decision",
      body: "Kept the queue, but piped the stream straight to the response. Peak memory went from 38 MB to 6 MB.",
    });
    await commit(pdf.number, REPO_API, "5aa20c9", "Pipe the Puppeteer stream to the response");
    await setStage(pdf.number, pdfStream[0]!, "done");
    await setStage(pdf.number, pdfStream[1]!, "done");
  });
  await ago(8, "07:15", async () => {
    await mergeRequest(pdf.number, REPO_API, "425", "Stream the PDF", "merged");
    await summarize(pdf.number, 3, "The PDF is streamed. Staging still needs a check.");
  });

  // ---- Filters on the order search screen: in its second round. ----
  const search = await ago(7, "05:20", () =>
    create({
      title: "Filters on the order search screen",
      branch: { repo: REPO_WEB, ref: "feat/order-filters" },
      stages: ["API contract", "Filter panel", "Empty states"],
    }),
  );

  // ---- CSV export: blocked. ----
  const report = await ago(6, "06:10", () =>
    create({
      title: "CSV export for monthly reports",
      branch: { repo: REPO_API, ref: "feat/report-export" },
      stages: ["Query", "Export endpoint", "Download button"],
      clickup_task_id: "DEMO-CU-1",
    }),
  );
  await ago(5, "05:35", async () => {
    await setStage(report.number, report.iteration.stages[0]!, "done");
    await log(report.number, {
      kind: "blocker",
      body: "Finance has not confirmed which columns the file needs. Asked in the reporting channel.",
      blocked_stage_id: report.iteration.stages[1]!.id,
    });
    await setStatus(report.number, "blocked");
  });
  await ago(5, "09:10", async () => {
    for (const stage of search.iteration.stages) await setStage(search.number, stage, "done");
    await summarize(search.number, 1, "Filter by status, date and customer.");
  });

  // ---- Rate limit the public API. ----
  const limits = await ago(4, "04:50", () =>
    create({
      title: "Rate limit the public API",
      branch: { repo: REPO_API, ref: "feat/rate-limits" },
      stages: ["Pick limits", "Middleware", "Tests", "Docs"],
    }),
  );
  await ago(4, "07:25", async () => {
    await log(limits.number, {
      kind: "context",
      body: "Limits are per API key, not per IP, because several customers share one office address.",
    });
    await setStage(limits.number, limits.iteration.stages[0]!, "done");
  });
  // Nothing is written yet.
  await ago(4, "10:40", () =>
    create({ title: "Dark theme for the settings pages", stages: ["Tokens", "Screens"] }),
  );

  // ---- PDF, round 4: open. The unfinished stage of round 3 comes along. ----
  const pdfBug = await ago(3, "05:15", async () => {
    const round = await startRound(pdf.number, {
      type: "bug_fix",
      why: "QA reports a 0-byte file when a report has no rows.",
      branch: { repo: REPO_API, ref: "fix/pdf-empty-report" },
    });
    const stages = {
      verify: round.stages[0]!,
      reproduce: await addStage(pdf.number, "Reproduce it"),
      guard: await addStage(pdf.number, "Guard in ReportService"),
      test: await addStage(pdf.number, "Regression test"),
    };
    // A carried stage comes first, but here it is the last step of the work. The API cannot reorder
    // stages yet. Two steps, because two stages may not have the same position in between.
    await db
      .updateTable("stages")
      .set({ position: sql`position + 100` })
      .where("iteration_id", "=", round.id)
      .execute();
    await db
      .updateTable("stages")
      .set({ position: sql`case when id = ${stages.verify.id} then 4 else position - 101 end` })
      .where("iteration_id", "=", round.id)
      .execute();
    return stages;
  });
  await ago(3, "08:45", async () => {
    await setStage(pdf.number, pdfBug.reproduce, "done");
    await log(pdf.number, {
      kind: "decision",
      body: "The guard belongs in ReportService, not the controller. Scheduled exports hit the same bug.",
    });
  });

  await ago(2, "05:50", async () => {
    await startRound(search.number, {
      type: "ui_fixes",
      why: "QA found that the date filter overlaps the results on small screens.",
      branch: { repo: REPO_WEB, ref: "fix/filter-overlap" },
    });
    await addStage(search.number, "Fix layout");
  });
  await ago(2, "07:30", async () => {
    await commit(pdf.number, REPO_API, "a41c9e2", "Guard empty dataset in ReportService");
    await setStage(pdf.number, pdfBug.guard, "done");
    await summarize(pdf.number, 4, "Blank 0-byte PDF when a report has no rows.");
  });
  await ago(2, "10:05", () =>
    log(search.number, {
      kind: "progress",
      body: "Reproduced at 375 px. The panel needs to become a bottom sheet below 640 px.",
    }),
  );
  await ago(1, "05:25", async () => {
    await commit(limits.number, REPO_API, "4f2a9c1", "Add limiter middleware");
    await setStage(limits.number, limits.iteration.stages[1]!, "done");
    await log(limits.number, {
      kind: "progress",
      body: "Middleware works locally. Next: tests for the 429 response and the Retry-After header.",
    });
  });
  await ago(1, "08:55", () =>
    log(pdf.number, {
      kind: "blocker",
      body: "Staging has no report without rows. Asked QA to seed one, so the fix can be checked there.",
      blocked_stage_id: pdfBug.verify.id,
    }),
  );
  await minutesAgo(95, async () => {
    await commit(pdf.number, REPO_API, "c08d7b5", "Test the export of an empty report");
    await mergeRequest(pdf.number, REPO_API, "431", "Fix the blank PDF for empty reports", "open");
    await setStage(pdf.number, pdfBug.test, "in_progress");
  });
  // The item to pick up next.
  await minutesAgo(40, () =>
    log(pdf.number, {
      kind: "progress",
      body: "The merge request is open. The test passes locally, and the scheduled export still needs one.",
    }),
  );

  await timeline.apply(workspace.id);
  return { user, workspace };
}
