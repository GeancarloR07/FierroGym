-- Fierro — fase 5.3: videos por persona, sin video, ocultos y catálogo base del administrador de Fierro.
-- Qué video se ve (gana el primero): oculto por la persona > puesto para ella > gimnasio > catálogo base > GIF de prueba.
-- El bucket del catálogo base va aparte, en 0008_storage_catalogo.sql.

-- ───────────── 1. Columnas nuevas ─────────────
alter table public.exercise_prefs add column if not exists hide_media integer; -- la persona ocultó el video (es suyo: viaja por sync_push)
alter table public.gym_exercises add column if not exists media_off boolean not null default false; -- sin video para todo el gimnasio

-- ───────────── 2. Videos para una persona ─────────────
-- La llave hacia gym_members borra las filas si la persona sale del gimnasio o borra su cuenta.
create table if not exists public.member_media (
  gym_id uuid not null,
  member_id uuid not null,
  exercise_id text not null check (exercise_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  video_path text check (char_length(video_path) <= 200),
  poster_path text check (char_length(poster_path) <= 200),
  media_off boolean not null default false,
  updated_by uuid,
  updated_at text not null default public.iso(now()),
  primary key (member_id, exercise_id),
  foreign key (gym_id, member_id) references public.gym_members (gym_id, user_id) on delete cascade
);
create index if not exists member_media_gym on public.member_media (gym_id, member_id);
create index if not exists member_media_video on public.member_media (gym_id, video_path);
alter table public.member_media enable row level security;

-- ───────────── 3. Administrador de Fierro y catálogo base ─────────────
-- Esta tabla se llena A MANO en el SQL Editor. Ninguna función de la app la escribe:
--   insert into public.platform_admins (user_id) select id from auth.users where email = 'tu-correo';
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;

create table if not exists public.base_media (
  exercise_id text primary key check (exercise_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  video_path text check (char_length(video_path) <= 200),
  poster_path text check (char_length(poster_path) <= 200),
  media_off boolean not null default false,
  updated_by uuid,
  updated_at text not null default public.iso(now()),
  rev bigint not null default nextval('public.sync_rev')
);
create index if not exists base_media_rev on public.base_media (rev);
alter table public.base_media enable row level security;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

-- ───────────── 4. Lo que sube el celular: igual que en 0006, más hide_media ─────────────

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
      ('exercise_prefs', 'rest_seconds', 0, 3600), ('exercise_prefs', 'hide_media', 0, 1),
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

-- ───────────── 5. Guardar videos para personas ─────────────

/** ¿Alguien del gimnasio sigue usando este archivo como video propio? */
create or replace function public.media_in_use(p_gym uuid, p_video text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.member_media where gym_id = p_gym and video_path = p_video)
$$;

/** Revisa que quien llama sea del equipo y que todas las personas sean de SU gimnasio. Devuelve el gimnasio. */
create or replace function public.check_member_media(p_members uuid[], p_exercise_id text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.require_staff();
  if coalesce(cardinality(p_members), 0) not between 1 and 200 then
    raise exception 'Escoge entre 1 y 200 personas' using errcode = 'P0001';
  end if;
  if coalesce(p_exercise_id, '') !~ '^[A-Za-z0-9_-]{1,80}$'
     or (p_exercise_id like 'g-%' and not exists (select 1 from public.gym_exercises where gym_id = s.gym_id and exercise_id = p_exercise_id)) then
    raise exception 'Ejercicio inválido' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(p_members) m where not exists (select 1 from public.gym_members where gym_id = s.gym_id and user_id = m)) then
    raise exception 'Esa persona no está en tu gimnasio' using errcode = '42501';
  end if;
  return s.gym_id;
end $$;

/** De los archivos viejos, los que ya nadie usa: la app los borra del Storage. */
create or replace function public.orphan_media(p_gym uuid, p_old jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(f.path), '[]'::jsonb)
  from (select distinct o ->> 'video' as video, o ->> 'poster' as poster from jsonb_array_elements(p_old) o where o ->> 'video' is not null) x
  cross join lateral (values (x.video), (x.poster)) f(path)
  where f.path is not null
    and not public.media_in_use(p_gym, x.video)
    and not exists (select 1 from public.gym_exercises where gym_id = p_gym and video_path = x.video)
$$;

/**
 * Pone un video (o "sin video") en un ejercicio, solo para las personas elegidas.
 * p_patch: { video_path, poster_path } o { media_off: true }. Devuelve los archivos que ya nadie usa.
 */
create or replace function public.trainer_set_member_media(p_members uuid[], p_exercise_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.check_member_media(p_members, p_exercise_id);
  v_off boolean;
  v_video text;
  v_poster text;
  v_prefix text := '^' || v_gym::text || '/' || p_exercise_id || '/[0-9]{10,16}-[a-z0-9]{6,12}\.';
  v_old jsonb;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' then raise exception 'Cambios inválidos' using errcode = 'P0001'; end if;
  v_off := coalesce(p_patch ->> 'media_off', '') = 'true';
  if not v_off then
    v_video := p_patch ->> 'video_path';
    v_poster := p_patch ->> 'poster_path';
    if v_video is null or v_video !~ (v_prefix || '(mp4|mov)$') then raise exception 'Ruta de video inválida' using errcode = '42501'; end if;
    if v_poster is not null and v_poster !~ (v_prefix || 'jpg$') then raise exception 'Ruta de imagen inválida' using errcode = '42501'; end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('video', video_path, 'poster', poster_path)), '[]'::jsonb) into v_old
  from public.member_media where gym_id = v_gym and exercise_id = p_exercise_id and member_id = any (p_members);

  insert into public.member_media (gym_id, member_id, exercise_id, video_path, poster_path, media_off, updated_by)
  select v_gym, m, p_exercise_id, v_video, v_poster, v_off, auth.uid() from (select distinct unnest(p_members) as m) x
  on conflict (member_id, exercise_id) do update
    set gym_id = excluded.gym_id, video_path = excluded.video_path, poster_path = excluded.poster_path, media_off = excluded.media_off,
        updated_by = excluded.updated_by, updated_at = public.iso(now());

  perform public.log_event('member_video', v_gym, case when cardinality(p_members) = 1 then p_members[1] end, jsonb_build_object(
    'exercise_id', p_exercise_id, 'name', coalesce((select name from public.gym_exercises where gym_id = v_gym and exercise_id = p_exercise_id), ''),
    'count', cardinality(p_members), 'off', v_off));
  return jsonb_build_object('replaced', public.orphan_media(v_gym, v_old));
end $$;

/** Quita lo puesto para esas personas: vuelven a ver el video del gimnasio. */
create or replace function public.trainer_clear_member_media(p_members uuid[], p_exercise_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := public.check_member_media(p_members, p_exercise_id);
  v_old jsonb;
begin
  with gone as (
    delete from public.member_media where gym_id = v_gym and exercise_id = p_exercise_id and member_id = any (p_members)
    returning video_path, poster_path)
  select coalesce(jsonb_agg(jsonb_build_object('video', video_path, 'poster', poster_path)), '[]'::jsonb) into v_old from gone;
  perform public.log_event('member_video_removed', v_gym, case when cardinality(p_members) = 1 then p_members[1] end, jsonb_build_object(
    'exercise_id', p_exercise_id, 'name', coalesce((select name from public.gym_exercises where gym_id = v_gym and exercise_id = p_exercise_id), ''),
    'count', cardinality(p_members)));
  return jsonb_build_object('replaced', public.orphan_media(v_gym, v_old));
end $$;

-- ───────────── 6. Funciones que ya existían, ampliadas ─────────────

/** Lo que cambió el gimnasio (igual que en 0003) y, en `mine`, lo que el entrenador puso solo para quien llama. */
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
    -- Lo que el entrenador puso solo para quien llama. Va siempre: son pocas filas y nadie ve las de otro.
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('exercise_id', mm.exercise_id, 'video_path', mm.video_path, 'poster_path', mm.poster_path,
                                          'media_off', mm.media_off) order by mm.exercise_id)
      from public.member_media mm where mm.member_id = auth.uid() and mm.gym_id = g.id), '[]'::jsonb));
