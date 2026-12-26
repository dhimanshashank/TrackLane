import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BootScreen } from "../../components/BootScreen";
import { useDocumentTitle } from "../../lib/document-title";
import { errorField, saveErrorText } from "../account/errors";
import { useUpdateWorkspace } from "../account/queries";
import { normalizePrefix, validateWorkspace } from "../shell/new-workspace";
import { useWorkspaces } from "../shell/queries";
import { AuthLayout } from "./AuthLayout";
import { Banner } from "./Banner";
import { Field } from "./Field";
import { focusField } from "./focus-field";
import { APP_HOME, safeNext } from "./safe-next";
import { WELCOME_KEY } from "./session";

// Step 2 of sign-up. The workspace already exists, with a name and a key from the first name.
// The person can change them now, or keep them.
export function WelcomePage() {
  const client = useQueryClient();
  const workspaces = useWorkspaces();
  const first = workspaces.data?.[0];

  if (client.getQueryData(WELCOME_KEY) !== true) return <Navigate to={APP_HOME} replace />;
  if (workspaces.isPending) return <BootScreen />;
  if (!first) return <Navigate to={APP_HOME} replace />;

  return <WorkspaceStep workspace={first} />;
}

function WorkspaceStep({
  workspace,
}: {
  workspace: { id: string; name: string; key_prefix: string };
}) {
  useDocumentTitle("Your workspace");
  const client = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const update = useUpdateWorkspace(workspace.id);

  const [name, setName] = useState(workspace.name);
  const [prefix, setPrefix] = useState(workspace.key_prefix);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function finish() {
    client.removeQueries({ queryKey: WELCOME_KEY, exact: true });
    const next = safeNext(params.get("next"));
    void navigate(next === APP_HOME ? `/w/${workspace.id}` : next, { replace: true });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending) return;

    const found = validateWorkspace({ name, key_prefix: prefix });
    setErrors(found);
    const field = found.name ? "name" : found.key_prefix ? "key_prefix" : undefined;
    if (field) {
      focusField(event.currentTarget, field);
      return;
    }

    const changed = name.trim() !== workspace.name || prefix !== workspace.key_prefix;
    if (!changed) return finish();

    update.mutate(
      {
        ...(name.trim() !== workspace.name ? { name: name.trim() } : {}),
        ...(prefix !== workspace.key_prefix ? { key_prefix: prefix } : {}),
      },
      { onSuccess: finish },
    );
  }

  const field = update.isError ? errorField(update.error) : undefined;
  const shown = prefix || "KEY";

  return (
    <AuthLayout headline="Every item gets a number you can say out loud.">
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>Your workspace is ready</h1>
        <p className="auth-sub k2">
          Only you can see it. Change the name or prefix now, or keep what we picked.
        </p>

        {update.isError && !field && <Banner title={saveErrorText(update.error)} />}

        <Field
          label="Name"
          name="name"
          maxLength={100}
          autoComplete="off"
          value={name}
          error={errors.name}
          onChange={(event) => {
            setName(event.target.value);
            setErrors({});
          }}
        />
        <Field
          label="Prefix"
          name="key_prefix"
          mono
          maxLength={5}
          autoComplete="off"
          value={prefix}
          hint="2 to 5 letters. Every item is numbered with it."
          error={errors.key_prefix}
          onChange={(event) => {
            setPrefix(normalizePrefix(event.target.value));
            setErrors({});
          }}
        />

        <p className="k2 key-preview">
          Your items will be called <span className="tl-mono">{shown}-1</span>,{" "}
          <span className="tl-mono">{shown}-2</span> and so on.
        </p>

        <button
          type="submit"
          className="btn btn-primary go"
          aria-disabled={update.isPending}
          data-busy={update.isPending || undefined}
        >
          {update.isPending ? "Opening" : "Save and open workspace"}
        </button>
        <button type="button" className="btn btn-secondary go keep" onClick={finish}>
          Keep these and continue
        </button>
      </form>
    </AuthLayout>
  );
}
