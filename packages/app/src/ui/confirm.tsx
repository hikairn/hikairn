import { Trash2 } from "lucide-react";
import type { ReactElement } from "react";
import { Button } from "./button.tsx";
import { Flyout } from "./flyout.tsx";
import { PopoverClose } from "./popover.tsx";

/** A `button` that removes something for good, once the user has answered its `question`. */
export function Confirm({
  label,
  question,
  button,
  onConfirm,
}: {
  label: string;
  question: string;
  button: ReactElement;
  onConfirm: () => void;
}) {
  return (
    <Flyout label={label} button={button}>
      <p>{question}</p>
      <PopoverClose asChild>
        <Button onClick={onConfirm}>
          <Trash2 />
          {label}
        </Button>
      </PopoverClose>
    </Flyout>
  );
}
