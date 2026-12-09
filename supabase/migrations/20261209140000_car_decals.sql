-- Car decal fundraiser (2026-27): $12 each, about 4 x 5 inches, each with a
-- jersey number on it.
--
-- An order is a `donations` row tagged event_tag = 'car-decals-2026-27', so
-- the donation admin, the Stripe webhook and the abandoned-checkout sync all
-- handle it like any other payment. `ticket_count` holds the number of decals
-- and `ticket_amount` what they cost. The two columns below carry what the
-- person making the decals needs.
--
-- Additive and nullable: the app that is live before this deploy never writes
-- these columns. Apply at merge time (Agent working rules, rule 2).

alter table public.donations
  add column if not exists order_items jsonb,
  add column if not exists fulfilled_at timestamptz;

comment on column public.donations.order_items is
  'Merchandise orders (car decals): what was bought, as [{"number": "8", "quantity": 2}]. NULL for gifts and tickets.';
comment on column public.donations.fulfilled_at is
  'Merchandise orders: when the order was handed over. NULL means still to do.';

-- A page with no event_visibility row is treated as visible, so this row is
-- what lets the admin switch the sale off from Event Visibility.
insert into public.event_visibility (event_key, event_name, is_visible, is_featured)
select 'car-decals', 'Car Decals', true, false
where not exists (
  select 1 from public.event_visibility where event_key = 'car-decals'
);
