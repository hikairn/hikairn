import { cn } from "cn";
import { Popover as PopoverPrimitive } from "radix-ui";
import * as React from "react";
import { useOpen } from "../back.ts";
import { covers } from "./room.ts";

/**
 * Name of the part of the map that panels stay in, for them never to hide the search over it, nor
 * the scale, the credits and the bars under it. On a phone on its side, they need this room too.
 */
const STAGE = "stage";
/** Name of the part that nothing else covers, for the panels that are not beside the map. */
const VIEW = "view";
/** Name of the part that holds the buttons beside the map. */
const TOOLS = "tools";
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
 * The place of a button. Under the stage, it counts from there, for its panel to open over all that
 * is around it. Those `beside` the map all count from the top and the side of their column, for
 * their panels to open at one place.
 */
function placeOf(button: Element, beside: boolean) {
  const place = (beside ? document.getElementById(TOOLS)! : button).getBoundingClientRect();
  const stage = document.getElementById(STAGE)?.getBoundingClientRect();
  if (!stage) return place;
  const top = beside ? stage.top : Math.min(place.top, stage.bottom + APART);
  return new DOMRect(place.left, top, place.width, Math.max(place.bottom - top, 0));
}

function PopoverTrigger({
  beside = false,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger> & { beside?: boolean }) {
  const button = React.useRef<HTMLButtonElement>(null);
  // The library follows the button by its `contextElement`.
  const [anchor] = React.useState(() => ({
    current: {
      get contextElement() {
        return button.current;
      },
      getBoundingClientRect: () => placeOf(button.current!, beside),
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

type PanelProps = React.ComponentProps<typeof PopoverPrimitive.Content> & { beside?: boolean };

/**
 * What opens. On phones, it leaves half of the map in view, and what is longer scrolls. It only
 * looks for the stage then, as the page is not there yet when a button first shows.
 */
function Panel({ className, align = "start", beside, ...props }: PanelProps) {
  return (
    <PopoverPrimitive.Content
      align={align}
      sideOffset={APART}
      collisionBoundary={document.getElementById(beside ? STAGE : VIEW)}
      className={cn(
        "floating z-10 max-h-(--radix-popover-content-available-height) max-md:max-h-[min(var(--radix-popover-content-available-height),58dvh)] max-w-[calc(100vw-2*var(--spacing-side))] overflow-y-auto overscroll-contain p-edge text-foreground outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className,
      )}
      {...props}
      // The library gives an empty one above.
      ref={covers}
    />
  );
}

function PopoverContent(props: PanelProps) {
  return (
    <PopoverPrimitive.Portal>
      <Panel {...props} />
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverClose, PopoverContent, PopoverTrigger, STAGE, TOOLS, VIEW };
