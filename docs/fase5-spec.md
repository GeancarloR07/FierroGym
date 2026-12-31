# Fierro — Fase 5: especificación

**Estado (30 de diciembre de 2026): todo está escrito, con pruebas automáticas, y revisado en el navegador. Falta aplicar las migraciones 0006 a 0010 y probar en celulares reales: ver [`pruebas.md`](pruebas.md).**

Cuatro módulos nuevos. Se construyen **en este orden**, una fase a la vez, cada una con sus pruebas y sin romper lo que hay:

| Fase | Módulo | Por qué en este orden |
|---|---|---|
| 5.1 | Series de aproximación (recomendadas o manuales) | Pequeño, lo usa todo el mundo, toca solo el entreno |
| 5.2 | Cardio con solo cronómetro (lo pone el entrenador o el usuario) | Toca las series y el entreno; mejor antes que nutrición |
| 5.3 | Videos: ocultar, por miembro, encuadre uniforme, administrador de Fierro | Amplía la biblioteca que ya existe |
| 5.4 | Alimentación (plan pagado, lo activa el entrenador) | El más grande; se parte en 4 entregas |

Reglas que aplican a todo: ver `CLAUDE.md` (seguridad, sincronización, UX, pruebas).

---

## Decisiones

1. **Ningún pago pasa por la app, nunca.** No hay precios, botones de pago, enlaces de pago ni pasarelas (tampoco más adelante). El entrenador cobra por fuera (Nequi, Daviplata, efectivo) y en la app solo **activa el plan con fecha de vencimiento**; al vencer se oculta solo.
2. **"Administrador"** = el **administrador de Fierro** (Geancarlo): cambia los videos del catálogo base **para todos los gimnasios** (así se reemplazan los GIF de prueba antes de vender). El dueño de cada gimnasio ya edita los de su gimnasio (fase 4).
3. **El plan de alimentación lo hace el entrenador.** No se muestra ningún aviso legal en la pantalla.
4. **Base de alimentos propia**, empaquetada en la app: ~300 alimentos comunes en Colombia con valores de **USDA FoodData Central (dominio público, CC0)**, nombres en español y medidas caseras. El entrenador puede agregar alimentos de su gimnasio.

---

## 5.1 Series de aproximación

### Qué hace
- La app **sugiere como máximo 2** series de aproximación, según el peso de trabajo. Muchas veces sugiere 1 o ninguna.
- **Más de 2 solo si el usuario las agrega** a mano con `+ Aproximación`. No hay tope para las manuales.
- Modo global en **Ajustes → Entreno → Series de aproximación**: `Sugerir` (por defecto) · `Solo cuando las agregue` · `Nunca`.
- El entrenador puede fijar el modo **por ejercicio** en la rutina que le asigna a un miembro (gana sobre el ajuste del usuario).
- Las series de aproximación **no cuentan** para récords, volumen, doble progresión, estancamiento, logros ni mapa muscular (revisar que todas las consultas excluyan `type = 'warmup'`).

### Algoritmo (`src/lib/warmup.ts`, función pura con pruebas)
`suggestWarmups({ workKg, kind, barbell, barKg, gym (discos), unit, firstForMuscle }) → { kg, reps }[]` — **nunca devuelve más de 2**.

| Caso | Sugerencia |
|---|---|
| Cardio · peso ≤ barra sola · peso < 10 kg · aislamiento que no es el primero del músculo en el día | **0** |
| Aislamiento, primero del músculo en el día | **1**: 50 % × 10 |
| Compuesto < 60 kg (135 lb) | **1**: 50 % × 8 |
| Compuesto ≥ 60 kg, pero el músculo ya se calentó con otro ejercicio | **1**: 70 % × 3 |
| Compuesto ≥ 60 kg y primero del músculo en el día | **2**: 50 % × 8 y 75 % × 3 |

- Ejemplo: sentadilla a 100 kg → **50 kg × 8 y 75 kg × 3**. Si sigue con prensa → **1** serie de aproximación.
- Si el 50 % queda por debajo de la barra sola, esa serie es la barra sola × 10.
- Redondear cada peso a algo **armable** con los discos del gimnasio (`lib/plates.ts`). Con mancuernas, al paso de 2 kg (5 lb).
- Quitar las que queden ≥ 90 % del peso de trabajo o repetidas.
- Cada `+ Aproximación` manual propone un peso entre la última aproximación y el de trabajo, y el usuario lo cambia si quiere.
- Descanso tras una aproximación: 45 s. Usa la campanita igual que el descanso normal.

