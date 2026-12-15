"use client";

// Step 3 of the app sign-in hand-off, loaded inside the app's WebView: turn the
// code + verifier into a normal session there. See lib/app-handoff.ts.
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";

function Complete() {
  const params = useSearchParams();
  const [error, setError] = useState("");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const code = params.get("code") ?? "";
    const verifier = params.get("verifier") ?? "";
    // Drop the one-time values from the address/history straight away.
    window.history.replaceState(null, "", "/app-login/complete");
    if (!code || !verifier) {
      setError("Sign-in link incomplete. Please try again.");
      return;
    }
    signIn("app-handoff", { code, verifier, redirect: false }).then((res) => {
      if (res?.ok) window.location.replace("/dashboard?source=app");
      else setError(res?.error || "Sign-in expired. Please try again.");
    });
  }, [params]);

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#00112d", color: "#fff", fontFamily: "system-ui, sans-serif", padding: 24, textAlign: "center" }}>
      <div>
        <h1 style={{ fontSize: 22, marginBottom: 8 }}>{error ? "Couldn't sign you in" : "Signing you in…"}</h1>
        {error ? (
          <>
            <p style={{ color: "#c7d2e3" }}>{error}</p>
            <a href="/login" style={{ display: "inline-block", marginTop: 16, background: "#2563eb", color: "#fff", padding: "12px 26px", borderRadius: 10, textDecoration: "none", fontWeight: 600 }}>
              Back to sign in
            </a>
          </>
        ) : null}
      </div>
    </main>
  );
}

export default function AppLoginCompletePage() {
  return (
    <Suspense>
      <Complete />
    </Suspense>
  );
}
