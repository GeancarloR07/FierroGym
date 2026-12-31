# Fierro — cómo aplicamos las 15 leyes de UX

Cada ley con lo que hace la app y dónde está en el código. Si agregas una pantalla, revísala contra esta lista.

| # | Ley | Qué significa | Cómo se aplica en Fierro | Dónde |
|---|-----|---------------|--------------------------|-------|
| 1 | **Ley de Tesler** (la complejidad no desaparece, alguien la carga) | La app debe cargar con lo difícil, no el usuario | La app calcula el descanso según tu experiencia y el ejercicio, prellena cada serie con lo de la vez pasada, arma los discos, calcula el 1RM, decide cuándo subir peso o descargar, y saca la media móvil del peso | `lib/rest.ts`, `lib/prefill.ts`, `lib/plates.ts`, `lib/progression.ts` |
| 2 | **Carga cognitiva** | Menos cosas que pensar al mismo tiempo | Solo una serie se abre en grande a la vez. Las opciones poco usadas van detrás de ⋯. Al registrar medidas primero va el peso y después 4 medidas | `entreno.tsx`, `cuerpo/registrar.tsx` |
| 3 | **Ley de proximidad** | Lo relacionado va junto | "Anterior", peso y reps están en la misma fila. Peso y reps comparten el editor. El botón de completar va justo debajo | `entreno.tsx` (`SetLine`, `SetEditor`) |
| 4 | **Regla del pico y el final** | Se recuerda el mejor momento y el cierre | **Pico:** el récord aparece en oro con resorte y vibración. **Final:** el resumen abre con los récords rotos y solo compara el volumen cuando subiste. El reporte de 3 meses cierra con un mensaje positivo | `record-toast.tsx`, `sesion/[id].tsx`, `cuerpo/reporte.tsx` |
| 5 | **Principio de Pareto** (80/20) | El 20 % de las funciones se usa el 80 % del tiempo | Lo más frecuente (registrar una serie) es un solo toque. El inicio muestra arriba "Te toca hoy" con la siguiente rutina de la rotación | `(tabs)/index.tsx`, `db/progress.ts` (`nextRoutineId`) |
| 6 | **Ley de similitud** | Lo que se ve igual se entiende igual | Cada color tiene un solo significado: brasa = acción o serie activa, oro = récord, azul = descanso. Todos los botones, chips y filas salen de los mismos componentes | `theme/index.ts`, `components/ui.tsx` |
| 7 | **Divulgación progresiva** | Mostrar lo avanzado solo cuando se necesita | El RIR está apagado por defecto. Los tipos de serie se cambian tocando el número. La superserie, los discos y las notas están en ⋯. Cadera, cuello y % grasa están detrás de "+ Más medidas" | `entreno.tsx`, `cuerpo/registrar.tsx`, `ajustes.tsx` |
| 8 | **Efecto estética-usabilidad** | Lo bonito se percibe más fácil de usar | El sistema de diseño Fierro (tipografía industrial, paleta Noche) se aplica igual en todas las pantallas | Artefacto "Fierro" (Design System), `theme/` |
| 9 | **Efecto de posición serial** | Se recuerda lo primero y lo último | Pestañas: Entrenar va primero y Ajustes al final. En Progreso, "Esta semana" va primero y el detalle al final. En el editor, "Completar serie" es lo último | `(tabs)/_layout.tsx`, `(tabs)/progreso.tsx` |
| 10 | **Reconocer en vez de recordar** | Que no tengas que acordarte | Columna "Anterior". Las notas del ejercicio están a la vista. Las medidas muestran lo de la vez pasada como guía. Miniaturas de los ejercicios en todas partes | `entreno.tsx`, `cuerpo/registrar.tsx` |
| 11 | **Ley de Parkinson** (el trabajo se estira al tiempo disponible) | Poner un límite de tiempo visible | La cuenta regresiva del descanso. El entreno muestra "12 min de ≈50 min" y una barra de avance. Las rutinas muestran su duración estimada | `rest-bar.tsx`, `entreno.tsx`, `rutina/[id].tsx` |
| 12 | **Ley de región común** | Lo que comparte un fondo se percibe como grupo | Tarjetas (`Card`) para cada grupo. El editor de la serie va en una superficie propia. Los ejercicios de una superserie comparten fondo | `components/ui.tsx` (`Card`), `entreno.tsx` |
| 13 | **Efecto por defecto** | La gente se queda con lo que viene puesto: que sea lo mejor | Descanso sugerido, 3 series × 8–12, discos típicos según kg o lb, recordatorio de medidas cada 4 semanas, campana y vibración activadas, el comparador abre la primera foto contra la última, y en ejercicios con barra el primer "+" arranca en la barra | `lib/plates.ts`, `db/repo.ts`, `cuerpo/comparar.tsx` |
| 14 | **Paradoja del usuario activo** | Nadie lee manuales: la gente aprende usando | No hay tutorial. Hay consejos cortos en contexto que se cierran una vez y no vuelven, y estados vacíos con el botón que necesitas | `components/tip.tsx`, pantallas vacías |
| 15 | **Conexión uniforme** | Lo que está unido visualmente se percibe relacionado | Una línea brasa une los ejercicios de una superserie ("+ sin descanso"). La fila de la serie activa se conecta con su editor. Las barras de progreso y descanso se ligan a lo que miden | `entreno.tsx` (`connector`) |

