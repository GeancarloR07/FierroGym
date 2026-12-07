-- Videos y portadas de los ejercicios de cada gimnasio: bucket PRIVADO.
-- Carpeta: <id del gimnasio>/<id del ejercicio>/<marca de tiempo>-<azar>.mp4|mov|jpg
-- Ven los videos solo los del gimnasio; suben, cambian y borran solo sus entrenadores y el dueño.
-- Tipo y tamaño los valida Storage (ataque 12: nada de "web shell" disfrazada de foto o video).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gimnasio', 'gimnasio', false, 31457280, array['video/mp4', 'video/quicktime', 'image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "gimnasio: ver los de mi gimnasio" on storage.objects;
create policy "gimnasio: ver los de mi gimnasio" on storage.objects for select to authenticated
  using (bucket_id = 'gimnasio' and public.storage_gym_member((storage.foldername(name))[1]));

drop policy if exists "gimnasio: subir si soy del equipo" on storage.objects;
create policy "gimnasio: subir si soy del equipo" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gimnasio'
    and public.storage_gym_staff((storage.foldername(name))[1])
    and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,80}/[0-9]{10,16}-[a-z0-9]{6,12}\.(mp4|mov|jpg)$'
  );

drop policy if exists "gimnasio: cambiar si soy del equipo" on storage.objects;
create policy "gimnasio: cambiar si soy del equipo" on storage.objects for update to authenticated
  using (bucket_id = 'gimnasio' and public.storage_gym_staff((storage.foldername(name))[1]));

drop policy if exists "gimnasio: borrar si soy del equipo" on storage.objects;
create policy "gimnasio: borrar si soy del equipo" on storage.objects for delete to authenticated
  using (bucket_id = 'gimnasio' and public.storage_gym_staff((storage.foldername(name))[1]));
