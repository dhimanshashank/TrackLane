// Postgres error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
const UNIQUE_VIOLATION = "23505";

// pg throws errors with `code` and `constraint` fields. A catch block gives us `unknown`,
// so check the shape before reading them.
export function isUniqueViolation(err: unknown, constraint: string): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === UNIQUE_VIOLATION &&
    "constraint" in err &&
    err.constraint === constraint
  );
}
