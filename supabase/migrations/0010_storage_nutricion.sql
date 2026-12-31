-- Fotos de las comidas: bucket PRIVADO, distinto del de fotos de progreso (que nunca ve el entrenador).
-- Carpeta: <id de la persona>/<fecha>/<marca de tiempo>-<azar>.jpg — solo JPEG y máximo 1 MB.
-- Sube y borra solo la persona. La ve ella, y el equipo de su gimnasio solo mientras el plan esté activo y autorizado.
-- La app borra las de más de 30 días (con la API de Storage, nunca con SQL).
-- Aplicar después de 0009_alimentacion.sql.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nutricion', 'nutricion', false, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "nutricion: ver las mias o las de mi miembro" on storage.objects;
create policy "nutricion: ver las mias o las de mi miembro" on storage.objects for select to authenticated
  using (bucket_id = 'nutricion' and public.storage_see_meals((storage.foldername(name))[1]));

drop policy if exists "nutricion: subir las mias" on storage.objects;
create policy "nutricion: subir las mias" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'nutricion'
    and public.storage_add_meals((storage.foldername(name))[1])
    and name ~ '^[0-9a-f-]{36}/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9]{10,16}-[a-z0-9]{6,12}\.jpg$'
  );

drop policy if exists "nutricion: borrar las mias" on storage.objects;
create policy "nutricion: borrar las mias" on storage.objects for delete to authenticated
  using (bucket_id = 'nutricion' and public.storage_my_meals((storage.foldername(name))[1]));
