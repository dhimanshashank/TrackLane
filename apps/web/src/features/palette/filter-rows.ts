export type PaletteRow = {
  id: string;
  label: string;
  hint: string; // the right side: "Go to", "Item" or "Action"
  keywords: string; // extra words that match, but are not shown
  run: () => void;
};

// Every word of the query must appear. The order does not matter: "pdf export" finds "Export PDF".
export function filterRows(rows: PaletteRow[], query: string, limit = 10) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits =
    words.length === 0
      ? rows
      : rows.filter((row) => {
          const text = `${row.label} ${row.keywords}`.toLowerCase();
          return words.every((word) => text.includes(word));
        });
  return hits.slice(0, limit);
}
