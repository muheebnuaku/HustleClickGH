"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Bot, X, ShieldAlert, Send, Loader2, Check, Ban, Trash2, MessageCircle, ListChecks, ScanSearch } from "lucide-react";
import { visibleInterval } from "@/lib/visible-interval";
import { cn, formatDate } from "@/lib/utils";

interface BasicUser {
  id: string;
  fullName: string;
  userId: string;
  email: string;
  status: string;
}

interface LanaCase {
  id: string;
  type: string;
  subjectUserId: string;
  riskScore: number;
  summary: string;
  reasoning: string;
  proposedAction: string;
  status: string;
  autoActionTaken: string | null;
  relatedWithdrawalId: string | null;
  createdAt: string;
  subject: BasicUser | null;
  relatedUsers: BasicUser[];
}

interface ChatMsg {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

const TYPE_LABEL: Record<string, string> = {
  duplicate_account: "Duplicate account",
  suspicious_withdrawal: "Suspicious withdrawal",
  referral_farming: "Referral farming",
  shared_payout_number: "Shared payout number",
  bounced_email: "Bounced email",
  registration_velocity: "Registration burst",
  unonboarded_deletion: "Auto-deleted (never onboarded)",
  suspicious_login_activity: "Repeated login failures",
  implausible_identity: "Fake-looking name/email",
};

// Cases are grouped by type in the queue instead of one flat chronological
// list — mixing a duplicate-account case between two unrelated registration
// bursts made a wave of same-type cases (which is exactly when there's the
// most of them) the hardest thing to scan and act on together. This is also
// the priority order groups render in: needs-a-real-decision types first,
// pure-acknowledgment types last.
const GROUP_ORDER = [
  "duplicate_account",
  "implausible_identity",
  "suspicious_withdrawal",
  "referral_farming",
  "shared_payout_number",
  "registration_velocity",
  "suspicious_login_activity",
  "bounced_email",
];

function groupCases(cases: LanaCase[]): { type: string; items: LanaCase[] }[] {
  const byType = new Map<string, LanaCase[]>();
  for (const c of cases) {
    (byType.get(c.type) ?? byType.set(c.type, []).get(c.type)!).push(c);
  }
  const orderOf = (type: string) => {
    const i = GROUP_ORDER.indexOf(type);
    return i === -1 ? GROUP_ORDER.length : i;
  };
  return [...byType.entries()]
    .sort((a, b) => orderOf(a[0]) - orderOf(b[0]))
    .map(([type, items]) => ({ type, items }));
}

function digestLine(cases: LanaCase[]): string | null {
  if (cases.length === 0) return null;
  const autoActioned = cases.filter((c) => c.status === "auto_actioned").length;
  const parts: string[] = [];
  parts.push(`${cases.length} case${cases.length > 1 ? "s" : ""} need${cases.length > 1 ? "" : "s"} your attention`);
  if (autoActioned) parts.push(`${autoActioned} account${autoActioned > 1 ? "s" : ""} already auto-suspended`);
  return parts.join(" — ");
}

export function LanaPanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"cases" | "chat">("cases");
  const [cases, setCases] = useState<LanaCase[]>([]);
  const [recentResolved, setRecentResolved] = useState<LanaCase[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupResult, setCleanupResult] = useState<{
    casesProcessed: number;
    accountsDeleted: number;
    accountsSkipped: { userId: string; fullName: string; reason: string }[];
    errors: { userId: string; error: string }[];
  } | null>(null);
  const [backfill, setBackfill] = useState<{
    phase: "running" | "done" | "error";
    totalClusters: number;
    checkedClusters: number;
    casesCreated: number;
    autoSuspended: number;
    sharedPayoutCases: number;
    error?: string;
  } | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [unreadNotice, setUnreadNotice] = useState<string | null>(null);
  const [hasUnread, setHasUnread] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastSeenMessageId = useRef<string | null>(null);
  const initialized = useRef(false);

