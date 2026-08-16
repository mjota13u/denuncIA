# denuncIA — Estructura del modelo de IA en el chat

| | |
|---|---|
| **Fecha** | 15 de agosto de 2026 |
| **Estado** | Estructura completa y probada. Falta pegar la llave y la URL |
| **Piezas** | `supabase/functions/agente-chat/index.ts` · `prompt-agente-web.txt` · el front ya conectado |

---

## 1. 🔴 Lo primero: la llave no puede ir en el front

Es la decisión que define toda la arquitectura, y la más fácil de equivocar.

Si pone la llave del modelo en `index.html`, **cualquiera puede abrir el archivo, leerla y gastarla con su propia cuenta.** No hay forma de ocultarla: el navegador tiene que poder leer el código para ejecutarlo. Minificarla, partirla en pedazos o esconderla en una variable no sirve de nada.

Por eso:

```
Navegador                Edge Function                 Modelo
(no tiene llave)  ────►  (la llave vive aquí)  ────►  (Gemini, GPT…)
   texto                  texto + prompt                 texto
```

El navegador manda texto y recibe texto. **Nunca ve la llave.**

---

## 2. La decisión de diseño: el modelo entiende, el front decide

Había dos caminos y escogí uno a propósito.

**El camino vistoso** era darle herramientas al modelo y dejar que él creara los casos. Más impresionante de contar, pero el radicado, la ubicación en el mapa y el umbral quedarían a merced de que el modelo se comporte. En una demo en vivo, eso es un riesgo que no vale la pena.

**El camino que implementé:** el modelo hace lo que hace bien —entender lenguaje real, con errores y jerga, y redactar una respuesta natural— y devuelve además un análisis estructurado. **El front decide cuándo crear el caso**, le asigna el radicado, lo ubica y aplica el umbral.

Resultado: la conversación se siente inteligente y las partes críticas siguen siendo deterministas.

```
Ciudadano escribe
      ↓
Edge Function → modelo → { respuesta, análisis, siguiente_estado }
      ↓
El front muestra la respuesta y, si el análisis dice que ya hay
categoría y ubicación, crea el caso y lo pinta en el mapa.
```

---

## 3. ⭐ El respaldo: la demo no se puede caer

**Si la función no está configurada, tarda más de 13 segundos o el proveedor falla, el chat sigue funcionando** con el clasificador local que ya está embebido en el HTML.

El ciudadano no ve ningún error. La conversación entiende un poco menos, pero el caso se crea igual, aparece en el mapa igual y genera el documento igual.

Está probado en los dos escenarios:

| Escenario | Resultado |
|---|---|
| Modelo respondiendo | Usa las respuestas del modelo, crea el caso |
| **Modelo caído (502)** | **Cambia al clasificador local sin avisar, crea el mismo caso** |

Un proveedor puede tener un mal minuto justo cuando usted esté grabando. Con esto, da igual.

---

## 4. Los archivos

| Archivo | Qué es |
|---|---|
| `supabase/functions/agente-chat/index.ts` | La función. Guarda la llave, llama al modelo, valida la respuesta |
| `web/prompt-agente-web.txt` | El prompt del sistema: personalidad, categorías, direcciones de Bogotá, reglas duras |
| `web/index.html` | Ya trae `pensar()` y `aplicarIA()`. Solo falta la URL |

---

## 5. Cómo activarlo

### Paso 1 — Despliegue la función

```bash
supabase functions deploy agente-chat --no-verify-jwt
```

O pídale a Lovable que la cree y pegue el contenido del archivo.

> `--no-verify-jwt` es necesario porque el navegador no manda un token de Supabase. La protección aquí es el control de orígenes (`ORIGENES`), no el JWT.

### Paso 2 — Cargue los secretos

| Secreto | Valor |
|---|---|
| `LLM_KEY` | La llave del proveedor |
| `LLM_MODEL` | `google/gemini-2.5-flash` u otro |
| `LLM_URL` | Opcional. Cualquier endpoint compatible con OpenAI |
| `PROMPT_AGENTE` | El contenido de `prompt-agente-web.txt` |
| `ORIGENES` | Sus dominios separados por coma. **Póngalo antes de publicar** |

### Paso 3 — Conecte el front

En `index.html`, cerca de la línea 235:

```js
const AGENTE_URL = 'https://xxxxx.supabase.co/functions/v1/agente-chat';
```

Recargue y listo. Si lo deja vacío, sigue el modo local.

---

## 6. Lo que la función ya cuida

**Valida todo lo que devuelve el modelo.** Categoría contra la lista cerrada, textos recortados, campos con valores por defecto. Si el modelo alucina una categoría inexistente, el caso no se crea con basura.

**No crea casos sin categoría.** `listo_para_crear` solo pasa si hay una categoría válida que no sea `comunicaciones` ni `fuera_de_alcance`.

**Corta a los 12 segundos.** Un modelo colgado no deja al ciudadano esperando: se corta y entra el respaldo.

**Rescata el JSON envuelto en bloques de código.** Varios modelos lo hacen aunque se les pida limpio.

**Manda solo los últimos 8 turnos.** La conversación completa encarece y no mejora la respuesta.

**Controla los orígenes.** Sin `ORIGENES`, cualquier sitio podría usar su función —y su cuota— desde el navegador de sus visitantes.

---

## 7. Cuánto cuesta

Una conversación completa son 3 o 4 llamadas, con prompt de sistema de unas 1.100 palabras y respuestas cortas.

Con un modelo rápido y económico, **el orden de magnitud es de centavos de dólar por cada cien reportes.** El prompt del sistema es lo que más pesa; por eso está escrito compacto y las respuestas están limitadas a 500 tokens.

⚠️ Confirmen el precio del modelo que elijan antes de abrirlo al público. Y pongan un límite de gasto en el proveedor: una función pública sin tope es una factura esperando a pasar.

---

## 8. Qué probar antes de darlo por bueno

1. **Los siete mensajes reales de `set-pruebas.json`.** Ninguno trae foto ni ubicación.
2. **El de agua sin foto**: el modelo **no** puede pedir una foto. Si la pide, corrija el prompt antes de seguir.
3. **La dirección contradictoria** (*"la carrera Cl. 131a"*): debe pedir confirmación, no escoger.
4. **La localidad imposible** (*"calle 2 en Usaquén"*): debe detectarla y preguntar.
5. **Apague la función a propósito** y confirme que la conversación sigue con el respaldo local.

La quinta es la que nadie hace y la que salva la demo.

---

## 9. Lo que sigue

| Qué | Por qué |
|---|---|
| Notas de voz | Grabar en el navegador y transcribir. Recupera el argumento de inclusión |
| Subir fotos | Al bucket de Supabase, con el difuminado de `sanitizar_imagen.py` |
| Límite por dispositivo | Una función pública sin tope se puede abusar |
| Guardar las conversaciones | Para ver dónde abandona la gente: la métrica de diseño más útil que van a tener |
