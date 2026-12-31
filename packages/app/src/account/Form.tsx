import { type ComponentProps, type FormEvent, type ReactNode, useId, useState } from "react";
import { during } from "../loading.ts";
import { Button } from "../ui/button.tsx";
import { Field } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";

interface Asked extends ComponentProps<typeof Input> {
  name: string;
  /** Left out when what is over the form says it already. */
  label?: string;
}

interface Props {
  asked: Asked[];
  action: string;
  note?: string;
  /** Gives what to tell when it does not work. */
  onSend: (given: Record<string, string>) => Promise<string | undefined>;
}

/** Asks for a few things, with a button beside the last one, then tells what is wrong with them. */
export function Form({ asked, action, note, onSend }: Props) {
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
      {asked.map(({ label, ...input }, i) => (
        <div key={input.name} className="grid gap-1">
          {label && <label htmlFor={id + input.name}>{label}</label>}
          <div className="flex gap-2">
            <Input id={id + input.name} required {...input} />
            {i === asked.length - 1 && <Button disabled={isBusy}>{action}</Button>}
          </div>
        </div>
      ))}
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
  label,
  note,
  action,
  cancel,
  isOpen,
  onOpen,
  children,
}: {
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
