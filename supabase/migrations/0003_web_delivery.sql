-- SECUREX 0003: browser delivery ("no app needed"). Run AFTER 0001 and 0002. Safe to re-run.
alter table public.secure_files add column if not exists delivery text not null default 'app';
alter table public.secure_files drop constraint if exists secure_files_delivery_check;
alter table public.secure_files add constraint secure_files_delivery_check check (delivery in ('app','web'));
