import { useStore } from "../store.ts";
import { useToday } from "../useToday.ts";

/** Date of the snow that the map shows. A day that is over gives way to the present one. */
export function useSnowDate() {
  const today = useToday();
  const date = useStore((state) => state.snowDate);
  return date && date > today ? date : today;
}
