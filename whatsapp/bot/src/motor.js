/* ════════════════════════════════════════════════════════════
   Motor de clasificación — puerto literal del que vive en
   denunciA/index.html (líneas 394-512).

   Se copia y no se importa a propósito: el front es un solo
   archivo que se abre con doble clic, sin build ni módulos. Si
   mañana cambia una palabra clave allá, hay que cambiarla aquí.
   Ese es el precio de que la web siga funcionando sin servidor.
   ════════════════════════════════════════════════════════════ */

export const CAT = {
  agua_dano:        {n:'Fuga de acueducto',       e:'el Acueducto de Bogotá',     u:5,  f:'dano_visible',          sla:'24 horas', ev:'foto'},
  agua_servicio:    {n:'Falla del agua',          e:'el Acueducto de Bogotá',     u:10, f:'interrupcion_servicio', sla:'24 horas', ev:'ninguna'},
  energia_servicio: {n:'Corte de energía',        e:'Enel',                       u:10, f:'interrupcion_servicio', sla:'12 horas', ev:'ninguna'},
  semaforo:         {n:'Semáforo dañado',         e:'la Secretaría de Movilidad', u:5,  f:'dano_visible',          sla:'48 horas', ev:'video'},
  bache:            {n:'Hueco en la vía',         e:'la UMV',                     u:10, f:'dano_visible',          sla:'10 días',  ev:'foto'},
  alumbrado:        {n:'Alumbrado público',       e:'Enel',                       u:10, f:'dano_visible',          sla:'5 días',   ev:'foto'},
  basuras:          {n:'Residuos y basuras',      e:'la UAESP',                   u:15, f:'dano_visible',          sla:'72 horas', ev:'foto'},
  anden:            {n:'Andén y espacio público', e:'el IDU',                     u:15, f:'dano_visible',          sla:'15 días',  ev:'foto'},
  arbol:            {n:'Riesgo por arbolado',     e:'el Jardín Botánico',         u:5,  f:'dano_visible',          sla:'7 días',   ev:'foto'}
};

/* En español "a el" y "de el" se contraen. Sin esto el bot escribe
   "entra a el Acueducto", que suena a traducción automática. */
export const aEnt = e => e.startsWith('el ') ? 'al ' + e.slice(3) : 'a ' + e;

export const LOCS = {
  usaquen:[4.7050,-74.0300], chapinero:[4.6486,-74.0628], 'santa fe':[4.6100,-74.0700],
  'san cristobal':[4.5600,-74.0900], usme:[4.5100,-74.1100], bosa:[4.6180,-74.1900],
  kennedy:[4.6280,-74.1500], fontibon:[4.6780,-74.1450], engativa:[4.7050,-74.1100],
  suba:[4.7400,-74.0836], 'barrios unidos':[4.6690,-74.0730], teusaquillo:[4.6320,-74.0830],
  'puente aranda':[4.6180,-74.1050], 'ciudad bolivar':[4.5650,-74.1600],
  'rafael uribe':[4.5750,-74.1180], tunjuelito:[4.5720,-74.1420], candelaria:[4.5960,-74.0740]
};

const CLAVES = {
  agua_dano:['tubo','tuberia','tubería','fuga','chorro','acueducto','alcantarilla','inundacion','inundación','se reventó','reventado','brote'],
  agua_servicio:['sin agua','no hay agua','no tengo agua','agua sucia','agua turbia','no llega el agua','presion','presión','intermitente el agua','sin servicio de agua'],
  energia_servicio:['sin luz','se fue la luz','no hay luz','se me fue la luz','corte de energia','corte de energía','sin energia','sin energía','se va la luz'],
  semaforo:['semaforo','semáforo','intermitente','parpadea','no funciona el semaforo','cruce'],
  bache:['bache','hueco','huecos','crater','cráter','pavimento','asfalto','via destruida','vía destruida','malla vial','huequero'],
  alumbrado:['poste','luminaria','alumbrado','bombillo','oscuro','oscura','oscuridad','sin iluminacion','sin iluminación','lampara','lámpara'],
  basuras:['basura','basuras','escombros','residuos','ratas','olor','mugre','punto critico','punto crítico','reciclaje'],
  anden:['anden','andén','acera','baldosa','rampa','ciclorruta','espacio publico','espacio público','puente peatonal'],
  arbol:['arbol','árbol','rama','ramas','raiz','raíz','tala','poda','se va a caer']
};

