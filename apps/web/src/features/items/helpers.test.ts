import { describe, expect, it } from "vitest";
import { makeRow } from "../../test/fixtures";
import { formatWhen, groupRows, parseFilter, tabCount, tabPath } from "./helpers";

describe("parseFilter", () => {
  it("accepts the three tabs", () => {
    expect(parseFilter("active")).toBe("active");
    expect(parseFilter("blocked")).toBe("blocked");
    expect(parseFilter("done")).toBe("done");
  });

  it("falls back to active for anything else", () => {
    expect(parseFilter(null)).toBe("active");
    expect(parseFilter("")).toBe("active");
    expect(parseFilter("nonsense")).toBe("active");
    // A real API status, but not a tab.
    expect(parseFilter("in_progress")).toBe("active");
  });
});

describe("tabPath and tabCount", () => {
  it("keeps the URL of the first tab clean", () => {
    expect(tabPath("w1", "active")).toBe("/w/w1");
    expect(tabPath("w1", "blocked")).toBe("/w/w1?status=blocked");
    expect(tabPath("w1", "done")).toBe("/w/w1?status=done");
  });

  it("counts active as every item that is not done", () => {
    const counts = { in_progress: 3, blocked: 2, done: 7 };
    expect(tabCount(counts, "active")).toBe(5);
    expect(tabCount(counts, "blocked")).toBe(2);
    expect(tabCount(counts, "done")).toBe(7);
    expect(tabCount(undefined, "active")).toBeNull();
  });
});

describe("groupRows", () => {
  const rows = [
    makeRow(1, { status: "in_progress" }),
    makeRow(2, { status: "blocked" }),
    makeRow(3, { status: "in_progress" }),
  ];

  it("splits the active tab into two groups and keeps the API order", () => {
    const groups = groupRows(rows, "active");
    expect(groups.map((group) => group.name)).toEqual(["In progress", "Blocked"]);
    expect(groups[0]?.rows.map((row) => row.number)).toEqual([1, 3]);
    expect(groups[1]?.rows.map((row) => row.number)).toEqual([2]);
  });

  it("leaves out an empty group", () => {
    const groups = groupRows([makeRow(1, { status: "in_progress" })], "active");
    expect(groups.map((group) => group.name)).toEqual(["In progress"]);
  });

  it("gives one group for the other tabs, and none for no rows", () => {
    expect(groupRows(rows, "blocked").map((group) => group.name)).toEqual(["Blocked"]);
    expect(groupRows(rows, "done").map((group) => group.name)).toEqual(["Done recently"]);
    expect(groupRows([], "active")).toEqual([]);
  });
});

describe("formatWhen", () => {
  // Local times, so the test gives the same answer in every time zone.
  const now = new Date(2026, 10, 16, 8, 0);

  it("shows the time for today", () => {
    expect(formatWhen(new Date(2026, 10, 16, 6, 5).toISOString(), now)).toBe("06:05");
  });

  it("says Yesterday for the day before, even less than 24 hours ago", () => {
    expect(formatWhen(new Date(2026, 10, 15, 23, 30).toISOString(), now)).toBe("Yesterday");
  });

  it("shows the date for older days", () => {
    expect(formatWhen(new Date(2026, 10, 12, 12, 0).toISOString(), now)).toBe("12 Nov");
  });
});
