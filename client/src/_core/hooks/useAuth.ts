import { trpc } from "@/lib/trpc";
import { useCallback } from "react";

/** Yönetici oturumu: auth.me / auth.login / auth.logout üzerine kurulu. */
export function useAuth() {
  const utils = trpc.useUtils();

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
    },
  });

  const logoutMutation = trpc.auth.logout.useMutation();

  const login = useCallback(
    async (password: string) => {
      await loginMutation.mutateAsync({ password });
    },
    [loginMutation]
  );

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } finally {
      utils.auth.me.setData(undefined, null);
      await utils.invalidate();
    }
  }, [logoutMutation, utils]);

  const user = meQuery.data ?? null;

  return {
    user,
    loading: meQuery.isLoading,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === "admin",
    login,
    loginPending: loginMutation.isPending,
    loginError: loginMutation.error?.message ?? null,
    logout,
    logoutPending: logoutMutation.isPending,
  };
}
