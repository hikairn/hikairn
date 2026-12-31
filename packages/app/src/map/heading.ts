import { degrees, radians } from "@hikairn/engine";

/** What Safari adds, which no other browser needs. */
type Asked = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
type Turned = DeviceOrientationEvent & { webkitCompassHeading?: number };

const EVENT =
  typeof window !== "undefined" && "ondeviceorientationabsolute" in window
    ? "deviceorientationabsolute"
    : "deviceorientation";

/** Where the phone points to, in degrees clockwise from north, whether it lies flat or stands up. */
function headingOf({ alpha, beta, gamma, absolute, webkitCompassHeading }: Turned) {
  if (webkitCompassHeading !== undefined) return webkitCompassHeading;
  if (!absolute || alpha === null || beta === null || gamma === null) return null;
  const [a, b, c] = [alpha, beta, gamma].map(radians);
  // The way to its top edge plus the one behind its screen: one of them is level when the other is
  // not.
  const east =
    -Math.sin(a) * Math.cos(b) -
    Math.cos(a) * Math.sin(c) -
    Math.sin(a) * Math.sin(b) * Math.cos(c);
  const north =
    Math.cos(a) * Math.cos(b) - Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c);
  return degrees(Math.atan2(east, north));
}

/**
 * Follows the compass, by whole degrees, until the function that it gives back is called. To start
 * from a touch, as iPhones ask for it.
 */
export function watchHeading(tell: (heading: number) => void) {
  let last: number | undefined;
  const read = (event: Event) => {
    const heading = headingOf(event as Turned);
    if (heading === null) return;
    const turned = Math.round(heading + screen.orientation.angle);
    if (turned !== last) tell((last = turned));
  };
  (globalThis.DeviceOrientationEvent as Asked | undefined)?.requestPermission?.().catch(() => {});
  window.addEventListener(EVENT, read);
  return () => window.removeEventListener(EVENT, read);
}
