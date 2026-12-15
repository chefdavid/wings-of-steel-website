-- Sponsors shown on the website: the strip in the footer of every page and
-- the /sponsors page.
--
-- Reads: the public (anon) key may SELECT only rows switched on with
-- is_visible = true. New sponsors start hidden, so nothing reaches the site
-- until someone ticks "Show on site" in the admin.
--
-- Writes: NO insert, update or delete for anon or authenticated. Every write
-- goes through the `admin-sponsors` Netlify function, which uses the
-- service-role key (bypasses RLS) and checks the SPONSORS_ADMIN_PASSCODE
-- environment variable. The admin login (AdminAuth.tsx) is not a real login
-- yet, so an anon write policy here would let anyone put a link on every
-- page of the site. Same "no public write" stance as
-- alumni_game_registrations (20261114120000).
--
-- tier is one of the four published sponsorship levels in
-- src/data/sponsorshipLevels.ts, or NULL for "no level".
--
-- Additive: nothing that is live today reads or writes this table, and the
-- site's sponsor reads fail quietly until it exists. Apply at merge time.

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  logo_url text check (logo_url is null or logo_url ~* '^https?://'),
  website_url text check (website_url is null or website_url ~* '^https?://'),
  tier text check (tier is null or tier in ('Platinum', 'Gold', 'Silver', 'Bronze')),
  blurb text check (blurb is null or char_length(blurb) <= 300),
  sort_order integer not null default 0,
  is_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.sponsors is
  'Sponsors listed on the website. Public sees only is_visible rows; writes only via the admin-sponsors Netlify function (service role).';
comment on column public.sponsors.tier is
  'Platinum, Gold, Silver or Bronze (src/data/sponsorshipLevels.ts), or NULL.';
comment on column public.sponsors.sort_order is
  'Order within a tier, smallest first.';
comment on column public.sponsors.is_visible is
  'Show on site. Default false: a new sponsor stays hidden until switched on.';

create index if not exists sponsors_visible_order_idx
  on public.sponsors (is_visible, sort_order);

create or replace function public.sponsors_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists sponsors_set_updated_at on public.sponsors;
create trigger sponsors_set_updated_at
  before update on public.sponsors
  for each row execute function public.sponsors_set_updated_at();

alter table public.sponsors enable row level security;

revoke all on public.sponsors from anon, authenticated;
grant select on public.sponsors to anon, authenticated;

drop policy if exists "Public read visible sponsors" on public.sponsors;
create policy "Public read visible sponsors" on public.sponsors
  for select to anon, authenticated
  using (is_visible = true);