## Además: respuesta al tocar

Todo lo que se toca responde **al presionar** (no al soltar) con una vibración leve y un cambio visible: se encoge un poco y se aclara, y en Android lleva además el efecto de onda. Así sabes que el toque entró. Está en `components/ui.tsx` → `Tap`, que usan todos los botones, chips, opciones y filas.

## Fase 4: nube, modo entrenador y biblioteca del gimnasio

Revisión de las pantallas nuevas contra las mismas 15 leyes (diciembre 2026).

| # | Ley | Cómo se aplica en la fase 4 | Dónde |
|---|-----|-----------------------------|-------|
| 1 | Tesler | La app sincroniza sola (wifi, datos, al abrir, tras cada cambio). El video se graba ya liviano (720p, sin audio, máx. 20 s), con portada automática. Los videos se guardan en el celular la primera vez y con wifi se bajan antes los de tus rutinas | `sync/provider.tsx`, `biblioteca/grabar.tsx`, `gym/media.ts` |
| 2 | Carga cognitiva | En Equipo cada fila dice qué pasa sin abrirla. En la biblioteca solo salen etiquetas cuando hay algo que contar | `(tabs)/equipo.tsx`, `biblioteca/index.tsx` |
| 3 | Proximidad | Los botones de video (grabar, galería, quitar) van pegados a la vista previa. Copiar y cambiar código van junto a cada código | `biblioteca/[id].tsx`, `mi-gym.tsx` |
| 4 | Pico y final | "Rutina enviada" al mandar una rutina; al guardar un ejercicio vuelves a la lista con la etiqueta "Video propio" ya puesta | `miembro/rutina.tsx`, `biblioteca/[id].tsx` |
| 5 | Pareto | Equipo abre con "Necesitan atención". Lo que el gimnasio ya tocó sale primero en la biblioteca y en el selector de ejercicios | `equipo.tsx`, `data/exercises.ts` |
| 6 | Similitud | Una palabra, un significado: "Equipo" son las personas; la barra y los discos se llaman "Barra y discos". Naranja solo para acciones y alertas; oro para lo bueno (récords, video propio, rutina del entrenador) | `ajustes.tsx`, `biblioteca/index.tsx` |
| 7 | Divulgación progresiva | Grupo muscular y equipo solo se piden al crear un ejercicio propio. La administración (roles, sacar a alguien) va al final de la ficha y solo para quien puede usarla | `biblioteca/[id].tsx`, `miembro/[id].tsx` |
| 8 | Estética-usabilidad | Mismo sistema Fierro en todas las pantallas nuevas | — |
| 9 | Posición serial | En el editor del ejercicio el video va primero y "Guardar" fijo al final. Lo destructivo (borrar cuenta, sacar del gimnasio) siempre al final | `biblioteca/[id].tsx`, `cuenta.tsx` |
| 10 | Reconocer en vez de recordar | La rutina nueva del entrenador aparece en el inicio. El editor muestra el nombre original. La actividad dice cada cosa en una frase | `(tabs)/index.tsx`, `actividad.tsx` |
| 11 | Parkinson | Grabación con cuenta regresiva y tope de 20 s | `biblioteca/grabar.tsx` |
| 12 | Región común | Códigos en tarjetas; actividad agrupada por día; indicaciones del gimnasio en una tarjeta propia | `mi-gym.tsx`, `actividad.tsx`, `ejercicio/[id].tsx` |
| 13 | Efecto por defecto | GIF de demostración prendidos, ejercicios visibles, tipo "Compuesto", grabación liviana: lo de fábrica es lo correcto | `biblioteca/*` |
| 14 | Usuario activo | Consejos cortos en el sitio (cómo grabar, qué ve el entrenador antes de unirse) en lugar de manuales | `biblioteca/[id].tsx`, `mi-gym.tsx` |
| 15 | Conexión uniforme | Un solo botón "Guardar" por pantalla de edición: nada se sube a medias | `biblioteca/[id].tsx`, `miembro/rutina.tsx` |

