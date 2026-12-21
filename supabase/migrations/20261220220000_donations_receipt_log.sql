alter table public.donations
  add column if not exists receipt_emailed_at timestamptz,
  add column if not exists receipt_texted_at timestamptz;
comment on column public.donations.receipt_emailed_at is 'When the admin last sent this supporter a receipt email.';
comment on column public.donations.receipt_texted_at is 'When the admin last sent this supporter a receipt text.';
