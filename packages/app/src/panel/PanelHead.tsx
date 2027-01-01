import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { IconButton } from "../ui/button.tsx";

interface Props {
  title: ReactNode;
  /** What stays in view with it, on a line of its own. */
  below?: ReactNode;
  children?: ReactNode;
  onClose?: () => void;
}

const closeList = () => useStore.setState({ list: null, preview: null });

/**
 * Title of a list or of a hike, which stays in view with what acts on it and what closes it. On a
 * phone on its side, it would leave no room for the rest. On an upright one, the handle over it is
 * its margin.
 */
export function PanelHead({ title, below, children, onClose = closeList }: Props) {
  const { t } = useI18n();
  return (
    <div
      data-head
      className="sticky top-0 z-1 border-b bg-background py-2 pr-2 pl-edge max-md:pt-0 md:phone:static"
    >
      <div className="flex min-h-10 items-center gap-2">
        <h2 className="mr-auto min-w-0 flex-1 font-semibold wrap-anywhere">{title}</h2>
        <div className="flex shrink-0 items-center gap-1">
          {children}
          <IconButton label={t.close} onClick={onClose}>
            <X />
          </IconButton>
        </div>
      </div>
      {below && <div className="pt-1 pr-2 pb-1">{below}</div>}
    </div>
  );
}
