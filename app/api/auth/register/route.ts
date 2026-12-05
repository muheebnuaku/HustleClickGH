export const dynamic = "force-dynamic";
import { NextResponse, after } from "next/server";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { SITE_CONFIG, REFERRAL_CAP } from "@/lib/constants";
import { logActivity, getIp } from "@/lib/activity-log";
import { encryptField, lastChars, isEncryptionConfigured } from "@/lib/crypto";
import { CONSENT_VERSION } from "@/lib/legal";
import { sendEmail, welcomeEmail } from "@/lib/email";
import { checkDuplicateRisk } from "@/lib/fraud-check";
import { evaluateRegistration } from "@/lib/lana";
import { domainCanReceiveMail } from "@/lib/email-domain-check";
import { looksLikeGibberishName, looksLikeGibberishEmail, checkRegistrationVelocity, velocityWorthFlagging } from "@/lib/registration-guard";
import { flagRegistrationVelocity } from "@/lib/lana";
import { getRegistrationSettings } from "@/lib/registration";

async function generateUserId(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const digits = Math.floor(1000 + Math.random() * 9000).toString();
    const userId = `USER${digits}`;
    const existing = await prisma.user.findUnique({ where: { userId } });
    if (!existing) return userId;
  }
  // Fallback to 6 digits if 4-digit space is nearly exhausted
  const digits = Math.floor(100000 + Math.random() * 900000).toString();
  return `USER${digits}`;
}

function generateReferralCode(): string {
  return Math.random().toString(36).substring(2, 10).toUpperCase();
}

