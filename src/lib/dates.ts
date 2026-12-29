import { LODGE } from "@/lib/config";

export type HallSession = keyof typeof LODGE.hallSessions;

/** A period from `start` up to, but not including, `end`. */
export type Period = { start: Date; end: Date };

const offsetFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: LODGE.timeZone,
  timeZoneName: "longOffset",
});
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: LODGE.timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Converts a date and time on the lodge's clock, e.g. ("2026-01-31", "14:00"). */
export function lodgeTime(date: string, time: string): Date {
  const offset = offsetFormat
    .formatToParts(new Date(`${date}T${time}:00Z`))
    .find((part) => part.type === "timeZoneName")!
    .value.replace("GMT", "");
  return new Date(`${date}T${time}:00${offset || "Z"}`);
}

/** The lodge's current date as YYYY-MM-DD. */
export function lodgeToday(): string {
  return dateFormat.format(new Date());
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);
}

export function roomPeriod(checkIn: string, checkOut: string): Period {
  return {
    start: lodgeTime(checkIn, LODGE.checkInTime),
    end: lodgeTime(checkOut, LODGE.checkOutTime),
  };
}

export function hallPeriod(date: string, session: HallSession): Period {
  const { start, end } = LODGE.hallSessions[session];
  return { start: lodgeTime(date, start), end: lodgeTime(date, end) };
}
