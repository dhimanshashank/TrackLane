import { useState, type FormEvent } from "react";

type Props = {
  initial: string;
  pending: boolean;
  error: string | undefined;
  onSave: (body: string) => void;
  onCancel: () => void;
  onChange: () => void; // the text changed: the parent can clear an old error
};

export function EntryEditor({ initial, pending, error, onSave, onCancel, onChange }: Props) {
  const [body, setBody] = useState(initial);
  const [empty, setEmpty] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const text = body.trim();
    if (!text) return setEmpty(true);
    // No change means no request.
    if (text === initial) return onCancel();
    onSave(text);
  }

  return (
    <form className="entry-edit" onSubmit={submit} noValidate>
      <textarea
        className="input textarea composer-text"
        aria-label="Edit entry"
        rows={3}
        maxLength={20000}
        autoFocus
        value={body}
        aria-invalid={empty ? true : undefined}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        onChange={(event) => {
          setBody(event.target.value);
          setEmpty(false);
          onChange();
        }}
      />
      {empty && <p role="alert">Write something, or cancel.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="panel-actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={pending}
          data-busy={pending || undefined}
        >
          {pending ? "Saving" : "Save"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <span className="k3">The earlier text stays in the audit log.</span>
      </div>
    </form>
  );
}
