export type WorkspaceForm = { name: string; key_prefix: string };
export type WorkspaceErrors = Partial<Record<keyof WorkspaceForm, string>>;

export const EMPTY_WORKSPACE_FORM: WorkspaceForm = { name: "", key_prefix: "" };

// Capital letters only, at most five: what the database accepts (2 to 5, A to Z).
export function normalizePrefix(raw: string) {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 5);
}

// "Side projects" -> "SP". One word: its first letters. A name without letters: nothing.
export function suggestPrefix(name: string) {
  const words = name.match(/[A-Za-z]+/g) ?? [];
  if (words.length === 0) return "";
  if (words.length === 1) return normalizePrefix(words[0]!.slice(0, 3));
  return normalizePrefix(words.map((word) => word[0]).join(""));
}

export function validateWorkspace(form: WorkspaceForm): WorkspaceErrors {
  const errors: WorkspaceErrors = {};
  if (!form.name.trim()) errors.name = "Enter a name.";
  if (!/^[A-Z]{2,5}$/.test(form.key_prefix)) errors.key_prefix = "Use 2 to 5 letters.";
  return errors;
}