## Fase 5.1: series de aproximación

| # | Ley | Cómo se aplica | Dónde |
|---|-----|----------------|-------|
| 1 | Tesler | La app calcula cuántas (máximo 2), con qué peso y cuántas reps, con los discos que hay en el gimnasio. Si cambias el peso de trabajo, se recalculan | `lib/warmup.ts`, `entreno.tsx` |
| 2 | Carga cognitiva | Una sola línea plegada y discreta. Si no hace falta ninguna, no aparece nada. Al completar la última, se pliega sola | `entreno.tsx` |
| 5 | Pareto | El entreno sigue abriendo en la serie de trabajo: quien no hace aproximación no toca nada de más | `entreno.tsx` |
| 6 | Similitud | Una palabra, un significado: "Aproximación" en todas partes (antes "Calentamiento"), con la letra A y un tono apagado | `lib/prefill.ts`, `entreno.tsx` |
| 7 | Divulgación progresiva | "+ Aproximación" y "Quitar aproximaciones" viven en ⋯ | `entreno.tsx` |
| 10 | Reconocer en vez de recordar | La fila plegada ya dice cuántas y con qué peso: "Aproximación · 2 · 50 → 75 kg" | `entreno.tsx` |
| 13 | Efecto por defecto | "Sugerir" viene puesto, y en la rutina del entrenador, "Su ajuste" (lo que tenga el miembro) | `ajustes.tsx`, `routine-exercise-card.tsx` |

## Rediseño: interfaz sencilla (diciembre 2026)

La regla de esta etapa: **una pregunta por pantalla, un solo botón naranja, y lo que se usa poco a un toque más**. No se quitó ninguna función. Las filas de arriba que hablan de tablas de series, "+ sin descanso" o la pestaña Ajustes describen la versión anterior.

