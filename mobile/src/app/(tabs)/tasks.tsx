import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Card, Empty, Loading, Page } from "../../components/screen";
import { getProjects, money, type Project } from "../../lib/api";
import { colors, radius } from "../../lib/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const TYPE: Record<string, { icon: IconName; label: string; tint: string }> = {
  voice: { icon: "mic", label: "Voice", tint: colors.blue },
  video: { icon: "videocam", label: "Video", tint: "#7c3aed" },
  face: { icon: "happy", label: "Face", tint: colors.orange },
};

const FILTERS = [
  { key: "open", label: "Open to you" },
  { key: "voice", label: "Voice" },
  { key: "video", label: "Video" },
  { key: "face", label: "Face" },
  { key: "done", label: "Submitted" },
];

export default function Tasks() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("open");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setProjects(await getProjects());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const shown = useMemo(() => {
    if (!projects) return [];
    switch (filter) {
      case "open":
        return projects.filter((p) => p.eligible && !p.userSubmissionStatus && p.slotsRemaining > 0);
      case "done":
        return projects.filter((p) => p.userSubmissionStatus);
      default:
        return projects.filter((p) => p.projectType === filter);
    }
  }, [projects, filter]);

  return (
    <Page
      title="Tasks"
      subtitle="Record, film and answer to earn"
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, marginBottom: 16 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Pressable key={f.key} onPress={() => setFilter(f.key)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!projects && !error ? (
        <Loading />
      ) : error && !projects ? (
        <Card>
          <Empty icon="cloud-offline-outline" title="Couldn't load tasks" text={error} />
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <Empty
            icon="layers-outline"
            title={filter === "done" ? "Nothing submitted yet" : "No tasks here right now"}
            text={filter === "open" ? "New tasks are added often. We'll notify you when one opens for you." : "Try another filter."}
          />
        </Card>
      ) : (
        shown.map((p) => <TaskCard key={p.id} p={p} />)
      )}
    </Page>
  );
}

function TaskCard({ p }: { p: Project }) {
  const t = TYPE[p.projectType] ?? { icon: "document" as IconName, label: p.projectType, tint: colors.blue };
  const full = p.slotsRemaining <= 0;
  const locked = !p.eligible;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/web", params: { path: `/data-projects/${p.id}`, title: p.title } })}
      style={({ pressed }) => [pressed && { transform: [{ scale: 0.985 }] }]}
    >
      <Card style={styles.task}>
        <View style={styles.taskTop}>
          <View style={[styles.typeIcon, { backgroundColor: t.tint + "18" }]}>
            <Ionicons name={t.icon} size={22} color={t.tint} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.taskTitle} numberOfLines={2}>
              {p.title}
            </Text>
            <Text style={styles.taskMeta}>
              {t.label}
              {p.locationLabel ? ` · ${p.locationLabel}` : ""}
            </Text>
          </View>
          {p.reward != null && !p.rewardHidden ? (
            <View style={styles.reward}>
              <Text style={styles.rewardText}>{money(p.reward)}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.desc} numberOfLines={2}>
          {p.description}
        </Text>
        <View style={styles.taskFoot}>
          {p.userSubmissionStatus ? (
            <Badge icon="checkmark-circle" text={p.userSubmissionStatus === "approved" ? "Approved" : p.userSubmissionStatus === "rejected" ? "Not approved" : "Submitted"} color={p.userSubmissionStatus === "rejected" ? colors.danger : colors.success} />
          ) : locked ? (
            <Badge icon="lock-closed" text="Not open to you" color={colors.muted} />
          ) : full ? (
            <Badge icon="hourglass" text="Full" color={colors.warning} />
          ) : (
            <Badge icon="people" text={`${p.slotsRemaining} spots left`} color={colors.blue} />
          )}
          <Ionicons name="chevron-forward" size={18} color={colors.faint} />
        </View>
        {locked && p.ineligibleReason ? <Text style={styles.reason}>{p.ineligibleReason}</Text> : null}
      </Card>
    </Pressable>
  );
}

function Badge({ icon, text, color }: { icon: IconName; text: string; color: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Ionicons name={icon} size={15} color={color} />
      <Text style={{ marginLeft: 6, color, fontWeight: "700", fontSize: 13 }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, marginRight: 8 },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 14, fontWeight: "600", color: colors.text },
  chipTextOn: { color: colors.white },
  task: { marginBottom: 14 },
  taskTop: { flexDirection: "row", alignItems: "flex-start" },
  typeIcon: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  taskTitle: { fontSize: 16, fontWeight: "700", color: colors.text, lineHeight: 21 },
  taskMeta: { fontSize: 13, color: colors.muted, marginTop: 3 },
  reward: { backgroundColor: "#e3f7ea", paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm, marginLeft: 8 },
  rewardText: { color: "#0b7a3b", fontWeight: "800", fontSize: 13.5 },
  desc: { fontSize: 14, color: colors.muted, lineHeight: 20, marginTop: 12 },
  taskFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  reason: { fontSize: 12.5, color: colors.muted, marginTop: 8, lineHeight: 18 },
});
