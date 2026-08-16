# denuncIA — el mismo chat, en WhatsApp

Lo que hoy pasa en el chat de la página pasa aquí en una conversación de
WhatsApp: las mismas preguntas, las mismas respuestas, el mismo caso en el
mismo mapa.

```
whatsapp/
  OpenWA/            la pasarela de WhatsApp (github.com/rmyndharis/OpenWA)
  bot/               el agente: la conversación de denuncIA
    src/agente.js        habla con la Edge Function agente-chat — el mismo modelo de la web
    src/motor.js         el respaldo determinista: catálogo, clasificador, prestadores, duplicados
    src/conversacion.js  la conversación, escrita para WhatsApp
    src/identidad.js     quién es cada número (el celular ya viene verificado)
    src/datos.js         Supabase, o archivo local si no hay credenciales
    src/openwa.js        cliente de la API de la pasarela
    src/servidor.js      recibe el webhook y responde
  docker-compose.yml
  configurar.mjs     crea la sesión, registra el webhook y empareja el teléfono
```

**Nada de esto toca `publicar/`.** El front sigue siendo un archivo que se abre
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
| `AGENTE_URL` | La URL de la Edge Function `agente-chat`, la misma de `index.html`. Con ella el bot piensa con el modelo; sin ella, con el motor local. |
| `WEBHOOK_SECRET` | Una cadena larga que usted invente. Firma las entregas. |
| `SUPABASE_URL` / `SUPABASE_ANON` | Los mismos dos valores de `publicar/index.html`. Con ellos, lo reportado por WhatsApp sale en el mapa. Vacíos = modo local. |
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

## Paso 3 — Empareje el teléfono con el QR

Con `OPENWA_API_KEY` ya puesta en `bot/.env`, reinicie el bot y corra el script:

```bash
docker compose restart bot
node configurar.mjs
```

Crea la sesión `denuncia`, registra el webhook contra el bot, arranca la sesión
y deja el código en dos archivos:

```bash
xdg-open qr.html     # ábralo en el navegador y déjelo abierto
```

Ahora, **en el teléfono del bot**: WhatsApp → *Ajustes* → *Dispositivos
vinculados* → *Vincular un dispositivo*, y apunte al QR de la pantalla.

> El QR de WhatsApp caduca en menos de un minuto. Por eso el script **se
> queda corriendo**: renueva `qr.png` cada vez que OpenWA lo cambia y la página
> `qr.html` se recarga sola cada 3 segundos. Escanee el que esté en pantalla,
> sin prisa. La terminal avisa `✔ Emparejado` cuando el teléfono queda
> vinculado, y ahí termina.

Si prefiere no usar cámara, `node configurar.mjs --numero 57XXXXXXXXXX`
entrega un código de 8 caracteres para escribir en el teléfono
(*Vincular con número de teléfono*).

### Cambiar el número vinculado

```bash
node configurar.mjs --desvincular            # desvincula y muestra el QR nuevo
node configurar.mjs --desvincular --numero 57XXXXXXXXXX   # …o por código
```

Arranca la sesión —desvincular es una operación de red y necesita el motor
vivo—, le pide a WhatsApp que quite el dispositivo, borra las credenciales y
empareja el número nuevo. Los casos ya creados no se tocan: viven en la base,
no en la sesión.

Si el script avisa que WhatsApp no confirmó la desvinculación, quite
**OpenWA** a mano en el teléfono viejo: *Ajustes → Dispositivos vinculados*.
Las conversaciones a medias se pierden en el cambio, porque viven en la memoria
del bot; las que estaban en curso vuelven a empezar con el saludo.

## Paso 4 — Pruébelo

Escríbale al número del bot desde otro teléfono:

> *No tengo agua hace 2 días en Kennedy y vivo con mi familia*

Contesta lo mismo que la web: entiende que es una falla del agua, **no pide
foto** —una ausencia de servicio no se puede fotografiar—, confirma la
localidad, pregunta por el riesgo y por si **ya le avisaron** a quien responde
—que es lo que convierte una primera solicitud en una omisión con fecha—, pide
su nombre para radicar, crea el caso con radicado y manda lo que sigue con los
plazos. Si configuró Supabase, ese caso ya está en el mapa.

Vale la pena probar también:

> *Huele a gas en el edificio, calle 45 con carrera 20*

Ahí no hay conversación: **primero la línea 164 y las instrucciones de salir**,
y el reporte entra escalado sin esperar confirmaciones de vecinos. Es la única
categoría que no negocia nada, y el bot no consulta ni al modelo para
responderla — 13 segundos de espera son 13 segundos de alguien adentro.

Y una tercera, que es donde se ve el flujo nuevo:

> *No tengo internet desde el lunes*

Internet y telefonía **sí abren caso**, aunque no haya entidad del Distrito
detrás: quien responde es la empresa. Por eso lo primero que pregunta es con
qué operador tiene el servicio —sin ese dato el plazo, la ventanilla y la
compensación no se pueden decir— y si contesta *"no sé"*, le dice dónde
encontrarlo en vez de seguir con un dato inventado.

---

## Cómo se mantiene la paridad con la web

