-- Have My Back (2026-27): supporters pay $25 / $50 / $100 per shirt to have a
-- name printed on the back of a player's or coach's "Have My Back" T-shirt.
-- One payment can back several people.
--
-- The payment is one `donations` row tagged event_tag = 'have-my-back-2026-27',
-- so the donation admin, the Stripe webhook and the abandoned-checkout sync all
-- treat it like any other payment. (`donations.stripe_payment_intent_id` is
-- unique, so one payment cannot be several rows.) Who the name is printed for
-- is in `have_my_back_backings`: one row per shirt.
--
-- Additive and nullable: the app that is live before this deploy never writes
-- these columns, so it keeps working whether this runs before or after it.
-- Apply at merge time (40-Ops/Runbooks/Agent working rules, rule 2).

alter table public.donations
  add column if not exists supporter_tier text,
  add column if not exists shirt_name text,
  add column if not exists show_on_site boolean;

comment on column public.donations.supporter_tier is
  'Have My Back: individual ($25), family ($50) or business ($100), per shirt; all ($500) is every player and coach.';
comment on column public.donations.shirt_name is
  'Have My Back: the name to print on the shirt, exactly as the supporter typed it.';
comment on column public.donations.show_on_site is
  'Have My Back: false when the supporter asked not to be listed on the website. The shirt is printed either way.';

alter table public.donations
  drop constraint if exists donations_supporter_tier_check;
alter table public.donations
  add constraint donations_supporter_tier_check
  check (supporter_tier is null or supporter_tier in ('individual', 'family', 'business', 'all'));

-- One row per shirt the name goes on. A player, a coach, or neither: neither
-- means "wherever it is needed most" and someone assigns it in the admin.
create table if not exists public.have_my_back_backings (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null references public.donations (id) on delete cascade,
  player_id uuid references public.players (id) on delete set null,
  coach_id uuid references public.coaches (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint have_my_back_backings_one_person check (player_id is null or coach_id is null)
);

create index if not exists have_my_back_backings_donation_idx on public.have_my_back_backings (donation_id);
create index if not exists have_my_back_backings_player_idx on public.have_my_back_backings (player_id);
create index if not exists have_my_back_backings_coach_idx on public.have_my_back_backings (coach_id);

-- Readable by the public key (it holds ids only: no names, emails or amounts),
-- which is what the admin screen reads with. No public write policy: rows are
-- written by have-my-back-checkout and admin-have-my-back with the service key.
alter table public.have_my_back_backings enable row level security;
drop policy if exists "Anyone can read backings" on public.have_my_back_backings;
create policy "Anyone can read backings" on public.have_my_back_backings
  for select to anon, authenticated using (true);
revoke insert, update, delete on public.have_my_back_backings from anon, authenticated;

-- What the public site may show: the printed name and who it backs.
-- Paid rows only, and only supporters who did not opt out. No email, phone,
-- amount or donor name. Deliberately NOT security_invoker: this view is the
-- narrow public window, and it must keep working when the open read policy on
-- `donations` is eventually closed.
create or replace view public.have_my_back_supporters as
  select
    b.id,
    b.player_id,
    b.coach_id,
    d.shirt_name,
    d.supporter_tier,
    d.created_at
  from public.have_my_back_backings b
  join public.donations d on d.id = b.donation_id
  where d.event_tag = 'have-my-back-2026-27'
    and d.payment_status = 'succeeded'
    and d.shirt_name is not null
    and coalesce(d.show_on_site, true);

revoke all on public.have_my_back_supporters from anon, authenticated;
grant select on public.have_my_back_supporters to anon, authenticated;

-- A page with no event_visibility row is treated as visible, so this row is
-- what lets the admin switch the promotion off from Event Visibility.
insert into public.event_visibility (event_key, event_name, is_visible, is_featured)
select 'have-my-back', 'Have My Back', true, false
where not exists (
  select 1 from public.event_visibility where event_key = 'have-my-back'
);
