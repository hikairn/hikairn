import { cn } from "cn";
import { ToggleGroup as Primitive } from "radix-ui";
import type { ComponentProps } from "react";

/** Buttons of which one is chosen. */
export const ToggleGroup = ({ className, ...props }: ComponentProps<typeof Primitive.Root>) => (
  <Primitive.Root className={cn("isolate flex w-fit rounded-md", className)} {...props} />
);

export const ToggleGroupItem = ({ className, ...props }: ComponentProps<typeof Primitive.Item>) => (
  <Primitive.Item
    className={cn(
      "inline-flex h-10 shrink-0 items-center justify-center gap-2 px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-[color,box-shadow] focus-ring first:rounded-l-md last:rounded-r-md hover:bg-muted focus:z-1 focus-visible:border-ring data-[state=on]:bg-selected data-[state=on]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
      className,
    )}
    {...props}
  />
);
