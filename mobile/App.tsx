// HustleClickGH native shell (iOS first; also runs on Android).
//
// The app shows the live website (www.hustleclickgh.com) inside a WebView, so
// every web release reaches the app instantly with no store review. Native
// parts: splash screen, offline screen, Android back button, camera / mic /
// location permissions, pull-to-refresh, and opening outside links in the
// phone's browser, native push notifications (src/push.ts) and Google
// sign-in through the phone's browser (src/googleSignIn.ts, because Google
// blocks its sign-in page inside WebViews).
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as WebBrowser from "expo-web-browser";
import * as Notifications from "expo-notifications";
import NetInfo from "@react-native-community/netinfo";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView as RNWebView, type WebViewNavigation } from "react-native-webview";
import type { WebViewProps } from "react-native-webview/lib/WebView";
import type { ShouldStartLoadRequest, WebViewMessageEvent } from "react-native-webview/lib/WebViewTypes";
import { getPushToken, injectRegisterScript, urlFromResponse } from "./src/push";
import { googleSignIn } from "./src/googleSignIn";

// The package types WebView as a plain function component, which React 19's
// types refuse a ref on. It does forward the ref at runtime; type that here.
type WebViewHandle = { goBack(): void; reload(): void; injectJavaScript(js: string): void };
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewHandle> }>;

const SITE = "https://www.hustleclickgh.com";
const START_URL = `${SITE}/dashboard?source=${Platform.OS}`;
const BRAND = "#00112d";
// Hosts that load inside the app. Everything else opens in the browser.
const IN_APP_HOSTS = ["hustleclickgh.com", "www.hustleclickgh.com", "checkout.paystack.com", "standard.paystack.co"];
const GOOGLE_SIGN_IN_HOSTS = ["accounts.google.com"];

SplashScreen.preventAutoHideAsync().catch(() => {});

function hostOf(url: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url);
  return m ? m[1].toLowerCase() : "";
}

export default function App() {
  const webRef = useRef<WebViewHandle>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [startUrl] = useState(() => {
    // Opened by tapping a notification while the app was closed.
    const fromTap = urlFromResponse(Notifications.getLastNotificationResponse());
    return fromTap ? SITE + fromTap : START_URL;
  });
  const pushToken = useRef<string | null>(null);
  const pushRegistered = useRef(false);
  const signingIn = useRef(false);
  const currentUrl = useRef("");

  const openInWebView = useCallback((url: string) => {
    webRef.current?.injectJavaScript(`window.location.replace(${JSON.stringify(url)}); true;`);
  }, []);

  // Push: get this phone's token once; open the right page when a
  // notification is tapped while the app is running.
  useEffect(() => {
    getPushToken().then((t) => {
      pushToken.current = t;
    });
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const path = urlFromResponse(res);
      if (path) openInWebView(SITE + path);
    });
    return () => sub.remove();
  }, [openInWebView]);

  // Android hardware back button walks back through web pages first.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack && webRef.current) {
        webRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  // Come back online -> reload automatically.
  useEffect(() => {
    return NetInfo.addEventListener((state) => {
      if (state.isConnected && offline) {
        setOffline(false);
        webRef.current?.reload();
      }
    });
  }, [offline]);

  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    const { url } = req;
    if (url.startsWith("about:") || url.startsWith("blob:") || url.startsWith("data:")) return true;
    if (/^(tel|mailto|sms|whatsapp|intent):/i.test(url)) {
      Linking.openURL(url).catch(() => {});
      return false;
    }
    const host = hostOf(url);
    if (IN_APP_HOSTS.includes(host)) return true;
    if (GOOGLE_SIGN_IN_HOSTS.includes(host)) {
      if (!signingIn.current) {
        signingIn.current = true;
        googleSignIn(SITE)
          .then((finishUrl) => {
            if (finishUrl) openInWebView(finishUrl);
          })
          .catch(() => Alert.alert("Google sign-in failed", "Please try again, or use your email and password."))
          .finally(() => {
            signingIn.current = false;
          });
      }
      return false;
    }
    // Subresource frames (embeds) load normally; only top-level links leave.
    if (req.isTopFrame === false) return true;
    WebBrowser.openBrowserAsync(url).catch(() => {});
    return false;
  }, [openInWebView]);

  // After each page load, hand the push token to the site until it's accepted
  // (it needs a signed-in session, so the first try before login gets a 401).
  const onLoadEnd = useCallback(() => {
    setLoading(false);
    SplashScreen.hideAsync().catch(() => {});
    // Only on our own pages (Paystack checkout also loads in the app).
    const onOurSite = hostOf(currentUrl.current).endsWith("hustleclickgh.com");
    if (onOurSite && pushToken.current && !pushRegistered.current) {
      webRef.current?.injectJavaScript(injectRegisterScript(pushToken.current));
    }
  }, []);

  const onMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg?.type === "push-registered" && msg.ok) pushRegistered.current = true;
    } catch {
      // not ours
    }
  }, []);

  const onNav = useCallback((nav: WebViewNavigation) => {
    currentUrl.current = nav.url;
    setCanGoBack(nav.canGoBack);
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
        <StatusBar style="light" />
        {offline ? (
          <View style={styles.offline}>
            <Text style={styles.offlineTitle}>You're offline</Text>
            <Text style={styles.offlineText}>
              Check your data or Wi-Fi. Your saved work is safe and will continue when you're back online.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => {
                setOffline(false);
                webRef.current?.reload();
              }}
            >
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
        <WebView
          ref={webRef}
          style={[styles.web, offline && styles.hidden]}
          source={{ uri: startUrl }}
          applicationNameForUserAgent={`HustleClickGHApp/1.0 (${Platform.OS})`}
          originWhitelist={["https://*", "about:*", "blob:*", "data:*"]}
          onShouldStartLoadWithRequest={onShouldStart}
          onNavigationStateChange={onNav}
          onLoadEnd={onLoadEnd}
          onMessage={onMessage}
          onError={() => {
            setOffline(true);
            SplashScreen.hideAsync().catch(() => {});
          }}
          // Sessions, cookies, storage
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          cacheEnabled
          // Recording tasks: camera, mic, inline video
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          geolocationEnabled
          allowFileAccess={false}
          allowsBackForwardNavigationGestures
          pullToRefreshEnabled
          setSupportMultipleWindows={false}
          allowsLinkPreview={false}
          textZoom={100}
          bounces={false}
          // Never mix http into the https app.
          mixedContentMode="never"
        />
        {loading && !offline ? (
          <View style={styles.loader} pointerEvents="none">
            <ActivityIndicator size="large" color="#ffffff" />
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BRAND },
  web: { flex: 1, backgroundColor: BRAND },
  hidden: { display: "none" },
  loader: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: BRAND },
  offline: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: BRAND },
  offlineTitle: { color: "#fff", fontSize: 22, fontWeight: "700", marginBottom: 10 },
  offlineText: { color: "#c7d2e3", fontSize: 15, textAlign: "center", lineHeight: 22, marginBottom: 24 },
  button: { backgroundColor: "#2563eb", paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
