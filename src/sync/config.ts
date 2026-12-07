// Conexión con Supabase. Los valores salen del archivo .env (ver .env.example):
//   EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
//   EXPO_PUBLIC_SUPABASE_KEY=la clave pública (anon / publishable)
// La clave pública puede ir dentro de la app: los datos los protegen las reglas del servidor.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

/** Sin URL ni clave, la app funciona igual que antes: todo en el celular, sin nube. */
export const CLOUD_ENABLED = /^https?:\/\/.+/.test(SUPABASE_URL) && SUPABASE_KEY.length > 20;
