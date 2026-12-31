import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";

/** Name of what is looked at, which can be changed once it is saved. */
export function Name({ saved, children }: { saved?: string; children: string }) {
  const { t } = useI18n();
  if (!saved) return children;
  return (
    <textarea
      key={saved}
      rows={1}
      className="-ml-1 block w-full resize-none rounded-sm px-1 outline-none field-sizing-content hover:bg-muted focus:bg-muted"
      aria-label={t.name}
      title={t.name}
      defaultValue={children}
      onBlur={({ target }) => useStore.getState().rename(target.value.trim())}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
    />
  );
}
