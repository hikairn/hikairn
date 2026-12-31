import { Slider as SliderPrimitive } from "radix-ui";
import * as React from "react";

/** Fingers have more room than it takes, over what is above and under it. */
function Slider({
  "aria-label": label,
  "aria-valuetext": text,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      className="relative flex -my-2 h-10 w-full cursor-pointer touch-none items-center select-none"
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
          className="block size-5 rounded-full border-2 border-primary bg-background focus-ring"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
