-- Videos del catálogo base de Fierro (para todos los gimnasios): bucket de lectura PÚBLICA.
-- No tiene datos personales y así carga rápido desde el CDN. Solo escriben los administradores de Fierro.
-- Carpeta: <id del ejercicio>/<marca de tiempo>-<azar>.mp4|mov|jpg
-- Aplicar después de 0007_videos.sql (usa public.is_platform_admin()).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalogo', 'catalogo', true, 31457280, array['video/mp4', 'video/quicktime', 'image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Leer un archivo no necesita política (el bucket es público). Esta solo deja al administrador buscarlos y borrarlos.
drop policy if exists "catalogo: listar si soy administrador" on storage.objects;
create policy "catalogo: listar si soy administrador" on storage.objects for select to authenticated
  using (bucket_id = 'catalogo' and public.is_platform_admin());

drop policy if exists "catalogo: subir si soy administrador" on storage.objects;
create policy "catalogo: subir si soy administrador" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'catalogo'
    and public.is_platform_admin()
    and name ~ '^[A-Za-z0-9_-]{1,80}/[0-9]{10,16}-[a-z0-9]{6,12}\.(mp4|mov|jpg)$'
  );

drop policy if exists "catalogo: borrar si soy administrador" on storage.objects;
create policy "catalogo: borrar si soy administrador" on storage.objects for delete to authenticated
  using (bucket_id = 'catalogo' and public.is_platform_admin());
