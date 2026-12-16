import crypto from "crypto";

/**
 * Sign-in hand-off for the phone apps.
 *
 * Google refuses its sign-in page inside an app's WebView, so the app runs
 * Google sign-in in the phone's real browser instead, then has to move that
 * session into the WebView. Flow:
 *
 *  1. App makes a random `verifier`, sends only `challenge = sha256(verifier)`
 *     to /app-login in the system browser.
 *  2. After Google sign-in, /api/app/handoff signs {user, challenge, expiry}
 *     and redirects to hustleclickgh://auth?code=...
 *  3. The app posts code + verifier to /api/auth/callback/app-handoff
 *     (NextAuth "app-handoff" provider); the cookie lands in the phone.
 *
 * A stolen code is useless without the verifier, which never leaves the app
 * (same idea as OAuth PKCE). Codes expire after 2 minutes. The HMAC uses its
 * own prefix so a passkey token can't be replayed here or the other way round.
 */

const PREFIX = "hc-app-handoff:v1:";
const TTL_MS = 120_000;

function secret(): string {
  return process.env.NEXTAUTH_SECRET || "dev-secret";
}

function mac(payload: string): Buffer {
  return crypto.createHmac("sha256", secret()).update(PREFIX + payload).digest();
}

/** base64url(sha256(verifier)) — what the app sends as `challenge`. */
export function challengeFor(verifier: string): string {
  return crypto.createHash("sha256").update(verifier).digest("base64url");
}

export function isValidChallenge(challenge: unknown): challenge is string {
  return typeof challenge === "string" && /^[A-Za-z0-9_-]{43}$/.test(challenge);
}

export function signHandoffCode(userDbId: string, challenge: string): string {
  const payload = `${userDbId}.${challenge}.${Date.now() + TTL_MS}`;
  return `${Buffer.from(payload).toString("base64url")}.${mac(payload).toString("base64url")}`;
}

/** Returns the user's DB id when the code is genuine, unexpired and matches the verifier. */
export function verifyHandoffCode(code: string, verifier: string): string | null {
  try {
    if (typeof code !== "string" || typeof verifier !== "string") return null;
    if (verifier.length < 43 || verifier.length > 128) return null;
    const [payloadB64, sigB64] = code.split(".");
    if (!payloadB64 || !sigB64) return null;
    const payload = Buffer.from(payloadB64, "base64url").toString("utf8");
    const expected = mac(payload);
    const given = Buffer.from(sigB64, "base64url");
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    const [userDbId, challenge, expStr] = payload.split(".");
    if (!userDbId || !challenge || !expStr) return null;
    if (Date.now() > Number(expStr)) return null;
    const actual = Buffer.from(challengeFor(verifier));
    const want = Buffer.from(challenge);
    if (actual.length !== want.length || !crypto.timingSafeEqual(actual, want)) return null;
    return userDbId;
  } catch {
    return null;
  }
}
