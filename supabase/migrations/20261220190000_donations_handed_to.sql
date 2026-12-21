alter table public.donations add column if not exists handed_to text;
comment on column public.donations.handed_to is 'Who received the cash or check for an offline (paper form) order.';
