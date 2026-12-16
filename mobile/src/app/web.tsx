// In-app screen for parts not rebuilt natively yet (task recording with the
// camera guide, surveys, messages, calls, Premium…). Same signed-in session
// as the rest of the app (shared cookie store).
import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView as RNWebView, type WebViewNavigation } from "react-native-webview";
import type { WebViewProps } from "react-native-webview/lib/WebView";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";
import { SITE } from "../lib/api";
import { colors } from "../lib/theme";

// The package types WebView as a plain function component, which React 19's
// types refuse a ref on. It does forward the ref at runtime; type that here.
type WebViewHandle = { goBack(): void; reload(): void };
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewHandle> }>;

const IN_APP_HOSTS = ["hustleclickgh.com", "www.hustleclickgh.com", "checkout.paystack.com", "standard.paystack.co"];

function hostOf(url: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url);
  return m ? m[1].toLowerCase() : "";
}

export default function WebScreen() {
  const { path, title } = useLocalSearchParams<{ path?: string; title?: string }>();
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebViewHandle>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const safePath = typeof path === "string" && path.startsWith("/") ? path : "/dashboard";
  const sep = safePath.includes("?") ? "&" : "?";
  const uri = `${SITE}${safePath}${sep}source=app`;

  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    const { url } = req;
    if (/^(about|blob|data):/i.test(url)) return true;
    if (/^(tel|mailto|sms|whatsapp|intent):/i.test(url)) {
      Linking.openURL(url).catch(() => {});
      return false;
    }
    const host = hostOf(url);
    if (IN_APP_HOSTS.includes(host)) {
      // The website's own sign-in page means the session ended: use the app's.
      if (/\/login(\?|$)/.test(url)) {
        router.replace("/login");
        return false;
      }
      return true;
    }
    if (req.isTopFrame === false) return true;
    WebBrowser.openBrowserAsync(url).catch(() => {});
    return false;
  }, []);

  const back = () => {
    if (canGoBack) webRef.current?.goBack();
    else router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={back} hitSlop={10} style={styles.hBtn} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.hTitle} numberOfLines={1}>
          {title || "HustleClickGH"}
        </Text>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.hBtn} accessibilityLabel="Close">
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
      </View>
      {failed ? (
        <View style={styles.offline}>
          <Ionicons name="cloud-offline-outline" size={42} color={colors.faint} />
          <Text style={styles.offTitle}>You're offline</Text>
          <Text style={styles.offText}>Check your data or Wi-Fi. Your saved work is safe.</Text>
          <Pressable
            style={styles.retry}
            onPress={() => {
              setFailed(false);
              webRef.current?.reload();
            }}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
      <WebView
        ref={webRef}
        style={[{ flex: 1 }, failed && { display: "none" }]}
        source={{ uri }}
        applicationNameForUserAgent={`HustleClickGHApp/1.0 (${Platform.OS})`}
        originWhitelist={["https://*", "about:*", "blob:*", "data:*"]}
        onShouldStartLoadWithRequest={onShouldStart}
        onNavigationStateChange={(n: WebViewNavigation) => setCanGoBack(n.canGoBack)}
        onLoadEnd={() => setLoading(false)}
        onError={() => setFailed(true)}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        geolocationEnabled
        allowFileAccess={false}
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        setSupportMultipleWindows={false}
        textZoom={100}
        mixedContentMode="never"
      />
      {loading && !failed ? (
        <View style={styles.loader} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 8, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border },
  hBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  hTitle: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700", color: colors.text },
  loader: { position: "absolute", top: 120, left: 0, right: 0, alignItems: "center" },
  offline: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  offTitle: { fontSize: 20, fontWeight: "800", color: colors.text, marginTop: 12 },
  offText: { fontSize: 15, color: colors.muted, textAlign: "center", marginTop: 6 },
  retry: { marginTop: 20, backgroundColor: colors.blue, paddingHorizontal: 26, paddingVertical: 12, borderRadius: 12 },
  retryText: { color: colors.white, fontWeight: "700", fontSize: 15.5 },
});
