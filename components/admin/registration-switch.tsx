"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, PauseCircle, PlayCircle, Save } from "lucide-react";

interface Settings {
  open: boolean;
  message: string;
  changedAt: string | null;
  changedBy: string | null;
}

/** Users page: pause or reopen new registrations, with the message visitors see. */
export function RegistrationSwitch() {
  const [s, setS] = useState<Settings | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    fetch("/api/admin/registration")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Settings | null) => {
        if (!d) return;
        setS(d);
        setMessage(d.message);
      })
      .catch(() => {});
  }, []);

  const save = async (open: boolean, done: string) => {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/admin/registration", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ open, message }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Could not save");
      setS(d);
      setMessage(d.message);
      setNote(done);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  if (!s) return null;

  return (
    <div
      className={
        s.open
          ? "rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          : "rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30"
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        {s.open ? <PlayCircle size={22} className="text-green-600" /> : <PauseCircle size={22} className="text-amber-500" />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">{s.open ? "Registrations are open" : "Registrations are paused"}</p>
          <p className="text-xs text-zinc-500">
            {s.open
              ? "Anyone can create an account."
              : "Nobody can create a new account (form or Google). Existing members log in as normal."}
            {s.changedAt && ` Last changed ${new Date(s.changedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}${s.changedBy ? ` by ${s.changedBy}` : ""}.`}
          </p>
        </div>
        {s.open ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => confirm("Pause new registrations? Visitors will see your message instead of the sign-up form.") && save(false, "Registrations paused.")}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <PauseCircle size={15} />}
            <span className="ml-1">Pause registrations</span>
          </Button>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => save(true, "Registrations reopened.")} className="bg-green-600 hover:bg-green-700 text-white">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <PlayCircle size={15} />}
            <span className="ml-1">Reopen registrations</span>
          </Button>
        )}
      </div>

      <div className="mt-3 space-y-2">
        <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Message shown to people who try to register</label>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={500}
          rows={2}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-zinc-500">{note}</span>
          <Button size="sm" variant="outline" disabled={busy || message.trim() === s.message} onClick={() => save(s.open, "Message saved.")}>
            <Save size={14} /> <span className="ml-1">Save message</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
