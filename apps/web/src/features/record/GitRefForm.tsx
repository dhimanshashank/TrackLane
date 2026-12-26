import { useState, type FormEvent } from "react";
import { readRepo, saveRepo } from "../../lib/last-repo";
import { writeErrorText } from "./errors";
import { useAddGitRef } from "./queries";

type Kind = "commit" | "merge_request";

const KIND_LABEL: Record<Kind, string> = { commit: "Commit", merge_request: "Merge request" };

// The same rules as the API (git-refs.schemas.ts). A reference only: never the code.
function validate(kind: Kind, ref: string, repo: string) {
  const errors: { repo?: string; ref?: string } = {};
  if (!repo.trim()) errors.repo = "Enter the repository.";
  if (kind === "commit" && !/^[0-9a-fA-F]{7,64}$/.test(ref.trim())) {
    errors.ref = "Use the commit SHA, 7 to 64 characters of 0 to 9 and a to f.";
  }
  if (kind === "merge_request" && !/^[1-9]\d{0,9}$/.test(ref.trim())) {
    errors.ref = "Use the merge request number.";
  }
  return errors;
}

export function GitRefForm({
  workspaceId,
  number,
  repoHint,
  onClose,
}: {
  workspaceId: string;
  number: number;
  // The repository of the round's branch, when it has one.
  repoHint: string | undefined;
  onClose: () => void;
}) {
  const add = useAddGitRef(workspaceId, number);
  const [kind, setKind] = useState<Kind>("commit");
  const [repo, setRepo] = useState(repoHint ?? readRepo(workspaceId));
  const [ref, setRef] = useState("");
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState<{ repo?: string; ref?: string }>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (add.isPending) return;
    const found = validate(kind, ref, repo);
    setErrors(found);
    if (found.repo || found.ref) return;

    const message = title.trim();
    add.mutate(
      {
        kind,
        repo: repo.trim(),
        ref: ref.trim(),
        ...(message ? { title: message } : {}),
      },
      {
        onSuccess: () => {
          saveRepo(workspaceId, repo.trim());
          onClose();
        },
      },
    );
  }

  const touch = () => {
    setErrors({});
    if (add.isError) add.reset();
  };

  return (
    <form
      className="gitref-form"
      onSubmit={submit}
      noValidate
      aria-label="Commit or merge request"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <div className="composer-kinds" role="group" aria-label="Kind of reference">
        {(Object.keys(KIND_LABEL) as Kind[]).map((id) => (
          <button
            key={id}
            type="button"
            className="feed-filter"
            aria-pressed={id === kind}
            onClick={() => {
              setKind(id);
              touch();
            }}
          >
            {KIND_LABEL[id]}
          </button>
        ))}
      </div>
      <div className="gitref-fields">
        <label>
          <span className="k3">Repository</span>
          <input
            className="input tl-mono"
            aria-label="Repository"
            aria-invalid={errors.repo ? true : undefined}
            value={repo}
            maxLength={500}
            placeholder="acme/app"
            onChange={(event) => {
              setRepo(event.target.value);
              touch();
            }}
          />
        </label>
        <label>
          <span className="k3">{kind === "commit" ? "Commit SHA" : "Number"}</span>
          <input
            className="input tl-mono"
            aria-label={kind === "commit" ? "Commit SHA" : "Merge request number"}
            aria-invalid={errors.ref ? true : undefined}
            value={ref}
            maxLength={64}
            autoFocus
            placeholder={kind === "commit" ? "3e9a1f0" : "42"}
            onChange={(event) => {
              setRef(event.target.value);
              touch();
            }}
          />
        </label>
      </div>
      <input
        className="input"
        aria-label="Message"
        value={title}
        maxLength={500}
        placeholder="Message or title (optional)"
        onChange={(event) => setTitle(event.target.value)}
      />
      {(errors.repo || errors.ref) && <p role="alert">{errors.ref ?? errors.repo}</p>}
      {add.isError && <p role="alert">{writeErrorText(add.error)}</p>}
      <div className="panel-actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={add.isPending}
          data-busy={add.isPending || undefined}
        >
          {add.isPending ? "Adding" : "Add reference"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <span className="k3">References only. Source code stays in your repository.</span>
      </div>
    </form>
  );
}
