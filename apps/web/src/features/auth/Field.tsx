import { useId, useState, type InputHTMLAttributes } from "react";

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className" | "type"> & {
  name: string;
};

type FieldProps = InputProps & {
  label: string;
  optional?: boolean;
  error?: string;
  hint?: string;
  type?: "text" | "email";
  mono?: boolean;
};

// Every field has a visible label, and its note (hint or error) is linked with aria-describedby.
export function Field({ label, optional, error, hint, type = "text", mono, ...input }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;

  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="k3"> optional</span>}
      </label>
      <input
        id={id}
        className={mono ? "input tl-mono" : "input"}
        type={type}
        aria-invalid={error ? true : undefined}
        aria-describedby={noteId}
        {...input}
      />
      <span
        id={noteId}
        className={error ? "field-note field-note-error" : "field-note"}
        aria-live="polite"
      >
        {error ?? hint}
      </span>
    </div>
  );
}

type PasswordFieldProps = InputProps & {
  label?: string;
  error?: string;
  hint?: string;
};

export function PasswordField({ label = "Password", error, hint, ...input }: PasswordFieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const [shown, setShown] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input input-with-action"
        type={shown ? "text" : "password"}
        maxLength={128}
        aria-invalid={error ? true : undefined}
        aria-describedby={noteId}
        onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
        onBlur={() => setCapsLock(false)}
        {...input}
      />
      <button
        type="button"
        className="peek"
        onClick={() => setShown((value) => !value)}
        aria-label={shown ? "Hide password" : "Show password"}
      >
        {shown ? "Hide" : "Show"}
      </button>
      <span
        id={noteId}
        className={error ? "field-note field-note-error" : "field-note"}
        aria-live="polite"
      >
        {error ?? (capsLock ? "Caps Lock is on." : hint)}
      </span>
    </div>
  );
}
