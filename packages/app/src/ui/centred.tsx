import { useLayoutEffect, useRef } from "react";

const context = document.createElement("canvas").getContext("2d")!;
/** Size at which letters are measured, as browsers round what they say of small ones. */
const LARGE = 1000;

/**
 * A short text whose drawing is in the middle of its place, as letters rarely have as much space on each side. Browsers write on whole
 * pixels, so the text is moved once written.
 */
export function Centred({ children }: { children: string }) {
  const place = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const centre = () => {
      const { fontWeight, fontFamily } = getComputedStyle(place.current!);
      context.font = `${fontWeight} ${LARGE}px ${fontFamily}`;
      context.textAlign = "center";
      const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right } = context.measureText(children);
      place.current!.style.translate = `calc(${(left - right) / 2 / LARGE}em - 50%) -50%`;
    };
    centre();
    document.fonts.addEventListener("loadingdone", centre);
    return () => document.fonts.removeEventListener("loadingdone", centre);
  }, [children]);
  return <span ref={place} className="relative top-1/2 left-1/2 self-start justify-self-start [text-box:trim-both_cap_alphabetic]">{children}</span>;
}
