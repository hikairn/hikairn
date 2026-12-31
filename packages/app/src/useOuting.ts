import { insist, type LonLat, type Outing, progressOf, type Track } from "@hikairn/engine";
import { type FromPhone } from "./messages.ts";
import { useEffect } from "react";
import { askPhone, onPhone } from "./data/phone.ts";
import { rating } from "./data/rating.ts";
import { describe, openSaved, packLine, unpackLine } from "./data/saved.ts";
import { useI18n } from "./i18n.ts";
import { useStore } from "./store.ts";

export const lineOf = ({ parts }: Outing) => parts.flat().map(({ at }): LonLat => at);

/** Keeps a finished outing here, then lets the phone forget it. Until then, the phone holds it and gives it again at each start. */
async function keep(outing: Outing) {
  const line = lineOf(outing);
  if (line.length > 1) {
    const lines = [line];
    // The phone keeps the outing until then, whatever is looked at meanwhile.
    const rated = insist(() => rating.rateLine(line), () => true, () => useStore.setState({ notice: "outingWaiting" })) as Promise<Track>;
    await useStore.getState().show({ name: outing.name }, lines, () => rated);
    const track = await rated;
    if (useStore.getState().notice === "outingWaiting") useStore.setState({ notice: null });
    const { id, name, parts } = outing;
    const about = describe(track, []);
    await (await openSaved()).put({ id, name, made: parts.flat()[0].time, outing: true, ...about, summary: { ...about.summary, hours: progressOf(parts).seconds / 3600 } });
    if (useStore.getState().selection?.lines === lines) useStore.setState({ selection: { name, saved: id, lines, track } });
  }
  askPhone({ type: "forget", id: outing.id });
}

function receive({ detail }: CustomEvent<FromPhone>) {
  if (detail.type === "refused") return useStore.setState({ notice: "locationRefused" });
  if (detail.type === "fix") {
    const { outing } = useStore.getState();
    if (outing) useStore.setState({ outing: { ...outing, parts: outing.parts.with(-1, [...outing.parts.at(-1)!, detail.fix]) } });
    return;
  }
  if (detail.type !== "outing") return;
  const { outing } = detail;
  useStore.setState({ outing });
  if (outing?.state !== "finished") return;
  keep(outing);
}

/** The walk under way, if there is one. */
export const useWalk = () => useStore(({ outing }) => (outing?.state === "finished" ? null : outing));

/** Follows what the phone records. */
export function useOuting() {
  useEffect(() => {
    if (!onPhone) return;
    window.addEventListener("phone", receive);
    askPhone({ type: "hello" });
    return () => window.removeEventListener("phone", receive);
  }, []);
}

/** Starts to record a walk, along a route if there is one. */
export function useRecord() {
  const { t, format } = useI18n();
  const away = useStore((state) => state.away);
  return (route?: { name: string; track: Track }) => {
    // Said once, before the phone asks for the permission.
    if (!useStore.getState().knowsRecording) {
      if (!confirm(t.recordUse)) return;
      useStore.setState({ knowsRecording: true });
    }
    askPhone({
      type: "start", name: route?.name ?? t.outingOn(format.moment(Date.now(), "day")),
      line: route ? unpackLine(packLine(route.track.points)) : null, away, texts: { recording: t.recording, strayed: t.strayed },
    });
  };
}
