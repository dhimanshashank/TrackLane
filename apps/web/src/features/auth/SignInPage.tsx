import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { CONTACT_EMAIL } from "../../lib/contact";
import { AuthLayout } from "./AuthLayout";
import { Banner } from "./Banner";
import { DemoEntry } from "./DemoEntry";
import { Field, PasswordField } from "./Field";
import { focusField } from "./focus-field";
import { toFormFeedback } from "./feedback";
import { useLogin } from "./session";
import { useRetryTimer } from "./use-retry-timer";
import { firstInvalid, validateSignIn, type SignInErrors } from "./validation";

export function SignInPage() {
  const location = useLocation();
  const login = useLogin();
  const retry = useRetryTimer();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [stay, setStay] = useState(true);
  const [errors, setErrors] = useState<SignInErrors>({});

  const feedback = login.isError ? toFormFeedback(login.error) : null;

  // The API says how long to wait (429). The form stays locked until then.
  const retryAfter = feedback?.retryAfter;
  const { start } = retry;
  useEffect(() => {
    if (retryAfter) start(retryAfter);
  }, [retryAfter, login.submittedAt, start]);

  const fieldErrors: Record<string, string | undefined> = { ...feedback?.fieldErrors, ...errors };
  const locked = login.isPending || retry.remaining > 0;

  // Typing clears the old errors, as the design does.
  function onChange(setter: (value: string) => void) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      setter(event.target.value);
      setErrors({});
      if (login.isError) login.reset();
    };
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;

    const found = validateSignIn({ email, password });
    setErrors(found);
    const first = firstInvalid(found, ["email", "password"]);
    if (first) {
      focusField(event.currentTarget, first);
      return;
    }

    // Success needs no code here: the session changes, and the GuestOnly route redirects.
    login.mutate({ email: email.trim(), password, stay_signed_in: stay });
  }

  let cta = "Sign in";
  if (login.isPending) cta = "Signing in";
  else if (retry.remaining > 0) cta = `Try again in ${retry.remaining}s`;

  return (
    <AuthLayout headline="The reason you changed it is still here.">
      <div className="auth-col">
        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <h1>Sign in</h1>
          <p className="auth-sub k2">Pick up the round you left open.</p>

          {feedback?.banner && (
            <Banner title={feedback.banner.title}>
              {retry.remaining > 0
                ? `Try again in ${retry.remaining} seconds.`
                : feedback.banner.text}
            </Banner>
          )}

          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={onChange(setEmail)}
            error={fieldErrors.email}
          />
          <PasswordField
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={onChange(setPassword)}
            error={fieldErrors.password}
          />

          <details className="forgot">
            <summary>Forgot password?</summary>
            <p className="k2">
              There is no automatic reset yet. Write to{" "}
              <a
                className="link"
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("TrackLane password")}`}
              >
                {CONTACT_EMAIL}
              </a>{" "}
              from the address of your account, and we will help you back in.
            </p>
          </details>

          <label className="check k2">
            <input
              type="checkbox"
              checked={stay}
              onChange={(event) => setStay(event.target.checked)}
            />
            Stay signed in for 30 days
          </label>

          <button
            type="submit"
            className="btn btn-primary go"
            disabled={locked}
            data-busy={login.isPending || undefined}
            aria-live="polite"
          >
            {cta}
          </button>

          <p className="auth-swap k2">
            New to TrackLane?{" "}
            <Link className="link" to={{ pathname: "/signup", search: location.search }}>
              Create an account
            </Link>
          </p>
        </form>
        <DemoEntry />
      </div>
    </AuthLayout>
  );
}
