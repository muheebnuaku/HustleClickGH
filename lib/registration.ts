import { prisma } from "@/lib/prisma";

/**
 * Whether new contributor accounts can be created. Admins switch it on the
 * Users page. When closed, the register API refuses (so it can't be bypassed),
 * Google sign-in won't create accounts, and the sign-up form shows `message`.
 * Existing members are unaffected; admin-created organisation accounts too.
 */

const KEY = "registration_settings";

export const DEFAULT_CLOSED_MESSAGE =
  "We're not taking new registrations at the moment. Please check back soon, and follow our updates for when sign-ups reopen.";

export interface RegistrationSettings {
  open: boolean;
  message: string;
  changedAt: string | null;
  changedBy: string | null;
}

export async function getRegistrationSettings(): Promise<RegistrationSettings> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
    const s = row ? (JSON.parse(row.value) as Partial<RegistrationSettings>) : {};
    return {
      open: s.open !== false,
      message: (s.message || "").trim() || DEFAULT_CLOSED_MESSAGE,
      changedAt: s.changedAt ?? null,
      changedBy: s.changedBy ?? null,
    };
  } catch {
    // Fail open: a settings hiccup must not lock everyone out of signing up.
    return { open: true, message: DEFAULT_CLOSED_MESSAGE, changedAt: null, changedBy: null };
  }
}

export async function saveRegistrationSettings(input: { open: boolean; message?: string }, changedBy: string) {
  const s: RegistrationSettings = {
    open: input.open === true,
    message: String(input.message ?? "").trim().slice(0, 500) || DEFAULT_CLOSED_MESSAGE,
    changedAt: new Date().toISOString(),
    changedBy,
  };
  await prisma.appSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: JSON.stringify(s) },
    update: { value: JSON.stringify(s) },
  });
  return s;
}
