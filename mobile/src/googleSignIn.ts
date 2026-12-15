// "Continue with Google" inside the app.
//
// Google blocks its sign-in page in app WebViews, so we run it in the phone's
// real browser (ASWebAuthenticationSession on iPhone, Custom Tab on Android)
// and hand the session back with a PKCE-style code. Website side:
// lib/app-handoff.ts, /app-login, /api/app/handoff, /app-login/complete.
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";

const RETURN_URL = "hustleclickgh://auth";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Runs Google sign-in in the system browser. Returns the URL the WebView
 * should open to finish signing in, or null if the user cancelled.
 */
export async function googleSignIn(site: string): Promise<string | null> {
  const verifier = toHex(Crypto.getRandomBytes(32)); // 64 chars, never leaves the app until step 3
  const b64 = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const challenge = b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  const result = await WebBrowser.openAuthSessionAsync(
    `${site}/app-login?challenge=${challenge}`,
    RETURN_URL,
  );
  if (result.type !== "success") return null;

  const match = /[?&]code=([^&#]+)/.exec(result.url);
  if (!match) return null;
  const code = decodeURIComponent(match[1]);
  return `${site}/app-login/complete?code=${encodeURIComponent(code)}&verifier=${verifier}`;
}
