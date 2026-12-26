import "../styles/privacy.css";
import { useEffect } from "react";
import { Link } from "react-router";
import { PassRelayMark } from "../components/PassRelayMark";
import { CONTACT_EMAIL } from "../lib/contact";
import { useDocumentTitle } from "../lib/document-title";

// Every line here is a public promise about the code and the hosting. Change this page, and the
// date, together with what it describes:
//   account, sessions, history   packages/db/migrations
//   session length, the cookie   apps/api/src/modules/auth/session-token.ts, auth.routes.ts
//   attempt limits               apps/api/src/modules/auth/auth.routes.ts
//   demo lifetime                apps/api/src/modules/demo/sandbox.ts
//   browser storage              apps/web/src/lib (theme, sidebar, pins, last-repo, drafts)
const UPDATED = { iso: "2026-12-26", text: "26 December 2026" };

// It asks the API for nothing, so it also opens while the API is down.
export function PrivacyPage() {
  useDocumentTitle("Privacy");

  // The next screen starts at its top, not at the scroll position of this page.
  useEffect(
    () => () => {
      document.documentElement.scrollTop = 0;
    },
    [],
  );

  const mail = (
    <a className="link" href={`mailto:${CONTACT_EMAIL}`}>
      {CONTACT_EMAIL}
    </a>
  );

  return (
    <div className="pv">
      <header>
        <Link to="/" className="brand">
          <PassRelayMark />
          tracklane
        </Link>
      </header>
      <main>
        <h1>Privacy</h1>
        <p className="pv-lede">
          TrackLane keeps what you type into it and what it needs to sign you in. There are no ads
          and no tracking, and your data is not sold.
        </p>

        <section>
          <h2>What is stored</h2>
          <dl>
            <div>
              <dt>Your account</dt>
              <dd>
                Your name, your email address and a hash of your password. The password itself is
                never stored. You sign in with the address, and TrackLane does not send mail to it.
              </dd>
            </div>
            <div>
              <dt>Your work</dt>
              <dd>
                Workspaces, items, rounds, stages, entries and Git references. When you change
                something, the earlier version stays in the history. TrackLane never asks for source
                code, so please keep code and passwords out of your entries.
              </dd>
            </div>
            <div>
              <dt>Your sessions</dt>
              <dd>
                For each sign-in: the time, the browser and the IP address it came from. A session
                is deleted when you sign out, or soon after it ends. That is 30 days at most.
              </dd>
            </div>
            <div>
              <dt>Attempts</dt>
              <dd>
                Sign-ins, sign-ups and demos are counted per IP address for up to an hour, to stop
                password guessing.
              </dd>
            </div>
            <div>
              <dt>The live demo</dt>
              <dd>
                A demo needs no name or email. Your copy, with everything you wrote in it, is
                removed after about a day.
              </dd>
            </div>
          </dl>
        </section>

        <section>
          <h2>In your browser</h2>
          <p>
            There is one cookie, <code>tl_session</code>, and it keeps you signed in. Your browser
            also remembers your theme, the sidebar, pinned items, the last repository name and
            unfinished entries. These stay on your device.
          </p>
        </section>

        <section>
          <h2>Who can see it</h2>
          <p>
            Your workspace is private to your account. The person who runs TrackLane can reach the
            database, and uses that only to keep the service working or to answer your request.
          </p>
          <p>These companies host TrackLane and handle the data for it:</p>
          <ul>
            <li>Vercel serves the website and passes requests on.</li>
            <li>Render runs the server, in Singapore.</li>
            <li>Neon holds the database, in Singapore.</li>
          </ul>
          <p>They may keep request logs, which include IP addresses, for a limited time.</p>
        </section>

        <section>
          <h2>Copy, correct or delete</h2>
          <p>
            You can change your name, email and password in Settings. For a copy of your data, or to
            delete your account, write to {mail} from the email address of the account. Deleting
            removes your account and your workspaces with everything in them, within 30 days.
          </p>
        </section>

        <section>
          <h2>Questions</h2>
          <p>
            Write to {mail}. This page changes when TrackLane does. Last updated{" "}
            <time dateTime={UPDATED.iso}>{UPDATED.text}</time>.
          </p>
        </section>
      </main>
    </div>
  );
}
