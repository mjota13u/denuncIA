/* ════════════════════════════════════════════════════════════
   La conversación en WhatsApp.

   Sigue paso por paso la del chat de la web (index.html): el mismo
   agente de IA, el mismo respaldo local si el modelo no responde, las
   mismas preguntas y en el mismo orden — tipo de daño, dirección,
   riesgo — y las mismas decisiones duras: gas primero, antiduplicado
   antes de crear, y el radicado siempre del lado del sistema.

   Lo que NO se copia es la redacción. La web escribe para una hoja
   con negritas, viñetas y dos botones al pie; WhatsApp es un chat de
   una sola columna que se lee en la calle, con el pulgar. Aquí los
   mensajes son más cortos, las opciones van numeradas y el enlace
   va suelto para poder reenviarlo. La experiencia es la misma; el
   texto está escrito para este canal.
   ════════════════════════════════════════════════════════════ */
import { CAT, EMPRESAS, aEnt, clasificar, direccionDe, localidadDe, duracionDe,
         pareceUbicacion, prioridadDe, empresaDe, empresaDicha, puntoDe, distancia,
         duplicadoReciente, RADIO, norm, lugar, hace } from './motor.js';
import { crearCaso, casosDe, confirmarCaso } from './datos.js';
import { pensar, IA_ACTIVA } from './agente.js';
import { quienEs, registrar, pareceNombre, huellaDe } from './identidad.js';

const WEB = (process.env.URL_PUBLICA || '').replace(/\/+$/,'');

export const estadoInicial = () => ({ paso:'inicio', datos:{}, historia:[], sugerencias:[] });

/* Un mensaje y cuánto "piensa" el bot antes de mandarlo. Las pausas son las
   de la web: sin ellas el bot contesta antes de que la persona alcance a
   leer lo que acaba de escribir. */
const msg = (texto, espera = 500) => ({ texto, espera });

function conOpciones(est, texto, opts){
  est.sugerencias = opts;
  return texto + '\n\n' + opts.map((o,i) => `*${i+1}.* ${o}`).join('\n');
}

/* En WhatsApp no hay botones, así que se acepta el número igual que el texto. */
function resolver(est, texto){
  const t = (texto || '').trim();
  const n = /^([1-9])[.)]?$/.exec(t);
  if (n && est.sugerencias[Number(n[1])-1]) return est.sugerencias[Number(n[1])-1];
  return t;
}

export function saludo(est){
  const historia = est.historia || [];
  Object.assign(est, estadoInicial());
  est.historia = historia.slice(-2);       // el modelo no necesita más contexto que eso
  return [msg(conOpciones(est,
    'Buenas. Soy denuncIA. Cuénteme qué daño quiere reportar, con sus propias palabras.',
    ['Hay un hueco enorme en la carrera 13 con 4','No tengo agua hace 2 días en Kennedy']), 0)];
}

/* ── El turno ─────────────────────────────────────────────── */
export async function conversar(est, entrante, ctx = {}){
  if (est.paso === 'creando') return [];          // ya se está guardando; no duplicar
  const texto = resolver(est, entrante);
  est.sugerencias = [];

  if (/^(reportar otro( dano)?|otro dano|nuevo reporte|reiniciar|menu)$/i.test(norm(texto).trim()))
    return saludo(est);

  est.historia = (est.historia || []).concat({ rol:'usuario', texto });

  /* El nombre se pide una sola vez y solo cuando ya hay algo que radicar;
     cuando llega, se retoma el reporte donde iba. */
  if (est.paso === 'pedir_nombre') return recibirNombre(est, texto, ctx);

  /* GAS, ANTES QUE NADA — y antes que el modelo.
     El escape de gas es la única pregunta que no se puede permitir el lujo de
     esperar una respuesta de red: si el modelo tarda 13 segundos, son 13
     segundos de alguien parado adentro oliendo gas. Se detecta con el motor
     local, que es inmediato, y solo si estamos empezando el reporte. */
  if (est.paso === 'inicio' && clasificar(texto) === 'gas_fuga')
    return emergenciaGas(est, texto);

  if (IA_ACTIVA){
    const r = await pensar(est.historia, est.paso, est.datos);
    if (r) return aplicarIA(est, r, texto, ctx);
    // si no respondió, seguimos por el camino local de aquí en adelante
  }
  return local(est, texto, ctx);
}

