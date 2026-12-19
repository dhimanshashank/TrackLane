import { badRequest, conflict, type HttpError } from "./errors";

// Postgres error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const INVALID_VALUE_CODES = new Set([
  "22021", // character not in repertoire: a NUL character inside text
  "22P02", // invalid text representation, e.g. 'abc' as a uuid
  "22003", // numeric value out of range
  "22007", // invalid datetime format
  "22008", // datetime field overflow
]);

// pg throws errors with `code` and `constraint` fields. A catch block gives us `unknown`,
// so check the shape before reading them.
function readDbError(err: unknown) {
  if (typeof err !== "object" || err === null) return undefined;
  if (!("code" in err) || typeof err.code !== "string") return undefined;
  const constraint =
    "constraint" in err && typeof err.constraint === "string" ? err.constraint : undefined;
  return { code: err.code, constraint };
}

export function isUniqueViolation(err: unknown, constraint: string): boolean {
  const dbError = readDbError(err);
  return dbError?.code === UNIQUE_VIOLATION && dbError.constraint === constraint;
}

// The safety net for rules a service didn't handle itself (signup turns users_email_key into
// EMAIL_TAKEN before this runs). Messages are generic: constraint names stay in our logs.
// Anything not listed, like a NOT NULL violation, is our bug and stays a 500.
export function mapDbError(err: unknown): HttpError | undefined {
  const code = readDbError(err)?.code;
  if (code === undefined) return undefined;

  if (code === UNIQUE_VIOLATION) return conflict("This already exists", "ALREADY_EXISTS");
  if (code === FOREIGN_KEY_VIOLATION) {
    return conflict("A related record is missing or still in use", "REFERENCE_CONFLICT");
  }
  if (code === CHECK_VIOLATION) return badRequest("A value is not allowed", "CONSTRAINT_VIOLATION");
  if (INVALID_VALUE_CODES.has(code)) return badRequest("A value is not valid", "INVALID_VALUE");
  return undefined;
}

// What is safe to log. The raw pg error's `detail` contains user data, such as email addresses.
export function describeDbError(err: unknown) {
  return readDbError(err);
}