La paridad es de **comportamiento**, no de texto. El bot hace las mismas
preguntas, en el mismo orden, con las mismas decisiones duras; la redacción
está escrita para WhatsApp, que se lee en la calle y con el pulgar.

**Piensan con la misma cabeza.** `bot/src/agente.js` llama a la *misma* Edge
Function `agente-chat` que usa `index.html`, con el mismo contrato
(`mensajes`, `estado`, `datos` → `respuesta`, `analisis`, `siguiente_estado`).
El bot no tiene llave del proveedor ni prompt propio: cambiar
`prompt-agente-web.txt` cambia las dos conversaciones a la vez.

**Y tienen el mismo respaldo.** Si la función no está configurada, tarda más de
13 segundos o falla, entra `bot/src/motor.js`, que es el clasificador
determinista de `index.html` (sujeto + ausencia/daño/calidad, prestadores,
antiduplicado, prioridad). El ciudadano no ve ningún error.

**El motor está duplicado a propósito.** El front es un solo archivo sin build
ni módulos, así que no hay de dónde importarlo. Si cambia un umbral, una
categoría o una regla en `index.html`, hay que cambiarla también aquí. Es el
único punto de mantenimiento doble y está cubierto por las pruebas:

```bash
cd bot && npm run prueba     # 23 pruebas, sin WhatsApp y sin Supabase
```

Cubren el camino con modelo (con un doble de la Edge Function), la caída del
modelo, el gas, internet, las basuras, el antiduplicado, el reporte de agua de
la demo y —contra una pasarela OpenWA de mentiras— los mensajes seguidos.

### Los mensajes seguidos

Nadie escribe un párrafo por WhatsApp. Escribe *"buenas"*, enter, *"hay un
hueco"*, enter, *"en la calle 80"*. Son tres entregas del webhook en dos
segundos, cada una por su propia conexión.

El bot atiende **un turno a la vez por chat** (una cola en `servidor.js`) y
espera `AGRUPAR_MS` antes de contestar. Con eso:

- Donde se espera que la persona **cuente** algo —`inicio`, `pedir_dir`,
  `pedir_empresa`— la ráfaga se lee **junta**, como la frase que es. Así
  "hay un hueco" + "en la calle 80" no produce un "no le entendí".
- Donde se espera que **conteste** —`confirmar_dir`, `riesgo`,
  `aviso_previo`— los mensajes se atienden **de a uno**: son dos respuestas a
  dos preguntas, y pegarlas se comería la segunda.

Y si la persona escribe algo que no es ni sí ni no, el bot **repregunta una
vez** con las opciones numeradas en vez de asumir. Cuando de plano no entiende
de qué se trata, no se disculpa dos veces: ofrece el menú de servicios y sigue
desde ahí.

### Lo mismo, dicho para WhatsApp

| Web | WhatsApp | Por qué |
|---|---|---|
| HTML (`<b>`, `<em>`) y viñetas | `*negrita*`, `_cursiva_`, mensajes cortos | Es lo que este canal sabe mostrar. |
| Botones de respuesta rápida | Opciones numeradas (`*1.*`, `*2.*`) | No hay botones; se acepta el número **y** el texto completo. |
| Botones "Compartir" y "Ver en el mapa" | Un mensaje suelto, listo para reenviar | En WhatsApp el enlace *es* el botón. |
| Tarjeta del caso | El radicado y el lugar dentro del mensaje | Una tarjeta no existe aquí; el radicado sí tiene que verse. |
| La conversación vive mientras la pestaña esté abierta | Se reinicia a los 30 minutos sin actividad (`TTL_CONVERSACION_MIN`) | Retomar una frase que el ciudadano ya olvidó es peor que volver a saludar. |

### La diferencia de fondo: la identidad

La web pide nombre **y celular**, y verifica el celular con un código: es lo
que convierte "50 clics" en "50 personas".

En WhatsApp el celular ya está verificado — el mensaje llega desde él y el
canal lo comprobó al vincularlo. Mandar un código sería pedirle a la persona
que demuestre algo que el sistema ya sabe. Así que el bot **solo pregunta el
nombre**, una vez, y en el mismo momento en que la web lo pide: cuando ya hay
algo que radicar, nunca en el primer mensaje. Queda guardado para las próximas
conversaciones (`data/usuarios.json`, con el teléfono hasheado) y se replica en
la tabla `usuarios` cuando hay Supabase.

Por lo mismo, la **huella** de las confirmaciones aquí es el número hasheado y
no un valor del navegador: un dispositivo se puede vaciar, un número no.

### Lo que el bot no hace todavía

- **Fotos, videos y notas de voz.** El bot dice qué evidencia corresponde, igual
  que la web, pero aún no recibe archivos: la web tampoco los sube (`Storage`
  sigue pendiente). Cuando exista el bucket, se toma el `media` del webhook.
- **Documentos.** El derecho de petición y la firma con cédula viven en la web;
  desde WhatsApp se llega a ellos por el enlace del caso.
- **Confirmar un caso ajeno por chat.** Se confirma abriendo el enlace. Lo que
  sí hace el bot es sumar la confirmación cuando alguien reporta un daño que ya
  estaba reportado — que es el caso frecuente.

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
