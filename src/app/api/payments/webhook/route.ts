import { errorResponse } from "@/lib/booking-errors";
import { confirmPayment } from "@/lib/bookings";
import { getPaymentAdapter } from "@/lib/payments/adapter";

export async function POST(request: Request) {
  try {
    const event = await getPaymentAdapter().parseWebhook(request);
    if (event) await confirmPayment(event);
    return Response.json({ received: true });
  } catch (error) {
    return errorResponse(error);
  }
}
