import type { Counts, TabFilter, WorkItemRow } from "../../api/work-items";

// The three views of the list. The sidebar links to them, and the page takes its title from here.
export const TABS: { id: TabFilter; label: string }[] = [
  { id: "active", label: "Active work" },
  { id: "blocked", label: "Blocked" },
  { id: "done", label: "Done recently" },
];

// The URL is typed by a person, so anything unknown falls back to "active".
export function parseFilter(raw: string | null): TabFilter {
  return TABS.find((tab) => tab.id === raw)?.id ?? "active";
}

export function tabPath(workspaceId: string, tab: TabFilter) {
  return tab === "active" ? `/w/${workspaceId}` : `/w/${workspaceId}?status=${tab}`;
}

// "Active" is every item that is not done.
export function tabCount(counts: Counts | undefined, tab: TabFilter) {
  if (!counts) return null;
  if (tab === "active") return counts.in_progress + counts.blocked;
  return tab === "blocked" ? counts.blocked : counts.done;
}

// The quick filter: every word must be in the key, the title or the name of the next stage.
export function findRows(rows: WorkItemRow[], text: string) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((row) => {
    const all = `${row.key} ${row.title} ${row.next_stage?.name ?? ""}`.toLowerCase();
    return words.every((word) => all.includes(word));
  });
}

// Groups the loaded rows. The API order stays inside each group. Empty groups are left out.
export function groupRows(rows: WorkItemRow[], filter: TabFilter) {
  const groups =
    filter === "active"
      ? [
          {
            id: "in_progress",
            name: "In progress",
            rows: rows.filter((row) => row.status === "in_progress"),
          },
          { id: "blocked", name: "Blocked", rows: rows.filter((row) => row.status === "blocked") },
        ]
      : [{ id: filter, name: filter === "blocked" ? "Blocked" : "Done recently", rows }];
  return groups.filter((group) => group.rows.length > 0);
}

// "now" is a parameter, so a test can fix the date. Days are calendar days, not 24-hour spans:
// 00:30 yesterday is "Yesterday" even when it was less than 24 hours ago.
export function formatWhen(iso: string, now: Date) {
  const date = new Date(iso);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
