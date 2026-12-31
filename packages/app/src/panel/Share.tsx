import { useLiveQuery } from "dexie-react-hooks";
import { saved } from "../data/database.ts";
import { useI18n } from "../i18n.ts";
import { accountOf, useStore } from "../store.ts";
import { Field } from "../ui/field.tsx";
import { Switch } from "../ui/switch.tsx";

/** Lets others see a hike of the user, once they have a name for them. */
export function Share({ id }: { id: string }) {
  const { t } = useI18n();
  const account = useStore(accountOf);
  const hike = useLiveQuery(() => saved.get(id), [id]);
  if (!account?.handle || !hike) return null;
  return (
    <Field
      label={t.share}
      note={`${account.open ? t.shareAll : t.shareFriends} ${hike.outing ? t.shareHome : ""}`}
      chosen={
        <Switch
          aria-label={t.share}
          checked={!!hike.shared}
          onCheckedChange={(shared) => saved.update(id, { shared })}
        />
      }
    />
  );
}
