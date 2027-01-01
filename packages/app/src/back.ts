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

/** How to close each menu that is open, which a touch of the map does. */
const menus: (() => void)[] = [];
export const isMenuOpen = () => menus.length > 0;
export const closeMenu = () => menus.at(-1)?.();

/** Lets a touch of the map and the back button close a menu. */
export function useMenu(isOpen: boolean, close: () => void) {
  const last = useEffectEvent(close);
  useBack(isOpen, close);
  useEffect(() => {
    if (!isOpen) return;
    const menu = () => last();
    menus.push(menu);
    return () => void menus.splice(menus.indexOf(menu), 1);
  }, [isOpen]);
}

/** Whether a menu is open. */
export function useOpen(onChange?: (open: boolean) => void) {
  const [isOpen, setOpen] = useState(false);
  const change = (value: boolean) => {
    setOpen(value);
    onChange?.(value);
  };
  useMenu(isOpen, () => change(false));
  return [isOpen, change] as const;
}
