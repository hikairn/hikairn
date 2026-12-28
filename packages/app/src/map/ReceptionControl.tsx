import { RECEPTION } from "@rando/engine";
import { Signal } from "lucide-react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";
import { Switch } from "../ui/switch.tsx";
import { receptionColours } from "./style.ts";

/** Shows where a phone should find a network, and what that is worth. */
export function ReceptionControl() {
  const { t } = useI18n();
  const reception = useStore((state) => state.reception);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="relative grid! place-items-center data-[state=open]:bg-primary! data-[state=open]:text-primary-foreground" aria-label={t.reception} title={t.reception}>
          <Signal className="size-5" />
          {reception && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-current" />}
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" className="grid w-72 gap-3" aria-label={t.reception} onInteractOutside={(event) => event.preventDefault()}>
        <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
          {t.reception}
          <Switch checked={reception} onCheckedChange={(value) => useStore.setState({ reception: value })} />
        </label>
        <ul className="grid gap-1 text-sm">
          {t.receptionLevels(RECEPTION.map(({ chance }) => `${chance * 100}`)).map((name, i) => {
            const [red, green, blue, opacity] = receptionColours[i] ?? [0, 0, 0, 0];
            return (
              <li key={name} className="flex items-center gap-2">
                <span className="size-4 rounded-sm border" style={{ background: `rgb(${red} ${green} ${blue} / ${opacity / 255})` }} />{name}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">{t.receptionLimits}</p>
      </PopoverContent>
    </Popover>
  );
}