end $$;

/** Igual que en 0003, más media_off (sin video para todo el gimnasio). */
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
    -- Sin video para todo el gimnasio. Poner un video lo quita.
    media_off = case when p_patch ? 'video_path' and p_patch ->> 'video_path' is not null then false
                     when p_patch ->> 'media_off' in ('true', 'false') then (p_patch ->> 'media_off')::boolean
                     else e.media_off end,
    video_version = case when p_patch ? 'video_path' then e.video_version + 1 else e.video_version end,
    updated_at = public.iso(now()),
    updated_by = auth.uid()
  where e.gym_id = s.gym_id and e.exercise_id = v_id
  returning * into r;

  update public.gyms set catalog_rev = nextval('public.sync_rev') where id = s.gym_id;
  perform public.log_event('exercise_saved', s.gym_id, null, jsonb_build_object(
    'exercise_id', v_id, 'name', coalesce(r.name, ''), 'video', p_patch ? 'video_path', 'off', p_patch ? 'media_off' and r.media_off, 'hidden', r.hidden, 'new', v_custom and not v_existed));

  return to_jsonb(r) - 'gym_id' - 'updated_by' || jsonb_build_object(
    -- Archivos viejos que la app debe borrar del Storage (si se cambió el video).
    'replaced', case when p_patch ? 'video_path' and v_existed and v_old.video_path is not null
                          and not public.media_in_use(s.gym_id, v_old.video_path)
                     then jsonb_build_array(v_old.video_path, v_old.poster_path) else '[]'::jsonb end);
