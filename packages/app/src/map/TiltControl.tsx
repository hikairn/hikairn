import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";

/** Goes from the view straight from above, where nothing tilts the map, to the tilted one and back. It names the view that it leads to. */
export function TiltControl() {
  const { t } = useI18n();
  const flat = useStore((state) => state.flat);
  const label = flat ? t.tilted : t.fromAbove;
  return (
    <button type="button" className="text-sm font-semibold" aria-label={label} title={label} onClick={() => useStore.setState({ flat: !flat })}>
      {flat ? "3D" : "2D"}
    </button>
  );
}
