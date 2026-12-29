/**
 * Hand-written to match supabase/schema.sql, in the shape supabase-js expects.
 * Once a Supabase project is linked this can be replaced by the output of
 * `supabase gen types typescript`.
 */
export type UnitType = "room" | "hall";

export type BookingStatus =
  | "held"
  | "pending_payment"
  | "confirmed"
  | "cancelled"
  | "expired"
  | "maintenance_block";

export type BookingSource = "online" | "walk_in" | "phone";

// Rows are `type` aliases, not interfaces: supabase-js needs them to be
// assignable to Record<string, unknown>.
export type UnitRow = {
  id: string;
  code: string;
  name: string;
  unit_type: UnitType;
  category: string;
  wing_or_zone: string;
  grid_x: number;
  grid_y: number;
  max_guests: number;
  /** Per night for rooms; the full-day price for the hall. */
  price_per_night_or_slot: number;
  /** Hall only. Null means half days are not offered. */
  half_day_price: number | null;
  amenities: string[];
  is_active: boolean;
};

export type BookingRow = {
  id: string;
  guest_name: string | null;
  guest_phone: string | null;
  guest_email: string | null;
  status: BookingStatus;
  check_in: string;
  check_out: string;
  hold_expires_at: string | null;
  total_amount: number;
  payment_reference: string | null;
  source: BookingSource;
  created_at: string;
};

export type BookingItemRow = {
  id: string;
  booking_id: string;
  unit_id: string;
  /** Null when the unit follows the booking's own dates. */
  starts_at: string | null;
  ends_at: string | null;
  /** Postgres range literal, e.g. `["2026-01-01 12:00:00+00","2026-01-02 08:00:00+00")`. */
  stay_range: string;
  is_active_lock: boolean;
};

type UnitDefaults = "id" | "half_day_price" | "amenities" | "is_active";
type BookingDefaults = Exclude<keyof BookingRow, "check_in" | "check_out">;

type UnitInsert = Omit<UnitRow, UnitDefaults> & Partial<Pick<UnitRow, UnitDefaults>>;
type BookingInsert = Omit<BookingRow, BookingDefaults> &
  Partial<Pick<BookingRow, BookingDefaults>>;
/** `stay_range` and `is_active_lock` are omitted: a trigger always derives them from the booking. */
type BookingItemInsert = Pick<BookingItemRow, "booking_id" | "unit_id"> &
  Partial<Pick<BookingItemRow, "id" | "starts_at" | "ends_at">>;

export type Database = {
  public: {
    Tables: {
      units: {
        Row: UnitRow;
        Insert: UnitInsert;
        Update: Partial<UnitInsert>;
        Relationships: [];
      };
      bookings: {
        Row: BookingRow;
        Insert: BookingInsert;
        Update: Partial<BookingInsert>;
        Relationships: [];
      };
      booking_items: {
        Row: BookingItemRow;
        Insert: BookingItemInsert;
        Update: Partial<BookingItemInsert>;
        Relationships: [
          {
            foreignKeyName: "booking_items_booking_id_fkey";
            columns: ["booking_id"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "booking_items_unit_id_fkey";
            columns: ["unit_id"];
            isOneToOne: false;
            referencedRelation: "units";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<never, never>;
    Functions: {
      is_staff: { Args: Record<never, never>; Returns: boolean };
      expire_stale_holds: { Args: Record<never, never>; Returns: number };
      create_booking: {
        Args: {
          p_items: { unit_id: string; starts_at: string; ends_at: string }[];
          p_total_amount: number;
          p_status?: BookingStatus;
          p_source?: BookingSource;
          p_hold_minutes?: number;
          p_guest_name?: string;
          p_guest_phone?: string;
          p_guest_email?: string;
        };
        Returns: BookingRow;
      };
    };
    Enums: {
      unit_type: UnitType;
      booking_status: BookingStatus;
      booking_source: BookingSource;
    };
    CompositeTypes: Record<never, never>;
  };
};
