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
/* La gente no escribe un párrafo: escribe "hay un hueco", enter, "en la 80",
   enter, "es peligrosísimo". Son tres webhooks en dos segundos. Si cada uno
   se atiende por su lado, el bot contesta tres veces y se responde a sí mismo
   la pregunta que acaba de hacer. Esta ventana deja aterrizar la ráfaga y la
   atiende como UN turno. */
const AGRUPAR_MS = Number(process.env.AGRUPAR_MS || 1500);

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

/* Un turno a la vez por chat. Sin esto, dos mensajes seguidos entran al mismo
   tiempo a la máquina de estados: los dos la ven en 'inicio', los dos deciden
   crear y el mismo daño queda radicado dos veces. */
const COLAS = new Map();          // chatId -> { textos:[], ctx, corriendo }

function encolar(chatId, texto, ctx){
  let c = COLAS.get(chatId);
  if (!c) COLAS.set(chatId, c = { textos:[], corriendo:false });
  c.textos.push(texto);
  c.ctx = ctx;
  if (c.corriendo) return;        // el turno en curso los recoge al terminar
  c.corriendo = true;
  procesar(chatId, c)
    .catch(e => console.error('[bot] fallo procesando', chatId, e))
    .finally(() => { c.corriendo = false; if (!c.textos.length) COLAS.delete(chatId); });
}

/* Dónde se espera texto libre y dónde se espera UNA respuesta.

   No es lo mismo contar un problema que contestar una pregunta. "Hay un hueco"
   + "en la calle 80" es una sola frase partida en dos y hay que leerla junta.
   Pero "sí, es correcta" + "no, nadie está en peligro" son DOS respuestas a dos
   preguntas distintas: pegarlas se come la segunda y el bot vuelve a preguntar
   lo que ya le contestaron. */
const TEXTO_LIBRE = new Set(['inicio','elegir_tipo','detallar','pedir_dir','pedir_empresa','listo']);

async function procesar(chatId, c){
  while (c.textos.length){
    /* La ráfaga se deja aterrizar antes de contestar. */
    await dormir(AGRUPAR_MS);

    const est = estadoDe(chatId);
    const texto = (TEXTO_LIBRE.has(est.paso)
      ? c.textos.splice(0).join('\n')      // la ráfaga entera, como una frase
      : c.textos.shift()                   // una pregunta, una respuesta
    ).trim();
    if (!texto) continue;

    const registro = CHATS.get(chatId);
    try {
      /* Primer mensaje de la conversación: se saluda igual que cuando se abre
         el chat en la web, y ese mismo mensaje ya se procesa como reporte. */
      if (registro.nuevo){
        registro.nuevo = false;
        await responder(chatId, saludo(est));
      }
      await responder(chatId, await conversar(est, texto, c.ctx));
      /* Una emergencia de gas que ya traía la dirección se radica sin hacer
         una pregunta más: el reporte va detrás de las instrucciones de salir. */
      await responder(chatId, await continuarPendiente(est, c.ctx));
    } catch (e) {
      console.error('[bot] error atendiendo', chatId, e);
      await enviarTexto(chatId, 'Tuve un problema técnico. ¿Lo intenta otra vez en un momento?').catch(()=>{});
    }
  }
}

async function atender(evento){
  const d = evento.data || {};
  if (evento.event !== 'message.received') return;
  if (d.fromMe) return;
  // Solo chats individuales: en un grupo el bot contestaría a todo el mundo.
  if (d.isGroup || (d.kind && d.kind !== 'individual')) return;

  const chatId = d.from;
  if (!chatId) return;

  /* El número es la identidad: WhatsApp ya lo verificó al entregar el
     mensaje. `senderPhone` aparece cuando el remitente viene con un id de
     privacidad (@lid); si no, el número está en el propio chatId. */
  const ctx = { telefono: (d.senderPhone || chatId).replace(/\D/g,'') };

  const texto = (d.body || '').trim();
  if (!texto){
    /* Una foto o un audio no rompen la conversación, pero tampoco la avanzan.
       Y si manda cinco fotos seguidas, se avisa una vez, no cinco. */
    const reg = CHATS.get(chatId);
    const ahora = Date.now();
    if (reg && ahora - (reg.aviso || 0) < 60000) return;
    if (reg) reg.aviso = ahora;
    await responder(chatId, [{ texto:'Por ahora solo puedo leer texto. Cuénteme con sus palabras qué daño quiere reportar.', espera:0 }]);
    return;
  }

  encolar(chatId, texto, ctx);
}

export const servidor = createServer((req, res) => {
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
