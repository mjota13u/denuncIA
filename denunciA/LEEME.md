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

**Ya funciona**: mapa con 84 casos en 20 localidades de Bogotá, filtros, chat que crea reportes y los pone en el mapa, y confirmación con contador.

> Mantenga `index.html` y la carpeta `vendor/` juntos. Si mueve solo el HTML, el mapa no carga.

Arranca en **modo local**: todo vive en ese navegador. Sirve para ver el producto y para grabar, pero el enlace no se puede compartir todavía.

## Paso 2 — Conéctelo para poder compartir

1. Cree un proyecto en [supabase.com](https://supabase.com) — gratis.
2. **SQL Editor → New query** → pegue todo `schema.sql` → **Run**. Crea las tablas, las reglas de acceso y 84 casos de prueba.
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

- **Mapa** de Bogotá en escala de grises. El color indica **urgencia**, no categoría: gris claro es baja, negro es alta, rojo es crítica. La categoría va en el icono.
- **Interrupciones de servicio como zona, no como punto.** Un corte de agua afecta un sector; dibujarlo como pin sería mentir sobre el dato.
- **Chat que entiende lenguaje real.** Clasifica en las nueve categorías, extrae dirección, localidad y duración, y crea el caso. Funciona **sin servidor de IA**: el clasificador está embebido.
- **Pide la evidencia que corresponde.** Foto para un hueco, video para un semáforo intermitente — la falla está en el parpadeo y una foto no la prueba —, y **nada** para "no tengo agua", porque no se puede fotografiar una ausencia.
- **Enlace por caso** (`?caso=DN-1020`) que abre la ficha directamente. Es lo que se reenvía al grupo de vecinos.
- **Confirmación** con contador, barra hacia el umbral y escalamiento automático. Un dispositivo confirma una sola vez.
- **Umbrales diferenciados por riesgo**: 5 para semáforo, fuga y árbol; 10 para hueco, alumbrado y servicios; 15 para andén y basuras.
- **Ruta legal según el régimen.** Agua y energía son servicios públicos domiciliarios: se reclama ante el prestador y vigila la Superservicios. Vías, andenes, semáforos, alumbrado y basuras son infraestructura: se pide a la entidad por derecho de petición. **Confundirlos manda al ciudadano a la entidad equivocada.**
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

El paso 3 es el que hay que narrar despacio. Es la diferencia entre este producto y un formulario.
