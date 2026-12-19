import { z } from "zod";
import { badRequest } from "./errors";

// Where a page ended: the last row's sort values. `ts` has microseconds, because a JS Date keeps
// only milliseconds and would make the next page skip rows.
const cursorSchema = z.object({
  ts: z.iso.datetime({ precision: 6 }),
  id: z.uuid(),
});

export type Cursor = z.infer<typeof cursorSchema>;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

// Clients can send anything here, so a bad cursor is their error (400), not ours (500).
export function decodeCursor(value: string): Cursor {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
  } catch {
    throw badRequest("Invalid cursor", "INVALID_CURSOR");
  }
}
