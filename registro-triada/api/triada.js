/* /api/triada — registro de sesiones de tríada SESAMO.
   Una sesión = una familia. El cliente envía la sesión COMPLETA en
   formato largo (filas sección/pregunta/opción/participante/valor).
   Reenviar la misma sesión (mismo uid) REEMPLAZA, no duplica — en
   la hoja y, si está configurado, en Redis.

   Variables de entorno en Vercel:
     TRIADA_SHEETS_URL  (obligatoria) URL /exec del Apps Script de la hoja
     REDIS_URL          (opcional)    copia de respaldo + consolidados
     TRIADA_CLAVE       (opcional)    clave para los consolidados GET

   POST {registro:{uid,familia,fecha,filas:[[...]]}}  → guarda/actualiza
   GET  ?estado=1            → diagnóstico de configuración (sin datos)
   GET  ?clave=XX            → todas las sesiones (JSON)   [requiere Redis]
   GET  ?clave=XX&csv=1      → CSV largo consolidado        [requiere Redis]
   GET  ?clave=XX&reenviar=1 → empuja a la hoja las que falten [requiere Redis] */

import { redis, hayRedis } from './_redis.js';

const K = 'triada:sesiones';
const COLS = ['uid', 'familia', 'fecha', 'enviado_utc', 'seccion', 'pregunta', 'opcion', 'participante', 'valor'];

const urlHoja = () => (process.env.TRIADA_SHEETS_URL || '').trim();

async function conTimeout(ms, fn) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fn(ctl.signal); } finally { clearTimeout(t); }
}

/* Envía una sesión al Apps Script. Devuelve {ok, motivo?, filas?}.
   Apps Script responde con un 302 hacia googleusercontent; fetch lo sigue. */
async function enviarAHoja(r) {
  const url = urlHoja();
  if (!url) return { ok: false, motivo: 'TRIADA_SHEETS_URL no está configurada en Vercel' };
  try {
    return await conTimeout(15000, async (signal) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: r.uid, familia: r.familia, fecha: r.fecha, enviado_utc: r.enviado_utc, filas: r.filas, columnas: COLS }),
        redirect: 'follow',
        signal
      });
      const texto = await res.text();
      let j = null;
      try { j = JSON.parse(texto); } catch (e) {}
      if (!res.ok) return { ok: false, motivo: 'La hoja respondió HTTP ' + res.status };
      if (!j) return { ok: false, motivo: 'La hoja no devolvió JSON: revisa que la implementación sea "Aplicación web" con acceso "Cualquier persona"' };
      if (j.ok === false) return { ok: false, motivo: 'Apps Script: ' + (j.error || 'error desconocido') };
      return { ok: true, filas: j.filas };
    });
  } catch (e) {
    return { ok: false, motivo: e.name === 'AbortError' ? 'La hoja tardó demasiado en responder' : String(e.message || e) };
  }
}

/* Diagnóstico: solo dice qué está configurado y si la hoja contesta.
   Nunca devuelve valores de variables ni datos de sesiones. */
async function estado() {
  const out = {
    ok: true,
    hoja_url_configurada: !!urlHoja(),
    hoja: 'no configurada',
    redis_configurado: hayRedis(),
    redis: 'no configurado (las sesiones van directo a la hoja)',
    clave_configurada: !!(process.env.TRIADA_CLAVE || '').trim()
  };
  if (urlHoja()) {
    try {
      out.hoja = await conTimeout(10000, async (signal) => {
        const res = await fetch(urlHoja(), { method: 'GET', redirect: 'follow', signal });
        const texto = await res.text();
        if (res.ok && /Tr[ií]ada: activo/i.test(texto)) return 'activa';
        if (/accounts\.google\.com|Iniciar sesión|Sign in/i.test(texto)) return 'la URL pide iniciar sesión: vuelve a implementar con acceso "Cualquier persona"';
        return 'responde HTTP ' + res.status + ' pero no es el script esperado: revisa que TRIADA_SHEETS_URL sea la URL /exec';
      });
    } catch (e) {
      out.hoja = 'sin respuesta: ' + (e.name === 'AbortError' ? 'tiempo agotado' : String(e.message || e));
    }
  }
  if (hayRedis()) {
    try { await redis(['PING']); out.redis = 'conectado'; }
    catch (e) { out.redis = 'error: ' + String(e.message || e); }
  }
  out.listo = out.hoja === 'activa';
  return out;
}

