/**
 * denuncIA — Edge Function: confirmar-caso
 * ---------------------------------------
 * Registra la confirmación de un vecino y aplica los límites antifraude que
 * el navegador NO puede aplicar por sí solo.
 *
 * ⚠️ SOBRE LA IP — léalo antes de subir el límite
 *
 * El navegador no puede ver su propia IP: solo el servidor la ve. Por eso este
 * control tiene que vivir aquí.
 *
 * Pero la IP es un MAL identificador en Colombia. Los operadores móviles usan
 * CGNAT: cientos o miles de usuarios salen a internet con la misma IP pública.
 * Y en una red de barrio, los vecinos de la misma cuadra suelen compartirla.
 *
 * Si bloqueáramos "una confirmación por IP", estaríamos bloqueando justo a
 * quienes queremos que confirmen: los vecinos del mismo sector.
 *
 * Por eso la IP se usa como LÍMITE DE RITMO, no como identidad:
 *   · la identidad la da la huella del dispositivo (una por caso);
 *   · la IP solo frena ráfagas anormales desde un mismo punto de salida.
 *
 * El tope está deliberadamente alto para no castigar a un edificio entero.
 *
 * Despliegue:  supabase functions deploy confirmar-caso --no-verify-jwt
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/* Un edificio entero tras la misma IP debe poder confirmar. Lo que se frena es
   el guion automatizado, no el vecindario. */
const MAX_POR_IP_HORA = 25;
const MAX_POR_IP_CASO = 8;

function ipDe(req: Request): string {
  const h = req.headers;
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
         h.get("cf-connecting-ip") || h.get("x-real-ip") || "desconocida";
}

/* La IP es un dato personal: se guarda hasheada, nunca en claro. */
async function hash(txt: string): Promise<string> {
  const sal = Deno.env.get("SAL_HASH") ?? "denuncia";
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sal + txt));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const json = (c: unknown, s = 200) =>
    new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

  try {
    const { radicado, huella } = await req.json();
    if (!radicado || !huella) return json({ error: "faltan_datos" }, 400);

    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: caso } = await db
      .from("casos").select("id, umbral, estado, entidad")
      .eq("radicado", radicado).maybeSingle();
    if (!caso) return json({ error: "caso_no_existe" }, 404);

    const ip_hash = await hash(ipDe(req));
    const haceUnaHora = new Date(Date.now() - 3600e3).toISOString();

    // Límite 1: ráfaga desde una misma salida a internet.
    const { count: enHora } = await db
      .from("confirmaciones").select("id", { count: "exact", head: true })
      .eq("ip_hash", ip_hash).gte("creado_en", haceUnaHora);
    if ((enHora ?? 0) >= MAX_POR_IP_HORA) {
      return json({ error: "demasiadas_confirmaciones", mensaje:
        "Se registraron muchas confirmaciones desde esta conexión en poco tiempo. Intente de nuevo más tarde." }, 429);
    }

    // Límite 2: el mismo caso, muchas veces, desde la misma salida.
    const { count: enCaso } = await db
      .from("confirmaciones").select("id", { count: "exact", head: true })
      .eq("ip_hash", ip_hash).eq("caso_id", caso.id);
    if ((enCaso ?? 0) >= MAX_POR_IP_CASO) {
      return json({ error: "limite_por_caso", mensaje:
        "Este caso ya recibió varias confirmaciones desde esta conexión." }, 429);
    }

    // Identidad real: una confirmación por dispositivo y caso.
    const { error } = await db.from("confirmaciones")
      .insert({ caso_id: caso.id, huella, ip_hash });
    if (error) {
      if (error.code === "23505") return json({ ya: true, mensaje: "Usted ya confirmó este caso." });
      throw error;
    }

    const { count: total } = await db
      .from("confirmaciones").select("id", { count: "exact", head: true })
      .eq("caso_id", caso.id);

    const escalo = (total ?? 0) >= caso.umbral && caso.estado === "validando";
    if (escalo) await db.from("casos").update({ estado: "escalado" }).eq("id", caso.id);

    return json({ ok: true, confirmaciones: total ?? 0, umbral: caso.umbral, escalo, entidad: caso.entidad });
  } catch (e) {
    console.error("confirmar-caso:", e);
    return json({ error: "interno", mensaje: "No pudimos registrar su confirmación. Intente otra vez." }, 500);
  }
});
