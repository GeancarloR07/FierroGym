-- ════════════════════════════════════════════════════════════════════════════
-- Fierro — base de datos en Supabase (fase 4)
--
-- Cómo funciona la seguridad:
--   · Todas las tablas tienen RLS activado y NINGUNA política: nadie lee ni escribe
--     directo en las tablas desde la app.
--   · Todo pasa por funciones (RPC) que revisan quién llama (auth.uid()):
--       - sync_push / sync_pull: cada usuario sube y baja SOLO lo suyo.
--       - Funciones de gimnasio y de entrenador: revisan el rol en el gimnasio.
--   · Las fotos viven en el bucket privado "fotos", cada usuario en su carpeta
--     (ver 0002_storage.sql).
--
-- Fechas: se guardan como texto ISO (igual que en el celular). El orden de
-- sincronización lo da `rev`, un número que el servidor sube en cada cambio.
-- ════════════════════════════════════════════════════════════════════════════

-- gen_random_uuid() viene incluida en Postgres 13+ (Supabase usa 15+).

create sequence if not exists public.sync_rev;

-- Fecha ISO como la escribe el celular (toISOString): 2026-12-06T17:05:09.123Z
create or replace function public.iso(ts timestamptz) returns text
language sql immutable set search_path = public as $$
  select to_char(ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- ───────────────────────────── Perfiles ─────────────────────────────

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  settings jsonb not null default '{}'::jsonb,
  settings_updated_at text,
  settings_rev bigint not null default 0,
  created_at text not null default public.iso(now())
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────────── Gimnasios ─────────────────────────────

create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  member_code text not null unique,   -- lo comparten los entrenadores con los miembros
  trainer_code text not null unique,  -- solo el dueño lo ve: para sumar entrenadores
  owner_id uuid not null references auth.users(id),
  created_at text not null default public.iso(now())
);

create table if not exists public.gym_members (
  gym_id uuid not null references public.gyms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('member', 'trainer', 'owner')),
  joined_at text not null default public.iso(now()),
  primary key (gym_id, user_id),
  unique (user_id) -- por ahora, una persona pertenece a un solo gimnasio
);

-- ─────────────────────── Datos que se sincronizan ───────────────────────
-- Copia de las tablas del celular + user_id (dueño) + rev (orden de cambios).

create table if not exists public.routines (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  position integer not null default 0,
  template_key text,
  assigned_by uuid,           -- entrenador que la armó (null = la hizo el usuario)
  assigned_by_name text,
  note text,                  -- mensaje del entrenador
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.routine_exercises (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id text not null,
  exercise_id text not null,
  position integer not null,
  sets integer not null default 3,
  rep_min integer not null default 8,
  rep_max integer not null default 12,
  rest_seconds integer,
  increment_kg real,
  progression text not null default 'double',
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.workouts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id text,
  name text not null,
  started_at text not null,
  finished_at text,
  notes text,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.workout_exercises (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_id text not null,
  exercise_id text not null,
  position integer not null,
  rep_min integer,
  rep_max integer,
  rest_seconds integer,
  superset_group text,
  increment_kg real,
  progression text not null default 'double',
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.sets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  workout_exercise_id text not null,
  position integer not null,
  type text not null default 'normal',
  weight_kg real,
  reps integer,
  rir integer,
  done integer not null default 0,
  done_at text,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.exercise_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  note text not null,
  updated_at text not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, exercise_id)
);

create table if not exists public.exercise_prefs (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  rest_seconds integer,
  updated_at text not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, exercise_id)
);

create table if not exists public.body_measurements (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_at text not null,
  weight_kg real, waist_cm real, chest_cm real, arm_cm real, thigh_cm real, hip_cm real, neck_cm real, body_fat real,
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.progress_photos (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  taken_at text not null,
  pose text not null,
  file text not null,          -- ruta relativa; en Storage queda en fotos/<user_id>/<file>
  created_at text not null,
  updated_at text not null,
  deleted_at text,
  rev bigint not null default nextval('public.sync_rev')
);

create table if not exists public.achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  unlocked_at text not null,
  updated_at text not null,
  rev bigint not null default nextval('public.sync_rev'),
  primary key (user_id, key)
);

