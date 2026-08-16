# denuncIA — el mismo chat, en WhatsApp

Lo que hoy pasa en el chat de la página pasa aquí en una conversación de
WhatsApp: las mismas preguntas, las mismas respuestas, el mismo caso en el
mismo mapa.

```
whatsapp/
  OpenWA/            la pasarela de WhatsApp (github.com/rmyndharis/OpenWA)
  bot/               el agente: la conversación de denuncIA
    src/motor.js         clasificador y extracción — copia literal de index.html
    src/conversacion.js  la máquina de estados del chat
    src/datos.js         Supabase, o archivo local si no hay credenciales
    src/openwa.js        cliente de la API de la pasarela
    src/servidor.js      recibe el webhook y responde
  docker-compose.yml
  configurar.mjs     crea la sesión, registra el webhook y empareja el teléfono
```

**Nada de esto toca `denunciA/`.** El front sigue siendo un archivo que se abre
con doble clic; el bot es un servicio aparte que escribe en la misma base.

---

## Paso 1 — Configure

```bash
cd whatsapp
cp bot/.env.example bot/.env
```

Abra `bot/.env` y llene:

| Variable | Qué poner |
|---|---|
| `WEBHOOK_SECRET` | Una cadena larga que usted invente. Firma las entregas. |
| `SUPABASE_URL` / `SUPABASE_ANON` | Los mismos dos valores de `denunciA/index.html`. Con ellos, lo reportado por WhatsApp sale en el mapa. Vacíos = modo local. |
| `URL_PUBLICA` | La URL de la web publicada. Es el enlace que el ciudadano reenvía a sus vecinos. |
| `OPENWA_API_KEY` | La llave de administrador que OpenWA escribe en `datos-openwa/.api-key` en su primer arranque. |
| `NUMERO_BOT` | Opcional. El número dedicado del bot, solo dígitos (`573001112233`). Si lo pone, el emparejamiento es por código y no por QR. |

## Paso 2 — Levante los dos contenedores

```bash
docker compose up -d --build
```

La primera vez compila OpenWA y tarda varios minutos. Al terminar, el panel
queda en <http://localhost:2785> (solo desde este equipo).

El motor es **whatsapp-web.js**, el que trae OpenWA por defecto: levanta un
Chromium por sesión dentro del contenedor. Por eso el contenedor tiene 2 GB y
2048 PIDs, y por eso el perfil del navegador se guarda en `datos-openwa/sessions`
— si esa carpeta se borra, hay que volver a emparejar.

## Paso 3 — Empareje el teléfono

Con `OPENWA_API_KEY` ya puesta en `bot/.env`, reinicie el bot y corra el script:

```bash
docker compose restart bot
node configurar.mjs --numero 573001112233   # el número dedicado del bot
```

El script crea la sesión `denuncia`, registra el webhook contra el bot, arranca
la sesión y devuelve un **código de 8 caracteres**. En ese teléfono:
**WhatsApp → Ajustes → Dispositivos vinculados → Vincular un dispositivo →
Vincular con número de teléfono**, y escriba el código.

Si prefiere el QR, corra `node configurar.mjs` sin argumentos: guarda la imagen
en `qr.png` para escanearla desde la misma pantalla.

> El código dura un par de minutos y el QR menos de uno. Si expira, vuelva a
> correr el script.

## Paso 4 — Pruébelo

Escríbale al número del bot desde otro teléfono:

> *No tengo agua hace 2 días en Kennedy y vivo con mi familia*

Contesta lo mismo que la web: entiende que es una falla del agua, **no pide
foto** —una ausencia de servicio no se puede fotografiar—, confirma la
localidad, pregunta por el riesgo, crea el caso con radicado y manda la ruta
con los plazos. Si configuró Supabase, ese caso ya está en el mapa.

---

## Cómo se mantiene la paridad con la web

`bot/src/motor.js` es una **copia literal** de las líneas 394-512 de
`denunciA/index.html`: el catálogo de categorías, las palabras clave, las
avenidas, el cálculo de prioridad. Se copió en vez de importarse porque el
front es un solo archivo sin build ni módulos, que se abre con doble clic.

**Si cambia una palabra clave, un umbral o una frase en `index.html`, hay que
cambiarla también aquí.** Es el único punto de mantenimiento doble, y está
cubierto por las pruebas:

```bash
cd bot && npm run prueba
```

Las cinco pruebas recorren la conversación completa sin WhatsApp y sin
Supabase, incluida la del video: agua en Kennedy, sin pedir foto.

### Lo que sí cambia respecto de la web

| Web | WhatsApp | Por qué |
|---|---|---|
| HTML (`<b>`, `<em>`) | `*negrita*`, `_cursiva_` | Es el formato de WhatsApp. |
| Botones de respuesta rápida | Opciones numeradas (`*1.*`, `*2.*`) | No hay botones; se acepta el número **y** el texto completo. |
| Botones "Compartir" y "Ver en el mapa" | Un mensaje suelto con el enlace `?caso=DN-…` | En WhatsApp el enlace *es* el botón: se reenvía tal cual al grupo de vecinos. |
| La conversación vive mientras la pestaña esté abierta | Se reinicia a los 30 minutos sin actividad (`TTL_CONVERSACION_MIN`) | Retomar una frase que el ciudadano ya olvidó es peor que volver a saludar. |

También hereda un defecto de `index.html`: `duracionDe()` prueba `dia`/`día`
antes que sus plurales, así que "2 días" se lee como "2 día". Se conservó a
propósito para que las dos conversaciones digan lo mismo; el día que se corrija,
hay que corregirlo en los dos archivos (mover `dias|días` antes de `dia|día`).

### Lo que el bot no hace todavía

- **Fotos y videos.** El bot avisa qué evidencia corresponde, igual que la web,
  pero aún no recibe archivos: la web tampoco los sube (`Storage` está pendiente
  en `denunciA/LEEME.md`). Cuando exista el bucket, se recibe el `media` del
  webhook y se sube ahí.
- **Confirmar por WhatsApp.** Hoy se confirma abriendo el enlace del caso en la
  web, que es donde vive el antifraude por huella de dispositivo.

---

## Operación

```bash
docker compose logs -f bot        # la conversación, mensaje por mensaje
docker compose logs -f openwa     # la pasarela y el estado de la sesión
curl localhost:2785/api/sessions -H "X-API-Key: $(cat datos-openwa/.api-key)"
```

El bot expone `/salud`, pero solo dentro de la red de compose:

```bash
docker compose exec bot node -e "fetch('http://localhost:3050/salud').then(r=>r.text()).then(console.log)"
```

**Sobre el número.** OpenWA no es la API oficial de Meta: usa un cliente
reconstruido y hay riesgo real de bloqueo de la cuenta. Use un número dedicado,
no el personal ni el de la entidad, y no lo use para enviar mensajes masivos.