/* ── El modelo ────────────────────────────────────────────────
   Traduce lo que devolvió el agente a la conversación y al estado. La
   decisión de CREAR el caso la toma el bot, no el modelo: así el radicado,
   la ubicación en el mapa y el umbral siguen siendo deterministas. */
async function aplicarIA(est, r, texto, ctx){
  const a = r.analisis || {};
  est.datos = {
    categoria: a.categoria || est.datos.categoria,
    descripcion: est.datos.descripcion || texto,
    direccion: a.direccion || est.datos.direccion,
    localidad: a.localidad || est.datos.localidad,
    duracion: a.duracion || est.datos.duracion,
    agravantes: a.agravantes?.length ? a.agravantes : est.datos.agravantes,
    empresa: est.datos.empresa || empresaDicha(texto)
  };

  est.historia.push({ rol:'asistente', texto:r.respuesta });
  est.paso = r.siguiente_estado || est.paso;

  const salida = [msg(r.respuesta, 350)];

  /* Emergencia declarada por el modelo: la instrucción ya la dio él. */
  if (a.riesgo_vida && a.categoria !== 'gas_fuga'){ est.paso = 'inicio'; return salida; }

  if (a.categoria === 'comunicaciones' || a.categoria === 'fuera_de_alcance'){
    est.paso = 'listo';
    if (a.categoria === 'comunicaciones' && !est.datos.empresa){
      est.paso = 'pedir_empresa';
      salida.push(msg(conOpciones(est, '¿Con qué empresa tiene el servicio?',
        EMPRESAS.comunicaciones.opciones), 400));
      return salida;
    }
    if (a.categoria === 'comunicaciones') return salida.concat(asesoriaComunicaciones(est));
    salida.push(msg(conOpciones(est, '', ['Reportar otro daño']).trim(), 300));
    return salida;
  }

  if (est.paso === 'riesgo')
    salida[0].texto = conOpciones(est, r.respuesta, ['No, por ahora no','Sí, hay peligro']);
  else if (a.requiere_confirmacion && est.paso === 'confirmar_dir')
    salida[0].texto = conOpciones(est, r.respuesta, ['Sí, es correcta','No, es otra']);

  if (a.listo_para_crear) return salida.concat(await crear(est, ctx));
  return salida;
}

/* ── El respaldo local ────────────────────────────────────────
   Misma máquina de estados de la web, para cuando el modelo no está. */
async function local(est, texto, ctx){
  if (est.paso === 'inicio'){
    const cat = clasificar(texto);
    if (!cat) return [msg('No alcancé a entender de qué se trata. ¿Es por agua, luz, gas, un hueco, un semáforo, el alumbrado, basuras, un andén o un árbol?')];

    /* Internet y telefonía no son servicios públicos domiciliarios: los presta
       un operador privado y los vigila la SIC, no una entidad del Distrito.
       No abrimos caso, pero tampoco dejamos a la persona sin salida. */
    if (cat === 'comunicaciones'){
      est.datos = { categoria:cat, descripcion:texto, empresa:empresaDicha(texto) };
      if (!est.datos.empresa){
        est.paso = 'pedir_empresa';
        return [
          msg('Eso es de internet o telefonía: lo presta un operador privado, no una entidad del Distrito.', 400),
          msg(conOpciones(est, '¿Con qué empresa tiene el servicio?', EMPRESAS.comunicaciones.opciones), 400)
        ];
      }
      return asesoriaComunicaciones(est);
    }

    est.datos = {
      categoria: cat, descripcion: texto,
      direccion: direccionDe(texto), localidad: localidadDe(texto),
      duracion: duracionDe(texto),
      empresa: empresaDicha(texto)
    };

    const c = CAT[cat];
    let m = `Entendí que se trata de *${c.n.toLowerCase()}*.`;
    if (est.datos.duracion) m += ` Lleva ${est.datos.duracion}.`;

    /* Cada daño se prueba distinto, y por eso se pide distinto. */
    if (c.ev === 'ninguna')      m += `\n\nNo le pido foto: una falta de servicio no se puede fotografiar. Lo que le da fuerza es que sus vecinos confirmen lo mismo.`;
    else if (c.ev === 'video')   m += `\n\nSi puede, grabe diez segundos de video: en un semáforo la falla está en el parpadeo y una foto no la prueba.`;
    else                         m += `\n\nSi tiene una foto del daño, guárdela: más adelante se podrá adjuntar.`;

    if (est.datos.direccion || est.datos.localidad){
      est.paso = 'confirmar_dir';
      const d = est.datos.direccion || est.datos.localidad;
      return [msg(conOpciones(est, `${m}\n\nAnoté el lugar: *${d}*. ¿Está bien?`,
        ['Sí, es correcta','No, es otra']))];
    }
    est.paso = 'pedir_dir';
    return [msg(`${m}\n\n¿En qué dirección o en qué barrio es?`)];
  }

  if (est.paso === 'pedir_empresa'){
    est.datos.empresa = empresaDicha(texto) || texto.trim();
    if (est.datos.categoria === 'comunicaciones') return asesoriaComunicaciones(est);
    return preguntarRiesgo(est);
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
        return [msg('No ubiqué el lugar. Escríbame la dirección o el barrio, por ejemplo _Calle 63 con Caracas_ o _Kennedy_.')];
      est.datos.direccion = null;   // seguimos sin dirección antes que con una falsa
    } else {
      est.datos.direccion = direccionDe(texto) || texto.trim();
    }
    est.datos.localidad = localidadDe(texto) || est.datos.localidad;
    // Un escape de gas no pasa por la pregunta de riesgo: ya la respondió.
    if (est.datos.categoria === 'gas_fuga') return crear(est, ctx);
    return preguntarRiesgo(est);
  }

  if (est.paso === 'riesgo'){
    const si = /^(s[ií]|claro|obvio|much|bastante)/i.test(texto.trim());
    est.datos.riesgo = si;
    if (si) est.datos.descripcion += ' — Riesgo declarado: ' + texto.trim();
    return crear(est, ctx);
  }

  if (est.paso === 'listo'){
    saludo(est);
    return local(est, texto, ctx);
  }
  return saludo(est);
}