| # | Ley | Cómo se aplica | Dónde |
|---|-----|----------------|-------|
| 1 | Tesler | La app decide a dónde sigue el entreno: próxima serie, superserie, siguiente ejercicio o lo que se saltó | `lib/workout-flow.ts` |
| 2 | Carga cognitiva | Un ejercicio a la vez, con dos números grandes y un botón. El editor de rutina abre solo el ejercicio que tocas | `entreno/exercise-view.tsx`, `routine-exercise-card.tsx` |
| 5 | Pareto | El inicio responde "¿qué hago hoy?" con un botón. Otras rutinas y "Nueva rutina" quedan debajo | `(tabs)/index.tsx` |
| 6 | Similitud | Un solo naranja por vista: la acción principal. Las fichas elegidas se marcan en blanco | `exercise-view.tsx`, `ui.tsx` |
| 7 | Divulgación progresiva | Tipo de serie, discos, nota, superserie y descanso viven en la hoja ⋯. Los ajustes son 4 filas que dicen lo que ya elegiste | `components/sheet.tsx`, `(tabs)/perfil.tsx` |
| 9 | Posición serial | Pestañas: Entrenar primero y Perfil al final (3 para miembros, 4 con Equipo). Lo que borra datos, al final de "Mis datos" | `(tabs)/_layout.tsx`, `ajustes/datos.tsx` |
| 10 | Reconocer en vez de recordar | "La vez pasada: 80 kg × 8" encima de los números. El rol se ve y se cambia en Perfil, con la misma pregunta del registro | `exercise-view.tsx`, `role-form.tsx` |
| 11 | Parkinson | Una rayita por ejercicio y "Llevas 20 min de unos 50" | `entreno.tsx` |
| 13 | Efecto por defecto | Progreso abre con el ejercicio que más has entrenado y dice cuánto subió: "+12,5 kg en 6 semanas" | `(tabs)/progreso.tsx`, `lib/progression.ts` (`gainOf`) |
| — | Fitts | "Completar serie" siempre abajo y en el mismo sitio; el descanso aparece encima y no lo mueve | `exercise-view.tsx` |
| — | Palabras | Sin siglas: "Tu fuerza" (antes 1RM), "¿Cuántas más te salían?" (antes RIR), "Peso total" (antes volumen), "Peso extra" (antes lastre), "Descendente" (antes drop) | toda la app |

En el computador, el menú va a la izquierda y el contenido no pasa de 680 px (`(tabs)/_layout.web.tsx`, `theme/index.ts` → `column`).

## Fase 5.2: cardio

| Ley | Dónde |
|---|---|
| **Navaja de Ockham** | El cardio es un cronómetro y ya. No se pide velocidad, inclinación, calorías ni pulso. |
| **Fitts** | El tiempo ocupa la mitad de la pantalla y `Iniciar`/`Pausar` queda abajo, en el mismo sitio de `Completar serie`. |
| **Hick** | Al agregar cardio salen las 8 máquinas de siempre; el resto está en "Otro cardio". |
| **Tolerancia a errores (Postel)** | ¿Se te olvidó iniciarlo? Tocas el tiempo y pones los minutos. Si terminas el entreno sin tocar "Terminar", el tiempo cuenta igual. |
| **Gradiente de meta** | "12:30 de 20:00" con barra. Al llegar avisa, pero el cronómetro sigue: parar lo decides tú. |
| **Reconocer en vez de recordar** | "La vez pasada: 18 min". Si pasas a otro ejercicio, el tiempo sigue a la vista arriba. |

## Fase 5.3: videos

| Ley | Dónde |
|---|---|
| **Similitud** | Todos los videos, grabados o de prueba, se ven en el mismo cuadro 1:1, en bucle y sin sonido (`components/gym-video.tsx`). |
| **Carga cognitiva** | La persona nunca escoge entre videos: la app muestra el que le toca (`lib/media.ts`). |
| **Divulgación progresiva** | Ocultar un video vive en ⋯. Al grabar, "¿Para quién?" solo pregunta algo más si dices "Solo algunos miembros". |
| **Control y deshacer** | Ocultar se deshace desde el mismo sitio o desde "Videos ocultos". El video de una persona vuelve al del gimnasio con un toque. |
| **Prevención de errores** | Vista previa "Así lo verán tus miembros" antes de subir, y guía cuadrada con cuenta regresiva de 3 s al grabar. |

## Fase 5.4: alimentación

