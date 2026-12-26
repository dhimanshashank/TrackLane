import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { AuthLayout } from "./AuthLayout";
import { Banner } from "./Banner";
import { DemoEntry } from "./DemoEntry";
import { Field, PasswordField } from "./Field";
import { focusField } from "./focus-field";
import { toFormFeedback } from "./feedback";
import { useSignup } from "./session";
import { useRetryTimer } from "./use-retry-timer";
import { firstInvalid, passwordHint, validateSignUp, type SignUpErrors } from "./validation";

export function SignUpPage() {
  const location = useLocation();
  const signup = useSignup();
  const retry = useRetryTimer();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<SignUpErrors>({});

  const feedback = signup.isError ? toFormFeedback(signup.error) : null;

  const retryAfter = feedback?.retryAfter;
  const { start } = retry;
  useEffect(() => {
    if (retryAfter) start(retryAfter);
  }, [retryAfter, signup.submittedAt, start]);

  const fieldErrors: Record<string, string | undefined> = { ...feedback?.fieldErrors, ...errors };
  const locked = signup.isPending || retry.remaining > 0;

  function onChange(setter: (value: string) => void) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      setter(event.target.value);
      setErrors({});
      if (signup.isError) signup.reset();
    };
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;

    const found = validateSignUp({ first_name: firstName, email, password });
    setErrors(found);
    const first = firstInvalid(found, ["first_name", "email", "password"]);
    if (first) {
      focusField(event.currentTarget, first);
      return;
    }

    const last = lastName.trim();
    signup.mutate({
      email: email.trim(),
      password,
      first_name: firstName.trim(),
      ...(last ? { last_name: last } : {}),
    });
  }

  let cta = "Create account";
  if (signup.isPending) cta = "Creating account";
  else if (retry.remaining > 0) cta = `Try again in ${retry.remaining}s`;

  return (
    <AuthLayout headline="Work comes back. Each return gets its own round.">
      <div className="auth-col">
        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <h1>Create your account</h1>
          <p className="auth-sub k2">Your private workspace is made in the same step.</p>

          {feedback?.banner && (
            <Banner title={feedback.banner.title}>
              {feedback.signInLink ? (
                <Link className="link" to={{ pathname: "/signin", search: location.search }}>
                  Sign in with it
                </Link>
              ) : retry.remaining > 0 ? (
                `Try again in ${retry.remaining} seconds.`
              ) : (
                feedback.banner.text
              )}
            </Banner>
          )}

          <div className="field-pair">
            <Field
              label="First name"
              name="first_name"
              autoComplete="given-name"
              maxLength={100}
              value={firstName}
              onChange={onChange(setFirstName)}
              error={fieldErrors.first_name}
            />
            <Field
              label="Last name"
              optional
              name="last_name"
              autoComplete="family-name"
              maxLength={100}
              value={lastName}
              onChange={onChange(setLastName)}
              error={fieldErrors.last_name}
            />
          </div>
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
            autoComplete="new-password"
            value={password}
            onChange={onChange(setPassword)}
            error={fieldErrors.password}
            hint={passwordHint(password.length)}
          />

          <button
            type="submit"
            className="btn btn-primary go"
            disabled={locked}
            data-busy={signup.isPending || undefined}
            aria-live="polite"
          >
            {cta}
          </button>

          {/* A new tab, so that what is typed in the form is not lost. */}
          <p className="auth-privacy k3">
            <Link className="link" to="/privacy" target="_blank">
              What TrackLane stores about you
            </Link>
          </p>

          <p className="auth-swap k2">
            Already have an account?{" "}
            <Link className="link" to={{ pathname: "/signin", search: location.search }}>
              Sign in
            </Link>
          </p>
        </form>
        <DemoEntry />
      </div>
    </AuthLayout>
  );
}
