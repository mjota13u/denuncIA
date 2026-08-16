/* ════════════════════════════════════════════════════════════
   Motor determinista — puerto del que vive en publicar/index.html
   (catálogo, clasificador, prestadores, geometría y prioridad).

   Se copia y no se importa: el front es un solo archivo que se abre
   con doble clic, sin build ni módulos. Si cambia una regla allá,
   hay que cambiarla aquí. Las pruebas de pruebas/ cubren eso.

   Aquí NO hay texto de conversación: eso vive en conversacion.js,
   escrito para WhatsApp. Este archivo solo decide.
   ════════════════════════════════════════════════════════════ */

export const norm = s => (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');

/* ── Catálogo ─────────────────────────────────────────────── */
export const CAT = {
  agua_dano:        {n:'Fuga de acueducto',       e:'el Acueducto de Bogotá',     u:20, f:'dano_visible',          sla:'24 horas',  ev:'foto'},
  agua_servicio:    {n:'Falla del agua',          e:'el Acueducto de Bogotá',     u:20, f:'interrupcion_servicio', sla:'24 horas',  ev:'ninguna'},
  energia_servicio: {n:'Corte de energía',        e:'Enel',                       u:20, f:'interrupcion_servicio', sla:'12 horas',  ev:'ninguna'},
  /* GAS. La única categoría que no espera a nadie: umbral 1 —el propio
     reporte lo escala— y jamás se pide evidencia. Pedirle una foto a quien
     está oliendo gas es pedirle que se quede adentro. */
  gas_fuga:         {n:'Escape de gas',           e:'Vanti',                      u:1,  f:'dano_visible',          sla:'inmediata', ev:'ninguna'},
  gas_servicio:     {n:'Falla del gas',           e:'Vanti',                      u:20, f:'interrupcion_servicio', sla:'24 horas',  ev:'ninguna'},
  semaforo:         {n:'Semáforo dañado',         e:'la Secretaría de Movilidad', u:20, f:'dano_visible',          sla:'48 horas',  ev:'video'},
  bache:            {n:'Hueco en la vía',         e:'la UMV',                     u:20, f:'dano_visible',          sla:'10 días',   ev:'foto'},
  /* El alumbrado lo gestiona la UAESP; Enel opera la red por contrato. El
     derecho de petición va a la UAESP, no a Enel. */
  alumbrado:        {n:'Alumbrado público',       e:'la UAESP',                   u:20, f:'dano_visible',          sla:'5 días',    ev:'foto'},
  basuras:          {n:'Residuos y basuras',      e:'la UAESP',                   u:20, f:'dano_visible',          sla:'72 horas',  ev:'foto'},
  anden:            {n:'Andén y espacio público', e:'el IDU',                     u:20, f:'dano_visible',          sla:'15 días',   ev:'foto'},
  arbol:            {n:'Riesgo por arbolado',     e:'el Jardín Botánico',         u:20, f:'dano_visible',          sla:'7 días',    ev:'foto'},
  /* INTERNET Y TELEFONÍA. No es un servicio público domiciliario: lo presta un
     operador privado y lo vigila la SIC. Pero sí se reporta —una caída de zona
     con cincuenta vecinos del mismo operador es la evidencia que una queja
     individual nunca consigue— y quien responde es la EMPRESA, no una entidad
     del Distrito. Por eso hay que preguntarla siempre. */
  comunicaciones:   {n:'Internet y telefonía',    e:'su operador',                u:20, f:'interrupcion_servicio', sla:'15 días hábiles', ev:'ninguna'}
};

/* En español "a el" y "de el" se contraen. Sin esto el bot escribe
   "entra a el Acueducto", que suena a traducción automática. */
export const aEnt = e => e.startsWith('el ') ? 'al ' + e.slice(3) : 'a ' + e;

/* ── Quién presta el servicio ─────────────────────────────────
   Una cosa es la ENTIDAD que responde y otra la EMPRESA que presta. En un
   reclamo hay que nombrar a la segunda: "Enel" y "Vanti" tienen NIT y
   ventanilla; "el Distrito" no responde reclamaciones. */
export const EMPRESAS = {
  agua_dano:        { fijo:'Empresa de Acueducto y Alcantarillado de Bogotá — EAAB-ESP' },
  agua_servicio:    { fijo:'Empresa de Acueducto y Alcantarillado de Bogotá — EAAB-ESP' },
  energia_servicio: { fijo:'Enel Colombia S.A. E.S.P.' },
  gas_fuga:         { fijo:'Vanti S.A. E.S.P.' },
  gas_servicio:     { fijo:'Vanti S.A. E.S.P.' },
  alumbrado:        { fijo:'Enel Colombia S.A. E.S.P.',
                      nota:'opera la red de alumbrado por contrato con la UAESP' },
  basuras:          { porLocalidad:true },
  comunicaciones:   { pregunta:true,
                      opciones:['Claro','Movistar','ETB','Tigo','WOM','DirecTV','Otra'] }
};

/* Áreas de servicio exclusivo de aseo (esquema UAESP). Es la mejor
   suposición, nunca un hecho: el esquema está en transición. */
const ASE = {
  usaquen:'Promoambiental Distrito S.A.S. E.S.P.', chapinero:'Promoambiental Distrito S.A.S. E.S.P.',
  'santa fe':'Promoambiental Distrito S.A.S. E.S.P.', 'san cristobal':'Promoambiental Distrito S.A.S. E.S.P.',
  usme:'Promoambiental Distrito S.A.S. E.S.P.', candelaria:'Promoambiental Distrito S.A.S. E.S.P.',
  'la candelaria':'Promoambiental Distrito S.A.S. E.S.P.', sumapaz:'Promoambiental Distrito S.A.S. E.S.P.',
  tunjuelito:'LIME S.A. E.S.P.', teusaquillo:'LIME S.A. E.S.P.', bosa:'LIME S.A. E.S.P.',
  'los martires':'LIME S.A. E.S.P.', martires:'LIME S.A. E.S.P.', 'antonio narino':'LIME S.A. E.S.P.',
  'puente aranda':'LIME S.A. E.S.P.', 'rafael uribe':'LIME S.A. E.S.P.',
  'rafael uribe uribe':'LIME S.A. E.S.P.', 'ciudad bolivar':'LIME S.A. E.S.P.',
  kennedy:'Ciudad Limpia Bogotá S.A. E.S.P.', fontibon:'Ciudad Limpia Bogotá S.A. E.S.P.',
  'fontibon centro':'Ciudad Limpia Bogotá S.A. E.S.P.',
  engativa:'Bogotá Limpia S.A.S. E.S.P.', 'barrios unidos':'Bogotá Limpia S.A.S. E.S.P.',
  suba:'Área Limpia D.C. S.A.S. E.S.P.'
};

const EMPRESA_DICHA = [
  [/\bclaro\b|comcel/i,            'Claro'],
  [/\bmovistar\b|telefonica/i,     'Movistar'],
  [/\betb\b/i,                     'ETB'],
  [/\btigo\b|une\b/i,              'Tigo'],
  [/\bwom\b/i,                     'WOM'],
  [/directv|direct tv/i,           'DirecTV'],
  [/hughes|hughesnet/i,            'HughesNet'],
  [/\bvanti\b|gas natural/i,       'Vanti S.A. E.S.P.'],
  [/\benel\b|codensa/i,            'Enel Colombia S.A. E.S.P.'],
  [/acueducto|\beaab\b/i,          'Empresa de Acueducto y Alcantarillado de Bogotá — EAAB-ESP'],
  [/promoambiental/i,              'Promoambiental Distrito S.A.S. E.S.P.'],
  [/\blime\b/i,                    'LIME S.A. E.S.P.'],
  [/ciudad limpia/i,               'Ciudad Limpia Bogotá S.A. E.S.P.'],
  [/bogota limpia/i,               'Bogotá Limpia S.A.S. E.S.P.'],
  [/area limpia/i,                 'Área Limpia D.C. S.A.S. E.S.P.']
];

export function empresaDicha(t){
  for (const [re, n] of EMPRESA_DICHA) if (re.test(norm(t))) return n;
  return null;
}

/* Devuelve { nombre, nota } o null si hay que preguntarla. */
export function empresaDe(cat, localidad, texto){
  const dicha = texto ? empresaDicha(texto) : null;
  const cfg = EMPRESAS[cat];
  if (dicha && (!cfg || !cfg.fijo || cfg.pregunta)) return { nombre:dicha };
  if (!cfg) return null;                       // vía, andén, árbol, semáforo: hay entidad, no prestador
  if (cfg.fijo) return { nombre:cfg.fijo, nota:cfg.nota };
  if (cfg.porLocalidad){
    const n = ASE[norm(localidad || '')];
    return n ? { nombre:n } : null;
  }
  return null;
}

/* "suba" es un barrio escrito con afán; "Suba" es una localidad. Lo que se
   escribe en el reporte es lo que sale impreso en el documento. */
export const bonito = t => (t || '').replace(/(^|\s|de\s)([a-záéíóúñ])/g, (m,a,b) => a + b.toUpperCase());

/* ── Geografía y duplicados ───────────────────────────────── */
export const LOCS = {
  usaquen:[4.7050,-74.0300], chapinero:[4.6486,-74.0628], 'santa fe':[4.6100,-74.0700],
  'san cristobal':[4.5600,-74.0900], usme:[4.5100,-74.1100], bosa:[4.6180,-74.1900],
  kennedy:[4.6280,-74.1500], fontibon:[4.6780,-74.1450], engativa:[4.7050,-74.1100],
  suba:[4.7400,-74.0836], 'barrios unidos':[4.6690,-74.0730], teusaquillo:[4.6320,-74.0830],
  'puente aranda':[4.6180,-74.1050], 'ciudad bolivar':[4.5650,-74.1600],
  'rafael uribe':[4.5750,-74.1180], tunjuelito:[4.5720,-74.1420], candelaria:[4.5960,-74.0740]
};

/* Radio en el que dos reportes de la misma categoría son, casi con certeza,
   el mismo daño. Una fuga afecta varias cuadras; dos huecos en la misma
   cuadra son dos casos distintos y la cuadrilla necesita saberlo. */
export const RADIO = {
  agua_dano:250, agua_servicio:700, energia_servicio:700, alumbrado:150,
  basuras:100, bache:80, anden:80, semaforo:60, arbol:60,
  gas_fuga:120, gas_servicio:700, comunicaciones:700
};

/* Haversine en metros. */
export function distancia(a, b){
  const R = 6371000, rad = Math.PI/180;
  const dLat = (b[0]-a[0])*rad, dLng = (b[1]-a[1])*rad;
  const x = Math.sin(dLat/2)**2 + Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(x));
}

