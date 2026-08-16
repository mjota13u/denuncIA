#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════
   Deja OpenWA listo y emparejado. Se corre desde el equipo,
   una sola vez, con los contenedores arriba:

       docker compose up -d --build
       node configurar.mjs                        → QR en qr.png
       node configurar.mjs --numero 573001112233  → código de 8 caracteres
       node configurar.mjs --desvincular --numero 573009998877
                                                  → cambia el número vinculado

   Hace cuatro cosas: crea la sesión, registra el webhook contra
   el bot, arranca la sesión y la empareja.
   ════════════════════════════════════════════════════════════ */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI  = dirname(fileURLToPath(import.meta.url));
const BASE  = process.env.OPENWA_URL || 'http://localhost:2785';
const ENV   = await leerEnv(resolve(AQUI, 'bot/.env'));

const SESION  = ENV.OPENWA_SESSION || 'denuncia';
const SECRETO = ENV.WEBHOOK_SECRET || '';
const DESTINO = 'http://bot:3050/webhook';   // nombre del servicio en la red de compose

/* Emparejar por número en vez de por QR: WhatsApp pide un código de 8
   caracteres en el teléfono. Sirve cuando no se puede pasar una imagen
   al equipo desde el que se escanea. Solo dígitos: indicativo + número. */
/* Cambiar de número: hay que desvincular el anterior primero. */
const DESVINCULAR = process.argv.includes('--desvincular');

const arg = process.argv.indexOf('--numero');
const NUMERO = (arg > -1 ? process.argv[arg+1] : ENV.NUMERO_BOT || '').replace(/[^0-9]/g,'');
if (arg > -1 && !/^[0-9]{6,15}$/.test(NUMERO)){
  console.error('--numero debe ser indicativo + número, solo dígitos. Ejemplo: --numero 573001112233');
  process.exit(1);
}

/* La llave: la del .env si está, si no la que OpenWA escribió en su volumen. */
const LLAVE = ENV.OPENWA_API_KEY || (await archivo(resolve(AQUI, 'datos-openwa/.api-key')))?.trim();
if (!LLAVE){
  console.error('No encontré la llave de OpenWA.\n' +
    'Levante los contenedores (docker compose up -d) y vuelva a correr esto,\n' +
    'o copie la llave de datos-openwa/.api-key a bot/.env como OPENWA_API_KEY.');
  process.exit(1);
}

async function archivo(p){ try { return await readFile(p, 'utf8'); } catch (_) { return null; } }

async function leerEnv(p){
  const txt = await archivo(p);
  if (!txt) return {};
  return Object.fromEntries(txt.split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && l.includes('='))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=')+1).trim()]));
}

async function api(ruta, opciones = {}){
  const r = await fetch(`${BASE}${ruta}`, {
    ...opciones,
    headers:{ 'X-API-Key': LLAVE, 'Content-Type':'application/json', ...(opciones.headers||{}) }
  });
  const cuerpo = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok){
    const e = new Error(`${opciones.method||'GET'} ${ruta} → ${r.status} ${JSON.stringify(cuerpo)}`);
    e.status = r.status; e.cuerpo = cuerpo;
    throw e;
  }
  return cuerpo;
}

const dormir = ms => new Promise(r => setTimeout(r, ms));

/* ── 0. Esperar a que la pasarela responda ─────────────────── */
process.stdout.write('Esperando a OpenWA');
for (let i = 0; i < 60; i++){
  try { await api('/api/sessions'); break; }
  catch (_) { process.stdout.write('.'); await dormir(2000); }
  if (i === 59){ console.error('\nOpenWA no respondió en 2 minutos. Revise: docker compose logs openwa'); process.exit(1); }
}
console.log(' listo.');

