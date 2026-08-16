/* ════════════════════════════════════════════════════════════
   El modelo — la misma Edge Function que usa la web.

   El bot no tiene llave del proveedor ni prompt propio: le habla a
   `agente-chat`, igual que el navegador. Así la conversación de
   WhatsApp y la de la página piensan con la misma cabeza, y cambiar
   el prompt las cambia a las dos a la vez.

   Si la función no está configurada, tarda demasiado o falla, esto
   devuelve null y la conversación sigue con el motor local. El
   ciudadano no ve ningún error: entiende un poco menos y ya.
   ════════════════════════════════════════════════════════════ */

const URL_AGENTE = process.env.AGENTE_URL || '';
const CORTE_MS   = Number(process.env.AGENTE_TIMEOUT_MS || 13000);

export const IA_ACTIVA = Boolean(URL_AGENTE);

export async function pensar(historia, estado, datos){
  if (!IA_ACTIVA) return null;
  try {
    const ctrl = new AbortController();
    const corte = setTimeout(() => ctrl.abort(), CORTE_MS);
    const r = await fetch(URL_AGENTE, {
      method:'POST', signal:ctrl.signal,
      headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ mensajes:historia, estado, datos })
    }).finally(() => clearTimeout(corte));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.error || !j.respuesta) throw new Error(j.error || 'vacío');
    return j;
  } catch (e) {
    console.warn('[agente] no respondió; sigue el motor local:', e.message);
    return null;
  }
}
