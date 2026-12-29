import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/booking-errors";
import { availabilityQuery } from "@/lib/booking-schemas";
import { getAvailability } from "@/lib/bookings";

/** GET ?checkIn=&checkOut= for rooms, ?hallDate=&session= for the hall, or all four. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const query = availabilityQuery.parse({
      rooms:
        params.has("checkIn") || params.has("checkOut")
          ? { checkIn: params.get("checkIn"), checkOut: params.get("checkOut") }
          : undefined,
      hall:
        params.has("hallDate") || params.has("session")
          ? { date: params.get("hallDate"), session: params.get("session") }
          : undefined,
    });
    return Response.json({ units: await getAvailability(query) });
  } catch (error) {
    return errorResponse(error);
  }
}
