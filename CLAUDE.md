# Fierro — guía para Claude Code

@AGENTS.md

App de gimnasio en **React Native + Expo SDK 58** (expo-router, React Compiler activado). Registra series en pocos toques, funciona **sin señal** y se sincroniza con **Supabase**. Tiene modo gimnasio: dueño, entrenadores y miembros.

- Todo lo que ve el usuario va **en español de Colombia**: sencillo y cercano, sin tecnicismos ("Completar serie", no "Submit").
- La fase 5 (`docs/fase5-spec.md`) ya está escrita. Lo que sigue es **probar**: `docs/pruebas.md` dice cómo, qué falta y en qué orden. Empieza por ahí.
- Lo nuevo se hace **una fase a la vez**, cada una en su rama.

## Comandos

```bash
npm test              # lógica + base local + servidor (PGlite) + sincronización. Debe pasar todo.
npx tsc --noEmit      # tipos (el lint todavía no está configurado; no lo instales sin preguntar)
npm run supabase:prueba   # Supabase falso en :54321 para probar en web sin tocar la nube real
CI=1 npx expo start       # unos segundos, para regenerar las rutas tipadas tras crear una pantalla
```

**Una tarea está lista cuando:**
- `npm test` y `tsc` pasan.
- Agregaste pruebas de lo nuevo.
- Dejaste anotado qué debe probar Geancarlo en el celular.

## Mapa del código

