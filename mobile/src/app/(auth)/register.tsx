// Create account in four short steps. Same rules as the website's form
// (app/login/page.tsx registerSchema + /api/auth/register).
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";
import { AuthShell, Button, Check, Field, Ionicons, Notice, Select } from "../../components/ui";
import { ApiError, SITE, register, registrationStatus } from "../../lib/api";
import { COUNTRIES, findCountry, regionsFor } from "../../lib/countries";
import { markHasAccount } from "../../lib/session";
import { colors, radius } from "../../lib/theme";

const ID_TYPES = [
  { value: "ghana_card", label: "Ghana Card (National ID)" },
  { value: "passport", label: "Passport" },
  { value: "voter_id", label: "Voter ID" },
  { value: "drivers_license", label: "Driver's License" },
  { value: "other", label: "Other" },
];

const CONSENT_SUMMARY =
  "I confirm the information I have provided is accurate, and I consent to HustleClickGH " +
  "collecting and processing my personal data (including my identity details, location, " +
  "and the voice, image, video, and survey data I contribute) for the purpose of building " +
  "consented AI training datasets, which may be shared with vetted partner organizations. " +
  "I have read and agree to the Data Processing Agreement and Privacy Policy.";

const STEPS = ["About you", "Where you are", "Secure your account", "Agreement"];

const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.name, label: c.name }));

const PASSWORD_RULES: { test: (p: string) => boolean; label: string }[] = [
  { test: (p) => p.length >= 8, label: "At least 8 characters" },
  { test: (p) => /[A-Z]/.test(p), label: "1 uppercase letter" },
  { test: (p) => /[0-9]/.test(p), label: "1 number" },
  { test: (p) => /[^A-Za-z0-9]/.test(p), label: "1 symbol" },
];

type Form = {
  fullName: string;
  email: string;
  country: string;
  region: string;
  city: string;
  phone: string;
  idType: string;
  idNumber: string;
  password: string;
  confirm: string;
  referralId: string;
  signature: string;
  adult: boolean;
  agreed: boolean;
};

