/** Lodge-wide settings. Change them here, not in individual components. */
export const LODGE = {
  name: "Lodge & Events Hall",
  /** Dates picked by guests are interpreted in this timezone. */
  timeZone: "Africa/Lusaka",
  currency: "ZMW",
  locale: "en-ZM",
  checkInTime: "14:00",
  checkOutTime: "10:00",
  holdMinutes: 15,
  maxNights: 30,
  /** Only the hall is sold by session. The two half days must not overlap. */
  hallSessions: {
    full_day: { label: "Full day", start: "08:00", end: "22:00" },
    morning: { label: "Morning", start: "08:00", end: "14:00" },
    evening: { label: "Evening", start: "15:00", end: "22:00" },
  },
} as const;

const moneyFormat = new Intl.NumberFormat(LODGE.locale, {
  style: "currency",
  currency: LODGE.currency,
});

export function formatMoney(amount: number): string {
  return moneyFormat.format(amount);
}
