-- Which team a donation is for.
--
-- Migration 017 was written to add donations.team_type, but the column never
-- reached the live project (checked 2026-12-14). This adds it on its own.
--
-- Nullable on purpose, and no default: only the general donation form asks
-- the donor, and a default would file every other payment under one team
-- without anyone choosing it. NULL means "not specified".
--
-- Apply this BEFORE the code that writes team_type goes live. It is additive,
-- so the current site is unaffected by it.

alter table public.donations
  add column if not exists team_type text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'donations_team_type_check'
  ) then
    alter table public.donations
      add constraint donations_team_type_check
      check (team_type is null or team_type in ('youth', 'adult'));
  end if;
end $$;

comment on column public.donations.team_type is
  'Team the gift is for: youth or adult. NULL = not specified.';

-- Events whose tag already names the team. Everything else stays NULL.
update public.donations set team_type = 'youth'
  where team_type is null and event_tag in ('topgolf-youth', 'topgolf-oct-2026');
update public.donations set team_type = 'adult'
  where team_type is null and event_tag = 'topgolf-adult';