const filaCsv = (arr, sep) => arr.map(v => { v = String(v ?? ''); return /["\n;,]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(sep);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const r = (req.body && req.body.registro) || null;
      if (!r || typeof r !== 'object' || !Array.isArray(r.filas)) return res.status(400).json({ error: 'Falta el registro con sus filas' });
      if (!r.uid) return res.status(400).json({ error: 'Falta el uid de la sesión' });
      if (JSON.stringify(r).length > 200000) return res.status(413).json({ error: 'Sesión demasiado grande' });
      r.enviado_utc = new Date().toISOString();
      r.en_hoja = '';

      const hoja = await enviarAHoja(r);
      if (hoja.ok) r.en_hoja = r.enviado_utc;

      if (!hayRedis()) {
        // Sin Redis la hoja es la única copia: si falló, avisar para reintentar.
        if (!hoja.ok) return res.status(502).json({ ok: false, error: 'No se pudo guardar en la hoja: ' + hoja.motivo });
        return res.status(200).json({ ok: true, hoja: true, redis: false, filas: hoja.filas });
      }

      const crudos = (await redis(['LRANGE', K, 0, -1])) || [];
      let idx = -1;
      for (let i = 0; i < crudos.length; i++) { try { if (JSON.parse(crudos[i]).uid === r.uid) { idx = i; break; } } catch (e) {} }
      if (idx >= 0) await redis(['LSET', K, idx, JSON.stringify(r)]);
      else { await redis(['RPUSH', K, JSON.stringify(r)]); idx = crudos.length; }
      return res.status(200).json({ ok: true, actualizada: idx < crudos.length, hoja: hoja.ok, redis: true, motivo_hoja: hoja.ok ? undefined : hoja.motivo });
    }

    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.estado !== undefined) return res.status(200).json(await estado());

      const clave = (process.env.TRIADA_CLAVE || '').trim();
      if (!clave) return res.status(500).json({ error: 'Configura TRIADA_CLAVE en Vercel' });
      if (String(q.clave || '') !== clave) return res.status(401).json({ error: 'Clave incorrecta' });
      if (!hayRedis()) return res.status(400).json({ error: 'Los consolidados requieren REDIS_URL. Sin Redis, la hoja de Google Sheets es la única copia de las sesiones.' });

      const crudos = (await redis(['LRANGE', K, 0, -1])) || [];
      const regs = crudos.map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
      if (q.reenviar) {
        let reenviados = 0, fallidos = 0;
        for (let i = 0; i < regs.length; i++) {
          const r = regs[i];
          if (r.en_hoja) continue;
          if ((await enviarAHoja(r)).ok) { r.en_hoja = new Date().toISOString(); await redis(['LSET', K, i, JSON.stringify(r)]); reenviados++; }
          else fallidos++;
        }
        return res.status(200).json({ ok: true, sesiones: regs.length, reenviados, pendientes: fallidos });
      }
      if (q.csv) {
        const sep = ',';
        const lineas = ['\uFEFF' + COLS.join(sep)];
        regs.forEach(r => (r.filas || []).forEach(f => lineas.push(filaCsv([r.uid, r.familia, r.fecha, r.enviado_utc, ...f], sep))));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="SESAMO_triada_consolidado_' + new Date().toISOString().slice(0, 10) + '.csv"');
        return res.status(200).send(lineas.join('\n'));
      }
      return res.status(200).json({ sesiones: regs.length, registros: regs.map(r => ({ uid: r.uid, familia: r.familia, fecha: r.fecha, filas: (r.filas || []).length, enviado_utc: r.enviado_utc, en_hoja: r.en_hoja })) });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    return res.status(e.sinCredenciales ? 500 : 502).json({ error: String(e.message || e) });
  }
}
