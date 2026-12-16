import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";
import { AuthShell, Button, Field, Ionicons, Notice } from "../../components/ui";
import { SITE, signInWithHandoff, signInWithPassword } from "../../lib/api";
import { googleSignIn } from "../../lib/googleSignIn";
import { useSession } from "../../lib/session";
import { colors } from "../../lib/theme";

export default function Login() {
  const { refresh } = useSession();
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ userId?: string; password?: string }>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const finish = async () => {
    const u = await refresh();
    if (!u) {
      setError("Signed in, but the session didn't stick. Please try again.");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.replace("/home");
  };

  const submit = async () => {
    const e: typeof errors = {};
    if (!userId.trim()) e.userId = "Enter your User ID";
    if (!password) e.password = "Enter your password";
    setErrors(e);
    setError("");
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      const err = await signInWithPassword(userId, password);
      if (err) {
        setError(err);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        return;
      }
      await finish();
    } finally {
      setLoading(false);
    }
  };

  const google = async () => {
    setError("");
    setGoogleLoading(true);
    try {
      const r = await googleSignIn(SITE);
      if (!r) return; // cancelled
      const err = await signInWithHandoff(r.code, r.verifier);
      if (err) {
        setError(err === "CredentialsSignin" ? "Google sign-in expired. Please try again." : err);
        return;
      }
      await finish();
    } catch {
      setError("Google sign-in failed. Please try again.");
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to continue earning">
      {error ? <Notice text={error} /> : null}
      <Field
        label="User ID"
        icon="person-outline"
        placeholder="e.g. USER1234"
        autoCapitalize="characters"
        autoCorrect={false}
        value={userId}
        onChangeText={setUserId}
        error={errors.userId}
        hint="It was emailed to you when you signed up."
        returnKeyType="next"
      />
      <Field
        label="Password"
        icon="lock-closed-outline"
        placeholder="Your password"
        secure
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Pressable onPress={() => WebBrowser.openBrowserAsync(`${SITE}/forgot-password`)} style={styles.forgot} hitSlop={8}>
        <Text style={styles.link}>Forgot password?</Text>
      </Pressable>

      <Button title="Sign in" icon="log-in-outline" onPress={submit} loading={loading} />

      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.or}>or</Text>
        <View style={styles.line} />
      </View>

      <Pressable onPress={google} disabled={googleLoading} style={({ pressed }) => [styles.google, pressed && { opacity: 0.85 }]}>
        <Ionicons name="logo-google" size={20} color="#4285F4" style={{ marginRight: 10 }} />
        <Text style={styles.googleText}>{googleLoading ? "Opening Google…" : "Continue with Google"}</Text>
      </Pressable>

      <View style={styles.footer}>
        <Text style={styles.footerText}>New to HustleClickGH? </Text>
        <Pressable onPress={() => router.replace("/register")} hitSlop={8}>
          <Text style={styles.link}>Create an account</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: "flex-end", marginTop: -6, marginBottom: 20 },
  link: { color: colors.blue, fontWeight: "700", fontSize: 14.5 },
  divider: { flexDirection: "row", alignItems: "center", marginVertical: 22 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { marginHorizontal: 12, color: colors.faint, fontSize: 13 },
  google: { height: 54, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.white, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  googleText: { fontSize: 16, fontWeight: "600", color: colors.text },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 28, flexWrap: "wrap" },
  footerText: { color: colors.muted, fontSize: 14.5 },
});
