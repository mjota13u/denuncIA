# denuncIA — Front del MVP

Tres archivos y funciona. No hay build, ni npm, ni compilación.

```
web/
  index.html      la aplicación completa
  schema.sql      la base de datos
  vendor/         Leaflet incluido, para no depender del wifi
```

---

## Paso 1 — Ábralo ahora mismo

Abra `index.html` en el navegador **haciendo doble clic**. No necesita servidor.

**Ya funciona**: mapa con 98 casos en 20 localidades de Bogotá, filtro por localidad y por categoría, chat que crea reportes y los pone en el mapa, confirmación con contador, historial de reincidencia y los cuatro documentos jurídicos.

> Mantenga `index.html` y la carpeta `vendor/` juntos. Si mueve solo el HTML, el mapa no carga.

Arranca en **modo local**: todo vive en ese navegador. Sirve para ver el producto y para grabar, pero el enlace no se puede compartir todavía.

## Paso 2 — Conéctelo para poder compartir

1. Cree un proyecto en [supabase.com](https://supabase.com) — gratis.
2. **SQL Editor → New query** → pegue todo `schema.sql` → **Run**. Crea las tablas, las reglas de acceso y 98 casos de prueba (diez de ellos históricos, para que la reincidencia se pueda demostrar).
3. **Project Settings → API** → copie *Project URL* y la llave *anon public*.
4. En `index.html`, línea 230 aproximadamente:

```js
const SUPABASE_URL  = 'https://xxxxx.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOi...';
```

Recargue. El aviso de "modo local" desaparece y **ya todos ven lo mismo**.

> La llave *anon* es pública por diseño: va en el navegador de cualquiera. Lo que protege los datos son las reglas del `schema.sql` — cualquiera puede leer y crear, nadie puede editar ni borrar. **No use nunca la llave `service_role` aquí.**

## Paso 3 — Publíquelo

Arrastre la carpeta `web/` a [app.netlify.com/drop](https://app.netlify.com/drop). Sale una URL pública en unos segundos. Eso es todo.

---

## Qué hace hoy

- **Filtro por localidad.** Un selector al lado de los chips, con el número de casos de cada localidad. Se combina con la categoría y con los indicadores; el mapa se encuadra solo sobre lo que queda. La lista sale de los casos, no de una lista fija: si mañana entra un reporte de una localidad nueva, aparece sola.
- **Historial del punto — la reincidencia.** Cuando el mismo daño ya se había reportado en el mismo sitio en los últimos doce meses, la ficha muestra la línea de tiempo: fecha, radicado, confirmaciones y qué pasó con cada reporte. *"3 reportes en 10 meses, 2 se dieron por resueltos y el daño volvió."* En el mapa, esos puntos llevan un anillo amarillo, y hay un indicador nuevo, **Reincidentes**, que los aísla. Un hueco que reaparece tres veces no es un hueco: es una intervención que no corrigió la causa — y eso es lo que se le pregunta a la entidad, con número de contrato.
- **Quién responde por la zona — contratos de SECOP.** Cuando un caso es reincidente, denuncIA consulta en vivo el conjunto abierto de contratos del SECOP II (`jbjy-vk9h` de datos.gov.co) y muestra los contratos que la entidad tiene publicados para ese tipo de daño en Bogotá: referencia, contratista, valor, vigencia, supervisor y enlace al contrato. **Si no hay conexión no inventa nada**: dice que no pudo consultar. Un nombre de contratista inventado dentro de un documento legal es un problema, no una ayuda.
- **¿Es viable exigir responsabilidad?** El sistema evalúa el caso —cuántas veces se dio por resuelto y volvió, en cuántos meses— y responde en lenguaje claro: qué es una garantía de estabilidad y calidad, qué hace un supervisor o interventor, qué puede pedirle a la entidad sin acusar a nadie, y cuándo el asunto también le compete a la Contraloría de Bogotá por daño al patrimonio público. Las peticiones correspondientes entran solas en el derecho de petición y en la acción popular. En gas y energía advierte lo contrario: no hay contrato público que consultar, porque el prestador es privado y quien sanciona es la Superservicios.
- **Cada evento del historial se abre.** Los reportes anteriores del mismo punto son enlaces: se toca uno y se abre su ficha completa, con su fecha, su estado y sus confirmaciones. La línea de tiempo deja de ser una afirmación y pasa a ser verificable.
- **Registro de confirmaciones con hora.** Cada caso muestra quién confirmó y a qué hora — *Vecino 03, 14 ago. 2026, 7:42 p. m.* —, y ese registro se anexa a los documentos. No se guardan nombres, cédulas ni teléfonos: cada línea es un dispositivo distinto. Lo que prueba el caso es la hora, no la identidad. Con base de datos son las horas reales de la tabla `confirmaciones`; en modo local se reconstruyen del radicado de forma determinista y se dice que están reconstruidas.
- **Orientación jurídica con cuatro mecanismos.** El sistema ya no ofrece un solo documento: analiza los hechos y propone el que corresponde — **derecho de petición** (o reclamación ante el prestador, si es agua, energía o gas), **acción popular**, **acción de tutela**, o **tutela y acción popular a la vez** cuando hay afectación colectiva y además una afectación individual grave. Nunca concluye de forma tajante: dice *"por lo que está documentado aquí, esto apunta a…"* y explica por qué en lenguaje de persona.
- **Los cuatro borradores se generan completos**, con los hechos del caso, las confirmaciones fechadas, la reincidencia como prueba y el fundamento normativo. La acción popular incluye el **requisito de procedibilidad del artículo 144 del CPACA** — haberle pedido antes a la entidad que actúe — que denuncIA cumple sin que el ciudadano tenga que saber que existía.
- **Gas.** Dos categorías nuevas: **escape de gas** y **falla del suministro**. El escape es la única categoría que no espera a nadie: umbral 1, entra escalado desde el primer reporte, nunca se le pide una foto, y antes que cualquier pregunta el chat da la instrucción de seguridad — línea **164** de Vanti, 123 si hay riesgo, no encender ni apagar nada, cerrar la llave si se puede, ventilar y salir. Ante la duda entre escape y falla de suministro, el clasificador escoge escape: equivocarse hacia el lado seguro cuesta un mensaje.
- **Indicadores pulsables.** Tocar *Escalados*, *Confirmaciones*, *Prioridad crítica* o *Reincidentes* filtra el mapa y la lista, y el mapa se ajusta a lo que queda. Se combinan con los demás filtros; tocar de nuevo lo quita.
- **Mapa** de Bogotá en escala de grises. El color indica **urgencia**, no categoría: gris claro es baja, negro es alta, rojo es crítica. La categoría va en el icono.
- **Interrupciones de servicio como zona, no como punto.** Un corte de agua afecta un sector; dibujarlo como pin sería mentir sobre el dato.
- **Chat que entiende lenguaje real.** Clasifica en las once categorías, extrae dirección, localidad y duración —también escrita en letras: *"llevo tres semanas"*—, y crea el caso. Funciona **sin servidor de IA**: el clasificador está embebido.
- **Pide la evidencia que corresponde.** Foto para un hueco, video para un semáforo intermitente — la falla está en el parpadeo y una foto no la prueba —, y **nada** para "no tengo agua" ni para un escape de gas.
- **Enlace por caso** (`?caso=DN-1020`) que abre la ficha directamente. Es lo que se reenvía al grupo de vecinos.
- **Confirmación** con contador, barra hacia el umbral y escalamiento automático. Un dispositivo confirma una sola vez.
- **Antiduplicado inteligente.** Si alguien reporta el mismo daño, en el mismo punto, el mismo día, el sistema **no crea un caso nuevo: le suma la confirmación al que ya existe.** Es la tesis del producto funcionando — 50 reportes se vuelven un caso con 50 firmas.
- **La misma dirección cae siempre en el mismo punto del mapa**, para que el antiduplicado y el historial puedan reconocerla.
- **Umbral de 20 confirmaciones** para todas las categorías. La única excepción es el escape de gas, con umbral 1.
- **Ruta legal según el régimen.** Agua, energía y gas son servicios públicos domiciliarios: se reclama ante el prestador y vigila la Superservicios. Vías, andenes, semáforos, alumbrado y basuras son infraestructura: se pide a la entidad por derecho de petición. **Confundirlos manda al ciudadano a la entidad equivocada.**
- **Documento listo al llegar al umbral**, con la fecha exacta de vencimiento calculada en días hábiles y los festivos colombianos. Se puede copiar, descargar o imprimir.

## Lo que falta

| Qué | Dónde |
|---|---|
| Subir fotos | Storage de Supabase; el bucket está en el `schema.sql` |
| Clasificador con modelo real | Reemplazar `clasificar()` por una llamada a la Edge Function |
| Expediente con SECOP | Página aparte |
| Panel de la entidad | Página aparte |

---

## Para grabar el video

1. Abra el mapa. Se ve lleno desde el primer segundo — por eso van los 20 casos sembrados.
2. Toque **Reportar** y escriba con lenguaje real, con errores incluidos:
   *"No tengo agua hace 2 días en Kennedy y vivo con mi familia"*.
3. Señale que **no le pidió una foto**, y por qué. Ese es el momento que demuestra que el sistema entiende el problema y no solo lo clasifica.
4. **Ver en el mapa** → el caso nuevo aparece entre los demás.
5. **Compartir** → abra ese enlace en otra ventana y confirme. El contador sube.
6. Repita hasta cruzar el umbral y muestre el escalamiento.
7. Abra **DN-1011** (hueco frente al colegio, Santa Fe). Tres reportes en once meses, dos cerrados como resueltos. Abra uno de los eventos anteriores para mostrar que es verificable, despliegue *Quién confirmó y a qué hora*, y baje hasta los contratos de la UMV en SECOP y la evaluación de responsabilidad.
8. Abra **DN-1048** (Sector Kennedy, sin agua). Ahí está el caso completo: cuatro reportes en diez meses, tres cerrados como resueltos, y el sistema proponiendo **acción popular más tutela** porque hay un adulto mayor enfermo en el sector. Muestre el borrador de la acción popular: la reincidencia entra como prueba.
9. Escriba *"huele a gas en el conjunto de la calle 138 con 91"*. El chat da la instrucción de seguridad antes de preguntar nada y el caso entra escalado sin esperar vecinos.

El paso 3 es el que hay que narrar despacio. Es la diferencia entre este producto y un formulario. El paso 7 es el que convence a un abogado: es el único momento en que un ciudadano ve, en la misma pantalla, el daño que le duele y el contrato que debía evitarlo.
