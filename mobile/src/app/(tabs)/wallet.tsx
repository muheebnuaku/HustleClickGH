import { useCallback, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Card, Empty, Loading, Page, SectionTitle, StatusPill } from "../../components/screen";
import { Button, Field, Notice } from "../../components/ui";
import { MIN_WITHDRAWAL, NETWORKS, getDashboard, getWithdrawals, money, requestWithdrawal, type Withdrawal } from "../../lib/api";
import { colors, radius } from "../../lib/theme";

export default function Wallet() {
  const [balance, setBalance] = useState<number | null>(null);
  const [list, setList] = useState<Withdrawal[] | null>(null);
  const [network, setNetwork] = useState(NETWORKS[0].value);
  const [amount, setAmount] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; number?: string; name?: string }>({});
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  const load = useCallback(async () => {
    try {
      const [stats, w] = await Promise.all([getDashboard(), getWithdrawals()]);
      setBalance(stats.balance);
      setList(w);
      // Reuse the last payout details so a repeat withdrawal is one tap.
      if (!prefilled && w[0]) {
        setNetwork(w[0].paymentMethod);
        setNumber(w[0].mobileNumber);
        setName(w[0].accountName);
        setPrefilled(true);
      }
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    }
  }, [prefilled]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const pending = (list ?? []).filter((w) => w.status === "pending").reduce((s, w) => s + w.amount, 0);
  const available = Math.max(0, (balance ?? 0) - pending);

  const submit = async () => {
    const amt = parseFloat(amount);
    const e: typeof errors = {};
    if (!amt || amt < MIN_WITHDRAWAL) e.amount = `Minimum withdrawal is ${money(MIN_WITHDRAWAL)}`;
    else if (amt > available) e.amount = `You can withdraw up to ${money(available)}`;
    if (number.replace(/\D/g, "").length < 10) e.number = "Enter the full Mobile Money number";
    if (name.trim().length < 2) e.name = "Enter the name on the Mobile Money account";
    setErrors(e);
    setResult(null);
    if (Object.keys(e).length) return;
    setSending(true);
    try {
      await requestWithdrawal({ amount: amt, paymentMethod: network, mobileNumber: number.trim(), accountName: name.trim() });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const label = NETWORKS.find((n) => n.value === network)?.label ?? network;
      setResult({ ok: true, text: `Request sent: ${money(amt)} to ${label} ${number.trim()}. We'll notify you once it's paid.` });
      setAmount("");
      load();
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Page
        title="Wallet"
        subtitle="Withdraw to Mobile Money"
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true);
          await load();
          setRefreshing(false);
        }}
      >
        <View style={styles.summary}>
          <Card style={styles.sumCard}>
            <Text style={styles.sumLabel}>Available to withdraw</Text>
            <Text style={styles.sumValue}>{balance == null ? "—" : money(available)}</Text>
          </Card>
          <Card style={styles.sumCard}>
            <Text style={styles.sumLabel}>Processing</Text>
            <Text style={[styles.sumValue, { color: colors.warning }]}>{balance == null ? "—" : money(pending)}</Text>
          </Card>
        </View>

        <SectionTitle title="Withdraw" />
        <Card>
          {result ? <Notice tone={result.ok ? "success" : "danger"} text={result.text} /> : null}
          <Text style={styles.label}>Network</Text>
          <View style={styles.networks}>
            {NETWORKS.map((n) => {
              const on = n.value === network;
              return (
                <Pressable key={n.value} onPress={() => setNetwork(n.value)} style={[styles.network, on && { borderColor: n.color, backgroundColor: n.color + "14" }]}>
                  <View style={[styles.netDot, { backgroundColor: n.color }]} />
                  <Text style={[styles.netText, on && { fontWeight: "800" }]}>{n.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Field label="Amount (GH₵)" icon="cash-outline" keyboardType="decimal-pad" placeholder={`At least ${MIN_WITHDRAWAL}`} value={amount} onChangeText={setAmount} error={errors.amount} />
          <Field label="Mobile Money number" icon="call-outline" keyboardType="phone-pad" placeholder="e.g. 024 123 4567" value={number} onChangeText={setNumber} error={errors.number} />
          <Field label="Account name" icon="person-outline" placeholder="Name on the account" autoCapitalize="words" value={name} onChangeText={setName} error={errors.name} />
          <Button title="Request withdrawal" icon="arrow-up-circle-outline" onPress={submit} loading={sending} disabled={balance == null} />
          <Text style={styles.note}>Payouts are checked and sent by our team. We'll notify you once it's paid.</Text>
        </Card>

        <SectionTitle title="History" />
        <Card style={{ paddingVertical: 4 }}>
          {!list ? (
            <Loading />
          ) : list.length === 0 ? (
            <Empty icon="receipt-outline" title="No withdrawals yet" text="Your payout requests will appear here." />
          ) : (
            list.map((w, i) => {
              const net = NETWORKS.find((n) => n.value === w.paymentMethod);
              return (
                <View key={w.id} style={[styles.row, i > 0 && styles.rowBorder]}>
                  <View style={[styles.rowIcon, { backgroundColor: (net?.color ?? colors.blue) + "1f" }]}>
                    <Ionicons name="phone-portrait-outline" size={19} color={net?.color ?? colors.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{money(w.amount)}</Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {net?.label ?? w.paymentMethod} · {w.mobileNumber} · {new Date(w.requestedAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <StatusPill status={w.status} />
                </View>
              );
            })
          )}
        </Card>
      </Page>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", justifyContent: "space-between" },
  sumCard: { width: "48.5%" },
  sumLabel: { fontSize: 12.5, color: colors.muted, fontWeight: "600" },
  sumValue: { fontSize: 21, fontWeight: "800", color: colors.text, marginTop: 6 },
  label: { fontSize: 13.5, fontWeight: "600", color: colors.text, marginBottom: 8 },
  networks: { flexDirection: "row", justifyContent: "space-between", marginBottom: 16 },
  network: { width: "32%", flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.white },
  netDot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  netText: { fontSize: 13, color: colors.text, fontWeight: "600" },
  note: { fontSize: 12.5, color: colors.muted, textAlign: "center", marginTop: 12, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", marginRight: 12 },
  rowTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  rowSub: { fontSize: 12.5, color: colors.muted, marginTop: 2 },
});
