-- LANOVA booking-request workflow migration. Run once in Supabase SQL Editor.
alter table public.bookings
  add column if not exists street text,
  add column if not exists suburb text,
  add column if not exists state text,
  add column if not exists postcode text,
  add column if not exists dl_number text,
  add column if not exists licence_path text,
  add column if not exists bond numeric,
  add column if not exists weekly_rate numeric,
  add column if not exists weeks integer;

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending','approved','confirmed','completed','cancelled'));

-- New customer requests must await owner approval, not auto-confirm.
create or replace function public.bookings_set_pending() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.kind = 'booking' then
    new.status := 'pending';
    new.bond := 200;
    new.weekly_rate := 180;
    new.weeks := greatest(1, ceil(new.days::numeric / 7)::integer);
    new.price := 180;
    new.total := 200 + (180 * new.weeks);
  end if;
  return new;
end $$;
drop trigger if exists bookings_set_pending on public.bookings;
create trigger bookings_set_pending before insert on public.bookings
  for each row execute function public.bookings_set_pending();

-- Treat pending and approved requests as unavailable to prevent overlapping requests.
alter table public.bookings drop constraint if exists no_double_booking;
alter table public.bookings add constraint no_double_booking
  exclude using gist (car_id with =, during with &&)
  where (kind = 'booking' and status in ('pending','approved','confirmed'));

-- Private licence-document storage. Customers can upload but cannot list/read documents;
-- authenticated owner accounts can inspect them through the Supabase dashboard.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('licence-documents','licence-documents',false,8388608,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=8388608,allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];
drop policy if exists licence_upload_customer on storage.objects;
create policy licence_upload_customer on storage.objects for insert to anon, authenticated
  with check (bucket_id='licence-documents');
drop policy if exists licence_owner_read on storage.objects;
create policy licence_owner_read on storage.objects for select to authenticated
  using (bucket_id='licence-documents');
drop policy if exists licence_owner_delete on storage.objects;
create policy licence_owner_delete on storage.objects for delete to authenticated
  using (bucket_id='licence-documents');

-- Do not add a policy granting anon SELECT on bookings or licence documents.
