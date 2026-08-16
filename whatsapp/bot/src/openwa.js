/* ════════════════════════════════════════════════════════════
   Cliente mínimo de la API de OpenWA (docs/06-api-specification.md).
   Solo tres cosas: mandar texto, mostrar "escribiendo…" y
   resolver el nombre de la sesión a su UUID.
   ════════════════════════════════════════════════════════════ */

const BASE    = (process.env.OPENWA_URL || 'http://openwa:2785').replace(/\/+$/,'');
const LLAVE   = process.env.OPENWA_API_KEY || '';
const SESION  = process.env.OPENWA_SESSION || 'denuncia';

let idSesion = null;

async function api(ruta, opciones = {}){
  const r = await fetch(`${BASE}${ruta}`, {
    ...opciones,
    headers: { 'X-API-Key': LLAVE, 'Content-Type':'application/json', ...(opciones.headers||{}) }
  });
  if (!r.ok){
    const cuerpo = await r.text().catch(() => '');
    throw new Error(`OpenWA ${opciones.method||'GET'} ${ruta} → ${r.status} ${cuerpo}`);
  }
  return r.status === 204 ? null : r.json();
}

/* La API acepta el UUID de la sesión, no su nombre; el webhook en cambio
   informa el nombre. Se resuelve una vez y se recuerda. */
export async function sesionId(){
  if (idSesion) return idSesion;
  const sesiones = await api('/api/sessions');
  const s = sesiones.find(x => x.name === SESION || x.id === SESION);
  if (!s) throw new Error(`No existe la sesión "${SESION}" en OpenWA. Corra: npm run configurar`);
  idSesion = s.id;
  return idSesion;
}

export async function enviarTexto(chatId, texto){
  const id = await sesionId();
  return api(`/api/sessions/${id}/messages/send-text`, {
    method:'POST',
    body: JSON.stringify({ chatId, text: texto.slice(0, 4096), linkPreview:false })
  });
}

/* Best-effort: si el motor no soporta el indicador, no se cae la respuesta. */
export async function escribiendo(chatId, estado = 'typing'){
  try {
    const id = await sesionId();
    await api(`/api/sessions/${id}/chats/typing`, {
      method:'POST', body: JSON.stringify({ chatId, state: estado })
    });
  } catch (_) {}
}

export { api };
