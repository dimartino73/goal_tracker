-- Dagligt antal gånger (t.ex. "drick 8 glas vatten") och valfri ikon per vana.
--
-- Körs för hand i Supabase Studio efter 20261014090000_habits.sql. Idempotent.
--
-- Statusen ('done'/'miss'/'none') ligger kvar som förut: en dag blir 'done' först
-- när antalet nått vanans dagsmål. Därför fungerar streak, statistik och widgeten
-- utan ändringar. `count` är bara det råa antalet; NULL = rad från före den här
-- migrationen (klienten tolkar 'done' som "dagsmålet uppnått").

alter table public.habits
  add column if not exists daily_target smallint not null default 1 check (daily_target between 1 and 100),
  add column if not exists icon text not null default '' check (char_length(icon) <= 16);

alter table public.habit_days
  add column if not exists count smallint check (count between 0 and 1000);

-- coalesce så att en gammal klient (utan de nya fälten) inte skriver null. Den
-- skulle däremot återställa dagsmål och ikon: uppdatera appen på alla enheter.
create or replace function public.upsert_habits(rows jsonb) returns void
language plpgsql set search_path = public as $$
begin
  insert into public.habits as h (id, user_id, name, start_date, goal, goal_mode, color, rollover_hour, archived,
                                  daily_target, icon, created_at, updated_at)
  select (r->>'id')::uuid, auth.uid(), r->>'name', (r->>'start_date')::date, (r->>'goal')::int,
         r->>'goal_mode', r->>'color', (r->>'rollover_hour')::smallint, (r->>'archived')::boolean,
         coalesce((r->>'daily_target')::smallint, 1), coalesce(r->>'icon', ''),
         (r->>'created_at')::timestamptz, (r->>'updated_at')::timestamptz
  from jsonb_array_elements(rows) r
  on conflict (id) do update set
    name = excluded.name, start_date = excluded.start_date, goal = excluded.goal,
    goal_mode = excluded.goal_mode, color = excluded.color, rollover_hour = excluded.rollover_hour,
    archived = excluded.archived,
    daily_target = excluded.daily_target, icon = excluded.icon,
    updated_at = excluded.updated_at
  where excluded.updated_at > h.updated_at;
end $$;

create or replace function public.upsert_habit_days(rows jsonb) returns void
language plpgsql set search_path = public as $$
begin
  insert into public.habit_days as d (habit_id, user_id, day, status, count, updated_at)
  select (r->>'habit_id')::uuid, auth.uid(), (r->>'day')::date, r->>'status',
         (r->>'count')::smallint, (r->>'updated_at')::timestamptz
  from jsonb_array_elements(rows) r
  on conflict (habit_id, day) do update set
    status = excluded.status, count = excluded.count, updated_at = excluded.updated_at
  where excluded.updated_at > d.updated_at;
end $$;

revoke all on function public.upsert_habits(jsonb) from public, anon;
revoke all on function public.upsert_habit_days(jsonb) from public, anon;
grant execute on function public.upsert_habits(jsonb) to authenticated;
grant execute on function public.upsert_habit_days(jsonb) to authenticated;

-- Widgeten får ikonen och dagsmålet med; statuslistorna är oförändrade.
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
        'icon', icon, 'dailyTarget', daily_target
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
