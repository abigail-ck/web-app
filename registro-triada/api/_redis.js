/* Conexión TCP a Redis Cloud (misma técnica probada en FUSE OPS).
   La URL viene de la variable de entorno REDIS_URL en Vercel.
   Redis es OPCIONAL: si no hay REDIS_URL, /api/triada envía cada sesión
   directamente a la hoja de Google Sheets y no guarda copia en servidor. */
import { createClient } from 'redis';

let cliente = null;

export function hayRedis() {
  return !!(process.env.REDIS_URL || '').trim();
}

export async function redis(comando) {
  const url = (process.env.REDIS_URL || '').trim();
  if (!url) {
    const e = new Error('Falta REDIS_URL en las variables de entorno de Vercel');
    e.sinCredenciales = true;
    throw e;
  }
  if (!cliente || !cliente.isOpen) {
    cliente = createClient({ url, socket: { connectTimeout: 6000 } });
    cliente.on('error', () => {});
    await cliente.connect();
  }
  return cliente.sendCommand(comando.map(String));
}