-- Índices para sincronizar rápido (user_id + rev) y para el panel del entrenador.
create index if not exists routines_user_rev on public.routines (user_id, rev);
create index if not exists routine_exercises_user_rev on public.routine_exercises (user_id, rev);
create index if not exists routine_exercises_routine on public.routine_exercises (routine_id);
create index if not exists workouts_user_rev on public.workouts (user_id, rev);
create index if not exists workouts_user_started on public.workouts (user_id, started_at);
create index if not exists workout_exercises_user_rev on public.workout_exercises (user_id, rev);
create index if not exists workout_exercises_workout on public.workout_exercises (workout_id);
create index if not exists sets_user_rev on public.sets (user_id, rev);
create index if not exists sets_we on public.sets (workout_exercise_id);
create index if not exists exercise_notes_user_rev on public.exercise_notes (user_id, rev);
create index if not exists exercise_prefs_user_rev on public.exercise_prefs (user_id, rev);
create index if not exists body_measurements_user_rev on public.body_measurements (user_id, rev);
create index if not exists progress_photos_user_rev on public.progress_photos (user_id, rev);
create index if not exists achievements_user_rev on public.achievements (user_id, rev);

-- Tablas que se sincronizan y su llave.
create table if not exists public.sync_tables (
  name text primary key,
  pk text not null,
  sort integer not null
);
insert into public.sync_tables (name, pk, sort) values
  ('routines', 'id', 1),
  ('routine_exercises', 'id', 2),
  ('workouts', 'id', 3),
  ('workout_exercises', 'id', 4),
  ('sets', 'id', 5),
  ('exercise_notes', 'user_id, exercise_id', 6),
  ('exercise_prefs', 'user_id, exercise_id', 7),
  ('body_measurements', 'id', 8),
  ('progress_photos', 'id', 9),
  ('achievements', 'user_id, key', 10)
on conflict (name) do update set pk = excluded.pk, sort = excluded.sort;

-- RLS activado y sin políticas: acceso directo cerrado. Todo va por las funciones.
alter table public.profiles enable row level security;
alter table public.gyms enable row level security;
alter table public.gym_members enable row level security;
alter table public.routines enable row level security;
alter table public.routine_exercises enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.sets enable row level security;
alter table public.exercise_notes enable row level security;
alter table public.exercise_prefs enable row level security;
alter table public.body_measurements enable row level security;
alter table public.progress_photos enable row level security;
alter table public.achievements enable row level security;
alter table public.sync_tables enable row level security;

-- ───────────────────────────── Ayudas ─────────────────────────────

create or replace function public.require_user() returns uuid
language plpgsql stable set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Inicia sesión primero' using errcode = '28000'; end if;
  return uid;
end $$;

-- Gimnasio y rol de quien llama.
create or replace function public.my_membership(out gym_id uuid, out role text)
language sql stable security definer set search_path = public as $$
  select gm.gym_id, gm.role from public.gym_members gm where gm.user_id = auth.uid()
$$;

-- ¿Quien llama es entrenador o dueño del gimnasio de este miembro?
create or replace function public.is_staff_of(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.gym_members staff
    join public.gym_members m on m.gym_id = staff.gym_id
    where staff.user_id = auth.uid() and staff.role in ('trainer', 'owner') and m.user_id = p_member
  )
$$;

create or replace function public.random_code(n integer) returns text
language sql volatile set search_path = public as $$
  -- sin letras que se confunden (0/O, 1/I/L)
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, n)
$$;

-- ───────────────────────────── Sincronización ─────────────────────────────

