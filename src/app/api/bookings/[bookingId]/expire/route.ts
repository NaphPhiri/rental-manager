import { z } from "zod";
import { errorResponse } from "@/lib/booking-errors";
import { expireHold } from "@/lib/bookings";

export async function POST(
  _request: Request,
  { params }: RouteContext<"/api/bookings/[bookingId]/expire">,
) {
  try {
    const { bookingId } = await params;
    const booking = await expireHold(z.guid().parse(bookingId));
    return Response.json({ status: booking.status, holdExpiresAt: booking.hold_expires_at });
  } catch (error) {
    return errorResponse(error);
  }
}
