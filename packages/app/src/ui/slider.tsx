import { cn } from "cn"
import { Slider as SliderPrimitive } from "radix-ui"
import * as React from "react"

function Slider({ className, "aria-label": label, "aria-valuetext": text, ...props }: React.ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn("relative flex h-10 w-full cursor-pointer touch-none items-center select-none", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-muted">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      {props.value?.map((_, i) => (
        <SliderPrimitive.Thumb
          key={i}
          aria-label={label}
          aria-valuetext={text}
          className="block size-5 rounded-full border-2 border-primary bg-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
