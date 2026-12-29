import { z } from "zod";
import { LODGE } from "@/lib/config";
import { hallPeriod, lodgeToday, nightsBetween, type HallSession } from "@/lib/dates";

const sessionNames = Object.keys(LODGE.hallSessions) as [HallSession, ...HallSession[]];

const notPast = z.iso.date().refine((date) => date >= lodgeToday(), "That date has passed.");

/** Rooms are booked by date only, so a half-day room booking cannot be expressed. */
const roomDates = z
  .object({ checkIn: notPast, checkOut: z.iso.date() })
  .refine(({ checkIn, checkOut }) => checkOut > checkIn, "Check-out must be after check-in.")
  .refine(
    ({ checkIn, checkOut }) => nightsBetween(checkIn, checkOut) <= LODGE.maxNights,
    `Stays are limited to ${LODGE.maxNights} nights.`,
  );

const hallSlot = z
  .object({ date: notPast, session: z.enum(sessionNames) })
  .refine(
    ({ date, session }) => hallPeriod(date, session).end > new Date(),
    "That session has already finished.",
  );

export const availabilityQuery = z
  .object({ rooms: roomDates.optional(), hall: hallSlot.optional() })
  .refine(({ rooms, hall }) => rooms || hall, "Choose room dates or a hall session.");

export type AvailabilityQuery = z.infer<typeof availabilityQuery>;

export const createHoldBody = z
  .object({
    rooms: roomDates
      .and(
        z.object({
          unitIds: z
            .array(z.guid())
            .min(1, "Choose at least one room.")
            .max(50)
            .refine((ids) => new Set(ids).size === ids.length, "A room is listed twice."),
        }),
      )
      .optional(),
    hall: hallSlot.and(z.object({ unitId: z.guid() })).optional(),
  })
  .refine(({ rooms, hall }) => rooms || hall, "Choose at least one room or the hall.");

export type CreateHoldInput = z.infer<typeof createHoldBody>;
