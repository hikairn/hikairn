import { useState } from "react";
import { Handle } from "../data/people.ts";
import { useI18n } from "../i18n.ts";
import { type Account, changeAccount } from "../store.ts";
import { Field } from "../ui/field.tsx";
import { Switch } from "../ui/switch.tsx";
import { ask, Refusal } from "./ask.ts";
import { Entry, Form } from "./Form.tsx";

/** How others see the user, which starts with a name. */
export function Profile({ account }: { account: Account }) {
  const { t } = useI18n();
  const { handle, open, picture } = account;
  const [isNaming, setNaming] = useState(false);
  const [failure, setFailure] = useState<string>();
  /** Gives what to tell when it does not work. */
  const write = async (change: { handle?: string; open?: boolean }) => {
    const profile = { handle: handle ?? "", open, ...change };
    try {
      await ask("PUT", "/me/profile", { ...profile, picture });
      changeAccount(profile);
      return undefined;
    } catch (error) {
      return error instanceof Refusal && error.status === 409 ? t.handleTaken : t.accountFailed;
    }
  };
  const form = (
    <Form
      asked={[
        {
          name: "handle",
          "aria-label": t.handle,
          autoComplete: "off",
          autoCapitalize: "none",
          spellCheck: false,
          maxLength: 20,
          defaultValue: handle ?? "",
        },
      ]}
      note={t.handleUse}
      action={t.keep}
      onSend={async ({ handle }) => {
        const { success, data } = Handle.safeParse(handle.trim().toLowerCase());
        if (!success) return t.handleUse;
        const failure = await write({ handle: data });
        if (!failure) setNaming(false);
        return failure;
      }}
    />
  );
  if (!handle) return <Field label={t.handle}>{form}</Field>;
  return (
    <>
      <Entry
        label={t.handle}
        note={handle}
        action={t.change}
        cancel={t.cancel}
        isOpen={isNaming}
        onOpen={setNaming}
      >
        {form}
      </Entry>
      <Field
        label={t.openProfile}
        note={failure ?? (open ? t.openProfileUse : t.closedProfileUse)}
        chosen={
          <Switch
            aria-label={t.openProfile}
            checked={open}
            onCheckedChange={async (open) => setFailure(await write({ open }))}
          />
        }
      />
    </>
  );
}