### En el entreno (`entreno.tsx`)
- Encima de las series de trabajo, una fila plegada y discreta: **"Aproximación · 2 · 50 → 75 kg"**. Al abrirla, las filas ya vienen llenas y se completan con un toque. Si la sugerencia es 0, no se muestra nada, salvo el botón `+ Aproximación` en ⋯.
- Si el usuario cambia el peso de trabajo antes de empezar las aproximaciones, se recalculan (a menos que las haya editado a mano).
- Botones: `+ Aproximación` (manual) y, en ⋯, `Quitar aproximaciones`.
- Se distinguen con la letra **A** y un tono más apagado (ya existe `SET_TYPE_LABEL.warmup`).

### Datos
- Ajuste sincronizado `warmup_mode`: `'auto' | 'manual' | 'off'` (agregarlo a `SYNC_SETTINGS` en el celular **y** a `clean_settings` en el servidor).
- `routine_exercises.warmup` y `workout_exercises.warmup` (`TEXT`, null = usa el ajuste del usuario). Migración local nueva + migración del servidor + `trainer_save_routine` lo acepta y lo valida.

### Pruebas
Tabla de casos de `suggestWarmups`: kg y lb, con y sin barra, pesos livianos, 140 kg, mancuernas, segundo ejercicio del mismo músculo, redondeo a discos, y que **ningún caso devuelva más de 2**.

---

## 5.2 Cardio

### Qué hace
- El **usuario** agrega cardio dentro de un entreno (`+ Cardio`) o como **sesión de solo cardio** desde el inicio.
- El **entrenador** pone cardio en la rutina del miembro con **solo los minutos** (por ejemplo "Caminadora · 20 min").

### La tarjeta de cardio: solo el cronómetro
- Nombre de la máquina y un **cronómetro grande**, con `Iniciar` / `Pausar` y `Terminar`. **Nada más**: no se piden velocidad, inclinación, nivel, distancia, frecuencia cardiaca, calorías ni esfuerzo.
- Si el entrenador puso minutos, se ve **"12:30 de 20:00"** con una barra de avance. Al llegar suena la campanita y vibra; si el usuario sigue, el cronómetro sigue contando.
- Si se le olvidó iniciarlo, toca el tiempo y lo corrige (solo el tiempo).
- El cronómetro **no se pierde** si se bloquea la pantalla o se sale de la app:
  - se guarda la hora de inicio y el tiempo se calcula desde ahí;
  - el aviso de la meta va como notificación local (igual que el descanso).
- Catálogo: revisar que existan en español Caminadora, Bicicleta estática, Elíptica, Escaladora, Remo, Saltar lazo, Caminar, Correr (`kind: 'cardio'`).

### Progreso
- En Progreso: **"Cardio esta semana: 95 min"** y las últimas sesiones.
- Ficha del miembro (entrenador): minutos de cardio por semana (últimas 4 semanas).
- El cardio no entra en récords, volumen ni progresión de fuerza.

### Datos
- `sets.duration_s` (celular y servidor; `clean_row` 0–21.600). Las series de cardio viejas (guardadas con peso y reps) se siguen mostrando como estaban.
- `routine_exercises.cardio_min` y `workout_exercises.cardio_min`: minutos meta (`clean_row` 1–240; null = sin meta). `trainer_save_routine` lo acepta y lo valida.

---

## 5.3 Videos

### Lo que se pide
1. El **usuario** puede **ocultar** el video de un ejercicio para él (y volver a mostrarlo).
2. El **entrenador** (y el dueño) puede quitar o cambiar el video de un ejercicio **para todo el gimnasio** (ya existe) **o solo para los miembros que elija**, desde la biblioteca o desde la rutina del miembro.
3. Los videos grabados deben **verse igual de bien que los precargados**.
4. El **administrador de Fierro** cambia los videos del catálogo base para todos.

### Qué video se muestra (gana el primero que aplique)
1. El usuario lo ocultó → "Video oculto · Mostrar".
2. Video o "sin video" que el entrenador puso **para ese miembro**.
3. Video o "sin video" del **gimnasio**.
4. Video del **catálogo base** (administrador de Fierro).
5. GIF de demostración (si el gimnasio no los apagó).
6. Nada: tarjeta "Este ejercicio todavía no tiene video".

