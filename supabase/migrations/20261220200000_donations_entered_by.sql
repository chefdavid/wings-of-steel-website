alter table public.donations
  add column if not exists entered_by text,
  add column if not exists entered_at timestamptz,
  add column if not exists entered_from text;
comment on column public.donations.entered_by is 'Who typed an offline order into the admin (what they entered; the admin sign-in is not verified).';
comment on column public.donations.entered_from is 'IP address the offline order was entered from.';
