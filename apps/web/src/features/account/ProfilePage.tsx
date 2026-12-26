import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { User } from "../../api/auth";
import { SkeletonLines } from "../../components/Skeleton";
import { accountLine, isDemoUser } from "../../lib/demo";
import { useDocumentTitle } from "../../lib/document-title";
import { useDelayed } from "../../lib/use-delayed";
import { Banner } from "../auth/Banner";
import { Field } from "../auth/Field";
import { focusField } from "../auth/focus-field";
import { useSession } from "../auth/session";
import { formatWhen } from "../items/helpers";
import { ITERATION } from "../items/iterations";
import { fullName, initials } from "../shell/AccountMenu";
import { useWorkspaces } from "../shell/queries";
import { useWorkspace } from "../shell/workspace-context";
import { formatDayYear } from "./devices";
import { saveErrorText } from "./errors";
import { useActivity, useMembers, useUpdateMe } from "./queries";

export function ProfilePage() {
  useDocumentTitle("Profile");
  const user = useSession().data;
  if (!user) return null;

  return (
    <div className="account-page">
      <ProfileHeader user={user} />
      <WhereYouLeftOff />
      <WhatYouWrote />
      <WorkspacesList />
    </div>
  );
}

function ProfileHeader({ user }: { user: User }) {
  const workspace = useWorkspace();
  const members = useMembers(workspace.id);
  const update = useUpdateMe();
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState(user.first_name);
  const [last, setLast] = useState(user.last_name ?? "");
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  const since = members.data?.find((member) => member.user_id === user.id)?.joined_at;

  function open() {
    setFirst(user.first_name);
    setLast(user.last_name ?? "");
    setError(undefined);
    setSaved(false);
    update.reset();
    setEditing(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending) return;
    if (!first.trim()) {
      setError("Enter your first name.");
      focusField(event.currentTarget, "first_name");
      return;
    }
    update.mutate(
      { first_name: first.trim(), last_name: last.trim() || null },
      {
        onSuccess: () => {
          setEditing(false);
          setSaved(true);
        },
      },
    );
  }

  return (
    <header className="profile-head">
      <span className="avatar avatar-lg" aria-hidden="true">
        {initials(user)}
      </span>
      <div className="profile-main">
        <div className="account-row">
          <h1>{fullName(user)}</h1>
          {!editing && (
            <button type="button" className="btn btn-secondary" onClick={open}>
              Edit profile
            </button>
          )}
        </div>
        {saved && (
          <p className="k2" role="status">
            Saved. Entries you wrote now show the new name.
          </p>
        )}
        {editing ? (
          <form onSubmit={submit} noValidate>
            {update.isError && <Banner title={saveErrorText(update.error)} />}
            <div className="field-pair">
              <Field
                label="First name"
                name="first_name"
                maxLength={100}
                value={first}
                error={error}
                onChange={(event) => {
                  setFirst(event.target.value);
                  setError(undefined);
                }}
              />
              <Field
                label="Last name"
                optional
                name="last_name"
                maxLength={100}
                value={last}
                onChange={(event) => setLast(event.target.value)}
              />
            </div>
            {!isDemoUser(user) && (
              <p className="k3">
                Your email and password are in{" "}
                <Link className="link" to={`/w/${workspace.id}/settings`}>
                  Settings
                </Link>
                .
              </p>
            )}
            <div className="save-bar">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={update.isPending}
                data-busy={update.isPending || undefined}
              >
                {update.isPending ? "Saving" : "Save"}
              </button>
            </div>
          </form>
        ) : (
          <dl className="profile-facts">
            <div>
              <dt>{isDemoUser(user) ? "Account" : "Email"}</dt>
              <dd>{accountLine(user)}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>
                {workspace.role === "owner" ? "Owner" : "Member"} of {workspace.name}
              </dd>
            </div>
            {since && (
              <div>
                <dt>Member since</dt>
                <dd>{formatDayYear(since)}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </header>
  );
}

function WhereYouLeftOff() {
  const activity = useActivity();
  const items = activity.data?.open_items ?? [];
  const skeleton = useDelayed(activity.isPending);

  return (
    <section className="account-section" aria-labelledby="left-off">
      <header>
        <h2 id="left-off">Where you left off</h2>
        <p className="k2">Open rounds you last wrote in</p>
      </header>
      {skeleton && (
        <div role="status" aria-label="Loading your activity">
          <SkeletonLines widths={["62%", "48%", "55%"]} />
        </div>
      )}
      {activity.isError && <p className="k2">We could not load your activity.</p>}
      {activity.data && items.length === 0 && (
        <p className="k2">Nothing is open. Start a round on an item to see it here.</p>
      )}
      <ul className="left-off">
        {items.map((item) => {
          const round = item.current_iteration;
          const type = round ? ITERATION[round.type] : null;
          return (
            <li key={item.id}>
              <Link to={`/w/${item.workspace_id}/items/${item.number}`}>
                <span className="tl-mono k2">{item.key}</span>
                <span className="item-title">{item.title}</span>
                <span className="k3">
                  {round && type ? `R${round.position} ${type.label}` : ""}
                  {item.next_stage ? ` · next ${item.next_stage.name}` : ""}
                  {` · ${item.stage_progress.done}/${item.stage_progress.total}`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const KINDS = [
  ["progress", "Progress"],
  ["decision", "Decisions"],
  ["blocker", "Blockers"],
  ["context", "Context"],
] as const;

function WhatYouWrote() {
  const activity = useActivity();
  const now = new Date();
  const data = activity.data;
  if (!data) return null;

  const since = data.totals.since
    ? new Intl.DateTimeFormat("en-GB", { month: "long" }).format(new Date(data.totals.since))
    : null;

  return (
    <section className="account-section" aria-labelledby="wrote">
      <header>
        <h2 id="wrote">What you wrote</h2>
        <p className="k2">
          {data.totals.entries} {data.totals.entries === 1 ? "entry" : "entries"}
          {since ? ` since ${since}` : ""}
        </p>
      </header>
      <ul className="kind-totals">
        {KINDS.map(([id, name]) => (
          <li key={id}>
            <span className="k2">{name}</span>
            <span className="tl-mono">{data.totals.by_kind[id]}</span>
          </li>
        ))}
      </ul>
      <ul className="recent-list">
        {data.recent.map((entry) => (
          <li key={entry.id}>
            <span className="k2">{entry.kind}</span>
            <span>{entry.excerpt}</span>
            <Link className="tl-mono k3" to={`/w/${entry.workspace_id}/items/${entry.number}`}>
              {entry.key} R{entry.round}
            </Link>
            <time className="k3 tl-mono" dateTime={entry.created_at}>
              {formatWhen(entry.created_at, now)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WorkspacesList() {
  const workspaces = useWorkspaces();

  return (
    <section className="account-section" aria-labelledby="spaces">
      <header>
        <h2 id="spaces">Workspaces</h2>
      </header>
      <ul className="space-list">
        {(workspaces.data ?? []).map((space) => (
          <li key={space.id}>
            <Link to={`/w/${space.id}`}>
              <span>{space.name}</span>
              <span className="k3">
                {space.item_count === undefined
                  ? ""
                  : `${space.item_count} ${space.item_count === 1 ? "item" : "items"}`}
              </span>
              <span className="tl-mono k3">{space.key_prefix}</span>
              <span className="tag">{space.role}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