export default function Register() {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>({
    fullName: "",
    email: "",
    country: "Ghana",
    region: "",
    city: "",
    phone: "+233 ",
    idType: "ghana_card",
    idNumber: "",
    password: "",
    confirm: "",
    referralId: "",
    signature: "",
    adult: false,
    agreed: false,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [error, setError] = useState("");
  const [closed, setClosed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const progress = useRef(new Animated.Value(1 / STEPS.length)).current;

  useEffect(() => {
    registrationStatus().then((s) => {
      if (!s.open) setClosed(s.message || "We're not taking new registrations at the moment.");
    });
  }, []);

  useEffect(() => {
    Animated.timing(progress, { toValue: (step + 1) / STEPS.length, duration: 300, useNativeDriver: false }).start();
  }, [step, progress]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const regions = useMemo(() => regionsFor(f.country), [f.country]);

  const changeCountry = (country: string) => {
    const dial = findCountry(country)?.dial;
    setF((p) => ({
      ...p,
      country,
      region: "",
      // Swap the dial code if the phone holds nothing else yet.
      phone: /^\s*(\+\d{1,4})?\s*$/.test(p.phone) && dial ? `+${dial} ` : p.phone,
    }));
  };

  const validate = (s: number): boolean => {
    const e: typeof errors = {};
    if (s === 0) {
      if (f.fullName.trim().length < 2) e.fullName = "Enter your full name";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = "Enter a valid email address";
    }
    if (s === 1) {
      if (!f.country) e.country = "Choose your country";
      if (f.region.trim().length < 2) e.region = "Choose your region";
      if (f.city.trim().length < 2) e.city = "Enter your city or town";
      if (f.phone.replace(/\D/g, "").length < 10) e.phone = "Enter your full phone number";
    }
    if (s === 2) {
      if (f.idNumber && f.idNumber.trim().length < 4) e.idNumber = "Enter a valid ID number, or leave it blank";
      if (!PASSWORD_RULES.every((r) => r.test(f.password))) e.password = "Your password needs everything in the list below";
      if (f.confirm !== f.password) e.confirm = "Passwords don't match";
    }
    if (s === 3) {
      if (f.signature.trim().length < 2) e.signature = "Type your full name to sign";
    }
    setErrors(e);
    if (Object.keys(e).length) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    return !Object.keys(e).length;
  };

  const next = () => {
    setError("");
    if (!validate(step)) return;
    setStep((s) => s + 1);
  };

  const back = () => {
    setError("");
    setErrors({});
    if (step === 0) router.replace("/login");
    else setStep((s) => s - 1);
  };

  const submit = async () => {
    setError("");
    if (!validate(3)) return;
    if (!f.adult) return setError("Please confirm you are 18 or older.");
    if (!f.agreed) return setError("Please agree to the Data Processing Agreement to create your account.");
    setLoading(true);
    try {
      await register({
        fullName: f.fullName.trim(),
        email: f.email.trim().toLowerCase(),
        phone: f.phone.trim(),
        password: f.password,
        country: f.country,
        region: f.region.trim(),
        city: f.city.trim(),
        idType: f.idType,
        idNumber: f.idNumber.trim() || undefined,
        referralId: f.referralId.trim() || undefined,
        consentAgreed: true,
        consentName: f.signature.trim(),
        ageConfirmed: true,
      });
      await markHasAccount();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDoneEmail(f.email.trim().toLowerCase());
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Registration failed. Please try again.";
      if (err instanceof ApiError && err.status === 403) setClosed(msg);
      else setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // ---- Success ----
  if (doneEmail) {
    return (
      <AuthShell title="You're in!" subtitle="One last step">
        <View style={styles.doneIcon}>
          <Ionicons name="mail-open-outline" size={44} color={colors.blue} />
        </View>
        <Text style={styles.doneTitle}>Check your email</Text>
        <Text style={styles.doneText}>
          We've sent your <Text style={{ fontWeight: "700" }}>User ID</Text> to {doneEmail}. You'll use it with your password to sign in.
        </Text>
        <Text style={[styles.doneText, { marginTop: 10 }]}>Can't see it? Check your spam or promotions folder.</Text>
        <Button title="Go to sign in" icon="arrow-forward" onPress={() => router.replace("/login")} style={{ marginTop: 26 }} />
      </AuthShell>
    );
  }

  // ---- Registrations paused ----
  if (closed) {
    return (
      <AuthShell title="Create account" subtitle="Get paid for voice, video and survey tasks">
        <Notice tone="warning" text={closed} />
        <Text style={styles.doneText}>Already have an account? You can still sign in.</Text>
        <Button title="Go to sign in" icon="log-in-outline" onPress={() => router.replace("/login")} style={{ marginTop: 20 }} />
      </AuthShell>
    );
  }

  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <AuthShell title="Create account" subtitle="Get paid for voice, video and survey tasks" onBack={back}>
      <View style={styles.stepHead}>
        <Text style={styles.stepCount}>
          Step {step + 1} of {STEPS.length}
        </Text>
        <Text style={styles.stepName}>{STEPS[step]}</Text>
      </View>
      <View style={styles.track}>
        <Animated.View style={[styles.bar, { width }]} />
      </View>

      {error ? <Notice text={error} /> : null}

      {step === 0 ? (
        <>
          <Field label="Full name" icon="person-outline" placeholder="As on your ID" autoCapitalize="words" value={f.fullName} onChangeText={(v) => set("fullName", v)} error={errors.fullName} />
          <Field
            label="Email"
            icon="mail-outline"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={f.email}
            onChangeText={(v) => set("email", v)}
            error={errors.email}
            hint="Your User ID will be sent here, so use an email you can open."
          />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Select label="Country" icon="earth-outline" value={f.country} placeholder="Choose country" options={COUNTRY_OPTIONS} onChange={changeCountry} error={errors.country} searchable />
          {regions ? (
            <Select
              label="Region"
              icon="map-outline"
              value={f.region}
              placeholder="Choose region"
              options={regions.map((r) => ({ value: r, label: r }))}
              onChange={(v) => set("region", v)}
              error={errors.region}
              searchable={regions.length > 12}
            />
          ) : (
            <Field label="Region / state" icon="map-outline" placeholder="Your region or state" value={f.region} onChangeText={(v) => set("region", v)} error={errors.region} />
          )}
          <Field label="City or town" icon="location-outline" placeholder="e.g. Kumasi" autoCapitalize="words" value={f.city} onChangeText={(v) => set("city", v)} error={errors.city} />
          <Field label="Phone number" icon="call-outline" keyboardType="phone-pad" value={f.phone} onChangeText={(v) => set("phone", v)} error={errors.phone} hint="Used for Mobile Money payouts." />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Select label="ID type (optional)" icon="card-outline" value={f.idType} placeholder="Choose ID" options={ID_TYPES} onChange={(v) => set("idType", v)} />
          <Field label="ID number (optional)" icon="finger-print-outline" placeholder="You can add this later" autoCapitalize="characters" value={f.idNumber} onChangeText={(v) => set("idNumber", v)} error={errors.idNumber} />
          <Field label="Password" icon="lock-closed-outline" placeholder="Create a password" secure value={f.password} onChangeText={(v) => set("password", v)} error={errors.password} />
          <View style={styles.rules}>
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(f.password);
              return (
                <View key={r.label} style={styles.rule}>
                  <Ionicons name={ok ? "checkmark-circle" : "ellipse-outline"} size={16} color={ok ? colors.success : colors.faint} />
                  <Text style={[styles.ruleText, ok && { color: colors.success }]}>{r.label}</Text>
                </View>
              );
            })}
          </View>
          <Field label="Confirm password" icon="lock-closed-outline" placeholder="Type it again" secure value={f.confirm} onChangeText={(v) => set("confirm", v)} error={errors.confirm} />
          <Field label="Referral code (optional)" icon="gift-outline" placeholder="If a friend invited you" autoCapitalize="characters" value={f.referralId} onChangeText={(v) => set("referralId", v)} />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <View style={styles.agreement}>
            <View style={styles.agreeHead}>
              <Ionicons name="shield-checkmark" size={20} color={colors.success} />
              <Text style={styles.agreeTitle}>Data Processing Agreement (v1.0)</Text>
            </View>
            {/* Exact text of CONSENT_SUMMARY in the website's lib/legal.ts — keep in sync. */}
            <Text style={styles.agreeText}>{CONSENT_SUMMARY}</Text>
            <Pressable onPress={() => WebBrowser.openBrowserAsync(`${SITE}/data-processing-agreement`)} hitSlop={8}>
              <Text style={styles.link}>Read the full agreement</Text>
            </Pressable>
          </View>
          <Field
            label="Sign with your full name"
            icon="create-outline"
            placeholder={f.fullName || "Your full name"}
            autoCapitalize="words"
            value={f.signature}
            onChangeText={(v) => set("signature", v)}
            error={errors.signature}
          />
          <Check checked={f.adult} onChange={(v) => set("adult", v)}>
            <Text style={styles.checkText}>I confirm I am 18 years of age or older.</Text>
          </Check>
          <Check checked={f.agreed} onChange={(v) => set("agreed", v)}>
            <Text style={styles.checkText}>
              I have read and agree to the Data Processing Agreement and{" "}
              <Text style={styles.linkInline} onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)}>Privacy Policy</Text>, and I consent to my personal data being processed as described.
            </Text>
          </Check>
        </>
      ) : null}

      <View style={{ height: 8 }} />
      {step < STEPS.length - 1 ? (
        <Button title="Continue" icon="arrow-forward" onPress={next} />
      ) : (
        <Button title="Create my account" icon="checkmark-circle-outline" onPress={submit} loading={loading} />
      )}

      <View style={styles.footer}>
        <Text style={styles.footerText}>Already have an account? </Text>
        <Pressable onPress={() => router.replace("/login")} hitSlop={8}>
          <Text style={styles.link}>Sign in</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  stepHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 },
  stepCount: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  stepName: { color: colors.text, fontSize: 16, fontWeight: "800" },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden", marginBottom: 22 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.orange },
  rules: { flexDirection: "row", flexWrap: "wrap", marginTop: -8, marginBottom: 16 },
  rule: { flexDirection: "row", alignItems: "center", width: "50%", marginBottom: 6 },
  ruleText: { marginLeft: 6, fontSize: 13, color: colors.muted },
  agreement: { backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 18 },
  agreeHead: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  agreeTitle: { fontSize: 15.5, fontWeight: "800", color: colors.text, marginLeft: 8 },
  agreeText: { fontSize: 14, color: colors.muted, lineHeight: 21, marginBottom: 12 },
  link: { color: colors.blue, fontWeight: "700", fontSize: 14.5, marginTop: 4 },
  linkInline: { color: colors.blue, fontWeight: "700" },
  checkText: { fontSize: 14.5, color: colors.text, lineHeight: 21 },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 24, flexWrap: "wrap" },
  footerText: { color: colors.muted, fontSize: 14.5 },
  doneIcon: { alignSelf: "center", width: 88, height: 88, borderRadius: 44, backgroundColor: "#e8efff", alignItems: "center", justifyContent: "center", marginBottom: 18, marginTop: 8 },
  doneTitle: { fontSize: 22, fontWeight: "800", color: colors.text, textAlign: "center", marginBottom: 10 },
  doneText: { fontSize: 15, color: colors.muted, textAlign: "center", lineHeight: 22 },
});
