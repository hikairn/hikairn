import { cn } from "cn"
import { Popover as PopoverPrimitive } from "radix-ui"
import * as React from "react"
import { useOpen } from "../back.ts"

/** Name of the part of the page that panels stay in, for them never to hide the bar under the map. */
const STAGE = "stage"

function Popover({ open, onOpenChange, ...props }: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const [isOpen, setOpen] = useOpen(open, onOpenChange)
  return <PopoverPrimitive.Root data-slot="popover" open={isOpen} onOpenChange={setOpen} {...props} />
}

function PopoverTrigger(props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

/** What opens. It only looks for the stage then, as the page is not there yet when a button first shows. */
function Panel({
  className,
  align = "start",
  sideOffset = 8,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Content
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      collisionBoundary={document.getElementById(STAGE)}
      collisionPadding={12}
      className={cn(
        "floating z-10 max-h-(--radix-popover-content-available-height) w-(--panel) max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain p-5 text-popover-foreground outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

function PopoverContent(props: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return <PopoverPrimitive.Portal><Panel {...props} /></PopoverPrimitive.Portal>
}

export { Popover, PopoverContent, PopoverTrigger, STAGE }
