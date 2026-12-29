import { cn } from "cn";
import { ToggleGroup as Primitive } from "radix-ui";
import { type ComponentProps, createContext, useContext } from "react";

interface Look {
  /** Joined buttons with an edge around them, rather than none. */
  outline?: boolean;
  small?: boolean;
}
const LookContext = createContext<Look>({});

/** Buttons of which one is chosen. */
export function ToggleGroup({ className, outline, small, ...props }: ComponentProps<typeof Primitive.Root> & Look) {
  return <LookContext value={{ outline, small }}><Primitive.Root className={cn("flex w-fit rounded-md", className)} {...props} /></LookContext>;
}

export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof Primitive.Item>) {
  const { outline, small } = useContext(LookContext);
  return (
    <Primitive.Item
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-[color,box-shadow] outline-none first:rounded-l-md last:rounded-r-md hover:bg-muted focus:z-10 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=on]:bg-selected data-[state=on]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
        small ? "h-8 pointer-coarse:h-10" : "h-10",
        outline && "border border-l-0 border-input first:border-l hover:text-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}
