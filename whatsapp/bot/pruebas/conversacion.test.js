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
  assert.match(t, /Lleva 2 días/);            // plural correcto, como en la web
  assert.match(t, /No le pido foto/);         // el momento que demuestra el producto
  assert.match(t, /\*kennedy\*/i);
  assert.equal(est.paso, 'confirmar_dir');

  r = await conversar(est, '1', CTX);         // "Sí, es correcta"
  assert.match(textos(r), /peligro a alguien/);
  assert.equal(est.paso, 'riesgo');

  r = await conversar(est, 'No, por ahora no', CTX);
  assert.equal(est.paso, 'aviso_previo');     // la pregunta nueva de la web
  assert.match(textos(r), /ya le avisó al Acueducto/i);

  r = await conversar(est, 'No, todavía no', CTX);
  assert.equal(est.paso, 'pedir_nombre');
  assert.match(textos(r), /necesito su nombre/i);
  assert.match(textos(r), /no le mando ningún código/i);   // el número ya está verificado

  r = await conversar(est, 'María Rodríguez', CTX);
  t = textos(r);
  assert.match(t, /Gracias, María/);
  assert.match(t, /\*Reporte DN-1000 creado\.\*/);
  assert.match(t, /Va para el Acueducto de Bogotá/);
  assert.match(t, /responde \*Empresa de Acueducto/);      // la empresa, no solo la entidad
  assert.match(t, /Con \*20 confirmaciones\*/);
  assert.match(t, /https:\/\/denuncia\.example\?caso=DN-1000/);
  assert.match(t, /Qué sigue/);
  assert.equal(est.paso, 'listo');

  // Segunda conversación del mismo número: ya no vuelve a pedir el nombre.
  const est2 = estadoInicial(); saludo(est2);
  await conversar(est2, 'Hay un árbol a punto de caerse en la calle 63 con caracas', CTX);
  await conversar(est2, 'Sí, es correcta', CTX);
  await conversar(est2, 'No, por ahora no', CTX);
  const f = textos(await conversar(est2, 'No, todavía no', CTX));
  assert.doesNotMatch(f, /necesito su nombre/i);
  assert.match(f, /\*Reporte DN-1001 creado\.\*/);
});

test('el aviso previo queda anotado: deja de ser una primera solicitud', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'El andén de la calle 45 con carrera 20 está levantado', CTX);
  await conversar(est, 'Sí, es correcta', CTX);
  let t = textos(await conversar(est, 'No, por ahora no', CTX));
  assert.match(t, /ya le avisó a la/i);             // a quien responde, con nombre
  assert.match(t, /\*1\.\* No, todavía no/);        // opciones numeradas, no botones

  t = textos(await conversar(est, '2', CTX));       // "Sí, ya avisamos"
  assert.equal(est.datos.reclamo_previo, true);
  assert.match(t, /le da peso al caso/);
  assert.match(t, /creado/);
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
  assert.doesNotMatch(t, /peligro a alguien/); // no se pregunta: el escape ya es el riesgo
  assert.doesNotMatch(t, /ya le avisó/i);

  const f = textos(await continuarPendiente(est, CTX));
  assert.match(f, /radicado y escalado a Vanti/);
  assert.match(f, /no espera confirmaciones de vecinos/);
  assert.match(f, /no reemplaza la llamada al 164/);
});

test('internet: pregunta el operador, abre el caso y orienta con el nombre de la empresa', async () => {
  const est = estadoInicial(); saludo(est);
  let t = textos(await conversar(est, 'No tengo internet desde el lunes', CTX));
  assert.match(t, /operador privado/);
  assert.match(t, /Igual le tomo el reporte/);   // sí se reporta, como en la web nueva
  assert.match(t, /Claro/);                      // ofrece las empresas como opciones
  assert.equal(est.paso, 'pedir_empresa');

  t = textos(await conversar(est, '2', CTX));    // Movistar
  assert.match(t, /\*Movistar\*/);
  assert.equal(est.paso, 'pedir_dir');           // una caída se agrupa por zona

  t = textos(await conversar(est, 'Suba', CTX));
  assert.match(t, /Reporte DN-\d+ creado/);
  assert.match(t, /Responde \*Movistar\*/);
  assert.doesNotMatch(t, /Va para su operador/); // no hay entidad distrital detrás
  assert.match(t, /15 días hábiles/);
  assert.match(t, /Superintendencia de Industria y Comercio/);
  assert.match(t, /compensación automática/);
  assert.equal(est.paso, 'listo');
});

test('internet: si no sabe qué empresa es, se le dice dónde mirar y no se avanza', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'Se me cayó el internet en toda la casa', CTX);
  assert.equal(est.paso, 'pedir_empresa');

  const t = textos(await conversar(est, 'no sé', CTX));
  assert.match(t, /está en la factura/);
  assert.match(t, /red wifi/);
  assert.equal(est.paso, 'pedir_empresa');       // sigue en el mismo paso, no inventa
  assert.notEqual(est.datos.empresa, 'no sé');   // y no toma "no sé" como el operador
});

