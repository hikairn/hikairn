import { useReverification, useUser } from "@clerk/react";
import { isClerkAPIResponseError, isReverificationCancelledError } from "@clerk/react/errors";
import { insist } from "@hikairn/engine";
import { useLiveQuery } from "dexie-react-hooks";
import { Camera } from "lucide-react";
import { type ReactNode, use, useEffect, useState } from "react";
import { countWaiting, release, sendAgain, sync } from "../data/sync.ts";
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
import { textsOf } from "./texts.ts";

/** How long a session stays good for our server once Clerk ended it, in milliseconds. */
const SESSION = 50_000;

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
  // Without a network, or when the account is full.
  const waiting = useLiveQuery(() => countWaiting(account?.id ?? ""), [account?.id]);
  const tryTo = useTry();
  const [message, setMessage] = useState<string>();
  const tell = async (work: Work) => {
    setMessage(undefined);
    setMessage(await tryTo(work));
  };

  const sendHeart = (heart: boolean) => {
    if (heart && !confirm(t.heartAgree)) return;
    tell(async () => {
      // What only the server has must come first, to go back without it.
      if (!heart) changeAccount({ version: await sync(ask, account!.id, account!.version, true) });
      await ask("PUT", "/me", { heart });
      // With their heart rate, or without it.
      await sendAgain(account!.id);
      changeAccount({ heart });
    });
  };
  const erase = useReverification(async () => {
    // Clerk goes first, as it may refuse. The session is still good for our server a moment later.
    const session = await window.Clerk?.session?.getToken({ skipCache: true });
    await user!.delete();
    const end = Date.now() + SESSION;
    const erased = await insist(
      () => askWith(session, "DELETE", "/me"),
      () => Date.now() < end,
    );
    await release(account!.id);
    forgetAccount();
    if (!erased) useStore.setState({ notice: "eraseFailed" });
  });

  if (!user || !account) return null;
  return (
    <div className="grid gap-4">
      <Name picture={<Picture onFile={(file) => tell(() => user.setProfileImage({ file }))} />} />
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
        {message ?? (!!waiting && t.waiting(waiting))}
      </p>
    </div>
  );
}

type Address = NonNullable<NonNullable<ReturnType<typeof useUser>["user"]>["primaryEmailAddress"]>;

/** The picture of the user, which changes when it is touched. */
function Picture({ onFile }: { onFile: (file: File) => void }) {
  const { t } = useI18n();
  const picture = useStore((state) => accountOf(state)?.picture) ?? "";
  return (
    <FileButton
      title={t.changePicture}
      variant="ghost"
      className="group relative size-14 rounded-full p-0"
      accept="image/png,image/jpeg,image/webp"
      onFile={onFile}
    >
      <Face picture={picture} className="size-full" />
      <span className="sr-only">{t.changePicture}</span>
      {/* A finger cannot point at it first, so the sign stays there in a corner. */}
      <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:inset-auto pointer-coarse:right-0 pointer-coarse:bottom-0 pointer-coarse:size-6 pointer-coarse:border pointer-coarse:bg-background pointer-coarse:text-foreground pointer-coarse:opacity-100">
        <Camera className="size-6 pointer-coarse:size-4" />
      </span>
    </FileButton>
  );
}

function Name({ picture }: { picture: ReactNode }) {
  const { t } = useI18n();
  const user = useUser().user!;
  const tryTo = useTry();
  const [isOpen, setOpen] = useState(false);
  const { firstName, lastName, fullName } = user;
  return (
    <Entry
      picture={picture}
      label={fullName || t.noName}
      action={t.change}
      cancel={t.cancel}
      isOpen={isOpen}
      onOpen={setOpen}
    >
      <Form
        asked={[
          {
            name: "firstName",
            label: t.firstName,
            autoComplete: "given-name",
            defaultValue: firstName ?? "",
            required: false,
          },
          {
            name: "lastName",
            label: t.lastName,
            autoComplete: "family-name",
            defaultValue: lastName ?? "",
            required: false,
          },
        ]}
        action={t.keep}
        onSend={({ firstName, lastName }) =>
          tryTo(async () => {
            await user.update({ firstName: firstName.trim(), lastName: lastName.trim() });
            setOpen(false);
          })
        }
      />
    </Entry>
  );
}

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
  // One that was never proved must not stay in the account, however this ends.
  const drop = (address?: Address) => {
    if (address && address.verification.status !== "verified") address.destroy().catch(() => {});
  };
  useEffect(() => () => drop(asked), [asked]);
  const open = (open: boolean) => {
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
              try {
                await next.prepareVerification({ strategy: "email_code" });
              } catch (error) {
                drop(next);
                throw error;
              }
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
            // What Clerk asks for. The browser tells it in the language of the user.
            minLength: 15,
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
