import "server-only";
import { z } from "zod";
import { BookingError } from "@/lib/booking-errors";
import type { PaymentAdapter } from "@/lib/payments/adapter";

const mockEvent = z.object({
  bookingId: z.guid(),
  reference: z.string().min(1).max(200),
  amount: z.number().nonnegative(),
  currency: z.string(),
});

/** Its webhook has no signature, so it must stay off wherever bookings are real. */
function assertMockAllowed() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_MOCK_PAYMENTS !== "true") {
    throw new BookingError(403, "PAYMENTS_UNAVAILABLE", "Online payment is not available yet.");
  }
}

export const mockPaymentAdapter: PaymentAdapter = {
  async startPayment({ bookingId }) {
    assertMockAllowed();
    return { reference: `MOCK-${bookingId}`, redirectUrl: null };
  },
  async parseWebhook(request) {
    assertMockAllowed();
    return mockEvent.parse(await request.json());
  },
};