end $$;

/** Igual que en 0003, más los videos puestos solo para esa persona. */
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
           'role', (select role from public.gym_members where user_id = p_member and gym_id = v_gym),
           -- Videos que el equipo puso solo para esta persona.
           'media', coalesce((
             select jsonb_agg(jsonb_build_object('exercise_id', mm.exercise_id, 'video_path', mm.video_path, 'poster_path', mm.poster_path,
                                                 'media_off', mm.media_off, 'updated_at', mm.updated_at) order by mm.updated_at desc)
             from public.member_media mm where mm.member_id = p_member and mm.gym_id = v_gym), '[]'::jsonb));
end $$;

-- ───────────── 7. Catálogo base de Fierro ─────────────

/** Los cambios del catálogo base desde p_since. Lo leen todas las personas con sesión. */
create or replace function public.base_catalog(p_since bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_user();
  return jsonb_build_object(
    'rev', coalesce((select max(rev) from public.base_media), 0),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('exercise_id', exercise_id, 'video_path', video_path, 'poster_path', poster_path, 'media_off', media_off) order by rev)
      from public.base_media where rev > coalesce(p_since, 0)), '[]'::jsonb));
end $$;

/**
 * Cambia el video de un ejercicio del catálogo base, para todos los gimnasios. Solo administradores de Fierro.
 * p_patch: { video_path, poster_path }, { media_off: true } o {} (vuelve a como venía).
 */
create or replace function public.admin_set_base_media(p_exercise_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_off boolean := coalesce(p_patch ->> 'media_off', '') = 'true';
  v_video text := p_patch ->> 'video_path';
  v_poster text := p_patch ->> 'poster_path';
  v_prefix text := '^' || coalesce(p_exercise_id, '') || '/[0-9]{10,16}-[a-z0-9]{6,12}\.';
  v_old record;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo para administradores de Fierro' using errcode = '42501';
  end if;
  if coalesce(p_exercise_id, '') !~ '^[A-Za-z0-9_-]{1,80}$' or p_exercise_id like 'g-%' then
    raise exception 'Ejercicio inválido' using errcode = 'P0001';
  end if;
  if v_off or v_video is null then
    v_video := null;
    v_poster := null;
  elsif v_video !~ (v_prefix || '(mp4|mov)$') then
    raise exception 'Ruta de video inválida' using errcode = '42501';
  end if;
  if v_poster is not null and v_poster !~ (v_prefix || 'jpg$') then raise exception 'Ruta de imagen inválida' using errcode = '42501'; end if;

  select video_path, poster_path into v_old from public.base_media where exercise_id = p_exercise_id;
  insert into public.base_media (exercise_id, video_path, poster_path, media_off, updated_by)
  values (p_exercise_id, v_video, v_poster, v_off, uid)
  on conflict (exercise_id) do update
    set video_path = excluded.video_path, poster_path = excluded.poster_path, media_off = excluded.media_off,
        updated_by = excluded.updated_by, updated_at = public.iso(now()), rev = nextval('public.sync_rev');
  perform public.log_event('base_media', null, null, jsonb_build_object('exercise_id', p_exercise_id, 'video', v_video is not null, 'off', v_off));
  return jsonb_build_object('replaced', case when v_old.video_path is not null and v_old.video_path is distinct from v_video
                                             then jsonb_build_array(v_old.video_path, v_old.poster_path) else '[]'::jsonb end);
end $$;

-- ───────────── 8. Permisos ─────────────
revoke all on function
  public.clean_row(text, jsonb),
  public.media_in_use(uuid, text),
  public.check_member_media(uuid[], text),
  public.orphan_media(uuid, jsonb),
  public.trainer_set_member_media(uuid[], text, jsonb),
  public.trainer_clear_member_media(uuid[], text),
  public.is_platform_admin(),
  public.base_catalog(bigint),
  public.admin_set_base_media(text, jsonb),
  public.gym_catalog(bigint),
  public.gym_save_exercise(text, jsonb),
  public.member_detail(uuid)
from public, anon, authenticated;
grant execute on function
  public.trainer_set_member_media(uuid[], text, jsonb),
  public.trainer_clear_member_media(uuid[], text),
  public.is_platform_admin(),
  public.base_catalog(bigint),
  public.admin_set_base_media(text, jsonb),
  public.gym_catalog(bigint),
  public.gym_save_exercise(text, jsonb),
  public.member_detail(uuid)
to authenticated;
