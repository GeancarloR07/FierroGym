# Fierro

Registra. Sube. Repite. App para registrar el entreno en el gimnasio: series, repeticiones y peso con pocos toques y **sin necesidad de señal**.

Hecha con Expo SDK 58, React Native 0.88, Expo Router, SQLite y Supabase (nube).

**¿Vas a probar lo nuevo o a seguir en otro computador?** Empieza por [`docs/pruebas.md`](docs/pruebas.md).

## Probarla en tu celular (5 minutos)

1. Instala **Node.js 20 o más nuevo** en tu computador.
2. Instala **Expo Go** en tu celular (Play Store o App Store). Debe ser la versión compatible con el SDK 58.
3. Descomprime el proyecto, entra a la carpeta `fierro` (la que tiene `package.json`) y ejecuta:
   ```bash
   npm install
   npx expo start
   ```
4. Escanea el código QR con Expo Go (en Android) o con la cámara (en iPhone). El computador y el celular tienen que estar en la misma red wifi. Si tu red bloquea la conexión, usa `npx expo start --tunnel`.

**Si ya tenías la fase 1:** reemplaza la carpeta, vuelve a ejecutar `npm install` (hay paquetes nuevos: cámara, audio y gráficas) y abre la app con `npx expo start -c`. La `-c` borra la caché de Metro. Tus datos se conservan, porque la base de datos se actualiza sola.

Todo se guarda en el teléfono. Los GIF de los ejercicios se descargan la primera vez que abres cada uno y quedan guardados para cuando no haya señal.

## Lo que trae la fase 1

- **Primera vez:** preguntas por tu experiencia (para sugerirte el descanso) y por la unidad, kg o lb.
- **Rutinas:** creas, editas y reordenas rutinas, con series y rango de reps. Trae plantillas: Full Body, Torso/Pierna y Empuje/Jalón/Pierna.
- **Entreno:**
  - Cada serie llega llena con lo de la vez pasada. Al completar una serie, las que siguen heredan su peso y reps, así que la siguiente es **un solo toque**.
  - Botones +/− grandes; si tocas el número, lo escribes directo. En ejercicios con barra, el primer "+" arranca en el peso de la barra.
  - Columna "Anterior" con lo que hiciste la vez pasada.
  - Tipos de serie (en ⋯): normal, descendente, al fallo y aproximación (A). Anotar cuántas repeticiones te quedaban es opcional y se activa en Perfil → Mi entreno.
  - Superseries: en el menú ⋯, la opción "Superserie con el siguiente". Dentro de la superserie no hay descanso hasta terminar la ronda.
  - Notas por ejercicio, como "asiento en la posición 4".
  - La pantalla no se apaga mientras entrenas.
- **Descanso:**
  - Arranca solo al completar una serie.
  - El tiempo sugerido depende de tu experiencia y de si el ejercicio es compuesto o de aislamiento: compuesto 1:30 / 2:00 / 3:00, aislamiento 1:00 / 1:15 / 1:30.
  - Lo ajustas por ejercicio (±15 s) y la app lo recuerda.
  - Vibra y manda una notificación aunque tengas la pantalla bloqueada.
- **Calculadora de discos:** usa la barra y los discos de **tu** gimnasio, en kg o lb, con cuántos pares hay de cada uno. Si el peso exacto no se puede armar, te muestra la opción más cercana por debajo y por encima.
- **Historial:** tus entrenos agrupados por mes, con duración, series y volumen, y el detalle de cada uno.
- **Ejercicios:** 1.324, con buscador en español o inglés, filtro por zona del cuerpo, GIF e instrucciones en español.

## Lo nuevo en la fase 2

- **Progreso (pestaña nueva):**
  - Mapa del cuerpo que se "calienta" según las series que llevas en la semana.
  - Récords recientes en oro.
  - Cada ejercicio con su tendencia; al entrar ves la gráfica del 1RM estimado, la mejor serie y una tabla con todas las sesiones.
