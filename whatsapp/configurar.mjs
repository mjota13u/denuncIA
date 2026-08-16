#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════
   Deja OpenWA listo y emparejado. Se corre desde el equipo,
   una sola vez, con los contenedores arriba:

       docker compose up -d --build
       node configurar.mjs                        → QR en qr.png
       node configurar.mjs --numero 573001112233  → código de 8 caracteres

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
  console.log(`Sesión "${SESION}" ya existía (estado: ${sesion.status}).`);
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
process.stdout.write('Generando el código QR');
for (let i = 0; i < 45; i++){
  await dormir(2000);
  let qr = null;
  try { qr = await api(`/api/sessions/${sesion.id}/qr`); }
  catch (_) { process.stdout.write('.'); continue; }

  if (qr?.status === 'ready'){ console.log('\nSesión ya autenticada.'); process.exit(0); }
  if (qr?.qrCode){
    const png = Buffer.from(qr.qrCode.split(',')[1], 'base64');
    await writeFile(resolve(AQUI, 'qr.png'), png);
    console.log('\n\nEscanee whatsapp/qr.png desde el teléfono del bot:');
    console.log('  WhatsApp → Ajustes → Dispositivos vinculados → Vincular un dispositivo\n');
    console.log(`También puede verlo en el panel: ${BASE}  (llave: datos-openwa/.api-key)`);
    console.log('El QR caduca en menos de un minuto; si expira, vuelva a correr este script.');
    process.exit(0);
  }
  process.stdout.write('.');
}
console.error('\nNo llegó ningún QR. Revise: docker compose logs openwa');
process.exit(1);
