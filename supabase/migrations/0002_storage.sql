-- ════════════════════════════════════════════════════════════════════════════
-- Fierro — fotos de progreso en Storage (fase 4)
-- Bucket PRIVADO: cada usuario solo ve y sube archivos en su carpeta  fotos/<su id>/...
-- Las fotos no se comparten con el entrenador.
-- ════════════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 10485760, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false;

drop policy if exists "fotos: leer las mías" on storage.objects;
create policy "fotos: leer las mías" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fotos: subir las mías" on storage.objects;
create policy "fotos: subir las mías" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fotos: cambiar las mías" on storage.objects;
create policy "fotos: cambiar las mías" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fotos: borrar las mías" on storage.objects;
create policy "fotos: borrar las mías" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
