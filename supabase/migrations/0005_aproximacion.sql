-- Fierro — fase 5.1: series de aproximación.
-- Agrega el modo por ejercicio ('auto' | 'manual' | 'off'; null = el ajuste del usuario) y el ajuste warmup_mode.
-- No crea funciones para la app: cambia las internas que validan y guardan.
-- Aplicar ANTES de repartir la versión de la app que la usa: el servidor viejo ignora estos datos.

alter table public.routine_exercises add column if not exists warmup text;
alter table public.workout_exercises add column if not exists warmup text;

/** Solo los modos que existen; lo demás queda en null. */
create or replace function public.clean_warmup(p text) returns text
language sql immutable set search_path = public as $$
  select case when p in ('auto', 'manual', 'off') then p end
$$;

-- ───────────── Lo que sube el celular: igual que en 0003, más el modo de aproximación ─────────────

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
      ('sets', 'weight_kg', 0, 1000), ('sets', 'reps', 0, 1000), ('sets', 'rir', 0, 10),
      ('routine_exercises', 'sets', 1, 20), ('routine_exercises', 'rep_min', 0, 1000), ('routine_exercises', 'rep_max', 0, 1000),
      ('routine_exercises', 'rest_seconds', 0, 3600), ('routine_exercises', 'increment_kg', 0, 50),
      ('workout_exercises', 'rep_min', 0, 1000), ('workout_exercises', 'rep_max', 0, 1000),
      ('workout_exercises', 'rest_seconds', 0, 3600), ('workout_exercises', 'increment_kg', 0, 50),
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

create or replace function public.clean_settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  k text;
  v text;
  out jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p) <> 'object' then return out; end if;
  for k, v in select key, value from jsonb_each_text(p) loop
    continue when v is null or length(v) > 2000;
    if (k = 'unit' and v in ('kg', 'lb'))
       or (k = 'weekly_goal' and v ~ '^[1-7]$')
       or (k = 'experience' and v in ('principiante', 'intermedio', 'avanzado'))
       or (k in ('onboarded', 'track_rir', 'rest_sound', 'rest_vibrate') and v in ('0', '1'))
       or (k = 'warmup_mode' and v in ('auto', 'manual', 'off'))
       or (k = 'reeval_weeks' and v ~ '^[0-9]{1,2}$')
       or (k in ('gym', 'tips_seen')) then
      out := out || jsonb_build_object(k, v);
    end if;
  end loop;
  return out;
end $$;

-- ───────────── Rutinas del entrenador: igual que en 0001, más el modo de aproximación ─────────────
-- (trainer_save_routine, la que llama la app, sigue igual: revisa tamaños, llama a esta y lo registra.)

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
                                          rest_seconds, increment_kg, progression, warmup, created_at, updated_at, rev)
    values (v_eid, p_member, v_id, e ->> 'exercise_id', i,
            greatest(1, least(10, coalesce((e ->> 'sets')::int, 3))),
            greatest(1, coalesce((e ->> 'rep_min')::int, 8)),
            greatest(coalesce((e ->> 'rep_min')::int, 8), coalesce((e ->> 'rep_max')::int, 12)),
            (e ->> 'rest_seconds')::int, (e ->> 'increment_kg')::real,
            case when e ->> 'progression' = 'none' then 'none' else 'double' end,
            public.clean_warmup(e ->> 'warmup'),
            v_now, v_now, nextval('public.sync_rev'))
    on conflict (id) do update
      set routine_id = excluded.routine_id, exercise_id = excluded.exercise_id, position = excluded.position,
          sets = excluded.sets, rep_min = excluded.rep_min, rep_max = excluded.rep_max,
          rest_seconds = excluded.rest_seconds, increment_kg = excluded.increment_kg, progression = excluded.progression,
          -- Una app sin actualizar no manda el modo: se conserva el que había.
          warmup = case when e ? 'warmup' then excluded.warmup else public.routine_exercises.warmup end,
          deleted_at = null, updated_at = excluded.updated_at, rev = nextval('public.sync_rev');
    i := i + 1;
  end loop;

  -- Los ejercicios que el entrenador quitó quedan borrados (también en el celular).
  update public.routine_exercises
     set deleted_at = v_now, updated_at = v_now, rev = nextval('public.sync_rev')
   where routine_id = v_id and user_id = p_member and deleted_at is null and not (id = any (v_keep));

  return v_id;
end $$;

-- Todas son internas: la app no las puede llamar (la lista permitida de 0003 no cambia).
revoke all on function
  public.clean_warmup(text),
  public.clean_row(text, jsonb),
  public.clean_settings(jsonb),
  public.trainer_save_routine_impl(uuid, jsonb)
from public, anon, authenticated;
