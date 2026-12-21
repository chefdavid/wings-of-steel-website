alter table public.players add column if not exists instagram text;
comment on column public.players.instagram is 'Public Instagram handle, no @ and no URL. Shown on the roster card.';
create or replace view public.player_team_details as
 SELECT p.id, p.name, p.first_name, p.last_name, p."position", p.bio, p.image_url, p.jersey_number, p.tags, p.active,
        CASE
            WHEN (p.birthdate IS NOT NULL) THEN GREATEST(0, (date_part('year'::text, age((((now() AT TIME ZONE 'America/New_York'::text))::date)::timestamp with time zone, (p.birthdate)::timestamp with time zone)))::integer)
            ELSE p.age
        END AS age,
    p.start_date,
    pt.team_type,
    pt.jersey_number AS team_jersey_number,
    pt."position" AS team_position,
    pt.is_captain,
    p.instagram
   FROM (players p
     JOIN player_teams pt ON ((p.id = pt.player_id)))
  WHERE (p.active = true);
