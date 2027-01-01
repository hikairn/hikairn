import { cn } from "cn";
import { Check } from "lucide-react";
import { Select } from "radix-ui";
import { useOpen } from "../back.ts";
import { Chevron, type Side } from "./chevron.tsx";

interface Props<Value extends string> {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
  small?: boolean;
  /** Where its menu opens, if there is room. */
  side?: Side;
  className?: string;
}

/** Chooses one value in a menu. The only menu of the app. */
export function Picker<Value extends string>({
  label,
  value,
  options,
  onChange,
  small,
  side,
  className,
}: Props<Value>) {
  const [open, setOpen] = useOpen();
  return (
    <Select.Root
      open={open}
      onOpenChange={setOpen}
      value={value}
      onValueChange={(next) => onChange(next as Value)}
    >
      <Select.Trigger
        aria-label={label}
        title={label}
        className={cn(
          "flex w-fit items-center justify-between gap-2 rounded-md border bg-transparent px-3 text-sm text-foreground whitespace-nowrap transition-[color,box-shadow] focus-ring focus-visible:border-ring dark:bg-border/30 dark:hover:bg-border/50",
          small ? "h-(--small) px-2" : "h-10",
          className,
        )}
      >
        <Select.Value />
        <Chevron side={side} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          side={side}
          sideOffset={4}
          className="z-menu min-w-(--radix-select-trigger-width) rounded-md border bg-background p-1 text-foreground shadow-md data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <Select.Viewport>
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                className="relative flex cursor-default min-h-(--small) items-center rounded-sm pr-8 pl-2 text-sm outline-hidden select-none focus:bg-muted focus:text-foreground"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="absolute right-2">
                  <Check className="size-4 text-muted-foreground" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
