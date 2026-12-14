-- When the "you did not finish your donation" email went out for this row.
-- NULL = never reminded. Written by netlify/lib/donationReminderCore.js.
alter table public.donations add column if not exists reminder_sent_at timestamptz;
comment on column public.donations.reminder_sent_at is
  'When the unfinished-donation reminder email was sent for this row. NULL = not sent.';
