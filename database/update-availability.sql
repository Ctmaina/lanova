-- Run this if you ALREADY ran schema.sql. (New installs: it is already at the end of schema.sql.)
-- Lets the site ask "which cars are booked for these dates?" without exposing any customer details.
create or replace function public.taken_cars(p_from date, p_to date) returns setof uuid
language sql security definer stable set search_path = public as $$
  select distinct car_id from bookings
  where kind = 'booking' and status = 'confirmed' and car_id is not null
    and during && daterange(p_from, p_to, '[)')
$$;
grant execute on function public.taken_cars(date, date) to anon, authenticated;
