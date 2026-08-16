/* ════════════════════════════════════════════════════════════
   La conversación en WhatsApp.

   Sigue paso por paso la del chat de la web (publicar/index.html): el
   mismo agente de IA, el mismo respaldo local si el modelo no responde,
   las mismas preguntas y en el mismo orden — tipo de daño, empresa que
   presta, ubicación, riesgo, aviso previo — y las mismas decisiones
   duras: gas primero, antiduplicado antes de crear, y el radicado
   siempre del lado del sistema.

   Lo que NO se copia es la redacción. La web escribe para una hoja
   con negritas, viñetas y dos botones al pie; WhatsApp es un chat de
   una sola columna que se lee en la calle, con el pulgar. Aquí los
   mensajes son más cortos, las opciones van numeradas y el enlace
   va suelto para poder reenviarlo. La experiencia es la misma; el
   texto está escrito para este canal.
   ════════════════════════════════════════════════════════════ */
import { CAT, EMPRESAS, aEnt, clasificar, direccionDe, localidadDe, duracionDe,
         pareceUbicacion, prioridadDe, empresaDe, empresaDicha, puntoDe, distancia,
         duplicadoReciente, RADIO, norm, lugar, hace, bonito } from './motor.js';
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
  return (texto ? texto + '\n\n' : '') + opts.map((o,i) => `*${i+1}.* ${o}`).join('\n');
}

/* En WhatsApp no hay botones, así que se acepta el número igual que el texto. */
function resolver(est, texto){
  const t = (texto || '').trim();
  const n = /^([1-9])[.)]?$/.exec(t);
  if (n && est.sugerencias[Number(n[1])-1]) return est.sugerencias[Number(n[1])-1];
  return t;
}

/* Sí y no, como los dice la gente. Se distingue el "no entendí la pregunta"
   del "no": responder que no y no responder no son lo mismo, y tratarlos
   igual es lo que hace que un bot se sienta sordo. */
const SI = /^(s[ií]\b|sip|claro|obvio|correcto|exacto|as[ií] es|de una|dale|listo|ya|mucho|much[oa]s|bastante|hay peligro|s[ií] hay|afirmativo|ok\b|okay)/;
const NO = /^(no\b|nop|nunca|jam[aá]s|negativo|ninguno|ninguna|nada|todav[ií]a no|a[uú]n no|por ahora no|tranquil)/;
const es = (re, t) => re.test(norm(t).trim());

/* Saludar y agradecer no son reportes, pero tampoco son incomprensión: si a
   un "buenos días" el bot contesta "no le entendí", la conversación arranca
   con el pie izquierdo. */
const SALUDO   = /^(hola|holi|buenas|buenos? d[ií]as?|buenas tardes|buenas noches|qu[eé] tal|q tal|hey|alo|al[oó]|saludos|se[nñ]or\w*|buen d[ií]a)\b/;
const GRACIAS  = /^(gracias|muchas gracias|mil gracias|listo gracias|ok gracias|vale gracias|muy amable)\b/;
const DESPEDIDA= /^(chao|adi[oó]s|hasta luego|nos vemos|bye|eso es todo|nada m[aá]s|ya no|no gracias|no m[aá]s)\b/;

const EJEMPLOS = ['Hay un hueco enorme en la carrera 13 con 4','No tengo agua hace 2 días en Kennedy'];

/* El menú de rescate: los servicios como los nombra un ciudadano, no como los
   nombra el sistema. Cada uno lleva la pista con la que se vuelve a clasificar
   lo que la persona cuente después — así "no llega desde ayer", que por sí solo
   no dice nada, se entiende como una falla de agua. */
const MENU = [
  ['Agua',                  'problema con el agua'],
  ['Luz de la casa',        'no hay energia en la casa'],
  ['Gas',                   'problema con el gas'],
  ['Internet o telefonía',  'problema con el internet'],
  ['Basuras',               'hay basuras'],
  ['Hueco o vía en mal estado', 'hay un hueco en la via'],
  ['Alumbrado de la calle', 'el alumbrado de la calle esta apagado'],
  ['Semáforo',              'el semaforo'],
  ['Andén o árbol',         'el anden esta danado']
];

