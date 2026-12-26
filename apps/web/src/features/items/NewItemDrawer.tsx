import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import type { Workspace } from "../../api/auth";
import { readRepo, saveRepo } from "../../lib/last-repo";
import { Banner } from "../auth/Banner";
import { toFormFeedback } from "../auth/feedback";
import { Field } from "../auth/Field";
import { focusField } from "../auth/focus-field";
import { firstInvalid } from "../auth/validation";
import { tabPath } from "./helpers";
import { ITERATION, ITERATION_TYPES } from "./iterations";
import {
  buildCreateBody,
  EMPTY_FORM,
  NEW_ITEM_FIELDS,
  parseStages,
  shownBranch,
  branchHint,
  branchPlaceholder,
  validateNewItem,
  type NewItemErrors,
  type NewItemField,
  type NewItemForm,
} from "./new-item";
import { useCreateItem } from "./queries";

type Props = { workspace: Workspace; open: boolean; onClose: () => void };

// A native <dialog>: the browser traps the focus, closes it on Escape, makes the page behind it
// inert and puts the focus back on the button that opened it. The parent owns "open".
// This component stays mounted, so a draft survives Cancel. A new item clears it.
export function NewItemDrawer({ workspace, open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const stagesId = useId();
  const navigate = useNavigate();
  const create = useCreateItem(workspace.id);

  const [form, setForm] = useState<NewItemForm>(() => ({
    ...EMPTY_FORM,
    repo: readRepo(workspace.id),
  }));
  const [clientErrors, setClientErrors] = useState<NewItemErrors>({});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (formRef.current) focusField(formRef.current, "title");
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function update<K extends keyof NewItemForm>(
    key: K,
    value: NewItemForm[K],
    field?: NewItemField,
  ) {
    setForm((current) => ({ ...current, [key]: value }));
    if (field) setClientErrors((current) => ({ ...current, [field]: undefined }));
    // A new edit makes the error of the last try out of date.
    if (create.isError) create.reset();
  }

  const feedback = create.isError ? toFormFeedback(create.error) : undefined;
  const serverErrors: Record<string, string | undefined> = feedback?.fieldErrors ?? {};
  const error = (field: NewItemField) => clientErrors[field] ?? serverErrors[field];
  // A field error for a name that has no field here still needs to be shown.
  const strayField = Object.keys(serverErrors).some(
    (name) => !(NEW_ITEM_FIELDS as readonly string[]).includes(name),
  );
  const banner =
    feedback?.banner ??
    (strayField ? { title: "Check the form", text: "The server did not accept it." } : undefined);

  const stageCount = parseStages(form.stages).length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A second Enter or click while the first request runs must not make a second item.
    if (create.isPending) return;

    const formElement = event.currentTarget;
    const found = validateNewItem(form);
    setClientErrors(found);
    const first = firstInvalid(found, [...NEW_ITEM_FIELDS]);
    if (first) {
      focusField(formElement, first);
      return;
    }

    const body = buildCreateBody(form);
    create.mutate(body, {
      onSuccess: (item) => {
        if (body.branch) saveRepo(workspace.id, body.branch.repo);
        // The repository stays for the next item. Everything else starts empty.
        setForm({ ...EMPTY_FORM, repo: form.repo.trim() });
        setClientErrors({});
        create.reset();
        onClose();
        // The new item is at the top of the active list. "fresh" lets that row show itself.
        void navigate(tabPath(workspace.id, "active"), { state: { fresh: item.number } });
      },
    });
  }

  return (
    <dialog
      ref={dialogRef}
      className="drawer"
      aria-labelledby={`${stagesId}-title`}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dark area outside the panel lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form ref={formRef} className="drawer-form" onSubmit={submit} noValidate>
        <header className="drawer-head">
          <h2 id={`${stagesId}-title`}>New work item</h2>
          <span className="tl-mono k3">{workspace.key_prefix}</span>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <svg className="icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        <div className="drawer-body">
          {banner && <Banner title={banner.title}>{banner.text}</Banner>}

          <Field
            label="Title"
            name="title"
            value={form.title}
            maxLength={200}
            placeholder="What are you working on?"
            autoComplete="off"
            error={error("title")}
            onChange={(event) => update("title", event.target.value, "title")}
          />

          <fieldset className="type-group">
            <legend>Round 1 is</legend>
            {ITERATION_TYPES.map((type) => (
              <label key={type} className="type-option">
                <input
                  type="radio"
                  name="iteration_type"
                  value={type}
                  checked={form.type === type}
                  onChange={() => update("type", type)}
                />
                <span className={`type-swatch tone-${ITERATION[type].tone}`} aria-hidden="true" />
                {ITERATION[type].label}
              </label>
            ))}
          </fieldset>

          <Field
            label="Branch"
            name="branch"
            mono
            value={shownBranch(form)}
            placeholder={branchPlaceholder(form)}
            autoComplete="off"
            hint={branchHint(form)}
            error={error("branch")}
            onChange={(event) => {
              update("branch", event.target.value, "branch");
              // The repository was only missing because of the branch.
              if (!event.target.value.trim()) update("repo", form.repo, "repo");
            }}
          />
          <Field
            label="Repository"
            name="repo"
            mono
            value={form.repo}
            placeholder="group/project"
            autoComplete="off"
            hint="Needed with a branch"
            error={error("repo")}
            onChange={(event) => update("repo", event.target.value, "repo")}
          />
          <Field
            label="ClickUp ID"
            optional
            name="clickup_task_id"
            mono
            value={form.clickup}
            placeholder="CU-86c9a4"
            autoComplete="off"
            error={error("clickup_task_id")}
            onChange={(event) => update("clickup", event.target.value, "clickup_task_id")}
          />

          <div className="field">
            <label htmlFor={stagesId}>
              Stages <span className="k3">one per line</span>
            </label>
            <textarea
              id={stagesId}
              name="stages"
              className="input textarea"
              rows={4}
              value={form.stages}
              placeholder="You can add these later"
              aria-invalid={error("stages") ? true : undefined}
              aria-describedby={`${stagesId}-note`}
              onChange={(event) => update("stages", event.target.value, "stages")}
            />
            <span
              id={`${stagesId}-note`}
              className="field-note field-note-error"
              aria-live="polite"
            >
              {error("stages")}
            </span>
          </div>
        </div>

        <footer className="drawer-foot">
          <span className="k3 drawer-summary">
            {stageCount > 0
              ? `Round 1 opens with ${stageCount} ${stageCount === 1 ? "stage" : "stages"}`
              : "Round 1 opens now"}
          </span>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={create.isPending}
            data-busy={create.isPending || undefined}
          >
            {create.isPending ? "Starting" : "Start work item"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
