-- Fierro — fase 4: seguridad (revisión contra los 15 ataques típicos) y biblioteca de ejercicios por gimnasio.
-- Las políticas de Storage del bucket "gimnasio" están en 0004_storage_gimnasio.sql.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. Registro de actividad (ataque 15: "semanas sin logs").
--    Supabase gratis guarda sus logs solo 1 día; este registro queda en la base.
-- ═══════════════════════════════════════════════════════════════════════════
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  gym_id uuid,
  action text not null,
  target uuid,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_gym_at on public.audit_log (gym_id, at desc);
create index if not exists audit_log_user_action_at on public.audit_log (user_id, action, at desc);
alter table public.audit_log enable row level security;

create or replace function public.log_event(p_action text, p_gym uuid, p_target uuid, p_detail jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (user_id, gym_id, action, target, detail)
  values (auth.uid(), p_gym, p_action, p_target, coalesce(p_detail, '{}'::jsonb))
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. Códigos con azar criptográfico (ataque 9: fuerza bruta).
--    gen_random_uuid() usa el generador seguro de Postgres; random() no.
--    Código de miembros: 6 letras. Código de entrenadores: 10 (≈ 8×10^14 combinaciones).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.random_code(n integer) returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- 31 símbolos, sin 0/O ni 1/I/L
  b bytea;
  out text := '';
  i integer;
begin
  while length(out) < n loop
    b := uuid_send(gen_random_uuid());
    for i in 0..15 loop
      continue when i in (6, 8); -- bytes de versión y variante del UUID: no son aleatorios
      if get_byte(b, i) < 248 and length(out) < n then -- 248 = 31×8: sin sesgo
        out := out || substr(alphabet, 1 + get_byte(b, i) % 31, 1);
      end if;
    end loop;
  end loop;
  return out;
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. Registro: el nombre viene del celular, se limita (ataque 2: nada de roles desde el registro;
--    el rol SOLO sale de gym_members, que solo cambian estas funciones).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(trim(coalesce(new.raw_user_meta_data ->> 'name', '')), 60))
  on conflict (id) do nothing;
  return new;
end $$;

