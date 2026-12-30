import { FALL, LOGO_SIZE, STONES } from "@hikairn/app/stones";
import { useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";

/** Drawn by `icons.mts`, in the order of `STONES`. */
const files = [require("../assets/stone0.png"), require("../assets/stone1.png"), require("../assets/stone2.png")];
const HEIGHT = (FALL.height / 100) * LOGO_SIZE;

/** The cairn of the site. Its stones come one on the other when something waits for them to be stacked. */
export function Logo({ onStacked }: { onStacked?: () => void }) {
  const [places] = useState(() => STONES.map(() => new Animated.Value(onStacked ? 0 : 1)));
  const loaded = useRef(0);
  const stack = async () => {
    const still = await AccessibilityInfo.isReduceMotionEnabled();
    const falls = STONES.map(({ delay }, i) => Animated.timing(places[i], {
      toValue: 1, delay: still ? 0 : delay, duration: still ? 0 : FALL.duration, easing: Easing.bezier(...FALL.easing), useNativeDriver: true,
    }));
    Animated.parallel(falls).start(onStacked);
  };
  const arrive = () => {
    loaded.current++;
    if (onStacked && loaded.current === STONES.length) stack();
  };
  return (
    <View style={{ width: LOGO_SIZE, height: LOGO_SIZE }}>
      {places.map((place, i) => (
        <Animated.Image
          key={i} source={files[i]} onLoad={arrive} onError={arrive}
          style={{
            position: "absolute", width: LOGO_SIZE, height: LOGO_SIZE, opacity: place,
            transform: [{ translateY: place.interpolate({ inputRange: [0, 1], outputRange: [-HEIGHT, 0] }) }],
          }}
        />
      ))}
    </View>
  );
}
