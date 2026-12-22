import type { Database } from "@tracklane/db";
import { toKey } from "../../lib/item-key";
import { addRowDetails } from "../work-items/list-rows";
import * as meRepo from "./me.repository";

const RECENT_LIMIT = 8;
const OPEN_LIMIT = 3;

// The profile page (U3): where the user left off, and what they wrote.
export async function getActivity(db: Database, userId: string) {
  const [counts, recent, open] = await Promise.all([
    meRepo.countOwnEntries(db, userId),
    meRepo.recentOwnEntries(db, userId, RECENT_LIMIT),
    meRepo.openItemsWrittenIn(db, userId, OPEN_LIMIT),
  ]);

  const byKind = { progress: 0, decision: 0, blocker: 0, context: 0 };
  let total = 0;
  let since: Date | null = null;
  for (const row of counts) {
    byKind[row.kind as keyof typeof byKind] = row.count;
    total += row.count;
    if (row.first_at && (!since || row.first_at < since)) since = row.first_at;
  }

  const rows = open.map(({ key_prefix, wrote_at: _, ...item }) => ({
    ...item,
    key: toKey(key_prefix, item.number),
  }));

  return {
    totals: { entries: total, by_kind: byKind, since },
    open_items: await addRowDetails(db, rows),
    recent: recent.map(({ key_prefix, number, ...entry }) => ({
      ...entry,
      number,
      key: toKey(key_prefix, number),
    })),
  };
}
