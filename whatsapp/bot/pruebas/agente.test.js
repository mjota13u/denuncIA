/* El camino con IA: se levanta un doble de la Edge Function y se comprueba
   que el bot use su respuesta, respete su estado y siga siendo él quien crea
   el caso — y que si la función se cae, la conversación no se cae con ella. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let responder = () => ({ error:'modelo_no_disponible' });
let estado = 502;

const doble = createServer((req, res) => {
  const trozos = [];
  req.on('data', t => trozos.push(t));
  req.on('end', () => {
    const cuerpo = JSON.parse(Buffer.concat(trozos).toString());
    const salida = responder(cuerpo);
    res.writeHead(estado, {'Content-Type':'application/json'});
    res.end(JSON.stringify(salida));
  });
});
await new Promise(r => doble.listen(0, r));

const dir = await mkdtemp(join(tmpdir(), 'denuncia-ia-'));
process.env.ARCHIVO_LOCAL    = join(dir, 'casos.json');
process.env.ARCHIVO_USUARIOS = join(dir, 'usuarios.json');
process.env.URL_PUBLICA = 'https://denuncia.example';
process.env.AGENTE_URL  = `http://127.0.0.1:${doble.address().port}/agente-chat`;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON;

const { conversar, saludo, estadoInicial } = await import('../src/conversacion.js');
const CTX = { telefono:'573001112233' };
const textos = ms => ms.map(m => m.texto).join('\n---\n');

test.after(() => doble.close());

test('usa la respuesta del modelo y crea el caso cuando el análisis lo dice', async () => {
  estado = 200;
  responder = () => ({
    respuesta: 'Entiendo, un poste apagado en la 104 con 6. ¿Hay alguien en riesgo ahora mismo?',
    analisis: { categoria:'alumbrado', direccion:'Cl 104 con Cra 6', localidad:'usaquen',
                duracion:'2 semanas', riesgo_vida:false, listo_para_crear:false, agravantes:[] },
    siguiente_estado: 'riesgo'
  });

  const est = estadoInicial(); saludo(est);
  let t = textos(await conversar(est, 'el poste de la 104 con 6 lleva dos semanas apagado', CTX));
  assert.match(t, /poste apagado en la 104/);        // el texto es el del modelo, tal cual
  assert.match(t, /\*1\.\* No, por ahora no/);       // …con las opciones del canal
  assert.equal(est.paso, 'riesgo');
  assert.equal(est.datos.localidad, 'usaquen');

  responder = () => ({
    respuesta: 'Listo, lo dejo radicado.',
    analisis: { categoria:'alumbrado', direccion:'Cl 104 con Cra 6', localidad:'usaquen',
                riesgo_vida:false, listo_para_crear:true, agravantes:[] },
    siguiente_estado: 'listo'
  });
  t = textos(await conversar(est, 'no', CTX));
  assert.match(t, /necesito su nombre/i);
  t = textos(await conversar(est, 'María Rodríguez', CTX));
  assert.match(t, /\*Reporte DN-1000 creado\.\*/);   // el radicado lo pone el bot, no el modelo
  assert.match(t, /Va para la UAESP/);               // alumbrado responde la UAESP
});

test('internet: el modelo pide el operador y el bot lo ofrece numerado', async () => {
  estado = 200;
  responder = () => ({
    respuesta: 'Entiendo, se le cayó el internet. ¿Con qué empresa tiene el servicio?',
    analisis: { categoria:'comunicaciones', riesgo_vida:false, listo_para_crear:false, agravantes:[] },
    siguiente_estado: 'pedir_empresa'
  });

  const est = estadoInicial(); saludo(est);
  let t = textos(await conversar(est, 'se me cayó el internet', CTX));
  assert.match(t, /¿Con qué empresa tiene el servicio\?/);
  assert.match(t, /\*1\.\* Claro/);                  // en WhatsApp las opciones van numeradas
  assert.equal(est.paso, 'pedir_empresa');

  /* El operador que el modelo entendió se respeta, y el caso SÍ se crea: quien
     responde es la empresa, no una entidad del Distrito. */
  responder = () => ({
    respuesta: 'Anotado, ETB en Suba.',
    analisis: { categoria:'comunicaciones', empresa_prestadora:'ETB', localidad:'suba',
                riesgo_vida:false, listo_para_crear:true, agravantes:[] },
    siguiente_estado: 'listo'
  });
  t = textos(await conversar(est, 'ETB, en Suba', CTX));
  assert.match(t, /Reporte DN-\d+ creado/);
  assert.match(t, /Responde \*ETB\*/);
  assert.match(t, /Superintendencia de Industria y Comercio/);
});

test('si la función se cae, la conversación sigue con el motor local', async () => {
  estado = 502;
  responder = () => ({ error:'modelo_no_disponible' });

  const est = estadoInicial(); saludo(est);
  const t = textos(await conversar(est, 'No tengo agua hace 2 días en Kennedy', CTX));
  assert.match(t, /falla del agua/i);                // respondió el respaldo, sin avisar nada
  assert.doesNotMatch(t, /error|problema/i);
  assert.equal(est.paso, 'confirmar_dir');
});

test('el gas no espera al modelo: la instrucción de salir sale primero', async () => {
  estado = 200;
  let llamadas = 0;
  responder = () => { llamadas++; return { respuesta:'…', analisis:{}, siguiente_estado:'inicio' }; };

  const est = estadoInicial(); saludo(est);
  const t = textos(await conversar(est, 'huele a gas en el apartamento', CTX));
  assert.match(t, /\*164\*/);
  assert.equal(llamadas, 0, 'no debe consultarse al modelo en una emergencia de gas');
});