-- Ajustes válidos siempre (un valor raro no puede tumbar el panel del entrenador).
alter table public.profiles drop constraint if exists profiles_settings_ok;
alter table public.profiles add constraint profiles_settings_ok check (
  (settings ->> 'weekly_goal' is null or settings ->> 'weekly_goal' ~ '^[1-7]$')
  and (settings ->> 'unit' is null or settings ->> 'unit' in ('kg', 'lb'))
  and pg_column_size(settings) < 16000
);

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. Lo que sube el celular se valida en el servidor (ataque 6: "editar el precio";
--    nunca se confía en lo que manda el cliente).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.clamp_num(p jsonb, lo numeric, hi numeric) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p) = 'number' then to_jsonb(least(greatest((p #>> '{}')::numeric, lo), hi)) else p end
$$;

/** Limpia una fila: textos de máximo 1.000 caracteres, números en rangos posibles, ids razonables. Null = descartar. */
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
  return out;
end $$;

/** Solo ajustes conocidos y con valores válidos. */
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
       or (k = 'reeval_weeks' and v ~ '^[0-9]{1,2}$')
       or (k in ('gym', 'tips_seen')) then
      out := out || jsonb_build_object(k, v);
    end if;
  end loop;
  return out;
end $$;

create or replace function public.sync_push(p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  t record;
  r jsonb;
  n integer := 0;
  v_total integer := 0;
begin
  -- Ataque 8/abuso: nada de subidas gigantes (el celular manda de a 400 filas).
  if octet_length(p_changes::text) > 5000000 then
    raise exception 'Demasiados datos en una sola subida' using errcode = '54000';
  end if;
  select coalesce(sum(jsonb_array_length(value)), 0) into v_total
  from jsonb_each(coalesce(p_changes -> 'tables', '{}'::jsonb)) where jsonb_typeof(value) = 'array';
  if v_total > 2000 then
    raise exception 'Demasiadas filas en una sola subida' using errcode = '54000';
  end if;

  for t in select name from public.sync_tables order by sort loop
    continue when jsonb_typeof(p_changes -> 'tables' -> t.name) is distinct from 'array';
    for r in select * from jsonb_array_elements(p_changes -> 'tables' -> t.name) loop
      r := public.clean_row(t.name, r);
      continue when r is null;

      -- Las rutinas del entrenador las controla el servidor: el miembro no puede editarlas,
      -- ni hacerse pasar por su entrenador marcando una rutina propia como "del entrenador".
      if t.name = 'routines' then
        r := r - 'assigned_by' - 'assigned_by_name' - 'note';
        continue when exists (select 1 from public.routines x where x.id = r ->> 'id' and x.assigned_by is not null);
      elsif t.name = 'routine_exercises' then
        continue when exists (select 1 from public.routines x where x.id = r ->> 'routine_id' and x.assigned_by is not null)
                   or exists (select 1 from public.routine_exercises y join public.routines x on x.id = y.routine_id
                              where y.id = r ->> 'id' and x.assigned_by is not null);
      end if;

      perform public.sync_upsert(t.name, r, uid);
      n := n + 1;
    end loop;
  end loop;

  if p_changes ? 'settings' and length(coalesce(p_changes ->> 'settings_updated_at', '')) between 10 and 40 then
    update public.profiles
       set settings = public.clean_settings(p_changes -> 'settings'),
           settings_updated_at = p_changes ->> 'settings_updated_at',
           settings_rev = nextval('public.sync_rev')
     where id = uid
       and (settings_updated_at is null or settings_updated_at <= p_changes ->> 'settings_updated_at');
  end if;

  return jsonb_build_object('applied', n);
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. Gimnasio: unirse con límite de intentos, dueño con control total, registro de todo.
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.create_gym(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_id uuid;
begin
  if exists (select 1 from public.gym_members where user_id = uid) then
    raise exception 'Ya perteneces a un gimnasio' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Ponle nombre al gimnasio' using errcode = 'P0001';
  end if;
  insert into public.gyms (name, member_code, trainer_code, owner_id)
  values (left(trim(p_name), 60), public.random_code(6), public.random_code(10), uid)
  returning id into v_id;
  insert into public.gym_members (gym_id, user_id, role) values (v_id, uid, 'owner');
  perform public.log_event('gym_created', v_id, uid);
  return public.my_gym();
end $$;

/** Unirse con código. Máximo 5 códigos equivocados cada 15 minutos por cuenta. */
create or replace function public.join_gym(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  g record;
  v_role text;
begin
  if (select count(*) from public.audit_log
       where user_id = uid and action = 'join_failed' and at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('error', 'Demasiados códigos equivocados. Espera 15 minutos y vuelve a intentar.');
  end if;
  select * into g from public.gyms where v_code <> '' and (member_code = v_code or trainer_code = v_code);
  if g.id is null then
    -- Se devuelve el error (sin excepción) para que el intento fallido quede registrado.
    perform public.log_event('join_failed', null, null);
    return jsonb_build_object('error', 'Ese código no existe. Revísalo con tu entrenador.');
  end if;
  v_role := case when g.trainer_code = v_code then 'trainer' else 'member' end;
  if exists (select 1 from public.gym_members where user_id = uid and gym_id <> g.id) then
    raise exception 'Ya perteneces a otro gimnasio. Sal de ese primero' using errcode = 'P0001';
  end if;
  insert into public.gym_members (gym_id, user_id, role) values (g.id, uid, v_role)
  on conflict (gym_id, user_id) do update
    set role = case when public.gym_members.role = 'owner' then 'owner' else excluded.role end;
  perform public.log_event('joined', g.id, uid, jsonb_build_object('role', v_role));
  return public.my_gym();
end $$;

create or replace function public.leave_gym() returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_gym uuid;
begin
  if exists (select 1 from public.gym_members where user_id = uid and role = 'owner') then
    raise exception 'El dueño no puede salir de su propio gimnasio' using errcode = 'P0001';
  end if;
  delete from public.gym_members where user_id = uid returning gym_id into v_gym;
  if v_gym is not null then perform public.log_event('left', v_gym, uid); end if;
end $$;

/** Rol de quien llama en su gimnasio (o error si no es del equipo). */
create or replace function public.require_staff(out gym_id uuid, out role text)
language plpgsql stable security definer set search_path = public as $$
begin
  select gm.gym_id, gm.role into gym_id, role from public.gym_members gm where gm.user_id = public.require_user();
  if role is null or role not in ('trainer', 'owner') then
    raise exception 'Solo para entrenadores del gimnasio' using errcode = '42501';
  end if;
end $$;

/** El dueño cambia un código (por ejemplo, si se filtró). Los que ya entraron siguen dentro. */
create or replace function public.regenerate_code(p_which text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  if s.role <> 'owner' then raise exception 'Solo el dueño puede cambiar los códigos' using errcode = '42501'; end if;
  if p_which = 'member' then
    update public.gyms set member_code = public.random_code(6) where id = s.gym_id;
  elsif p_which = 'trainer' then
    update public.gyms set trainer_code = public.random_code(10) where id = s.gym_id;
  else
    raise exception 'Código inválido' using errcode = 'P0001';
  end if;
  perform public.log_event('code_changed', s.gym_id, null, jsonb_build_object('which', p_which));
  return public.my_gym();
end $$;

/** El dueño vuelve entrenador a un miembro o al revés. */
create or replace function public.set_member_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  if s.role <> 'owner' then raise exception 'Solo el dueño cambia roles' using errcode = '42501'; end if;
  if p_role not in ('member', 'trainer') then raise exception 'Rol inválido' using errcode = 'P0001'; end if;
  update public.gym_members set role = p_role
   where gym_id = s.gym_id and user_id = p_user and role <> 'owner';
  if not found then raise exception 'Esa persona no está en tu gimnasio' using errcode = '42501'; end if;
  perform public.log_event('role_changed', s.gym_id, p_user, jsonb_build_object('role', p_role));
end $$;

/** Sacar a alguien del gimnasio: el entrenador saca miembros; el dueño, también entrenadores. */
create or replace function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_role text;
begin
  select * into s from public.require_staff();
  select role into v_role from public.gym_members where gym_id = s.gym_id and user_id = p_user;
  if v_role is null then raise exception 'Esa persona no está en tu gimnasio' using errcode = '42501'; end if;
  if v_role = 'owner' then raise exception 'Al dueño no se le puede sacar' using errcode = '42501'; end if;
  if v_role = 'trainer' and s.role <> 'owner' then raise exception 'Solo el dueño saca entrenadores' using errcode = '42501'; end if;
  delete from public.gym_members where gym_id = s.gym_id and user_id = p_user;
  perform public.log_event('removed', s.gym_id, p_user, jsonb_build_object('role', v_role));
end $$;

/** El dueño le pasa el gimnasio a un entrenador (y queda como entrenador). */
create or replace function public.transfer_ownership(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  if s.role <> 'owner' then raise exception 'Solo el dueño' using errcode = '42501'; end if;
  if not exists (select 1 from public.gym_members where gym_id = s.gym_id and user_id = p_user and role = 'trainer') then
    raise exception 'El nuevo dueño tiene que ser entrenador del gimnasio' using errcode = 'P0001';
  end if;
  update public.gym_members set role = 'trainer' where gym_id = s.gym_id and user_id = auth.uid();
  update public.gym_members set role = 'owner' where gym_id = s.gym_id and user_id = p_user;
  update public.gyms set owner_id = p_user where id = s.gym_id;
  perform public.log_event('owner_changed', s.gym_id, p_user);
  return public.my_gym();
end $$;

/** Lo que ha pasado en el gimnasio (solo el dueño): quién entró, salió, vio fichas, cambió rutinas o videos. */
create or replace function public.gym_activity(p_limit integer default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  if s.role <> 'owner' then raise exception 'Solo el dueño ve la actividad' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', public.iso(a.at), 'action', a.action, 'detail', a.detail,
             'actor', coalesce(nullif(pa.display_name, ''), 'Cuenta eliminada'),
             'target', case when a.target is null then null else coalesce(nullif(pt.display_name, ''), 'Cuenta eliminada') end)
           order by a.at desc)
    from (select * from public.audit_log where gym_id = s.gym_id order by at desc limit least(greatest(p_limit, 1), 200)) a
    left join public.profiles pa on pa.id = a.user_id
    left join public.profiles pt on pt.id = a.target), '[]'::jsonb);
end $$;

-- Ver la ficha de un miembro queda registrado (máximo una vez cada 30 min por entrenador y miembro).
alter function public.member_detail(uuid) rename to member_detail_data;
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
      || jsonb_build_object('role', (select role from public.gym_members where user_id = p_member and gym_id = v_gym));
end $$;

-- Rutinas del entrenador: se registran.
alter function public.trainer_save_routine(uuid, jsonb) rename to trainer_save_routine_impl;
create or replace function public.trainer_save_routine(p_member uuid, p_routine jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  if octet_length(coalesce(p_routine, '{}'::jsonb)::text) > 100000
     or jsonb_array_length(coalesce(p_routine -> 'exercises', '[]'::jsonb)) > 40 then
    raise exception 'Rutina demasiado grande (máximo 40 ejercicios)' using errcode = '54000';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_routine -> 'exercises', '[]'::jsonb)) e
             where length(coalesce(e ->> 'exercise_id', '')) not between 1 and 80) then
    raise exception 'Ejercicio inválido' using errcode = 'P0001';
  end if;
  v_id := public.trainer_save_routine_impl(p_member, p_routine);
  perform public.log_event('routine_assigned', (select gym_id from public.gym_members where user_id = auth.uid()), p_member,
                           jsonb_build_object('name', left(p_routine ->> 'name', 60)));
  return v_id;
end $$;

alter function public.trainer_delete_routine(uuid, text) rename to trainer_delete_routine_impl;
create or replace function public.trainer_delete_routine(p_member uuid, p_routine_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.trainer_delete_routine_impl(p_member, p_routine_id);
  perform public.log_event('routine_removed', (select gym_id from public.gym_members where user_id = auth.uid()), p_member);
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. Borrar mi cuenta (Ley 1581 de 2012: la persona puede pedir que se borren sus datos).
--    Las fotos se borran antes desde la app (Storage no se borra con SQL).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  g record;
begin
  select gym_id, role into g from public.gym_members where user_id = uid;
  if g.role = 'owner' then
    if exists (select 1 from public.gym_members where gym_id = g.gym_id and user_id <> uid) then
      raise exception 'Eres el dueño del gimnasio. Antes de borrar tu cuenta, pásale el gimnasio a un entrenador.' using errcode = 'P0001';
    end if;
    delete from public.gyms where id = g.gym_id;
  end if;
  perform public.log_event('account_deleted', g.gym_id, uid);
  delete from auth.users where id = uid; -- borra en cascada perfil, entrenos, rutinas, medidas, logros
end $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. Biblioteca de ejercicios del gimnasio.
--    Cada gimnasio guarda SOLO sus cambios sobre el catálogo base: video propio, nombre,
--    indicaciones, oculto, o ejercicios nuevos (id "g-…"). Lo demás queda como viene.
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.gyms add column if not exists catalog_rev bigint not null default 0;
alter table public.gyms add column if not exists demo_media boolean not null default true;

create table if not exists public.gym_exercises (
  gym_id uuid not null references public.gyms(id) on delete cascade,
  exercise_id text not null check (exercise_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  custom boolean not null default false,
  hidden boolean not null default false,
  name text check (char_length(name) <= 80),
  notes text check (char_length(notes) <= 500),
  body_part text check (char_length(body_part) <= 40),
  equipment text check (char_length(equipment) <= 40),
  target text check (char_length(target) <= 40),
  kind text check (kind in ('comp', 'iso', 'cardio')),
  video_path text check (char_length(video_path) <= 200),
  poster_path text check (char_length(poster_path) <= 200),
  video_version integer not null default 0,
  updated_at text not null default public.iso(now()),
  updated_by uuid,
  primary key (gym_id, exercise_id)
);
alter table public.gym_exercises enable row level security;

/** Lo que cambió el gimnasio. Solo manda la lista si cambió desde p_since (o si p_since = 0). */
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
         from public.gym_exercises e where e.gym_id = g.id), '[]'::jsonb) end);
end $$;

/**
 * Guarda los cambios de un ejercicio (p_exercise_id = null crea uno nuevo del gimnasio).
 * p_patch: name, notes, hidden, kind, body_part, equipment, target, video_path, poster_path.
 * Las rutas de video solo pueden estar en la carpeta de ESTE gimnasio y ESTE ejercicio.
 */
create or replace function public.gym_save_exercise(p_exercise_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_id text := nullif(trim(coalesce(p_exercise_id, '')), '');
  v_custom boolean;
  v_old record;
  v_existed boolean;
  r public.gym_exercises;
  v_prefix text;
begin
  select * into s from public.require_staff();
  if jsonb_typeof(p_patch) <> 'object' then raise exception 'Cambios inválidos' using errcode = 'P0001'; end if;

  if v_id is null then
    if length(trim(coalesce(p_patch ->> 'name', ''))) < 2 then
      raise exception 'Ponle nombre al ejercicio' using errcode = 'P0001';
    end if;
    if (select count(*) from public.gym_exercises where gym_id = s.gym_id and custom) >= 500 then
      raise exception 'Máximo 500 ejercicios propios por gimnasio' using errcode = '54000';
    end if;
    v_id := 'g-' || gen_random_uuid()::text;
    v_custom := true;
  else
    if v_id !~ '^[A-Za-z0-9_-]{1,80}$' then raise exception 'Ejercicio inválido' using errcode = 'P0001'; end if;
    v_custom := v_id like 'g-%';
    if v_custom and not exists (select 1 from public.gym_exercises where gym_id = s.gym_id and exercise_id = v_id) then
      raise exception 'Ejercicio inválido' using errcode = '42501';
    end if;
  end if;

  v_prefix := '^' || s.gym_id::text || '/' || v_id || '/[0-9]{10,16}-[a-z0-9]{6,12}\.';
  if p_patch ? 'video_path' and p_patch ->> 'video_path' is not null and p_patch ->> 'video_path' !~ (v_prefix || '(mp4|mov)$') then
    raise exception 'Ruta de video inválida' using errcode = '42501';
  end if;
  if p_patch ? 'poster_path' and p_patch ->> 'poster_path' is not null and p_patch ->> 'poster_path' !~ (v_prefix || 'jpg$') then
    raise exception 'Ruta de imagen inválida' using errcode = '42501';
  end if;

  select video_path, poster_path into v_old from public.gym_exercises where gym_id = s.gym_id and exercise_id = v_id;
  v_existed := found;

  insert into public.gym_exercises (gym_id, exercise_id, custom, name, updated_by)
  values (s.gym_id, v_id, v_custom, case when v_custom then left(trim(p_patch ->> 'name'), 80) end, auth.uid())
  on conflict (gym_id, exercise_id) do nothing;

  update public.gym_exercises e set
    name = case when p_patch ? 'name'
                then coalesce(nullif(left(trim(p_patch ->> 'name'), 80), ''), case when e.custom then e.name end)
                else e.name end,
    notes = case when p_patch ? 'notes' then nullif(left(trim(p_patch ->> 'notes'), 500), '') else e.notes end,
    hidden = case when p_patch ->> 'hidden' in ('true', 'false') then (p_patch ->> 'hidden')::boolean else e.hidden end,
    kind = case when p_patch ? 'kind' and (p_patch ->> 'kind' is null or p_patch ->> 'kind' in ('comp', 'iso', 'cardio'))
                then p_patch ->> 'kind' else e.kind end,
    body_part = case when p_patch ? 'body_part' then nullif(left(trim(p_patch ->> 'body_part'), 40), '') else e.body_part end,
    equipment = case when p_patch ? 'equipment' then nullif(left(trim(p_patch ->> 'equipment'), 40), '') else e.equipment end,
    target = case when p_patch ? 'target' then nullif(left(trim(p_patch ->> 'target'), 40), '') else e.target end,
    video_path = case when p_patch ? 'video_path' then p_patch ->> 'video_path' else e.video_path end,
    poster_path = case when p_patch ? 'video_path' then p_patch ->> 'poster_path' else e.poster_path end,
    video_version = case when p_patch ? 'video_path' then e.video_version + 1 else e.video_version end,
    updated_at = public.iso(now()),
    updated_by = auth.uid()
  where e.gym_id = s.gym_id and e.exercise_id = v_id
  returning * into r;

  update public.gyms set catalog_rev = nextval('public.sync_rev') where id = s.gym_id;
  perform public.log_event('exercise_saved', s.gym_id, null, jsonb_build_object(
    'exercise_id', v_id, 'name', coalesce(r.name, ''), 'video', p_patch ? 'video_path', 'hidden', r.hidden, 'new', v_custom and not v_existed));

  return to_jsonb(r) - 'gym_id' - 'updated_by' || jsonb_build_object(
    -- Archivos viejos que la app debe borrar del Storage (si se cambió el video).
    'replaced', case when p_patch ? 'video_path' and v_existed and v_old.video_path is not null
                     then jsonb_build_array(v_old.video_path, v_old.poster_path) else '[]'::jsonb end);
end $$;

/** Deja un ejercicio del catálogo base como venía (los propios del gimnasio se ocultan, no se borran). */
create or replace function public.gym_reset_exercise(p_exercise_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_old record;
begin
  select * into s from public.require_staff();
  if coalesce(p_exercise_id, '') like 'g-%' then
    raise exception 'Los ejercicios creados por el gimnasio se ocultan, no se restablecen' using errcode = 'P0001';
  end if;
  delete from public.gym_exercises where gym_id = s.gym_id and exercise_id = p_exercise_id
  returning video_path, poster_path into v_old;
  update public.gyms set catalog_rev = nextval('public.sync_rev') where id = s.gym_id;
  perform public.log_event('exercise_reset', s.gym_id, null, jsonb_build_object('exercise_id', p_exercise_id));
  return jsonb_build_object('replaced', case when v_old.video_path is not null
                                             then jsonb_build_array(v_old.video_path, v_old.poster_path) else '[]'::jsonb end);
end $$;

/** Mostrar u ocultar los GIF de demostración en los ejercicios sin video propio. */
create or replace function public.gym_set_demo_media(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  update public.gyms set demo_media = coalesce(p_on, true), catalog_rev = nextval('public.sync_rev') where id = s.gym_id;
  perform public.log_event('demo_media', s.gym_id, null, jsonb_build_object('on', coalesce(p_on, true)));
end $$;

-- Para las reglas de Storage (0004): ¿quien llama es del gimnasio dueño de esa carpeta?
create or replace function public.storage_gym_member(p_gym text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gym_members where user_id = auth.uid() and gym_id::text = p_gym)
$$;
create or replace function public.storage_gym_staff(p_gym text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gym_members where user_id = auth.uid() and gym_id::text = p_gym and role in ('trainer', 'owner'))
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. Permisos: nada se puede llamar desde la app salvo esta lista (las funciones nuevas
--    nacen con permiso para todos en Supabase, por eso se revoca otra vez).
-- ═══════════════════════════════════════════════════════════════════════════
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.sync_push(jsonb),
  public.sync_pull(bigint, integer),
  public.set_display_name(text),
  public.my_gym(),
  public.create_gym(text),
  public.join_gym(text),
  public.leave_gym(),
  public.gym_overview(),
  public.member_detail(uuid),
  public.trainer_save_routine(uuid, jsonb),
  public.trainer_delete_routine(uuid, text),
  public.regenerate_code(text),
  public.set_member_role(uuid, text),
  public.remove_member(uuid),
  public.transfer_ownership(uuid),
  public.gym_activity(integer),
  public.delete_my_account(),
  public.gym_catalog(bigint),
  public.gym_save_exercise(text, jsonb),
  public.gym_reset_exercise(text),
  public.gym_set_demo_media(boolean),
  public.storage_gym_member(text),
  public.storage_gym_staff(text)
to authenticated;
