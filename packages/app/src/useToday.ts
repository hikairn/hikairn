import { useEffect, useState } from "react";
import { dateToday } from "./data/snow.ts";

/** How often the date is looked at, in milliseconds. */
const EVERY = 60_000;

/** Today, as a date. It changes while the app stays open. */
export function useToday() {
  const [today, setToday] = useState(dateToday);
  useEffect(() => {
    const timer = setInterval(() => setToday(dateToday()), EVERY);
    return () => clearInterval(timer);
  }, []);
  return today;
}
