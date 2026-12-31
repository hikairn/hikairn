import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";

/**
 * Goes from the view straight from above, where nothing tilts the map, to the tilted one and back.
 * It names the view that shows.
 */
export function TiltControl() {
  const { t } = useI18n();
  const flat = useStore((state) => state.flat);
  const [name, label] = flat ? ["2D", t.fromAbove] : ["3D", t.tilted];
  return (
    <button
      type="button"
      className="text-sm font-semibold"
      aria-label={`${name}, ${label}`}
      title={label}
      onClick={() => useStore.setState({ flat: !flat })}
    >
      {name}
    </button>
  );
}