  const fetchCases = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/lana/cases");
      if (!res.ok) return;
      const data = await res.json();
      setCases(data.openCases ?? []);
      setRecentResolved(data.recentResolved ?? []);
    } catch {
      // Silent — this is a background poll, not a user-initiated action.
    }
  }, []);

  // Keeps Lana "live" on the page: checks for a new proactive message on the
  // same cadence regardless of whether the chat tab is even open, and pops a
  // notification when one shows up unprompted — not just a passive badge.
  const pollBriefing = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/lana/chat");
      if (!res.ok) return;
      const data = await res.json();
      const msgs: ChatMsg[] = data.messages ?? [];
      setMessages(msgs);

      const last = msgs[msgs.length - 1];
      if (!initialized.current) {
        // First load — just establish the baseline, no toast for old history.
        lastSeenMessageId.current = last?.id ?? null;
        initialized.current = true;
        return;
      }
      if (last && last.role === "lana" && last.id !== lastSeenMessageId.current) {
        lastSeenMessageId.current = last.id;
        setUnreadNotice(last.content);
        setHasUnread(true);
      }
    } catch {
      // Silent — background poll.
    }
  }, []);

  useEffect(() => {
    fetchCases();
    pollBriefing();
    return visibleInterval(() => {
      fetchCases();
      pollBriefing();
    }, 60_000);
  }, [fetchCases, pollBriefing]);

  useEffect(() => {
    if (!unreadNotice) return;
    const t = setTimeout(() => setUnreadNotice(null), 15_000);
    return () => clearTimeout(t);
  }, [unreadNotice]);

  useEffect(() => {
    // Only auto-scroll when the chat tab is actually open, so a background
    // 30s poll doesn't yank the view while the admin's reading elsewhere.
    if (open && tab === "chat") chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, tab]);

  async function act(caseId: string, decision: "approve" | "reject" | "dismiss") {
    setBusyId(caseId);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/lana/cases", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, decision }),
      });
      if (res.ok) {
        await fetchCases();
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.message ?? `That didn't go through (HTTP ${res.status}).`);
      }
    } catch {
      setActionError("Lost connection to the server — try again.");
    } finally {
      setBusyId(null);
    }
  }

  const BULK_BUSY = "__bulk__";

  // Runs the same PATCH the per-case buttons use, once per case in a group —
  // this is what lets a group header's "Acknowledge all" (etc.) button clear
  // a whole batch of same-type cases (a registration burst, a wave of
  // fake-identity flags) in one click instead of one per case.
  async function bulkAct(caseIds: string[], decision: "approve" | "reject" | "dismiss") {
    if (caseIds.length === 0) return;
    setBusyId(BULK_BUSY);
    setActionError(null);
    let failures = 0;
    for (const id of caseIds) {
      try {
        const res = await fetch("/api/admin/lana/cases", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caseId: id, decision }),
        });
        if (!res.ok) failures++;
      } catch {
        failures++;
      }
    }
    if (failures > 0) {
      setActionError(`${failures} of ${caseIds.length} actions in that batch didn't go through — the rest did. Try again for the ones still showing.`);
    }
    await fetchCases();
    setBusyId(null);
  }

  async function proposeDelete(userId: string) {
    setBusyId(userId);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/lana/cases", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposeDeleteForUserId: userId, deleteReasoning: "Admin requested deletion from the Lana panel." }),
      });
      if (res.ok) {
        await fetchCases();
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.message ?? `Couldn't propose deletion (HTTP ${res.status}).`);
      }
    } catch {
      setActionError("Lost connection to the server — try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function resetLana() {
    if (resetBusy) return;
    if (
      !confirm(
        "Reset ALL Lana data? This reactivates every account she's suspended (even ones you haven't reviewed yet), clears every fraud flag, and deletes all cases and chat history. Meant for testing after a change — not routine. Continue?"
      )
    )
      return;
    setResetBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/lana/reset", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setBackfill(null);
        setMessages([]);
        await fetchCases();
      } else {
        setActionError(data.message ?? "Reset failed.");
      }
    } catch {
      setActionError("Lost connection to the server — try again.");
    } finally {
      setResetBusy(false);
    }
  }

  async function runBulkCleanup() {
    if (cleanupBusy) return;
    const autoActionedCount = cases.filter((c) => c.status === "auto_actioned" && c.type === "duplicate_account").length;
    if (
      !confirm(
        `Permanently delete every account Lana has already auto-suspended as a high-confidence duplicate (${autoActionedCount} case${autoActionedCount === 1 ? "" : "s"} right now)? Each one is re-checked for real activity immediately before deleting — anything no longer safe to remove is skipped and reported back, not deleted. This cannot be undone.`
      )
    )
      return;
    setCleanupBusy(true);
    setActionError(null);
    setCleanupResult(null);
    try {
      const res = await fetch("/api/admin/lana/bulk-cleanup", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setCleanupResult(data);
        await fetchCases();
      } else {
        setActionError(data.message ?? "Bulk cleanup failed.");
      }
    } catch {
      setActionError("Lost connection to the server — try again.");
    } finally {
      setCleanupBusy(false);
    }
  }

  async function runBackfill() {
    if (backfill?.phase === "running") return;
    if (!confirm("Scan all existing accounts and withdrawal history for the same fraud patterns? This can create several group cases at once, and may auto-suspend some existing accounts at high confidence.")) return;

    setBackfill({ phase: "running", totalClusters: 0, checkedClusters: 0, casesCreated: 0, autoSuspended: 0, sharedPayoutCases: 0 });

    let done = false;
    let totals = { casesCreated: 0, autoSuspended: 0, sharedPayoutCases: 0 };
    let checkedClusters = 0;

    while (!done) {
      try {
        const res = await fetch("/api/admin/lana/backfill", { method: "POST" });
        const data = await res.json();
        if (!res.ok) {
          setBackfill((prev) => (prev ? { ...prev, phase: "error", error: data.message ?? `Scan failed (HTTP ${res.status}).` } : prev));
          return;
        }

        totals = {
          casesCreated: totals.casesCreated + data.casesCreatedThisBatch,
          autoSuspended: totals.autoSuspended + data.autoSuspendedThisBatch,
          sharedPayoutCases: totals.sharedPayoutCases + (data.sharedPayout?.distinctSharedNumbers ?? 0),
        };
        checkedClusters = data.totalClusters - data.remainingClusters;
        done = data.done;

        setBackfill({
          phase: done ? "done" : "running",
          totalClusters: data.totalClusters,
          checkedClusters,
          ...totals,
        });

        await fetchCases(); // keep the queue live-updating as cases are found, not just at the end
      } catch {
        setBackfill((prev) => (prev ? { ...prev, phase: "error", error: "Lost connection to the server mid-scan." } : prev));
        return;
      }
    }
  }

  async function sendChat() {
    const text = chatInput.trim();
    if (!text || chatBusy) return;
    setChatInput("");
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "admin", content: text, createdAt: new Date().toISOString() }]);
    setChatBusy(true);
    try {
      const res = await fetch("/api/admin/lana/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      setMessages((m) => [...m, { id: `local-reply-${Date.now()}`, role: "lana", content: data.reply ?? "…", createdAt: new Date().toISOString() }]);
    } catch {
      setMessages((m) => [...m, { id: `local-err-${Date.now()}`, role: "lana", content: "Something went wrong reaching me — try again.", createdAt: new Date().toISOString() }]);
    } finally {
      setChatBusy(false);
    }
  }

  const digest = digestLine(cases);

  return (
    <>
      {/* Unprompted notification — pops up even if the panel is closed,
          whenever Lana posts a new proactive briefing on her own. */}
      {unreadNotice && !open && (
        <button
          onClick={() => {
            setUnreadNotice(null);
            setHasUnread(false);
            setOpen(true);
            setTab("chat");
          }}
          className="fixed bottom-20 right-5 z-50 w-[calc(100vw-2.5rem)] max-w-[300px] text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-4 animate-in fade-in slide-in-from-bottom-2"
        >
          <div className="flex items-center gap-2 mb-1.5">
            <Bot size={16} className="text-blue-600" />
            <span className="text-xs font-semibold text-blue-600">Lana</span>
          </div>
          <p className="text-sm text-foreground line-clamp-4">{unreadNotice}</p>
        </button>
      )}

      {/* Floating launcher */}
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full shadow-xl px-4 py-3 text-white transition-transform hover:scale-105",
          cases.length > 0 ? "bg-red-600" : "bg-blue-600"
        )}
        title="Lana — trust & safety agent"
      >
        <span className="relative">
          <Bot size={20} />
          {hasUnread && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />}
        </span>
        <span className="hidden sm:inline text-sm font-medium">Lana</span>
        {cases.length > 0 && (
          <span className="flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full bg-white text-red-600 text-xs font-bold">
            {cases.length}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="relative w-full sm:w-[420px] h-full bg-white dark:bg-zinc-950 shadow-2xl flex flex-col">
            <div className="shrink-0 flex items-center justify-between p-4 bg-blue-600 text-white">
              <div className="flex items-center gap-2">
                <Bot size={22} />
                <div>
                  <p className="font-semibold leading-tight">Lana</p>
                  <p className="text-xs text-blue-100 leading-tight">Trust & safety agent</p>
                </div>
              </div>
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-lg hover:bg-white/20" aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <div className="shrink-0 flex border-b border-zinc-200 dark:border-zinc-800">
              <button
                onClick={() => setTab("cases")}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium",
                  tab === "cases" ? "text-blue-600 border-b-2 border-blue-600" : "text-zinc-500"
                )}
              >
                <ListChecks size={16} /> Cases {cases.length > 0 && `(${cases.length})`}
              </button>
              <button
                onClick={() => {
                  setTab("chat");
                  setHasUnread(false);
                  setUnreadNotice(null);
                }}
                className={cn(
                  "relative flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium",
                  tab === "chat" ? "text-blue-600 border-b-2 border-blue-600" : "text-zinc-500"
                )}
              >
                <MessageCircle size={16} /> Chat
                {hasUnread && <span className="absolute top-1.5 right-[30%] w-2 h-2 rounded-full bg-amber-400 animate-pulse" />}
              </button>
            </div>

            {tab === "cases" ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {actionError && (
                  <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/40 p-2.5 text-xs text-red-700 dark:text-red-400 flex items-start justify-between gap-2">
                    <span>{actionError}</span>
                    <button onClick={() => setActionError(null)} className="shrink-0 hover:opacity-70" aria-label="Dismiss error">
                      <X size={13} />
                    </button>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={runBackfill}
                    disabled={backfill?.phase === "running"}
                    className="flex-1 flex items-center justify-center gap-2 text-xs font-medium py-2 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-50"
                  >
                    {backfill?.phase === "running" ? <Loader2 size={13} className="animate-spin" /> : <ScanSearch size={13} />}
                    {backfill?.phase === "running" ? "Scanning…" : "Scan existing accounts & withdrawal history"}
                  </button>
                  <button
                    onClick={resetLana}
                    disabled={resetBusy}
                    title="Testing utility: reactivates everyone Lana suspended and wipes all cases/chat history"
                    className="shrink-0 flex items-center justify-center px-2.5 rounded-lg border border-dashed border-red-300 dark:border-red-900/50 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                  >
                    {resetBusy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                  </button>
                </div>

                {backfill && (
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
                    {backfill.phase !== "error" && (
                      <>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                          <span>
                            {backfill.totalClusters > 0
                              ? `${backfill.checkedClusters}/${backfill.totalClusters} similarity groups checked`
                              : "Starting…"}
                          </span>
                          <span>{backfill.phase === "done" ? "Done" : `${Math.round((backfill.checkedClusters / Math.max(1, backfill.totalClusters)) * 100)}%`}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
                          <div
                            className={cn("h-full rounded-full transition-all duration-300", backfill.phase === "done" ? "bg-green-500" : "bg-blue-600")}
                            style={{ width: `${backfill.totalClusters > 0 ? Math.min(100, (backfill.checkedClusters / backfill.totalClusters) * 100) : 5}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          {backfill.casesCreated} duplicate-account case{backfill.casesCreated === 1 ? "" : "s"} found
                          {backfill.autoSuspended > 0 && <> ({backfill.autoSuspended} auto-suspended)</>}
                          {backfill.sharedPayoutCases > 0 && <>, {backfill.sharedPayoutCases} shared-payout case{backfill.sharedPayoutCases === 1 ? "" : "s"}</>}
                          {backfill.phase === "running" && " so far…"}
                        </p>
                      </>
                    )}
                    {backfill.phase === "error" && (
                      <p className="text-[11px] text-red-600 dark:text-red-400">
                        Stopped at {backfill.checkedClusters}/{backfill.totalClusters || "?"} groups: {backfill.error}. Anything already found is in the queue below — safe to click Scan again, already-checked groups won&apos;t be re-flagged.
                      </p>
                    )}
                  </div>
                )}
                {digest && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/40 p-3 text-sm text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                    <span>{digest}</span>
                  </div>
                )}

                {cases.some((c) => c.status === "auto_actioned" && c.type === "duplicate_account") && (
                  <button
                    onClick={runBulkCleanup}
                    disabled={cleanupBusy}
                    title="Deletes every account already auto-suspended as a high-confidence duplicate, after re-checking each one is still safe to remove"
                    className="w-full flex items-center justify-center gap-2 text-xs font-medium py-2 rounded-lg border border-dashed border-red-300 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                  >
                    {cleanupBusy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    {cleanupBusy ? "Deleting…" : "Delete all confirmed duplicates"}
                  </button>
                )}
                {cleanupResult && (
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 space-y-1.5 text-[11px]">
                    <p className="text-foreground font-medium">
                      Deleted {cleanupResult.accountsDeleted} account{cleanupResult.accountsDeleted === 1 ? "" : "s"} across {cleanupResult.casesProcessed} case{cleanupResult.casesProcessed === 1 ? "" : "s"}.
                    </p>
                    {cleanupResult.accountsSkipped.length > 0 && (
                      <div className="text-amber-600 dark:text-amber-400">
                        <p className="font-medium">{cleanupResult.accountsSkipped.length} skipped (still there, needs your review):</p>
                        {cleanupResult.accountsSkipped.map((s) => (
                          <p key={s.userId}>{s.fullName} ({s.userId}) — {s.reason}</p>
                        ))}
                      </div>
                    )}
                    {cleanupResult.errors.length > 0 && (
                      <div className="text-red-600 dark:text-red-400">
                        <p className="font-medium">{cleanupResult.errors.length} failed:</p>
                        {cleanupResult.errors.map((e) => (
                          <p key={e.userId}>{e.userId} — {e.error}</p>
                        ))}
                      </div>
                    )}
                    <button onClick={() => setCleanupResult(null)} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300">Dismiss</button>
                  </div>
                )}
                {cases.length === 0 && (
                  <p className="text-sm text-zinc-500 text-center py-8">Nothing needs your attention right now.</p>
                )}
                {groupCases(cases).map(({ type, items }) => {
                  // Bulk actions per group — same PATCH each per-case button
                  // already uses, just run once per case in the group.
                  const implausibleOpenIds = type === "implausible_identity" ? items.filter((c) => c.status !== "auto_actioned").map((c) => c.id) : [];
                  const acknowledgeAllTypes = ["referral_farming", "shared_payout_number", "bounced_email", "registration_velocity", "suspicious_login_activity"];
                  const allIds = items.map((c) => c.id);

                  return (
                    <div key={type} className="space-y-2">
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">
                          {TYPE_LABEL[type] ?? type} ({items.length})
                        </span>
                        <div className="flex gap-1.5">
                          {acknowledgeAllTypes.includes(type) && items.length > 1 && (
                            <button
                              onClick={() => bulkAct(allIds, "dismiss")}
                              disabled={busyId === BULK_BUSY}
                              className="text-[11px] font-medium px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50"
                            >
                              Acknowledge all
                            </button>
                          )}
                          {implausibleOpenIds.length > 1 && (
                            <>
                              <button
                                onClick={() => bulkAct(implausibleOpenIds, "approve")}
                                disabled={busyId === BULK_BUSY}
                                className="text-[11px] font-medium px-2 py-1 rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                Suspend all
                              </button>
                              <button
                                onClick={() => bulkAct(implausibleOpenIds, "dismiss")}
                                disabled={busyId === BULK_BUSY}
                                className="text-[11px] font-medium px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50"
                              >
                                Dismiss all
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {items.map((c) => (
                        <CaseCard key={c.id} c={c} busyId={busyId} onAct={act} onProposeDelete={proposeDelete} />
                      ))}
                    </div>
                  );
                })}

                {recentResolved.length > 0 && (
                  <div className="pt-2">
                    <button
                      onClick={() => setShowHistory((v) => !v)}
                      className="text-[11px] font-medium text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                    >
                      {showHistory ? "Hide" : "Show"} recent history ({recentResolved.length})
                    </button>
                    {showHistory && (
                      <div className="mt-2 space-y-2">
                        {recentResolved.map((c) => (
                          <div key={c.id} className="rounded-lg border border-zinc-100 dark:border-zinc-900 p-2.5 text-[11px] text-zinc-500">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-zinc-600 dark:text-zinc-400">{TYPE_LABEL[c.type] ?? c.type}</span>
                              <span>{c.status.replace("_", " ")}</span>
                            </div>
                            <p className="mt-0.5">{c.summary}</p>
                            <p className="text-zinc-400">{formatDate(c.createdAt)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {messages.length === 0 && (
                    <p className="text-sm text-zinc-500 text-center py-8">Ask Lana anything — open cases, a specific user, what happened overnight.</p>
                  )}
                  {messages.map((m) => (
                    <div key={m.id} className={cn("flex", m.role === "admin" ? "justify-end" : "justify-start")}>
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm",
                          m.role === "admin" ? "bg-blue-600 text-white" : "bg-zinc-100 dark:bg-zinc-900 text-foreground"
                        )}
                      >
                        {m.content}
                      </div>
                    </div>
                  ))}
                  {chatBusy && (
                    <div className="flex justify-start">
                      <div className="rounded-2xl px-3.5 py-2 bg-zinc-100 dark:bg-zinc-900">
                        <Loader2 size={14} className="animate-spin text-zinc-500" />
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
                <div className="shrink-0 flex items-center gap-2 p-3 border-t border-zinc-200 dark:border-zinc-800">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && sendChat()}
                    placeholder="Message Lana…"
                    className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={sendChat}
                    disabled={chatBusy || !chatInput.trim()}
                    className="p-2 rounded-lg bg-blue-600 text-white disabled:opacity-50"
                  >
                    <Send size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function CaseCard({
  c,
  busyId,
  onAct,
  onProposeDelete,
}: {
  c: LanaCase;
  busyId: string | null;
  onAct: (caseId: string, decision: "approve" | "reject" | "dismiss") => void;
  onProposeDelete: (userId: string) => void;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400">
          {TYPE_LABEL[c.type] ?? c.type}
        </span>
        <span
          className={cn(
            "text-[11px] font-bold px-2 py-0.5 rounded-full",
            c.riskScore >= 80
              ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
              : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
          )}
        >
          risk {c.riskScore}
        </span>
      </div>
      <p className="text-sm font-medium text-foreground">{c.summary}</p>
      <p className="text-xs text-zinc-500">{c.reasoning}</p>
      {c.status === "auto_actioned" && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">
          ⚡ Lana already {c.autoActionTaken} this account — review below.
        </p>
      )}
      <p className="text-[11px] text-zinc-400">{formatDate(c.createdAt)}</p>

      <div className="flex flex-wrap gap-2 pt-1">
        {c.type === "duplicate_account" && c.status === "auto_actioned" && (
          <>
            <ActionButton icon={Check} label="Confirm" onClick={() => onAct(c.id, "approve")} busy={busyId === c.id} />
            <ActionButton icon={Ban} label={c.proposedAction === "suspend_others" ? "Unsuspend the others" : "Unsuspend"} onClick={() => onAct(c.id, "reject")} busy={busyId === c.id} variant="neutral" />
          </>
        )}
        {(c.type === "duplicate_account" || c.type === "implausible_identity") && c.status !== "auto_actioned" && c.proposedAction === "suspend" && (
          <>
            <ActionButton icon={ShieldAlert} label="Suspend" onClick={() => onAct(c.id, "approve")} busy={busyId === c.id} />
            <ActionButton icon={Ban} label="Dismiss" onClick={() => onAct(c.id, "dismiss")} busy={busyId === c.id} variant="neutral" />
          </>
        )}
        {c.type === "duplicate_account" && c.status !== "auto_actioned" && c.proposedAction === "suspend_others" && (
          <>
            <ActionButton icon={ShieldAlert} label="Suspend the others" onClick={() => onAct(c.id, "approve")} busy={busyId === c.id} />
            <ActionButton icon={Ban} label="Dismiss" onClick={() => onAct(c.id, "dismiss")} busy={busyId === c.id} variant="neutral" />
          </>
        )}
        {c.type === "duplicate_account" && c.proposedAction === "delete_account" && (
          <>
            <ActionButton icon={Trash2} label="Delete account" onClick={() => onAct(c.id, "approve")} busy={busyId === c.id} variant="danger" />
            <ActionButton icon={Ban} label="Cancel" onClick={() => onAct(c.id, "dismiss")} busy={busyId === c.id} variant="neutral" />
          </>
        )}
        {c.type === "duplicate_account" && c.proposedAction === "suspend" && c.status === "auto_actioned" && (
          <ActionButton icon={Trash2} label="Propose deletion instead" onClick={() => onProposeDelete(c.subjectUserId)} busy={busyId === c.subjectUserId} variant="danger" />
        )}
        {c.type === "suspicious_withdrawal" && (
          <>
            <ActionButton icon={Ban} label="Reject withdrawal" onClick={() => onAct(c.id, "approve")} busy={busyId === c.id} variant="danger" />
            <ActionButton icon={Check} label="Looks legit" onClick={() => onAct(c.id, "dismiss")} busy={busyId === c.id} variant="neutral" />
          </>
        )}
        {(c.type === "referral_farming" || c.type === "shared_payout_number" || c.type === "bounced_email" || c.type === "registration_velocity" || c.type === "suspicious_login_activity") && (
          <ActionButton icon={Check} label="Acknowledge" onClick={() => onAct(c.id, "dismiss")} busy={busyId === c.id} variant="neutral" />
        )}
      </div>

      {c.subject && (
        <p className="text-[11px] text-zinc-400 pt-1">
          {c.proposedAction === "suspend_others" ? "Keeping active: " : ""}
          {c.subject.fullName} · {c.subject.userId} · {c.subject.email}
        </p>
      )}
      {c.relatedUsers.length > 0 && (
        <div className="pt-1 space-y-0.5">
          <p className="text-[11px] text-zinc-400 font-medium">
            {c.proposedAction === "suspend_others" ? "Suspending:" : "Also involved:"}
          </p>
          {c.relatedUsers.map((u) => (
            <p key={u.id} className="text-[11px] text-zinc-400">
              {u.fullName} · {u.userId} · {u.status}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  busy,
  variant = "primary",
}: {
  icon: typeof Check;
  label: string;
  onClick: () => void;
  busy: boolean;
  variant?: "primary" | "neutral" | "danger";
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={cn(
        "flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50",
        variant === "primary" && "bg-blue-600 text-white hover:bg-blue-700",
        variant === "danger" && "bg-red-600 text-white hover:bg-red-700",
        variant === "neutral" && "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800"
      )}
    >
      {busy ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />}
      {label}
    </button>
  );
}