/* ── 1. La sesión ──────────────────────────────────────────── */
let sesion = (await api('/api/sessions')).find(s => s.name === SESION);
if (!sesion){
  sesion = await api('/api/sessions', { method:'POST', body: JSON.stringify({ name: SESION }) });
  console.log(`Sesión "${SESION}" creada.`);
} else {
  console.log(`Sesión "${SESION}" ya existía (estado: ${sesion.status}${sesion.phone ? ', número +'+sesion.phone : ''}).`);
}

/* ── 1b. Cambiar de número ─────────────────────────────────── */
/* Desvincular es una operación de red: necesita el motor vivo, así que hay
   que arrancar la sesión antes de poder cerrarla. Al terminar, WhatsApp
   borra el dispositivo de "Dispositivos vinculados" y OpenWA borra las
   credenciales — el siguiente arranque pide emparejamiento nuevo. */
if (DESVINCULAR && sesion.phone !== null){
  try { await api(`/api/sessions/${sesion.id}/start`, { method:'POST' }); }
  catch (e){ if (e.status !== 400) throw e; }

  process.stdout.write(`Desvinculando +${sesion.phone || '…'}`);
  let hecho = false;
  for (let i = 0; i < 20 && !hecho; i++){
    await dormir(2000);
    try { await api(`/api/sessions/${sesion.id}/logout`, { method:'POST' }); hecho = true; }
    catch (e){
      if (e.status === 400){ process.stdout.write('.'); continue; }   // el motor aún no está vivo
      if (e.status === 502){
        // SESSION_LOGOUT_INCOMPLETE: se cerró aquí, pero WhatsApp puede no haberse enterado.
        console.log('\n⚠  La sesión se cerró localmente, pero WhatsApp no confirmó la desvinculación.');
        console.log('   Quite "OpenWA" a mano en el teléfono viejo: Ajustes → Dispositivos vinculados.');
        hecho = true; break;
      }
      throw e;
    }
  }
  if (!hecho){ console.error('\nNo se pudo desvincular. Revise: docker compose logs openwa'); process.exit(1); }
  console.log('\nNúmero anterior desvinculado.');
  sesion = await api(`/api/sessions/${sesion.id}`);
} else if (DESVINCULAR){
  console.log('No había ningún número vinculado.');
}

/* ── 2. El webhook ─────────────────────────────────────────── */
const existentes = await api(`/api/sessions/${sesion.id}/webhooks`);
const ya = existentes.find(w => w.url === DESTINO);
if (ya){
  await api(`/api/sessions/${sesion.id}/webhooks/${ya.id}`, {
    method:'PUT',
    body: JSON.stringify({ events:['message.received'], secret: SECRETO || undefined, active:true })
  });
  console.log('Webhook actualizado.');
} else {
  await api(`/api/sessions/${sesion.id}/webhooks`, {
    method:'POST',
    body: JSON.stringify({ url: DESTINO, events:['message.received'], secret: SECRETO || undefined })
  });
  console.log(`Webhook registrado → ${DESTINO}`);
}
if (!SECRETO) console.warn('⚠  WEBHOOK_SECRET vacío en bot/.env: las entregas van sin firmar.');

/* ── 3. Arrancar y emparejar ───────────────────────────────── */
if (sesion.status === 'ready'){
  console.log('\nLa sesión ya está emparejada. No hace falta escanear nada.');
  process.exit(0);
}
try { await api(`/api/sessions/${sesion.id}/start`, { method:'POST' }); }
catch (e){ if (e.status !== 400) throw e; }   // 400 = ya estaba arrancando

