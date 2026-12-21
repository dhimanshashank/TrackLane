// The same rules as the API (auth.schemas.ts). The API stays the authority: this only
// saves a round trip and gives the error next to the field.

export type SignInErrors = Partial<Record<"email" | "password", string>>;
export type SignUpErrors = Partial<Record<"first_name" | "email" | "password", string>>;

const EMAIL = /^\S+@\S+\.\S+$/;
export const MIN_PASSWORD = 8;

function checkEmail(email: string) {
  const value = email.trim();
  if (!value) return "Enter your email.";
  if (!EMAIL.test(value)) return "That is not a full email address.";
  return undefined;
}

export function validateSignIn(values: { email: string; password: string }): SignInErrors {
  const errors: SignInErrors = {};
  const email = checkEmail(values.email);
  if (email) errors.email = email;
  if (!values.password) errors.password = "Enter your password.";
  return errors;
}

export function validateSignUp(values: {
  first_name: string;
  email: string;
  password: string;
}): SignUpErrors {
  const errors: SignUpErrors = {};
  if (!values.first_name.trim()) errors.first_name = "Enter your first name.";
  const email = checkEmail(values.email);
  if (email) errors.email = email;
  if (values.password.length < MIN_PASSWORD) errors.password = "Use at least 8 characters.";
  return errors;
}

export function passwordHint(length: number) {
  if (length >= MIN_PASSWORD) return "Long enough.";
  if (length > 0) return `${MIN_PASSWORD - length} more to go.`;
  return "At least 8 characters.";
}

// The first field with an error, in the order that the fields show on screen.
export function firstInvalid<K extends string>(errors: Partial<Record<K, string>>, order: K[]) {
  return order.find((name) => errors[name] !== undefined);
}
