import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Card, Empty, Loading, Page, SectionTitle, StatusPill } from "../../components/screen";
import { getDashboard, money, type DashboardStats } from "../../lib/api";
import { useSession } from "../../lib/session";
import { colors, radius } from "../../lib/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const openWeb = (path: string, title: string) => router.push({ pathname: "/web", params: { path, title } });

export default function Home() {
  const { user } = useSession();
  const [data, setData] = useState<DashboardStats | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getDashboard());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  // Reload when the tab comes into view (after a task, a withdrawal…).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const firstName = user?.name?.split(" ")[0] ?? "there";

  const actions: { icon: IconName; label: string; onPress: () => void; tint: string }[] = [
    { icon: "layers", label: "Tasks", onPress: () => router.push("/tasks"), tint: colors.blue },
    { icon: "clipboard", label: "Surveys", onPress: () => openWeb("/surveys", "Surveys"), tint: "#7c3aed" },
    { icon: "chatbubbles", label: "Messages", onPress: () => openWeb("/messages", "Messages"), tint: "#0891b2" },
    { icon: "people", label: "Invite", onPress: () => openWeb("/referral", "Invite friends"), tint: colors.orange },
  ];

  return (
    <Page
      title={`${greeting()}, ${firstName}`}
      subtitle={user?.userId ? `User ID · ${user.userId}` : undefined}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
      right={
        <Pressable onPress={() => router.push("/profile")} style={styles.avatar} accessibilityLabel="Profile">
          <Text style={styles.avatarText}>{firstName.charAt(0).toUpperCase()}</Text>
        </Pressable>
      }
    >
      {/* Balance */}
      <LinearGradient colors={[colors.navy, colors.navy3]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.balance}>
        <View style={styles.balanceTop}>
          <Text style={styles.balanceLabel}>Available balance</Text>
          <Ionicons name="wallet-outline" size={20} color={colors.onNavyMuted} />
        </View>
        <Text style={styles.balanceValue}>{data ? money(data.balance) : "GH₵ —"}</Text>
        <View style={styles.balanceRow}>
          <View>
            <Text style={styles.smallLabel}>Total earned</Text>
            <Text style={styles.smallValue}>{data ? money(data.totalEarned) : "—"}</Text>
          </View>
          <Pressable onPress={() => router.push("/wallet")} style={({ pressed }) => [styles.withdraw, pressed && { opacity: 0.85 }]}>
            <Text style={styles.withdrawText}>Withdraw</Text>
            <Ionicons name="arrow-forward" size={16} color={colors.navy} />
          </Pressable>
        </View>
        <View style={styles.glow} />
      </LinearGradient>

      {/* Quick actions */}
      <View style={styles.actions}>
        {actions.map((a) => (
          <Pressable key={a.label} onPress={a.onPress} style={({ pressed }) => [styles.action, pressed && { transform: [{ scale: 0.96 }] }]}>
            <View style={[styles.actionIcon, { backgroundColor: a.tint + "18" }]}>
              <Ionicons name={a.icon} size={22} color={a.tint} />
            </View>
            <Text style={styles.actionLabel}>{a.label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Stats */}
      <View style={styles.stats}>
        <Card style={styles.stat}>
          <Text style={styles.statValue}>{data?.surveysCompleted ?? "—"}</Text>
          <Text style={styles.statLabel}>Surveys done</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.statValue}>{data?.referralCount ?? "—"}</Text>
          <Text style={styles.statLabel}>Friends invited</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.statValue}>{data?.pendingWithdrawals ?? "—"}</Text>
          <Text style={styles.statLabel}>Payouts pending</Text>
        </Card>
      </View>

      <SectionTitle title="Recent activity" action={data?.recentActivity.length ? "Wallet" : undefined} onAction={() => router.push("/wallet")} />
      <Card style={{ paddingVertical: 4 }}>
        {!data && !error ? (
          <Loading />
        ) : error && !data ? (
          <Empty icon="cloud-offline-outline" title="Couldn't load" text={error} />
        ) : data && data.recentActivity.length === 0 ? (
          <Empty icon="sparkles-outline" title="No activity yet" text="Start a task and your earnings will show up here." />
        ) : (
          data?.recentActivity.map((a, i) => {
            const out = a.type === "withdrawal";
            const icon: IconName = a.type === "survey" ? "clipboard-outline" : a.type === "withdrawal" ? "arrow-up-circle-outline" : "mic-outline";
            return (
              <View key={a.id} style={[styles.row, i > 0 && styles.rowBorder]}>
                <View style={[styles.rowIcon, { backgroundColor: out ? "#fff1e6" : "#e8efff" }]}>
                  <Ionicons name={icon} size={20} color={out ? colors.orange : colors.blue} />
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {a.title}
                  </Text>
                  <Text style={styles.rowSub}>{a.date}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  {a.amount ? <Text style={[styles.rowAmount, out && { color: colors.text }]}>{(out ? "−" : "+") + money(a.amount)}</Text> : null}
                  <StatusPill status={a.status} />
                </View>
              </View>
            );
          })
        )}
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.white, fontSize: 18, fontWeight: "800" },
  balance: { borderRadius: radius.lg, padding: 20, overflow: "hidden" },
  balanceTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  balanceLabel: { color: colors.onNavyMuted, fontSize: 14, fontWeight: "600" },
  balanceValue: { color: colors.white, fontSize: 34, fontWeight: "800", marginTop: 8, letterSpacing: 0.3 },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 18 },
  smallLabel: { color: colors.onNavyMuted, fontSize: 12.5 },
  smallValue: { color: colors.white, fontSize: 16, fontWeight: "700", marginTop: 2 },
  withdraw: { flexDirection: "row", alignItems: "center", backgroundColor: colors.orange, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  withdrawText: { color: colors.navy, fontWeight: "800", marginRight: 6, fontSize: 14.5 },
  glow: { position: "absolute", right: -60, top: -60, width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(255,122,26,0.12)" },
  actions: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
  action: { alignItems: "center", width: "23%" },
  actionIcon: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  actionLabel: { fontSize: 13, fontWeight: "600", color: colors.text },
  stats: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
  stat: { width: "31.5%", paddingVertical: 14, paddingHorizontal: 12 },
  statValue: { fontSize: 22, fontWeight: "800", color: colors.text },
  statLabel: { fontSize: 12, color: colors.muted, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", marginRight: 12 },
  rowTitle: { fontSize: 15, fontWeight: "600", color: colors.text },
  rowSub: { fontSize: 12.5, color: colors.muted, marginTop: 2 },
  rowAmount: { fontSize: 14.5, fontWeight: "800", color: colors.success, marginBottom: 4 },
});
