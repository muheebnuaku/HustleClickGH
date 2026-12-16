import { useEffect } from "react";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider } from "../lib/session";
import { urlFromResponse } from "../lib/push";
import { colors } from "../lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useEffect(() => {
    // The native splash is plain navy; hand over to the animated intro at once.
    SplashScreen.hideAsync().catch(() => {});

    // Tapping a notification opens its page.
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const path = urlFromResponse(res);
      if (path) router.push({ pathname: "/web", params: { path } });
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: "slide_from_right",
          }}
        >
          <Stack.Screen name="index" options={{ animation: "none", contentStyle: { backgroundColor: colors.navy } }} />
          <Stack.Screen name="(auth)" options={{ animation: "fade", contentStyle: { backgroundColor: colors.navy } }} />
          <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
          <Stack.Screen name="web" options={{ presentation: "card" }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