export function saludo(est){
  const historia = est.historia || [];
  Object.assign(est, estadoInicial());
  est.historia = historia.slice(-2);       // el modelo no necesita más contexto que eso
  return [msg(conOpciones(est,
    'Buenas. Soy denuncIA. Cuénteme qué daño quiere reportar, con sus propias palabras.',
    EJEMPLOS), 0)];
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

  /* Un guardado que falló se reintenta con cualquier mensaje: la persona ya
     contestó todo, no hay nada más que preguntarle. */
  if (est.paso === 'reintentar') return crear(est, ctx);

  /* GAS, ANTES QUE NADA — y antes que el modelo.
     El escape de gas es la única pregunta que no se puede permitir el lujo de
     esperar una respuesta de red: si el modelo tarda 13 segundos, son 13
     segundos de alguien parado adentro oliendo gas. Se detecta con el motor
     local, que es inmediato, y solo si estamos empezando el reporte. */
  if (arranque(est) && clasificar(texto) === 'gas_fuga')
    return emergenciaGas(est, texto);

  if (IA_ACTIVA){
    const r = await pensar(est.historia, est.paso, est.datos);
    if (r) return aplicarIA(est, r, texto, ctx);
    // si no respondió, seguimos por el camino local de aquí en adelante
  }
  return local(est, texto, ctx);
}

/* Los tres pasos en los que todavía no hay reporte empezado. */
const arranque = est => est.paso === 'inicio' || est.paso === 'elegir_tipo' || est.paso === 'detallar';

/* ── El modelo ────────────────────────────────────────────────
   Traduce lo que devolvió el agente a la conversación y al estado. La
   decisión de CREAR el caso la toma el bot, no el modelo: así el radicado,
   la ubicación en el mapa y el umbral siguen siendo deterministas. */
async function aplicarIA(est, r, texto, ctx){
  const a = r.analisis || {};
  est.datos = {
    ...est.datos,
    categoria: a.categoria || est.datos.categoria,
    descripcion: est.datos.descripcion || texto,
    direccion: a.direccion || est.datos.direccion,
    localidad: a.localidad || est.datos.localidad,
    duracion: a.duracion || est.datos.duracion,
    agravantes: a.agravantes?.length ? a.agravantes : est.datos.agravantes,
    empresa: a.empresa_prestadora || est.datos.empresa || empresaDicha(texto),
    /* "¿ya le avisaron?" también lo puede haber contado la persona sola. */
    reclamo_previo: a.reclamo_previo === 'si' ? true
                  : a.reclamo_previo === 'no' ? false : est.datos.reclamo_previo
  };

  est.historia.push({ rol:'asistente', texto:r.respuesta });
  est.paso = r.siguiente_estado || est.paso;

  const salida = [msg(r.respuesta, 350)];

  /* Emergencia: el modelo ya dio la instrucción de llamar. En un escape de gas,
     además, dejamos el radicado: la llamada y el reporte no se excluyen. */
  if (a.riesgo_vida){
    if (a.categoria === 'gas_fuga' && (est.datos.direccion || est.datos.localidad)){
      est.datos.riesgo = true;
      return salida.concat(await crear(est, ctx));
    }
    est.paso = 'inicio';
    return salida;
  }

  if (a.categoria === 'fuera_de_alcance'){
    est.paso = 'inicio';
    salida.push(msg(conOpciones(est, '', ['Reportar otro daño']), 300));
    return salida;
  }

  /* Sin saber con qué operador tiene el servicio, el reporte de internet no le
     sirve a nadie: el plazo, la ventanilla y la compensación dependen de eso. */
  if (a.categoria === 'comunicaciones' && !est.datos.empresa){
    est.paso = 'pedir_empresa';
    salida.push(msg(conOpciones(est, '¿Con qué empresa tiene el servicio?',
      EMPRESAS.comunicaciones.opciones), 400));
    return salida;
  }

  /* En WhatsApp no hay botones: donde la web pinta sugerencias, aquí van
     números. Sin esto la persona no sabe que puede contestar con uno. */
  if (est.paso === 'riesgo')
    salida[0].texto = conOpciones(est, r.respuesta, ['No, por ahora no','Sí, hay peligro']);
  else if (est.paso === 'aviso_previo')
    salida[0].texto = conOpciones(est, r.respuesta, ['No, todavía no','Sí, ya avisamos']);
  else if (est.paso === 'confirmar_empresa')
    salida[0].texto = conOpciones(est, r.respuesta, ['Sí, esa es','No sé cuál es']);
  else if (a.requiere_confirmacion && est.paso === 'confirmar_dir')
    salida[0].texto = conOpciones(est, r.respuesta, ['Sí, es correcta','No, es otra']);

  if (a.listo_para_crear) return salida.concat(await crear(est, ctx));
  return salida;
}

