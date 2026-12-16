import React from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow } from "../lib/theme";

/** Page with a large title and pull-to-refresh. */
export function Page({
  title,
  subtitle,
  right,
  refreshing,
  onRefresh,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 32, paddingHorizontal: 18 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.blue} colors={[colors.blue]} /> : undefined}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ paddingVertical: 50, alignItems: "center" }}>
      <ActivityIndicator color={colors.blue} />
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={30} color={colors.blue} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; fg: string; bg: string }> = {
    pending: { label: "Processing", fg: "#a15c00", bg: "#fff4de" },
    approved: { label: "Paid", fg: "#0b7a3b", bg: "#e3f7ea" },
    completed: { label: "Completed", fg: "#0b7a3b", bg: "#e3f7ea" },
    rejected: { label: "Declined", fg: "#b42318", bg: "#fde8e6" },
  };
  const s = map[status] ?? { label: status, fg: colors.muted, bg: colors.bg };
  return (
    <View style={[styles.pill, { backgroundColor: s.bg }]}>
      <Text style={[styles.pillText, { color: s.fg }]}>{s.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", marginBottom: 18 },
  title: { fontSize: 28, fontWeight: "800", color: colors.text, letterSpacing: 0.2 },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  section: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 24, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  sectionAction: { fontSize: 14, fontWeight: "700", color: colors.blue },
  empty: { alignItems: "center", paddingVertical: 36, paddingHorizontal: 24 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#e8efff", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: colors.text, marginBottom: 6 },
  emptyText: { fontSize: 14.5, color: colors.muted, textAlign: "center", lineHeight: 21 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 12, fontWeight: "700" },
});