/* Una sola pregunta antes de crear el caso. Es la que más cambia la prioridad
   y la que ningún formulario hace: si hay alguien en peligro ahora mismo. */
function preguntarRiesgo(est){
  est.paso = 'riesgo';
  return [msg(conOpciones(est, 'Última cosa: ¿el daño está poniendo en peligro a alguien ahora mismo?',
    ['No, por ahora no','Sí, hay peligro']), 450)];
}

/* ── Gas ──────────────────────────────────────────────────────
   Lo primero no es el reporte: es que la persona salga. Va antes de
   cualquier pregunta, siempre, aunque después resulte falsa alarma. */
function emergenciaGas(est, texto){
  est.datos = {
    categoria:'gas_fuga', descripcion:texto,
    direccion: direccionDe(texto), localidad: localidadDe(texto),
    duracion: duracionDe(texto),
    riesgo: true                       // no se pregunta: un escape ya es el riesgo
  };
  est.paso = 'pedir_dir';

  const salida = [
    msg('*Un escape de gas es una emergencia.*\nLlame ya a la línea *164* de Vanti, que atiende 24 horas. Si hay alguien en riesgo, llame también al *123*.', 0),
    msg('Mientras llegan:\n• No encienda ni apague nada — ni interruptores ni el celular adentro.\n• Cierre la llave del gas si puede hacerlo sin riesgo.\n• Abra puertas y ventanas y salga.\n• No use el ascensor.', 500)
  ];

  if (est.datos.direccion || est.datos.localidad){
    salida.push(msg('No le pido foto ni le hago más preguntas. Dejo el reporte radicado con la dirección que me dio.', 400));
    est.pendiente = 'crear';
  } else {
    salida.push(msg('No le pido foto. Cuando esté a salvo, dígame la dirección y dejo el reporte radicado.', 400));
  }
  return salida;
}

/* ── Comunicaciones ───────────────────────────────────────────
   Internet y telefonía los presta un operador privado y los vigila la SIC.
   No abrimos caso, pero tampoco dejamos a la persona sin salida — y la
   orientación dice el nombre de su empresa, que es lo que la vuelve útil. */
function asesoriaComunicaciones(est){
  const e = est.datos.empresa || 'su operador';
  est.paso = 'listo';
  return [
    msg(`Ese servicio lo presta *${e}*, una empresa privada, así que no le abro un reporte al Distrito. Pero sí le digo qué hacer.`, 500),
    msg(`*1. Reclame ante ${e}* y guarde el número de radicado: sin él no empieza a correr ningún plazo.\n\nTienen *15 días hábiles* para responderle. Si no responden, la petición se entiende resuelta a su favor.\n\n_Si la falla lleva más de 2,5 horas en el mes, le corresponde una compensación automática en la factura: no tiene que pedirla._`, 650),
    msg(`*2. Si no le responden o le niegan la reclamación*, la queja va ante la Superintendencia de Industria y Comercio.\n\n_Esto es orientación general y no reemplaza la asesoría de un abogado._`, 450),
    msg(conOpciones(est, '¿Necesita algo más?', ['Reportar otro daño']), 300)
  ];
}

