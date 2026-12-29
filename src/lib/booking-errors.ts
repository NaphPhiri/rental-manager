import { z } from "zod";

/** PostgreSQL `exclusion_violation`: the unit is already locked for an overlapping period. */
export const PG_EXCLUSION_VIOLATION = "23P01";

export const UNIT_TAKEN_MESSAGE =
  "This room was just selected by another guest. Please pick another room.";

/** An expected failure whose message is safe to show to the guest. */
export class BookingError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

export function isDoubleBookingError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === PG_EXCLUSION_VIOLATION
  );
}

export type ApiError = { status: number; code: string; message: string };

/** Turns any error into something safe to send to the browser. */
export function toApiError(error: unknown): ApiError {
  if (isDoubleBookingError(error)) {
    return { status: 409, code: "UNIT_TAKEN", message: UNIT_TAKEN_MESSAGE };
  }
  if (error instanceof BookingError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (error instanceof z.ZodError) {
    return { status: 400, code: "INVALID_REQUEST", message: error.issues[0].message };
  }
  if (error instanceof SyntaxError) {
    return { status: 400, code: "INVALID_REQUEST", message: "The request was not valid JSON." };
  }
  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Please try again.",
  };
}

/** Response for a failed API route: `{ error: { code, message } }`. */
export function errorResponse(error: unknown): Response {
  const { status, code, message } = toApiError(error);
  if (status === 500) console.error(error);
  return Response.json({ error: { code, message } }, { status });
}
