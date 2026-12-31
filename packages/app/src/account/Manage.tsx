import { useReverification, useUser } from "@clerk/react";
import { isClerkAPIResponseError, isReverificationCancelledError } from "@clerk/react/errors";
import { use, useState } from "react";
import { useI18n } from "../i18n.ts";
import { accountOf, changeAccount, forgetAccount, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Face } from "../ui/face.tsx";
import { Field } from "../ui/field.tsx";
import { FileButton } from "../ui/file-button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Switch } from "../ui/switch.tsx";
import { ask, askWith } from "./ask.ts";
import { Entry, Form } from "./Form.tsx";
import { Profile } from "./Profile.tsx";
import { textsOf } from "./texts.ts";

type Work = () => Promise<unknown>;

/** Does something of the account, and gives what to tell when it does not work. */
function useTry() {
  const { locale, t } = useI18n();
  const texts = use(textsOf(locale)).unstable__errors as Record<string, string | undefined>;
  return async (work: Work): Promise<string | undefined> => {
    try {
      await work();
    } catch (error) {
      // The user closed the window that asks again who they are.
      if (isReverificationCancelledError(error)) return undefined;
      if (!isClerkAPIResponseError(error)) return t.accountFailed;
      const [{ code, meta, longMessage }] = error.errors;
      return texts[code] ?? texts[`${code}__${meta?.paramName}`] ?? longMessage ?? t.accountFailed;
    }
  };
}

/**
 * All that the user can change about their account. Clerk asks them again who they are before what
 * could take it away from them.
 */
export function Manage() {
  const { t } = useI18n();
  const { user } = useUser();
  const account = useStore(accountOf);
  const tryTo = useTry();
  const [message, setMessage] = useState<string>();
  const tell = async (work: Work) => {
    setMessage(undefined);
    setMessage(await tryTo(work));
  };

  const sendHeart = (heart: boolean) => {
    if (heart && !confirm(t.heartAgree)) return;
    tell(async () => {
      await ask("PUT", "/me", { heart });
      const { saved } = await import("../data/database.ts");
      // All of them go again, with their heart rate or without it.
      await saved.toCollection().modify({ sent: false, changed: Date.now() });
      changeAccount({ heart });
    });
  };
  const erase = useReverification(async () => {
    // Clerk goes first, as it may refuse. The session is still good for our server a moment later.
    const session = await window.Clerk?.session?.getToken({ skipCache: true });
    await user!.delete();
    await askWith(session, "DELETE", "/me");
    forgetAccount();
  });

  if (!user || !account) return null;
  return (
    <div className="grid gap-6">
      <div className="flex items-center gap-3">
        <Face picture={account.picture} className="size-14" />
        <FileButton
          variant="outline"
          size="small"
          accept="image/png,image/jpeg,image/webp"
          onFile={(file) => tell(() => user.setProfileImage({ file }))}
        >
          {t.changePicture}
        </FileButton>
      </div>
      <Profile account={account} />
      <Email />
      <Password />
      <Field
        label={t.sendHeart}
        note={t.sendHeartUse}
        chosen={
          <Switch aria-label={t.sendHeart} checked={account.heart} onCheckedChange={sendHeart} />
        }
      />
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="link" className="min-h-0 justify-self-start p-0">
            {t.leave}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="grid w-72 gap-3">
          <p>{t.leaveUse}</p>
          <Button onClick={() => tell(erase)}>{t.leave}</Button>
        </PopoverContent>
      </Popover>
      <p role="status" className="caption empty:hidden">
        {message}
      </p>
    </div>
  );
}

type Address = NonNullable<NonNullable<ReturnType<typeof useUser>["user"]>["primaryEmailAddress"]>;

/** The address that the user signs in with. A code tells that the new one is theirs. */
function Email() {
  const { t } = useI18n();
  const user = useUser().user!;
  const tryTo = useTry();
  const [isOpen, setOpen] = useState(false);
  const [asked, setAsked] = useState<Address>();
  const add = useReverification((email: string) => user.createEmailAddress({ email }));
  const replace = useReverification(async (next: Address) => {
    const before = user.primaryEmailAddress;
    await user.update({ primaryEmailAddressId: next.id });
    await before?.destroy();
  });
  const open = (open: boolean) => {
    // One that was never proved must not stay in the account.
    if (asked) tryTo(() => asked.destroy());
    setAsked(undefined);
    setOpen(open);
  };
  return (
    <Entry
      label={t.email}
      note={user.primaryEmailAddress?.emailAddress}
      action={t.change}
      cancel={t.cancel}
      isOpen={isOpen}
      onOpen={open}
    >
      {asked ? (
        <Form
          key="code"
          asked={[
            { name: "code", label: t.code, inputMode: "numeric", autoComplete: "one-time-code" },
          ]}
          note={t.codeSent(asked.emailAddress)}
          action={t.keep}
          onSend={({ code }) =>
            tryTo(async () => {
              if (asked.verification.status !== "verified")
                await asked.attemptVerification({ code: code.trim() });
              await replace(asked);
              setAsked(undefined);
              setOpen(false);
            })
          }
        />
      ) : (
        <Form
          key="email"
          asked={[{ name: "email", label: t.newEmail, type: "email", autoComplete: "email" }]}
          action={t.sendCode}
          onSend={({ email }) =>
            tryTo(async () => {
              const next = await add(email.trim());
              await next.prepareVerification({ strategy: "email_code" });
              setAsked(next);
            })
          }
        />
      )}
    </Entry>
  );
}

function Password() {
  const { t } = useI18n();
  const user = useUser().user!;
  const tryTo = useTry();
  const [isOpen, setOpen] = useState(false);
  const { passwordEnabled } = user;
  const update = useReverification((given: { currentPassword?: string; newPassword: string }) =>
    user.updatePassword({ ...given, signOutOfOtherSessions: true }),
  );
  return (
    <Entry
      label={t.password}
      note={passwordEnabled ? t.passwordUse : t.noPassword}
      action={passwordEnabled ? t.change : t.choose}
      cancel={t.cancel}
      isOpen={isOpen}
      onOpen={setOpen}
    >
      <Form
        asked={[
          ...(passwordEnabled
            ? [
                {
                  name: "currentPassword",
                  label: t.currentPassword,
                  type: "password",
                  autoComplete: "current-password",
                },
              ]
            : []),
          {
            name: "newPassword",
            label: t.newPassword,
            type: "password",
            autoComplete: "new-password",
            minLength: 8,
          },
        ]}
        action={t.keep}
        onSend={({ currentPassword, newPassword }) =>
          tryTo(async () => {
            await update({ newPassword, ...(passwordEnabled && { currentPassword }) });
            setOpen(false);
          })
        }
      />
    </Entry>
  );
}
