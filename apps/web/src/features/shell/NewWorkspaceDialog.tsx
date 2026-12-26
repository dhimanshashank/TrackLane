import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Banner } from "../auth/Banner";
import { toFormFeedback } from "../auth/feedback";
import { Field } from "../auth/Field";
import { focusField } from "../auth/focus-field";
import { firstInvalid } from "../auth/validation";
import { useCreateWorkspace } from "./queries";
import {
  EMPTY_WORKSPACE_FORM,
  normalizePrefix,
  suggestPrefix,
  validateWorkspace,
  type WorkspaceErrors,
  type WorkspaceForm,
} from "./new-workspace";

type Props = { open: boolean; onClose: () => void };

// A native <dialog>, like the new item drawer. The prefix follows the name until the person
// types in the prefix field themself.
export function NewWorkspaceDialog({ open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const navigate = useNavigate();
  const create = useCreateWorkspace();

  const [form, setForm] = useState<WorkspaceForm>(EMPTY_WORKSPACE_FORM);
  const [prefixEdited, setPrefixEdited] = useState(false);
  const [clientErrors, setClientErrors] = useState<WorkspaceErrors>({});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (formRef.current) focusField(formRef.current, "name");
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function changeName(name: string) {
    setForm((current) => ({
      name,
      key_prefix: prefixEdited ? current.key_prefix : suggestPrefix(name),
    }));
    setClientErrors((current) => ({ ...current, name: undefined, key_prefix: undefined }));
    if (create.isError) create.reset();
  }

  function changePrefix(raw: string) {
    setPrefixEdited(true);
    setForm((current) => ({ ...current, key_prefix: normalizePrefix(raw) }));
    setClientErrors((current) => ({ ...current, key_prefix: undefined }));
    if (create.isError) create.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A second Enter while the first request runs must not make a second workspace.
    if (create.isPending) return;

    const found = validateWorkspace(form);
    setClientErrors(found);
    const first = firstInvalid(found, ["name", "key_prefix"]);
    if (first) {
      focusField(event.currentTarget, first);
      return;
    }

    create.mutate(
      { name: form.name.trim(), key_prefix: form.key_prefix },
      {
        onSuccess: (workspace) => {
          setForm(EMPTY_WORKSPACE_FORM);
          setPrefixEdited(false);
          setClientErrors({});
          create.reset();
          onClose();
          void navigate(`/w/${workspace.id}`);
        },
      },
    );
  }

  const feedback = create.isError ? toFormFeedback(create.error) : undefined;
  const serverErrors: Record<string, string | undefined> = feedback?.fieldErrors ?? {};
  const prefix = form.key_prefix || "KEY";

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form ref={formRef} className="modal-form" onSubmit={submit} noValidate>
        <h2 id={titleId}>New workspace</h2>
        <p className="k2">
          A workspace has its own items and its own key. Your other workspaces stay as they are.
        </p>

        {feedback?.banner && <Banner title={feedback.banner.title}>{feedback.banner.text}</Banner>}

        <Field
          label="Name"
          name="name"
          value={form.name}
          maxLength={100}
          placeholder="Side projects"
          autoComplete="off"
          error={clientErrors.name ?? serverErrors.name}
          onChange={(event) => changeName(event.target.value)}
        />
        <Field
          label="Key"
          name="key_prefix"
          mono
          value={form.key_prefix}
          maxLength={5}
          placeholder="SP"
          autoComplete="off"
          hint={`2 to 5 letters. Items are called ${prefix}-1, ${prefix}-2.`}
          error={clientErrors.key_prefix ?? serverErrors.key_prefix}
          onChange={(event) => changePrefix(event.target.value)}
        />

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            aria-disabled={create.isPending}
            data-busy={create.isPending || undefined}
          >
            {create.isPending ? "Creating" : "Create workspace"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
