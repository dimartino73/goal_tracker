-- Veckomål: hur många dagar per vecka (måndag–söndag) vanan ska klaras. 7 = varje dag (som förut).
--
-- Körs för hand i Supabase Studio efter 20261204090000_description.sql. Idempotent.
-- Statusen per dag är oförändrad; veckomålet påverkar bara hur streaken räknas i klienten.
-- En gammal klient utan fältet skriver 7 (coalesce) och återställer därmed veckomålet:
-- uppdatera appen på alla enheter.

alter table public.habits
  add column if not exists weekly_target smallint not null default 7 check (weekly_target between 1 and 7);

create or replace function public.upsert_habits(rows jsonb) returns void
language plpgsql set search_path = public as $$
begin
  insert into public.habits as h (id, user_id, name, start_date, goal, goal_mode, color, rollover_hour, archived,
                                  daily_target, weekly_target, icon, description, created_at, updated_at)
  select (r->>'id')::uuid, auth.uid(), r->>'name', (r->>'start_date')::date, (r->>'goal')::int,
         r->>'goal_mode', r->>'color', (r->>'rollover_hour')::smallint, (r->>'archived')::boolean,
         coalesce((r->>'daily_target')::smallint, 1), coalesce((r->>'weekly_target')::smallint, 7),
         coalesce(r->>'icon', ''), coalesce(r->>'description', ''),
         (r->>'created_at')::timestamptz, (r->>'updated_at')::timestamptz
  from jsonb_array_elements(rows) r
  on conflict (id) do update set
    name = excluded.name, start_date = excluded.start_date, goal = excluded.goal,
    goal_mode = excluded.goal_mode, color = excluded.color, rollover_hour = excluded.rollover_hour,
    archived = excluded.archived,
    daily_target = excluded.daily_target, weekly_target = excluded.weekly_target,
    icon = excluded.icon, description = excluded.description,
    updated_at = excluded.updated_at
  where excluded.updated_at > h.updated_at;
end $$;

revoke all on function public.upsert_habits(jsonb) from public, anon;
grant execute on function public.upsert_habits(jsonb) to authenticated;

-- Widgeten behöver veckomålet för att räkna streaken likadant som appen.
create or replace function public.habit_widget(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with u as (select user_id from public.habit_widget_tokens where token = p_token),
  h as (
    select * from public.habits
    where user_id = (select user_id from u) and not archived
  )
  select case when exists (select 1 from u) then jsonb_build_object(
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'startDate', start_date, 'goal', goal,
        'goalMode', goal_mode, 'color', color, 'rolloverHour', rollover_hour,
        'icon', icon, 'dailyTarget', daily_target, 'weeklyTarget', weekly_target
      ) order by created_at) from h), '[]'::jsonb),
    'days', coalesce((
      select jsonb_object_agg(habit_id, d) from (
        select habit_id, jsonb_build_object(
          'done', coalesce(jsonb_agg(day order by day) filter (where status = 'done'), '[]'::jsonb),
          'miss', coalesce(jsonb_agg(day order by day) filter (where status = 'miss'), '[]'::jsonb)
        ) as d
        from public.habit_days
        where habit_id in (select id from h) and status <> 'none'
        group by habit_id
      ) x), '{}'::jsonb)
  ) else null end;
$$;

revoke all on function public.habit_widget(uuid) from public;
grant execute on function public.habit_widget(uuid) to anon, authenticated;
