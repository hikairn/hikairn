import { cn } from "cn";
import { Popover as PopoverPrimitive } from "radix-ui";
import * as React from "react";
import { useOpen } from "../back.ts";

/**
 * Name of the part of the map that panels stay in, for them never to hide the scale, the credits
 * and the bars under it.
 */
const STAGE = "stage";
/** Pixels between it and its button: `apart` in the theme, which this library cannot read. */
const APART = 8;

function Popover({
  open,
  onOpenChange,
  stays,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root> & { stays?: boolean }) {
  const [isOpen, setOpen] = useOpen(open, onOpenChange, stays);
  return <PopoverPrimitive.Root open={isOpen} onOpenChange={setOpen} {...props} />;
}

/**
 * The place of a button. When it is under the stage, it counts from there, for its panel to open
 * over all that is around it.
 */
function placeOf(button: Element) {
  const place = button.getBoundingClientRect();
  const start =
    (document.getElementById(STAGE)?.getBoundingClientRect().bottom ?? Infinity) + APART;
  return place.top > start
    ? new DOMRect(place.left, start, place.width, place.bottom - start)
    : place;
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  const button = React.useRef<HTMLButtonElement>(null);
  // The library follows the button by its `contextElement`.
  const [anchor] = React.useState(() => ({
    current: {
      get contextElement() {
        return button.current;
      },
      getBoundingClientRect: () => placeOf(button.current!),
    },
  }));
  return (
    <>
      <PopoverPrimitive.Anchor virtualRef={anchor} />
      <PopoverPrimitive.Trigger ref={button} {...props} />
    </>
  );
}

/** Closes the panel that it is in, once its button has done its work. */
const PopoverClose = PopoverPrimitive.Close;

/**
 * What opens. On phones, it leaves half of the map in view, and what is longer scrolls. It only
 * looks for the stage then, as the page is not there yet when a button first shows.
 */
function Panel({
  className,
  align = "start",
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Content
      align={align}
      sideOffset={APART}
      collisionBoundary={document.getElementById(STAGE)}
      className={cn(
        "floating z-10 max-h-(--radix-popover-content-available-height) max-md:max-h-[min(var(--radix-popover-content-available-height),58dvh)] max-w-[calc(100vw-2*var(--spacing-side))] overflow-y-auto overscroll-contain p-edge text-foreground outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className,
      )}
      {...props}
    />
  );
}

function PopoverContent(props: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <Panel {...props} />
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverClose, PopoverContent, PopoverTrigger, STAGE };
