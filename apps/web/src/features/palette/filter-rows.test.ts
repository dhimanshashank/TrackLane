import { describe, expect, it } from "vitest";
import { filterRows, type PaletteRow } from "./filter-rows";

const row = (id: string, label: string, keywords = ""): PaletteRow => ({
  id,
  label,
  hint: "Item",
  keywords,
  run: () => {},
});

const ROWS = [
  row("a", "DEMO-1  Export reports as PDF"),
  row("b", "DEMO-2  Fix login redirect"),
  row("c", "New work item", "create add"),
];

describe("filterRows", () => {
  it("shows every row for an empty or blank query", () => {
    expect(filterRows(ROWS, "")).toHaveLength(3);
    expect(filterRows(ROWS, "   ")).toHaveLength(3);
  });

  it("matches words in any order, ignoring case", () => {
    expect(filterRows(ROWS, "pdf EXPORT").map((r) => r.id)).toEqual(["a"]);
  });

  it("needs every word to match", () => {
    expect(filterRows(ROWS, "export login")).toEqual([]);
  });

  it("matches the hidden keywords but not by label alone", () => {
    expect(filterRows(ROWS, "create").map((r) => r.id)).toEqual(["c"]);
  });

  it("matches the key", () => {
    expect(filterRows(ROWS, "demo-2").map((r) => r.id)).toEqual(["b"]);
  });

  it("cuts the list at the limit", () => {
    const many = Array.from({ length: 30 }, (_, i) => row(String(i), `Item ${i}`));
    expect(filterRows(many, "")).toHaveLength(10);
    expect(filterRows(many, "", 3)).toHaveLength(3);
  });
});
