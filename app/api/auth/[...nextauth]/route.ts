import NextAuth, { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import AppleProvider from "next-auth/providers/apple";
import { compare } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getRegistrationSettings } from "@/lib/registration";
import { logActivity } from "@/lib/activity-log";
import { CONSENT_VERSION } from "@/lib/legal";
import { verifyAuthToken } from "@/lib/webauthn";
import { verifyHandoffCode } from "@/lib/app-handoff";

// Helper to generate unique USER + 4-digit ID
async function generateUserId(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const digits = Math.floor(1000 + Math.random() * 9000).toString();
    const userId = `USER${digits}`;
    const existing = await prisma.user.findUnique({ where: { userId } });
    if (!existing) return userId;
  }
  const digits = Math.floor(100000 + Math.random() * 900000).toString();
  return `USER${digits}`;
}

// Same alphabet as register route — no confusing characters
async function generatePersonalCallCode(): Promise<string> {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = "";
    for (let i = 0; i < 5; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    const existing = await prisma.user.findUnique({ where: { personalCallCode: code } });
    if (!existing) return code;
  }
  // Extremely unlikely fallback — 6 chars
  let code = "";
  for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    }),
    // Apple sign-in only when it's configured; without a client id every
    // attempt fails with "client_id is required".
    ...(process.env.APPLE_CLIENT_ID && process.env.APPLE_CLIENT_SECRET
      ? [AppleProvider({ clientId: process.env.APPLE_CLIENT_ID, clientSecret: process.env.APPLE_CLIENT_SECRET })]
      : []),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        userId: { label: "User ID", type: "text" },
        password: { label: "Password", type: "password" },
        selectedRole: { label: "Selected Role", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.userId || !credentials?.password) {
          throw new Error("Invalid credentials");
        }

        const user = await prisma.user.findUnique({
          where: { userId: credentials.userId },
        });

        if (!user) {
          await logActivity({
            type: "login_failed",
            severity: "error",
            metadata: { userId: credentials.userId, reason: "User not found" },
          });
          throw new Error("User not found");
        }

        const isPasswordValid = await compare(credentials.password, user.password);

        if (!isPasswordValid) {
          await logActivity({
            type: "login_failed",
            userId: user.id,
            userName: user.fullName,
            severity: "error",
            metadata: { userId: credentials.userId, reason: "Invalid password" },
          });
          throw new Error("Invalid password");
        }

        if (user.status !== "active") {
          await logActivity({
            type: "login_failed",
            userId: user.id,
            userName: user.fullName,
            severity: "warning",
            metadata: { userId: credentials.userId, reason: "Account suspended" },
          });
          throw new Error("Account suspended");
        }

        await logActivity({
          type: "login",
          userId: user.id,
          userName: user.fullName,
          severity: "success",
          metadata: { userId: user.userId, role: user.role },
        });

        return {
          id: user.id,
          userId: user.userId,
          name: user.fullName,
          email: user.email,
          role: user.role,
          profileCompleted: user.profileCompleted,
          consentAccepted: user.consentVersion === CONSENT_VERSION,
        };
      },
    }),
    // Biometric / passkey sign-in. The passkey is verified in
    // /api/webauthn/auth/verify, which returns a short-lived signed token; here
    // we only validate that token and establish the session.
    CredentialsProvider({
      id: "webauthn",
      name: "Biometric",
      credentials: { token: { label: "Token", type: "text" } },
      async authorize(credentials) {
        if (!credentials?.token) throw new Error("Invalid biometric token");
        const userDbId = verifyAuthToken(credentials.token);
        if (!userDbId) throw new Error("Biometric verification failed or expired");

        const user = await prisma.user.findUnique({ where: { id: userDbId } });
        if (!user) throw new Error("User not found");
        if (user.status !== "active") throw new Error("Account suspended");

        await logActivity({
          type: "login",
          userId: user.id,
          userName: user.fullName,
          severity: "success",
          metadata: { userId: user.userId, role: user.role, method: "biometric" },
        });

        return {
          id: user.id,
          userId: user.userId,
          name: user.fullName,
          email: user.email,
          role: user.role,
          profileCompleted: user.profileCompleted,
          consentAccepted: user.consentVersion === CONSENT_VERSION,
        };
      },
    }),
    // Phone-app hand-off: Google sign-in ran in the phone's browser (Google
    // blocks it inside WebViews); the app proves it started that sign-in with
    // the PKCE-style verifier. See lib/app-handoff.ts.
    CredentialsProvider({
      id: "app-handoff",
      name: "App sign-in",
      credentials: { code: { label: "Code", type: "text" }, verifier: { label: "Verifier", type: "text" } },
      async authorize(credentials) {
        const userDbId = verifyHandoffCode(credentials?.code ?? "", credentials?.verifier ?? "");
        if (!userDbId) throw new Error("App sign-in expired. Please try again.");

        const user = await prisma.user.findUnique({ where: { id: userDbId } });
        if (!user) throw new Error("User not found");
        if (user.status !== "active") throw new Error("Account suspended");

        await logActivity({
          type: "login",
          userId: user.id,
          userName: user.fullName,
          severity: "success",
          metadata: { userId: user.userId, role: user.role, method: "app-handoff" },
        });

        return {
          id: user.id,
          userId: user.userId,
          name: user.fullName,
          email: user.email,
          role: user.role,
          profileCompleted: user.profileCompleted,
          consentAccepted: user.consentVersion === CONSENT_VERSION,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      // Handle OAuth sign in (Google/Apple)
      if (account?.provider === "google" || account?.provider === "apple") {
        try {
          // Check if user exists by email
          const existingUser = await prisma.user.findUnique({
            where: { email: user.email! },
          });

          if (!existingUser) {
            // Sign-ups paused by an admin: don't create the account; explain on the login page.
            if (!(await getRegistrationSettings()).open) return "/login?registration=closed";
            // Create new user for OAuth — always generate a personal call code
            const userId = await generateUserId();
            const personalCallCode = await generatePersonalCallCode();
            const created = await prisma.user.create({
              data: {
                userId,
                fullName: user.name || "User",
                email: user.email!,
                phone: "",
                password: "", // OAuth users don't have password
                role: "user",
                status: "active",
                referralCode: userId,
                balance: 0,
                totalEarned: 0,
                personalCallCode,
              },
            });
            await logActivity({
              type: "register",
              userId: created.id,
              userName: created.fullName,
              severity: "success",
              metadata: { provider: account.provider, email: user.email, userId: created.userId },
            });
          } else {
            // Existing user — check if suspended
            if (existingUser.status !== "active") {
              await logActivity({
                type: "login_failed",
                userId: existingUser.id,
                userName: existingUser.fullName,
                severity: "warning",
                metadata: { provider: account.provider, email: user.email, reason: "Account suspended" },
              });
              return false;
            }
            // Backfill call code if somehow missing
            if (!existingUser.personalCallCode) {
              const personalCallCode = await generatePersonalCallCode();
              await prisma.user.update({
                where: { id: existingUser.id },
                data: { personalCallCode },
              });
            }
            await logActivity({
              type: "login",
              userId: existingUser.id,
              userName: existingUser.fullName,
              severity: "success",
              metadata: { provider: account.provider, email: user.email, userId: existingUser.userId, role: existingUser.role },
            });
          }
          return true;
        } catch (error) {
          console.error("OAuth sign in error:", error);
          return false;
        }
      }
      return true;
    },
    async jwt({ token, user, account, trigger }) {
      if (user) {
        // For credentials / biometric login (all fields returned by authorize)
        if (!account || account.provider === "credentials" || account.provider === "webauthn" || account.provider === "app-handoff") {
          token.id = user.id;
          token.userId = user.userId;
          token.role = user.role;
          token.profileCompleted = user.profileCompleted ?? false;
          token.consentAccepted = user.consentAccepted ?? false;
        } else {
          // For OAuth login, fetch user from database
          const dbUser = await prisma.user.findUnique({
            where: { email: user.email! },
          });
          if (dbUser) {
            token.id = dbUser.id;
            token.userId = dbUser.userId;
            token.role = dbUser.role;
            token.profileCompleted = dbUser.profileCompleted;
            token.consentAccepted = dbUser.consentVersion === CONSENT_VERSION;
          }
        }
      }

      if (user) {
        token.status = "active"; // just authenticated → active (login blocks suspended)
        token.statusAt = Date.now();
      }

      // Refresh token from DB when the client calls session.update()
      // (e.g. after accepting consent or completing onboarding, so the gates reopen).
      if (trigger === "update" && token.id) {
        const dbUser = await prisma.user.findUnique({ where: { id: token.id as string } });
        if (dbUser) {
          token.role = dbUser.role;
          token.profileCompleted = dbUser.profileCompleted;
          token.consentAccepted = dbUser.consentVersion === CONSENT_VERSION;
          token.status = dbUser.status;
          token.statusAt = Date.now();
        }
      }

      // Periodically re-check suspension AND role so middleware (which reads the
      // JWT) reflects an admin suspending someone or granting/revoking manager
      // AFTER they logged in. Throttled to 5 min: every check is a database read
      // inside a serverless call, and those were a real share of the CPU bill.
      if (!user && token.id && (typeof token.statusAt !== "number" || Date.now() - token.statusAt > 5 * 60_000)) {
        const dbUser = await prisma.user.findUnique({ where: { id: token.id as string }, select: { status: true, role: true } });
        token.status = dbUser?.status ?? "suspended";
        if (dbUser?.role) token.role = dbUser.role;
        token.statusAt = Date.now();
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.userId = token.userId as string;
        session.user.role = token.role as string;
        session.user.profileCompleted = Boolean(token.profileCompleted);
        session.user.consentAccepted = Boolean(token.consentAccepted);
        // Authoritative status + role: getServerSession runs this callback on every
        // protected API request, so a user suspended (or whose manager role was
        // revoked) after login is affected immediately (a cheap indexed lookup).
        // Missing user → treat as suspended.
        if (token.id) {
          const dbUser = await prisma.user.findUnique({ where: { id: token.id as string }, select: { status: true, role: true, leaderRole: true, leaderAlsoSupervisor: true } });
          session.user.status = dbUser?.status ?? "suspended";
          if (dbUser?.role) session.user.role = dbUser.role;
          // Lets the sidebar show "My Team" on first paint instead of after /api/profile.
          session.user.leaderRole = dbUser?.leaderRole ?? null;
          session.user.leaderAlsoSupervisor = !!dbUser?.leaderAlsoSupervisor;
        } else {
          session.user.status = "suspended";
        }
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
  secret: process.env.NEXTAUTH_SECRET,
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
