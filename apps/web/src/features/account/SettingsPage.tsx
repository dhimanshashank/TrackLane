import { useState, type FormEvent } from "react";
import type { User } from "../../api/auth";
import { SkeletonLines } from "../../components/Skeleton";
import { accountLine, DEMO_ACCOUNT, isDemoUser } from "../../lib/demo";
import { useDocumentTitle } from "../../lib/document-title";
import { useSidebarSlim } from "../../lib/sidebar";
import { useTheme } from "../../lib/theme";
import { useDelayed } from "../../lib/use-delayed";
import { Banner } from "../auth/Banner";
import { Field, PasswordField } from "../auth/Field";
import { focusField } from "../auth/focus-field";
import { useSession } from "../auth/session";
import { MIN_PASSWORD } from "../auth/validation";
import { normalizePrefix, validateWorkspace } from "../shell/new-workspace";
import { useWorkspace } from "../shell/workspace-context";
import { deviceName, formatDayYear, sessionWhen } from "./devices";
import { errorField, saveErrorText } from "./errors";
import {
  useChangePassword,
  useMembers,
  useSessions,
  useSignOutOthers,
  useUpdateMe,
  useUpdateWorkspace,
} from "./queries";
import { fullName, initials } from "../shell/AccountMenu";

export function SettingsPage() {
  useDocumentTitle("Settings");
  const session = useSession();
  const user = session.data;
  if (!user) return null;

  return (
    <div className="account-page">
      <h1>Settings</h1>
      <DetailsSection user={user} />
      <PreferencesSection />
      {/* A demo has no password that the visitor knows. */}
      {!isDemoUser(user) && <SecuritySection />}
      <WorkspaceSection />
      <MembersSection user={user} />
    </div>
  );
}

function Section({
  id,
  title,
  text,
  children,
}: {
  id: string;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <section className="account-section" aria-labelledby={`${id}-title`}>
      <header>
        <h2 id={`${id}-title`}>{title}</h2>
        <p className="k2">{text}</p>
      </header>
      <div className="account-card">{children}</div>
    </section>
  );
}

function SaveBar({
  dirty,
  pending,
  saved,
  onDiscard,
}: {
  dirty: boolean;
  pending: boolean;
  saved: boolean;
  onDiscard: () => void;
}) {
  return (
    <div className="save-bar">
      <span className="k2" role="status">
        {dirty ? "Unsaved changes" : saved ? "Saved." : ""}
      </span>
      {dirty && (
        <button type="button" className="btn btn-secondary" onClick={onDiscard}>
          Discard
        </button>
      )}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={!dirty || pending}
        data-busy={pending || undefined}
      >
        {pending ? "Saving" : "Save changes"}
      </button>
    </div>
  );
}

function DetailsSection({ user }: { user: User }) {
  const update = useUpdateMe();
  const [first, setFirst] = useState(user.first_name);
  const [last, setLast] = useState(user.last_name ?? "");
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();
  const dirty =
    first.trim() !== user.first_name || last.trim() !== (user.last_name ?? "") || emailChanged;

  const touch = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setSaved(false);
    setErrors({});
    if (update.isError) update.reset();
  };

  function discard() {
    setFirst(user.first_name);
    setLast(user.last_name ?? "");
    setEmail(user.email);
    setPassword("");
    setErrors({});
    update.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending || !dirty) return;

    const found: Record<string, string> = {};
    if (!first.trim()) found.first_name = "Enter your first name.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = "That is not a full email address.";
    if (emailChanged && !password) found.current_password = "Enter your current password.";
    setErrors(found);
    const name = ["first_name", "email", "current_password"].find((key) => found[key]);
    if (name) {
      focusField(event.currentTarget, name);
      return;
    }

    update.mutate(
      {
        first_name: first.trim(),
        last_name: last.trim() || null,
        ...(emailChanged ? { email: email.trim(), current_password: password } : {}),
      },
      {
        onSuccess: () => {
          setPassword("");
          setSaved(true);
        },
      },
    );
  }

  const field = update.isError ? errorField(update.error) : undefined;
  const serverText = update.isError ? saveErrorText(update.error) : undefined;
  const banner = update.isError && !field ? serverText : undefined;
  const note = (name: string) => errors[name] ?? (field === name ? serverText : undefined);

  return (
    <Section
      id="details"
      title="Details"
      text="How you sign in, and the name on everything you write."
    >
      <form onSubmit={submit} noValidate>
        {banner && <Banner title={banner} />}
        <div className="field-pair">
          <Field
            label="First name"
            name="first_name"
            autoComplete="given-name"
            maxLength={100}
            value={first}
            error={note("first_name")}
            onChange={(event) => touch(setFirst)(event.target.value)}
          />
          <Field
            label="Last name"
            optional
            name="last_name"
            autoComplete="family-name"
            maxLength={100}
            value={last}
            onChange={(event) => touch(setLast)(event.target.value)}
          />
        </div>
        {isDemoUser(user) ? (
          <p className="k2 demo-account">
            {DEMO_ACCOUNT}. To keep your work, create an account of your own.
          </p>
        ) : (
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            hint="You sign in with it. Nobody else sees it until invites arrive in a later version."
            error={note("email")}
            onChange={(event) => touch(setEmail)(event.target.value)}
          />
        )}
        {emailChanged && (
          <PasswordField
            label="Current password"
            name="current_password"
            autoComplete="current-password"
            value={password}
            hint="We ask for it before the email changes."
            error={note("current_password")}
            onChange={(event) => touch(setPassword)(event.target.value)}
          />
        )}
        <SaveBar dirty={dirty} pending={update.isPending} saved={saved} onDiscard={discard} />
      </form>
    </Section>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="segmented">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.name}
        </button>
      ))}
    </div>
  );
}

