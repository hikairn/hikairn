import { cn } from "cn";
import { UserRound } from "lucide-react";
import { useState } from "react";

/** The picture of someone, or a drawing without one or without a network. */
export function Face({ picture, className }: { picture: string; className?: string }) {
  const [missing, setMissing] = useState("");
  if (!picture || picture === missing) return <UserRound className={cn("shrink-0", className)} />;
  return (
    <img
      src={picture}
      alt=""
      className={cn("shrink-0 rounded-full object-cover", className)}
      onError={() => setMissing(picture)}
    />
  );
}
