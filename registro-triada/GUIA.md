# Registro Tríada SESAMO · Vercel + Google Sheets (+ Redis opcional)

**App en producción:** https://registro-triada.vercel.app
**Hoja de cálculo:** "Registro triada" · ID `1JwE9M5HGhuy9Lv9zj9iLsQ1xQ6SCvUg9QokkPpELta0`
**Proyecto Vercel:** `registro-triada` (equipo `magodecix-experimentos`)
**Diagnóstico:** https://registro-triada.vercel.app/api/triada?estado=1

## Qué hay aquí
```
registro-triada/
├─ index.html                  ← el formulario (con ☁ Guardar en la nube)
├─ package.json
├─ codigo-apps-script-triada.gs← el puente hacia Google Sheets (ya con el ID de la hoja)
└─ api/
   ├─ triada.js                ← recibe cada sesión y la manda a la hoja (y a Redis si existe)
   └─ _redis.js
```

## Cómo funciona
- El formulario guarda todo en el dispositivo y, al tocar **☁ Guardar en la nube**, envía la sesión completa a `/api/triada`.
- `/api/triada` la reenvía al Apps Script, que escribe las filas en la pestaña `triada` de la hoja.
  Reenviar la misma familia **reemplaza** sus filas, no las duplica.
- **Redis es opcional.** Sin `REDIS_URL`, la hoja es la única copia y todo funciona igual.
  Con `REDIS_URL` además se guarda una copia en servidor y se habilitan los consolidados (CSV, reenviar pendientes).

## Paso 1 · El puente (Apps Script) — una sola vez
1. script.google.com → **Nuevo proyecto** → borra la `myFunction` vacía → pega `codigo-apps-script-triada.gs` → guarda.
   (Si ya lo hiciste, revisa que `ID_HOJA` sea el ID de arriba.)
2. **Implementar → Nueva implementación → ⚙ Aplicación web** → Ejecutar como **yo** · Acceso **cualquier persona** → Implementar → autoriza
   (pantalla "no verificada": Configuración avanzada → Ir → Permitir).
3. Copia la **URL que termina en `/exec`**.
   ⚠ Cada vez que cambies el código del script necesitas **Implementar → Administrar implementaciones → ✎ → Nueva versión**; si no, la URL sigue sirviendo la versión vieja.

## Paso 2 · Variables en Vercel
vercel.com → proyecto `registro-triada` → **Settings → Environment Variables** (marca Production y Preview):

| Variable | Obligatoria | Valor |
|---|---|---|
| `TRIADA_SHEETS_URL` | **sí** | la URL `/exec` del paso 1 |
| `TRIADA_CLAVE` | no | una clave tuya, p. ej. `triada-lima-2026` (solo para consolidados) |
| `REDIS_URL` | no | URL de Redis (misma de FUSE OPS o una base gratuita nueva) |

Después de guardarlas: **Deployments → ⋯ → Redeploy** (las variables solo entran en un deploy nuevo).

## Paso 3 · Comprobar
1. Abre https://registro-triada.vercel.app/api/triada?estado=1 → debe decir `"hoja": "activa"` y `"listo": true`.
   Si dice otra cosa, el mensaje explica qué falta (URL sin configurar, implementación que pide login, etc.).
2. Abre la app, llena un par de campos, toca **☁ Guardar en la nube** → "guardado y en la hoja ✓" y la pestaña `triada` muestra las filas.
   Si no se guardó, la etiqueta dice "no se guardó · toca para ver" y al tocarla muestra el motivo exacto.
3. Corrige algo, vuelve a guardar → las filas se **reemplazan**, no se duplican.

## Consolidados (solo con REDIS_URL y TRIADA_CLAVE)
- CSV largo de todas las familias: `https://registro-triada.vercel.app/api/triada?clave=TU_CLAVE&csv=1`
- Estado por sesión: `…/api/triada?clave=TU_CLAVE`
- Si alguna sesión quedó "hoja pendiente": `…/api/triada?clave=TU_CLAVE&reenviar=1`

## Desplegar cambios
El código vive en la carpeta `registro-triada/` del repo `abigail-ck/web-app`.
Para que Vercel despliegue solo con cada push: proyecto → **Settings → Git → Connect** → elige el repo y pon **Root Directory = `registro-triada`**.
Mientras tanto, se puede desplegar arrastrando la carpeta a vercel.com/new (o con `vercel --prod` desde esta carpeta).
