import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select.tsx";

interface Props<Value extends string> {
  label: string;
  value: Value;
  options: { value: Value; label: ReactNode }[];
  onChange: (value: Value) => void;
  size?: "sm" | "default";
  className?: string;
}

/** Chooses one value in a menu. The only menu of the app. */
export function Picker<Value extends string>({ label, value, options, onChange, size, className }: Props<Value>) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as Value)}>
      <SelectTrigger aria-label={label} title={label} size={size} className={className}><SelectValue /></SelectTrigger>
      <SelectContent position="popper">
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
