/* ════════════════════════════════════════════════════════════
   La conversación — la misma máquina de estados del chat de la
   web (index.html, líneas 1205-1400), paso por paso y con las
   mismas frases.

   Dos diferencias inevitables, ninguna de contenido:
   · el formato es el de WhatsApp (*negrita*, _cursiva_) y no HTML;
   · los botones de respuesta rápida se escriben como opciones
     numeradas, y se acepta tanto el número como el texto. En un
     chat sin botones, obligar a escribir "Sí, es correcta"
     completo sería peor que ofrecer un "1".
   ════════════════════════════════════════════════════════════ */
import { CAT, LOCS, aEnt, clasificar, direccionDe, localidadDe, duracionDe,
         pareceUbicacion, prioridadDe, norm, lugar } from './motor.js';
import { crearCaso, casosDe } from './datos.js';

const WEB = (process.env.URL_PUBLICA || '').replace(/\/+$/,'');

export const estadoInicial = () => ({ paso:'inicio', datos:{}, sugerencias:[] });

/* Un mensaje: texto y cuánto "piensa" el bot antes de mandarlo.
   Las pausas son las mismas de la web; sin ellas el bot contesta
   antes de que el ciudadano termine de leer lo que escribió. */
const msg = (texto, espera = 620) => ({ texto, espera });

function conSugerencias(est, texto, opts){
  est.sugerencias = opts;
  return texto + '\n\n' + opts.map((o,i) => `*${i+1}.* ${o}`).join('\n');
}

/* Si contestan "1" o "2", se traduce a la opción que se ofreció. */
function resolver(est, texto){
  const t = texto.trim();
  const n = /^[1-9]$/.test(t) ? Number(t) : 0;
  if (n && est.sugerencias[n-1]) return est.sugerencias[n-1];
  return t;
}

export function saludo(est){
  Object.assign(est, estadoInicial());
  return [msg(conSugerencias(est,
    'Buenas. Cuénteme qué daño quiere reportar.\n_Puede escribirlo con sus propias palabras._',
    ['Hay un hueco enorme en la carrera 13 con 4','No tengo agua hace 2 días en Kennedy']), 0)];
}

export async function conversar(est, entrante){
  const texto = resolver(est, entrante);
  est.sugerencias = [];

  if (est.paso === 'creando') return [];          // ya se está guardando; no duplicar

  /* La web tiene un botón "Reportar otro daño". Aquí es una palabra. */
  if (/^(reportar otro( dano)?|otro dano|nuevo reporte|reiniciar|menu)$/i.test(norm(texto).trim()))
    return saludo(est);

  if (est.paso === 'inicio'){
    const cat = clasificar(texto);
    if (!cat) return [msg('No logré identificar el tipo de daño. ¿Se trata de agua, de la vía, de un semáforo, del alumbrado, de basuras, de un andén o de un árbol?')];

    est.datos = {
      categoria: cat, descripcion: texto,
      direccion: direccionDe(texto), localidad: localidadDe(texto),
      duracion: duracionDe(texto)
    };
    const c = CAT[cat];
    let m = `Entendí que se trata de *${c.n.toLowerCase()}*.`;
    if (est.datos.duracion) m += ` Lleva ${est.datos.duracion}.`;

    /* Cada tipo de daño se prueba distinto, y por eso se pide distinto.
       Una ausencia de servicio no se puede fotografiar. */
    if (c.ev === 'ninguna'){
      m += `\n\nPara este tipo de caso no le voy a pedir una foto: no hay forma de fotografiar la falta de servicio. Lo que le da fuerza es que sus vecinos confirmen lo mismo.`;
    } else if (c.ev === 'video'){
      m += `\n\nPara un semáforo intermitente un video corto sirve mucho más que una foto, porque la falla está en el parpadeo. Si puede, grabe diez segundos.`;
    } else {
      m += `\n\nSi tiene una foto del daño, más adelante la puede adjuntar.`;
    }

    if (est.datos.direccion || est.datos.localidad){
      const d = est.datos.direccion || est.datos.localidad;
      m += `\n\nAnoté la dirección como *${d}*. ¿Es correcta?`;
      est.paso = 'confirmar_dir';
      return [msg(conSugerencias(est, m, ['Sí, es correcta','No, es otra']))];
    }
    m += `\n\n¿En qué dirección o en qué barrio está?`;
    est.paso = 'pedir_dir';
    return [msg(m)];
  }

  if (est.paso === 'confirmar_dir'){
    if (/^s[ií]/i.test(texto.trim())) return preguntarRiesgo(est);
    est.paso = 'pedir_dir';
    return [msg('Sin problema. ¿Cuál es la dirección correcta?')];
  }

  if (est.paso === 'pedir_dir'){
    if (!pareceUbicacion(texto)){
      est.intentos = (est.intentos || 0) + 1;
      if (est.intentos < 2)
        return [msg('No alcancé a identificar el lugar. Escríbame la dirección o el barrio, por ejemplo _Calle 63 con Caracas_ o _Kennedy_.')];
      est.datos.direccion = null;   // seguimos sin dirección antes que con una falsa
    } else {
      est.datos.direccion = direccionDe(texto) || texto.trim();
    }
    est.datos.localidad = localidadDe(texto) || est.datos.localidad;
    return preguntarRiesgo(est);
  }

  if (est.paso === 'riesgo'){
    const si = /^(s[ií]|claro|obvio|much|bastante)/i.test(texto.trim());
    est.datos.riesgo = si;
    if (si) est.datos.descripcion += ' — Riesgo declarado: ' + texto.trim();
    return crear(est);
  }

  if (est.paso === 'listo'){
    saludo(est);
    return conversar(est, entrante);
  }

  return saludo(est);
}

