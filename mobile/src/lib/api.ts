// Talks to the HustleClickGH server with the same accounts as the website.
//
// Sign-in uses NextAuth's own endpoints. The session cookie lands in the
// phone's native cookie store, which the app's fetch calls and its WebView
// screens share, so one sign-in covers both.
import { Platform } from "react-native";

export const SITE = "https://www.hustleclickgh.com";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(SITE + path, {
      credentials: "include",
      ...init,
      headers: {
        Accept: "application/json",
        "X-HustleClick-App": Platform.OS,
        ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError("No internet connection. Check your data or Wi-Fi and try again.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new ApiError(data?.message || "Something went wrong. Please try again.", res.status);
  return data;
}

export type SessionUser = {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  status?: string;
  profileCompleted?: boolean;
  consentAccepted?: boolean;
};

export async function getSession(): Promise<SessionUser | null> {
  const s = await api<{ user?: SessionUser }>("/api/auth/session");
  return s?.user?.id ? s.user : null;
}

async function csrf(): Promise<string> {
  const { csrfToken } = await api<{ csrfToken: string }>("/api/auth/csrf");
  return csrfToken;
}

/** NextAuth credentials-style sign-in; returns an error message or null. */
async function nextAuthSignIn(provider: string, fields: Record<string, string>): Promise<string | null> {
  const csrfToken = await csrf();
  const body = new URLSearchParams({ ...fields, csrfToken, callbackUrl: SITE + "/dashboard", json: "true" }).toString();
  let res: Response;
  try {
    res = await fetch(`${SITE}/api/auth/callback/${provider}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body,
    });
  } catch {
    return "No internet connection. Check your data or Wi-Fi and try again.";
  }
  const data = (await res.json().catch(() => ({}))) as { url?: string };
  if (!data.url) return "Sign-in failed. Please try again.";
  // React Native's URL class can't read query params, so parse by hand.
  const m = /[?&]error=([^&#]*)/.exec(data.url);
  if (!m) return null;
  return decodeURIComponent(m[1].replace(/\+/g, " ")) || "Sign-in failed. Please try again.";
}

export async function signInWithPassword(userId: string, password: string): Promise<string | null> {
  const err = await nextAuthSignIn("credentials", { userId: userId.trim(), password });
  if (!err) return null;
  if (err === "Account suspended") return "Your account has been suspended. Please contact support.";
  return "That User ID or password isn't right.";
}

export async function signInWithHandoff(code: string, verifier: string): Promise<string | null> {
  return nextAuthSignIn("app-handoff", { code, verifier });
}

export async function signOut(): Promise<void> {
  const csrfToken = await csrf().catch(() => "");
  await fetch(`${SITE}/api/auth/signout`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken, json: "true" }).toString(),
  }).catch(() => {});
}

export async function registrationStatus(): Promise<{ open: boolean; message?: string }> {
  return api<{ open: boolean; message?: string }>("/api/registration-status").catch(() => ({ open: true }));
}

export type RegisterInput = {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  country: string;
  region: string;
  city: string;
  idType?: string;
  idNumber?: string;
  referralId?: string;
  consentAgreed: boolean;
  consentName: string;
  ageConfirmed: boolean;
};

export async function register(input: RegisterInput): Promise<void> {
  await api("/api/auth/register", { method: "POST", body: JSON.stringify(input) });
}

// ---- Contributor data -------------------------------------------------------

export type Activity = { id: string; type: "survey" | "withdrawal" | "data_project"; title: string; amount: number; status: string; date: string };
export type DashboardStats = {
  balance: number;
  totalEarned: number;
  surveysCompleted: number;
  referralCount: number;
  pendingWithdrawals: number;
  availableSurveys: number;
  recentActivity: Activity[];
};
export const getDashboard = () => api<DashboardStats>("/api/dashboard/stats");

export type Project = {
  id: string;
  title: string;
  description: string;
  projectType: string;
  reward: number | null;
  rewardHidden?: boolean;
  currency?: string;
  eligible: boolean;
  ineligibleReason: string | null;
  userSubmissionStatus: string | null;
  slotsRemaining: number;
  locationLabel?: string;
  languages?: string[];
};
export const getProjects = () => api<{ projects: Project[] }>("/api/data-projects").then((r) => r.projects);

export type Profile = {
  user: {
    id: string;
    userId: string;
    fullName: string;
    email: string;
    phone: string;
    image?: string | null;
    role: string;
    verified?: boolean;
    balance: number;
    totalEarned: number;
    referralCode: string;
    personalCallCode?: string | null;
    createdAt: string;
  };
};
export const getProfile = () => api<Profile>("/api/profile");

export const money = (n: number | null | undefined) =>
  `GH₵ ${Number(n ?? 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type Withdrawal = {
  id: string;
  amount: number;
  paymentMethod: string;
  mobileNumber: string;
  accountName: string;
  status: "pending" | "approved" | "rejected" | string;
  requestedAt: string;
};
export const getWithdrawals = () => api<{ withdrawals: Withdrawal[] }>("/api/withdrawals").then((r) => r.withdrawals ?? []);
export const requestWithdrawal = (input: { amount: number; paymentMethod: string; mobileNumber: string; accountName: string }) =>
  api<{ message?: string }>("/api/withdrawals", { method: "POST", body: JSON.stringify(input) });

// Stored values match the website (admins see them on the Payments page).
export const NETWORKS = [
  { value: "MTN Mobile Money", label: "MTN MoMo", color: "#ffcb05" },
  { value: "Vodafone Cash", label: "Telecel Cash", color: "#e30613" },
  { value: "AirtelTigo Money", label: "AT Money", color: "#1d4ed8" },
];
export const MIN_WITHDRAWAL = 10;
