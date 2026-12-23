import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSession, login, logout, signup } from "../../api/auth";

// Data is the user, or null when nobody is signed in.
export const SESSION_KEY = ["session"] as const;

// Set when the person chose to sign out. The route guard then does not keep the page in ?next:
// the next person who signs in may not own that page. It starts with "session", so the clean-up
// in GuestOnly keeps it. A new sign-in or sign-up removes it.
export const SESSION_ENDED_KEY = ["session", "ended-by-user"] as const;

// Set by a successful sign-up, until the person has seen the workspace step (/welcome).
export const WELCOME_KEY = ["session", "just-signed-up"] as const;

export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: ({ signal }) => fetchSession(signal),
    // The cookie can end at any time. Check again when the person returns to the tab.
    staleTime: 5 * 60_000,
  });
}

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

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: logout,
    // The cache of the last person is removed in GuestOnly, after the screens have unmounted.
    onSuccess: () => {
      // First the marker, then the session: the guard reads the marker when the session ends.
      client.setQueryData(SESSION_ENDED_KEY, true);
      client.setQueryData(SESSION_KEY, null);
    },
  });
}
