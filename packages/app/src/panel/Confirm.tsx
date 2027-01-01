import { Trash2 } from "lucide-react";
import { Collapsible } from "radix-ui";
import { type ReactElement, useState } from "react";
import { useBack } from "../back.ts";
import { useI18n } from "../i18n.ts";
import { Buttons } from "../ui/buttons.tsx";
import { Button } from "../ui/button.tsx";

/**
 * A `button` that removes something for good, once the user has answered its `question`. This one
 * shows in place of all that `gives-way` around it.
 */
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
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  useBack(isOpen, () => setOpen(false));
  return (
    <Collapsible.Root className="contents" open={isOpen} onOpenChange={setOpen}>
      <Collapsible.Trigger
        asChild
        aria-label={label}
        title={label}
        className="data-[state=open]:hidden"
      >
        {button}
      </Collapsible.Trigger>
      <Collapsible.Content
        data-question={isOpen || undefined}
        className="col-span-full grid basis-full animate-in gap-3 fade-in"
      >
        <p>{question}</p>
        <Buttons>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t.cancel}
          </Button>
          <Button
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            <Trash2 />
            {label}
          </Button>
        </Buttons>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
