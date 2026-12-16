// Native push notifications (Apple APNs / Google FCM via Expo's push service).
//
// After sign-in the app asks permission, gets an Expo push token and sends it
// to /api/push/native. The server then delivers every notification it already
// sends as web push to the phone too (lib/push.ts on the website).
//
// Needs, before it works on real phones:
//  - an EAS project id in app.json (npx eas-cli init), and
//  - iOS: an Apple Developer account (EAS creates the APNs key);
//    Android: a Firebase project's google-services.json.
// Expo Go and emulators can't receive remote push; this then does nothing.
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let registered = false;

async function getPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "HustleClickGH",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== "granted") return null;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/** Call after sign-in. Safe to call repeatedly; never throws. */
export async function registerForPush(): Promise<void> {
  if (registered) return;
  try {
    const token = await getPushToken();
    if (!token) return;
    await api("/api/push/native", { method: "POST", body: JSON.stringify({ token, platform: Platform.OS }) });
    registered = true;
  } catch {
    // try again next sign-in
  }
}

/** Page to open when a notification is tapped (server sends data.url). */
export function urlFromResponse(res: Notifications.NotificationResponse | null): string | null {
  const url = res?.notification.request.content.data?.url;
  return typeof url === "string" && url.startsWith("/") ? url : null;
}