/* ── 3a. Por número: código de 8 caracteres ────────────────── */
if (NUMERO){
  process.stdout.write('Pidiendo el código de emparejamiento');
  for (let i = 0; i < 30; i++){
    await dormir(2000);
    try {
      const { pairingCode } = await api(`/api/sessions/${sesion.id}/pairing-code`, {
        method:'POST', body: JSON.stringify({ phoneNumber: NUMERO })
      });
      console.log(`\n\nCódigo para +${NUMERO}:  ${pairingCode}\n`);
      console.log('En ese teléfono: WhatsApp → Ajustes → Dispositivos vinculados →');
      console.log('Vincular un dispositivo → Vincular con número de teléfono, y escriba el código.');
      console.log('\nCaduca en un par de minutos; si expira, vuelva a correr este script.');
      process.exit(0);
    } catch (e){
      // 400 mientras el motor arranca: todavía no hay sesión lista para pedir código.
      if (e.status !== 400) throw e;
      process.stdout.write('.');
    }
  }
  console.error('\nOpenWA no entregó el código. Revise: docker compose logs openwa');
  process.exit(1);
}

/* ── 3b. Por QR ────────────────────────────────────────────── */
/* El QR de WhatsApp caduca en menos de un minuto. Guardar una imagen y salir
   obliga a correr el script contra el reloj, así que el script se queda:
   reescribe qr.png cada vez que OpenWA lo renueva y qr.html se recarga solo
   en el navegador. Termina cuando el teléfono queda emparejado. */
await escribirVisor();
let anunciado = false;
process.stdout.write('Generando el código QR');

for (let i = 0; i < 150; i++){                       // ~5 minutos
  await dormir(2000);

  const s = await api(`/api/sessions/${sesion.id}`);
  if (s.status === 'ready'){
    console.log(`\n\n✔ Emparejado${s.phone ? ' con el número +' + s.phone : ''}.`);
    console.log('  El bot ya está contestando. Escríbale desde otro teléfono para probarlo.');
    process.exit(0);
  }

  let qr = null;
  try { qr = await api(`/api/sessions/${sesion.id}/qr`); }
  catch (_) { process.stdout.write('.'); continue; }   // 400 mientras se renueva
  if (!qr?.qrCode){ process.stdout.write('.'); continue; }

  await writeFile(resolve(AQUI, 'qr.png'), Buffer.from(qr.qrCode.split(',')[1], 'base64'));
  if (!anunciado){
    anunciado = true;
    console.log('\n\nAbra este archivo en el navegador y escanéelo con el teléfono del bot:\n');
    console.log(`    xdg-open ${resolve(AQUI, 'qr.html')}\n`);
    console.log('  WhatsApp → Ajustes → Dispositivos vinculados → Vincular un dispositivo');
    console.log('\nLa página se refresca sola: el código se renueva aquí cada vez que caduca.');
    console.log('Deje esta terminal abierta — avisa cuando el teléfono quede vinculado.\n');
    process.stdout.write('Esperando el escaneo');
  } else {
    process.stdout.write('.');
  }
}
console.error('\n\nSe agotaron los 5 minutos sin emparejar. Vuelva a correr el script.');
process.exit(1);

/* Un visor mínimo: recarga la imagen cada 3 segundos, sin depender de nada
   externo (la máquina puede no tener internet mientras se hace esto). */
async function escribirVisor(){
  await writeFile(resolve(AQUI, 'qr.html'), `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<title>denuncIA — vincular WhatsApp</title>
<style>
  body{font-family:system-ui,sans-serif;background:#fafafa;color:#171717;
       display:grid;place-items:center;min-height:100vh;margin:0;text-align:center}
  img{width:320px;height:320px;image-rendering:pixelated;background:#fff;
      border:1px solid #e5e5e5;border-radius:12px;padding:12px}
  p{color:#525252;font-size:14px;max-width:340px;line-height:1.5}
</style>
<h2>Vincular el número del bot</h2>
<img id="qr" src="qr.png" alt="Código QR">
<p>WhatsApp → Ajustes → Dispositivos vinculados → Vincular un dispositivo.<br>
El código se renueva solo; escanee el que esté en pantalla.</p>
<script>
  // Se le agrega la hora a la URL para saltarse la caché del navegador.
  setInterval(() => { document.getElementById('qr').src = 'qr.png?t=' + Date.now(); }, 3000);
</script>
</html>
`);
}
