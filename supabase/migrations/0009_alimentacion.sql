-- Fierro — fase 5.4: alimentación (plan que activa el entrenador).
--   · La app NO cobra: el entrenador solo elige "Activar hasta tal fecha". Al vencer, el módulo se esconde solo.
--   · Lo del entrenador (acceso, plan, plantillas, alimentos del gimnasio) se escribe SOLO por RPC del equipo.
--   · Lo del miembro (datos iniciales, registro diario, revisión semanal) viaja por sync_push, con límites.
--   · Datos de salud (Ley 1581): el equipo solo los lee si el plan está activo Y la persona lo autorizó
--     (consent_at), y solo desde el día en que lo autorizó. Si sale del gimnasio, la autorización se borra.
-- El bucket de las fotos de comidas va aparte, en 0010_storage_nutricion.sql.

-- ───────────── 1. Acceso ─────────────
create or replace function public.bogota_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'America/Bogota')::date $$;

create table if not exists public.member_plans (
  gym_id uuid not null,
  member_id uuid primary key,
  nutrition_enabled boolean not null default false,
  nutrition_until date,
  nutrition_note text check (char_length(nutrition_note) <= 300), -- solo para el equipo: nunca se le manda al miembro
  photo_mode text not null default 'optional' check (photo_mode in ('off', 'optional', 'required')),
  photo_slots text[] not null default '{}',
  updated_by uuid,
  updated_at text not null default public.iso(now()),
  foreign key (gym_id, member_id) references public.gym_members (gym_id, user_id) on delete cascade
);
create index if not exists member_plans_gym on public.member_plans (gym_id, member_id);
alter table public.member_plans enable row level security;

/** ¿Tiene alimentación activa hoy? (hora de Bogotá) */
create or replace function public.nutrition_active(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.member_plans where member_id = p_member and nutrition_enabled and nutrition_until >= public.bogota_today())
$$;

-- ───────────── 2. El plan y las plantillas ─────────────
create table if not exists public.nutrition_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  member_id uuid, -- null = plantilla del gimnasio
  name text not null check (char_length(name) between 1 and 80),
  goal text not null default 'mantener' check (goal in ('bajar', 'mantener', 'subir', 'recomponer')),
  kcal integer not null,
  protein_g integer not null,
  carbs_g integer not null,
  fat_g integer not null,
  fiber_g integer,
  water_ml integer,
  low_reason text, -- por qué se deja por debajo de 1.200 kcal (solo lo ve el equipo)
  rest_day jsonb,  -- metas distintas para el día de descanso: { kcal, protein_g, carbs_g, fat_g }
  meals jsonb not null default '[]'::jsonb,
  supplements jsonb not null default '[]'::jsonb,
  notes text,
  author_name text not null default '',
  created_by uuid,
  created_at text not null default public.iso(now()),
  updated_at text not null default public.iso(now()),
  rev bigint not null default nextval('public.sync_rev'),
  foreign key (gym_id, member_id) references public.gym_members (gym_id, user_id) on delete cascade
);
create unique index if not exists nutrition_plans_member on public.nutrition_plans (member_id) where member_id is not null; -- uno por persona
create index if not exists nutrition_plans_gym on public.nutrition_plans (gym_id, member_id);
alter table public.nutrition_plans enable row level security;

-- Alimentos propios del gimnasio (los de siempre vienen en la app).
create table if not exists public.gym_foods (
  gym_id uuid not null references public.gyms(id) on delete cascade,
  food_id text not null check (food_id ~ '^f-[0-9a-f-]{36}$'),
  name text not null check (char_length(name) between 2 and 80),
  grp text not null default 'Otros' check (char_length(grp) <= 40),
  kcal real not null, protein real not null, carbs real not null, fat real not null, fiber real not null default 0, -- por 100 g
  measure text check (char_length(measure) <= 30), -- medida casera: "tajada", "vaso"
  measure_g real,
  hidden boolean not null default false, -- quitado: no sale al buscar, pero los planes viejos lo siguen mostrando
  updated_by uuid,
  updated_at text not null default public.iso(now()),
  primary key (gym_id, food_id)
);
alter table public.gym_foods enable row level security;

