import { useEffect, useState } from "react";

/** How long a button shows that something was done, in milliseconds. */
const TOLD = 3000;

/** Something that is true for a moment from when it is told. */
export function useBriefly() {
  const [is, setIs] = useState(false);
  useEffect(() => {
    if (!is) return;
    const timer = setTimeout(() => setIs(false), TOLD);
    return () => clearTimeout(timer);
  }, [is]);
  return [is, () => setIs(true)] as const;
}
