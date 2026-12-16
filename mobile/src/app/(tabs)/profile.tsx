import { useCallback, useState } from "react";
import { Alert, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Card, Page, SectionTitle } from "../../components/screen";
import { SITE, getProfile, type Profile as P } from "../../lib/api";
import { useSession } from "../../lib/session";
import { colors } from "../../lib/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const openWeb = (path: string, title: string) => router.push({ pathname: "/web", params: { path, title } });

export default function Profile() {
  const { user: sessionUser, signOut } = useSession();
  const [p, setP] = useState<P["user"] | null>(null);

  useFocusEffect(
    useCallback(() => {
      getProfile()
        .then((r) => setP(r.user))
        .catch(() => {});
    }, []),
  );

  const name = p?.fullName ?? sessionUser?.name ?? "";
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  const copy = async (label: string, value?: string | null) => {
    if (!value) return;
    await Clipboard.setStringAsync(value);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert("Copied", `${label} copied.`);
  };

  const confirmSignOut = () =>
    Alert.alert("Sign out?", "You'll need your User ID and password to sign in again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          await signOut();
          router.replace("/login");
        },
      },
    ]);

  const isAdmin = sessionUser?.role === "admin";

  const groups: { title: string; items: { icon: IconName; label: string; onPress: () => void; tint?: string }[] }[] = [
    {
      title: "Account",
      items: [
        { icon: "person-outline", label: "Edit profile", onPress: () => openWeb("/profile", "Profile") },
        { icon: "star-outline", label: "Premium", onPress: () => openWeb("/premium", "Premium"), tint: colors.orange },
        { icon: "people-outline", label: "Invite friends", onPress: () => openWeb("/referral", "Invite friends") },
        { icon: "chatbubbles-outline", label: "Messages", onPress: () => openWeb("/messages", "Messages") },
        ...(isAdmin ? [{ icon: "speedometer-outline" as IconName, label: "Admin dashboard", onPress: () => openWeb("/admin", "Admin") }] : []),
      ],
    },
    {
      title: "Help & legal",
      items: [
        { icon: "shield-checkmark-outline", label: "Privacy Policy", onPress: () => WebBrowser.openBrowserAsync(`${SITE}/privacy`) },
        { icon: "document-text-outline", label: "Terms", onPress: () => WebBrowser.openBrowserAsync(`${SITE}/terms`) },
        { icon: "lock-closed-outline", label: "Data Processing Agreement", onPress: () => WebBrowser.openBrowserAsync(`${SITE}/data-processing-agreement`) },
      ],
    },
  ];

  return (
    <Page title="Profile">
      <LinearGradient colors={[colors.navy, colors.navy3]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials || "?"}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 14 }}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.email} numberOfLines={1}>
            {p?.email ?? sessionUser?.email}
          </Text>
          {p?.verified ? (
            <View style={styles.verified}>
              <Ionicons name="checkmark-circle" size={14} color={colors.success} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : null}
        </View>
      </LinearGradient>

      <View style={styles.codes}>
        <Pressable style={styles.code} onPress={() => copy("User ID", p?.userId ?? sessionUser?.userId)}>
          <Text style={styles.codeLabel}>User ID</Text>
          <View style={styles.codeRow}>
            <Text style={styles.codeValue}>{p?.userId ?? sessionUser?.userId ?? "—"}</Text>
            <Ionicons name="copy-outline" size={16} color={colors.faint} />
          </View>
        </Pressable>
        <Pressable
          style={styles.code}
          onPress={() =>
            p?.referralCode &&
            Share.share({ message: `Join me on HustleClickGH and get paid for simple AI tasks. Use my code ${p.referralCode}: ${SITE}/join/${p.referralCode}` })
          }
        >
          <Text style={styles.codeLabel}>Referral code</Text>
          <View style={styles.codeRow}>
            <Text style={styles.codeValue}>{p?.referralCode ?? "—"}</Text>
            <Ionicons name="share-social-outline" size={16} color={colors.faint} />
          </View>
        </Pressable>
      </View>

      {groups.map((g) => (
        <View key={g.title}>
          <SectionTitle title={g.title} />
          <Card style={{ paddingVertical: 4 }}>
            {g.items.map((it, i) => (
              <Pressable key={it.label} onPress={it.onPress} style={({ pressed }) => [styles.item, i > 0 && styles.itemBorder, pressed && { opacity: 0.6 }]}>
                <View style={[styles.itemIcon, { backgroundColor: (it.tint ?? colors.blue) + "15" }]}>
                  <Ionicons name={it.icon} size={19} color={it.tint ?? colors.blue} />
                </View>
                <Text style={styles.itemLabel}>{it.label}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </Pressable>
            ))}
          </Card>
        </View>
      ))}

      <Pressable onPress={confirmSignOut} style={({ pressed }) => [styles.signOut, pressed && { opacity: 0.7 }]}>
        <Ionicons name="log-out-outline" size={20} color={colors.danger} />
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
      <Text style={styles.version}>HustleClickGH {Constants.expoConfig?.version ?? ""}</Text>
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", borderRadius: 20, padding: 18 },
  avatar: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.orange, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.navy, fontSize: 22, fontWeight: "800" },
  name: { color: colors.white, fontSize: 19, fontWeight: "800" },
  email: { color: colors.onNavyMuted, fontSize: 14, marginTop: 3 },
  verified: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  verifiedText: { color: "#7ee2a8", fontSize: 12.5, fontWeight: "700", marginLeft: 4 },
  codes: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 },
  code: { width: "48.5%", backgroundColor: colors.white, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border },
  codeLabel: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  codeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  codeValue: { fontSize: 16, fontWeight: "800", color: colors.text, letterSpacing: 0.5 },
  item: { flexDirection: "row", alignItems: "center", paddingVertical: 13 },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  itemIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", marginRight: 12 },
  itemLabel: { flex: 1, fontSize: 15.5, color: colors.text, fontWeight: "500" },
  signOut: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 26, paddingVertical: 14, borderRadius: 14, backgroundColor: "#fdecea" },
  signOutText: { color: colors.danger, fontWeight: "700", fontSize: 15.5, marginLeft: 8 },
  version: { textAlign: "center", color: colors.faint, fontSize: 12, marginTop: 16 },
});
