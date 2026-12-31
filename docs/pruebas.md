# Cómo probar Fierro

Guía para Geancarlo y para el Claude que siga en otro computador. Ve en orden: preparar el computador, pruebas automáticas, gimnasio de prueba, poner al día la nube y, al final, el celular.

Lo que pruebes, márcalo en las listas (`[ ]` → `[x]`) y súbelo: así se sabe en qué vas desde cualquier computador.

## En qué vamos (30 de diciembre de 2026)

| Parte | Código | Pruebas automáticas | Navegador | Celular real |
|---|---|---|---|---|
| 5.1 Series de aproximación | ✅ | ✅ | ✅ | ✅ (con la interfaz anterior) |
| Interfaz nueva (un ejercicio a la vez) | ✅ | ✅ | ✅ | ⬜ |
| 5.2 Cardio con cronómetro | ✅ | ✅ | ✅ | ⬜ |
| 5.3 Videos por persona y catálogo base | ✅ | ✅ | ✅ | ⬜ |
| 5.4 Alimentación completa | ✅ | ✅ | ✅ | ⬜ |

- **En la nube real están aplicadas las migraciones 0001 a 0005.** Faltan la 0006, 0007, 0008, 0009 y 0010 (paso 4). Mientras tanto la app funciona, pero cardio no guarda el tiempo en la nube, y no hay videos por persona ni alimentación.
- **Nunca se ha probado en un celular:** la interfaz nueva, avisos y notificaciones, cardio con la pantalla bloqueada, grabar videos y tomar fotos de comidas. Es lo más importante de la lista.

---

## 1. Preparar el computador (una vez)