-- Guarda una fila. Gana la más reciente (updated_at); nunca toca filas de otro usuario.
create or replace function public.sync_upsert(p_table text, p_row jsonb, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pk text;
  v_cols text;
  v_upd text;
begin
  select pk into v_pk from public.sync_tables where name = p_table;
  if v_pk is null then raise exception 'Tabla no sincronizable: %', p_table; end if;

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = p_table and column_name <> 'rev';

  select string_agg(format('%1$I = excluded.%1$I', column_name), ', ' order by ordinal_position) into v_upd
  from information_schema.columns
  where table_schema = 'public' and table_name = p_table
    and column_name not in ('rev', 'user_id')
    and column_name <> all (string_to_array(replace(v_pk, ' ', ''), ','));

  execute format(
    'insert into public.%1$I (%2$s, rev)
     select %2$s, nextval(''public.sync_rev'') from jsonb_populate_record(null::public.%1$I, $1)
     on conflict (%3$s) do update set %4$s, rev = nextval(''public.sync_rev'')
     where public.%1$I.user_id = $2 and public.%1$I.updated_at <= excluded.updated_at',
    p_table, v_cols, v_pk, v_upd
  ) using (p_row || jsonb_build_object('user_id', p_user)), p_user;
end $$;

-- Sube cambios del celular: { "tables": { "sets": [ {...}, ... ], ... }, "settings": {...}, "settings_updated_at": "..." }
create or replace function public.sync_push(p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  t record;
  r jsonb;
  n integer := 0;
begin
  for t in select name from public.sync_tables order by sort loop
    for r in select * from jsonb_array_elements(coalesce(p_changes -> 'tables' -> t.name, '[]'::jsonb)) loop
      perform public.sync_upsert(t.name, r, uid);
      n := n + 1;
    end loop;
  end loop;

  if p_changes ? 'settings' then
    update public.profiles
       set settings = p_changes -> 'settings',
           settings_updated_at = p_changes ->> 'settings_updated_at',
           settings_rev = nextval('public.sync_rev')
     where id = uid
       and (settings_updated_at is null or settings_updated_at <= p_changes ->> 'settings_updated_at');
  end if;

  return jsonb_build_object('applied', n);
end $$;

-- Baja cambios desde `p_since` (rev), en orden, de a `p_limit` filas.
create or replace function public.sync_pull(p_since bigint, p_limit integer default 500) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_sql text;
  v_rows jsonb;
  v_profile record;
  v_max bigint;
  v_count integer;
begin
  select string_agg(
           format('select %1$L as t, rev, to_jsonb(x) - ''user_id'' - ''rev'' as data from public.%1$I x where user_id = $1 and rev > $2', name),
           ' union all ' order by sort)
    into v_sql
  from public.sync_tables;

  execute format(
    'select coalesce(jsonb_agg(jsonb_build_object(''t'', t, ''rev'', rev, ''data'', data) order by rev), ''[]''::jsonb), max(rev), count(*)
     from (select * from (%s) u order by rev limit $3) page', v_sql)
    into v_rows, v_max, v_count
    using uid, p_since, p_limit;

  select display_name, settings, settings_updated_at, settings_rev into v_profile from public.profiles where id = uid;

  return jsonb_build_object(
    'rows', v_rows,
    'rev', greatest(coalesce(v_max, p_since), case when v_count < p_limit then coalesce(v_profile.settings_rev, 0) else 0 end, p_since),
    'more', v_count >= p_limit,
    'profile', case when coalesce(v_profile.settings_rev, 0) > p_since
                    then jsonb_build_object('display_name', v_profile.display_name, 'settings', v_profile.settings, 'settings_updated_at', v_profile.settings_updated_at)
                    else null end
  );
end $$;

-- ───────────────────────────── Perfil y gimnasio ─────────────────────────────

create or replace function public.set_display_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set display_name = left(trim(p_name), 60) where id = public.require_user();
end $$;

create or replace function public.my_gym() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v jsonb;
begin
  select jsonb_build_object(
           'gym_id', g.id, 'name', g.name, 'role', gm.role,
           'member_code', case when gm.role in ('trainer', 'owner') then g.member_code end,
           'trainer_code', case when gm.role = 'owner' then g.trainer_code end,
           'display_name', p.display_name)
    into v
  from public.gym_members gm
  join public.gyms g on g.id = gm.gym_id
  join public.profiles p on p.id = uid
  where gm.user_id = uid;
  return v;
end $$;

-- El dueño crea el gimnasio y queda como dueño (y entrenador).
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
  values (trim(p_name), public.random_code(6), public.random_code(8), uid)
  returning id into v_id;
  insert into public.gym_members (gym_id, user_id, role) values (v_id, uid, 'owner');
  return public.my_gym();
end $$;

-- Unirse con código: el de miembros te deja como miembro; el de entrenadores, como entrenador.
create or replace function public.join_gym(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_code text := upper(trim(coalesce(p_code, '')));
  g record;
  v_role text;
begin
  select * into g from public.gyms where member_code = v_code or trainer_code = v_code;
  if g.id is null then raise exception 'Ese código no existe. Revísalo con tu entrenador' using errcode = 'P0001'; end if;
  v_role := case when g.trainer_code = v_code then 'trainer' else 'member' end;
  if exists (select 1 from public.gym_members where user_id = uid and gym_id <> g.id) then
    raise exception 'Ya perteneces a otro gimnasio. Sal de ese primero' using errcode = 'P0001';
  end if;
  insert into public.gym_members (gym_id, user_id, role) values (g.id, uid, v_role)
  on conflict (gym_id, user_id) do update
    set role = case when public.gym_members.role = 'owner' then 'owner' else excluded.role end;
  return public.my_gym();
end $$;

create or replace function public.leave_gym() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_user();
begin
  if exists (select 1 from public.gym_members where user_id = uid and role = 'owner') then
    raise exception 'El dueño no puede salir de su propio gimnasio' using errcode = 'P0001';
  end if;
  delete from public.gym_members where user_id = uid;
end $$;

-- ───────────────────────────── Panel del entrenador ─────────────────────────────

-- Mejor 1RM estimado (Epley) por sesión y ejercicio de un grupo de personas.
create or replace function public.session_bests(p_users uuid[])
returns table (user_id uuid, exercise_id text, workout_id text, started_at text, best real)
language sql stable security definer set search_path = public as $$
  select w.user_id, we.exercise_id, w.id, w.started_at,
         max(case when s.reps = 1 then s.weight_kg else s.weight_kg * (1 + s.reps / 30.0) end)::real
  from public.workouts w
  join public.workout_exercises we on we.workout_id = w.id and we.deleted_at is null
  join public.sets s on s.workout_exercise_id = we.id and s.deleted_at is null and s.done = 1
  where w.user_id = any (p_users) and w.finished_at is not null and w.deleted_at is null
    and s.type in ('normal', 'failure') and s.reps > 0 and s.weight_kg > 0
  group by w.user_id, we.exercise_id, w.id, w.started_at
$$;

-- Lista de miembros del gimnasio con lo que el entrenador necesita ver de un vistazo.
create or replace function public.gym_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := public.require_user();
  v_gym uuid;
  v_role text;
  v_users uuid[];
  v_monday text := public.iso(date_trunc('week', now() at time zone 'America/Bogota') at time zone 'America/Bogota');
  v_14 text := public.iso(now() - interval '14 days');
  v_28 text := public.iso(now() - interval '28 days');
  v jsonb;
begin
  select gym_id, role into v_gym, v_role from public.gym_members where user_id = uid;
  if v_role is null or v_role not in ('trainer', 'owner') then
    raise exception 'Solo para entrenadores del gimnasio' using errcode = '42501';
  end if;
  select array_agg(user_id) into v_users from public.gym_members where gym_id = v_gym;

  with ranked as (
    select b.*,
           max(b.best) over (partition by b.user_id, b.exercise_id order by b.started_at
                             rows between unbounded preceding and 1 preceding) as prev_best,
           row_number() over (partition by b.user_id, b.exercise_id order by b.started_at desc) as rn,
           count(*) over (partition by b.user_id, b.exercise_id) as n
    from public.session_bests(v_users) b
  ),
  stalled as (
    select user_id, exercise_id
    from ranked
    group by user_id, exercise_id
    having max(n) >= 5
       and max(best) filter (where rn <= 3) <= max(best) filter (where rn > 3)
  ),
  ws as (
    select user_id,
           max(started_at) as last_at,
           count(*) filter (where started_at >= v_monday) as this_week,
           count(*) filter (where started_at >= v_28) as last_28
    from public.workouts
    where user_id = any (v_users) and finished_at is not null and deleted_at is null
    group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', gm.user_id,
           'name', coalesce(nullif(p.display_name, ''), 'Sin nombre'),
           'role', gm.role,
           'joined_at', gm.joined_at,
           'last_workout_at', ws.last_at,
           'this_week', coalesce(ws.this_week, 0),
           'last_28', coalesce(ws.last_28, 0),
           'weekly_goal', coalesce((p.settings ->> 'weekly_goal')::int, 3),
           'unit', coalesce(p.settings ->> 'unit', 'kg'),
           'records_14d', (select count(*) from ranked r where r.user_id = gm.user_id and r.prev_best is not null
                             and r.best > r.prev_best + 0.0001 and r.started_at >= v_14),
           'stalled', coalesce((select jsonb_agg(s.exercise_id) from stalled s where s.user_id = gm.user_id), '[]'::jsonb),
           'assigned_routines', (select count(*) from public.routines rt where rt.user_id = gm.user_id
                                   and rt.assigned_by is not null and rt.deleted_at is null)
         ) order by ws.last_at desc nulls last), '[]'::jsonb)
    into v
  from public.gym_members gm
  join public.profiles p on p.id = gm.user_id
  left join ws on ws.user_id = gm.user_id
  where gm.gym_id = v_gym and gm.user_id <> uid;

  return v;
end $$;

-- Detalle de un miembro (solo para entrenadores de su gimnasio). Las fotos NO se comparten.
create or replace function public.member_detail(p_member uuid) returns jsonb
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
                 where we.workout_id = w.id and we.deleted_at is null and s.deleted_at is null and s.done = 1 and s.type <> 'warmup') as sets,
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

-- El entrenador crea o edita una rutina para un miembro. Le llega al celular en la próxima sincronización.
-- p_routine: { id?, name, note?, exercises: [ { id?, exercise_id, sets, rep_min, rep_max, rest_seconds?, increment_kg?, progression? } ] }
create or replace function public.trainer_save_routine(p_member uuid, p_routine jsonb) returns text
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
                                          rest_seconds, increment_kg, progression, created_at, updated_at, rev)
    values (v_eid, p_member, v_id, e ->> 'exercise_id', i,
            greatest(1, least(10, coalesce((e ->> 'sets')::int, 3))),
            greatest(1, coalesce((e ->> 'rep_min')::int, 8)),
            greatest(coalesce((e ->> 'rep_min')::int, 8), coalesce((e ->> 'rep_max')::int, 12)),
            (e ->> 'rest_seconds')::int, (e ->> 'increment_kg')::real,
            case when e ->> 'progression' = 'none' then 'none' else 'double' end,
            v_now, v_now, nextval('public.sync_rev'))
    on conflict (id) do update
      set routine_id = excluded.routine_id, exercise_id = excluded.exercise_id, position = excluded.position,
          sets = excluded.sets, rep_min = excluded.rep_min, rep_max = excluded.rep_max,
          rest_seconds = excluded.rest_seconds, increment_kg = excluded.increment_kg, progression = excluded.progression,
          deleted_at = null, updated_at = excluded.updated_at, rev = nextval('public.sync_rev');
    i := i + 1;
  end loop;

  -- Los ejercicios que el entrenador quitó quedan borrados (también en el celular).
  update public.routine_exercises
     set deleted_at = v_now, updated_at = v_now, rev = nextval('public.sync_rev')
   where routine_id = v_id and user_id = p_member and deleted_at is null and not (id = any (v_keep));

  return v_id;
end $$;

create or replace function public.trainer_delete_routine(p_member uuid, p_routine_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v_now text := public.iso(now());
begin
  if not public.is_staff_of(p_member) then
    raise exception 'Solo para entrenadores del gimnasio de este miembro' using errcode = '42501';
  end if;
  update public.routines set deleted_at = v_now, updated_at = v_now, rev = nextval('public.sync_rev')
   where id = p_routine_id and user_id = p_member and assigned_by is not null;
end $$;

-- ───────────────────────────── Permisos ─────────────────────────────
-- Solo usuarios con sesión pueden llamar a las funciones. Las internas no se exponen.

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
  public.trainer_delete_routine(uuid, text)
to authenticated;