### Que se vea bien (encuadre uniforme)
- Todo se muestra en un **marco 1:1** (igual que los GIF), recortado al centro (`contentFit="cover"`), en bucle, sin sonido, con la portada mientras carga. Al tocarlo se abre a **pantalla completa sin recortar**, con pausa.
- Al grabar: **guía cuadrada** en el centro de la cámara ("Que todo el movimiento quede dentro del cuadro") y cuenta regresiva de 3 s antes de empezar.
- Portada (`poster`) al segundo 1 también en web (canvas), para que las listas no queden con huecos.
- Vista previa del encuadre antes de guardar: "Así lo verán tus miembros".

### Pantallas
- **Ficha del ejercicio y entreno**: en ⋯, `Ocultar video` / `Mostrar video`. En Ajustes, "Videos ocultos" para recuperarlos.
- **Biblioteca → editar ejercicio**: al guardar un video, **"¿Para quién?"** → `Todo el gimnasio` · `Solo algunos miembros` (lista con buscador y selección múltiple). También `Quitar el GIF de este ejercicio` (sin video para todo el gimnasio).
- **Ficha del miembro**: sección "Videos solo para {nombre}" (ver, cambiar, quitar).
- **Editor de rutina del miembro**: en cada ejercicio, ⋯ → `Video para {nombre}`.
- **Administrador de Fierro**: la misma biblioteca, con el interruptor "Catálogo base (todos los gimnasios)". Solo aparece si su cuenta está en `platform_admins`.

### Datos y seguridad
- `exercise_prefs.hide_media` (`INTEGER`, sincronizado; es del usuario).
- `gym_exercises.media_off` (`boolean`): sin video para todo el gimnasio.
- Tabla **`member_media`** `(gym_id, member_id, exercise_id, video_path, poster_path, media_off, updated_by, updated_at)`. Se escribe solo por RPC del equipo del gimnasio: `trainer_set_member_media(p_members uuid[], p_exercise_id, p_patch)`, `trainer_clear_member_media(...)`. Cada miembro recibe **solo sus filas** dentro de `gym_catalog` (campo `mine`). Un mismo archivo de video puede servir a varios miembros: se borra del Storage solo cuando ya nadie lo usa (la RPC devuelve las rutas huérfanas).
- **Administrador de Fierro**: tabla `platform_admins(user_id)` (se llena a mano por SQL, nunca desde la app); tabla `base_media(exercise_id, video_path, poster_path, media_off, updated_at)`; RPC `base_catalog(p_since)` para todos y `admin_set_base_media(...)` solo para administradores. Bucket **`catalogo`** de lectura pública (no tiene datos personales y así carga rápido desde el CDN); solo los administradores escriben (política con `is_platform_admin()`).
- Todo cambio queda en `audit_log`.

---

## 5.4 Alimentación (plan pagado)

### Acceso
- **Oculto para todos**, salvo para los miembros a los que el entrenador se lo **activa**: `member_plans.nutrition_enabled = true` y `nutrition_until ≥ hoy` (hora de Bogotá).
- Activar o desactivar: RPC `trainer_set_nutrition_access(p_member, p_enabled, p_until, p_note)`, solo el equipo del gimnasio de ese miembro. Queda en `audit_log`.
- **La app no cobra ni muestra precios.** El entrenador cobra por fuera; en la app solo elige "Activar hasta: [fecha]" (atajos: 1 mes, 3 meses) y una nota opcional para él ("pagó por Nequi el 3 de enero").
- Al vencer, el módulo desaparece solo para el miembro. Sus registros no se borran: vuelven si lo reactivan.
- En Equipo, alertas: "El plan de alimentación de Ana vence en 3 días" y "Pedro cumplió 40 % esta semana".
- Al miembro: pestaña **Nutrición** con `hidden` (ocupa el puesto que Equipo deja libre en los miembros, que hoy ven 4 pestañas). Verificar en Android que una pestaña escondida no cuente en el límite de 5; si cuenta, Nutrición va como tarjeta grande en Entrenar.