Necesitas [Git](https://git-scm.com) y [Node.js](https://nodejs.org) 20 o más nuevo.

```bash
git clone https://github.com/GeancarloR07/FierroGym.git
cd FierroGym
npm ci
```

Crea el archivo `.env`, que no viaja por Git:

1. Copia `.env.example` y ponle de nombre `.env`.
2. Abre `eas.json` y copia de ahí los dos valores: `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_KEY`. Son públicos, por eso están en el repositorio.

La contraseña de la base de datos, la clave secreta de Supabase y el secreto de Google **no van** en ningún archivo del proyecto.

## 2. Pruebas automáticas (menos de un minuto)

```bash
npm test
npx tsc --noEmit
```

No necesitan internet, ni celular, ni tocan la nube real: el servidor se prueba en una base de datos temporal. Deben terminar así, y `tsc` sin escribir nada:

| Prueba | Qué revisa | Debe decir |
|---|---|---|
| `test-logic` | Cálculos: discos, progresión, cardio, calorías, alertas | 88 pruebas pasaron |
| `test-db` | La base del celular y sus actualizaciones | 6 con ✓ |
| `test-server` | Permisos: quién puede ver y cambiar qué | 31 pruebas del servidor pasaron |
| `test-sync` | Subir, bajar y recuperar todo en un celular nuevo | 20 pruebas de sincronización pasaron |

Si `tsc` se queja de rutas en un computador recién preparado, enciende la app una vez (`npx expo start`), ciérrala con Ctrl + C y repite: los nombres de las pantallas se generan ahí.

## 3. Probar en el computador, sin tocar la nube real

Hay un Supabase de mentiras con un gimnasio ya armado. Todo vive en la memoria: al apagarlo se borra y al prenderlo vuelve a empezar igual.

**Terminal 1: el Supabase de prueba**
```bash
npm run supabase:prueba
```

**Terminal 2: la app** (PowerShell)
```powershell
$env:EXPO_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321"
$env:EXPO_PUBLIC_SUPABASE_KEY="clave-falsa-solo-para-pruebas-locales"
npx expo start --web --port 8099
```

En Mac, Linux o Git Bash:
```bash
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_KEY=clave-falsa-solo-para-pruebas-locales npx expo start --web --port 8099
```

Abre http://localhost:8099, toca **Ya tengo cuenta con correo** y entra. La contraseña de todos es `prueba1234`.

| Correo | Quién es | Qué trae |
|---|---|---|
| `dueno@prueba.co` | Ana, la dueña | El gimnasio y sus códigos |
| `entrenador@prueba.co` | Tomás, el entrenador | Ve a Leo y a Sara en Equipo |
| `miembro@prueba.co` | Leo | 6 semanas de entrenos, plan de alimentación y 24 días de comidas |
| `nuevo@prueba.co` | Sara | Vacía: sirve para activarle la alimentación desde cero |
| `admin@prueba.co` | Administrador de Fierro | No es de ningún gimnasio; cambia el catálogo base |

Para ver dos personas a la vez, abre una en la ventana normal y otra en una de incógnito.

En el navegador **no** se pueden probar: vibración, notificaciones, pantalla bloqueada ni el uso sin señal. Eso va en el celular.

Cuando termines, cierra esa terminal: las dos variables solo valen ahí. En una terminal nueva la app vuelve a usar la nube real.

## 4. Poner al día la nube real (una sola vez, lo hace Geancarlo)

Hazlo antes de probar en el celular. Claude no aplica esto: solo escribe los archivos.

1. **Respaldo**, si ya hay datos que te importen: las instrucciones están al inicio de `scripts/respaldo-nube.mjs`.
2. Entra a [supabase.com](https://supabase.com), abre el proyecto de Fierro y ve a **SQL Editor**.
3. Abre cada archivo de `supabase/migrations/`, copia **todo**, pégalo en una consulta nueva y toca **Run**. Uno por uno y en este orden:

| Orden | Archivo | Para qué |
|---|---|---|
| 1 | `0006_cardio.sql` | Tiempo de cardio y minutos que pone el entrenador |
| 2 | `0007_videos.sql` | Videos por persona, ocultar y catálogo base |
| 3 | `0008_storage_catalogo.sql` | Dónde se guardan los videos del catálogo base |
| 4 | `0009_alimentacion.sql` | Todo lo de alimentación |
| 5 | `0010_storage_nutricion.sql` | Dónde se guardan las fotos de comidas |

   - Cada una debe terminar en "Success". Si Supabase advierte que la consulta puede borrar cosas ("destructive operations"), confirma: es porque reemplaza funciones y reglas por su versión nueva. No borra datos.
   - Si sale un error, **no sigas con la siguiente**: copia el error completo y pásaselo a Claude.
   - ¿No recuerdas cuáles pegaste? Vuelve a pegarlas **todas, desde la 0006 y en orden**. Repetirlas así no daña nada. Lo que no se puede es repetir una vieja sola: dejaría funciones viejas encima de las nuevas.

4. Comprueba que quedó todo. Pega esto y deben salir cinco `true`:

```sql
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sets' and column_name = 'duration_s') as m0006_cardio,
  to_regclass('public.base_media') is not null as m0007_videos,
  exists (select 1 from storage.buckets where id = 'catalogo') as m0008_catalogo,
  to_regclass('public.nutrition_plans') is not null as m0009_alimentacion,
  exists (select 1 from storage.buckets where id = 'nutricion') as m0010_fotos;
```

5. **Volverte administrador de Fierro** (para cambiar los videos de todos los gimnasios). Primero crea tu cuenta en la app; después pega esto con tu correo:

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'tu-correo'
on conflict do nothing;
```

Cierra y abre la app: en **Perfil** aparece "Catálogo base".

6. Anota aquí que ya está: `[ ]` Migraciones 0006 a 0010 aplicadas el ____. Desde ese momento **no se editan**: cualquier cambio va en una `0011` nueva.

## 5. Abrir la app en el celular

En una terminal nueva, dentro del proyecto:

```bash
npx expo start
```

Escanea el código QR con **Expo Go** (Android) o con la cámara (iPhone). El computador y el celular deben estar en el mismo wifi; si la red bloquea la conexión, usa `npx expo start --tunnel`. Si algo se ve viejo, `npx expo start -c`.

Para probar los roles necesitas **dos cuentas**: por ejemplo, la del dueño en el navegador del computador (tecla `w` en esa misma terminal) y la del miembro en el celular. Usa correos de prueba y al final bórralas en Perfil → Mis datos → Borrar mi cuenta.

Para repartirla sin el computador, los pasos están en el README, en "Generar el APK". Esta fase no agregó librerías nativas: si ya hay un APK instalado, basta con mandar la actualización por internet (`npx eas-cli update`).

---

## 6. Qué probar

Dice **(cel)** lo que solo se puede revisar en un celular. Empieza por eso.

### Entrar y pestañas
- [ ] Crear cuenta, elegir "Soy el dueño del gimnasio" y ver los códigos en Equipo.
- [ ] En otra cuenta, "Voy a entrenar" con el código de miembros. Aparece en Equipo del dueño.
- [ ] **(cel)** Entrar con Google.
- [ ] **(cel)** En Android, un entrenador que también tenga alimentación activa ve las **5 pestañas** completas, sin letras cortadas.

### Entreno (interfaz nueva)
- [ ] Empezar la rutina de hoy: un ejercicio a la vez y "Completar serie" siempre en el mismo sitio.
- [ ] La segunda vez sale "La vez pasada" con el peso y las repeticiones.
- [ ] En ⋯: tipo de serie, qué discos poner, nota, agregar serie, borrar serie.
- [ ] **Superserie:** ⋯ → "Unir con el siguiente". Pasa de un ejercicio al otro sin descanso y descansa al cerrar la ronda. Al separar, vuelve a la normalidad.
- [ ] **Aproximación:** con 60 kg o más en un ejercicio grande sugiere hasta 2, marcadas con la letra **A**. No cuentan como récord ni en el peso total.
- [ ] **(cel)** El descanso avisa con vibración y campanita, también con la pantalla bloqueada.
- [ ] **(cel)** Entrenar en **modo avión**, terminar, y al volver la señal comprobar que el entreno llega al otro dispositivo.
- [ ] **(cel)** Letra grande en los ajustes del celular: nada se corta ni se monta.

### Cardio
- [ ] "Solo cardio" desde Entrenar, y "Agregar cardio" dentro de un entreno.
- [ ] El entrenador pone "Caminadora, 20 min" en una rutina y al miembro le sale "de 20:00".
- [ ] **(cel)** Iniciar, bloquear la pantalla 2 minutos y volver: el tiempo siguió corriendo.
- [ ] **(cel)** Poner una meta de 1 minuto y bloquear: llega el aviso a tiempo.
- [ ] **(cel)** Cerrar la app del todo con el cronómetro andando y abrirla: sigue.
- [ ] Tocar el tiempo y corregirlo a mano.
- [ ] En Progreso salen los minutos de la semana, y el entrenador los ve en la ficha.

### Videos
- [ ] **(cel)** Entrenador: Equipo → "Ejercicios y videos" → un ejercicio → "Grabar video". Cuenta regresiva de 3 s, guía cuadrada y vista previa.
- [ ] Guardarlo para "Todo el gimnasio": al miembro le cambia en ese ejercicio.
- [ ] Guardarlo para "Solo algunos miembros": solo le cambia a la persona elegida.
- [ ] Miembro: ⋯ → ocultar el video. Se recupera en Perfil → Mi entreno → "Videos ocultos".
- [ ] **(cel)** Un video ya visto se ve también sin señal.
- [ ] Administrador de Fierro: Perfil → "Catálogo base" → cambiar un video. Le cambia a otro gimnasio que no tenga uno propio.

### Alimentación: el entrenador
- [ ] El miembro **no** ve la pestaña Nutrición antes de activarla.
- [ ] Equipo → la persona → "Alimentación" → Activar 1 mes. Al miembro le aparece la pestaña.
- [ ] El miembro llena sus datos (5 preguntas) y acepta compartirlos. Sin aceptar no se envía.
- [ ] "Armar el plan": las metas ya vienen calculadas. Agregar comidas, opciones A y B, un alimento propio y un suplemento.
- [ ] Bajar de 1.200 calorías pide escribir el motivo.
- [ ] Poner un alimento al que la persona es alérgica: avisa.
- [ ] **(cel)** Dejar un plan a medias, cerrar la app y volver: sigue donde iba.
- [ ] Guardarlo como plantilla y usarla con otra persona.
- [ ] Renovar, y también quitar el acceso: al miembro se le esconde la pestaña. Al reactivar, sus registros vuelven.

### Alimentación: el día del miembro
- [ ] "Cumplí", "Cambié" y "No comí" en comidas distintas, y "Deshacer" tocando una ya registrada.
- [ ] Agua, suplementos y el mensaje "¡Día cumplido!" al cerrar todas las comidas.
- [ ] Corregir algo del día anterior con la flecha de arriba.
- [ ] Lista de mercado: tachar y **(cel)** compartirla por WhatsApp.
- [ ] **(cel)** "Avisarme a la hora de comer": pide al entrenador una comida para dentro de 5 minutos y bloquea la pantalla. Llega el aviso. Si ya la registraste, no llega.
- [ ] **(cel)** Registrar comidas en modo avión; al volver la señal, el entrenador las ve.

### Fotos de las comidas
- [ ] Entrenador: Alimentación → "Fotos de las comidas" → "Pedirle foto" en almuerzo y cena.
- [ ] **(cel)** Al miembro le sale el botón naranja "Tomar foto". Pide permiso de cámara, toma la foto y la comida queda cumplida de una vez.
- [ ] **(cel)** La foto se ve derecha, no girada, y completa.
- [ ] **(cel)** Tomarla en **modo avión**: se ve en el celular. Al volver la señal le llega al entrenador con la hora en que se tomó.
- [ ] "Cumplí, pero sin foto": el entrenador ve "Sin foto".
- [ ] "Cambié" en una comida con foto pedida: al guardar abre la cámara.
- [ ] Tomar otra foto reemplaza la anterior. Deshacer la comida la borra.
- [ ] Con "No pedir foto" desaparece la cámara.

### Lo que ve el entrenador
Con el gimnasio de prueba (paso 3) se ve completo entrando como `entrenador@prueba.co` → Equipo → Leo → Alimentación.
- [ ] Cumplimiento, agua, suplementos, peso y día por día.
- [ ] La alerta "Cumple casi todo, pero el peso no baja hace 4 semanas", en Equipo y en la ficha.
- [ ] **De domingo a martes**, al miembro le sale "¿Cómo te fue esta semana?" si lleva al menos 3 días de plan. Lo que responde le llega al entrenador, y el peso queda también en Progreso → Cuerpo.

### Privacidad (con dos cuentas)
- [ ] El entrenador ve las fotos de comidas, pero **nunca** las de progreso.
- [ ] Miembro: Nutrición → Mis datos → dejar de compartir. El entrenador deja de ver comidas y fotos.
- [ ] Cerrar sesión deja el celular limpio; al entrar otra vez vuelve todo.
- [ ] Borrar la cuenta de prueba: desaparece de Equipo y no deja entrar con ella.

Dos cosas no se pueden revisar en un día y las cubren las pruebas automáticas: que las fotos se borren solas a los 30 días y que la alimentación se esconda sola al vencer.

---

## 7. Si algo falla

Anota esto y pásaselo a Claude: qué rol eras, qué tocaste, qué esperabas, qué pasó, y una captura. Si salió un texto en rojo, cópialo completo.

| Lo que ves | Qué hacer |
|---|---|
| La app web se queda cargando la primera vez | Está armando la app: puede tardar un minuto. Recarga |
| `EMFILE: too many open files` y se cierra Expo (Windows) | Vuelve a encenderlo. Pasa cuando lleva horas prendido |
| `Port 54321 is in use` o el puerto 8099 ocupado | Ya hay uno encendido en otra terminal. Usa ese o ciérralo |
| Alimentación o videos por persona no aparecen en el celular | Falta aplicar las migraciones (paso 4) |
| Una foto o un video no le llega a la otra persona | Abre la app con internet en el celular que la tomó: sube al sincronizar |
| No entra con Google en el celular | Revisa las direcciones permitidas (README, "Para activar Google") |

---

## 8. Para Claude

Lee primero `CLAUDE.md`: las reglas de seguridad no se negocian. Además, así se ha trabajado con Geancarlo:

- Respóndele en español sencillo, sin tecnicismos, y dale los pasos exactos.
- **Una parte a la vez, cada una en su rama.** Se sube solo con `npm test` y `npx tsc --noEmit` en verde. Geancarlo ya autorizó este flujo: subir la rama, fusionarla a `main` y borrarla.
- **Nunca apliques migraciones en la nube real**, aunque tengas herramientas de Supabase conectadas. Escribe el archivo, pruébalo con `npm test` y dile a Geancarlo qué pegar.
- Pregúntale en qué va antes de tocar nada: si ya aplicó las migraciones 0006 a 0010, tampoco se editan.
- El repositorio es público: antes de subir, revisa que no vaya `.env`, claves secretas ni datos de personas.
- Cuando arregles algo que Geancarlo encontró, agrega primero la prueba que falla, si se puede probar sin celular.
- Al cambiar una pantalla, míralo en el navegador con el gimnasio de prueba antes de subir. Si `demo-data.ts`, `fake-supabase.ts` o una migración cambian, reinicia `npm run supabase:prueba`.
- Para recorrer la app sola sirve `playwright-core` con el Chrome instalado, **fuera del repositorio**. Para la cámara: `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream` y un video propio con `--use-file-for-fake-video-capture`; sin ese video, la cámara simulada sale negra. Para "¿Cómo te fue esta semana?", fija la fecha de la página en un lunes.
- Después de crear una pantalla, `CI=1 npx expo start` unos segundos regenera las rutas; si no, `tsc` falla.

**Lo que sigue:** (1) Geancarlo aplica las migraciones, (2) prueba en el celular con las listas de arriba, (3) se corrige lo que salga, (4) se reparte la versión nueva (APK o actualización por internet). Antes de vender hay que reemplazar o apagar los GIF de demostración, que son solo de prueba, desde el catálogo base.