/* Una sola pregunta antes de crear el caso. Es la que más cambia la prioridad
   y la que ningún formulario hace: si hay alguien en peligro ahora mismo. */
function preguntarRiesgo(est){
  est.paso = 'riesgo';
  return [msg(conSugerencias(est,
    'Última cosa. ¿Este daño está poniendo en peligro a alguien en este momento?',
    ['No, por ahora no','Sí, hay peligro']), 500)];
}

async function crear(est){
  est.paso = 'creando';
  const d = est.datos, c = CAT[d.categoria];
  const base = LOCS[norm(d.localidad||'')] || [4.648,-74.095];
  const lat = base[0] + (Math.random()-.5)*0.016;
  const lng = base[1] + (Math.random()-.5)*0.016;
  const p = prioridadDe(d.categoria, d.duracion, d.descripcion);
  const serv = c.f === 'interrupcion_servicio';

  /* Un corte de agua afecta un sector, no una esquina: por eso el radio de
     vecindad es mucho mayor para las interrupciones de servicio. */
  const cerca = (await casosDe(d.categoria)).filter(x =>
    Math.hypot((x.lat-lat)*111000, (x.lng-lng)*111000*Math.cos(lat*Math.PI/180)) < (serv?700:220));

  const nuevo = await crearCaso({
    categoria:d.categoria, familia:c.f, entidad:c.e,
    titulo:c.n,
    descripcion:d.descripcion,
    direccion:d.direccion || (serv ? 'Sector ' + (d.localidad||'Bogotá').replace(/\b\w/g, m => m.toUpperCase()) : 'Ubicación por confirmar'),
    localidad:(d.localidad||'Bogotá').replace(/\b\w/g, m => m.toUpperCase()),
    lat, lng, radio_zona: serv ? 600 : null,
    evidencia_requerida:c.ev, estado:'validando',
    prioridad_score:p.score, prioridad_nivel:p.nivel,
    umbral:c.u, duracion_declarada:d.duracion,
    creado_en:new Date().toISOString()
  });

  if (!nuevo){
    est.paso = 'riesgo';   // se queda a un paso de crear, para poder reintentar
    return [msg('Tuve un problema técnico guardando el reporte. ¿Lo intenta otra vez en un momento?', 700)];
  }

  let m = `*Reporte ${nuevo.radicado} creado.*\n${lugar(nuevo)}.\nVa para ${c.e}.`;
  if (cerca.length) m += cerca.length === 1
    ? `\n\n_Hay otro reporte parecido cerca. Su caso lo respalda._`
    : `\n\n_Hay ${cerca.length} reportes parecidos cerca. Su caso los respalda._`;
  m += `\n\nCon *${c.u} confirmaciones* entra automáticamente ${aEnt(c.e)}, con radicado y tiempo de respuesta.`;

  const salida = [msg(m, 700)];

  /* En la web esto son dos botones — "Compartir con mis vecinos" y "Ver en el
     mapa". En WhatsApp el enlace ES el botón: se reenvía tal cual al grupo. */
  if (WEB){
    const enlace = `${WEB}?caso=${nuevo.radicado}`;
    salida.push(msg(
      `${nuevo.titulo} — ${lugar(nuevo)}. ¿Usted también lo tiene? Confírmelo aquí: ${enlace}`, 400));
    salida.push(msg('☝ Reenvíe ese mensaje a su grupo de vecinos. Ese enlace abre la ficha del caso y permite confirmarlo.', 300));
  }

  salida.push(msg(rutaDeSolucion(nuevo, c), 750));

  est.paso = 'listo';
  salida.push(msg(conSugerencias(est, '¿Quiere reportar algo más?', ['Reportar otro daño']), 300));
  return salida;
}

/* La ruta: qué va a pasar, en orden, con plazos concretos. Es lo que
   convierte un reporte en algo que el ciudadano puede seguir. */
function rutaDeSolucion(caso, c){
  const faltan = Math.max(0, caso.umbral - (caso.confirmaciones||0));
  const pasos = [
    ['Ahora',
     `Reenvíe el caso a su grupo de vecinos. Faltan *${faltan} confirmaciones* para que escale.`],
    ['Al llegar a ' + caso.umbral,
     `El caso entra ${aEnt(c.e)} con radicado. El tiempo previsto de atención para este tipo de daño es de *${c.sla}*.`],
    ['Si no responden',
     `A los *15 días hábiles* sin respuesta, le preparamos un derecho de petición con los datos del caso y las confirmaciones de sus vecinos.`],
    ['Si el problema sigue',
     `El expediente queda público, con la fecha de cada confirmación. Esa es la prueba de que el daño existe y es de todo el barrio.`]
  ];
  return '*Ruta de este caso*\n\n' +
    pasos.map(([t,x],i) => `${i+1}. *${t}*\n${x}`).join('\n\n');
}
