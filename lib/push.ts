import webpush from "web-push";
import { prisma } from "@/lib/prisma";
import { SITE_CONFIG } from "@/lib/constants";

/**
 * Web Push helper (VAPID).
 *
 * Env:
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY  public key (also read by the browser to subscribe)
 *   VAPID_PRIVATE_KEY             private key — server only
 *
 * Generate a pair with:  npx web-push generate-vapid-keys
 */

let configured = false;

function ensureConfigured(): boolean {
  if (configured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;

  webpush.setVapidDetails(`mailto:${SITE_CONFIG.contact.email}`, publicKey, privateKey);
  configured = true;
  return true;
}

export function isPushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** Phone-app (Expo) tokens are stored in PushSubscription with this endpoint prefix. */
export const NATIVE_ENDPOINT_PREFIX = "expo:";

export function isExpoPushToken(t: unknown): t is string {
  return typeof t === "string" && t.length < 200 && /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/.test(t);
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/**
 * Send a notification to every stored subscription (optionally a subset of users).
 * Subscriptions rejected as gone (404/410) are pruned automatically.
 */
export async function sendPushToAll(
  payload: PushPayload,
  userIds?: string[]
): Promise<{ sent: number; failed: number; removed: number }> {
  const all = await prisma.pushSubscription.findMany({
    where: userIds?.length ? { userId: { in: userIds } } : undefined,
  });
  const native = all.filter((s) => s.endpoint.startsWith(NATIVE_ENDPOINT_PREFIX));
  const nativeResult = await sendNativePush(native, payload);

  const subs = all.filter((s) => !s.endpoint.startsWith(NATIVE_ENDPOINT_PREFIX));
  if (!subs.length) return nativeResult;
  if (!ensureConfigured()) {
    console.warn("[push] VAPID keys not configured — skipping web notifications");
    return nativeResult;
  }

  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  const stale: string[] = [];

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body
        );
        sent++;
      } catch (err) {
        const { statusCode, body: errBody } = (err as { statusCode?: number; body?: string }) ?? {};
        // 404/410 mean the browser dropped the subscription. 401/403 with a
        // VAPID complaint mean it was made with an older key pair (keys were
        // rotated 2026-11-22) and can never succeed. Clean both up; the
        // browser re-subscribes with the current key on its next visit.
        const wrongKey = (statusCode === 401 || statusCode === 403) && /vapid|credential|correspond|mismatch|jwt/i.test(String(errBody ?? ""));
        if (statusCode === 404 || statusCode === 410 || wrongKey) {
          stale.push(s.id);
        } else {
          failed++;
          console.error("[push] send failed:", statusCode ?? err, String(errBody ?? "").slice(0, 200));
        }
      }
    })
  );

  if (stale.length) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: stale } } });
  }

  return { sent: sent + nativeResult.sent, failed: failed + nativeResult.failed, removed: stale.length + nativeResult.removed };
}

/**
 * Phone-app notifications through Expo's push service (it forwards to Apple
 * APNs and Google FCM). Optional EXPO_ACCESS_TOKEN if "enhanced push security"
 * is turned on in the Expo account. Tokens Expo reports as DeviceNotRegistered
 * (app uninstalled) are deleted.
 */
async function sendNativePush(
  subs: { id: string; endpoint: string }[],
  payload: PushPayload
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!subs.length) return { sent: 0, failed: 0, removed: 0 };
  let sent = 0;
  let failed = 0;
  const stale: string[] = [];
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;

  for (let i = 0; i < subs.length; i += 100) {
    const chunk = subs.slice(i, i + 100);
    const messages = chunk.map((s) => ({
      to: s.endpoint.slice(NATIVE_ENDPOINT_PREFIX.length),
      title: payload.title,
      body: payload.body,
      sound: "default",
      data: { url: payload.url ?? "/dashboard" },
      ...(payload.tag ? { collapseId: payload.tag, threadId: payload.tag } : {}),
    }));
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers, body: JSON.stringify(messages) });
      const json = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
      if (!res.ok || !Array.isArray(json?.data)) {
        failed += chunk.length;
        console.error("[push] expo send failed:", res.status);
        continue;
      }
      json!.data!.forEach((ticket, idx) => {
        if (ticket.status === "ok") sent++;
        else if (ticket.details?.error === "DeviceNotRegistered") stale.push(chunk[idx].id);
        else failed++;
      });
    } catch (err) {
      failed += chunk.length;
      console.error("[push] expo send error:", err);
    }
  }

  if (stale.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: stale } } });
  return { sent, failed, removed: stale.length };
}
