import { cn } from "cn";
import { Check, ChevronDown } from "lucide-react";
import { Select } from "radix-ui";
import { useOpen } from "../back.ts";

interface Props<Value extends string> {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
  size?: "sm" | "default";
  className?: string;
}

/** Chooses one value in a menu. The only menu of the app. */
export function Picker<Value extends string>({ label, value, options, onChange, size = "default", className }: Props<Value>) {
  const [open, setOpen] = useOpen();
  return (
    <Select.Root open={open} onOpenChange={setOpen} value={value} onValueChange={(next) => onChange(next as Value)}>
      <Select.Trigger
        aria-label={label} title={label}
        className={cn(
          "flex w-fit items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-sm whitespace-nowrap transition-[color,box-shadow] focus-ring focus-visible:border-ring dark:bg-input/30 dark:hover:bg-input/50",
          size === "sm" ? "h-8 px-2.5 pointer-coarse:h-10" : "h-10", className,
        )}
      >
        <Select.Value />
        <ChevronDown className="size-4 shrink-0 text-muted-foreground opacity-50" />
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper" sideOffset={4}
          className="z-50 min-w-(--radix-select-trigger-width) rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <Select.Viewport>
            {options.map((option) => (
              <Select.Item
                key={option.value} value={option.value}
                className="relative flex cursor-default items-center rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="absolute right-2"><Check className="size-4 text-muted-foreground" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