/* ── Identidad ────────────────────────────────────────────────
   Aquí, y no antes: la persona ya contó su problema y ya vio que el sistema
   lo entendió. Preguntarle el nombre en el primer mensaje habría botado la
   conversación; preguntarlo ahora es el paso natural para radicar.
   El celular no se pide: el mensaje llega desde él y WhatsApp ya lo verificó. */
function pedirNombre(est){
  est.paso = 'pedir_nombre';
  return [msg('Para radicarlo necesito su nombre — es el que va a aparecer como firmante del reporte. Su número ya queda verificado por WhatsApp, no le mando ningún código.\n\n_Sus datos se usan solo para tramitar este reporte (Ley 1581 de 2012). En el mapa nunca aparece su nombre._', 400)];
}

async function recibirNombre(est, texto, ctx){
  if (!pareceNombre(texto)){
    est.intentosNombre = (est.intentosNombre || 0) + 1;
    if (est.intentosNombre < 2)
      return [msg('Necesito un nombre para el firmante, como _María Rodríguez_. ¿Cuál pongo?')];
    return [msg('Sin un nombre no puedo radicarlo, porque es el que firma. Cuando quiera, escríbamelo y sigo donde quedamos.')];
  }
  const yo = await registrar(ctx.telefono, texto);
  est.paso = 'riesgo';                            // se retoma justo donde iba
  return [msg(`Gracias, ${yo.nombre.split(' ')[0]}. Sigo con el reporte.`, 300)]
    .concat(await crear(est, ctx));
}