/* ── El respaldo local ────────────────────────────────────────
   Misma máquina de estados de la web, para cuando el modelo no está. */
async function local(est, texto, ctx){
  if (arranque(est)) return empezar(est, texto, ctx);

  if (est.paso === 'pedir_empresa'){
    /* Si no sabe con qué empresa tiene el servicio, no se sigue: mandar la
       solicitud a la empresa equivocada es peor que no mandarla. Se explica
       por qué hace falta y dónde encontrarlo. */
    if (/^(no s[eé]|no sabe|ni idea|no tengo idea|no me acuerdo|no recuerdo|ninguna)\b/.test(norm(texto).trim())){
      return [
        msg('No importa, es fácil de encontrar: *está en la factura, en el contrato o en el correo de cobro*. También aparece en el nombre de la red wifi o en el módem.', 400),
        msg(conOpciones(est, 'Lo necesito porque en su zona pueden prestar el servicio varias empresas y no queremos radicarle la solicitud a la que no es. ¿Cuál aparece?',
          EMPRESAS.comunicaciones.opciones), 450)
      ];
    }
    est.datos.empresa = empresaDicha(texto) || texto.trim();
    if (est.datos.categoria === 'comunicaciones') return seguirComunicaciones(est);
    return preguntarRiesgo(est);
  }

  if (est.paso === 'confirmar_dir'){
    if (es(SI, texto)) return seguirTrasUbicacion(est, ctx);
    /* "No, en realidad es la 68 con 26": la corrección viene en la misma
       frase. Pedirle la dirección otra vez sería no haberla leído. Tiene que
       traer una dirección o una localidad de verdad — un "no, es otra" pelado
       no lo es, y darlo por dirección mandaría la cuadrilla a la nada. */
    if (direccionDe(texto) || localidadDe(texto)){
      est.datos.direccion = direccionDe(texto) || texto.trim();
      est.datos.localidad = localidadDe(texto) || est.datos.localidad;
      return [msg(`Corregido: *${est.datos.direccion}*.`, 300)]
        .concat(await seguirTrasUbicacion(est, ctx));
    }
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
    return seguirTrasUbicacion(est, ctx);
  }

  /* En aseo el operador depende de la localidad y el esquema está cambiando:
     el sistema propone el que corresponde, pero no lo da por cierto. */
  if (est.paso === 'confirmar_empresa'){
    if (es(SI, texto))                 est.datos.empresa = est.datos.empresaSugerida;
    else if (empresaDicha(texto))      est.datos.empresa = empresaDicha(texto);
    else {
      est.datos.empresa = est.datos.empresaSugerida;
      return [msg('Lo dejo anotado como el operador que le corresponde a la zona. Antes de radicar, confírmelo en la factura.', 400)]
        .concat(preguntarRiesgo(est));
    }
    return preguntarRiesgo(est);
  }

  if (est.paso === 'riesgo'){
    const si = es(SI, texto), no = es(NO, texto);
    if (!si && !no) return repreguntar(est, 'riesgo',
      '¿Hay alguien en peligro ahora mismo por este daño?',
      ['No, por ahora no','Sí, hay peligro']);
    est.datos.riesgo = si;
    if (si) est.datos.descripcion += ' — Riesgo declarado: ' + texto.trim();
    return preguntarAvisoPrevio(est);
  }

  if (est.paso === 'aviso_previo'){
    const si = es(SI, texto), no = es(NO, texto);
    if (!si && !no) return repreguntar(est, 'aviso_previo',
      `¿Ya le avisaron ${aEnt(CAT[est.datos.categoria].e)} sobre esto?`,
      ['No, todavía no','Sí, ya avisamos']);
    est.datos.reclamo_previo = si;
    const salida = si
      ? [msg('Anotado. Que ya se haya avisado y no lo hayan resuelto es justamente lo que le da peso al caso.', 350)]
      : [];
    return salida.concat(await crear(est, ctx));
  }

  if (est.paso === 'listo'){
    /* Ya terminó un reporte y escribe otra cosa: empieza uno nuevo, pero sin
       repetirle el saludo completo. */
    const historia = est.historia;
    Object.assign(est, estadoInicial());
    est.historia = historia.slice(-2);
    return empezar(est, texto, ctx);
  }
  return saludo(est);
}

