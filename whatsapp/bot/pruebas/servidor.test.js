/* La prueba de los mensajes seguidos.

   Una persona no escribe un párrafo: escribe tres renglones en dos segundos.
   Son tres webhooks casi simultáneos, y cada uno llega por su propia conexión.
   Sin la cola por chat, los tres entran a la vez a la máquina de estados: los
   tres la ven en 'inicio', el bot contesta tres veces "no le entendí" o —peor—
   radica el mismo daño tres veces.

   Aquí se levanta el servicio de verdad contra una pasarela OpenWA de mentiras
   y se mira lo único que importa: qué le llegó al ciudadano.   */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'denuncia-srv-'));
process.env.ARCHIVO_LOCAL    = join(dir, 'casos.json');
process.env.ARCHIVO_USUARIOS = join(dir, 'usuarios.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON;
delete process.env.AGENTE_URL;
delete process.env.WEBHOOK_SECRET;
process.env.AGRUPAR_MS = '120';          // la ventana de la ráfaga, acortada
process.env.PORT = '3987';

/* ── La pasarela de mentiras ──────────────────────────────────
   Solo tres rutas: la lista de sesiones, el envío de texto y el indicador de
   "escribiendo…". Guarda todo lo que el bot mandó, en orden. */
const ENVIADOS = [];
const openwa = createServer((req, res) => {
  if (req.url === '/api/sessions'){
    res.writeHead(200, {'Content-Type':'application/json'});
    return res.end(JSON.stringify([{ id:'sesion-1', name:'denuncia' }]));
  }
  const trozos = [];
  req.on('data', t => trozos.push(t));
  req.on('end', () => {
    if (req.url.includes('send-text')){
      const { chatId, text } = JSON.parse(Buffer.concat(trozos).toString());
      ENVIADOS.push({ chatId, text });
    }
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end('{"ok":true}');
  });
});
await new Promise(r => openwa.listen(3988, r));
process.env.OPENWA_URL = 'http://127.0.0.1:3988';

const { servidor } = await import('../src/servidor.js');
after(() => { servidor.close(); openwa.close(); });

const dormir = ms => new Promise(r => setTimeout(r, ms));

async function escribir(chatId, body){
  await fetch('http://127.0.0.1:3987/webhook', {
    method:'POST',
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ event:'message.received', data:{ from:chatId, body, isGroup:false } })
  });
}

/* Espera a que el bot deje de hablar. Hay que ser paciente: entre mensaje y
   mensaje el bot hace la pausa de "escribiendo…", que llega a 700 ms, y darlo
   por callado antes sería medir la pausa, no la respuesta. */
async function silencio(){
  let quietas = 0, antes = ENVIADOS.length;
  while (quietas < 3){
    await dormir(400);
    if (ENVIADOS.length === antes) quietas++;
    else { quietas = 0; antes = ENVIADOS.length; }
  }
}

const dicho = desde => ENVIADOS.slice(desde).map(m => m.text).join('\n---\n');

test('tres mensajes seguidos son un solo turno: ni se atropella ni se confunde', async () => {
  const chat = '573001110000@c.us';
  const desde = ENVIADOS.length;

  /* La ráfaga, tal como sale de un pulgar: el saludo, el problema y la
     dirección en renglones distintos, sin esperar respuesta. */
  await escribir(chat, 'buenas');
  await escribir(chat, 'hay un hueco enorme');
  await escribir(chat, 'en la calle 80 con carrera 100, Engativá');

  await silencio();
  const t = dicho(desde);

  assert.doesNotMatch(t, /No alcancé a entender/);   // lo que pasaba sin la cola
  assert.match(t, /hueco en la vía/i);
  assert.match(t, /calle 80/i);

  // Una sola vez cada cosa: ni saludo doble ni la misma pregunta tres veces.
  const veces = re => (t.match(re) || []).length;
  assert.equal(veces(/Soy denuncIA/g), 1);
  assert.equal(veces(/Entendí que se trata de/g), 1);
  assert.equal(veces(/¿Está bien\?/g), 1);
});

test('contestar mientras el bot escribe no adelanta ni pierde el turno', async () => {
  const chat = '573001110001@c.us';
  await escribir(chat, 'No tengo agua hace 2 días en Kennedy');
  await silencio();

  const desde = ENVIADOS.length;
  /* Contesta la confirmación de la dirección y, sin esperar, ya manda la
     respuesta de la pregunta siguiente. El orden se respeta: primero se
     atiende una, después la otra. */
  await escribir(chat, 'sí, es correcta');
  await escribir(chat, 'no, nadie está en peligro');
  await silencio();

  const t = dicho(desde);
  assert.match(t, /peligro a alguien/);              // la pregunta de riesgo se hizo
  assert.match(t, /ya le avisó/i);                   // y la conversación avanzó
  assert.doesNotMatch(t, /No alcancé a entender/);
});

test('el mismo webhook reintentado no radica el caso dos veces', async () => {
  const chat = '573001110002@c.us';
  const evento = {
    event:'message.received',
    idempotencyKey:'clave-repetida',
    data:{ from:chat, body:'Hay un árbol a punto de caerse en la calle 63 con caracas', isGroup:false }
  };
  const desde = ENVIADOS.length;
  const enviar = () => fetch('http://127.0.0.1:3987/webhook', {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(evento) });
  await Promise.all([enviar(), enviar(), enviar()]);
  await silencio();

  const t = dicho(desde);
  assert.equal((t.match(/Entendí que se trata de/g) || []).length, 1);
});
