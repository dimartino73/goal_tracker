-- Kort beskrivning per vana (valfri, max 200 tecken).
--
-- Körs för hand i Supabase Studio efter 20261202090000_daily_target_icon.sql. Idempotent.
-- En gammal klient utan fältet skriver tom sträng (coalesce) och rensar därmed beskrivningen:
-- uppdatera appen på alla enheter.

alter table public.habits
  add column if not exists description text not null default '' check (char_length(description) <= 200);

create or replace function public.upsert_habits(rows jsonb) returns void
language plpgsql set search_path = public as $$
begin
  insert into public.habits as h (id, user_id, name, start_date, goal, goal_mode, color, rollover_hour, archived,
                                  daily_target, icon, description, created_at, updated_at)
  select (r->>'id')::uuid, auth.uid(), r->>'name', (r->>'start_date')::date, (r->>'goal')::int,
         r->>'goal_mode', r->>'color', (r->>'rollover_hour')::smallint, (r->>'archived')::boolean,
         coalesce((r->>'daily_target')::smallint, 1), coalesce(r->>'icon', ''), coalesce(r->>'description', ''),
         (r->>'created_at')::timestamptz, (r->>'updated_at')::timestamptz
  from jsonb_array_elements(rows) r
  on conflict (id) do update set
    name = excluded.name, start_date = excluded.start_date, goal = excluded.goal,
    goal_mode = excluded.goal_mode, color = excluded.color, rollover_hour = excluded.rollover_hour,
    archived = excluded.archived,
    daily_target = excluded.daily_target, icon = excluded.icon, description = excluded.description,
    updated_at = excluded.updated_at
  where excluded.updated_at > h.updated_at;
end $$;

revoke all on function public.upsert_habits(jsonb) from public, anon;
grant execute on function public.upsert_habits(jsonb) to authenticated;
