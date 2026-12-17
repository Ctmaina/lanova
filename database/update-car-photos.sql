-- Run this if you ALREADY ran schema.sql. Lets each car have up to 10 photos.
alter table public.cars add column if not exists images text[] not null default '{}';
alter table public.cars drop constraint if exists cars_images_max;
alter table public.cars add constraint cars_images_max check (cardinality(images) <= 10);
-- keep any existing single photo as the first photo
update public.cars set images = array[img] where img is not null and img <> '' and cardinality(images) = 0;