/* La misma dirección debe caer SIEMPRE en el mismo punto. Con coordenadas al
   azar, dos reportes del mismo hueco quedaban a cuadras de distancia y el
   antiduplicado nunca se activaba. Esto no geocodifica: ubica de forma
   consistente dentro de la localidad. */
export function puntoDe(direccion, localidad){
  const base = LOCS[norm(localidad || '')] || [4.648, -74.095];
  const clave = norm((direccion || '') + '|' + (localidad || ''));
  let h = 2166136261;
  for (let i = 0; i < clave.length; i++){ h ^= clave.charCodeAt(i); h = Math.imul(h, 16777619); }
  const a = (h >>> 0) / 4294967295;
  const b = (Math.imul(h, 48271) >>> 0) / 4294967295;
  return [ base[0] + (a - .5) * 0.030, base[1] + (b - .5) * 0.034 ];
}

export const VENTANA_DUPLICADO = 24 * 3600e3;

/* Si alguien reporta lo mismo, en el mismo punto, el mismo día, no se crea un
   caso nuevo: se suma su confirmación al que ya existe. Eso es exactamente lo
   que promete el producto — convertir 50 reportes en un caso con 50 firmas. */
export function duplicadoReciente(casos, cat, lat, lng, hayDireccion){
  /* Sin dirección, un daño visible no se puede dar por duplicado: dos huecos
     distintos del mismo barrio caerían en el mismo punto. Las interrupciones
     de servicio sí: "no hay agua en Kennedy" dos veces el mismo día es,
     efectivamente, el mismo caso. */
  const serv = cat === 'agua_servicio' || cat === 'energia_servicio';
  if (!hayDireccion && !serv) return null;
  const r = RADIO[cat] || 150;
  return casos.find(c =>
    c.categoria === cat &&
    c.estado !== 'cerrado_verificado' &&
    (Date.now() - new Date(c.creado_en).getTime()) < VENTANA_DUPLICADO &&
    distancia([lat,lng], [c.lat,c.lng]) <= r
  ) || null;
}

