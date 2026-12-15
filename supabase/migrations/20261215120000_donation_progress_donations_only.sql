-- The goal bar counts donations only (owner's call, 2026-12-15).
--
-- Before: every row with a payment intent counted, paid or still pending, so
-- event tickets, golf sponsorships, car decals and unfinished checkouts all
-- pushed the bar up.
--
-- Now a row counts only once it is paid, and only for its donation part:
--   a gift from the donate form (no event tag, or 'general-donation') -> amount
--   an event ticket order -> just the extra donation added at checkout
--
-- Same columns as before, so the view is replaced in place.

CREATE OR REPLACE VIEW donation_progress AS
WITH goal_window AS (
  SELECT
    dg.*,
    CASE dg.goal_type
      WHEN 'monthly' THEN date_trunc('month', CURRENT_DATE)::date
      WHEN 'annual'  THEN date_trunc('year',  CURRENT_DATE)::date
      ELSE dg.start_date
    END AS window_start,
    CASE dg.goal_type
      WHEN 'monthly' THEN (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::date
      WHEN 'annual'  THEN (date_trunc('year',  CURRENT_DATE) + INTERVAL '1 year')::date
      ELSE dg.end_date
    END AS window_end_exclusive
  FROM donation_goals dg
  WHERE dg.is_active = true
),
gifts AS (
  SELECT
    d.created_at,
    CASE
      WHEN d.event_tag IS NULL OR d.event_tag = 'general-donation' THEN d.amount
      ELSE COALESCE(d.addon_donation, 0)
    END AS gift_amount
  FROM donations d
  WHERE d.payment_status = 'succeeded'
    AND d.stripe_payment_intent_id IS NOT NULL
)
SELECT
  gw.id           AS goal_id,
  gw.goal_type,
  gw.goal_name,
  gw.target_amount,
  gw.start_date,
  gw.end_date,
  gw.is_active,
  COALESCE(SUM(g.gift_amount), 0) AS current_amount,
  CASE
    WHEN gw.target_amount > 0 THEN
      ROUND((COALESCE(SUM(g.gift_amount), 0) / gw.target_amount) * 100, 2)
    ELSE 0
  END AS percentage_complete,
  CASE
    WHEN gw.window_end_exclusive IS NOT NULL THEN
      GREATEST(0, gw.window_end_exclusive - CURRENT_DATE)
    ELSE NULL
  END AS days_remaining,
  gw.created_at,
  gw.updated_at
FROM goal_window gw
LEFT JOIN gifts g ON
  g.created_at >= gw.window_start
  AND (gw.window_end_exclusive IS NULL OR g.created_at < gw.window_end_exclusive)
GROUP BY
  gw.id, gw.goal_type, gw.goal_name, gw.target_amount,
  gw.start_date, gw.end_date, gw.is_active,
  gw.window_end_exclusive, gw.created_at, gw.updated_at;

GRANT SELECT ON donation_progress TO PUBLIC;
