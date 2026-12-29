-- Lodge booking schema. Run once on an empty Supabase project, then run seed.sql.
begin;

create schema if not exists extensions;
-- Lets the exclusion constraint combine "same unit" (=) with "overlapping dates" (&&).
create extension if not exists btree_gist with schema extensions;

create type public.unit_type as enum ('room', 'hall');
create type public.booking_status as enum (
  'held', 'pending_payment', 'confirmed', 'cancelled', 'expired', 'maintenance_block'
);
create type public.booking_source as enum ('online', 'walk_in', 'phone');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  unit_type public.unit_type not null,
  category text not null,
  wing_or_zone text not null,
  grid_x int not null,
  grid_y int not null,
  max_guests int not null check (max_guests > 0),
  price_per_night_or_slot numeric(12, 2) not null check (price_per_night_or_slot >= 0),
  -- Only the hall can be booked for half a day. Null means half days are not offered.
  half_day_price numeric(12, 2) check (half_day_price >= 0),
  amenities jsonb not null default '[]'::jsonb check (jsonb_typeof(amenities) = 'array'),
  is_active boolean not null default true,
  unique (grid_x, grid_y),
  constraint units_half_day_hall_only check (half_day_price is null or unit_type = 'hall')
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  -- Nullable: a hold is created before the guest fills in their details.
  guest_name text,
  guest_phone text,
  guest_email text,
  status public.booking_status not null default 'held',
  check_in timestamptz not null,
  check_out timestamptz not null,
  hold_expires_at timestamptz,
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  payment_reference text,
  source public.booking_source not null default 'online',
  created_at timestamptz not null default now(),
  constraint bookings_dates_in_order check (check_out > check_in),
  constraint bookings_hold_has_expiry check (status <> 'held' or hold_expires_at is not null)
);

create index bookings_dates_idx on public.bookings (check_in, check_out);
create index bookings_hold_expiry_idx on public.bookings (hold_expires_at)
  where status in ('held', 'pending_payment');

create table public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  unit_id uuid not null references public.units (id) on delete restrict,
  -- Set only when this unit's dates differ from the booking's, e.g. a one-day
  -- hall event bundled with a weekend of rooms.
  starts_at timestamptz,
  ends_at timestamptz,
  -- Both columns below are always set by trigger, from the dates above or, when
  -- those are null, from the parent booking.
  stay_range tstzrange not null,
  is_active_lock boolean not null,
  constraint booking_items_own_dates check (
    (starts_at is null and ends_at is null)
    or (starts_at is not null and ends_at is not null and ends_at > starts_at)
  ),
  -- Raises SQLSTATE 23P01 when two active bookings overlap on the same unit.
  constraint booking_items_no_double_booking
    exclude using gist (unit_id with =, stay_range with &&) where (is_active_lock = true)
);

create index booking_items_booking_id_idx on public.booking_items (booking_id);

-- ---------------------------------------------------------------------------
-- Keep booking_items in step with bookings
-- (a generated column cannot read from another table, so triggers do it)
-- ---------------------------------------------------------------------------

create function public.set_booking_item_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Checked here too: building a backwards range below would fail less clearly.
  if (new.starts_at is null) <> (new.ends_at is null) or new.ends_at <= new.starts_at then
    raise check_violation using message = 'Item dates must both be set, with the end after the start';
  end if;

  -- FOR SHARE: a concurrent status or date change must finish first, so the
  -- item can never be saved with an out-of-date lock.
  select tstzrange(coalesce(new.starts_at, b.check_in), coalesce(new.ends_at, b.check_out), '[)'),
         b.status in ('held', 'pending_payment', 'confirmed', 'maintenance_block')
    into new.stay_range, new.is_active_lock
    from public.bookings b
   where b.id = new.booking_id
     for share;

  if not found then
    raise foreign_key_violation using message = 'Booking does not exist or is not accessible';
  end if;
  return new;
end;
$$;

create trigger booking_items_set_lock
  before insert or update on public.booking_items
  for each row execute function public.set_booking_item_lock();

create function public.refresh_booking_item_locks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The trigger above recomputes the values. This runs on every status change,
  -- even held -> confirmed, so Realtime subscribers hear about it.
  update public.booking_items set booking_id = new.id where booking_id = new.id;
  return null;
end;
$$;

create trigger bookings_refresh_item_locks
  after update on public.bookings
  for each row
  when (
    old.status is distinct from new.status
    or old.check_in is distinct from new.check_in
    or old.check_out is distinct from new.check_out
  )
  execute function public.refresh_booking_item_locks();

