import { errorResponse } from "@/lib/booking-errors";
import { createHoldBody } from "@/lib/booking-schemas";
import { createHold } from "@/lib/bookings";

/** Holds the chosen rooms and/or hall while the guest checks out. */
export async function POST(request: Request) {
  try {
    const booking = await createHold(createHoldBody.parse(await request.json()));
    return Response.json(
      {
        bookingId: booking.id,
        holdExpiresAt: booking.hold_expires_at,
        totalAmount: booking.total_amount,
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
