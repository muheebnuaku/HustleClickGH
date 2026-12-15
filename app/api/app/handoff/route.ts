export const dynamic = "force-dynamic";
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { isValidChallenge, signHandoffCode } from "@/lib/app-handoff";

const APP_RETURN = "hustleclickgh://auth";

function page(title: string, body: string, href?: string): NextResponse {
  const safeHref = href ? href.replace(/"/g, "&quot;") : "";
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#00112d;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:24px}a{display:inline-block;margin-top:18px;background:#2563eb;color:#fff;padding:12px 26px;border-radius:10px;text-decoration:none;font-weight:600}p{color:#c7d2e3}</style></head>
<body><div><h1 style="font-size:22px">${title}</h1><p>${body}</p>${href ? `<a href="${safeHref}">Return to the app</a><script>location.replace(${JSON.stringify(href)})</script>` : ""}</div></body></html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

// Step 2 of the app sign-in hand-off: the user has just signed in with Google
// in the phone's browser. Give the app a short-lived code bound to its
// challenge and send the browser back to the app.
export async function GET(request: NextRequest) {
  const challenge = request.nextUrl.searchParams.get("challenge");
  if (!isValidChallenge(challenge)) {
    return page("Sign-in link not valid", "Open the HustleClickGH app and tap Continue with Google again.");
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return page("Sign-in didn't finish", "Go back to the app and try again.");
  }
  if (session.user.status && session.user.status !== "active") {
    return page("Account not active", "Please contact support.");
  }

  const code = signHandoffCode(session.user.id, challenge);
  return page("Signed in", "Taking you back to HustleClickGH…", `${APP_RETURN}?code=${encodeURIComponent(code)}`);
}
