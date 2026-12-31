import { cn } from "cn";
import { UserRound } from "lucide-react";
import { useState } from "react";

interface Props {
  picture: string;
  /** Draws no circle without a picture, for a button that has its own shape. */
  bare?: boolean;
  className?: string;
}

/** The picture of someone, or a drawing without one or without a network. */
export function Face({ picture, bare, className }: Props) {
  const [missing, setMissing] = useState("");
  if (picture && picture !== missing)
    return (
      <img
        src={picture}
        alt=""
        className={cn("shrink-0 rounded-full object-cover", className)}
        onError={() => setMissing(picture)}
      />
    );
  if (bare) return <UserRound className={className} />;
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-muted text-muted-foreground",
        className,
      )}
    >
      <UserRound className="size-1/2" />
    </span>
  );
}
