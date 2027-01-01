import { Trash2 } from "lucide-react";
import { Collapsible } from "radix-ui";
import type { ReactElement } from "react";
import { useOpen } from "../back.ts";
import { useI18n } from "../i18n.ts";
import { Button } from "../ui/button.tsx";
import { Card } from "./Card.tsx";

/**
 * A `button` that removes something for good, once the user has answered its `question`. It unfolds
 * under the buttons of the same row, and covers nothing.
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
  // It is a part of the page, so the map can still be touched.
  const [isOpen, setOpen] = useOpen(undefined, undefined, true);
  return (
    <Collapsible.Root className="contents" open={isOpen} onOpenChange={setOpen}>
      <Collapsible.Trigger asChild aria-label={label} title={label}>
        {button}
      </Collapsible.Trigger>
      <Collapsible.Content className="order-last col-span-full basis-full">
        <Card>
          <p>{question}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>
              {t.cancel}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              <Trash2 />
              {label}
            </Button>
          </div>
        </Card>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
