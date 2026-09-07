/* SESAMO Tríada → Google Sheets
   Cada sesión llega completa; si ya existía (mismo uid), se BORRAN sus
   filas anteriores y se escriben las nuevas — sin duplicados.

   PASOS (proyecto de script NUEVO, separado del screener):
   1. Copia el ID de tu hoja (entre /d/ y /edit).
   2. script.google.com → Nuevo proyecto → pega esto (ID_HOJA ya apunta a "Registro triada").
   3. Implementar → Nueva implementación → Aplicación web →
      Ejecutar como: yo · Acceso: cualquier persona → copia la URL /exec.
   4. En Vercel: variable TRIADA_SHEETS_URL con esa URL → Redeploy. */

const ID_HOJA = '1JwE9M5HGhuy9Lv9zj9iLsQ1xQ6SCvUg9QokkPpELta0'; // hoja "Registro triada"
const NOMBRE_PESTANA = 'triada';

function doPost(e) {
  try {
    const c = JSON.parse(e.postData.contents);
    const cols = c.columnas || ['uid','familia','fecha','enviado_utc','seccion','pregunta','opcion','participante','valor'];
    const libro = SpreadsheetApp.openById(ID_HOJA);
    let hoja = libro.getSheetByName(NOMBRE_PESTANA);
    if (!hoja) hoja = libro.insertSheet(NOMBRE_PESTANA);
    if (hoja.getLastRow() === 0) {
      hoja.appendRow(cols);
      hoja.getRange(1, 1, 1, cols.length).setFontWeight('bold');
      hoja.setFrozenRows(1);
    }
    // borrar filas anteriores de esta sesión (reemplazo, no duplicado)
    const nFilas = hoja.getLastRow();
    if (nFilas > 1) {
      const uids = hoja.getRange(2, 1, nFilas - 1, 1).getValues();
      for (let i = uids.length - 1; i >= 0; i--) {
        if (String(uids[i][0]) === String(c.uid)) hoja.deleteRow(i + 2);
      }
    }
    // escribir las nuevas en bloque
    const filas = (c.filas || []).map(f => [c.uid, c.familia, c.fecha, c.enviado_utc,
      ...f.map(v => v === null || v === undefined ? '' : String(v))]);
    if (filas.length) hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, cols.length).setValues(filas);
    return ContentService.createTextOutput(JSON.stringify({ ok: true, filas: filas.length }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput('SESAMO Tríada: activo. Las sesiones llegan por POST desde Vercel.');
}
