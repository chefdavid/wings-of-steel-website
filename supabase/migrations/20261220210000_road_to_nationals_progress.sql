-- Road to Nationals: the campaign goal counts everything raised for the trip
-- since its start date: general gifts and Have My Back sales in full, including
-- check and cash orders typed into the admin (no Stripe id). Monthly and annual
-- goals keep their old rule (card gifts, event sales count only their add-on).
CREATE OR REPLACE VIEW donation_progress AS
 WITH goal_window AS (
         SELECT dg.id,
            dg.goal_type,
            dg.goal_name,
            dg.target_amount,
            dg.start_date,
            dg.end_date,
            dg.is_active,
            dg.description,
            dg.created_at,
            dg.updated_at,
                CASE dg.goal_type
                    WHEN 'monthly'::text THEN (date_trunc('month'::text, (CURRENT_DATE)::timestamp with time zone))::date
                    WHEN 'annual'::text THEN (date_trunc('year'::text, (CURRENT_DATE)::timestamp with time zone))::date
                    ELSE dg.start_date
                END AS window_start,
                CASE dg.goal_type
                    WHEN 'monthly'::text THEN ((date_trunc('month'::text, (CURRENT_DATE)::timestamp with time zone) + '1 mon'::interval))::date
                    WHEN 'annual'::text THEN ((date_trunc('year'::text, (CURRENT_DATE)::timestamp with time zone) + '1 year'::interval))::date
                    ELSE dg.end_date
                END AS window_end_exclusive
           FROM donation_goals dg
          WHERE (dg.is_active = true)
        ), gifts AS (
         SELECT d.created_at,
                CASE
                    WHEN ((d.event_tag IS NULL) OR (d.event_tag = 'general-donation'::text)) THEN d.amount
                    ELSE COALESCE(d.addon_donation, (0)::numeric)
                END AS gift_amount,
                CASE
                    WHEN ((d.event_tag IS NULL) OR (d.event_tag = ANY (ARRAY['general-donation'::text, 'have-my-back-2026-27'::text]))) THEN d.amount
                    ELSE COALESCE(d.addon_donation, (0)::numeric)
                END AS campaign_amount,
            (d.stripe_payment_intent_id IS NOT NULL) AS is_card
           FROM donations d
          WHERE ((d.payment_status = 'succeeded'::text) AND ((d.stripe_payment_intent_id IS NOT NULL) OR (d.event_tag = 'have-my-back-2026-27'::text)))
        )
 SELECT gw.id AS goal_id,
    gw.goal_type,
    gw.goal_name,
    gw.target_amount,
    gw.start_date,
    gw.end_date,
    gw.is_active,
    COALESCE(sum(CASE WHEN gw.goal_type = 'campaign' THEN g.campaign_amount WHEN g.is_card THEN g.gift_amount ELSE 0 END), (0)::numeric) AS current_amount,
        CASE
            WHEN (gw.target_amount > (0)::numeric) THEN round(((COALESCE(sum(CASE WHEN gw.goal_type = 'campaign' THEN g.campaign_amount WHEN g.is_card THEN g.gift_amount ELSE 0 END), (0)::numeric) / gw.target_amount) * (100)::numeric), 2)
            ELSE (0)::numeric
        END AS percentage_complete,
        CASE
            WHEN (gw.window_end_exclusive IS NOT NULL) THEN GREATEST(0, (gw.window_end_exclusive - CURRENT_DATE))
            ELSE NULL::integer
        END AS days_remaining,
    gw.created_at,
    gw.updated_at
   FROM (goal_window gw
     LEFT JOIN gifts g ON (((g.created_at >= gw.window_start) AND ((gw.window_end_exclusive IS NULL) OR (g.created_at < gw.window_end_exclusive)))))
  GROUP BY gw.id, gw.goal_type, gw.goal_name, gw.target_amount, gw.start_date, gw.end_date, gw.is_active, gw.window_end_exclusive, gw.created_at, gw.updated_at;

GRANT SELECT ON donation_progress TO PUBLIC;

-- Count from two weeks before this was switched on (2026-12-20).
UPDATE donation_goals SET start_date = '2026-12-06' WHERE id = '37b4be2a-19b3-4ddf-bedb-014bd2f1c473';
