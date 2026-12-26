import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import type { Workspace } from "../../api/auth";
import { Banner } from "../auth/Banner";
import { toFormFeedback } from "../auth/feedback";
import { useCreateItem } from "./queries";

// A new workspace has no items. No tour and no sample data: the one thing to do is on the page.
// A title is enough. Branch, stages and ClickUp can wait (they are in "New work item", key N).
export function FirstItem({ workspace }: { workspace: Workspace }) {
  const create = useCreateItem(workspace.id);
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string>();
  const key = `${workspace.key_prefix}-1`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const text = title.trim();
    if (!text) return setError("Give it a title first.");
    create.mutate(
      { title: text, iteration_type: "initial_integration", stages: [] },
      { onSuccess: (item) => void navigate(`/w/${workspace.id}/items/${item.number}`) },
    );
  }

  const feedback = create.isError ? toFormFeedback(create.error) : undefined;

  return (
    <section className="first-item" aria-label="Start your first item">
      {/* One round that starts, and the ones that may follow. */}
      <svg className="first-item-line" viewBox="202 230 396 20" aria-hidden="true">
        <circle cx="212" cy="240" r="8.5" />
        <path d="M220.5 240H323M337 240h76M427 240h76M517 240h61" />
        <g strokeDasharray="3 3">
          <circle cx="330" cy="240" r="6.5" />
          <circle cx="420" cy="240" r="6.5" />
          <circle cx="510" cy="240" r="6.5" />
          <rect x="579" y="231.5" width="17" height="17" rx="2.5" />
        </g>
      </svg>
      <p className="k3">Round 1 opens here</p>
      <h2>Start {key}</h2>
      <p className="k2">Everything you write goes on record in round 1.</p>
      {feedback?.banner && <Banner title={feedback.banner.title}>{feedback.banner.text}</Banner>}
      <form onSubmit={submit} noValidate>
        <label htmlFor="first-item-title" className="k2">
          Title of the first item
        </label>
        <div className="first-item-row">
          <input
            id="first-item-title"
            className="input"
            maxLength={200}
            autoComplete="off"
            placeholder="Export reports as PDF"
            aria-invalid={error ? true : undefined}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setError(undefined);
              if (create.isError) create.reset();
            }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            aria-disabled={create.isPending}
            data-busy={create.isPending || undefined}
          >
            {create.isPending ? "Starting" : `Start ${key}`}
          </button>
        </div>
        <p className={error ? "field-note-error" : "k3"} role={error ? "alert" : undefined}>
          {error ?? "A title is enough. Branch, stages and ClickUp can wait."}
        </p>
      </form>
    </section>
  );
}