| Dónde | Qué |
|---|---|
| `src/app/` | Pantallas (expo-router). `(tabs)/_layout.tsx`: máx. 5 pestañas; se esconden con `hidden`. En el navegador manda `(tabs)/_layout.web.tsx` (menú a la izquierda): **si agregas una pestaña, va en los dos**. Los ajustes viven en `ajustes/` y se entra por la pestaña Perfil. |
| `src/components/entreno/` | El entreno, un ejercicio a la vez. A dónde sigue después de cada serie lo decide `lib/workout-flow.ts` (puro, con pruebas). |
| `src/state/cardio-timer.tsx`, `src/lib/cardio.ts` | Cronómetro de cardio: guarda la hora de inicio en el ajuste local `cardio`; en pausa, el tiempo está en `sets.duration_s`. Las series con `duration_s` no cuentan en fuerza (igual que las `warmup`). |
| `src/db/schema.ts` | SQLite local. Migraciones con `PRAGMA user_version`. **Subir `SCHEMA_VERSION`** y agregar el paso; nunca editar uno viejo. `BACKUP_TABLES` = lo que va al respaldo JSON. |
| `src/db/repo.ts`, `progress.ts` | Consultas. |
| `src/sync/engine.ts` | `SYNC_TABLES`, `SYNC_SETTINGS`, outbox, push/pull, `wipeLocal`. |
| `src/sync/provider.tsx` | Sesión, sincronización, Google, salir, borrar cuenta. |
| `src/data/exercises.ts` | Catálogo base + lo del gimnasio encima (`setGymCatalog`). |
| `src/gym/` | Biblioteca del gimnasio: catálogo, videos en caché, subida. |
| `src/lib/media.ts` | Qué video ve cada quien: oculto > puesto para la persona > gimnasio > catálogo base > GIF de prueba. En pantalla usa `ExerciseMedia` (`components/exercise-media.tsx`), nunca `ex.video` directo. El catálogo base solo lo cambian las cuentas de `platform_admins` (se llena a mano por SQL). |
| `src/lib/` | Lógica pura con pruebas: progresión, descanso, discos (`plates.ts`), unidades, prellenado. |
| `src/components/ui.tsx` | `Tap` (respuesta al tocar), `Card`, `LinkRow`, `SwitchRow`, íconos, `ExerciseThumb`. `sheet.tsx`: hoja de opciones desde abajo; para abrir otra cosa desde ella usa `afterClose`. Úsalos, no crees otros parecidos. |
| `src/lib/nutrition.ts`, `src/nutrition/`, `src/db/nutrition.ts` | Alimentación: reglas puras, lo que decide el entrenador (acceso y plan: se bajan completos, **nunca** se escriben desde el celular del miembro) y lo que registra la persona. Todas las fechas, en hora de Bogotá (`bogotaDay`). |
| `src/data/foods.json`, `foods.ts` | Alimentos por 100 g y sus medidas caseras (USDA, dominio público; `fdc` = su número allá), más los propios del gimnasio (`gym_foods`). Un `id` que ya se usó **no se cambia ni se borra**: los planes viejos lo nombran. |
| `src/lib/nutrition-day.ts`, `src/components/food-day.tsx` | El día de comidas del miembro (pestaña Nutrición): puntos, racha, semana, mercado y avisos. Los puntos de una comida se calculan igual en `gym_nutrition_overview`: si cambias uno, cambia el otro. |
| `src/sync/meal-photos.ts`, `src/nutrition/photo.ts`, `src/app/nutricion/foto.tsx` | Fotos de las comidas: quedan en `comidas/<fecha>/` del celular, suben al bucket `nutricion` y se borran a los 30 días. `meal-photos.ts` no importa nada de Expo, para poder probarlo. Nada que ver con las fotos de progreso (`sync/photos.ts`), que son solo de la persona. |
| `src/components/nutrition-follow.tsx` | Lo que ve el entrenador: cumplimiento, peso, día por día y check-ins. La alerta "no cuadra" es `mismatch` en `lib/nutrition.ts` y se usa también en Equipo. |
| `src/app/plan/`, `src/nutrition/draft.ts` | Editor del plan. Lo que se arma vive en `draft.ts` (fuera de React, guardado en el celular) y solo se manda con el botón naranja. |
| `src/theme/` | Colores y tipografía (paleta Noche, Big Shoulders Display + Barlow). Nada de colores sueltos en las pantallas. |
| `supabase/migrations/` | SQL del servidor. **Ya aplicadas en la nube: 0001–0005. Nunca las edites.** `0006` en adelante están escritas y probadas, pero falta aplicarlas (ver `docs/pruebas.md`). |
| `scripts/` | Pruebas (`test-*.ts`), PGlite (`pg-server.ts`), Supabase falso con un gimnasio de prueba ya armado (`demo-data.ts`). |
| `docs/` | `pruebas.md` (cómo probar y qué falta), `seguridad.md` (15 ataques), `leyes-ux.md` (15 leyes), `fase5-spec.md`. |

## Reglas de seguridad (no negociables)

1. **Tablas con RLS activado y SIN políticas.** El celular nunca lee ni escribe tablas directo: todo pasa por funciones RPC `security definer` que:
   - revisan `auth.uid()` (`require_user()`) y el rol (`require_staff()`, `is_staff_of`…),
   - tienen `set search_path = public`.
2. **Cada función nueva**:
   - agrégala a la lista `grant execute` al final de la migración (antes va `revoke all ... from public, anon, authenticated`),
   - y agrégala a la lista esperada en `scripts/test-server.ts`. Si no, la prueba falla, y está bien que falle.
3. **El servidor no confía en el celular:**
   - todo número pasa por `clean_row` con mínimo y máximo,
   - todo ajuste, por la lista blanca de `clean_settings`,
   - todo JSON tiene tope de tamaño,
   - `clean_row` corta los textos a 1.000 caracteres.
4. Lo que decide el entrenador (planes, accesos, rutinas asignadas, videos por miembro) **lo escribe solo el entrenador por RPC**. El miembro no lo puede cambiar con `sync_push`; mira cómo se protegen hoy las rutinas asignadas (`assigned_by`).
5. Para cada RPC nueva, prueba en `test-server.ts` que:
   - el dueño y el entrenador pueden,
   - un miembro no puede,
   - alguien de otro gimnasio no puede,
   - sin sesión no puede.
