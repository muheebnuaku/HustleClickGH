import { useEffect } from "react";
import { Platform } from "react-native";
import { Tabs } from "expo-router/tabs";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "../../lib/session";
import { colors } from "../../lib/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

const tab = (title: string, icon: IconName, active: IconName) => ({
  title,
  tabBarIcon: ({ focused, color }: { focused: boolean; color: unknown }) => <Ionicons name={focused ? active : icon} size={24} color={typeof color === "string" ? color : undefined} />,
});

export default function TabsLayout() {
  const { user, ready } = useSession();
  const insets = useSafeAreaInsets();

  // Signed out (or session expired) -> back to sign in.
  useEffect(() => {
    if (ready && !user) router.replace("/login");
  }, [ready, user]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.blue,
        tabBarInactiveTintColor: colors.faint,
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600", marginBottom: Platform.OS === "android" ? 4 : 0 },
        tabBarStyle: {
          height: 62 + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 4,
          borderTopColor: colors.border,
          backgroundColor: colors.white,
        },
      }}
    >
      <Tabs.Screen name="home" options={tab("Home", "home-outline", "home")} />
      <Tabs.Screen name="tasks" options={tab("Tasks", "layers-outline", "layers")} />
      <Tabs.Screen name="wallet" options={tab("Wallet", "wallet-outline", "wallet")} />
      <Tabs.Screen name="profile" options={tab("Profile", "person-circle-outline", "person-circle")} />
    </Tabs>
  );
}
