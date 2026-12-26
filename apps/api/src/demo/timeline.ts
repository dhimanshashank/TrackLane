import { sql, type Database } from "@tracklane/db";

// The demo is written in a second, but it must read like four weeks of work. Every step runs
// with the real clock, and one pass at the end moves its rows to the day that the step stands for.
export class Timeline {
  private steps: { mark: string; at: Date }[] = [];

  constructor(private db: Database) {}

  // Steps must be called from old to new: events are read in the order of their id.
  async at<T>(when: Date, work: () => Promise<T>): Promise<T> {
    const last = this.steps.at(-1);
    if (last && last.at > when) throw new Error("Demo steps must go from old to new");

    // The clock of the database, as text: a JS Date has no microseconds, and two steps can be
    // less than a millisecond apart.
    const { rows } = await sql<{ mark: string }>`select clock_timestamp()::text as mark`.execute(
      this.db,
    );
    this.steps.push({ mark: rows[0]!.mark, at: when });
    return work();
  }

  async apply(workspaceId: string) {
    const steps = sql`(values ${sql.join(
      this.steps.map(
        (step, index) =>
          sql`(${step.mark}::timestamptz, ${this.steps[index + 1]?.mark ?? "infinity"}::timestamptz, ${step.at}::timestamptz)`,
      ),
    )}) as step (mark, next, at)`;
    // The rows of one step keep their distance, so their order stays. NULL stays NULL.
    const moved = (column: string) => sql`${sql.ref(column)} = coalesce(
      (select step.at + (${sql.ref(column)} - step.mark) from ${steps}
        where ${sql.ref(column)} >= step.mark and ${sql.ref(column)} < step.next),
      ${sql.ref(column)})`;

    const tables: [string, string[], string][] = [
      ["workspaces", ["created_at", "updated_at"], "id"],
      ["workspace_members", ["created_at"], "workspace_id"],
      ["work_items", ["created_at", "updated_at", "last_entry_at", "completed_at"], "workspace_id"],
      ["iterations", ["started_at", "closed_at"], "workspace_id"],
      ["stages", ["created_at", "completed_at"], "workspace_id"],
      ["log_entries", ["created_at"], "workspace_id"],
      ["git_refs", ["created_at"], "workspace_id"],
      ["events", ["created_at"], "workspace_id"],
    ];
    await this.db.transaction().execute(async (trx) => {
      for (const [table, columns, key] of tables) {
        await sql`update ${sql.table(table)} set ${sql.join(columns.map(moved))}
          where ${sql.ref(key)} = ${workspaceId}`.execute(trx);
      }
    });
  }
}

// 10:30 on the third working day before now: workday(now, 3, "10:30"). The time is UTC.
export function workday(now: Date, daysAgo: number, time: string) {
  const day = new Date(`${now.toISOString().slice(0, 10)}T${time}:00.000Z`);
  for (let left = daysAgo; left > 0;) {
    day.setUTCDate(day.getUTCDate() - 1);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) left -= 1;
  }
  return day;
}
