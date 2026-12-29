import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Input } from "../ui/input.tsx";

/** The weight that the energy is worked out for. */
export function Weight() {
  const { t } = useI18n();
  const weight = useStore((state) => state.weight);
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      {t.weight}
      <Input
        type="number" inputMode="numeric" min={30} max={200} className="h-8 w-18 text-foreground" defaultValue={weight}
        onChange={({ target }) => { if (target.value && target.validity.valid) useStore.setState({ weight: target.valueAsNumber }); }}
      />
    </label>
  );
}
