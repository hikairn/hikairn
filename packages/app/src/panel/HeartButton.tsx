import { Heart } from "lucide-react";
import type { ComponentProps } from "react";
import { useI18n } from "../i18n.ts";
import { IconButton } from "../ui/button.tsx";

/** Keeps a hike among those of the user, or removes it. */
export function HeartButton({
  liked,
  ...props
}: Omit<ComponentProps<typeof IconButton>, "label"> & { liked: boolean }) {
  const { t } = useI18n();
  return (
    <IconButton lively label={liked ? t.unsave : t.save} aria-pressed={liked} {...props}>
      <Heart className={liked ? "fill-current" : undefined} />
    </IconButton>
  );
}
