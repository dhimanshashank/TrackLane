import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSession, login, logout, signup } from "../../api/auth";

// Data is the user, or null when nobody is signed in.
export const SESSION_KEY = ["session"] as const;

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
    onSuccess: (user) => client.setQueryData(SESSION_KEY, user),
  });
}

export function useSignup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: signup,
    onSuccess: (user) => client.setQueryData(SESSION_KEY, user),
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: logout,
    // The cache of the last person is removed in GuestOnly, after the screens have unmounted.
    onSuccess: () => client.setQueryData(SESSION_KEY, null),
  });
}