### Lo que arma el entrenador
1. **Datos iniciales** del miembro (los llena el miembro la primera vez): estatura, edad, sexo, actividad, objetivo, alergias, intolerancias, preferencias (vegetariano…), horarios, presupuesto, condiciones médicas (opcional).
   - Al final, **una sola casilla** (no es un aviso ni un texto largo): "Acepto que mi entrenador vea lo que registro en alimentación, incluidas las fotos de mis comidas". Es la autorización expresa que pide la Ley 1581 para datos de salud. Se guarda `consent_at`; sin marcarla no se guarda nada.
2. **Calculadora** (ayuda, no obliga): Mifflin-St Jeor con el último peso de Medidas, factor de actividad y ajuste por objetivo (déficit −15 a −20 %, mantenimiento, volumen +10 %, recomposición). Macros: proteína 1,6–2,2 g/kg, grasa ≥ 0,6 g/kg y el resto en carbohidratos. El entrenador puede cambiar todo.
   - **Avisos de seguridad**: calorías por debajo del metabolismo basal, proteína > 3 g/kg o grasa < 0,5 g/kg piden confirmación. No se permite guardar un plan por debajo de 1.200 kcal sin escribir el motivo.
3. **Comidas del día**: desayuno, media mañana, almuerzo, algo, cena, pre y post entreno (las que use). Cada comida con **opciones A, B y C**, con alimentos y porciones (gramos o medidas caseras: "1 taza de arroz", "150 g de pechuga"). Los totales se calculan solos y se ven en verde, amarillo o rojo frente a la meta.
4. Opcional: **día de entreno y día de descanso** con metas distintas.
5. **Suplementos** con horario (creatina 5 g, proteína después de entrenar…).
6. **Agua** diaria.
7. **Notas** del entrenador.
8. **Plantillas**: guardar el plan como plantilla ("Déficit 1.800") y asignarla a otro miembro, ajustándola.

### Lo que hace el miembro (pocos toques)
- **Hoy**:
  - Anillo de comidas cumplidas, barras estimadas de proteína y calorías frente a la meta, agua (`+250 ml`) y suplementos para marcar.
  - Cada comida con tres botones: `✓ Cumplí`, `⇄ Cambié` (elige otra opción o busca el alimento) y `✕ No comí`.
  - Foto del plato según lo que decida el entrenador (ver "Fotos de las comidas"). Si se pide foto, **tomarla ya marca la comida como cumplida**: un solo paso.
- **Mi plan**: todo el plan con las opciones y las notas, y quién lo hizo.
- **Lista de mercado**: se arma sola con las cantidades de 7 días, por grupos, para ir tachando.
- **Check-in semanal**: peso (va a Medidas), cómo le fue (1 a 5) y un comentario. El entrenador lo ve.
- **Motivación**: racha de días cumpliendo la proteína, resumen del domingo ("cumpliste 6 de 7 días"), una celebración al completar el día (pico y final).
- Recordatorios opcionales a la hora de cada comida (notificación local).

### Lo que ve el entrenador (ficha del miembro → Alimentación)
- Estado ("activo hasta el 15 de enero"), activar o renovar, editar el plan.
- Cumplimiento de los últimos 7 y 28 días, agua, suplementos, tendencia de peso frente al objetivo.
- Fotos de las comidas por día, con la hora en que se tomaron, y check-ins semanales.
- **Alerta "no cuadra"**: si el miembro marca 85 % o más de cumplimiento durante 3 semanas pero su peso va en contra del objetivo (o no se mueve), le aparece al entrenador: "Revisa con Ana: marca casi todo cumplido, pero el peso no baja hace 3 semanas". La báscula es el control más difícil de engañar.

### Fotos de las comidas (para que el miembro no engañe al entrenador)
- **El entrenador decide por miembro**: `No pedir foto` · `Foto opcional` (por defecto) · `Foto obligatoria` en las comidas que elija (por ejemplo, solo almuerzo y cena).
  - Pedirla en todas las comidas cansa, y el miembro termina dejando de registrar. Por eso se recomienda pedirla solo en las comidas principales.
