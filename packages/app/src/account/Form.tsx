import { Check, type LucideIcon } from "lucide-react";
import { type ComponentProps, type FormEvent, type ReactNode, useId, useState } from "react";
import { during } from "../loading.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";

interface Asked extends ComponentProps<typeof Input> {
  name: string;
  label: string;
}

interface Props {
  asked: Asked[];
  action: string;
  /** What the button shows. */
  icon?: LucideIcon;
  note?: string;
  /** Gives what to tell when it does not work. */
  onSend: (given: Record<string, string>) => Promise<string | undefined>;
}

/** Asks for one or two things on a line, with its button, then tells what is wrong with them. */
export function Form({ asked, action, icon: Icon = Check, note, onSend }: Props) {
  const id = useId();
  const [message, setMessage] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const given = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setMessage(await during(onSend(given)));
    setBusy(false);
  };
  return (
    <form className="grid gap-3" onSubmit={send}>
      <div className="flex items-end gap-2">
        {asked.map(({ label, ...input }) => (
          <div key={input.name} className="grid min-w-0 flex-1 gap-1">
            <label className="caption" htmlFor={id + input.name}>
              {label}
            </label>
            <Input id={id + input.name} required {...input} />
          </div>
        ))}
        <IconButton variant="default" label={action} disabled={isBusy}>
          <Icon />
        </IconButton>
      </div>
      {(message ?? note) && (
        <p role="status" className="caption">
          {message ?? note}
        </p>
      )}
    </form>
  );
}

/** Something of the account across from a button, which opens under it what changes it. */
export function Entry({
  picture,
  label,
  note,
  action,
  cancel,
  isOpen,
  onOpen,
  children,
}: {
  picture?: ReactNode;
  label: string;
  note?: string;
  action: string;
  cancel: string;
  isOpen: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Field
      picture={picture}
      label={label}
      note={note}
      chosen={
        <Button
          variant="outline"
          size="small"
          className="text-foreground"
          aria-expanded={isOpen}
          onClick={() => onOpen(!isOpen)}
        >
          {isOpen ? cancel : action}
        </Button>
      }
    >
      {isOpen && <div className="pt-2">{children}</div>}
    </Field>
  );
}
