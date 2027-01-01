import { Heart } from "lucide-react";
import type { ComponentProps } from "react";
import { useI18n } from "../i18n.ts";
import { IconButton } from "../ui/button.tsx";
import { useBriefly } from "../useBriefly.ts";

/** Keeps a hike among those of the user, or removes it. */
export function HeartButton({
  liked,
  onClick,
  ...props
}: Omit<ComponentProps<typeof IconButton>, "label"> & { liked: boolean }) {
  const { t } = useI18n();
  const [kept, tell] = useBriefly();
  return (
    <IconButton
      label={liked ? t.unsave : t.save}
      aria-pressed={liked}
      done={liked && kept}
      onClick={(event) => {
        if (!liked) tell();
        onClick?.(event);
      }}
      {...props}
    >
      <Heart className={liked ? "fill-current" : undefined} />
    </IconButton>
  );
}
