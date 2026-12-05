/** A user counts as "online" if their last heartbeat was within this window. */
export const ONLINE_WINDOW_MS = 180_000; // 3 min (client heartbeats every 2 min while visible)

export function isOnline(lastSeenAt: Date | string | null | undefined): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - new Date(lastSeenAt).getTime() < ONLINE_WINDOW_MS;
}
