-- Sample data. Dates are relative to the day this is run, in the lodge's timezone.
-- Safe to run again: existing units and sample bookings are left as they are.
-- The sample bookings are fake; in production, run only the two units inserts.
begin;

-- Map: Poolside is columns 0-1, Garden Wing is columns 4-5. Columns 2-3 are
-- left free for landmarks, with the hall below them, between the two wings.
insert into public.units
  (code, name, unit_type, category, wing_or_zone, grid_x, grid_y, max_guests, price_per_night_or_slot, amenities)
values
  ('R101', 'Room 101', 'room', 'Standard',  'Poolside',    0, 0, 2,  650, '["Wi-Fi", "Fan", "Shower"]'),
  ('R102', 'Room 102', 'room', 'Standard',  'Poolside',    1, 0, 2,  650, '["Wi-Fi", "Fan", "Shower"]'),
  ('R103', 'Room 103', 'room', 'Deluxe',    'Poolside',    0, 1, 2,  950, '["Wi-Fi", "Air conditioning", "TV", "Pool view"]'),
  ('R104', 'Room 104', 'room', 'Deluxe',    'Poolside',    1, 1, 2,  950, '["Wi-Fi", "Air conditioning", "TV", "Pool view"]'),
  ('R105', 'Room 105', 'room', 'Deluxe',    'Poolside',    0, 2, 3, 1050, '["Wi-Fi", "Air conditioning", "TV", "Pool view", "Extra bed"]'),
  ('R106', 'Room 106', 'room', 'Executive', 'Poolside',    1, 2, 4, 1500, '["Wi-Fi", "Air conditioning", "TV", "Pool view", "Mini fridge", "Lounge area"]'),
  ('R107', 'Room 107', 'room', 'Executive', 'Poolside',    0, 3, 4, 1500, '["Wi-Fi", "Air conditioning", "TV", "Pool view", "Mini fridge", "Lounge area"]'),
  ('R108', 'Room 108', 'room', 'Standard',  'Garden Wing', 4, 0, 2,  600, '["Wi-Fi", "Fan", "Shower"]'),
  ('R109', 'Room 109', 'room', 'Standard',  'Garden Wing', 5, 0, 2,  600, '["Wi-Fi", "Fan", "Shower"]'),
  ('R110', 'Room 110', 'room', 'Standard',  'Garden Wing', 4, 1, 2,  600, '["Wi-Fi", "Fan", "Shower"]'),
  ('R111', 'Room 111', 'room', 'Standard',  'Garden Wing', 5, 1, 3,  700, '["Wi-Fi", "Fan", "Shower", "Extra bed"]'),
  ('R112', 'Room 112', 'room', 'Deluxe',    'Garden Wing', 4, 2, 2,  900, '["Wi-Fi", "Air conditioning", "TV", "Garden view"]'),
  ('R113', 'Room 113', 'room', 'Deluxe',    'Garden Wing', 5, 2, 2,  900, '["Wi-Fi", "Air conditioning", "TV", "Garden view"]'),
  ('R114', 'Room 114', 'room', 'Executive', 'Garden Wing', 4, 3, 4, 1400, '["Wi-Fi", "Air conditioning", "TV", "Garden view", "Mini fridge", "Lounge area"]')
on conflict (code) do nothing;

-- For the hall, price_per_night_or_slot is the full-day price.
insert into public.units
  (code, name, unit_type, category, wing_or_zone, grid_x, grid_y, max_guests, price_per_night_or_slot, half_day_price, amenities)
values
  ('HALL-1', 'Events Hall', 'hall', 'Events Hall', 'Main Building', 2, 4, 150, 5000, 3000, '["Stage", "PA system", "Projector", "Tables and chairs", "Kitchen access"]')
on conflict (code) do nothing;

with today as (
  select (now() at time zone 'Africa/Lusaka')::date as d
)
insert into public.bookings
  (id, guest_name, guest_phone, guest_email, status, check_in, check_out, total_amount, payment_reference, source)
select v.id::uuid, v.guest_name, v.guest_phone, v.guest_email, v.status::public.booking_status,
       (today.d + v.start_day + v.start_time::time) at time zone 'Africa/Lusaka',
       (today.d + v.end_day + v.end_time::time) at time zone 'Africa/Lusaka',
       v.total_amount, v.payment_reference, v.source::public.booking_source
from today
cross join (values
  -- In house now: R103 and R104, 3 nights
  ('00000000-0000-4000-8000-000000000001', 'Sample Guest One', '+260 000 000 001', 'guest1@example.com',
   'confirmed', -1, '14:00', 2, '10:00', 5700, 'SAMPLE-001', 'online'),
  -- Arriving in 3 days: R110, 2 nights
  ('00000000-0000-4000-8000-000000000002', 'Sample Guest Two', '+260 000 000 002', 'guest2@example.com',
   'confirmed', 3, '14:00', 5, '10:00', 1200, 'SAMPLE-002', 'phone'),
  -- Full-day hall event in 4 days
  ('00000000-0000-4000-8000-000000000003', 'Sample Event Host', '+260 000 000 003', 'guest3@example.com',
   'confirmed', 4, '08:00', 4, '22:00', 5000, 'SAMPLE-003', 'walk_in'),
  -- Out of order: R112 for a week
  ('00000000-0000-4000-8000-000000000004', 'Maintenance: plumbing repair', null, null,
   'maintenance_block', 0, '00:00', 7, '00:00', 0, null, 'walk_in')
) as v (id, guest_name, guest_phone, guest_email, status, start_day, start_time, end_day, end_time,
        total_amount, payment_reference, source)
on conflict (id) do nothing;

insert into public.booking_items (id, booking_id, unit_id)
select v.id::uuid, v.booking_id::uuid, u.id
from (values
  ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-8000-000000000001', 'R103'),
  ('00000000-0000-4000-9000-000000000002', '00000000-0000-4000-8000-000000000001', 'R104'),
  ('00000000-0000-4000-9000-000000000003', '00000000-0000-4000-8000-000000000002', 'R110'),
  ('00000000-0000-4000-9000-000000000004', '00000000-0000-4000-8000-000000000003', 'HALL-1'),
  ('00000000-0000-4000-9000-000000000005', '00000000-0000-4000-8000-000000000004', 'R112')
) as v (id, booking_id, unit_code)
join public.units u on u.code = v.unit_code
where not exists (select 1 from public.booking_items i where i.id = v.id::uuid);

commit;