function generatePersonalCallCode(): string {
  // Generate a unique 5-character alphanumeric code (letters + digits, easy to share verbally)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excluding confusing chars: 0, O, I, 1
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function POST(request: Request) {
  try {
    // Admins can pause sign-ups (Users page); refuse before doing any work.
    const registration = await getRegistrationSettings();
    if (!registration.open) {
      return NextResponse.json({ message: registration.message, registrationClosed: true }, { status: 403 });
    }

    const body = await request.json();
    const {
      fullName,
      email,
      phone,
      password,
      referralId,
      country,
      region,
      city,
      idType,
      idNumber,
      consentAgreed,
      consentName,
      ageConfirmed,
    } = body;

    // Validate required fields
    if (!fullName || !email || !phone || !password) {
      return NextResponse.json(
        { message: "All fields are required" },
        { status: 400 }
      );
    }

    // Location is required for contributors (Ghana Data Protection Act: purpose-bound collection)
    if (!country || !region || !city) {
      return NextResponse.json(
        { message: "Country, region, and city are required" },
        { status: 400 }
      );
    }

    // ID is optional for now — but if given it must look valid
    if (idNumber && String(idNumber).trim().length < 4) {
      return NextResponse.json(
        { message: "Please enter a valid ID number, or leave it blank" },
        { status: 400 }
      );
    }

    // Contributors must be adults (privacy policy §8). Recorded as its own consent row.
    if (ageConfirmed !== true) {
      return NextResponse.json({ message: "You must confirm you are 18 or older to take part." }, { status: 400 });
    }

    // Consent to the Data Processing Agreement is required and must be explicit
    if (consentAgreed !== true || !consentName || String(consentName).trim().length < 2) {
      return NextResponse.json(
        { message: "You must read and sign the Data Processing Agreement to register" },
        { status: 400 }
      );
    }

    // Reject obviously-fake email domains (typos, made-up domains) before
    // creating anything. Can't catch a valid domain with a nonexistent
    // mailbox (e.g. a typo'd Gmail address) — see lib/email-bounce-check.ts
    // for that half of the problem.
    if (!(await domainCanReceiveMail(email))) {
      return NextResponse.json(
        { message: "That email address doesn't look valid — please double-check it for typos." },
        { status: 400 }
      );
    }

    // Reject names that are plainly not real (e.g. "Hshjs" — no vowels at
    // all, or a single meme/troll word). Deliberately conservative to avoid
    // blocking genuine short/unusual names — see lib/registration-guard.ts.
    if (looksLikeGibberishName(String(fullName))) {
      return NextResponse.json(
        { message: "Please enter your real full name to register." },
        { status: 400 }
      );
    }

    // Same check on the email's local-part (e.g. "shhd@gmail.com" — a
    // domain-valid, MX-passing address whose mailbox name is still
    // keyboard-mash). The domain-existence check above can't catch this;
    // it only proves gmail.com can receive mail, not that this specific
    // address is a real person's.
    if (looksLikeGibberishEmail(String(email))) {
      return NextResponse.json(
        { message: "That email address doesn't look valid — please double-check it for typos." },
        { status: 400 }
      );
    }

    // A burst of registrations from one IP in a short window is either a
    // busy shared network (common in Ghana — carrier NAT, offices) or a
    // scripted mass-signup. Only hard-blocks at a level far past normal
    // shared-network traffic; moderate bursts are flagged for review instead
    // of blocked, to avoid punishing genuine users behind the same gateway.
    // Also checks the browser's exact user-agent string, which is a tighter
    // signal than IP alone (survives IP-rotating scripts, since real
    // distinct people essentially never share a byte-identical UA at volume).
    const ip = getIp(request);
    const userAgent = request.headers.get("user-agent");
    const velocity = await checkRegistrationVelocity(ip, userAgent);
    if (velocity.block) {
      return NextResponse.json(
        { message: "Too many accounts have been created from this network recently. Please try again later or contact support." },
        { status: 429 }
      );
    }

    // Check if user exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "User with this email already exists" },
        { status: 400 }
      );
    }

    // Block re-registration on a phone number that's already tied to an
    // account — the clearest multi-accounting signal, so it's a hard reject
    // rather than just a flag.
    const existingPhone = await prisma.user.findFirst({
      where: { phone },
    });

    if (existingPhone) {
      return NextResponse.json(
        { message: "This phone number is already registered to an account" },
        { status: 400 }
      );
    }

    // AI-assisted check for near-duplicate accounts (similar phone/email/
    // location, not an exact match). Never blocks signup — flags the new
    // account for admin review. See lib/fraud-check.ts.
    const duplicateRisk = await checkDuplicateRisk({
      fullName,
      email,
      phone,
      city: String(city).trim(),
      region: String(region).trim(),
    });

    // Hash password
    const hashedPassword = await hash(password, 12);

    // Generate unique user ID and referral code
    const userId = await generateUserId();
    const referralCode = generateReferralCode();
    const personalCallCode = generatePersonalCallCode();

    // Handle referral
    let referredBy = null;
    let referrerIsManager = false;
    if (referralId) {
      const referrer = await prisma.user.findUnique({
        where: { referralCode: referralId },
        select: { id: true, role: true },
      });
      if (referrer) {
        referredBy = referrer.id;
        referrerIsManager = referrer.role === "manager";
      }
    }

    // ID is optional. When supplied, encrypt it at rest and keep only the last
    // 4 characters in the clear for display.
    const rawId = idNumber ? String(idNumber).trim() : "";
    if (rawId && !isEncryptionConfigured()) {
      console.warn("[register] FIELD_ENCRYPTION_KEY not set — storing ID number WITHOUT encryption.");
    }
    const storedId = rawId ? (isEncryptionConfigured() ? encryptField(rawId) : rawId) : null;

    // Create user
    const user = await prisma.user.create({
      data: {
        userId,
        fullName,
        email,
        phone,
        password: hashedPassword,
        referralCode,
        personalCallCode,
        referredBy,
        role: "user",
        country: String(country).trim(),
        region: String(region).trim(),
        city: String(city).trim(),
        idType: rawId && idType ? String(idType).trim() : null,
        idNumber: storedId,
        idNumberLast4: rawId ? lastChars(rawId, 4) : null,
        profileCompleted: true,
        consentSignedAt: new Date(),
        consentVersion: CONSENT_VERSION,
        ...(duplicateRisk.flagged
          ? {
              fraudRiskScore: duplicateRisk.riskScore,
              fraudRiskReason: duplicateRisk.reason,
              fraudFlaggedAt: new Date(),
              suspectedDuplicateOfUserId: duplicateRisk.suspectedDuplicateOfUserId,
            }
          : {}),
      },
    });

    if (duplicateRisk.flagged) {
      logActivity({
        type: "fraud_flagged",
        userId: user.id,
        userName: user.fullName,
        severity: "warning",
        metadata: {
          userId: user.userId,
          riskScore: duplicateRisk.riskScore,
          reason: duplicateRisk.reason,
          suspectedDuplicateOfUserId: duplicateRisk.suspectedDuplicateOfUserId,
        },
        ip: getIp(request),
      });

      // Opens (and, if high-confidence, immediately auto-actions) a Lana case
      // so this shows up in the admin panel's queue, not just the log.
      await evaluateRegistration(user, duplicateRisk);
    }

    // Moderate registration bursts (below the hard-block threshold above,
    // by IP or by shared browser fingerprint) still get surfaced for review
    // — this is what catches a wave of first-of-their-kind junk accounts
    // that don't yet resemble any existing account closely enough to trip
    // the duplicate check.
    if (velocityWorthFlagging(velocity.ipCount, velocity.uaCount)) {
      await flagRegistrationVelocity(user, velocity.ipCount, velocity.uaCount, ip);
    }

    // Auditable consent record
    await prisma.consentRecord.create({
      data: {
        userId: user.id,
        documentType: "data_processing_agreement",
        documentVersion: CONSENT_VERSION,
        signedName: String(consentName).trim(),
        agreed: true,
        ipAddress: getIp(request),
        userAgent: request.headers.get("user-agent"),
      },
    });
    await prisma.consentRecord.create({
      data: {
        userId: user.id,
        documentType: "age_confirmation_18_plus",
        documentVersion: "1.0",
        signedName: String(consentName).trim(),
        agreed: true,
        ipAddress: getIp(request),
        userAgent: request.headers.get("user-agent"),
      },
    });

    // If user was referred, check if referrer can accept more referrals
    // (REFERRAL_CAP for contributors; managers are unlimited).
    //
    // This used to be a plain count-then-create with no lock: read
    // referralCount, then separately create if under REFERRAL_CAP. That's a
    // race — a burst of near-simultaneous registrations under the same
    // referral code (exactly what a scripted mass-registration wave looks
    // like) can all run their count check before any of them commits, so
    // every one of them sees the same "still under the cap" count and all
    // proceed, blowing straight through it. Fixed by locking the referrer's
    // row for the duration of an interactive transaction, so concurrent
    // registrations under the same code serialize instead of racing.
    if (referredBy) {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${referredBy} FOR UPDATE`;

        const referralCount = await tx.referral.count({ where: { referrerId: referredBy } });
        if (!referrerIsManager && referralCount >= REFERRAL_CAP) return;

        await tx.referral.create({
          data: {
            referrerId: referredBy,
            referredId: user.id,
            earned: SITE_CONFIG.survey.referralBonus,
          },
        });
        await tx.user.update({
          where: { id: referredBy },
          data: {
            balance: { increment: SITE_CONFIG.survey.referralBonus },
            totalEarned: { increment: SITE_CONFIG.survey.referralBonus },
          },
        });
      });
    }

    // Welcome email with their User ID — the ONLY place it's ever sent (see
    // the registration success screen, which deliberately doesn't show it).
    // Using after() rather than a bare unawaited call: a plain fire-and-
    // forget promise here risks Vercel freezing the function before the
    // send actually completes, which would be a real problem given the
    // whole bounce-detection/unclaimed-account cleanup system assumes this
    // email genuinely gets attempted.
    const welcome = welcomeEmail(user.fullName, user.userId);
    const registerIp = getIp(request);
    after(async () => {
      await sendEmail({ to: user.email, subject: welcome.subject, html: welcome.html }).catch(() => {});
      await logActivity({
        type: "register",
        userId: user.id,
        userName: user.fullName,
        severity: "success",
        metadata: { userId: user.userId, email: user.email, referredBy: referredBy ?? undefined },
        ip: registerIp,
      });
    });

    return NextResponse.json({
      message: "User created successfully",
      userId: user.userId,
    });
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { message: "An error occurred during registration" },
      { status: 500 }
    );
  }
}
