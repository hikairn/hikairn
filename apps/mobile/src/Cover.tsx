import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { Animated, StyleSheet } from "react-native";
import { Logo } from "./Logo.tsx";
import type { Theme } from "./theme.ts";

/** Time that the cover takes to fade, in milliseconds. */
const FADE = 200;

// The screen of the system is the same background without the logo, so it can go at once.
SplashScreen.setOptions({ duration: 0 });
SplashScreen.preventAutoHideAsync();

/**
 * Hides the page until it is ready, with the logo where the page shows its own. The logo stacks
 * only once, and always finishes.
 */
export function Cover({ theme, ready }: { theme: Theme; ready: boolean }) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [stacked, setStacked] = useState(false);
  const [gone, setGone] = useState(false);
  const leaving = ready && stacked;
  useEffect(() => {
    if (leaving)
      Animated.timing(opacity, { toValue: 0, duration: FADE, useNativeDriver: true }).start(() =>
        setGone(true),
      );
  }, [leaving, opacity]);
  if (gone) return null;
  return (
    <Animated.View
      onLayout={SplashScreen.hide}
      pointerEvents={leaving ? "none" : "auto"}
      style={[
        StyleSheet.absoluteFill,
        {
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.background,
          opacity,
        },
      ]}
    >
      <Logo color={theme.foreground} onStacked={() => setStacked(true)} />
    </Animated.View>
  );
}
