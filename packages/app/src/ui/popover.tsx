import { cn } from "cn"
import { Popover as PopoverPrimitive } from "radix-ui"
import * as React from "react"
import { useOpen } from "../back.ts"

/** Name of the part of the page that panels stay in, for them never to hide the bar under the map. */
const STAGE = "stage"
/** Pixels between it and its button, then the sides of the screen: `apart` and `side` in the theme, which this library cannot read. */
const [APART, SIDE] = [8, 12]

function Popover({ open, onOpenChange, ...props }: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const [isOpen, setOpen] = useOpen(open, onOpenChange)
  return <PopoverPrimitive.Root open={isOpen} onOpenChange={setOpen} {...props} />
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger {...props} />
}

/** Closes the panel that it is in, once its button has done its work. */
const PopoverClose = PopoverPrimitive.Close

/** What opens. It only looks for the stage then, as the page is not there yet when a button first shows. */
function Panel({
  className,
  align = "start",
  sideOffset = APART,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Content
      align={align}
      sideOffset={sideOffset}
      collisionBoundary={document.getElementById(STAGE)}
      collisionPadding={SIDE}
      className={cn(
        "floating z-10 max-h-(--radix-popover-content-available-height) w-(--panel) max-w-[calc(100vw-2*var(--spacing-side))] overflow-y-auto overscroll-contain p-edge text-foreground outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

function PopoverContent(props: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return <PopoverPrimitive.Portal><Panel {...props} /></PopoverPrimitive.Portal>
}

export { Popover, PopoverClose, PopoverContent, PopoverTrigger, STAGE }
