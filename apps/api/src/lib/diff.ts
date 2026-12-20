// Compares a PATCH body with the stored row. Returns the old and new values of the fields that
// really change, or undefined when nothing does. Events store exactly this (D1).
export function diffFields<P extends object, K extends keyof P & string>(
  current: Record<K, unknown>,
  patch: P,
  fields: readonly K[],
) {
  const changed = fields.filter(
    (field) => patch[field] !== undefined && patch[field] !== current[field],
  );
  if (changed.length === 0) return undefined;

  return {
    before: Object.fromEntries(changed.map((field) => [field, current[field]])),
    after: Object.fromEntries(changed.map((field) => [field, patch[field]])) as Partial<Pick<P, K>>,
  };
}
