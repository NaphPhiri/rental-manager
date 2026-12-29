import "server-only";
import { mockPaymentAdapter } from "@/lib/payments/mock";

export type PaymentRequest = {
  bookingId: string;
  amount: number;
  currency: string;
  customerPhone: string | null;
  customerEmail: string | null;
};

/** A payment the gateway says succeeded. */
export type PaymentEvent = {
  bookingId: string;
  reference: string;
  amount: number;
  currency: string;
};

/** Implement this for each mobile money or card gateway. */
export interface PaymentAdapter {
  /** `redirectUrl` is null when the guest approves the payment on their phone. */
  startPayment(request: PaymentRequest): Promise<{ reference: string; redirectUrl: string | null }>;
  /**
   * Must verify the gateway's signature and throw a BookingError if it is wrong.
   * Returns null for genuine events that are not successful payments.
   */
  parseWebhook(request: Request): Promise<PaymentEvent | null>;
}

/** The one place to swap in a real gateway. */
export function getPaymentAdapter(): PaymentAdapter {
  return mockPaymentAdapter;
}
