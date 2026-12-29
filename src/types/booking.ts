import type { UnitRow } from "@/types/database";

/** What the visual map shows for a unit over the chosen dates. */
export type UnitMapState = "available" | "selected" | "held" | "booked";

/** `state` is null when no dates were given for this type of unit. */
export type UnitAvailability = UnitRow & { state: Exclude<UnitMapState, "selected"> | null };

export type BookingMode = "rooms" | "hall";
