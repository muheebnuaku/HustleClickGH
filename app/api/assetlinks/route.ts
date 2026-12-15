import { NextResponse } from "next/server";

/**
 * Digital Asset Links, served at /.well-known/assetlinks.json (rewrite in
 * next.config.ts). It proves to Android that the HustleClickGH app and this
 * site belong together, so the app opens the site full-screen with no browser
 * bar. Set in Vercel:
 *   ANDROID_APP_PACKAGE   e.g. com.hustleclickgh.app
 *   ANDROID_CERT_SHA256   the app signing key fingerprint(s) from Play Console
 *                         (Setup → App signing), comma-separated
 */
export const dynamic = "force-static";
export const revalidate = 3600;

export function GET() {
  const pkg = process.env.ANDROID_APP_PACKAGE?.trim();
  const fingerprints = (process.env.ANDROID_CERT_SHA256 || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body =
    pkg && fingerprints.length
      ? [
          {
            relation: ["delegate_permission/common.handle_all_urls"],
            target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fingerprints },
          },
        ]
      : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, s-maxage=3600" } });
}
