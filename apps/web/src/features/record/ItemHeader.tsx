import { useState, type FormEvent } from "react";
import type { RecordItem } from "../../api/record";
import { writeErrorText } from "./errors";
import { formatOpened } from "./helpers";
import { useUpdateItem } from "./queries";

type Props = {
  workspaceId: string;
  item: RecordItem;
  roundCount: number;
  titleRef?: React.Ref<HTMLHeadingElement>;
};

export function ItemHeader({ workspaceId, item, roundCount, titleRef }: Props) {
  const update = useUpdateItem(workspaceId, item.number);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [titleError, setTitleError] = useState<string>();

  function startEdit() {
    setTitle(item.title);
    setDescription(item.description ?? "");
    setTitleError(undefined);
    update.reset();
    setEditing(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending) return;
    const nextTitle = title.trim();
    const nextDescription = description.trim();
    if (!nextTitle) return setTitleError("Give the item a title.");
    if (nextTitle.length > 200) return setTitleError("Use at most 200 characters.");

    // Only the fields that changed. No change means no request.
    const patch: { title?: string; description?: string | null } = {};
    if (nextTitle !== item.title) patch.title = nextTitle;
    if (nextDescription !== (item.description ?? "")) patch.description = nextDescription || null;
    if (Object.keys(patch).length === 0) return setEditing(false);

    update.mutate(patch, { onSuccess: () => setEditing(false) });
  }

  if (editing) {
    return (
      <form className="item-head" onSubmit={submit} noValidate>
        <input
          className="input item-title-input"
          aria-label="Title"
          aria-invalid={titleError ? true : undefined}
          value={title}
          maxLength={200}
          autoFocus
          onChange={(event) => {
            setTitle(event.target.value);
            setTitleError(undefined);
          }}
        />
        {titleError && <p role="alert">{titleError}</p>}
        <textarea
          className="input textarea"
          aria-label="Description"
          rows={2}
          maxLength={10000}
          value={description}
          placeholder="One line about the work"
          onChange={(event) => setDescription(event.target.value)}
        />
        {update.isError && <p role="alert">{writeErrorText(update.error)}</p>}
        <div className="panel-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={update.isPending}
            data-busy={update.isPending || undefined}
          >
            {update.isPending ? "Saving" : "Save"}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="item-head">
      <div className="item-title-row">
        <h1 ref={titleRef} tabIndex={-1}>
          {item.title}
        </h1>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Edit title and description"
          onClick={startEdit}
        >
          Edit
        </button>
      </div>
      {item.description && <p className="k2">{item.description}</p>}
      <p className="k3 tl-mono item-meta">
        <span>Opened {formatOpened(item.created_at)}</span>
        <span>
          {roundCount} {roundCount === 1 ? "round" : "rounds"}
        </span>
        {item.external_source === "clickup" && item.external_id && <span>{item.external_id}</span>}
      </p>
    </div>
  );
}
