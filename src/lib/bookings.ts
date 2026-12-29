import "server-only";
import type { AvailabilityQuery, CreateHoldInput } from "@/lib/booking-schemas";
import { BookingError } from "@/lib/booking-errors";
import { LODGE } from "@/lib/config";
import { hallPeriod, nightsBetween, roomPeriod, type Period } from "@/lib/dates";
import type { PaymentEvent } from "@/lib/payments/adapter";
import { createServiceClient } from "@/lib/supabase/service";
import type { UnitAvailability } from "@/types/booking";
import type { BookingStatus, UnitRow } from "@/types/database";

/** Releases every hold that has run out, not only one booking's. */
async function releaseStaleHolds() {
  const { error } = await createServiceClient().rpc("expire_stale_holds");
  if (error) throw error;
}

/** Maps each locked unit to how it is locked during the period. */
async function findLocks(period: Period): Promise<Map<string, "held" | "booked">> {
  const { data, error } = await createServiceClient()
    .from("booking_items")
    .select("unit_id, bookings(status)")
    .eq("is_active_lock", true)
    .overlaps("stay_range", `[${period.start.toISOString()},${period.end.toISOString()})`);
  if (error) throw error;

  const locks = new Map<string, "held" | "booked">();
  for (const { unit_id, bookings } of data) {
    const isHold = bookings.status === "held" || bookings.status === "pending_payment";
    // A unit can have several bookings in the period; a firm one wins.
    if (!isHold) locks.set(unit_id, "booked");
    else if (!locks.has(unit_id)) locks.set(unit_id, "held");
  }
  return locks;
}

/** Every active unit, with its state for the chosen dates (null if none were given for its type). */
export async function getAvailability(query: AvailabilityQuery): Promise<UnitAvailability[]> {
  await releaseStaleHolds();
  const [units, roomLocks, hallLocks] = await Promise.all([
    createServiceClient().from("units").select("*").eq("is_active", true).order("code"),
    query.rooms && findLocks(roomPeriod(query.rooms.checkIn, query.rooms.checkOut)),
    query.hall && findLocks(hallPeriod(query.hall.date, query.hall.session)),
  ]);
  if (units.error) throw units.error;

  return units.data.map((unit) => {
    const locks = unit.unit_type === "hall" ? hallLocks : roomLocks;
    return { ...unit, state: locks ? (locks.get(unit.id) ?? "available") : null };
  });
}

function hallPrice(hall: UnitRow, session: string): number {
  if (session === "full_day") return hall.price_per_night_or_slot;
  if (hall.half_day_price === null) {
    throw new BookingError(400, "HALF_DAY_NOT_OFFERED", "The hall is only available for full days.");
  }
  return hall.half_day_price;
}

/** Holds the chosen units. Prices come from the database, never from the browser. */
export async function createHold({ rooms, hall }: CreateHoldInput) {
  const db = createServiceClient();
  const requestedIds = [...(rooms?.unitIds ?? []), ...(hall ? [hall.unitId] : [])];
  const { data: units, error } = await db
    .from("units")
    .select("*")
    .in("id", requestedIds)
    .eq("is_active", true);
  if (error) throw error;

  const findUnit = (id: string, type: UnitRow["unit_type"]): UnitRow => {
    const unit = units.find((u) => u.id === id.toLowerCase() && u.unit_type === type);
    if (!unit) {
      throw new BookingError(400, "UNIT_NOT_BOOKABLE", `That ${type} is not available for booking.`);
    }
    return unit;
  };

  const items: { unit_id: string; starts_at: string; ends_at: string }[] = [];
  let totalCents = 0;
  const addItem = (unit: UnitRow, period: Period, price: number) => {
    items.push({
      unit_id: unit.id,
      starts_at: period.start.toISOString(),
      ends_at: period.end.toISOString(),
    });
    totalCents += Math.round(price * 100);
  };

  if (rooms) {
    const period = roomPeriod(rooms.checkIn, rooms.checkOut);
    const nights = nightsBetween(rooms.checkIn, rooms.checkOut);
    for (const id of rooms.unitIds) {
      const room = findUnit(id, "room");
      addItem(room, period, room.price_per_night_or_slot * nights);
    }
  }
  if (hall) {
    const unit = findUnit(hall.unitId, "hall");
    addItem(unit, hallPeriod(hall.date, hall.session), hallPrice(unit, hall.session));
  }

  const { data: booking, error: createError } = await db.rpc("create_booking", {
    p_items: items,
    p_total_amount: totalCents / 100,
    p_hold_minutes: LODGE.holdMinutes,
  });
  if (createError) throw createError;
  return booking;
}

/**
 * Called when a checkout timer reaches zero. The database clock decides, so a
 * browser with a fast clock gets back "held" and should try again shortly.
 */
export async function expireHold(
  bookingId: string,
): Promise<{ status: BookingStatus; hold_expires_at: string | null }> {
  await releaseStaleHolds();
  const { data, error } = await createServiceClient()
    .from("bookings")
    .select("status, hold_expires_at")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new BookingError(404, "BOOKING_NOT_FOUND", "We could not find that booking.");
  return data;
}

/** Safe to call twice for one payment, because gateways repeat their webhooks. */
export async function confirmPayment({ bookingId, reference, amount, currency }: PaymentEvent) {
  const db = createServiceClient();
  const { data: booking, error } = await db
    .from("bookings")
    .select("status, total_amount, payment_reference")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw error;
  if (!booking) throw new BookingError(404, "BOOKING_NOT_FOUND", "We could not find that booking.");
  if (booking.status === "confirmed" && booking.payment_reference === reference) return;
  if (currency !== LODGE.currency || amount < booking.total_amount) {
    throw new BookingError(400, "PAYMENT_MISMATCH", "The payment does not cover this booking.");
  }

  // Expired bookings are included: a payment that lands late still goes through
  // if the rooms are free. If not, the database refuses with 23P01.
  const { data: updated, error: updateError } = await db
    .from("bookings")
    .update({ status: "confirmed", payment_reference: reference, hold_expires_at: null })
    .eq("id", bookingId)
    .in("status", ["held", "pending_payment", "expired"])
    .select("id");
  if (updateError) throw updateError;
  if (updated.length > 0) return;

  // Nothing changed. Either the same webhook got here first, or it cannot be paid.
  const { data: latest, error: latestError } = await db
    .from("bookings")
    .select("status, payment_reference")
    .eq("id", bookingId)
    .maybeSingle();
  if (latestError) throw latestError;
  if (latest?.status === "confirmed" && latest.payment_reference === reference) return;
  throw new BookingError(409, "BOOKING_NOT_PAYABLE", "This booking can no longer be paid for.");
}