- **Solo con la cámara, dentro de la app y en ese momento.** No se puede subir desde la galería, así no sirven fotos viejas ni de internet. La app guarda la hora en que se tomó (`taken_at`) y el servidor la hora en que llegó.
- Se puede tomar sin señal: queda en el celular y sube cuando haya conexión, con su hora original.
- **Livianas**: 720 px, JPEG calidad 0,6 (≈ 100 KB).
- **Se borran solas a los 30 días**, para no llenar el almacenamiento: el plan gratis de Supabase trae 1 GB. 30 miembros × 3 fotos al día ≈ 270 MB, y con el borrado se queda en ese tamaño.
  - El celular del miembro borra al sincronizar las suyas de más de 30 días (API de Storage, nunca con SQL sobre `storage.objects`).
  - Al borrar la cuenta se borran todas.

### Datos
- `member_plans` `(gym_id, member_id, nutrition_enabled, nutrition_until date, nutrition_note, photo_mode 'off' | 'optional' | 'required', photo_slots text[], updated_by, updated_at)`. Solo RPC del equipo. El miembro lo lee con `my_plan()`. `nutrition_note` es solo para el equipo (no se le manda al miembro).
- `nutrition_plans` `(id, gym_id, member_id null = plantilla, name, goal, kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml, rest_day jsonb, meals jsonb, supplements jsonb, notes, author_name, created_at, updated_at)`.
  - **No** va en `sync_tables`: lo escribe solo el entrenador (`trainer_save_nutrition_plan`); el miembro lo baja con `my_nutrition(p_since)` y queda guardado en el celular para usarlo sin señal.
  - El servidor valida el tamaño del JSON (≤ 50 KB) y los rangos.
- Del miembro, **sí** van en `sync_tables`, con límites en `clean_row`:
  - `nutrition_intake`: datos iniciales y `consent_at`.
  - `nutrition_logs` (id, date, slot, status `ok | swap | skip`, option, foods JSON, kcal, protein_g, photo_path, taken_at, note).
  - `nutrition_days` (date, water_ml, supplements JSON, hunger, energy, note).
  - `nutrition_checkins`.
  - Ojo: `clean_row` corta los textos a 1.000 caracteres. `foods` (JSON) se guarda corto (`[{id, g}]`, máx. 15 alimentos); si hace falta más, se sube el límite **solo** para esa columna.
- El entrenador los lee con `member_nutrition(p_member)`: revisa `is_staff_of` **y** que el plan esté activo; si no, no devuelve nada.
- Fotos de comidas: bucket privado **`nutricion`** (solo `image/jpeg`, máx. 1 MB por archivo), ruta `<miembro>/<fecha>/<ts>-<azar>.jpg`.
  - Las ve el miembro, y el equipo de su gimnasio solo mientras el plan esté activo.
  - Solo el miembro sube.
  - Son distintas de las fotos de progreso, que siguen siendo solo de la persona.
- **Base de alimentos**: `src/data/foods.json` (nombre, grupo, por 100 g: kcal, proteína, carbohidratos, grasa y fibra, más medidas caseras). Alimentos del gimnasio: tabla `gym_foods` (RPC del equipo), que se baja con el catálogo.
- Al borrar la cuenta o salir del gimnasio, todo lo de alimentación se va con la persona.

### Entregas
- **5.4a**: acceso, vencimiento y alertas, datos iniciales con su casilla de autorización, pestaña oculta y visible.
- **5.4b**: editor del plan con calculadora, comidas, plantillas y base de alimentos.
- **5.4c**: registro diario del miembro (Hoy, agua, suplementos, cambios), lista de mercado y recordatorios.
- **5.4d**: fotos de comidas (modo por miembro, solo cámara, borrado a 30 días), check-in semanal, vista del entrenador con cumplimiento y alerta "no cuadra".

---

## Pruebas obligatorias por fase
- Lógica pura: `scripts/test-logic.ts` (aproximación, calculadora de calorías, lista de mercado, cumplimiento, alerta "no cuadra", prioridad de videos).
- Servidor (PGlite, `scripts/test-server.ts`):
  - Cada RPC nueva: el dueño o entrenador del gimnasio puede, un miembro no, otro gimnasio no.
  - Plan vencido → el miembro no ve la alimentación y el entrenador no lee sus registros ni sus fotos.
  - El miembro no puede cambiar `member_plans` (ni activarse el plan, ni cambiar la fecha, ni el modo de fotos).
  - Límites de `clean_row`.
  - Lista de funciones permitidas actualizada.
- Sincronización (`scripts/test-sync.ts`): las tablas nuevas suben y bajan; un celular nuevo las recupera.
- Web de punta a punta con `npm run supabase:prueba` (Supabase de prueba).