/* ── Clasificador ─────────────────────────────────────────────
   No busca palabras sueltas: primero identifica DE QUÉ habla la persona
   (el sujeto) y después QUÉ LE PASA (ausencia, daño físico o mala calidad).
   Esa separación permite entender "no hay servicio de energía", que no
   contiene ninguna de las palabras obvias como "se fue la luz". */
const SUJETO = [
  /* El gas va primero a propósito: "fuga" y "tubo" también son palabras de
     agua, y confundir un escape de gas con una fuga de acueducto es el peor
     error que puede cometer este clasificador. */
  ['gas',      /\b(gas|gases|gasoducto|gasodomestic\w*|vanti|estufa|calentador|pipeta|cilindro|regulador)\b/],
  ['agua',     /\b(agua|acueducto|alcantarillad|tuberi|tubo|hidrant|acometida|contador de agua|fuga|fugas)\w*/],
  ['energia',  /\b(energia|electricidad|corriente|voltaje|electric\w*|contador de luz|medidor)\b/],
  ['luz',      /\b(luz|luces)\b/],
  ['semaforo', /\b(semaforo|semaforos)\b/],
  ['via',      /\b(via|vias|calle|carrera|calzada|pavimento|asfalto|hueco|huecos|bache|baches|huequero|crater|malla vial)\b/],
  ['alumbrado',/\b(alumbrado|poste|postes|luminaria|luminarias|bombillo|farola|lampara|oscur\w*|sin iluminacion|a oscuras)\b/],
  ['basura',   /\b(basura|basuras|escombro|escombros|residuo|residuos|desecho|relleno|reciclaje|ratas)\b/],
  ['anden',    /\b(anden|andenes|acera|baldosa|baldosas|rampa|ciclorruta|espacio publico|sardinel)\b/],
  ['arbol',    /\b(arbol|arboles|rama|ramas|raiz|raices|palo|tronco)\b/],
  ['internet', /\b(internet|wifi|banda ancha|telefonia|telefono fijo|television|tv|cable|senal|claro|movistar|etb|tigo)\b/]
];