- **Récords en vivo:** cuando superas tu mejor marca aparece "RÉCORD" en oro con vibración, y la serie queda marcada con un trofeo.
- **Sugerencias de progresión:**
  - Si la vez pasada llegaste al tope del rango en todas las series, te propone subir peso ("Hoy sube a 82,5 kg") con un botón para aplicarlo.
  - Si llevas 3 sesiones sin mejorar, te propone una semana de descarga.
- **Cuerpo:**
  - Peso con gráfica y promedio móvil.
  - Medidas: cintura, pecho, brazo y pierna; y además cadera, cuello y % grasa.
  - Fotos de frente, perfil y espalda con silueta guía y espera de 3 s. Se guardan solo dentro de la app.
  - Comparador antes/después con deslizador.
  - Recordatorio cada 4, 8 o 12 semanas.
  - Reporte "Tus 3 meses".
- **Resumen al terminar:** abre con los récords que rompiste y con cuánto subió el volumen frente a la vez pasada.
- **Inicio:** "Te toca hoy" con la siguiente rutina de tu rotación y su duración estimada.
- **Arreglos y mejoras de la fase 1:**
  - Se corrigió el error del canal de notificaciones en Android y el error de "wake lock" en web.
  - "Completar serie" se habilita apenas escribes el peso y las reps, sin tener que cerrar el teclado.
  - El buscador de ejercicios es mucho más rápido.
  - Todo lo que tocas responde al instante.
  - El descanso se configura por ejercicio en la rutina.
  - Al terminar el descanso suena una campanita y vibra el celular. Con la app en segundo plano llega como notificación. Se puede desactivar en Perfil → Descanso y avisos.
- **Las 15 leyes de UX:** ver `docs/leyes-ux.md`.

## Lo nuevo en la fase 4: nube y modo entrenador

**Cuenta y nube (Perfil → Mis datos).** Con una cuenta (correo y contraseña), todo queda guardado en Supabase: entrenos, rutinas, medidas, fotos, logros y ajustes. La app sigue funcionando igual sin señal. Sincroniza sola:
- apenas el celular se conecta a wifi o datos,
- al abrir la app,
- 5 segundos después de cada cambio (agrupa las series),
- y cada 10 minutos mientras está abierta.

Si pierdes o cambias el celular: instalas Fierro, tocas **Ya tengo cuenta** en la bienvenida e inicias sesión. Vuelve todo. Si los dos celulares cambian lo mismo, gana el cambio más reciente. Al cerrar sesión el celular queda limpio; los datos siguen en la nube.

**Empezar de cero (Perfil → Mis datos → Limpiar este celular).** Con sesión, cierra la sesión y deja el celular como recién instalado (todo sigue en tu cuenta). Sin sesión, borra todo lo del celular. Sirve para probar con varias cuentas en el mismo celular.

**Probar en el navegador del computador:** `npx expo start --web`. Usa la misma nube, así que puedes tener la cuenta del entrenador en el computador y la del miembro en el celular al mismo tiempo.

**Gimnasio y roles.** El dueño crea el gimnasio y recibe dos códigos: uno para miembros (6 letras) y otro para entrenadores (8 letras, solo para su equipo). Cada persona escribe el código al registrarse, o después en Perfil → Mi gimnasio.

**Modo entrenador (pestaña Equipo, solo entrenadores y dueño).**
- Lista de miembros ordenada por quién necesita atención: inactivo hace 7 días o más, estancado, sin rutina asignada. También muestra quién va bien (récords, meta cumplida).
- Ficha de cada miembro: alertas, rutinas, progreso por ejercicio (1RM estimado, tendencia, récords, estancamiento), últimos entrenos y medidas. **Las fotos nunca se comparten.**
- Crear o editar rutinas para un miembro con todas las reglas: series, rango de reps, descanso, cuánto subir (en kg o lb, según como lo tenga el miembro) y si la app sugiere (Auto) o no (Manual). Puedes copiar una de tus rutinas o ajustar una que armó el miembro. Le llega al celular en la próxima sincronización, con la etiqueta "Entrenador" y tu nota.

