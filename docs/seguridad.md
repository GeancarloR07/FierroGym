# Fierro — seguridad

Revisión contra los 15 ataques que un atacante le prueba a una app hecha con IA (diciembre 2026).
Cada punto dice qué hace Fierro y qué prueba automática lo comprueba (`npm test`).

| # | Ataque | En Fierro | Prueba |
|---|--------|-----------|--------|
| 1 | **ID ajeno en la URL** (ver o cambiar lo de otro cambiando un id) | Las tablas están cerradas (RLS sin políticas): nadie las lee directo. Todo pasa por funciones que usan `auth.uid()` del token, nunca un id que mande la app. Un entrenador solo ve a los de **su** gimnasio. Fotos y videos en buckets privados, por carpeta | "Ataque 1", "Beto no ve nada de Ana" |
| 2 | **Registrarse como admin** | El registro solo guarda el nombre (recortado a 60). El rol sale únicamente de `gym_members`, que solo cambian las funciones con código o el dueño | "Ataque 2" |
| 3 | **Entrar a /admin** | La pestaña Equipo se oculta, pero eso es solo comodidad: el servidor rechaza a quien no es entrenador aunque llame la función directo | "Panel: … un miembro no" |
| 4 | **API key en el código** | En la app solo va la clave **pública** (publishable). La clave secreta y la contraseña de la base nunca están en el proyecto | revisión manual |
| 5 | **.env en Git** | `.env` está en `.gitignore` (solo se sube `.env.example`). Los respaldos (`respaldos/`) también | `.gitignore` |
| 6 | **Editar el precio** (confiar en el cliente) | No hay pagos en la app ni los habrá. Lo equivalente se valida en el servidor: pesos y reps en rangos posibles, textos de máx. 1.000 caracteres, ajustes en lista blanca, máx. 2.000 filas por subida. Un miembro no puede marcar una rutina como "del entrenador" ni editar las que le asignaron | "Ataque 6" (dos pruebas) |
| 7 | **Webhook de pago falso** | No hay pagos en la app: el entrenador cobra por fuera y solo activa la alimentación con fecha. Un miembro no puede activársela ni cambiar la fecha | "Alimentación" en `test-server.ts` |
| 8 | **Cupón ×100 en paralelo** (carreras) | Las reglas viven en la base con restricciones únicas (una persona = un gimnasio; un código = un gimnasio), así que 100 llamadas a la vez no duplican nada | restricciones `unique` |
| 9 | **Fuerza bruta** | Códigos con azar criptográfico: 6 caracteres para miembros, 10 para entrenadores (≈ 8×10¹⁴). Máx. 5 códigos equivocados cada 15 min por cuenta. El dueño puede cambiar los códigos. Contraseña de mínimo 8 | "Ataque 9" |
| 10 | **Inyectar al chatbot** | Fierro no tiene chatbot ni IA conectada | — |
| 11 | **Script en el perfil** (XSS) | La app muestra todo como texto (React Native), nunca como HTML. El panel web futuro usará React, que escapa por defecto | revisión manual |
| 12 | **Web shell en una foto** | Storage valida tipo (jpg/png/mp4/mov) y tamaño (10 MB fotos, 30 MB videos). Las rutas de video están amarradas a la carpeta del gimnasio y del ejercicio. Storage guarda archivos, no los ejecuta | "rutas de video amarradas" |
| 13 | **Inyección SQL** | En el servidor, los nombres de tabla salen de una lista fija y los valores van como parámetros. En el celular, igual: columnas en lista blanca y valores con `?` | "Biblioteca: … rutas de video amarradas" (id con `'; drop table`) |
| 14 | **Ransomware / sin respaldos** | El plan gratis de Supabase **no** hace respaldos: `npm run respaldo` (ver abajo). Además cada celular tiene su copia completa y todo se borra "suave" (`deleted_at`) | `scripts/respaldo-nube.mjs` |
| 15 | **Semanas sin logs** | Supabase gratis guarda sus logs 1 día. Fierro guarda su propio registro: entradas, salidas, códigos fallidos, quién vio qué ficha, rutinas, cambios de la biblioteca y de roles. El dueño lo ve en "Actividad del gimnasio" | "Dueño: … ve la actividad" |

## Además

- **Sesión cifrada en el celular**: el token se guarda cifrado (AES-256) y la llave en el almacenamiento seguro del sistema (Keystore / Keychain).
- **Privacidad (Ley 1581 de 2012)**: antes de unirse a un gimnasio, la app dice qué verá el entrenador. Las fotos de progreso nunca se comparten. Cada persona puede **borrar su cuenta** y todo lo suyo (Cuenta y nube → Borrar mi cuenta).
- **Fotos de las comidas** (distintas de las de progreso): solo existen si la persona aceptó que su entrenador vea su alimentación. Bucket privado `nutricion`, carpeta propia, nombre al azar. Las ve el equipo de su gimnasio mientras el plan esté activo; si la persona deja de compartir o el plan se vence, dejan de verse. Se borran solas a los 30 días y con la cuenta.
- **El dueño controla su equipo**: sacar personas, volver entrenador a un miembro, cambiar códigos y pasarle el gimnasio a otro entrenador.

## Lo que tienes que configurar tú en Supabase

1. **Authentication → contraseña mínima de 8 caracteres** (por defecto son 6).
2. **"Confirm email"**: apagado para las pruebas. Antes de vender, conecta un correo propio (SMTP, por ejemplo Resend tiene plan gratis) y vuelve a prenderlo, para que nadie cree cuentas con correos ajenos.
3. **Respaldos**: `npm run respaldo` cada semana, o pasa al plan Pro (respaldos diarios de 7 días) cuando haya gimnasios pagando.
4. La **contraseña de la base** y la **clave secreta** no se comparten con nadie (ni conmigo).