-- ---------------------------------------------------------------------------
-- Booking functions
-- ---------------------------------------------------------------------------

-- Releases every hold whose time is up. Returns how many were released.
create function public.expire_stale_holds()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  with stale as (
    select id from public.bookings
     where status in ('held', 'pending_payment') and hold_expires_at <= now()
     order by id -- a fixed lock order, so concurrent calls do not deadlock
       for update
  )
  update public.bookings b set status = 'expired' from stale where b.id = stale.id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Creates a booking and all its units, or nothing at all.
-- p_items: [{"unit_id": uuid, "starts_at": timestamptz, "ends_at": timestamptz}, ...]
-- Raises 23P01 if any unit is taken. The caller works out p_total_amount.
create function public.create_booking(
  p_items jsonb,
  p_total_amount numeric,
  p_status public.booking_status default 'held',
  p_source public.booking_source default 'online',
  p_hold_minutes integer default 15,
  p_guest_name text default null,
  p_guest_phone text default null,
  p_guest_email text default null
)
returns public.bookings
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_check_in timestamptz;
  v_check_out timestamptz;
  v_unit_ids uuid[];
begin
  select min(i.starts_at), max(i.ends_at), array_agg(distinct i.unit_id)
    into v_check_in, v_check_out, v_unit_ids
    from jsonb_to_recordset(p_items) as i (unit_id uuid, starts_at timestamptz, ends_at timestamptz);

  -- One booking at a time per unit, so rivals queue here instead of deadlocking.
  perform 1 from public.units u
    where u.id = any (v_unit_ids) order by u.id for no key update;
  if (select count(*) from public.units u where u.id = any (v_unit_ids) and u.is_active)
     is distinct from cardinality(v_unit_ids)::bigint then
    raise exception 'Booking has no units, or includes one that is not bookable';
  end if;

  perform public.expire_stale_holds();

  insert into public.bookings
    (status, source, check_in, check_out, hold_expires_at, total_amount,
     guest_name, guest_phone, guest_email)
  values
    (p_status, p_source, v_check_in, v_check_out,
     case when p_status in ('held', 'pending_payment')
          then now() + make_interval(mins => p_hold_minutes) end,
     p_total_amount, p_guest_name, p_guest_phone, p_guest_email)
  returning * into v_booking;

  insert into public.booking_items (booking_id, unit_id, starts_at, ends_at)
  select v_booking.id, i.unit_id,
         case when i.starts_at <> v_check_in or i.ends_at <> v_check_out then i.starts_at end,
         case when i.starts_at <> v_check_in or i.ends_at <> v_check_out then i.ends_at end
    from jsonb_to_recordset(p_items) as i (unit_id uuid, starts_at timestamptz, ends_at timestamptz)
   order by i.unit_id;

  return v_booking;
end;
$$;

-- Guests reach these only through the server. For signed-in users RLS still
-- applies inside the functions, so only staff can create bookings.
revoke execute on function public.expire_stale_holds() from public, anon;
revoke execute on function public.create_booking(
  jsonb, numeric, public.booking_status, public.booking_source, integer, text, text, text
) from public, anon;
grant execute on function public.expire_stale_holds() to authenticated, service_role;
grant execute on function public.create_booking(
  jsonb, numeric, public.booking_status, public.booking_source, integer, text, text, text
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Access control
--   guests (anon): active units, plus which unit is locked when. No guest
--     details, and no booking_id, because that id opens the checkout page.
--   staff: everything. A user is staff when app_metadata.role = 'staff', which
--     users cannot set on themselves.
--   service_role: used by the server; bypasses RLS.
-- ---------------------------------------------------------------------------

create function public.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'staff', false);
$$;

alter table public.units enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_items enable row level security;

revoke all on public.units, public.bookings, public.booking_items from anon, authenticated;
grant select on public.units to anon;
grant select (id, unit_id, stay_range, is_active_lock) on public.booking_items to anon;
grant select, insert, update, delete
  on public.units, public.bookings, public.booking_items to authenticated;
grant all on public.units, public.bookings, public.booking_items to service_role;

create policy "Anyone can view active units" on public.units
  for select to anon, authenticated using (is_active);

-- Released locks stay visible so that Realtime can announce the release.
create policy "Guests can view current and future locks" on public.booking_items
  for select to anon using (upper(stay_range) > now());

create policy "Staff manage units" on public.units
  for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff manage bookings" on public.bookings
  for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "Staff manage booking items" on public.booking_items
  for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

-- ---------------------------------------------------------------------------
-- Realtime: the map refetches availability when a lock changes
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;
alter publication supabase_realtime add table public.booking_items;

commit;
