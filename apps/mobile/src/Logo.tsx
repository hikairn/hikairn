import {
  FALL,
  LOGO_SIZE,
  NAME,
  NAME_GAP,
  NAME_HEIGHT,
  NAME_WIDTH,
  STONES,
} from "@hikairn/app/stones";
import { useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";

/** Drawn by `icons.mts`, in the order of `STONES`. */
const stones = [
  require("../assets/stone0.png"),
  require("../assets/stone1.png"),
  require("../assets/stone2.png"),
];
const [letters, dots] = [require("../assets/letters.png"), require("../assets/dots.png")];
const HEIGHT = (FALL.height / 100) * LOGO_SIZE;
/** When each stone comes, then the name. */
const DELAYS = [...STONES.map(({ delay }) => delay), NAME.delay];

/**
 * The logo of the site with its name, in the color of the text. Its parts come one after the other
 * when something waits for them.
 */
export function Logo({ color, onStacked }: { color: string; onStacked?: () => void }) {
  const [parts] = useState(() => DELAYS.map(() => new Animated.Value(onStacked ? 0 : 1)));
  const loaded = useRef(0);
  const stack = async () => {
    const still = await AccessibilityInfo.isReduceMotionEnabled();
    const moves = DELAYS.map((delay, i) =>
      Animated.timing(parts[i], {
        toValue: 1,
        delay: still ? 0 : delay,
        duration: still ? 0 : FALL.duration,
        easing: Easing.bezier(...FALL.easing),
        useNativeDriver: true,
      }),
    );
    Animated.parallel(moves).start(onStacked);
  };
  const arrive = () => {
    loaded.current++;
    if (onStacked && loaded.current === stones.length + 2) stack();
  };
  const arrives = { onLoad: arrive, onError: arrive };
  const name = {
    position: "absolute",
    width: NAME_WIDTH,
    height: NAME_HEIGHT,
    opacity: parts[stones.length],
  } as const;
  return (
    <View style={{ width: NAME_WIDTH, alignItems: "center", gap: NAME_GAP }}>
      <View style={{ width: LOGO_SIZE, height: LOGO_SIZE }}>
        {stones.map((stone, i) => (
          <Animated.Image
            key={i}
            source={stone}
            {...arrives}
            style={{
              position: "absolute",
              width: LOGO_SIZE,
              height: LOGO_SIZE,
              opacity: parts[i],
              transform: [
                {
                  translateY: parts[i].interpolate({
                    inputRange: [0, 1],
                    outputRange: [-HEIGHT, 0],
                  }),
                },
              ],
            }}
          />
        ))}
      </View>
      <View style={{ width: NAME_WIDTH, height: NAME_HEIGHT }}>
        <Animated.Image source={letters} {...arrives} style={[name, { tintColor: color }]} />
        <Animated.Image source={dots} {...arrives} style={name} />
      </View>
    </View>
  );
}
