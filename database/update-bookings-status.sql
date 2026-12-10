-- Run this if you ALREADY ran schema.sql. Lets the owner mark bookings as completed.
-- Completed and cancelled bookings no longer block a car's dates.
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check check (status in ('confirmed','completed','cancelled'));