/* ── Crear ────────────────────────────────────────────────── */
async function crear(est, ctx){
  const yo = await quienEs(ctx.telefono);
  if (!yo) return pedirNombre(est);

  est.paso = 'creando';
  const d = est.datos, c = CAT[d.categoria];
  const [lat, lng] = puntoDe(d.direccion, d.localidad);
  const p = prioridadDe(d.categoria, d.duracion, d.descripcion);
  const serv = c.f === 'interrupcion_servicio';
  const casos = await casosDe(d.categoria);

  /* Antes de crear: ¿ya existe este mismo daño, aquí, hoy? Si sí, no se abre
     otro caso: se suma la confirmación al que ya está. Eso es exactamente lo
     que promete el producto. */
  const dup = duplicadoReciente(casos, d.categoria, lat, lng, Boolean(d.direccion));
  if (dup){
    const r = await confirmarCaso(dup, huellaDe(ctx.telefono));
    est.paso = 'listo';
    const salida = [msg(r.ya
      ? `*Ese daño ya está reportado.*\nEs el caso ${dup.radicado}, en ${lugar(dup)}.\n\n_Usted ya lo había confirmado, así que no lo cuento dos veces._`
      : `*Ese daño ya está reportado.*\nEs el caso ${dup.radicado}, en ${lugar(dup)}, creado ${hace(dup.creado_en)}.\n\nEn vez de abrir uno nuevo *sumé su confirmación*. Ya van ${r.confirmaciones ?? dup.confirmaciones}. Así el reporte pesa más, no menos.`, 700)];
    if (r.escalo) salida.push(msg(`*Con su confirmación el caso acaba de escalar* ${aEnt(dup.entidad)}.`, 350));
    if (WEB) salida.push(msg(compartible(dup), 400));
    salida.push(msg(conOpciones(est, '¿Quiere reportar algo más?', ['Reportar otro daño']), 300));
    return salida;
  }

  /* La empresa que responde: la que dijo el ciudadano, la única que presta ese
     servicio en Bogotá, o la que le corresponde a la localidad en aseo. */
  const emp = (d.empresa ? { nombre:d.empresa } : null) ||
              empresaDe(d.categoria, d.localidad, d.descripcion);

  const nuevo = await crearCaso({
    categoria:d.categoria, familia:c.f, entidad:c.e,
    prestador: emp ? emp.nombre : null,
    titulo:c.n,
    descripcion:d.descripcion,
    direccion:d.direccion || (serv ? 'Sector ' + (d.localidad||'Bogotá').replace(/\b\w/g, m => m.toUpperCase()) : 'Ubicación por confirmar'),
    localidad:(d.localidad||'Bogotá').replace(/\b\w/g, m => m.toUpperCase()),
    lat, lng, radio_zona: serv ? 600 : null,
    /* El escape de gas entra escalado de una vez: nadie tiene que salir a
       preguntarle al vecino si él también huele gas. */
    evidencia_requerida:c.ev, estado: d.categoria === 'gas_fuga' ? 'escalado' : 'validando',
    prioridad_score:p.score, prioridad_nivel:p.nivel,
    umbral:c.u, duracion_declarada:d.duracion,
    creado_en:new Date().toISOString()
  });

  if (!nuevo){
    est.paso = 'riesgo';    // se queda a un paso de crear, para poder reintentar
    return [msg('Tuve un problema guardando el reporte. ¿Lo intentamos otra vez en un momento?', 600)];
  }

  est.paso = 'listo';

  if (d.categoria === 'gas_fuga'){
    return [
      msg(`*Reporte ${nuevo.radicado} radicado y escalado ${aEnt(c.e)}.*\n${lugar(nuevo)}\nResponde: *${nuevo.prestador || 'Vanti S.A. E.S.P.'}*\n\nEste caso *no espera confirmaciones de vecinos*: un escape de gas entra de una vez.`, 600),
      msg('Si el olor es fuerte o hay más de una vivienda afectada, avísele a sus vecinos que salgan. *El reporte no reemplaza la llamada al 164.*', 500),
      msg(conOpciones(est, '', ['Reportar otro daño']).trim(), 300)
    ];
  }

  const cerca = casos.filter(x =>
    distancia([lat,lng],[x.lat,x.lng]) <= (RADIO[d.categoria] || 150)).length;

  let m = `*Reporte ${nuevo.radicado} creado.*\n${lugar(nuevo)}\nVa para ${c.e}`;
  m += nuevo.prestador ? `, y responde *${nuevo.prestador}*.` : '.';
  if (cerca) m += cerca === 1
    ? `\n\n_Hay otro reporte parecido cerca. Su caso lo respalda._`
    : `\n\n_Hay ${cerca} reportes parecidos cerca. Su caso los respalda._`;
  m += `\n\nCon *${c.u} confirmaciones* entra automáticamente ${aEnt(c.e)}, con radicado y tiempo de respuesta.`;

  const salida = [msg(m, 700)];

  /* En la web esto son dos botones — "Compartir" y "Ver en el mapa". En
     WhatsApp el enlace ES el botón: este mensaje se reenvía tal cual. */
  if (WEB){
    salida.push(msg(compartible(nuevo), 450));
    salida.push(msg('☝ Reenvíe ese mensaje a su grupo de vecinos. Cada uno que confirme acerca el caso al umbral.', 300));
  }
  salida.push(msg(rutaDeSolucion(nuevo, c), 700));
  salida.push(msg(conOpciones(est, '¿Quiere reportar algo más?', ['Reportar otro daño']), 300));
  return salida;
}

const compartible = caso =>
  `${caso.titulo} — ${lugar(caso)}. ¿Usted también lo tiene? Confírmelo aquí: ${WEB}?caso=${caso.radicado}`;

/* La ruta: qué va a pasar, en orden, con plazos concretos. Es lo que
   convierte un reporte en algo que el ciudadano puede seguir. */
function rutaDeSolucion(caso, c){
  const faltan = Math.max(0, caso.umbral - (caso.confirmaciones||0));
  return '*Qué sigue*\n\n' + [
    ['Ahora', `Reenvíe el caso a sus vecinos. Faltan *${faltan} confirmaciones* para que escale.`],
    [`Al llegar a ${caso.umbral}`, `Entra ${aEnt(c.e)} con radicado. El tiempo previsto de atención es de *${c.sla}*.`],
    ['Si no responden', `A los *15 días hábiles* le preparamos un derecho de petición con los datos del caso y las confirmaciones de sus vecinos.`],
    ['Si el problema sigue', `El expediente queda público, con la fecha de cada confirmación: la prueba de que el daño existe y es de todo el barrio.`]
  ].map(([t,x],i) => `${i+1}. *${t}*\n${x}`).join('\n\n');
}

/* El mensaje de gas deja el reporte listo para radicar apenas haya dirección;
   el servidor lo llama cuando la emergencia trae la dirección en el primer
   mensaje, para no hacer una pregunta más en medio de una evacuación. */
export async function continuarPendiente(est, ctx){
  if (est.pendiente !== 'crear') return [];
  est.pendiente = null;
  return crear(est, ctx);
}