const AUSENCIA = /\b(no hay|no tengo|no tenemos|no he tenido|no hemos tenido|no ha llegado|no ha habido|no llega|no sube|no funciona|sin servicio|sin suministro|nos quedamos sin|estamos sin|quedamos sin|se fue|se va|se corto|cortaron|suspendieron|suspension|falta|carecemos|llev\w+ [\w\s]{0,20}sin |dias sin|horas sin|semanas sin|hace \w+ que no)\b/;
const CALIDAD  = /\b(sucia|sucio|turbia|turbio|amarilla|con tierra|huele mal|contaminad|intermitente|va y viene|baja presion|poca presion|no alcanza|bajones|inestable|deficiente|mala calidad)\b/;
const DANO     = /\b(roto|rota|reventad|reventó|se reventó|partid|dañad|averiad|fuga|escape|chorro|inundad|inundacion|hundimiento|hundid|socavad|levantad|caido|caida|se cayo|agrietad|destruid|deteriorad|tapado|obstruid|acumulad|regad|tirad)\b/;

/* Las palabras con las que la gente describe un escape de gas. El olor es la
   señal más frecuente y casi nunca viene con la palabra "fuga". */
const ESCAPE = /\b(escape|fuga|fugas|huele|hiede|olor|olia|se siente el gas|chorro|silbid|manguera|reventad|roto|rota|picado|corrosion|explos)\w*/;

/* Pistas de dónde ocurre: separan la luz de la calle de la luz de la casa. */
const VIA_PUBLICA = /\b(poste|luminaria|alumbrado|calle|cuadra|parque|anden|via|esquina|avenida|sector oscuro|esta oscur|quedo oscur|sin iluminacion)\b/;
const VIVIENDA    = /\b(casa|apartamento|apto|vivienda|hogar|mi cuadra|edificio|conjunto|barrio|electrodomestic|nevera|no he podido trabajar)\b/;

