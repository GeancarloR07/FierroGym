// Respaldo de la base de datos de Supabase. El plan gratis NO hace respaldos automáticos:
// córrelo cada semana (y antes de cambios grandes). Funciona en Windows, Mac y Linux.
//
//   1. En Supabase: botón "Connect" → copia la "Session pooler" connection string.
//   2. En tu terminal (PowerShell):   $env:SUPABASE_DB_URL="postgresql://postgres.xxxx:TU_CONTRASEÑA@...:5432/postgres"
//      (Mac/Linux):                   export SUPABASE_DB_URL="postgresql://..."
//   3. npm run respaldo
//
// La contraseña va SOLO en tu terminal. No la guardes en el proyecto ni se la pases a nadie.
// Los respaldos tienen datos personales: quedan en la carpeta respaldos/, que Git ignora.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error('Falta SUPABASE_DB_URL (mira las instrucciones al inicio de este archivo).');
  process.exit(1);
}
const day = new Date().toISOString().slice(0, 10);
const dir = `respaldos/${day}`;
mkdirSync(dir, { recursive: true });

for (const [file, extra] of [
  ['roles.sql', ['--role-only']],
  ['esquema.sql', []],
  ['datos.sql', ['--data-only', '--use-copy']],
]) {
  console.log(`Guardando ${dir}/${file}…`);
  const r = spawnSync('npx', ['--yes', 'supabase', 'db', 'dump', '--db-url', url, '-f', `${dir}/${file}`, ...extra], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
console.log(`\nListo: ${dir}. Guárdalo fuera del computador también (un disco o una nube privada).`);
console.log('Nota: las fotos y los videos (Storage) no entran aquí; las fotos también están en el celular de cada persona.');