-- ───────────── 3. Lo que registra el miembro (viaja con sync_push / sync_pull) ─────────────
create table if not exists public.nutrition_intake (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null, -- siempre 'yo': una fila por persona
  height_cm real, birth_year integer, sex text, activity text, goal text,
  allergies text, intolerances text, preferences text, schedule text, budget text, conditions text,
  consent_at text, -- autorización expresa; sin ella el equipo no ve nada
  updated_at text not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, key)
);
create table if not exists public.nutrition_logs (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null, -- '<fecha>:<comida>': dos celulares nunca duplican la misma comida
  date text not null, slot text not null, status text not null,
  option integer, foods text, kcal real, protein_g real,
  photo_path text, taken_at text, note text,
  photo_received_at text, -- la pone el servidor: cuándo llegó la foto de verdad
  updated_at text not null, deleted_at text,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, id)
);
create table if not exists public.nutrition_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null,
  water_ml integer, supplements text, hunger integer, energy integer, note text,
  updated_at text not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, date)
);
create table if not exists public.nutrition_checkins (
  user_id uuid not null references auth.users(id) on delete cascade,
  week text not null, -- lunes de esa semana
  weight_kg real, feeling integer, note text,
  updated_at text not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, week)
);
create index if not exists nutrition_intake_user_rev on public.nutrition_intake (user_id, rev);
create index if not exists nutrition_logs_user_rev on public.nutrition_logs (user_id, rev);
create index if not exists nutrition_logs_user_date on public.nutrition_logs (user_id, date);
create index if not exists nutrition_days_user_rev on public.nutrition_days (user_id, rev);
create index if not exists nutrition_checkins_user_rev on public.nutrition_checkins (user_id, rev);
alter table public.nutrition_intake enable row level security;
alter table public.nutrition_logs enable row level security;
alter table public.nutrition_days enable row level security;
alter table public.nutrition_checkins enable row level security;

insert into public.sync_tables (name, pk, sort) values
  ('nutrition_intake', 'user_id, key', 11),
  ('nutrition_logs', 'user_id, id', 12),
  ('nutrition_days', 'user_id, date', 13),
  ('nutrition_checkins', 'user_id, week', 14)
on conflict (name) do update set pk = excluded.pk, sort = excluded.sort;

/**
 * Sin la autorización no se guarda nada nuevo (quitarla después sí se puede).
 * La fecha de la autorización la pone el servidor: el equipo ve los registros desde ese día, nunca de antes.
 */
create or replace function public.nutrition_intake_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.consent_at is null and not exists (select 1 from public.nutrition_intake where user_id = new.user_id and key = new.key) then
      return null;
    end if;
    if new.consent_at is not null then new.consent_at := public.iso(now()); end if;
  elsif new.consent_at is not null then
    new.consent_at := coalesce(old.consent_at, public.iso(now()));
  end if;
  return new;
end $$;
drop trigger if exists nutrition_intake_guard on public.nutrition_intake;
create trigger nutrition_intake_guard before insert or update on public.nutrition_intake for each row execute function public.nutrition_intake_guard();

/** La foto tiene que estar en la carpeta de la persona, y la hora de llegada la pone el servidor. */
create or replace function public.nutrition_log_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.photo_path is not null and new.photo_path !~ ('^' || new.user_id::text || '/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9]{10,16}-[a-z0-9]{6,12}\.jpg$') then
    new.photo_path := null;
  end if;
  if new.photo_path is null then
    new.photo_received_at := null;
  elsif tg_op = 'UPDATE' and new.photo_path is not distinct from old.photo_path then
    new.photo_received_at := old.photo_received_at;
  else
    new.photo_received_at := public.iso(now());
  end if;
  return new;
end $$;
drop trigger if exists nutrition_log_guard on public.nutrition_logs;
create trigger nutrition_log_guard before insert or update on public.nutrition_logs for each row execute function public.nutrition_log_guard();

/** Si sale del gimnasio, la autorización era para ESE equipo: se borra (sus registros siguen siendo suyos). */
create or replace function public.nutrition_forget_consent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.nutrition_intake set consent_at = null, updated_at = public.iso(now()), rev = nextval('public.sync_rev')
  where user_id = old.user_id and consent_at is not null;
  return null;
end $$;
drop trigger if exists nutrition_forget_consent on public.gym_members;
create trigger nutrition_forget_consent after delete on public.gym_members for each row execute function public.nutrition_forget_consent();

-- ───────────── 4. Limpieza de lo que manda el celular ─────────────

create or replace function public.meal_slots() returns text[]
language sql immutable set search_path = public as $$
  select array['desayuno', 'media_manana', 'almuerzo', 'algo', 'cena', 'pre', 'post']
$$;

/** Alimentos de una comida: [{ id, g, q, u }], máximo 15. Lo que no sirve se descarta. */
create or replace function public.clean_foods(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p) = 'array' then coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', f ->> 'id',
             'g', public.clamp_num(f -> 'g', 0, 3000),
             'q', case when jsonb_typeof(f -> 'q') = 'number' then public.clamp_num(f -> 'q', 0, 100) end,
             'u', case when jsonb_typeof(f -> 'u') = 'string' then left(f ->> 'u', 30) end)) order by n)
    from jsonb_array_elements(p) with ordinality as x(f, n)
    where n <= 15 and jsonb_typeof(f) = 'object' and coalesce(f ->> 'id', '') ~ '^[A-Za-z0-9_-]{1,60}$' and jsonb_typeof(f -> 'g') = 'number'
  ), '[]'::jsonb) else '[]'::jsonb end
$$;

/** Convierte un texto en JSON sin romperse. */
create or replace function public.safe_json(p text) returns jsonb
language plpgsql immutable set search_path = public as $$
begin
  return p::jsonb;
exception when others then
  return null;
end $$;