export function clasificar(t){
  const x = norm(t);
  const sujetos = SUJETO.filter(([, re]) => re.test(x)).map(([k]) => k);
  if (!sujetos.length) return null;

  const ausencia = AUSENCIA.test(x);
  const calidad  = CALIDAD.test(x);
  const dano     = DANO.test(x);
  const tiene = k => sujetos.includes(k);

  /* Gas, antes que nada. Ante la duda se clasifica como escape: equivocarse
     hacia el lado seguro cuesta un mensaje; hacia el otro cuesta una casa. */
  if (tiene('gas')){
    if (ESCAPE.test(x)) return 'gas_fuga';
    if (ausencia || calidad) return 'gas_servicio';
    return dano ? 'gas_fuga' : 'gas_servicio';
  }

  // Internet y telefonía: operador privado, no genera caso distrital.
  if (tiene('internet') && !tiene('agua') && !tiene('via')) return 'comunicaciones';

  // Agua: lo que decide es si falta el servicio o si algo se rompió.
  if (tiene('agua')){
    if (dano && !ausencia) return 'agua_dano';
    if (ausencia || calidad) return 'agua_servicio';
    return 'agua_dano';
  }

  // Energía de la vivienda frente a alumbrado de la calle.
  if (tiene('energia') || tiene('luz')){
    const enCalle = VIA_PUBLICA.test(x) || tiene('alumbrado');
    const enCasa  = VIVIENDA.test(x) || tiene('energia');
    if (tiene('alumbrado') && !tiene('energia')) return 'alumbrado';
    if (enCalle && !enCasa) return 'alumbrado';
    return 'energia_servicio';
  }

  if (tiene('semaforo'))  return 'semaforo';
  if (tiene('alumbrado')) return 'alumbrado';
  if (tiene('basura'))    return 'basuras';
  if (tiene('arbol'))     return 'arbol';
  if (tiene('anden') && !tiene('via')) return 'anden';
  if (tiene('via'))       return 'bache';
  if (tiene('anden'))     return 'anden';
  return null;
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

/* La gente escribe "tres semanas", no "3 semanas". Sin esto se perdía la
   duración justo en los casos más viejos, que son los que más pesan. */
const NUMS = {un:1, una:1, dos:2, tres:3, cuatro:4, cinco:5, seis:6, siete:7,
  ocho:8, nueve:9, diez:10, once:11, doce:12, quince:15, veinte:20};

export function duracionDe(t){
  /* Las alternativas van de más larga a más corta: si "dia" va antes que
     "dias", el propio motor corta la palabra y devuelve "4 dia". */
  const u = '(horas?|d[ií]as?|semanas?|mes(?:es)?|a[nñ]os?)';
  const arma = (n, uni) => {
    const base = norm(uni).replace(/s$/,'').replace('mese','mes');
    const p = { hora:'horas', dia:'días', semana:'semanas', mes:'meses', ano:'años' }[base] || uni;
    return `${n} ${n === 1 ? base.replace('dia','día').replace('ano','año') : p}`;
  };
  let m = t.match(new RegExp('(\\d+)\\s*' + u, 'i'));
  if (m) return arma(parseInt(m[1],10), m[2]);
  m = norm(t).match(new RegExp('\\b(' + Object.keys(NUMS).join('|') + ')\\s+' + u, 'i'));
  return m ? arma(NUMS[m[1]], m[2]) : null;
}

export function prioridadDe(cat, dur, txt){
  const base = {gas_fuga:1, semaforo:.9, agua_dano:.85, arbol:.72, agua_servicio:.75,
                energia_servicio:.72, gas_servicio:.74, bache:.66, alumbrado:.58,
                anden:.5, basuras:.44}[cat] || .5;
  if (cat === 'gas_fuga') return { score:99, nivel:'critica' };   // no se negocia
  const x = norm(txt);
  let agr = 0;
  for (const a of ['nino','niño','colegio','escuela','hospital','accidente','se cayo','se cayó','herido','adulto mayor','familia','no he podido trabajar'])
    if (x.includes(norm(a))) agr += .06;
  if (dur && /mes|año/i.test(dur)) agr += .08;
  const s = Math.round(100 * Math.min(1, base*.72 + agr));
  return {score:s, nivel: s>=78?'critica' : s>=55?'alta' : s>=32?'media':'baja'};
}

/* Si la dirección ya nombra la localidad, no se repite. */
export const lugar = c => (c.direccion||'').toLowerCase().includes((c.localidad||'').toLowerCase())
  ? c.direccion : `${c.direccion} · ${c.localidad}`;

/* "hace 3 días", para decir cuándo se creó un caso que ya existía. */
export function hace(iso){
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `hace ${Math.max(1,m)} minutos`;
  const h = Math.floor(m/60);
  if (h < 24) return `hace ${h} ${h===1?'hora':'horas'}`;
  const d = Math.floor(h/24);
  return `hace ${d} ${d===1?'día':'días'}`;
}