test('basuras: propone el operador de la localidad y pide confirmarlo', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'Hay un montón de basura acumulada hace una semana', CTX);
  assert.equal(est.paso, 'pedir_dir');

  let t = textos(await conversar(est, 'Kennedy', CTX));
  assert.equal(est.paso, 'confirmar_empresa');
  assert.match(t, /Ciudad Limpia/);
  assert.match(t, /factura o en el camión/);

  t = textos(await conversar(est, 'No sé cuál es', CTX));
  assert.match(t, /confírmelo en la factura/);
  assert.equal(est.paso, 'riesgo');              // no se queda atascado
});

test('el mismo daño reportado dos veces suma confirmación en vez de abrir otro caso', async () => {
  const est = estadoInicial(); saludo(est);
  const primero = textos(await flujo(est, CTX,
    'Hay un hueco enorme en la Calle 80 con Carrera 100, Engativá',
    'Sí, es correcta', 'No, por ahora no', 'No, todavía no'));
  assert.match(primero, /Reporte DN-\d+ creado/);

  // Otro vecino, mismo daño, mismo día.
  const est2 = estadoInicial(); saludo(est2);
  const t = textos(await flujo(est2, OTRO,
    'Hay un hueco enorme en la Calle 80 con Carrera 100, Engativá',
    'Sí, es correcta', 'No, por ahora no', 'No, todavía no'));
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

test('la dirección corregida en la misma frase se toma, no se vuelve a preguntar', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'Hay un hueco en la calle 63 con caracas', CTX);
  assert.equal(est.paso, 'confirmar_dir');
  const t = textos(await conversar(est, 'no, es en la calle 68 con carrera 30', CTX));
  assert.match(t, /Corregido/);
  assert.match(t, /peligro a alguien/);       // sigue de largo, no repregunta el lugar
  assert.match(est.datos.direccion, /68/);
});

test('un saludo no es un malentendido', async () => {
  const est = estadoInicial(); saludo(est);
  const t = textos(await conversar(est, 'buenos días señorita', CTX));
  assert.doesNotMatch(t, /No alcancé a entender/);
  assert.match(t, /qué daño quiere reportar/);
  assert.equal(est.paso, 'inicio');
});

test('lo que no se entiende se resuelve con un menú, no con disculpas repetidas', async () => {
  const est = estadoInicial(); saludo(est);
  let t = textos(await conversar(est, 'necesito que me colaboren con una vaina', CTX));
  assert.match(t, /No alcancé a entender/);
  assert.match(t, /\*1\.\* Agua/);
  assert.equal(est.paso, 'elegir_tipo');

  // Insiste sin decir de qué se trata: cambia el texto, no repite la disculpa.
  t = textos(await conversar(est, 'pues eso, una vaina', CTX));
  assert.match(t, /Sigo sin entenderlo/);
  assert.match(t, /\*1\.\* Agua/);

  // Elige por número y ahí sí cuenta el problema.
  t = textos(await conversar(est, '1', CTX));
  assert.match(t, /agua/i);
  assert.equal(est.paso, 'detallar');

  t = textos(await conversar(est, 'no llega desde ayer, en Suba', CTX));
  assert.match(t, /falla del agua/i);          // la pista del menú completa lo que faltaba
  assert.equal(est.paso, 'confirmar_dir');
});

test('una respuesta que no es sí ni no se repregunta, no se asume', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'Hay un hueco en la carrera 13 con 4', CTX);
  await conversar(est, 'Sí, es correcta', CTX);
  assert.equal(est.paso, 'riesgo');

  let t = textos(await conversar(est, 'pues no sabría decirle', CTX));
  assert.match(t, /no me quedó claro/i);
  assert.equal(est.paso, 'riesgo');            // no se da por respondida

  t = textos(await conversar(est, 'mmm', CTX));
  assert.match(t, /Responda con el número/);
  assert.equal(est.paso, 'riesgo');

  t = textos(await conversar(est, '2', CTX));  // "Sí, hay peligro"
  assert.equal(est.datos.riesgo, true);
  assert.match(t, /ya le avisó/i);
});

test('un mensaje escrito en varios renglones se entiende como uno solo', async () => {
  // Es lo que hace el servidor al agrupar la ráfaga antes de contestar.
  const est = estadoInicial(); saludo(est);
  const t = textos(await conversar(est,
    'hola\nbuenas\nhay un hueco enorme\nen la calle 80 con carrera 100\nEngativá', CTX));
  assert.doesNotMatch(t, /No alcancé a entender/);
  assert.match(t, /hueco en la vía/i);
  assert.match(t, /calle 80/i);
  assert.equal(est.paso, 'confirmar_dir');
});

test('"reportar otro daño" reinicia la conversación', async () => {
  const est = estadoInicial(); saludo(est);
  await conversar(est, 'hay un hueco enorme en la carrera 13 con 4', CTX);
  const t = textos(await conversar(est, 'Reportar otro daño', CTX));
  assert.match(t, /qué daño quiere reportar/);
  assert.equal(est.paso, 'inicio');
});

test('después de terminar un reporte, el siguiente mensaje empieza otro', async () => {
  const est = estadoInicial(); saludo(est);
  await flujo(est, CTX, 'Se fue la luz en toda la casa en Bosa',
    'Sí, es correcta', 'No, por ahora no', 'No, todavía no');
  assert.equal(est.paso, 'listo');

  const t = textos(await conversar(est, 'También hay un poste apagado en la calle 45 con 20', CTX));
  assert.match(t, /alumbrado público/i);
  assert.equal(est.datos.categoria, 'alumbrado');
});
