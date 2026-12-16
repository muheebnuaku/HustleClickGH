import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius, shadow } from "../lib/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

// ---- Buttons ----------------------------------------------------------------

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = "primary",
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "light";
  icon?: IconName;
  style?: ViewStyle;
}) {
  const off = disabled || loading;
  const v = btn[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => [styles.btn, v.box, off && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={19} color={v.text.color} style={{ marginRight: 8 }} /> : null}
          <Text style={[styles.btnText, v.text]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

const btn = {
  primary: { box: { backgroundColor: colors.blue }, text: { color: colors.white } },
  secondary: { box: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border }, text: { color: colors.text } },
  ghost: { box: { backgroundColor: "transparent" }, text: { color: colors.blue } },
  light: { box: { backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" }, text: { color: colors.white } },
};

// ---- Text field --------------------------------------------------------------

export function Field({
  label,
  icon,
  error,
  hint,
  secure,
  ...input
}: TextInputProps & { label: string; icon?: IconName; error?: string; hint?: string; secure?: boolean }) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputBox, focused && styles.inputFocused, !!error && styles.inputError]}>
        {icon ? <Ionicons name={icon} size={19} color={focused ? colors.blue : colors.faint} style={{ marginRight: 10 }} /> : null}
        <TextInput
          placeholderTextColor={colors.faint}
          style={styles.input}
          secureTextEntry={secure && hidden}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          {...input}
        />
        {secure ? (
          <Pressable hitSlop={10} onPress={() => setHidden((h) => !h)} accessibilityLabel={hidden ? "Show password" : "Hide password"}>
            <Ionicons name={hidden ? "eye-outline" : "eye-off-outline"} size={20} color={colors.faint} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// ---- Select (bottom sheet list with search) ---------------------------------

export function Select({
  label,
  icon,
  value,
  placeholder,
  options,
  onChange,
  error,
  searchable,
}: {
  label: string;
  icon?: IconName;
  value: string;
  placeholder: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
  error?: string;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const insets = useSafeAreaInsets();
  const shown = useMemo(
    () => (q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options),
    [q, options],
  );
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={() => setOpen(true)} style={[styles.inputBox, !!error && styles.inputError]}>
        {icon ? <Ionicons name={icon} size={19} color={colors.faint} style={{ marginRight: 10 }} /> : null}
        <Text style={[styles.input, { paddingVertical: 0, color: current ? colors.text : colors.faint }]} numberOfLines={1}>
          {current?.label ?? placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.faint} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>{label}</Text>
          {searchable ? (
            <View style={[styles.inputBox, { marginHorizontal: 20, marginBottom: 8 }]}>
              <Ionicons name="search" size={18} color={colors.faint} style={{ marginRight: 8 }} />
              <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={colors.faint} style={styles.input} autoCorrect={false} />
            </View>
          ) : null}
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onChange(item.value);
                  setOpen(false);
                  setQ("");
                }}
                style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.bg }]}
              >
                <Text style={[styles.optionText, item.value === value && { color: colors.blue, fontWeight: "700" }]}>{item.label}</Text>
                {item.value === value ? <Ionicons name="checkmark" size={20} color={colors.blue} /> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

// ---- Checkbox ----------------------------------------------------------------

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onChange(!checked);
      }}
      style={styles.checkRow}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
    >
      <View style={[styles.checkBox, checked && { backgroundColor: colors.blue, borderColor: colors.blue }]}>
        {checked ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

// ---- Alerts ------------------------------------------------------------------

export function Notice({ tone = "danger", text }: { tone?: "danger" | "info" | "success" | "warning"; text: string }) {
  const c = { danger: colors.danger, info: colors.blue, success: colors.success, warning: colors.warning }[tone];
  const icon: IconName = { danger: "alert-circle", info: "information-circle", success: "checkmark-circle", warning: "pause-circle" }[tone] as IconName;
  return (
    <View style={[styles.notice, { borderColor: c + "40", backgroundColor: c + "12" }]}>
      <Ionicons name={icon} size={20} color={c} style={{ marginRight: 10, marginTop: 1 }} />
      <Text style={[styles.noticeText, { color: c }]}>{text}</Text>
    </View>
  );
}

// ---- Auth layout: navy header with logo, white sheet ----------------------------

export function AuthShell({ title, subtitle, children, onBack }: { title: string; subtitle?: string; children: React.ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.navy }}>
      <LinearGradient colors={[colors.navy, colors.navy2]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          <View style={[styles.authHead, { paddingTop: insets.top + 12 }]}>
            {onBack ? (
              <Pressable onPress={onBack} hitSlop={12} style={[styles.backBtn, { top: insets.top + 8 }]} accessibilityLabel="Back">
                <Ionicons name="chevron-back" size={24} color={colors.white} />
              </Pressable>
            ) : null}
            <Image source={require("../../assets/logo.png")} style={styles.authLogo} contentFit="contain" />
            <Text style={styles.authTitle}>{title}</Text>
            {subtitle ? <Text style={styles.authSub}>{subtitle}</Text> : null}
          </View>
          <View style={[styles.authSheet, { paddingBottom: insets.bottom + 28 }]}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { height: 54, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row", paddingHorizontal: 20 },
  btnText: { fontSize: 16, fontWeight: "700", letterSpacing: 0.2 },
  label: { fontSize: 13.5, fontWeight: "600", color: colors.text, marginBottom: 7 },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 54,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
  },
  inputFocused: { borderColor: colors.blue, backgroundColor: "#f7f9ff" },
  inputError: { borderColor: colors.danger },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 12 },
  error: { color: colors.danger, fontSize: 12.5, marginTop: 6 },
  hint: { color: colors.muted, fontSize: 12.5, marginTop: 6 },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,10,30,0.45)" },
  sheet: { maxHeight: "75%", backgroundColor: colors.white, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 10 },
  sheetHandle: { alignSelf: "center", width: 42, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 10 },
  sheetTitle: { fontSize: 18, fontWeight: "700", color: colors.text, paddingHorizontal: 20, marginBottom: 12 },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 15 },
  optionText: { fontSize: 16, color: colors.text },
  checkRow: { flexDirection: "row", alignItems: "flex-start", marginBottom: 14 },
  checkBox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", marginRight: 12, marginTop: 1, backgroundColor: colors.white },
  notice: { flexDirection: "row", borderWidth: 1, borderRadius: radius.md, padding: 12, marginBottom: 16 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "500" },
  authHead: { alignItems: "center", paddingHorizontal: 24, paddingBottom: 26 },
  backBtn: { position: "absolute", left: 16, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)", zIndex: 2 },
  authLogo: { width: 190, height: 124, marginBottom: 14 },
  authTitle: { color: colors.white, fontSize: 26, fontWeight: "800", letterSpacing: 0.2 },
  authSub: { color: colors.onNavyMuted, fontSize: 15, marginTop: 6, textAlign: "center", lineHeight: 21 },
  authSheet: { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: 22, paddingTop: 26, ...shadow },
});

export { styles as uiStyles, Ionicons };
