-- Have My Back (2026-27): supporters pay $25 / $50 / $100 to have a name printed
-- on the back of one player's "Have My Back" T-shirt.
--
-- Each supporter is a `donations` row tagged event_tag = 'have-my-back-2026-27',
-- so the donation admin, the goal bar, the Stripe webhook and the abandoned-
-- checkout sync all treat it like any other gift. The four columns below carry
-- what the shirt printer needs.
--
-- Additive and nullable: the app that is live before this deploy never writes
-- these columns, so it keeps working whether this runs before or after it.
-- Apply at merge time (40-Ops/Runbooks/Agent working rules, rule 2).

alter table public.donations
  add column if not exists player_id uuid references public.players (id) on delete set null,
  add column if not exists supporter_tier text,
  add column if not exists shirt_name text,
  add column if not exists show_on_site boolean;

comment on column public.donations.player_id is
  'Have My Back: the player being backed. NULL with a have-my-back tag means "wherever it is needed most" and a coach assigns it.';
comment on column public.donations.supporter_tier is
  'Have My Back: individual ($25), family ($50) or business ($100).';
comment on column public.donations.shirt_name is
  'Have My Back: the name to print on the shirt, exactly as the supporter typed it.';
comment on column public.donations.show_on_site is
  'Have My Back: false when the supporter asked not to be listed on the player''s card on the website. The shirt is printed either way.';

alter table public.donations
  drop constraint if exists donations_supporter_tier_check;
alter table public.donations
  add constraint donations_supporter_tier_check
  check (supporter_tier is null or supporter_tier in ('individual', 'family', 'business'));

create index if not exists donations_have_my_back_player_idx
  on public.donations (player_id)
  where event_tag = 'have-my-back-2026-27';

-- What the public site may show: the printed name and which player it backs.
-- Paid rows only, and only supporters who did not opt out. No email, phone,
-- amount or donor name. Deliberately NOT security_invoker: this view is the
-- narrow public window, and it must keep working when the open read policy on
-- `donations` is eventually closed.
create or replace view public.have_my_back_supporters as
  select
    d.id,
    d.player_id,
    d.shirt_name,
    d.supporter_tier,
    d.created_at
  from public.donations d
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
