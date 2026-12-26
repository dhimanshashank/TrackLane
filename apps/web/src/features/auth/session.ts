import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSession, login, logout, signup, startDemo } from "../../api/auth";

// Data is the user, or null when nobody is signed in.
export const SESSION_KEY = ["session"] as const;

// Set when the person chose to sign out. The route guard then does not keep the page in ?next:
// the next person who signs in may not own that page. It starts with "session", so the clean-up
// (useForgetLastPerson) keeps it. A new sign-in or sign-up removes it.
export const SESSION_ENDED_KEY = ["session", "ended-by-user"] as const;

// Set by a successful sign-up, until the person has seen the workspace step (/welcome).
export const WELCOME_KEY = ["session", "just-signed-up"] as const;

const sessionQuery = queryOptions({
  queryKey: SESSION_KEY,
  queryFn: ({ signal }) => fetchSession(signal),
  // The cookie can end at any time. Check again when the person returns to the tab.
  staleTime: 5 * 60_000,
});

export const useSession = () => useQuery(sessionQuery);

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: login,
    onSuccess: (user) => {
      client.removeQueries({ queryKey: SESSION_ENDED_KEY, exact: true });
      client.setQueryData(SESSION_KEY, user);
    },
  });
}

export function useSignup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: signup,
    onSuccess: (user) => {
      client.removeQueries({ queryKey: SESSION_ENDED_KEY, exact: true });
      client.setQueryData(WELCOME_KEY, true);
      client.setQueryData(SESSION_KEY, user);
    },
  });
}

export function useStartDemo() {
  const client = useQueryClient();
  return useMutation({
    // The landing page does not wait for the session check, so a signed-in person can be faster
    // than it. A demo would replace their session: wait for the answer, and keep them signed in.
    mutationFn: async () =>
      (await client.ensureQueryData(sessionQuery).catch(() => null)) ?? startDemo(),
    // Same as a sign-in: the session changes, and the GuestOnly route does the redirect.
    onSuccess: (user) => {
      client.removeQueries({ queryKey: SESSION_ENDED_KEY, exact: true });
      client.setQueryData(SESSION_KEY, user);
    },
  });
}

// Where to go after a sign-out. "signup" is for a demo visitor who wants a real account.
export type AfterSignOut = { then?: "signup" };

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (_after?: AfterSignOut) => logout(),
    // The cache of the last person is removed by useForgetLastPerson, after the screens have unmounted.
    onSuccess: (_result, after) => {
      // First the marker, then the session: the guard reads the marker when the session ends.
      client.setQueryData(SESSION_ENDED_KEY, after?.then ?? true);
      client.setQueryData(SESSION_KEY, null);
    },
  });
}
