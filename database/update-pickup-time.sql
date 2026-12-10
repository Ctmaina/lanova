-- Run this if you ALREADY ran schema.sql. Adds a pickup time (within opening hours, not in the past).
-- Change 'Australia/Melbourne' and the 08:00 / 18:00 opening hours if the business differs.
alter table public.bookings add column if not exists pickup_time time;
create or replace function public.bookings_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare p numeric; nm text; m text;
begin
  new.status := 'confirmed';
  select price, name, mode into p, nm, m from cars where id = new.car_id and available;
  if p is null then raise exception 'Car not available'; end if;
  new.car_name := nm; new.price := p;
  if new.kind = 'booking' then
    if m <> 'rent' then raise exception 'Car is not for rent'; end if;
    if new.from_date is null or new.to_date is null or new.from_date < (now() at time zone 'Australia/Melbourne')::date
       or new.to_date <= new.from_date or new.to_date - new.from_date > 90 then
      raise exception 'Invalid dates';
    end if;
    -- pickup within opening hours (08:00 to 18:00) and not in the past, in the business time zone
    if new.pickup_time is null or new.pickup_time < time '08:00' or new.pickup_time >= time '18:00' then
      raise exception 'Pickup time must be within opening hours';
    end if;
    if ((new.from_date + new.pickup_time) at time zone 'Australia/Melbourne') < now() - interval '30 minutes' then
      raise exception 'Pickup time has already passed';
    end if;
    new.days := new.to_date - new.from_date;
    new.total := p * new.days;
    new.during := daterange(new.from_date, new.to_date, '[)');
  end if;
  return new;
end $$;
