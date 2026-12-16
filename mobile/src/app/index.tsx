// Opening animation: a cursor glides in and clicks, the click ripples out and
// the HustleClickGH logo fades in. Then: Home if signed in, Sign in if this
// phone has been used with an account before, otherwise Create account.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import Svg, { Path } from "react-native-svg";
import { colors } from "../lib/theme";
import { hasAccountOnDevice, useSession } from "../lib/session";

// The logo is 1126×733 and has its own cursor; our animated cursor lands
// exactly on that cursor's tip (≈79.3%, 52.2% of the image) and hands over.
const LOGO_W = 280;
const LOGO_H = LOGO_W * (733 / 1126);
const LOGO_TIP = { x: 0.793, y: 0.522 };
const CURSOR = 60;
// The cursor's tip sits at (4, 2) of its 32×32 drawing.
const TIP_X = (4 / 32) * CURSOR;
const TIP_Y = (2 / 32) * CURSOR;

export default function Intro() {
  const { width, height } = useWindowDimensions();
  const { user, ready } = useSession();
  const [animDone, setAnimDone] = useState(false);

  const cursorMove = useRef(new Animated.Value(0)).current; // 0 = off-screen, 1 = on target
  const cursorPress = useRef(new Animated.Value(1)).current;
  const cursorFade = useRef(new Animated.Value(1)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const logo = useRef(new Animated.Value(0)).current;
  const tagline = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const ease = Easing.bezier(0.22, 1, 0.36, 1);
    Animated.sequence([
      Animated.delay(250),
      Animated.timing(cursorMove, { toValue: 1, duration: 950, easing: ease, useNativeDriver: true }),
      Animated.delay(120),
      // Click
      Animated.timing(cursorPress, { toValue: 0.8, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(cursorPress, { toValue: 1, duration: 180, easing: Easing.out(Easing.back(3)), useNativeDriver: true }),
        Animated.timing(ring1, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.sequence([
          Animated.delay(140),
          Animated.timing(ring2, { toValue: 1, duration: 750, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.delay(120),
          Animated.timing(logo, { toValue: 1, duration: 750, easing: ease, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.delay(320),
          Animated.timing(cursorFade, { toValue: 0, duration: 350, useNativeDriver: true }),
        ]),
      ]),
      Animated.timing(tagline, { toValue: 1, duration: 500, easing: ease, useNativeDriver: true }),
      Animated.delay(650),
    ]).start(() => setAnimDone(true));

    // Haptic "click" timed with the press.
    const t = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 250 + 950 + 120 + 90);
    return () => clearTimeout(t);
  }, [cursorMove, cursorPress, cursorFade, ring1, ring2, logo, tagline]);

  // Leave once the animation has played and we know who's signed in.
  useEffect(() => {
    if (!animDone || !ready) return;
    (async () => {
      if (user) router.replace("/home");
      else if (await hasAccountOnDevice()) router.replace("/login");
      else router.replace("/register");
    })();
  }, [animDone, ready, user]);

  // Logo box, centred a little above the middle.
  const logoLeft = width / 2 - LOGO_W / 2;
  const logoTop = height / 2 - 40 - LOGO_H / 2;
  // Click point = the logo's own cursor tip.
  const cx = logoLeft + LOGO_W * LOGO_TIP.x;
  const cy = logoTop + LOGO_H * LOGO_TIP.y;

  const ringStyle = (v: Animated.Value) => ({
    opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 3.2] }) }],
  });

  return (
    <View style={styles.root}>
      <LinearGradient colors={[colors.navy, colors.navy2, colors.navy]} style={StyleSheet.absoluteFill} />

      {/* Click ripples */}
      <Animated.View style={[styles.ring, { left: cx - 40, top: cy - 40 }, ringStyle(ring1)]} />
      <Animated.View style={[styles.ring, styles.ringBlue, { left: cx - 40, top: cy - 40 }, ringStyle(ring2)]} />

      {/* Logo */}
      <Animated.Image
        source={require("../../assets/logo.png")}
        resizeMode="contain"
        style={[
          styles.logo,
          { left: logoLeft, top: logoTop },
          {
            opacity: logo,
            transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }],
          },
        ]}
      />

      {/* Tagline */}
      <Animated.View
        style={[
          styles.taglineWrap,
          { top: logoTop + LOGO_H + 22 },
          { opacity: tagline, transform: [{ translateY: tagline.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] },
        ]}
      >
        <Text style={styles.tagline}>Get paid to power AI</Text>
        <View style={styles.dots}>
          <View style={[styles.dot, { backgroundColor: colors.orange }]} />
          <View style={styles.dot} />
          <View style={styles.dot} />
        </View>
      </Animated.View>

      {/* Cursor */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cursor,
          { left: cx - TIP_X, top: cy - TIP_Y },
          {
            opacity: cursorFade,
            transform: [
              { translateX: cursorMove.interpolate({ inputRange: [0, 1], outputRange: [width * 0.55, 0] }) },
              { translateY: cursorMove.interpolate({ inputRange: [0, 1], outputRange: [height * 0.45, 0] }) },
              { rotate: cursorMove.interpolate({ inputRange: [0, 1], outputRange: ["-14deg", "0deg"] }) },
              { scale: cursorPress },
            ],
          },
        ]}
      >
        <Svg width={CURSOR} height={CURSOR} viewBox="0 0 32 32">
          <Path
            d="M4 2 L4 26.5 L10.6 20.2 L15.2 30 L19.6 28 L15 18.4 L24 18.4 Z"
            fill={colors.orange}
            stroke={colors.white}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy },
  logo: { position: "absolute", width: LOGO_W, height: LOGO_H },
  ring: { position: "absolute", width: 80, height: 80, borderRadius: 40, borderWidth: 2, borderColor: colors.orange },
  ringBlue: { borderColor: "#6f9bff" },
  cursor: { position: "absolute", width: CURSOR, height: CURSOR },
  taglineWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  tagline: { color: colors.onNavyMuted, fontSize: 16, letterSpacing: 1.2, fontWeight: "600" },
  dots: { flexDirection: "row", marginTop: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, marginHorizontal: 4, backgroundColor: "rgba(255,255,255,0.25)" },
});
