/**
 * denuncIA — Edge Function: agente-chat
 * ------------------------------------
 * El modelo de IA del chat vive aquí, no en el navegador.
 *
 * Razón: una llave de API en el front es una llave pública. Cualquiera abre el
 * HTML, la copia y la gasta con su propia cuenta. Esta función es la única que
 * conoce la llave; el navegador solo le manda texto y recibe texto.
 *
 * Despliegue:
 *   supabase functions deploy agente-chat --no-verify-jwt
 *
 * Secretos que necesita:
 *   LLM_KEY        llave del proveedor del modelo
 *   LLM_MODEL      por ejemplo google/gemini-2.5-flash
 *   LLM_URL        opcional. Por defecto la API de OpenAI.
 *                  Sirve cualquier proveedor compatible con OpenAI.
 *   PROMPT_AGENTE  el contenido de prompt-agente-web.txt
 *   ORIGENES       opcional. Dominios permitidos separados por coma.
 */

const CORS_BASE = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/* Solo responde a los dominios que usted autorice. Sin esto, cualquier sitio
   puede usar su función — y su cuota — desde el navegador de sus visitantes. */
function cors(req: Request) {
  const permitidos = (Deno.env.get("ORIGENES") ?? "*").split(",").map((s) => s.trim());
  const origen = req.headers.get("origin") ?? "";
  const ok = permitidos.includes("*") || permitidos.includes(origen);
  return { ...CORS_BASE, "Access-Control-Allow-Origin": ok ? (origen || "*") : "null" };
}

const ESTADOS = [
  "inicio", "pedir_empresa", "pedir_dir", "confirmar_dir", "confirmar_empresa",
  "riesgo", "aviso_previo", "listo",
];
const CATEGORIAS = [
  "agua_dano", "agua_servicio", "energia_servicio", "semaforo", "bache",
  "alumbrado", "basuras", "anden", "arbol", "comunicaciones", "fuera_de_alcance",
];

/** Nunca confiamos en que el modelo devuelva exactamente lo pactado. */
function sanear(bruto: any, estadoPrevio: string) {
  const a = bruto?.analisis ?? {};
  const cat = CATEGORIAS.includes(a.categoria) ? a.categoria : null;
  return {
    respuesta: String(bruto?.respuesta ?? "").slice(0, 600).trim(),
    analisis: {
      categoria: cat,
      riesgo_vida: a.riesgo_vida === true,
      direccion: a.direccion ? String(a.direccion).slice(0, 120) : null,
      localidad: a.localidad ? String(a.localidad).slice(0, 60) : null,
      duracion: a.duracion ? String(a.duracion).slice(0, 40) : null,
      agravantes: Array.isArray(a.agravantes) ? a.agravantes.slice(0, 6).map(String) : [],
      requiere_confirmacion: a.requiere_confirmacion === true,
      motivo_confirmacion: a.motivo_confirmacion ? String(a.motivo_confirmacion).slice(0, 200) : null,
      pregunta_del_ciudadano: a.pregunta_del_ciudadano ? String(a.pregunta_del_ciudadano).slice(0, 200) : null,
      /* La empresa que presta el servicio es dato de reporte, no de adorno: a
         ella se le radica. Se pasa tal cual la nombró el ciudadano. */
      empresa_prestadora: a.empresa_prestadora ? String(a.empresa_prestadora).slice(0, 80) : null,
      // "¿ya le avisaron?" — decide si el caso es una primera solicitud o una omisión con fecha.
      reclamo_previo: a.reclamo_previo === "si" || a.reclamo_previo === "no" ? a.reclamo_previo : null,
      /* El caso solo se crea si hay categoría. Internet SÍ crea caso: quien
         responde es la empresa, no una entidad del Distrito, pero el reporte
         existe — es lo que convierte una queja suelta en una caída de zona. */
      listo_para_crear: a.listo_para_crear === true && !!cat && cat !== "fuera_de_alcance",
    },
    siguiente_estado: ESTADOS.includes(bruto?.siguiente_estado) ? bruto.siguiente_estado : estadoPrevio,
  };
}

Deno.serve(async (req) => {
  const CORS = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const responder = (c: unknown, status = 200) =>
    new Response(JSON.stringify(c), { status, headers: { ...CORS, "Content-Type": "application/json" } });

  try {
    const { mensajes = [], estado = "inicio", datos = {} } = await req.json();
    if (!Array.isArray(mensajes) || !mensajes.length) {
      return responder({ error: "sin_mensajes" }, 400);
    }

    const sistema = (Deno.env.get("PROMPT_AGENTE") ?? "")
      .replace("{{estado}}", estado)
      .replace("{{datos}}", JSON.stringify(datos));

    // Solo los últimos turnos: la conversación completa encarece y no aporta.
    const historia = mensajes.slice(-8).map((m: any) => ({
      role: m.rol === "usuario" ? "user" : "assistant",
      content: String(m.texto ?? "").slice(0, 1200),
    }));

    const ctrl = new AbortController();
    const corte = setTimeout(() => ctrl.abort(), 12000);

    const r = await fetch(
      Deno.env.get("LLM_URL") ?? "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${Deno.env.get("LLM_KEY")}`,
        },
        body: JSON.stringify({
          model: Deno.env.get("LLM_MODEL") ?? "gpt-4o-mini",
          temperature: 0.3,
          max_tokens: 500,
          response_format: { type: "json_object" },
          messages: [{ role: "system", content: sistema }, ...historia],
        }),
      },
    ).finally(() => clearTimeout(corte));

    if (!r.ok) {
      console.error("LLM", r.status, (await r.text()).slice(0, 300));
      return responder({ error: "modelo_no_disponible" }, 502);
    }

    const j = await r.json();
    let bruto: any;
    try {
      bruto = JSON.parse(j.choices?.[0]?.message?.content ?? "{}");
    } catch {
      // Algunos modelos envuelven el JSON en un bloque de código pese a pedirlo limpio.
      const t = String(j.choices?.[0]?.message?.content ?? "");
      const m = t.match(/\{[\s\S]*\}/);
      bruto = m ? JSON.parse(m[0]) : {};
    }

    const salida = sanear(bruto, estado);
    if (!salida.respuesta) return responder({ error: "respuesta_vacia" }, 502);

    return responder(salida);
  } catch (e) {
    const abortado = (e as Error)?.name === "AbortError";
    console.error("agente-chat:", e);
    // El front tiene un respaldo local: si esto falla, la conversación sigue.
    return responder({ error: abortado ? "tiempo_agotado" : "interno" }, 502);
  }
});
