"use client";

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { userChannelName, type NewMessagePing } from "@/lib/message-realtime";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { visibleInterval } from "@/lib/visible-interval";

interface MessagesContextType {
  unreadCount: number;
  refreshUnread: () => void;
  /** The thread the user is currently viewing (suppresses self-toasts + marks read). */
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  /** Last incoming ping, for the thread + banner to react to. */
  lastPing: (NewMessagePing & { at: number }) | null;
  /** Time of the last "you're being called" ping (drives IncomingCallListener). */
  lastCallPing: number;
}

const MessagesContext = createContext<MessagesContextType | undefined>(undefined);

// Badge backstop when Realtime is unavailable or a ping is missed. Realtime
// pings refresh it instantly, so this can be slow; it pauses in hidden tabs.
const POLL_MS = 60_000;
// "Online" heartbeat; keep below lib/presence ONLINE_WINDOW_MS.
const HEARTBEAT_MS = 120_000;

export function MessagesProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const myId = session?.user?.id;

  const [unreadCount, setUnreadCount] = useState(0);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [lastPing, setLastPing] = useState<(NewMessagePing & { at: number }) | null>(null);
  const [lastCallPing, setLastCallPing] = useState(0);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const refreshUnread = useCallback(async () => {
    if (status !== "authenticated") return;
    try {
      const res = await fetch("/api/messages/unread-count");
      if (res.ok) setUnreadCount((await res.json()).count ?? 0);
    } catch { /* ignore */ }
  }, [status]);

  // Initial + focus + interval refresh (works with or without Realtime).
  useEffect(() => {
    // Reset the badge on logout — an intentional external(auth)→state sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (status !== "authenticated") { setUnreadCount(0); return; }
    refreshUnread();
    const onFocus = () => refreshUnread();
    window.addEventListener("focus", onFocus);
    const stop = visibleInterval(refreshUnread, POLL_MS);
    return () => { window.removeEventListener("focus", onFocus); stop(); };
  }, [status, refreshUnread]);

  // Heartbeat so others can see me as "online" (every 2 min while the tab is visible).
  useEffect(() => {
    if (status !== "authenticated") return;
    const beat = () => {
      if (document.visibilityState === "visible") {
        fetch("/api/presence/heartbeat", { method: "POST" }).catch(() => {});
      }
    };
    beat();
    const stop = visibleInterval(beat, HEARTBEAT_MS);
    window.addEventListener("focus", beat);
    return () => { stop(); window.removeEventListener("focus", beat); };
  }, [status]);

  // Subscribe to my personal channel for instant new-message pings.
  useEffect(() => {
    if (!myId) return;
    const client = getSupabaseBrowser();
    if (!client) return; // no Realtime — polling above covers the badge
    const channel = client.channel(userChannelName(myId), {
      config: { broadcast: { self: false, ack: false } },
    });
    channel
      .on("broadcast", { event: "new-message" }, ({ payload }) => {
        setLastPing({ ...(payload as NewMessagePing), at: Date.now() });
        refreshUnread();
      })
      .on("broadcast", { event: "incoming-call" }, () => setLastCallPing(Date.now()))
      .subscribe();
    channelRef.current = channel;
    return () => {
      channel.unsubscribe().catch(() => {});
      client.removeChannel(channel);
      channelRef.current = null;
    };
  }, [myId, refreshUnread]);

  return (
    <MessagesContext.Provider
      value={{ unreadCount, refreshUnread, activeConversationId, setActiveConversationId, lastPing, lastCallPing }}
    >
      {children}
    </MessagesContext.Provider>
  );
}

export function useMessages() {
  const ctx = useContext(MessagesContext);
  if (!ctx) throw new Error("useMessages must be used within MessagesProvider");
  return ctx;
}
