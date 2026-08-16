/* ════════════════════════════════════════════════════════════
   Capa de datos — mismo comportamiento que index.html:
   si hay credenciales de Supabase escribe en las tablas reales
   (y el caso aparece en el mapa de la web); si no, cae a un
   archivo JSON local para poder probar sin nube.

   Se habla PostgREST con fetch en vez de @supabase/supabase-js:
   son unas pocas llamadas HTTP y así el servicio no arrastra
   dependencias.
   ════════════════════════════════════════════════════════════ */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { VENTANA_DUPLICADO } from './motor.js';

const URL_SB  = (process.env.SUPABASE_URL || '').replace(/\/+$/,'');
const ANON    = process.env.SUPABASE_ANON || '';
const ARCHIVO = process.env.ARCHIVO_LOCAL || './data/casos.json';

export const CONECTADO = Boolean(URL_SB && ANON);

const cabeceras = {
  apikey: ANON,
  Authorization: `Bearer ${ANON}`,
  'Content-Type': 'application/json'
};

/* ── Modo local ───────────────────────────────────────────── */
async function leerLocal(){
  try { return JSON.parse(await readFile(ARCHIVO, 'utf8')); }
  catch (_) { return []; }
}
async function escribirLocal(casos){
  await mkdir(dirname(ARCHIVO), { recursive:true });
  await writeFile(ARCHIVO, JSON.stringify(casos, null, 2));
}

/* ── Casos ────────────────────────────────────────────────── */

/* Los casos de una categoría que sirven para dos cosas: contar cuántos hay
   cerca y detectar si este daño ya está reportado. Solo se traen los del
   último día — que es la ventana del antiduplicado — más los que hagan falta
   para el conteo de vecindad. */
export async function casosDe(categoria){
  if (!CONECTADO) return (await leerLocal()).filter(c => c.categoria === categoria);
  const q = `${URL_SB}/rest/v1/casos` +
    `?select=id,radicado,categoria,titulo,direccion,localidad,lat,lng,estado,umbral,entidad,creado_en` +
    `&categoria=eq.${encodeURIComponent(categoria)}&order=creado_en.desc&limit=1000`;
  const r = await fetch(q, { headers: cabeceras });
  if (!r.ok){ console.error('[datos] lectura falló', r.status, await r.text()); return []; }
  const casos = await r.json();
  // El conteo de confirmaciones se pide aparte y solo para los recientes:
  // es lo único que necesita el mensaje de "ya está reportado".
  const recientes = casos.filter(c => Date.now() - new Date(c.creado_en).getTime() < VENTANA_DUPLICADO);
  await Promise.all(recientes.map(async c => { c.confirmaciones = await contarConfirmaciones(c.id); }));
  return casos;
}

async function contarConfirmaciones(casoId){
  const r = await fetch(`${URL_SB}/rest/v1/confirmaciones?select=id&caso_id=eq.${casoId}`,
    { headers:{ ...cabeceras, Prefer:'count=exact', Range:'0-0' } });
  if (!r.ok) return 0;
  const rango = r.headers.get('content-range') || '';   // "0-0/12"
  return Number(rango.split('/')[1]) || 0;
}

export async function crearCaso(caso){
  if (!CONECTADO){
    const casos = await leerLocal();
    const nuevo = { ...caso, id:'local-'+Date.now(), radicado:'DN-'+(1000+casos.length), confirmaciones:0 };
    casos.unshift(nuevo);
    await escribirLocal(casos);
    return nuevo;
  }
  const r = await fetch(`${URL_SB}/rest/v1/casos`, {
    method:'POST',
    headers:{ ...cabeceras, Prefer:'return=representation' },
    body: JSON.stringify(caso)
  });
  if (!r.ok){ console.error('[datos] inserción falló', r.status, await r.text()); return null; }
  const [creado] = await r.json();
  // El radicado lo genera la secuencia de Postgres (schema.sql), no el cliente.
  return creado ? { ...creado, confirmaciones:0 } : null;
}

/* ── Confirmaciones ───────────────────────────────────────── */
/* Un número confirma una sola vez por caso: lo impone el índice único
   (caso_id, huella). El 23505 de Postgres no es un error aquí, es la
   respuesta "usted ya lo había confirmado". */
export async function confirmarCaso(caso, huella){
  if (!CONECTADO){
    const casos = await leerLocal();
    const c = casos.find(x => x.id === caso.id);
    if (!c) return { error:true };
    c.confirmadores = c.confirmadores || [];
    if (c.confirmadores.includes(huella)) return { ya:true, confirmaciones:c.confirmaciones };
    c.confirmadores.push(huella);
    c.confirmaciones = (c.confirmaciones || 0) + 1;
    const escalo = c.confirmaciones >= c.umbral && c.estado === 'validando';
    if (escalo) c.estado = 'escalado';
    await escribirLocal(casos);
    return { escalo, confirmaciones:c.confirmaciones };
  }

  const r = await fetch(`${URL_SB}/rest/v1/confirmaciones`, {
    method:'POST',
    headers:{ ...cabeceras, Prefer:'return=minimal' },
    body: JSON.stringify({ caso_id:caso.id, huella, verificada:true })
  });
  if (!r.ok){
    const cuerpo = await r.text();
    if (cuerpo.includes('23505')) return { ya:true, confirmaciones:caso.confirmaciones };
    console.error('[datos] confirmación falló', r.status, cuerpo);
    return { error:true };
  }
  const total = await contarConfirmaciones(caso.id);
  const escalo = total >= caso.umbral && caso.estado === 'validando';
  return { escalo, confirmaciones:total };
}

/* ── Usuarios ─────────────────────────────────────────────── */
/* Solo cuenta cuando hay Supabase: en modo local la ficha vive en el archivo
   de identidad y no hay a quién replicarla. El teléfono va hasheado. */
export async function guardarUsuario(u){
  if (!CONECTADO) return null;
  const r = await fetch(`${URL_SB}/rest/v1/usuarios`, {
    method:'POST',
    headers:{ ...cabeceras, Prefer:'return=minimal,resolution=merge-duplicates' },
    body: JSON.stringify({
      nombre:u.nombre, telefono_hash:u.telefono_hash, telefono_fin:u.telefono_fin,
      tel_verificado:true, autorizacion:u.autorizacion
    })
  });
  if (!r.ok) console.warn('[datos] no se pudo guardar el usuario', r.status);
  return null;
}