| Ley | Dónde |
|---|---|
| **Ockham** | La pestaña Nutrición no existe para quien no la tiene activada. Al vencer, se esconde sola: no hay pantallas bloqueadas ni avisos de "renueva". |
| **Carga cognitiva** | Los datos iniciales son 5 preguntas, una por pantalla, y casi todo se responde tocando (`app/nutricion/datos.tsx`). |
| **Jakob** | Una sola casilla de autorización, donde uno la espera: al final, junto al botón de enviar. |
| **Efecto por defecto** | Activar ya viene en "1 mes" y dice la fecha exacta en que termina (`components/access-sheet.tsx`). |
| **Von Restorff** | En Equipo solo se resalta lo que pide acción: vence en 3 días, falta su plan, cumplió poco. |
| **Efecto por defecto** | Un plan nuevo ya trae las metas calculadas con los datos de la persona y las tres comidas de siempre: solo se llena (`app/plan/index.tsx`). |
| **Tesler (la complejidad la carga la app)** | Al mover las calorías, la proteína o la grasa, los carbohidratos se cuadran solos. Los totales se suman solos y dicen "Faltan 320", no solo un color. |
| **Modelo mental** | Las porciones van como se sirven ("1 taza", "2 huevos") y los gramos quedan al lado. |
| **Prevención de errores** | Si un alimento puede chocar con una alergia, se avisa al buscarlo, en la comida y antes de enviar. Menos de 1.200 calorías pide el motivo. |
| **Hick / Von Restorff** | En "Hoy" solo hay una comida abierta: la que toca según la hora, con el único botón naranja (`Cumplí`). Las demás son una fila. |
| **Fitts** | Cumplir una comida es un toque; el agua, uno por vaso; el suplemento, uno. |
| **Tolerancia a errores (Postel)** | "Cambié" parte de lo del plan: se quita lo que no comió y se agrega lo que sí. "No tiene que ser exacto". Se puede corregir hasta una semana atrás. |
| **Gradiente de meta** | Anillo de comidas y barras de proteína y calorías. La racha es de proteína y aguanta hasta que termine el día. |
| **Pico y final** | Al cerrar el día aparece "¡Día cumplido!". Si no fue bueno, dice que anotarlo también cuenta: nunca regaña. |
| **Zeigarnik** | Los avisos por comida son opcionales y no llegan si ya se registró. Si la persona deja de abrir la app, a los 5 días se callan solos. |
| **Reconocer en vez de recordar** | La lista de mercado sale sola del plan, en las cantidades en que se compra (crudo o seco), y se tacha sin señal. |
| **Fitts / Ockham** | Tomar la foto ya marca la comida como cumplida: un paso, no dos. Si el entrenador la pide, el botón naranja es la cámara; si no, la cámara queda al lado de "Cumplí" (`app/nutricion/foto.tsx`). |
| **Tolerancia a errores (Postel)** | Si pidieron foto y no puede, "Cumplí, pero sin foto" siempre está. El entrenador ve "Sin foto", sin regaños para nadie. |
| **Efecto por defecto** | Al pedir fotos ya vienen marcados almuerzo y cena: pedirlas todas cansa (`components/photo-mode-sheet.tsx`). |
| **Parkinson** | "¿Cómo te fue esta semana?" aparece solo de domingo a martes y toma 20 segundos: una respuesta, el peso y, si quiere, un comentario (`app/nutricion/semana.tsx`). |
| **Posición serial** | La ficha de alimentación abre con la respuesta que busca el entrenador ("93 %, va muy bien"). El plan, el peso y el día por día van debajo; renovar el acceso es un renglón, salvo que falte una semana o menos (`components/nutrition-follow.tsx`). |
| **Von Restorff** | "Cumple casi todo, pero el peso no baja hace 4 semanas" sale resaltado. Propone revisar porciones o metas; no acusa. |
| **Control y deshacer** | Lo que el entrenador va armando queda guardado en su celular: si entra una llamada, sigue donde iba, y puede descartarlo. |