**Sobrecarga progresiva mejorada.**
- Doble progresión en la unidad del usuario: en kilos sube de a 2,5 kg; en libras, de a 5 lb.
- Si no toca subir peso, te pone una meta de reps (+1 por serie hasta el tope del rango).
- Incremento por ejercicio (por ejemplo +1 kg en laterales) y opción Manual.
- Ejercicios con peso corporal: primero reps y, al tope, te sugiere agregar lastre.
- Ejercicios sueltos traen rango por defecto: compuestos 6–10, aislamiento 10–15.

Historial se movió a Progreso → Entrenos anteriores para dejarle espacio a la pestaña Equipo.

### Supabase

La app lee la URL y la clave **pública** del archivo `.env`, que no se sube a Git: se crea copiando `.env.example` (los dos valores están en `eas.json`). De la base de datos (`supabase/migrations/`) ya están aplicadas las migraciones 0001 a 0005; las demás se aplican como dice `docs/pruebas.md`. Todas las tablas están cerradas y la app solo usa funciones que revisan quién llama. La contraseña de la base de datos y la clave secreta nunca van en la app.

Si borras el `.env`, la app funciona como antes: todo queda en el celular, sin nube.

Para probar sin internet hay un Supabase de prueba con la misma base de datos: `npm run supabase:prueba` (queda en http://127.0.0.1:54321).

## Inicio de sesión (cuenta primero, con Google)

Al abrir la app lo primero es entrar: **Continuar con Google**, crear cuenta con correo o entrar con correo. La sesión queda guardada (cifrada) y se renueva sola: no hay que volver a entrar cada vez. Después, la primera vez, tres pasos: nombre (con Google ya viene escrito), cómo vas a usar Fierro (entrenar, entrenador o dueño) y tu entreno.

- **Dueño**: elige "Soy el dueño del gimnasio" y escribe el nombre del gimnasio. Ve los códigos en Equipo → Códigos.
- **Entrenador**: "Soy entrenador" + el código de entrenadores que le da el dueño (o el dueño lo asciende desde su ficha).
- **Miembro**: "Voy a entrenar" + el código de miembros (opcional; se puede poner después).

**Para activar Google (una sola vez):**
1. https://console.cloud.google.com → crea un proyecto "Fierro".
2. "Google Auth Platform" / pantalla de consentimiento: tipo **Externo**, nombre Fierro, tu correo. Luego **Publicar la app** (con correo y perfil no pide revisión de Google).
3. Clientes → Crear cliente OAuth → tipo **Aplicación web**. En "URI de redireccionamiento autorizados" pon:
   `https://xsxvpexjsoqiutektant.supabase.co/auth/v1/callback`
4. Copia el **ID de cliente** y el **secreto**. En Supabase → Authentication → Sign In / Providers → **Google**: actívalo y pégalos. (El secreto va solo ahí; no lo compartas.)
5. Supabase → Authentication → URL Configuration → **Redirect URLs**, agrega:
   `fierro://**`, `exp://**` y `http://localhost:8081/**`

## Generar el APK e instalarlo en celulares Android

El APK se compila en los servidores de Expo (EAS Build). Una compilación = una versión: el APK que sale se puede instalar en todos los celulares que quieras (y mandarlo por WhatsApp como archivo). Ya están listos `eas.json` (perfil `preview` = APK), el paquete `co.fierro.app`, el ícono, la pantalla de carga, los permisos mínimos y la conexión a Supabase.

**La primera vez** (PowerShell, en la carpeta `fierro`):
```bash
npx eas-cli login                    # tu cuenta de Expo (gratis en expo.dev)
npx eas-cli init                     # crea el proyecto en Expo
npx eas-cli update:configure         # activa las actualizaciones por internet
$env:EAS_NO_VCS=1                    # solo si la carpeta no es un repositorio de Git
npx eas-cli build -p android --profile preview
```
Cuando pregunte por la llave de firma (Keystore), di que **sí** y deja que Expo la guarde. En 10 a 20 min sale un enlace: descarga el `.apk`, instálalo y pásalo por WhatsApp (como documento) o Drive. Android pide permitir "instalar apps desconocidas"; si Play Protect avisa, "Instalar de todos modos".

**Cambios en la app (pantallas, textos, lógica): sin compilar otra vez.**
```bash
npx eas-cli update --channel preview -m "qué cambió"
```
Los celulares que ya tienen el APK bajan el cambio solos al abrir la app con internet, y lo aplican la siguiente vez que la abren. No gasta compilaciones.

**Compilar otra vez** solo si cambias algo nativo (un paquete nuevo de Expo, permisos, ícono): sube `version` en `app.json` (1.0.1…) y `versionCode` (2, 3…) y repite el `build`.

**iPhone:** Apple no instala APK (son de Android) ni deja instalar apps fuera de la App Store sin su programa de desarrolladores (US$99/año, que da TestFlight: hasta 10.000 testers con un enlace). Sin pagar: los testers con iPhone usan **Expo Go** con una cuenta de Expo invitada a tu organización en expo.dev, y abren la última actualización publicada (no necesitan tu computador ni tu wifi).

## Lo nuevo: biblioteca del gimnasio, seguridad y orden

**Biblioteca de ejercicios del gimnasio** (Equipo → Ejercicios y videos; solo entrenadores y dueño). Cada gimnasio cambia **solo** lo que quiere y el resto queda como viene:
- **Video propio** de cualquier ejercicio: se graba desde Fierro (720p, sin sonido, máximo 20 s: pesa 2 a 4 MB) o se elige de la galería. Reemplaza al GIF de prueba solo en ese ejercicio.
- **Nombre e indicaciones** ("máquina 3 al fondo, asiento en 4"), y **tipo** (compuesto, aislamiento, cardio).
- **Ocultar** ejercicios que el gimnasio no tiene (quien ya los usó conserva su historial).
- **Crear ejercicios propios** (sus máquinas).
- **Apagar los GIF de demostración** de una vez (son de prueba; antes de vender hay que apagarlos o licenciarlos).
- **Dejarlo como venía** en cualquier ejercicio.

Los videos cargan rápido: se bajan una sola vez y quedan en el celular (sin señal también), y con wifi se bajan antes los de tus rutinas. Los miembros ven el video y las indicaciones en la ficha del ejercicio, y lo del gimnasio sale primero al buscar.

**Seguridad** (detalle en `docs/seguridad.md`): revisión contra los 15 ataques típicos, con pruebas automáticas. Códigos con límite de intentos, sesión cifrada en el celular, el servidor valida todo lo que sube la app, registro de actividad para el dueño, borrar la cuenta, y respaldo con `npm run respaldo`.

**El dueño controla su gimnasio:** cambiar códigos, volver entrenador a un miembro, sacar a alguien, pasarle el gimnasio a otro entrenador y ver la actividad (quién vio qué ficha, quién mandó rutinas, quién cambió videos).

**Interfaz** (detalle en `docs/leyes-ux.md`): la rutina nueva del entrenador aparece en el inicio; "Equipo del gimnasio" en Ajustes pasó a llamarse "Barra y discos" (para no confundirse con la pestaña Equipo); antes de unirse a un gimnasio la app dice qué verá el entrenador.

## Lo nuevo en la fase 3

- **Logo e ícono:**
  - El símbolo es una F hecha con una barra cargada: la barra, dos discos en brasa y un collarín dorado.
  - Ya están el ícono de la app (también el adaptable de Android), la pantalla de carga y el favicon.
  - En código está en `components/logo.tsx`; los archivos, en `assets/logo/`.
- **Meta semanal y racha:**
  - Eliges cuántos días a la semana quieres entrenar (de 2 a 6), al abrir la app por primera vez o en Perfil → Mi entreno.
  - En el inicio ves cómo vas ("1 de 3"), los días que entrenaste y tu racha.
  - La racha cuenta semanas seguidas cumpliendo la meta, así que los días de descanso no la rompen. La semana en curso no la corta mientras no se acabe.
- **Logros:** hay 20, por número de entrenos, récords, racha, toneladas, entrenar en la madrugada o en la noche, y medidas y fotos. Al desbloquear uno sale en dorado en el resumen del entreno. En Progreso → Logros ves los que tienes y cuánto te falta para los demás, empezando por los más cercanos.
- **Tu mes (para historias de Instagram):** una imagen vertical con tus entrenos del mes, el calendario, horas, toneladas, series, récords, el músculo que más trabajaste, tu mejor récord y tu racha, con el logo de Fierro. Se comparte con un toque desde Progreso → Tu mes.
- **Respaldo:** en Perfil → Mis datos → Guardar copia se guardan tus entrenos, rutinas, medidas y logros en un archivo para Drive, WhatsApp o tu correo. Importar lo restaura en otro celular. Las fotos no se incluyen.
- **Peso corporal siempre en kilos**, aunque registres las pesas en libras.

## Estructura

```
src/
  app/            pantallas (Expo Router)
    (tabs)/       Entrenar, Equipo (entrenadores), Progreso, Perfil
    historial     historial de entrenos
    cuenta        crear cuenta, iniciar sesión, estado de la nube
    mi-gym        unirse o crear gimnasio, códigos
    miembro/      ficha del miembro y editor de rutinas del entrenador
    biblioteca/   ejercicios y videos del gimnasio: lista, editor y cámara
    actividad     registro de actividad del gimnasio (solo el dueño)
    progreso/[id] progreso de un ejercicio
    cuerpo/       medidas, registrar, fotos, cámara, comparar, reporte
    logros        logros desbloqueados y por desbloquear
    mes           “Tu mes” para compartir
    entreno.tsx   entreno en curso
    rutina/[id]   editor de rutina
    ejercicios    selector de ejercicios
    discos        calculadora de discos
    gimnasio      barra y discos del gimnasio
  components/     piezas de la interfaz (botones, contadores, barra de descanso)
  db/             SQLite: esquema y consultas. Todo tiene UUID y cada cambio queda en `outbox`
  lib/            lógica pura: descanso, discos, prellenado, unidades, plantillas
  data/           ejercicios (generados desde el dataset) y miniaturas
  theme/          tokens del sistema de diseño Fierro
  sync/           nube: motor de sincronización, fotos, cliente de Supabase, sesión cifrada
  gym/            biblioteca del gimnasio: caché en el celular y videos
supabase/
  migrations/     base de datos y Storage (ya aplicadas en tu proyecto)
scripts/          pruebas, Supabase de prueba y generador de ejercicios
```

## Pruebas

```bash
npm test            # lógica (34) + base del celular + sesión cifrada + servidor y seguridad con Postgres real (19) + sincronización (10)
npm run respaldo    # respaldo de la base de Supabase (ver scripts/respaldo-nube.mjs)
npm run typecheck
```

## Cómo sincroniza

- Cada tabla tiene `id` UUID, `created_at`, `updated_at` y `deleted_at` (los borrados son lógicos).
- La tabla `outbox` registra cada cambio en orden. Al sincronizar primero se sube lo pendiente y luego se baja lo nuevo, de a 500 filas.
- El servidor numera cada cambio (`rev`), y el celular recuerda hasta dónde bajó.
- La primera vez que un celular entra a una cuenta, primero baja lo de la nube y después sube lo suyo. Así un celular nuevo no pisa los ajustes de la cuenta.

## Imágenes de los ejercicios

Las miniaturas y los GIF vienen de [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) y son **© Gym visual — gymvisual.com**. Sirven solo para pruebas personales. Antes de venderle la app a un gimnasio hay que reemplazarlos por videos propios o por una licencia. Para regenerar los datos, ejecuta `python3 scripts/build_exercises.py <carpeta-del-dataset> .`

Los alimentos (`src/data/foods.json`) salen de **USDA FoodData Central** ([fdc.nal.usda.gov](https://fdc.nal.usda.gov)), que es de dominio público (CC0): se pueden usar y vender sin permiso. Los nombres en español, los grupos y las medidas caseras son nuestros.
