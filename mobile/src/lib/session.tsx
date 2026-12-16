import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { getSession, signOut as apiSignOut, type SessionUser } from "./api";
import { registerForPush } from "./push";

// Remembers that this phone has been used with an account before, so the app
// opens on Sign in instead of Create account next time.
const HAS_ACCOUNT_KEY = "hc_has_account";

export async function markHasAccount() {
  await SecureStore.setItemAsync(HAS_ACCOUNT_KEY, "1").catch(() => {});
}
export async function hasAccountOnDevice(): Promise<boolean> {
  return (await SecureStore.getItemAsync(HAS_ACCOUNT_KEY).catch(() => null)) === "1";
}

type Ctx = {
  user: SessionUser | null;
  ready: boolean;
  refresh: () => Promise<SessionUser | null>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Ctx>({
  user: null,
  ready: false,
  refresh: async () => null,
  signOut: async () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const u = await getSession().catch(() => null);
    setUser(u);
    setReady(true);
    if (u) {
      markHasAccount();
      registerForPush(); // fire and forget; no-op until push is set up
    }
    return u;
  }, []);

  const signOut = useCallback(async () => {
    await apiSignOut();
    setUser(null);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <SessionContext.Provider value={{ user, ready, refresh, signOut }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
