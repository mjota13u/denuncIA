/* Recorre la conversación completa sin WhatsApp, sin Supabase y sin modelo:
   solo el respaldo local, que es el que tiene que sostener la demo cuando el
   agente no responde.   Correr:  npm run prueba   */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'denuncia-'));
process.env.ARCHIVO_LOCAL   = join(dir, 'casos.json');
process.env.ARCHIVO_USUARIOS = join(dir, 'usuarios.json');
process.env.URL_PUBLICA = 'https://denuncia.example';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON;
delete process.env.AGENTE_URL;          // sin IA: se prueba el respaldo local

const { conversar, saludo, estadoInicial, continuarPendiente } =
  await import('../src/conversacion.js');

const CTX = { telefono:'573001112233' };
const OTRO = { telefono:'573009998877' };
const textos = ms => ms.map(m => m.texto).join('\n---\n');

/* Manda varios mensajes seguidos y contesta el nombre cuando lo pidan —
   que es lo que hace una persona. Devuelve lo que respondió al último. */
async function flujo(est, ctx, ...mensajes){
  let r = [];
  for (const m of mensajes){
    r = await conversar(est, m, ctx);
    if (est.paso === 'pedir_nombre') r = r.concat(await conversar(est, 'María Rodríguez', ctx));
  }
  return r;
}

test('sin agua en Kennedy: no pide foto, pide el nombre una sola vez y crea el caso', async () => {
  const est = estadoInicial();
  assert.match(textos(saludo(est)), /qué daño quiere reportar/);

  let r = await conversar(est, 'No tengo agua hace 2 días en Kennedy y vivo con mi familia', CTX);
  let t = textos(r);
  assert.match(t, /falla del agua/i);
  assert.match(t, /Lleva 2 días/);            // plural correcto, como en la web nueva
  assert.match(t, /No le pido foto/);         // el momento que demuestra el producto
  assert.match(t, /\*kennedy\*/i);
  assert.equal(est.paso, 'confirmar_dir');

  r = await conversar(est, '1', CTX);         // "Sí, es correcta"
  assert.match(textos(r), /peligro a alguien/);

  r = await conversar(est, 'No, por ahora no', CTX);
  assert.equal(est.paso, 'pedir_nombre');
  assert.match(textos(r), /necesito su nombre/i);
  assert.match(textos(r), /no le mando ningún código/i);   // el número ya está verificado

  r = await conversar(est, 'María Rodríguez', CTX);
  t = textos(r);
  assert.match(t, /Gracias, María/);
  assert.match(t, /\*Reporte DN-1000 creado\.\*/);
  assert.match(t, /Va para el Acueducto de Bogotá/);
  assert.match(t, /responde \*Empresa de Acueducto/);      // la empresa, no solo la entidad
  assert.match(t, /Con \*20 confirmaciones\*/);            // umbral nuevo
  assert.match(t, /https:\/\/denuncia\.example\?caso=DN-1000/);
  assert.match(t, /Qué sigue/);
  assert.equal(est.paso, 'listo');

  // Segunda conversación del mismo número: ya no vuelve a pedir el nombre.
  const est2 = estadoInicial(); saludo(est2);
  await conversar(est2, 'Hay un árbol a punto de caerse en la calle 63 con caracas', CTX);
  await conversar(est2, 'Sí, es correcta', CTX);
  const f = textos(await conversar(est2, 'No, por ahora no', CTX));
  assert.doesNotMatch(f, /necesito su nombre/i);
  assert.match(f, /\*Reporte DN-1001 creado\.\*/);
});

test('gas: primero la instrucción de salir, y el caso entra escalado sin esperar vecinos', async () => {
  const est = estadoInicial(); saludo(est);
  const r = await conversar(est, 'Huele muy fuerte a gas en la calle 45 con carrera 20, Teusaquillo', CTX);
  const t = textos(r);
  assert.match(t, /emergencia/i);
  assert.match(t, /\*164\*/);                 // Vanti, antes que cualquier pregunta
  assert.match(t, /\*123\*/);
  assert.match(t, /No encienda ni apague nada/);
  assert.match(t, /No le pido foto/);         // jamás se pide evidencia de un escape

  const f = textos(await continuarPendiente(est, CTX));
  assert.match(f, /radicado y escalado a Vanti/);
  assert.match(f, /no espera confirmaciones de vecinos/);
  assert.match(f, /no reemplaza la llamada al 164/);
});

test('internet: no abre caso al Distrito, orienta con el nombre del operador', async () => {
  const est = estadoInicial(); saludo(est);
  let t = textos(await conversar(est, 'No tengo internet desde el lunes', CTX));
  assert.match(t, /operador privado/);
  assert.match(t, /Claro/);                   // ofrece las empresas como opciones
  assert.equal(est.paso, 'pedir_empresa');

  t = textos(await conversar(est, '2', CTX)); // Movistar
  assert.match(t, /\*Movistar\*/);
  assert.match(t, /15 días hábiles/);
  assert.match(t, /Superintendencia de Industria y Comercio/);
  assert.match(t, /compensación automática/);
  assert.equal(est.paso, 'listo');
});

test('el mismo daño reportado dos veces suma confirmación en vez de abrir otro caso', async () => {
  const est = estadoInicial(); saludo(est);
  const primero = textos(await flujo(est, CTX,
    'Hay un hueco enorme en la Calle 80 con Carrera 100, Engativá',
    'Sí, es correcta', 'No, por ahora no'));
  assert.match(primero, /Reporte DN-\d+ creado/);

  // Otro vecino, mismo daño, mismo día.
  const est2 = estadoInicial(); saludo(est2);
  const t = textos(await flujo(est2, OTRO,
    'Hay un hueco enorme en la Calle 80 con Carrera 100, Engativá',
    'Sí, es correcta', 'No, por ahora no'));
  assert.match(t, /ya está reportado/);
  assert.match(t, /sumé su confirmación/);
  assert.doesNotMatch(t, /creado\.\*/);       // no se abrió un caso nuevo
});

test('semáforo: pide video, no foto', async () => {
  const est = estadoInicial(); saludo(est);
  const t = textos(await conversar(est, 'El semáforo de la calle 63 con caracas está parpadeando', CTX));
  assert.match(t, /semáforo dañado/i);
  assert.match(t, /diez segundos de video/);
});

test('una respuesta que no es un lugar no se toma como dirección', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'Hay basuras acumuladas', CTX);
  assert.equal(est.paso, 'pedir_dir');
  let t = textos(await conversar(est, 'sí', CTX));
  assert.match(t, /No ubiqué el lugar/);
  t = textos(await conversar(est, 'ok', CTX));
  assert.equal(est.datos.direccion, null);    // sin dirección antes que con una falsa
  assert.match(t, /peligro a alguien/);
});

test('lo que no se entiende se pregunta, no se inventa', async () => {
  const est = estadoInicial(); saludo(est);
  const t = textos(await conversar(est, 'buenos días señorita', CTX));
  assert.match(t, /No alcancé a entender/);
  assert.equal(est.paso, 'inicio');
});

test('"reportar otro daño" reinicia la conversación', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'hay un hueco enorme en la carrera 13 con 4', CTX);
  const t = textos(await conversar(est, 'Reportar otro daño', CTX));
  assert.match(t, /qué daño quiere reportar/);
  assert.equal(est.paso, 'inicio');
});