6. Las acciones del equipo quedan en `audit_log` con `log_event(...)`.
7. **Storage:**
   - buckets privados, con la ruta validada por regex en la política,
   - las fotos de progreso nunca las ve el entrenador,
   - archivos con nombre al azar (`newMediaPath`).
8. **Secretos:**
   - en la app y en el repo solo van la URL y la clave pública (`EXPO_PUBLIC_*`),
   - nunca la clave `service_role`/secret, la contraseña de la base de datos ni el secreto de Google,
   - `.env` no se sube a git.
9. **No apliques migraciones a la base real de Supabase.** Escribe el archivo y pruébalo con PGlite (`npm test`). Geancarlo lo aplica en el SQL Editor cuando lo revise.
10. Datos de salud (alimentación): una sola casilla de autorización antes de guardar (Ley 1581), sin avisos legales en pantalla. Al borrar la cuenta se va todo.
11. **Ningún pago pasa por la app.** Nada de precios, botones, enlaces ni pasarelas de pago. El entrenador cobra por fuera y en la app solo activa planes con fecha de vencimiento.

## Cómo agregar una tabla que se sincroniza (lista completa)

Celular:
- Paso de migración en `schema.ts` (`SCHEMA_VERSION + 1`).
- Agregarla a `SYNC_TABLES` (orden: padres antes que hijos).
- Agregarla a `BACKUP_TABLES` si va al respaldo.

Servidor (`0005_...sql`):
- `create table` con:
  - `user_id uuid not null references auth.users on delete cascade`,
  - las columnas del celular con el mismo nombre,
  - `updated_at text not null`, `deleted_at text`,
  - `rev bigint not null default nextval('public.sync_rev')`.
- Índice `(user_id, rev)`.
- `enable row level security`.
- `insert into sync_tables (name, pk, sort)`.
- Límites en `clean_row`.

Pruebas:
- `test-sync.ts`: sube, baja y la recupera un celular nuevo.

Columnas nuevas en una tabla que ya existe: van en los dos lados (celular y servidor) y, si son números, también en `clean_row`.

## Trampas conocidas

- **React Compiler** memoriza según los argumentos. Lo que dependa de estado global (catálogo del gimnasio) recibe la versión como argumento: `getExercise(id, v)` con `const v = useCatalogVersion()`. Si no, la pantalla no se actualiza.
- RN 0.88 no tiene `StyleSheet.absoluteFillObject`: usa `{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }`.
- No nombres un estado local igual que una función importada (ya pasó con `setPicked`).
- Al bajar de la nube, `PRAGMA foreign_keys = OFF` (la nube manda por orden de cambio, no padres primero).
- Las series de tipo `warmup` **no cuentan** para récords, volumen, progresión, logros ni el mapa muscular. Revisa todas las consultas al tocar series.
- Peso corporal siempre en kg; la unidad kg/lb solo aplica a las pesas. Guarda en kg y muestra en la unidad del usuario (`lib/units.ts`).
- Después de agregar una librería nativa: `npx expo install` y una build nueva (EAS). Expo Go no la tendrá.

## Diseño y UX

- Sigue `docs/leyes-ux.md`:
  - pocos toques (Fitts),
  - una pregunta por pantalla y **un solo botón naranja (`primary`) por vista**,
  - lo avanzado detrás de ⋯ (divulgación progresiva),
  - palabras de la calle, sin siglas (nada de RIR, 1RM, PC, drop),
  - defaults buenos,
  - mostrar lo de la vez pasada en lugar de pedir que el usuario lo recuerde,
  - grupos en `Card`.
- Todo lo tocable usa `Tap`: responde al presionar, con vibración leve.
- Pantallas vacías con el botón que hace falta. Nada de tutoriales largos: consejos cortos con `components/tip.tsx`.
- Al terminar cada fase, agrega a `docs/leyes-ux.md` qué ley se aplicó y dónde.
