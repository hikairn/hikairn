import { cn } from "cn";
import type { ReactNode } from "react";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group.tsx";

interface Props<Value extends string> {
  label: string;
  value: Value;
  /** What each one shows, then its name when that is only a picture. */
  options: readonly (readonly [value: Value, content: ReactNode, name?: string])[];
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
      {options.map(([option, content, name]) => (
        <ToggleGroupItem
          key={option}
          value={option}
          aria-label={name}
          title={name}
          className={cn(
            "min-w-10 flex-1 border border-l-0 px-2 first:border-l hover:text-foreground dark:not-data-[state=on]:bg-border/30",
            small && "h-(--small)",
          )}
        >
          {content}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