/* ── El arranque del reporte ──────────────────────────────────
   De un texto libre a una categoría. Aquí es donde un bot se gana o se pierde
   a la persona: cada "no le entendí" seguido es una razón para cerrar el chat
   y no volver. Por eso primero se descartan saludos y agradecimientos, y
   cuando de verdad no se entiende se ofrece un menú, no una disculpa. */
async function empezar(est, texto, ctx){
  const t = norm(texto).trim();

  if (est.paso === 'elegir_tipo'){
    const elegido = MENU.find(([etiqueta]) => norm(etiqueta) === t);
    if (elegido){
      est.paso = 'detallar';
      est.pista = elegido[1];
      est.sinEntender = 0;
      return [msg(`Listo, *${elegido[0].toLowerCase()}*. Cuénteme en una frase qué está pasando — por ejemplo desde cuándo y qué es lo que ve.`, 350)];
    }
  }

  /* Un saludo no es un reporte, pero tampoco es un malentendido. */
  if (SALUDO.test(t) && t.split(/\s+/).length <= 4 && !clasificar(texto))
    return [msg(conOpciones(est, 'Buenas. Cuénteme qué daño quiere reportar, con sus propias palabras.', EJEMPLOS), 300)];
  if (GRACIAS.test(t) || DESPEDIDA.test(t))
    return [msg(conOpciones(est, 'Con gusto. Aquí estoy cuando necesite reportar algo.', ['Reportar otro daño']), 300)];

  let cat = clasificar(texto);
  /* Ya dijo de qué servicio se trata: lo que cuenta ahora se lee con esa pista,
     así "no llega desde ayer" —que solo no dice nada— se entiende. */
  if (!cat && est.pista) cat = clasificar(est.pista + ' ' + texto) || clasificar(est.pista);
  if (!cat) return noEntendi(est);

  est.sinEntender = 0;
  est.datos = {
    categoria: cat, descripcion: texto,
    direccion: direccionDe(texto), localidad: localidadDe(texto),
    duracion: duracionDe(texto),
    empresa: empresaDicha(texto)
  };

  /* INTERNET Y TELEFONÍA. Sí se reporta —una caída de zona con cincuenta
     vecinos del mismo operador es la evidencia que una queja individual nunca
     consigue—, pero antes que nada hay que saber CON QUIÉN tiene el servicio:
     los plazos, la ventanilla y hasta la compensación dependen de eso. */
  if (cat === 'comunicaciones'){
    if (!est.datos.empresa){
      est.paso = 'pedir_empresa';
      return [
        msg('Internet y telefonía los presta un operador privado, no una entidad del Distrito. Igual le tomo el reporte: si varios vecinos del mismo operador reportan lo mismo, la falla deja de ser un caso aislado.', 450),
        msg(conOpciones(est, '¿Con qué empresa tiene el servicio?', EMPRESAS.comunicaciones.opciones), 400)
      ];
    }
    return seguirComunicaciones(est);
  }

  if (cat === 'gas_fuga') return emergenciaGas(est, texto);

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

/* Cuando no se entiende no se pide perdón dos veces: se ofrece el menú. */
function noEntendi(est){
  est.sinEntender = (est.sinEntender || 0) + 1;
  est.paso = 'elegir_tipo';
  const encabezado = est.sinEntender === 1
    ? 'No alcancé a entender de qué se trata. ¿Con cuál de estos tiene el problema? Responda con el número.'
    : 'Sigo sin entenderlo, y prefiero preguntarle antes que radicar algo equivocado. Escríbame el número de la opción que más se acerque.';
  return [msg(conOpciones(est, encabezado, MENU.map(([etiqueta]) => etiqueta)), 400)];
}

/* Una pregunta contestada con algo que no es sí ni no: se repite una vez,
   más corta y con las opciones. A la segunda se sigue, para no dejar a la
   persona atrapada en un bucle. */
function repreguntar(est, paso, pregunta, opciones){
  const n = (est.reintentos = { ...(est.reintentos||{}), [paso]: (est.reintentos?.[paso] || 0) + 1 })[paso];
  est.paso = paso;
  if (n >= 2)
    return [msg(conOpciones(est, 'Para seguir necesito una de estas dos. Responda con el número.', opciones), 350)];
  return [msg(conOpciones(est, `Perdone, no me quedó claro. ${pregunta}`, opciones), 350)];
}

/* ── Internet ─────────────────────────────────────────────────
   Confirmada la empresa, el reporte sigue el camino normal: falta la
   ubicación, porque una caída se agrupa por zona. */
function seguirComunicaciones(est){
  const d = est.datos;
  const salida = [msg(`Anotado: el servicio es de *${d.empresa}*.`, 400)];
  if (d.direccion || d.localidad){
    est.paso = 'confirmar_dir';
    const l = d.direccion || bonito(d.localidad);
    salida.push(msg(conOpciones(est, `Y la falla es en *${l}*. ¿Es correcto?`,
      ['Sí, es correcta','No, es otra']), 350));
    return salida;
  }
  est.paso = 'pedir_dir';
  salida.push(msg('¿En qué barrio o localidad está fallando?', 350));
  return salida;
}

/* Qué sigue cuando ya hay ubicación. La pregunta de riesgo tiene sentido en un
   hueco o un árbol; en un escape de gas ya está respondida, y a quien se quedó
   sin internet preguntarle si hay alguien en peligro suena a burla. */
async function seguirTrasUbicacion(est, ctx){
  const cat = est.datos.categoria;
  if (cat === 'gas_fuga' || cat === 'comunicaciones') return crear(est, ctx);

  if (cat === 'basuras' && !est.datos.empresa){
    const e = empresaDe('basuras', est.datos.localidad);
    if (e){
      est.datos.empresaSugerida = e.nombre;
      est.paso = 'confirmar_empresa';
      return [msg(conOpciones(est,
        `Según el esquema de aseo de la ciudad, en ${bonito(est.datos.localidad)} el operador es *${e.nombre}*. ¿Es esa la empresa que aparece en su factura o en el camión?`,
        ['Sí, esa es','No sé cuál es']), 450)];
    }
  }
  return preguntarRiesgo(est);
}

/* La pregunta que más cambia la prioridad y que ningún formulario hace: si hay
   alguien en peligro ahora mismo. */
function preguntarRiesgo(est){
  est.paso = 'riesgo';
  return [msg(conOpciones(est, '¿Este daño está poniendo en peligro a alguien en este momento?',
    ['No, por ahora no','Sí, hay peligro']), 450)];
}

/* Si ya se le avisó a quien responde, el caso cambia de naturaleza: deja de ser
   una primera solicitud y pasa a ser una omisión con fecha. Es el dato que
   sostiene el paso a la acción popular, y ningún formulario lo pregunta. */
function preguntarAvisoPrevio(est){
  est.paso = 'aviso_previo';
  return [msg(conOpciones(est,
    `Última cosa. ¿Usted o algún vecino ya le avisó ${aEnt(CAT[est.datos.categoria].e)} sobre esto?`,
    ['No, todavía no','Sí, ya avisamos']), 450)];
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
  est.sinEntender = 0;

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

/* ── Internet: qué puede hacer hoy ────────────────────────────
   Va DESPUÉS de crear el caso: primero la constancia, después la ruta. La
   orientación dice el nombre de su empresa, que es lo que la vuelve útil. */
function asesoriaComunicaciones(est, caso){
  const e = (caso && caso.prestador) || est.datos.empresa || 'su operador';
  return [
    msg(`*Ponga la reclamación ante ${e}* y guarde el número de radicado: sin él no empieza a correr ningún plazo.\n\nTienen *15 días hábiles* para responderle. Si no responden, la petición se entiende resuelta a su favor.\n\n_Si la falla lleva más de 2,5 horas en el mes, le corresponde una compensación automática en la factura: no tiene que pedirla._`, 650),
    msg(`Si ${e} no le responde o le niega la reclamación, la queja va ante la *Superintendencia de Industria y Comercio*, que es quien vigila a los operadores.\n\n_Esto es orientación general y no reemplaza la asesoría de un abogado._`, 450)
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
    categoria:d.categoria, familia:c.f,
    /* En internet la entidad que responde ES la empresa: no hay una entidad
       distrital detrás a la cual escalar. */
    entidad: d.categoria === 'comunicaciones' ? (emp ? emp.nombre : 'su operador') : c.e,
    prestador: emp ? emp.nombre : null,
    reclamo_previo: Boolean(d.reclamo_previo),
    titulo:c.n,
    descripcion:d.descripcion,
    /* Una dirección con números se respeta tal cual; un nombre suelto —"suba",
       "kennedy"— se escribe como nombre propio y, si es una falla de zona, se
       nombra como sector: es lo que va a salir impreso en el documento. */
    direccion: d.direccion
      ? (/\d/.test(d.direccion) ? d.direccion : (serv ? 'Sector ' : '') + bonito(d.direccion))
      : (serv ? 'Sector ' + bonito(d.localidad || 'Bogotá') : 'Ubicación por confirmar'),
    localidad: bonito(d.localidad || 'Bogotá'),
    lat, lng, radio_zona: serv ? 600 : null,
    /* El escape de gas entra escalado de una vez: nadie tiene que salir a
       preguntarle al vecino si él también huele gas. */
    evidencia_requerida:c.ev, estado: d.categoria === 'gas_fuga' ? 'escalado' : 'validando',
    prioridad_score:p.score, prioridad_nivel:p.nivel,
    umbral:c.u, duracion_declarada:d.duracion,
    creado_en:new Date().toISOString()
  });

  if (!nuevo){
    est.paso = 'reintentar';   // se queda a un paso de crear, sin volver a preguntar nada
    return [msg('Tuve un problema guardando el reporte. ¿Lo intentamos otra vez? Escríbame cualquier cosa y lo vuelvo a enviar.', 600)];
  }

  est.paso = 'listo';

  if (d.categoria === 'gas_fuga'){
    return [
      msg(`*Reporte ${nuevo.radicado} radicado y escalado ${aEnt(c.e)}.*\n${lugar(nuevo)}\nResponde: *${nuevo.prestador || 'Vanti S.A. E.S.P.'}*\n\nEste caso *no espera confirmaciones de vecinos*: un escape de gas entra de una vez.`, 600),
      msg('Si el olor es fuerte o hay más de una vivienda afectada, avísele a sus vecinos que salgan. *El reporte no reemplaza la llamada al 164.*', 500),
      msg(conOpciones(est, '', ['Reportar otro daño']), 300)
    ];
  }

  const cerca = casos.filter(x =>
    distancia([lat,lng],[x.lat,x.lng]) <= (RADIO[d.categoria] || 150)).length;

  let m = `*Reporte ${nuevo.radicado} creado.*\n${lugar(nuevo)}\n`;
  m += d.categoria === 'comunicaciones'
    ? `Responde *${nuevo.prestador || 'su operador'}*, que es quien presta el servicio.`
    : `Va para ${c.e}` + (nuevo.prestador ? `, y responde *${nuevo.prestador}*.` : '.');
  if (cerca) m += cerca === 1
    ? `\n\n_Hay otro reporte parecido cerca. Su caso lo respalda._`
    : `\n\n_Hay ${cerca} reportes parecidos cerca. Su caso los respalda._`;
  /* A una entidad del Distrito el caso ESCALA; a un operador privado no hay a
     quién escalarlo — lo que hace la diferencia es el número de afectados. */
  m += d.categoria === 'comunicaciones'
    ? `\n\nCon *${c.u} confirmaciones* de vecinos del mismo operador, la falla deja de ser un caso aislado y pasa a ser una caída de zona documentada.`
    : `\n\nCon *${c.u} confirmaciones* entra automáticamente ${aEnt(c.e)}, con radicado y tiempo de respuesta.`;

  const salida = [msg(m, 700)];

  /* En la web esto son dos botones — "Compartir" y "Ver en el mapa". En
     WhatsApp el enlace ES el botón: este mensaje se reenvía tal cual. */
  if (WEB){
    salida.push(msg(compartible(nuevo), 450));
    salida.push(msg('☝ Reenvíe ese mensaje a su grupo de vecinos. Cada uno que confirme acerca el caso al umbral.', 300));
  }

  /* En internet la ruta no es escalar a una entidad: es la reclamación ante el
     operador y, si no responde, la SIC. */
  if (d.categoria === 'comunicaciones') salida.push(...asesoriaComunicaciones(est, nuevo));
  else salida.push(msg(rutaDeSolucion(nuevo, c), 700));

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