create or replace function public.clean_row(p_table text, p_row jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  k text;
  v jsonb;
  out jsonb := '{}'::jsonb;
  c record;
  v_date constant text := '^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$';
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
      ('exercise_prefs', 'rest_seconds', 0, 3600), ('exercise_prefs', 'hide_media', 0, 1),
      ('body_measurements', 'weight_kg', 0, 500), ('body_measurements', 'waist_cm', 0, 300), ('body_measurements', 'chest_cm', 0, 300),
      ('body_measurements', 'arm_cm', 0, 300), ('body_measurements', 'thigh_cm', 0, 300), ('body_measurements', 'hip_cm', 0, 300),
      ('body_measurements', 'neck_cm', 0, 300), ('body_measurements', 'body_fat', 0, 80),
      ('nutrition_intake', 'height_cm', 80, 250), ('nutrition_intake', 'birth_year', 1900, 2030),
      ('nutrition_logs', 'option', 0, 2), ('nutrition_logs', 'kcal', 0, 10000), ('nutrition_logs', 'protein_g', 0, 1000),
      ('nutrition_days', 'water_ml', 0, 15000), ('nutrition_days', 'hunger', 1, 5), ('nutrition_days', 'energy', 1, 5),
      ('nutrition_checkins', 'weight_kg', 20, 400), ('nutrition_checkins', 'feeling', 1, 5)
    ) as t(tbl, col, lo, hi)
    where tbl = p_table
  loop
    if out ? c.col then out := jsonb_set(out, array[c.col], public.clamp_num(out -> c.col, c.lo, c.hi)); end if;
  end loop;
  -- Modo de aproximación: solo los tres que existen; cualquier otra cosa = el ajuste del usuario.
  if p_table in ('routine_exercises', 'workout_exercises') and out ? 'warmup' then
    out := out || jsonb_build_object('warmup', public.clean_warmup(out ->> 'warmup'));
  end if;

  -- Alimentación: valores de lista y fechas de verdad. Una fila que no cuadra se descarta.
  if p_table = 'nutrition_intake' then
    if out ->> 'key' is distinct from 'yo' then return null; end if;
    out := out || jsonb_build_object(
      'sex', case when out ->> 'sex' in ('m', 'f') then out ->> 'sex' end,
      'activity', case when out ->> 'activity' in ('poca', 'ligera', 'media', 'alta') then out ->> 'activity' end,
      'goal', case when out ->> 'goal' in ('bajar', 'mantener', 'subir', 'recomponer') then out ->> 'goal' end,
      'consent_at', case when out ->> 'consent_at' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T' then left(out ->> 'consent_at', 30) end);
  elsif p_table = 'nutrition_logs' then
    if coalesce(out ->> 'date', '') !~ v_date or not coalesce(out ->> 'slot' = any (public.meal_slots()), false)
       or out ->> 'id' is distinct from (out ->> 'date') || ':' || (out ->> 'slot')
       or coalesce(out ->> 'status', '') not in ('ok', 'swap', 'skip') then
      return null;
    end if;
    out := out || jsonb_build_object('foods', case when out ->> 'foods' is not null then public.clean_foods(public.safe_json(out ->> 'foods'))::text end);
  elsif p_table = 'nutrition_days' then
    if coalesce(out ->> 'date', '') !~ v_date then return null; end if;
    if jsonb_typeof(public.safe_json(out ->> 'supplements')) is distinct from 'array' then out := out || '{"supplements": null}'::jsonb; end if;
  elsif p_table = 'nutrition_checkins' then
    if coalesce(out ->> 'week', '') !~ v_date then return null; end if;
  end if;
  return out;
end $$;

-- ───────────── 5. Acceso: lo activa el equipo ─────────────

/** Gimnasio de quien llama, si es del equipo de esa persona. */
create or replace function public.staff_gym_of(p_member uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid;
begin
  perform public.require_user();
  if p_member is null or not public.is_staff_of(p_member) then
    raise exception 'Solo para entrenadores del gimnasio de este miembro' using errcode = '42501';
  end if;
  select gym_id into v_gym from public.gym_members where user_id = auth.uid();
  return v_gym;
end $$;

create or replace function public.trainer_set_nutrition_access(p_member uuid, p_enabled boolean, p_until date default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.staff_gym_of(p_member);
  v_today date := public.bogota_today();
begin
  if coalesce(p_enabled, false) and (p_until is null or p_until < v_today or p_until > v_today + 400) then
    raise exception 'Escoge hasta cuándo (máximo un año)' using errcode = 'P0001';
  end if;
  insert into public.member_plans as mp (gym_id, member_id, nutrition_enabled, nutrition_until, nutrition_note, updated_by)
  values (v_gym, p_member, coalesce(p_enabled, false), p_until, nullif(left(trim(coalesce(p_note, '')), 300), ''), auth.uid())
  on conflict (member_id) do update set
    gym_id = excluded.gym_id, nutrition_enabled = excluded.nutrition_enabled,
    nutrition_until = coalesce(excluded.nutrition_until, mp.nutrition_until),
    nutrition_note = excluded.nutrition_note, updated_by = excluded.updated_by, updated_at = public.iso(now());
  perform public.log_event('nutrition_access', v_gym, p_member, jsonb_build_object('enabled', coalesce(p_enabled, false), 'until', p_until));
  return public.nutrition_access(p_member, true);
end $$;

/** Cómo se piden las fotos de las comidas a esta persona. */
create or replace function public.trainer_set_photo_mode(p_member uuid, p_mode text, p_slots text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := public.staff_gym_of(p_member);
begin
  if coalesce(p_mode, '') not in ('off', 'optional', 'required') or not (coalesce(p_slots, '{}') <@ public.meal_slots()) then
    raise exception 'Opción de fotos inválida' using errcode = 'P0001';
  end if;
  update public.member_plans set photo_mode = p_mode,
    photo_slots = case when p_mode = 'required' then (select coalesce(array_agg(distinct s), '{}') from unnest(p_slots) s) else '{}' end,
    updated_by = auth.uid(), updated_at = public.iso(now())
  where member_id = p_member and gym_id = v_gym;
  if not found then raise exception 'Primero actívale la alimentación' using errcode = 'P0001'; end if;
  perform public.log_event('nutrition_photos', v_gym, p_member, jsonb_build_object('mode', p_mode));
  return public.nutrition_access(p_member, true);
end $$;

/** Estado del acceso. La nota es solo para el equipo (p_staff). */
create or replace function public.nutrition_access(p_member uuid, p_staff boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object('active', nutrition_enabled and nutrition_until >= public.bogota_today(), 'until', nutrition_until,
                              'photo_mode', photo_mode, 'photo_slots', to_jsonb(photo_slots))
           || case when p_staff then jsonb_build_object('enabled', nutrition_enabled, 'note', nutrition_note, 'updated_at', updated_at) else '{}'::jsonb end
    from public.member_plans where member_id = p_member), '{"active": false}'::jsonb)
$$;

/** Mi acceso (el miembro). Sin la nota del entrenador. */
create or replace function public.my_plan() returns jsonb
language sql stable security definer set search_path = public as $$
  select public.nutrition_access(public.require_user(), false)
$$;

-- ───────────── 6. El plan ─────────────

/** Meta diaria: { kcal, protein_g, carbs_g, fat_g } en rangos posibles. */
create or replace function public.clean_goals(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'kcal') is distinct from 'number' or jsonb_typeof(p -> 'protein_g') is distinct from 'number'
     or jsonb_typeof(p -> 'carbs_g') is distinct from 'number' or jsonb_typeof(p -> 'fat_g') is distinct from 'number' then
    raise exception 'Faltan las metas del plan' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'kcal', round((public.clamp_num(p -> 'kcal', 500, 8000) #>> '{}')::numeric), 'protein_g', round((public.clamp_num(p -> 'protein_g', 0, 500) #>> '{}')::numeric),
    'carbs_g', round((public.clamp_num(p -> 'carbs_g', 0, 1200) #>> '{}')::numeric), 'fat_g', round((public.clamp_num(p -> 'fat_g', 0, 400) #>> '{}')::numeric));
end $$;

/** Comidas del plan: cada una con hasta 3 opciones (A, B, C) de hasta 15 alimentos. */
create or replace function public.clean_meals(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  m jsonb;
  out jsonb := '[]'::jsonb;
  seen text[] := '{}';
  v_slot text;
begin
  if jsonb_typeof(p) is distinct from 'array' then return out; end if;
  for m in select * from jsonb_array_elements(p) loop
    v_slot := m ->> 'slot';
    if v_slot is null or not (v_slot = any (public.meal_slots())) or v_slot = any (seen) or jsonb_typeof(m -> 'options') is distinct from 'array' then
      raise exception 'Hay una comida del plan que no se entiende' using errcode = 'P0001';
    end if;
    seen := seen || v_slot;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'slot', v_slot,
      'time', case when m ->> 'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then m ->> 'time' end,
      'note', nullif(left(trim(coalesce(m ->> 'note', '')), 200), ''),
      'options', (select coalesce(jsonb_agg(jsonb_build_object('foods', public.clean_foods(o -> 'foods')) order by n), '[]'::jsonb)
                  from jsonb_array_elements(m -> 'options') with ordinality as x(o, n) where n <= 3))));
  end loop;
  return out;
end $$;

/**
 * Guarda el plan de una persona (p_member) o una plantilla del gimnasio (p_member null; p_plan.id para cambiarla).
 * Por debajo de 1.200 kcal hay que escribir el motivo.
 */
create or replace function public.trainer_save_nutrition_plan(p_member uuid, p_plan jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_id uuid;
  g jsonb;
  r jsonb;
  v_reason text := nullif(left(trim(coalesce(p_plan ->> 'low_reason', '')), 300), '');
  v_name text := left(trim(coalesce(p_plan ->> 'name', '')), 80);
  v_goal text := case when p_plan ->> 'goal' in ('bajar', 'mantener', 'subir', 'recomponer') then p_plan ->> 'goal' else 'mantener' end;
  v_meals jsonb;
  v_supp jsonb;
  v_fiber int;
  v_water int;
begin
  select * into s from public.require_staff();
  if p_member is not null and not public.is_staff_of(p_member) then
    raise exception 'Solo para entrenadores del gimnasio de este miembro' using errcode = '42501';
  end if;
  if jsonb_typeof(p_plan) is distinct from 'object' then raise exception 'Plan inválido' using errcode = 'P0001'; end if;
  if octet_length(p_plan::text) > 50000 then raise exception 'El plan quedó demasiado grande: quita alguna opción' using errcode = '54000'; end if;
  if v_name = '' then v_name := 'Plan'; end if;

  g := public.clean_goals(p_plan);
  if jsonb_typeof(p_plan -> 'rest_day') = 'object' then r := public.clean_goals(p_plan -> 'rest_day'); end if;
  if least((g ->> 'kcal')::int, coalesce((r ->> 'kcal')::int, 9999)) < 1200 and length(coalesce(v_reason, '')) < 5 then
    raise exception 'Menos de 1.200 calorías: escribe el motivo' using errcode = 'P0001';
  end if;
  v_meals := public.clean_meals(p_plan -> 'meals');
  v_fiber := round((public.clamp_num(p_plan -> 'fiber_g', 0, 100) #>> '{}')::numeric);
  v_water := round((public.clamp_num(p_plan -> 'water_ml', 0, 10000) #>> '{}')::numeric);
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', left(coalesce(nullif(x ->> 'id', ''), 's' || n), 20), 'name', left(trim(x ->> 'name'), 60),
           'dose', nullif(left(trim(coalesce(x ->> 'dose', '')), 40), ''), 'when', nullif(left(trim(coalesce(x ->> 'when', '')), 60), ''))) order by n), '[]'::jsonb)
    into v_supp
  from jsonb_array_elements(case when jsonb_typeof(p_plan -> 'supplements') = 'array' then p_plan -> 'supplements' else '[]'::jsonb end) with ordinality as t(x, n)
  where n <= 15 and length(trim(coalesce(x ->> 'name', ''))) > 0;

  if p_member is not null then
    select id into v_id from public.nutrition_plans where member_id = p_member;
  elsif coalesce(p_plan ->> 'id', '') ~ '^[0-9a-f-]{36}$' then
    select id into v_id from public.nutrition_plans where id = (p_plan ->> 'id')::uuid and gym_id = s.gym_id and member_id is null;
    if v_id is null then raise exception 'Esa plantilla ya no existe' using errcode = '42501'; end if;
  elsif (select count(*) from public.nutrition_plans where gym_id = s.gym_id and member_id is null) >= 100 then
    raise exception 'Máximo 100 plantillas por gimnasio' using errcode = '54000';
  end if;

  insert into public.nutrition_plans as np (id, gym_id, member_id, name, goal, kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml, low_reason, rest_day,
                                            meals, supplements, notes, author_name, created_by)
  values (coalesce(v_id, gen_random_uuid()), s.gym_id, p_member, v_name, v_goal,
          (g ->> 'kcal')::int, (g ->> 'protein_g')::int, (g ->> 'carbs_g')::int, (g ->> 'fat_g')::int, v_fiber, v_water, v_reason, r,
          v_meals, v_supp, nullif(left(trim(coalesce(p_plan ->> 'notes', '')), 2000), ''),
          coalesce((select display_name from public.profiles where id = auth.uid()), ''), auth.uid())
  on conflict (id) do update set
    gym_id = excluded.gym_id, name = excluded.name, goal = excluded.goal, kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
    fat_g = excluded.fat_g, fiber_g = excluded.fiber_g, water_ml = excluded.water_ml, low_reason = excluded.low_reason, rest_day = excluded.rest_day,
    meals = excluded.meals, supplements = excluded.supplements, notes = excluded.notes, author_name = excluded.author_name,
    updated_at = public.iso(now()), rev = nextval('public.sync_rev')
  returning np.id into v_id;

  perform public.log_event(case when p_member is null then 'nutrition_template' else 'nutrition_plan' end, s.gym_id, p_member, jsonb_build_object('name', v_name, 'kcal', g -> 'kcal'));
  return v_id;
end $$;

create or replace function public.trainer_delete_nutrition_template(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  delete from public.nutrition_plans where id = p_id and gym_id = s.gym_id and member_id is null;
  if not found then raise exception 'Esa plantilla ya no existe' using errcode = '42501'; end if;
  perform public.log_event('nutrition_template_removed', s.gym_id, null);
end $$;

/** Plantillas del gimnasio (solo el equipo). */
create or replace function public.gym_nutrition_templates() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  return coalesce((select jsonb_agg(to_jsonb(p) - 'gym_id' - 'member_id' - 'created_by' - 'rev' order by p.name)
                   from public.nutrition_plans p where p.gym_id = s.gym_id and p.member_id is null), '[]'::jsonb);
end $$;

/** Lo que baja el miembro: su acceso y, si está activo y cambió, su plan. */
create or replace function public.my_nutrition(p_since bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  p public.nutrition_plans;
begin
  if not public.nutrition_active(uid) then return jsonb_build_object('access', public.nutrition_access(uid, false), 'rev', 0, 'plan', null); end if;
  select * into p from public.nutrition_plans where member_id = uid;
  return jsonb_build_object('access', public.nutrition_access(uid, false), 'rev', coalesce(p.rev, 0))
      || case when p.id is null then '{"plan": null}'::jsonb
              when p.rev > coalesce(p_since, 0) then jsonb_build_object('plan', to_jsonb(p) - 'gym_id' - 'member_id' - 'created_by' - 'rev' - 'low_reason')
              else '{}'::jsonb end; -- sin "plan" = no ha cambiado
end $$;

-- ───────────── 7. Lo que ve el equipo ─────────────

/** Desde qué día puede ver el equipo los registros de esta persona. Null = no ha autorizado. */
create or replace function public.nutrition_visible_from(p_member uuid) returns date
language sql stable security definer set search_path = public as $$
  select (consent_at::timestamptz at time zone 'America/Bogota')::date from public.nutrition_intake
  where user_id = p_member and key = 'yo' and consent_at is not null
$$;

/** La alimentación de un miembro. Con el plan vencido o sin autorización, solo el acceso y el plan (que son del equipo). */
create or replace function public.member_nutrition(p_member uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_gym uuid := public.staff_gym_of(p_member);
  v_from date := public.nutrition_visible_from(p_member);
  v_out jsonb;
begin
  v_out := jsonb_build_object(
    'access', public.nutrition_access(p_member, true),
    'consent', v_from is not null,
    'plan', (select to_jsonb(p) - 'gym_id' - 'created_by' - 'rev' from public.nutrition_plans p where p.member_id = p_member and p.gym_id = v_gym));
  if not public.nutrition_active(p_member) or v_from is null then return v_out; end if;

  if not exists (select 1 from public.audit_log where user_id = auth.uid() and action = 'nutrition_viewed' and target = p_member and at > now() - interval '30 minutes') then
    perform public.log_event('nutrition_viewed', v_gym, p_member);
  end if;
  v_from := greatest(v_from, public.bogota_today() - 28);
  return v_out || jsonb_build_object(
    'since', public.nutrition_visible_from(p_member),
    'intake', (select to_jsonb(i) - 'user_id' - 'rev' - 'key' from public.nutrition_intake i where i.user_id = p_member and i.key = 'yo'),
    'logs', coalesce((select jsonb_agg(to_jsonb(l) - 'user_id' - 'rev' - 'deleted_at' order by l.date desc, l.taken_at desc)
                      from public.nutrition_logs l where l.user_id = p_member and l.deleted_at is null and l.date >= v_from::text), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(to_jsonb(d) - 'user_id' - 'rev' order by d.date desc)
                      from public.nutrition_days d where d.user_id = p_member and d.date >= v_from::text), '[]'::jsonb),
    'checkins', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' - 'rev' order by c.week desc)
                          from (select * from public.nutrition_checkins where user_id = p_member and week >= (public.nutrition_visible_from(p_member) - 7)::text order by week desc limit 12) c), '[]'::jsonb),
    'weights', public.recent_weights(p_member));
end $$;

/** Peso de los últimos 60 días, del más viejo al más nuevo: [{ at, kg }]. */
create or replace function public.recent_weights(p_member uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', measured_at, 'kg', weight_kg) order by measured_at), '[]'::jsonb)
  from public.body_measurements
  where user_id = p_member and deleted_at is null and weight_kg is not null and measured_at >= public.iso(now() - interval '60 days')
$$;

/**
 * Resumen del equipo para las alertas: quién vence, quién cumple y a quién no le cuadra el peso.
 * Puntos por comida: cumplida o cambiada por otra opción del plan = 1; otra cosa = 0,5; no comió = 0.
 * Cuenta días completos (hoy no), desde que hay plan y autorización.
 */
create or replace function public.gym_nutrition_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s record;
  v_today date := public.bogota_today();
begin
  select * into s from public.require_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'user_id', x.member_id, 'until', x.nutrition_until, 'active', x.nutrition_until >= v_today, 'consent', x.visible is not null,
      'has_plan', x.plan_id is not null, 'goal', x.goal, 'meals', x.meals,
      'days7', greatest(least(v_today - x.start, 7), 0), 'days21', greatest(least(v_today - x.start, 21), 0),
      'points7', case when x.nutrition_until >= v_today then pts.p7 end, 'points21', case when x.nutrition_until >= v_today then pts.p21 end,
      'weights', case when x.nutrition_until >= v_today and x.visible is not null then public.recent_weights(x.member_id) else '[]'::jsonb end))
    from (
      select mp.member_id, mp.nutrition_until, p.id as plan_id, p.goal, coalesce(jsonb_array_length(p.meals), 0) as meals,
             public.nutrition_visible_from(mp.member_id) as visible,
             greatest(public.nutrition_visible_from(mp.member_id), (p.created_at::timestamptz at time zone 'America/Bogota')::date) as start
      from public.member_plans mp left join public.nutrition_plans p on p.member_id = mp.member_id
      where mp.gym_id = s.gym_id and mp.nutrition_enabled and mp.nutrition_until >= v_today - 14
    ) x
    left join lateral (
      select coalesce(sum(v) filter (where l.date >= (v_today - 7)::text), 0) as p7, coalesce(sum(v), 0) as p21
      from (select date, case when status = 'ok' or (status = 'swap' and option is not null) then 1 when status = 'swap' then 0.5 else 0 end as v
            from public.nutrition_logs
            where user_id = x.member_id and deleted_at is null and date < v_today::text and date >= greatest(x.start, v_today - 21)::text) l
    ) pts on true), '[]'::jsonb);
end $$;

/** Igual que en 0007, más el estado de su alimentación (para la ficha). */
create or replace function public.member_detail(p_member uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_gym uuid;
begin
  if not public.is_staff_of(p_member) then
    raise exception 'Solo para entrenadores del gimnasio de este miembro' using errcode = '42501';
  end if;
  select gym_id into v_gym from public.gym_members where user_id = uid;
  if not exists (select 1 from public.audit_log where user_id = uid and action = 'member_viewed'
                 and target = p_member and at > now() - interval '30 minutes') then
    perform public.log_event('member_viewed', v_gym, p_member);
  end if;
  return public.member_detail_data(p_member)
      || jsonb_build_object(
           'nutrition', public.nutrition_access(p_member, true),
           'role', (select role from public.gym_members where user_id = p_member and gym_id = v_gym),
           -- Videos que el equipo puso solo para esta persona.
           'media', coalesce((
             select jsonb_agg(jsonb_build_object('exercise_id', mm.exercise_id, 'video_path', mm.video_path, 'poster_path', mm.poster_path,
                                                 'media_off', mm.media_off, 'updated_at', mm.updated_at) order by mm.updated_at desc)
             from public.member_media mm where mm.member_id = p_member and mm.gym_id = v_gym), '[]'::jsonb));
end $$;

-- ───────────── 8. Alimentos del gimnasio ─────────────

create or replace function public.gym_save_food(p_food_id text, p_patch jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_id text := nullif(trim(coalesce(p_food_id, '')), '');
  v_name text := left(trim(coalesce(p_patch ->> 'name', '')), 80);
  n record;
begin
  select * into s from public.require_staff();
  if jsonb_typeof(p_patch) is distinct from 'object' then raise exception 'Alimento inválido' using errcode = 'P0001'; end if;
  if v_id is not null and not exists (select 1 from public.gym_foods where gym_id = s.gym_id and food_id = v_id) then
    raise exception 'Alimento inválido' using errcode = '42501';
  end if;
  if v_id is not null and p_patch ->> 'hidden' in ('true', 'false') and not p_patch ? 'name' then
    update public.gym_foods set hidden = (p_patch ->> 'hidden')::boolean, updated_by = auth.uid(), updated_at = public.iso(now()) where gym_id = s.gym_id and food_id = v_id;
  else
    if length(v_name) < 2 then raise exception 'Ponle nombre al alimento' using errcode = 'P0001'; end if;
    if exists (select 1 from unnest(array['kcal', 'protein', 'carbs', 'fat']) k where jsonb_typeof(p_patch -> k) is distinct from 'number') then
      raise exception 'Faltan datos del alimento' using errcode = 'P0001';
    end if;
    if v_id is null then
      if (select count(*) from public.gym_foods where gym_id = s.gym_id) >= 300 then raise exception 'Máximo 300 alimentos propios' using errcode = '54000'; end if;
      v_id := 'f-' || gen_random_uuid()::text;
    end if;
    select (public.clamp_num(p_patch -> 'kcal', 0, 900) #>> '{}')::real as kcal, (public.clamp_num(p_patch -> 'protein', 0, 100) #>> '{}')::real as protein,
           (public.clamp_num(p_patch -> 'carbs', 0, 100) #>> '{}')::real as carbs, (public.clamp_num(p_patch -> 'fat', 0, 100) #>> '{}')::real as fat,
           coalesce(case when jsonb_typeof(p_patch -> 'fiber') = 'number' then (public.clamp_num(p_patch -> 'fiber', 0, 100) #>> '{}')::real end, 0) as fiber,
           nullif(left(trim(coalesce(p_patch ->> 'measure', '')), 30), '') as measure,
           case when jsonb_typeof(p_patch -> 'measure_g') = 'number' then (public.clamp_num(p_patch -> 'measure_g', 1, 2000) #>> '{}')::real end as measure_g into n;
    insert into public.gym_foods (gym_id, food_id, name, grp, kcal, protein, carbs, fat, fiber, measure, measure_g, updated_by)
    values (s.gym_id, v_id, v_name, coalesce(nullif(left(trim(coalesce(p_patch ->> 'grp', '')), 40), ''), 'Otros'), n.kcal, n.protein, n.carbs, n.fat, n.fiber,
            case when n.measure_g is not null then n.measure end, case when n.measure is not null then n.measure_g end, auth.uid())
    on conflict (gym_id, food_id) do update set
      name = excluded.name, grp = excluded.grp, kcal = excluded.kcal, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat, fiber = excluded.fiber,
      measure = excluded.measure, measure_g = excluded.measure_g, hidden = false, updated_by = excluded.updated_by, updated_at = public.iso(now());
  end if;
  update public.gyms set catalog_rev = nextval('public.sync_rev') where id = s.gym_id;
  perform public.log_event('food_saved', s.gym_id, null, jsonb_build_object('name', v_name));
  return v_id;
end $$;

/** Igual que en 0007, más los alimentos propios del gimnasio (solo cuando algo cambió). */
create or replace function public.gym_catalog(p_since bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g record;
begin
  select gy.* into g from public.gym_members gm join public.gyms gy on gy.id = gm.gym_id where gm.user_id = public.require_user();
  if g.id is null then return null; end if;
  return jsonb_build_object(
    'gym_id', g.id, 'gym_name', g.name, 'rev', g.catalog_rev, 'demo_media', g.demo_media,
    'rows', case when p_since = 0 or g.catalog_rev > p_since then coalesce(
      (select jsonb_agg(to_jsonb(e) - 'gym_id' - 'updated_by' order by e.exercise_id)
         from public.gym_exercises e where e.gym_id = g.id), '[]'::jsonb) end,
    'foods', case when p_since = 0 or g.catalog_rev > p_since then coalesce(
      (select jsonb_agg(to_jsonb(f) - 'gym_id' - 'updated_by' - 'updated_at' order by f.food_id)
         from public.gym_foods f where f.gym_id = g.id), '[]'::jsonb) end,
    -- Lo que el entrenador puso solo para quien llama. Va siempre: son pocas filas y nadie ve las de otro.
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('exercise_id', mm.exercise_id, 'video_path', mm.video_path, 'poster_path', mm.poster_path,
                                          'media_off', mm.media_off) order by mm.exercise_id)
      from public.member_media mm where mm.member_id = auth.uid() and mm.gym_id = g.id), '[]'::jsonb));
end $$;

-- ───────────── 9. Fotos de comidas (las usan las políticas de 0010) ─────────────

create or replace function public.storage_my_meals(p_folder text) returns boolean
language sql stable security definer set search_path = public as $$ select p_folder = auth.uid()::text $$;

/** Ve las fotos de comidas: la persona, o el equipo de su gimnasio mientras el plan esté activo y autorizado. */
create or replace function public.storage_see_meals(p_folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_folder = auth.uid()::text then true
    when p_folder ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      public.is_staff_of(p_folder::uuid) and public.nutrition_active(p_folder::uuid) and public.nutrition_visible_from(p_folder::uuid) is not null
    else false end
$$;

/** Sube fotos solo la persona, en su carpeta y con el plan activo. */
create or replace function public.storage_add_meals(p_folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_folder = auth.uid()::text and public.nutrition_active(auth.uid())
$$;

-- ───────────── 10. Permisos ─────────────
revoke all on function
  public.bogota_today(), public.nutrition_active(uuid), public.nutrition_intake_guard(), public.nutrition_log_guard(), public.nutrition_forget_consent(),
  public.meal_slots(), public.clean_foods(jsonb), public.safe_json(text), public.clean_row(text, jsonb), public.staff_gym_of(uuid),
  public.nutrition_access(uuid, boolean), public.clean_goals(jsonb), public.clean_meals(jsonb), public.nutrition_visible_from(uuid), public.recent_weights(uuid),
  public.trainer_set_nutrition_access(uuid, boolean, date, text), public.trainer_set_photo_mode(uuid, text, text[]), public.my_plan(),
  public.trainer_save_nutrition_plan(uuid, jsonb), public.trainer_delete_nutrition_template(uuid), public.gym_nutrition_templates(),
  public.my_nutrition(bigint), public.member_nutrition(uuid), public.gym_nutrition_overview(), public.gym_save_food(text, jsonb), public.gym_catalog(bigint), public.member_detail(uuid),
  public.storage_my_meals(text), public.storage_see_meals(text), public.storage_add_meals(text)
from public, anon, authenticated;
grant execute on function
  public.trainer_set_nutrition_access(uuid, boolean, date, text), public.trainer_set_photo_mode(uuid, text, text[]), public.my_plan(),
  public.trainer_save_nutrition_plan(uuid, jsonb), public.trainer_delete_nutrition_template(uuid), public.gym_nutrition_templates(),
  public.my_nutrition(bigint), public.member_nutrition(uuid), public.gym_nutrition_overview(), public.gym_save_food(text, jsonb), public.gym_catalog(bigint), public.member_detail(uuid),
  public.storage_my_meals(text), public.storage_see_meals(text), public.storage_add_meals(text)
to authenticated;
