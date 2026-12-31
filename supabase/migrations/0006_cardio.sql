-- Fierro — fase 5.2: cardio con solo cronómetro.
-- Agrega el tiempo de la serie (duration_s) y los minutos meta (cardio_min).
-- No crea funciones para la app: cambia las internas que validan, guardan y arman la ficha del miembro.
-- Aplicar ANTES de repartir la versión de la app que la usa: el servidor viejo ignora estos datos.

alter table public.sets add column if not exists duration_s integer;
alter table public.routine_exercises add column if not exists cardio_min integer;
alter table public.workout_exercises add column if not exists cardio_min integer;

-- ───────────── Lo que sube el celular: igual que en 0005, más el tiempo y la meta ─────────────

create or replace function public.clean_row(p_table text, p_row jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  k text;
  v jsonb;
  out jsonb := '{}'::jsonb;
  c record;
begin
  if jsonb_typeof(p_row) <> 'object' then return null; end if;
  if length(coalesce(p_row ->> 'id', '')) > 80 or length(coalesce(p_row ->> 'exercise_id', '')) > 80
     or length(coalesce(p_row ->> 'key', '')) > 80 then
    return null;
  end if;
  for k, v in select key, value from jsonb_each(p_row) loop
    if jsonb_typeof(v) = 'string' and length(v #>> '{}') > 1000 then
      v := to_jsonb(left(v #>> '{}', 1000));
    end if;
    out := out || jsonb_build_object(k, v);
  end loop;
  for c in
    select * from (values
      ('sets', 'weight_kg', 0, 1000), ('sets', 'reps', 0, 1000), ('sets', 'rir', 0, 10), ('sets', 'duration_s', 0, 21600),
      ('routine_exercises', 'sets', 1, 20), ('routine_exercises', 'rep_min', 0, 1000), ('routine_exercises', 'rep_max', 0, 1000),
      ('routine_exercises', 'rest_seconds', 0, 3600), ('routine_exercises', 'increment_kg', 0, 50), ('routine_exercises', 'cardio_min', 1, 240),
      ('workout_exercises', 'rep_min', 0, 1000), ('workout_exercises', 'rep_max', 0, 1000),
      ('workout_exercises', 'rest_seconds', 0, 3600), ('workout_exercises', 'increment_kg', 0, 50), ('workout_exercises', 'cardio_min', 1, 240),
      ('exercise_prefs', 'rest_seconds', 0, 3600),
      ('body_measurements', 'weight_kg', 0, 500), ('body_measurements', 'waist_cm', 0, 300), ('body_measurements', 'chest_cm', 0, 300),
      ('body_measurements', 'arm_cm', 0, 300), ('body_measurements', 'thigh_cm', 0, 300), ('body_measurements', 'hip_cm', 0, 300),
      ('body_measurements', 'neck_cm', 0, 300), ('body_measurements', 'body_fat', 0, 80)
    ) as t(tbl, col, lo, hi)
    where tbl = p_table
  loop
    if out ? c.col then out := jsonb_set(out, array[c.col], public.clamp_num(out -> c.col, c.lo, c.hi)); end if;
  end loop;
  -- Modo de aproximación: solo los tres que existen; cualquier otra cosa = el ajuste del usuario.
  if p_table in ('routine_exercises', 'workout_exercises') and out ? 'warmup' then
    out := out || jsonb_build_object('warmup', public.clean_warmup(out ->> 'warmup'));
  end if;
  return out;
end $$;

-- ───────────── Rutinas del entrenador: igual que en 0005, más los minutos de cardio ─────────────

create or replace function public.trainer_save_routine_impl(p_member uuid, p_routine jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_now text := public.iso(now());
  v_id text := coalesce(nullif(p_routine ->> 'id', ''), gen_random_uuid()::text);
  v_name text := left(trim(coalesce(p_routine ->> 'name', '')), 60);
  v_trainer text;
  v_keep text[] := '{}';
  e jsonb;
  i integer := 0;
  v_eid text;
begin
  if not public.is_staff_of(p_member) then
    raise exception 'Solo para entrenadores del gimnasio de este miembro' using errcode = '42501';
  end if;
  if v_name = '' then raise exception 'Ponle nombre a la rutina' using errcode = 'P0001'; end if;
  if exists (select 1 from public.routines where id = v_id and user_id <> p_member) then
    raise exception 'Rutina inválida' using errcode = '42501';
  end if;
  select coalesce(nullif(display_name, ''), 'Tu entrenador') into v_trainer from public.profiles where id = uid;

  insert into public.routines (id, user_id, name, position, assigned_by, assigned_by_name, note, created_at, updated_at, rev)
  values (v_id, p_member, v_name,
          coalesce((select max(position) + 1 from public.routines where user_id = p_member), 0),
          uid, v_trainer, nullif(trim(coalesce(p_routine ->> 'note', '')), ''), v_now, v_now, nextval('public.sync_rev'))
  on conflict (id) do update
    set name = excluded.name, note = excluded.note, assigned_by = excluded.assigned_by,
        assigned_by_name = excluded.assigned_by_name, deleted_at = null,
        updated_at = excluded.updated_at, rev = nextval('public.sync_rev');

  for e in select * from jsonb_array_elements(coalesce(p_routine -> 'exercises', '[]'::jsonb)) loop
    v_eid := coalesce(nullif(e ->> 'id', ''), gen_random_uuid()::text);
    if exists (select 1 from public.routine_exercises where id = v_eid and user_id <> p_member) then
      v_eid := gen_random_uuid()::text;
    end if;
    v_keep := v_keep || v_eid;
    insert into public.routine_exercises (id, user_id, routine_id, exercise_id, position, sets, rep_min, rep_max,
                                          rest_seconds, increment_kg, progression, warmup, cardio_min, created_at, updated_at, rev)
    values (v_eid, p_member, v_id, e ->> 'exercise_id', i,
            greatest(1, least(10, coalesce((e ->> 'sets')::int, 3))),
            greatest(1, coalesce((e ->> 'rep_min')::int, 8)),
            greatest(coalesce((e ->> 'rep_min')::int, 8), coalesce((e ->> 'rep_max')::int, 12)),
            (e ->> 'rest_seconds')::int, (e ->> 'increment_kg')::real,
            case when e ->> 'progression' = 'none' then 'none' else 'double' end,
            public.clean_warmup(e ->> 'warmup'),
            round((public.clamp_num(e -> 'cardio_min', 1, 240) #>> '{}')::numeric)::int,
            v_now, v_now, nextval('public.sync_rev'))
    on conflict (id) do update
      set routine_id = excluded.routine_id, exercise_id = excluded.exercise_id, position = excluded.position,
          sets = excluded.sets, rep_min = excluded.rep_min, rep_max = excluded.rep_max,
          rest_seconds = excluded.rest_seconds, increment_kg = excluded.increment_kg, progression = excluded.progression,
          -- Una app sin actualizar no manda estos datos: se conserva lo que había.
          warmup = case when e ? 'warmup' then excluded.warmup else public.routine_exercises.warmup end,
          cardio_min = case when e ? 'cardio_min' then excluded.cardio_min else public.routine_exercises.cardio_min end,
          deleted_at = null, updated_at = excluded.updated_at, rev = nextval('public.sync_rev');
    i := i + 1;
  end loop;

  -- Los ejercicios que el entrenador quitó quedan borrados (también en el celular).
  update public.routine_exercises
     set deleted_at = v_now, updated_at = v_now, rev = nextval('public.sync_rev')
   where routine_id = v_id and user_id = p_member and deleted_at is null and not (id = any (v_keep));

  return v_id;
end $$;

-- ───────────── Ficha del miembro: igual que en 0001, más el cardio ─────────────
-- (member_detail, la que llama la app, sigue igual: revisa el permiso, lo registra y llama a esta.)

create or replace function public.member_detail_data(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v jsonb;
begin
  if not public.is_staff_of(p_member) then
    raise exception 'Solo para entrenadores del gimnasio de este miembro' using errcode = '42501';
  end if;

  with ranked as (
    select b.*,
           row_number() over (partition by b.exercise_id order by b.started_at desc) as rn,
           count(*) over (partition by b.exercise_id) as n,
           max(b.best) over (partition by b.exercise_id order by b.started_at
                             rows between unbounded preceding and 1 preceding) as prev_best
    from public.session_bests(array[p_member]) b
  ),
  ex as (
    select exercise_id,
           max(n) as sessions,
           max(best) as best,
           max(started_at) as last_at,
           (array_agg(best order by started_at desc))[1:8] as trend_desc,
           (max(n) >= 5 and max(best) filter (where rn <= 3) <= max(best) filter (where rn > 3)) as stalled,
           count(*) filter (where prev_best is not null and best > prev_best + 0.0001) as records
    from ranked group by exercise_id
  )
  select jsonb_build_object(
    'profile', (select jsonb_build_object('user_id', p.id, 'name', p.display_name,
                  'unit', coalesce(p.settings ->> 'unit', 'kg'),
                  'experience', coalesce(p.settings ->> 'experience', 'principiante'),
                  'weekly_goal', coalesce((p.settings ->> 'weekly_goal')::int, 3))
                from public.profiles p where p.id = p_member),
    'workouts', coalesce((
      select jsonb_agg(w order by w.started_at desc) from (
        select w.id, w.name, w.started_at, w.finished_at,
               (select count(*) from public.workout_exercises we join public.sets s on s.workout_exercise_id = we.id
                 where we.workout_id = w.id and we.deleted_at is null and s.deleted_at is null and s.done = 1 and s.type <> 'warmup' and s.duration_s is null) as sets,
               (select coalesce(sum(s.duration_s), 0) from public.workout_exercises we join public.sets s on s.workout_exercise_id = we.id
                 where we.workout_id = w.id and we.deleted_at is null and s.deleted_at is null and s.done = 1) as cardio_s,
               (select coalesce(sum(coalesce(s.weight_kg, 0) * coalesce(s.reps, 0)), 0) from public.workout_exercises we join public.sets s on s.workout_exercise_id = we.id
                 where we.workout_id = w.id and we.deleted_at is null and s.deleted_at is null and s.done = 1 and s.type <> 'warmup') as volume_kg
        from public.workouts w
        where w.user_id = p_member and w.finished_at is not null and w.deleted_at is null
        order by w.started_at desc limit 20) w), '[]'::jsonb),
    'exercises', coalesce((
      select jsonb_agg(jsonb_build_object('exercise_id', exercise_id, 'sessions', sessions, 'best', best, 'last_at', last_at,
                                          'trend', (select jsonb_agg(x order by i desc) from unnest(trend_desc) with ordinality as u(x, i)),
                                          'stalled', stalled, 'records', records) order by last_at desc)
      from ex), '[]'::jsonb),
    -- Minutos de cardio de las últimas 4 semanas (lunes a domingo, hora de Colombia), de la más vieja a la actual.
    'cardio', (
      select jsonb_agg(jsonb_build_object('week', to_char(k.d, 'YYYY-MM-DD'), 'minutes', coalesce(c.m, 0)) order by k.d)
      from (select date_trunc('week', now() at time zone 'America/Bogota') - (g * interval '7 days') as d from generate_series(0, 3) g) k
      left join (
        select date_trunc('week', w.started_at::timestamptz at time zone 'America/Bogota') as d, round(sum(s.duration_s) / 60.0)::int as m
        from public.workouts w
        join public.workout_exercises we on we.workout_id = w.id and we.deleted_at is null
        join public.sets s on s.workout_exercise_id = we.id and s.deleted_at is null and s.done = 1 and s.duration_s > 0
        where w.user_id = p_member and w.finished_at is not null and w.deleted_at is null
        group by 1) c on c.d = k.d),
    'measurements', coalesce((
      select jsonb_agg(to_jsonb(m) - 'user_id' - 'rev' order by m.measured_at desc) from (
        select * from public.body_measurements where user_id = p_member and deleted_at is null
        order by measured_at desc limit 10) m), '[]'::jsonb),
    'routines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'name', r.name, 'note', r.note, 'assigned_by', r.assigned_by, 'assigned_by_name', r.assigned_by_name,
               'updated_at', r.updated_at,
               'exercises', coalesce((select jsonb_agg(to_jsonb(re) - 'user_id' - 'rev' order by re.position)
                                      from public.routine_exercises re where re.routine_id = r.id and re.deleted_at is null), '[]'::jsonb))
             order by (r.assigned_by is null), r.position)
      from public.routines r where r.user_id = p_member and r.deleted_at is null), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Todas son internas: la app no las puede llamar (la lista permitida no cambia).
revoke all on function
  public.clean_row(text, jsonb),
  public.trainer_save_routine_impl(uuid, jsonb),
  public.member_detail_data(uuid)
from public, anon, authenticated;
