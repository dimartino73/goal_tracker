-- Intervalltimer per vana (valfri). Bara PLANEN sparas, i sekunder:
--   {"warmup": 60, "work": 20, "rest": 10, "rounds": 8, "sets": 1, "setRest": 0, "cooldown": 60}
--   null = ingen timer. Pågående pass lagras bara lokalt på enheten.
--
-- Körs för hand i Supabase Studio efter 20261211090000_weekly_target.sql. Idempotent.
-- Timern registrerar aldrig dagen. habit_days, statistiken och widgeten (habit_widget) ändras inte.
--
-- Till skillnad från tidigare kolumner skriver en GAMMAL klient (utan fältet) inte över timern:
-- den sätts i ett eget steg och bara när nyckeln "timer_plan" finns i raden som skickas. Det skyddar
-- timern mot äldre PWA-cachar och mot Mac-appen innan den har fått stödet.

alter table public.habits
  add column if not exists timer_plan jsonb;

do $$ begin
  alter table public.habits add constraint habits_timer_plan_object
    check (timer_plan is null or (jsonb_typeof(timer_plan) = 'object' and pg_column_size(timer_plan) <= 1024));
exception when duplicate_object then null;
end $$;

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

  -- Timerplanen: bara rader som skickar nyckeln, och bara om ändringen vann ovan
  -- (updated_at är då exakt den inkommande). JSON-null betyder "ta bort timern".
  update public.habits h
     set timer_plan = nullif(r->'timer_plan', 'null'::jsonb)
    from jsonb_array_elements(rows) r
   where r ? 'timer_plan'
     and h.id = (r->>'id')::uuid
     and h.user_id = auth.uid()
     and h.updated_at = (r->>'updated_at')::timestamptz
     and h.timer_plan is distinct from nullif(r->'timer_plan', 'null'::jsonb);
end $$;

revoke all on function public.upsert_habits(jsonb) from public, anon;
grant execute on function public.upsert_habits(jsonb) to authenticated;
