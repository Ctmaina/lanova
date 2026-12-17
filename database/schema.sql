-- Lanova Pty Ltd: run this whole file in Supabase > SQL Editor
create extension if not exists btree_gist;

create table public.cars(
  id uuid primary key default gen_random_uuid(),
  mode text not null default 'rent' check (mode in ('rent','sale')),
  name text not null check (char_length(name) between 2 and 60),
  type text not null default 'Economy' check (type in ('Economy','SUV','Van','Premium')),
  seats int not null default 5 check (seats between 1 and 60),
  bags int not null default 0 check (bags between 0 and 30),
  gear text not null default 'Automatic' check (gear in ('Automatic','Manual')),
  price numeric not null check (price > 0),   -- per day for rent, full price for sale
  year int, km int, fuel text default 'Petrol',
  img text,
  images text[] not null default '{}' check (cardinality(images) <= 10),   -- up to 10 photos; the first is the cover
  available boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.bookings(
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'booking' check (kind in ('booking','enquiry')),
  ref text not null,
  car_id uuid references public.cars(id) on delete set null,
  car_name text, loc text,
  from_date date, pickup_time time, to_date date,
  days int, total numeric, price numeric,
  name text not null check (char_length(name) between 2 and 100),
  phone text not null check (char_length(phone) between 7 and 20),
  email text, msg text check (char_length(msg) <= 200),
  status text not null default 'confirmed' check (status in ('confirmed','completed','cancelled')),
  during daterange,
  created_at timestamptz not null default now(),
  -- the database itself refuses overlapping bookings for the same car
  constraint no_double_booking exclude using gist (car_id with =, during with &&)
    where (kind = 'booking' and status = 'confirmed')
);

-- Pickup must be within opening hours and not in the past, using the business time zone below.
-- Price, days and car name are set by the server, so customers cannot change them
create function public.bookings_before_insert() returns trigger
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
create trigger bookings_bi before insert on public.bookings
  for each row execute function public.bookings_before_insert();

alter table public.cars enable row level security;
alter table public.bookings enable row level security;
create policy cars_public_read  on public.cars for select to anon using (available);
create policy cars_owner_all    on public.cars for all to authenticated using (true) with check (true);
create policy book_public_add   on public.bookings for insert to anon with check (true);
create policy book_owner_all    on public.bookings for all to authenticated using (true) with check (true);

-- Explicit API permissions. Newer Supabase projects do not expose new tables automatically,
-- and these keep working whether or not that setting was ticked. Row-level security (above) still decides who can do what.
grant usage on schema public to anon, authenticated;
grant select on public.cars to anon;
grant select, insert, update, delete on public.cars to authenticated;
grant insert on public.bookings to anon;
grant select, insert, update, delete on public.bookings to authenticated;

alter publication supabase_realtime add table public.cars, public.bookings;

-- Photo storage (public read, owner upload)
insert into storage.buckets (id, name, public) values ('car-photos','car-photos',true) on conflict do nothing;
create policy photos_owner_write on storage.objects for insert to authenticated with check (bucket_id = 'car-photos');
create policy photos_owner_edit  on storage.objects for update to authenticated using (bucket_id = 'car-photos');
create policy photos_owner_del   on storage.objects for delete to authenticated using (bucket_id = 'car-photos');

-- Optional sample cars (delete or edit later from the Admin section)
insert into public.cars (mode,name,type,seats,bags,gear,price,year,km,fuel) values
 ('rent','Toyota Yaris','Economy',5,2,'Automatic',55,null,null,'Petrol'),
 ('rent','Toyota RAV4','SUV',5,4,'Automatic',95,null,null,'Petrol'),
 ('rent','Toyota HiAce','Van',12,8,'Manual',140,null,null,'Diesel'),
 ('sale','Toyota Corolla','Economy',5,3,'Automatic',12500,2015,95000,'Petrol'),
 ('sale','Subaru Forester','SUV',5,4,'Automatic',19900,2016,78000,'Petrol');

-- Date availability check used by the booking page
create or replace function public.taken_cars(p_from date, p_to date) returns setof uuid
language sql security definer stable set search_path = public as $$
  select distinct car_id from bookings
  where kind = 'booking' and status = 'confirmed' and car_id is not null
    and during && daterange(p_from, p_to, '[)')
$$;
grant execute on function public.taken_cars(date, date) to anon, authenticated;
