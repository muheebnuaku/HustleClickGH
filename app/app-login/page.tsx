"use client";

// Opened by the phone app in the phone's real browser (Google blocks sign-in
// inside app WebViews). Starts Google sign-in; afterwards /api/app/handoff
// sends the user back into the app. See lib/app-handoff.ts.
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";

function AppLogin() {
  const params = useSearchParams();
  const challenge = params.get("challenge") ?? "";
  const valid = /^[A-Za-z0-9_-]{43}$/.test(challenge);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!valid || started) return;
    setStarted(true);
    signIn("google", { callbackUrl: `/api/app/handoff?challenge=${challenge}` });
  }, [valid, started, challenge]);

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#00112d", color: "#fff", fontFamily: "system-ui, sans-serif", padding: 24, textAlign: "center" }}>
      <div>
        <h1 style={{ fontSize: 22, marginBottom: 8 }}>{valid ? "Opening Google sign-in…" : "This link only works from the HustleClickGH app"}</h1>
        <p style={{ color: "#c7d2e3" }}>{valid ? "You'll return to the app when you're done." : "Open the app and tap Continue with Google again."}</p>
      </div>
    </main>
  );
}

export default function AppLoginPage() {
  return (
    <Suspense>
      <AppLogin />
    </Suspense>
  );
}