const SHORTCUTS: [string, string[]][] = [
  ["Open search and commands", ["Ctrl", "K"]],
  ["New work item", ["N"]],
  ["Filter the list", ["/"]],
  ["Write an entry on an item", ["L"]],
  ["Write progress, a decision, a blocker or context", ["1", "2", "3", "4"]],
  ["Close a panel or menu", ["Esc"]],
];

function PreferencesSection() {
  const [theme, toggleTheme] = useTheme();
  const [slim, toggleSlim] = useSidebarSlim();

  return (
    <Section id="preferences" title="Preferences" text="Kept on this device.">
      <dl className="pref-list">
        <div>
          <dt>
            Theme<span className="k3">Dark is the default.</span>
          </dt>
          <dd>
            <Choice
              label="Theme"
              value={theme}
              options={[
                { id: "dark", name: "Dark" },
                { id: "light", name: "Light" },
              ]}
              onChange={(id) => id !== theme && toggleTheme()}
            />
          </dd>
        </div>
        <div>
          <dt>
            Sidebar<span className="k3">Collapsed keeps the icons and item keys.</span>
          </dt>
          <dd>
            <Choice
              label="Sidebar"
              value={slim ? "collapsed" : "expanded"}
              options={[
                { id: "expanded", name: "Expanded" },
                { id: "collapsed", name: "Collapsed" },
              ]}
              onChange={(id) => (id === "collapsed") !== slim && toggleSlim()}
            />
          </dd>
        </div>
      </dl>
      <h3 className="account-sub">Keyboard</h3>
      <ul className="shortcut-list">
        {SHORTCUTS.map(([what, keys]) => (
          <li key={what}>
            <span>{what}</span>
            <span>
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function SecuritySection() {
  const change = useChangePassword();
  const sessions = useSessions();
  const signOutOthers = useSignOutOthers();
  const skeleton = useDelayed(sessions.isPending);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<number | null>(null);
  const now = new Date();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (change.isPending) return;

    const found: Record<string, string> = {};
    if (!current) found.current_password = "Enter your current password.";
    if (next.length < MIN_PASSWORD) found.new_password = "Use at least 8 characters.";
    setErrors(found);
    const name = ["current_password", "new_password"].find((key) => found[key]);
    if (name) {
      focusField(event.currentTarget, name);
      return;
    }

    change.mutate(
      { current_password: current, new_password: next },
      {
        onSuccess: (result) => {
          setCurrent("");
          setNext("");
          setDone(result.signed_out);
        },
      },
    );
  }

  const field = change.isError ? errorField(change.error) : undefined;
  const text = change.isError ? saveErrorText(change.error) : undefined;
  const others = (sessions.data ?? []).filter((item) => !item.current);

  return (
    <Section id="security" title="Security" text="Your password and every place you are signed in.">
      <form onSubmit={submit} noValidate>
        <h3 className="account-sub">Change password</h3>
        {change.isError && !field && <Banner title={text ?? ""} />}
        <PasswordField
          label="Current password"
          name="current_password"
          autoComplete="current-password"
          value={current}
          error={errors.current_password ?? (field === "current_password" ? text : undefined)}
          onChange={(event) => {
            setCurrent(event.target.value);
            setDone(null);
            setErrors({});
            if (change.isError) change.reset();
          }}
        />
        <PasswordField
          label="New password"
          name="new_password"
          autoComplete="new-password"
          value={next}
          hint="At least 8 characters. Changing it signs out your other devices."
          error={errors.new_password}
          onChange={(event) => {
            setNext(event.target.value);
            setDone(null);
            setErrors({});
          }}
        />
        <div className="save-bar">
          <span className="k2" role="status">
            {done === null
              ? ""
              : done === 0
                ? "Password changed."
                : `Password changed. Your ${done} other ${done === 1 ? "device was" : "devices were"} signed out.`}
          </span>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={change.isPending}
            data-busy={change.isPending || undefined}
          >
            {change.isPending ? "Changing" : "Change password"}
          </button>
        </div>
      </form>

      <div className="account-rule" />
      <div className="account-row">
        <h3 className="account-sub">Signed in</h3>
        {others.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={signOutOthers.isPending}
            data-busy={signOutOthers.isPending || undefined}
            onClick={() => signOutOthers.mutate()}
          >
            {signOutOthers.isPending ? "Signing out" : "Sign out of other devices"}
          </button>
        )}
      </div>
      {skeleton && (
        <div role="status" aria-label="Loading your devices">
          <SkeletonLines widths={["40%", "28%"]} />
        </div>
      )}
      {sessions.isError && <p className="k2">We could not load your devices.</p>}
      {signOutOthers.isError && <p role="alert">{saveErrorText(signOutOthers.error)}</p>}
      <ul className="device-list">
        {(sessions.data ?? []).map((item) => (
          <li key={item.id}>
            <span>
              {deviceName(item.user_agent)}
              {item.current && <span className="tag">This device</span>}
              <span className="k3">{sessionWhen(item, now)}</span>
            </span>
          </li>
        ))}
      </ul>
      {sessions.data && others.length === 0 && <p className="k2">Only this device is signed in.</p>}
    </Section>
  );
}

function WorkspaceSection() {
  const workspace = useWorkspace();
  const update = useUpdateWorkspace(workspace.id);
  const owner = workspace.role === "owner";
  const [name, setName] = useState(workspace.name);
  const [prefix, setPrefix] = useState(workspace.key_prefix);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const dirty = name.trim() !== workspace.name || prefix !== workspace.key_prefix;
  const prefixChanged = prefix !== workspace.key_prefix;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending || !dirty) return;

    const found = validateWorkspace({ name, key_prefix: prefix });
    setErrors(found);
    const first = found.name ? "name" : found.key_prefix ? "key_prefix" : undefined;
    if (first) {
      focusField(event.currentTarget, first);
      return;
    }

    update.mutate(
      {
        ...(name.trim() !== workspace.name ? { name: name.trim() } : {}),
        ...(prefixChanged ? { key_prefix: prefix } : {}),
      },
      { onSuccess: () => setSaved(true) },
    );
  }

  const edit = (apply: () => void) => {
    apply();
    setSaved(false);
    setErrors({});
    if (update.isError) update.reset();
  };

  return (
    <Section
      id="workspace"
      title={workspace.name}
      text="The name people see, and the letters in front of every item number."
    >
      {!owner && <p className="k2">Only the workspace owner can change these.</p>}
      <form onSubmit={submit} noValidate>
        {update.isError && <Banner title={saveErrorText(update.error)} />}
        <Field
          label="Workspace name"
          name="name"
          maxLength={100}
          value={name}
          disabled={!owner}
          error={errors.name}
          onChange={(event) => edit(() => setName(event.target.value))}
        />
        <Field
          label="Key prefix"
          name="key_prefix"
          mono
          maxLength={5}
          value={prefix}
          disabled={!owner}
          hint="2 to 5 capital letters. Every item key changes with it."
          error={errors.key_prefix}
          onChange={(event) => edit(() => setPrefix(normalizePrefix(event.target.value)))}
        />
        {prefixChanged && /^[A-Z]{2,5}$/.test(prefix) && (
          <p className="k2 key-preview">
            <span className="tl-mono">{workspace.key_prefix}-14</span>
            <span aria-hidden="true"> to </span>
            <span className="tl-mono">{prefix}-14</span>. Branch names and commit messages that
            already say {workspace.key_prefix}-14 stay as they are.
          </p>
        )}
        {owner && (
          <SaveBar
            dirty={dirty}
            pending={update.isPending}
            saved={saved}
            onDiscard={() => {
              setName(workspace.name);
              setPrefix(workspace.key_prefix);
              setErrors({});
              update.reset();
            }}
          />
        )}
      </form>
      <p className="k3 account-note">Deleting a workspace or an account arrives in v0.2.</p>
    </Section>
  );
}

function MembersSection({ user }: { user: User }) {
  const workspace = useWorkspace();
  const members = useMembers(workspace.id);
  const list = members.data ?? [];

  return (
    <Section id="members" title="Members" text="Who can open this workspace.">
      {members.isError && <p className="k2">We could not load the members.</p>}
      <ul className="member-list">
        {list.map((member) => {
          const mine = member.user_id === user.id;
          const name = fullName(member);
          return (
            <li key={member.user_id}>
              <span className="avatar" aria-hidden="true">
                {initials(member)}
              </span>
              <span className="member-name">
                {name}
                {mine && <span className="k3">{accountLine(user)}</span>}
              </span>
              <span className="tag">{member.role}</span>
              <span className="k3">Since {formatDayYear(member.joined_at)}</span>
            </li>
          );
        })}
      </ul>
      <p className="k3 account-note">
        Invites come in a later version. Owners manage the workspace. Members read and write items.
      </p>
    </Section>
  );
}
