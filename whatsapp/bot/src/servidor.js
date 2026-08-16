/* ════════════════════════════════════════════════════════════
   El servicio: recibe los webhooks de OpenWA, corre la misma
   conversación del chat de la web y responde por WhatsApp.

   Sin dependencias: Node 22 ya trae fetch, crypto y http.
   ════════════════════════════════════════════════════════════ */
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { conversar, saludo, estadoInicial, continuarPendiente } from './conversacion.js';
import { enviarTexto, escribiendo } from './openwa.js';
import { CONECTADO } from './datos.js';

const PUERTO  = Number(process.env.PORT || 3050);
const SECRETO = process.env.WEBHOOK_SECRET || '';
const TTL_MIN = Number(process.env.TTL_CONVERSACION_MIN || 30);

/* Estado por chat. En memoria a propósito: una conversación abandonada a
   medias no debe sobrevivir a un reinicio, y a los 30 minutos se saluda
   de nuevo en vez de retomar una frase que el ciudadano ya olvidó. */
const CHATS = new Map();
/* Los webhooks son at-least-once (§6.6): sin esto, un reintento crearía
   el caso dos veces. */
const VISTOS = new Map();
const TTL_VISTO_MS = 10 * 60 * 1000;

function estadoDe(chatId){
  const ahora = Date.now();
  const previo = CHATS.get(chatId);
  if (previo && ahora - previo.visto < TTL_MIN * 60000){
    previo.visto = ahora;
    return previo.est;
  }
  const est = estadoInicial();
  CHATS.set(chatId, { est, visto: ahora, nuevo: true });
  return est;
}

function yaVisto(clave){
  const ahora = Date.now();
  for (const [k, t] of VISTOS) if (ahora - t > TTL_VISTO_MS) VISTOS.delete(k);
  if (VISTOS.has(clave)) return true;
  VISTOS.set(clave, ahora);
  return false;
}

function firmaValida(crudo, cabecera){
  if (!SECRETO) return true;                      // sin secreto configurado, no se verifica
  if (!cabecera) return false;
  const esperado = 'sha256=' + createHmac('sha256', SECRETO).update(crudo).digest('hex');
  const a = Buffer.from(cabecera), b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

const dormir = ms => new Promise(r => setTimeout(r, ms));

async function responder(chatId, mensajes){
  for (const m of mensajes){
    if (m.espera > 0){ await escribiendo(chatId); await dormir(m.espera); }
    await enviarTexto(chatId, m.texto);
  }
  await escribiendo(chatId, 'paused');
}

async function atender(evento){
  const d = evento.data || {};
  if (evento.event !== 'message.received') return;
  if (d.fromMe) return;
  // Solo chats individuales: en un grupo el bot contestaría a todo el mundo.
  if (d.isGroup || (d.kind && d.kind !== 'individual')) return;

  const chatId = d.from;
  if (!chatId) return;

  const texto = (d.body || '').trim();
  if (!texto){
    // Una foto o un audio no rompen la conversación, pero tampoco la avanzan.
    await responder(chatId, [{ texto:'Por ahora solo puedo leer texto. Cuénteme con sus palabras qué daño quiere reportar.', espera:0 }]);
    return;
  }

  const est = estadoDe(chatId);
  const registro = CHATS.get(chatId);
  /* El número es la identidad: WhatsApp ya lo verificó al entregar el
     mensaje. `senderPhone` aparece cuando el remitente viene con un id de
     privacidad (@lid); si no, el número está en el propio chatId. */
  const ctx = { telefono: (d.senderPhone || chatId).replace(/\D/g,'') };

  try {
    /* Primer mensaje de la conversación: se saluda igual que cuando se abre
       el chat en la web, y ese mismo mensaje ya se procesa como reporte. */
    if (registro.nuevo){
      registro.nuevo = false;
      await responder(chatId, saludo(est));
    }
    await responder(chatId, await conversar(est, texto, ctx));
    /* Una emergencia de gas que ya traía la dirección se radica sin hacer
       una pregunta más: el reporte va detrás de las instrucciones de salir. */
    await responder(chatId, await continuarPendiente(est, ctx));
  } catch (e) {
    console.error('[bot] error atendiendo', chatId, e);
    await enviarTexto(chatId, 'Tuve un problema técnico. ¿Lo intenta otra vez en un momento?').catch(()=>{});
  }
}

const servidor = createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/salud' || req.url === '/health')){
    res.writeHead(200, {'Content-Type':'application/json'});
    return res.end(JSON.stringify({ ok:true, datos: CONECTADO ? 'supabase' : 'local', chats: CHATS.size }));
  }
  if (req.method !== 'POST' || !req.url.startsWith('/webhook')){
    res.writeHead(404); return res.end();
  }

  const trozos = [];
  req.on('data', t => trozos.push(t));
  req.on('end', () => {
    const crudo = Buffer.concat(trozos);
    if (!firmaValida(crudo, req.headers['x-openwa-signature'])){
      res.writeHead(401); return res.end();
    }
    let evento;
    try { evento = JSON.parse(crudo.toString('utf8')); }
    catch (_) { res.writeHead(400); return res.end(); }

    /* Se responde 200 de inmediato: la conversación tarda segundos (pausas
       de "escribiendo…") y OpenWA reintentaría el envío por timeout. */
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end('{"ok":true}');

    const clave = req.headers['x-openwa-idempotency-key'] || evento.idempotencyKey;
    if (clave && yaVisto(clave)) return;
    atender(evento).catch(e => console.error('[bot] fallo no atrapado', e));
  });
});

servidor.listen(PUERTO, () => {
  console.log(`[bot] escuchando en :${PUERTO} — datos en ${CONECTADO ? 'Supabase' : 'archivo local'}`);
  if (!SECRETO) console.warn('[bot] WEBHOOK_SECRET vacío: no se verifica la firma de las entregas.');
});
