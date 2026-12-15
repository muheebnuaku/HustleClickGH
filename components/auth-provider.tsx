"use client";

import { SessionProvider } from "next-auth/react";
import { CallNotificationProvider } from "@/app/contexts/CallNotificationContext";
import { MessagesProvider } from "@/app/contexts/MessagesContext";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    // No session re-fetch on every tab focus: each one was a serverless call
    // (and often a cold start). The session still loads on every page.
    <SessionProvider refetchOnWindowFocus={false}>
      <CallNotificationProvider>
        <MessagesProvider>
          {children}
        </MessagesProvider>
      </CallNotificationProvider>
    </SessionProvider>
  );
}
