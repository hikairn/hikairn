import { cn } from "cn";
import type { ReactNode } from "react";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group.tsx";

interface Props<Value extends string> {
  label: string;
  value: Value;
  options: readonly (readonly [value: Value, content: ReactNode])[];
  onChange: (value: Value) => void;
  small?: boolean;
  className?: string;
}

/**
 * Chooses between two or three things that all show, side by side. For more of them, there is the
 * picker.
 */
export function Choice<Value extends string>({
  label,
  value,
  options,
  onChange,
  small,
  className,
}: Props<Value>) {
  return (
    <ToggleGroup
      type="single"
      className={cn("w-full", className)}
      aria-label={label}
      value={value}
      onValueChange={(next) => next && onChange(next as Value)}
    >
      {options.map(([option, content]) => (
        <ToggleGroupItem
          key={option}
          value={option}
          className={cn(
            "flex-1 border border-l-0 px-2 first:border-l hover:text-foreground dark:not-data-[state=on]:bg-border/30",
            small && "h-(--small)",
          )}
        >
          {content}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
