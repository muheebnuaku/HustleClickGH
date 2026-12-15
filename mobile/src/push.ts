// Native push notifications (Apple APNs / Google FCM via Expo's push service).
//
// The app asks for permission, gets an Expo push token, and the signed-in
// WebView sends it to /api/push/native (see injectRegisterScript). The server
// then delivers every notification it already sends as web push to the phone
// too (lib/push.ts on the website).
//
// Needs, before it works on real phones:
//  - an EAS project id in app.json (npx eas-cli init), and
//  - iOS: an Apple Developer account (EAS creates the APNs key);
//    Android: a Firebase project's google-services.json.
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function getPushToken(): Promise<string | null> {
  try {
    if (!Device.isDevice) return null; // emulators/simulators can't get real tokens
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null; // not linked to EAS yet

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

    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return data;
  } catch {
    return null;
  }
}

/**
 * JavaScript run inside the WebView: registers the token with the signed-in
 * session's cookies and tells the app whether it worked (401 = not signed in
 * yet, so the app tries again after the next page load).
 */
export function injectRegisterScript(token: string): string {
  const body = JSON.stringify({ token, platform: Platform.OS });
  return `(function(){
    fetch('/api/push/native',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:${JSON.stringify(body)}})
      .then(function(r){ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({type:'push-registered',ok:r.ok})); })
      .catch(function(){});
  })(); true;`;
}

/** URL to open when a notification is tapped (server sends data.url). */
export function urlFromResponse(res: Notifications.NotificationResponse | null): string | null {
  const url = res?.notification.request.content.data?.url;
  return typeof url === "string" && url.startsWith("/") ? url : null;
}
