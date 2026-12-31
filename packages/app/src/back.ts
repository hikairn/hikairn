import { useEffect, useEffectEvent, useState } from "react";
import { askPhone, onPhone } from "./data/phone.ts";

/** How to close each thing that is open, in the order in which they were opened. */
const open: (() => void)[] = [];
/**
 * The phone must know at once, when its back button is pressed, whether there is something to
 * close.
 */
const tell = () => askPhone({ type: "open", any: open.length > 0 });

if (onPhone)
  window.addEventListener("phone", ({ detail }) => {
    if (detail.type === "back") open.at(-1)?.();
  });

/** Lets the back button of the phone close something while it is open. */
export function useBack(isOpen: boolean, close: () => void) {
  const last = useEffectEvent(close);
  useEffect(() => {
    if (!isOpen) return;
    const layer = () => last();
    open.push(layer);
    tell();
    return () => {
      open.splice(open.indexOf(layer), 1);
      tell();
    };
  }, [isOpen]);
}

/** How many menus and small panels are open that a touch of the map closes. */
let panels = 0;
export const isPanelOpen = () => panels > 0;

/**
 * Whether a menu or a small panel is open, for one that opens by itself as for one that is told to.
 * One that `stays` is not closed by a touch of the map.
 */
export function useOpen(given?: boolean, onChange?: (open: boolean) => void, stays = false) {
  const [own, setOwn] = useState(false);
  const isOpen = given ?? own;
  const change = (value: boolean) => {
    setOwn(value);
    onChange?.(value);
  };
  useBack(isOpen, () => change(false));
  useEffect(() => {
    if (!isOpen || stays) return;
    panels++;
    return () => {
      panels--;
    };
  }, [isOpen, stays]);
  return [isOpen, change] as const;
}
