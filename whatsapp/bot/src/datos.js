/* ════════════════════════════════════════════════════════════
   Capa de datos — mismo comportamiento que index.html:
   si hay credenciales de Supabase escribe en las tablas reales
   (y el caso aparece en el mapa de la web); si no, cae a un
   archivo JSON local para poder probar sin nube.

   Se habla PostgREST con fetch en vez de @supabase/supabase-js:
   son dos llamadas HTTP y así el servicio no arrastra dependencias.
   ════════════════════════════════════════════════════════════ */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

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

/* ── API pública ──────────────────────────────────────────── */

/* Casos de la misma categoría, para contar cuántos hay cerca.
   Se traen solo las columnas necesarias: el mapa no se pinta aquí. */
export async function casosDe(categoria){
  if (!CONECTADO) return (await leerLocal()).filter(c => c.categoria === categoria);
  const q = `${URL_SB}/rest/v1/casos?select=lat,lng,categoria&categoria=eq.${encodeURIComponent(categoria)}&limit=1000`;
  const r = await fetch(q, { headers: cabeceras });
  if (!r.ok){ console.error('[datos] lectura falló', r.status, await r.text()); return []; }
  return r.json();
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
