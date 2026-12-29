import { useState } from "react";
import { addDays, format, startOfMonth, startOfWeek } from "date-fns";
import { ru } from "date-fns/locale/ru";
import { useStudio } from "@/lib/store";
import { selectClass } from "@/components/ui";

function dayKey(date: Date) {
  return format(date, "yyyy-MM-dd");
}

export function DateRangeFilter() {
  const dateFrom = useStudio((state) => state.filters.dateFrom);
  const dateTo = useStudio((state) => state.filters.dateTo);
  const setFilter = useStudio((state) => state.setFilter);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => new Date());
  const [anchor, setAnchor] = useState<string | null>(null);
  const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
  const days = Array.from({ length: 42 }, (_, index) => addDays(start, index));
  const label =
    dateFrom && dateTo
      ? `${format(new Date(`${dateFrom}T00:00:00`), "d MMM", { locale: ru })} – ${format(new Date(`${dateTo}T00:00:00`), "d MMM", { locale: ru })}`
      : "Даты";

  function pick(day: string) {
    if (!anchor) {
      setAnchor(day);
      setFilter("dateFrom", day);
      setFilter("dateTo", day);
      return;
    }
    const [from, to] = anchor <= day ? [anchor, day] : [day, anchor];
    setFilter("dateFrom", from);
    setFilter("dateTo", to);
    setAnchor(null);
    setOpen(false);
  }

  return (
    <div className="shrink-0">
      <button type="button" className={selectClass} onClick={() => setOpen((value) => !value)}>
        {label}
      </button>
      {open && (
        <div className="z-modal fixed inset-0 grid place-items-center p-4">
          <button type="button" aria-label="Закрыть календарь" className="scrim absolute inset-0" onClick={() => setOpen(false)} />
          <div className="relative w-80 rounded-3xl border border-line bg-surface p-4 shadow-soft">
            <div className="mb-3 flex items-center justify-between">
              <button type="button" className="rounded-full px-2 py-1 text-sm" onClick={() => setCursor((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}>
                ‹
              </button>
              <span className="text-sm font-semibold capitalize">{format(cursor, "LLLL yyyy", { locale: ru })}</span>
              <button type="button" className="rounded-full px-2 py-1 text-sm" onClick={() => setCursor((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}>
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
              {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {days.map((day) => {
                const key = dayKey(day);
                const inMonth = day.getMonth() === cursor.getMonth();
                const selected = Boolean(dateFrom && dateTo && key >= dateFrom && key <= dateTo);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pick(key)}
                    className={`h-9 rounded-lg text-sm ${selected ? "bg-black/80 text-white" : "hover:bg-surface-2"} ${inMonth ? "" : "text-muted"}`}
                  >
                    {day.getDate()}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="mt-3 h-9 w-full rounded-full text-sm text-muted"
              onClick={() => {
                setFilter("dateFrom", "");
                setFilter("dateTo", "");
                setAnchor(null);
                setOpen(false);
              }}
            >
              Сбросить
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
