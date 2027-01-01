import { CalendarDays } from "lucide-react";
import { Suspense, useState } from "react";
import { useI18n } from "../i18n.ts";
import { Button } from "./button.tsx";
import { Chevron } from "./chevron.tsx";
import { Calendar } from "./calendar.tsx";
import { Skeleton } from "./skeleton.tsx";

/** A day, which opens its calendar under it. */
export function DateField({
  label,
  day,
  onChange,
}: {
  label: string;
  day: string;
  onChange: (day: string) => void;
}) {
  const { locale, format } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-3">
      <Button
        variant="outline"
        size="small"
        className="justify-start"
        aria-label={`${label}, ${format.whole(day)}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <CalendarDays />
        <span className="mr-auto">{format.whole(day)}</span>
        <Chevron />
      </Button>
      {open && (
        <Suspense fallback={<Skeleton className="h-72" />}>
          <Calendar locale={locale} day={day} onChange={onChange} />
        </Suspense>
      )}
    </div>
  );
}