export const norm = s => (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');

export function clasificar(t){
  const x = norm(t); let mejor = null, alto = 0;
  for (const [c, ks] of Object.entries(CLAVES)){
    let p = 0;
    for (const k of ks) if (x.includes(norm(k))) p += 1 + norm(k).length/22;
    if (p > alto){ alto = p; mejor = c; }
  }
  return alto > 0 ? mejor : null;
}

export function localidadDe(t){
  const x = norm(t);
  for (const l of Object.keys(LOCS)) if (x.includes(norm(l))) return l;
  return null;
}

/* Avenidas que la gente nombra sin decir "avenida". Sin esto, "la 63 con
   caracas" no se reconoce como dirección, que es como se habla de verdad. */
const AVES = ['caracas','suba','boyaca','boyacá','68','80','30','nqs','americas','américas',
              'primero de mayo','ciudad de cali','esperanza','eldorado','el dorado','villavicencio',
              'septima','séptima','circunvalar','autopista norte','autopista sur','jimenez','jiménez'];

export function direccionDe(t){
  const via = /((?:calle|cll|cl|carrera|cra|kra|kr|diagonal|dg|transversal|tv|avenida|av)\.?\s*\d+[a-zA-Z]?(?:\s*(?:sur|este|bis))?)\s*(?:con|#|con la|x)?\s*((?:calle|cll|cl|carrera|cra|kra|kr)?\.?\s*\d+[a-zA-Z]?(?:\s*(?:sur|este))?)?/i;
  let m = t.match(via);
  if (m) return m[0].replace(/\s+/g,' ').trim();

  // "la 63 con caracas", "63 con la caracas"
  const x = norm(t);
  m = t.match(/\b(\d{1,3}[a-zA-Z]?)\s*(?:con|x)\s*(?:la\s+)?([a-zA-ZÁÉÍÓÚáéíóúñÑ0-9]+)/i);
  if (m && (AVES.includes(norm(m[2])) || /^\d/.test(m[2]))) return m[0].replace(/\s+/g,' ').trim();

  for (const a of AVES) if (x.includes(norm(a))) {
    const n = t.match(new RegExp('(\\d{1,3}[a-zA-Z]?)[^\\d]{0,14}' + a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'i'));
    return n ? n[0].replace(/\s+/g,' ').trim() : a;
  }
  return null;
}

/* Si el ciudadano responde algo que no parece un lugar, no lo damos por
   bueno: una dirección inventada manda la cuadrilla a otro barrio. */
export function pareceUbicacion(t){
  const x = norm(t).trim();
  if (x.length < 4) return false;
  if (/^(s[ií]|no|ok|listo|dale|claro|correcto|bien|gracias|ya)\b/.test(x)) return false;
  if (/\d/.test(x)) return true;
  if (localidadDe(t)) return true;
  if (AVES.some(a => x.includes(norm(a)))) return true;
  return x.split(/\s+/).length >= 2;
}

export function duracionDe(t){
  const m = t.match(/(\d+\s*(?:hora|horas|dia|día|dias|días|semana|semanas|mes|meses|año|años))/i);
  return m ? m[0] : null;
}

export function prioridadDe(cat, dur, txt){
  const base = {semaforo:.9, agua_dano:.85, arbol:.72, agua_servicio:.75,
                energia_servicio:.72, bache:.66, alumbrado:.58, anden:.5, basuras:.44}[cat] || .5;
  const x = norm(txt);
  let agr = 0;
  for (const a of ['nino','niño','colegio','escuela','hospital','accidente','se cayo','se cayó','herido','adulto mayor','familia','no he podido trabajar'])
    if (x.includes(norm(a))) agr += .06;
  if (dur && /mes|año/i.test(dur)) agr += .08;
  const s = Math.round(100 * Math.min(1, base*.72 + agr));
  return {score:s, nivel: s>=78?'critica' : s>=55?'alta' : s>=32?'media':'baja'};
}

/* Igual que en la web: si la dirección ya nombra la localidad, no se repite. */
export const lugar = c => (c.direccion||'').toLowerCase().includes((c.localidad||'').toLowerCase())
  ? c.direccion : `${c.direccion} · ${c.localidad}`;
