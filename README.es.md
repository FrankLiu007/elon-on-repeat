# Elon on Repeat

[中文](README.cn.md) · [English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **Español**

> Un reproductor dedicado a la escucha intensiva frase por frase. Los discursos públicos de Elon Musk se cortan frase a frase y se acompañan de subtítulos multilingües (zh / fr / de / ru / es): bucle infinito de una frase, reproducción continua, velocidad variable sin cambiar el tono y modo de escucha a ciegas.
>
> El material y el reproductor se ejecutan en local: sin cuenta y sin backend.

En una frase: **el discurso se corta en frases; por defecto el reproductor se queda en la misma frase y la repite, hasta entender cada palabra antes de pasar a la siguiente.**

> Este proyecto no está afiliado a Elon Musk ni a ninguna de sus empresas. El material procede de discursos públicos; los subtítulos los recopila [Elon Musk Archive](https://elonmuskarchive.org) y son solo para estudio personal. No redistribuyas el audio ni los subtítulos.

> **Fuente de reproducción:** por defecto usa el **reproductor incrustado de YouTube** (iframe) — no se descarga audio, el vídeo original de YouTube se reproduce dentro de la página y las marcas de tiempo por frase siguen funcionando. El audio `.opus` local sigue disponible (cuando existe el archivo) y tiene prioridad si está presente.

---

## Por qué Elon

Elon es mi héroe: esa es la razón honesta de que exista este reproductor.

Y aprender inglés, como aprender cualquier cosa, se reduce a dos pasos: **elegir primero un contenido que de verdad ames y luego repetirlo hasta el extremo.** Un material aburrido no aguanta la segunda semana, por buena que sea la técnica; y sin repetición no se queda nada. Por eso el material se elige primero por cariño: discursos que de todos modos querrías entender palabra por palabra. El reproductor solo hace lo único que importa: abaratar la repetición extrema.

## Por qué «bucle en una frase»

El problema de los discursos largos: tras una sola pasada no recuerdas nada, y al rebobinar nunca caes en el punto correcto.

Por eso este reproductor corta el audio en frases y, por defecto, **se queda en la misma frase y la repite** — solo avanzas manualmente cuando has captado cada palabra. El subtítulo muestra únicamente la frase actual, para que una página entera de texto no te quite la atención.

## Fuente de audio: audio local / YouTube incrustado

El reproductor admite dos fuentes de audio, **elegidas por material**, y la elección se recuerda (sobrevive a recargas y reinicios). La insignia de arriba es el botón de cambio: un clic alterna entre ambas.

| Caso | La insignia muestra | ¿Se puede cambiar? | Velocidades |
| --- | --- | --- | --- |
| `.opus` local + id de YouTube | «Audio local» / «YouTube incrustado» | Sí, con la insignia | Local 0.5 / 0.65 / 0.75 / 1 / 1.25; YouTube 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| Solo id de YouTube | «YouTube incrustado» | No | 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| Solo `.opus` local | «Audio local» | No | 0.5 / 0.65 / 0.75 / 1 / 1.25 |
| Ninguno | «Sin fuente de audio» | No | — solo subtítulos |

Las velocidades difieren porque **el reproductor de YouTube solo acepta un conjunto fijo de valores** — `setPlaybackRate(0.65)` lo devuelve el propio reproductor a 0.5 o 0.75. El audio local usa el `playbackRate` nativo, así que los pasos finos como 0.65 solo están disponibles en local.

### Cómo elegir entre las dos

- **Audio local** — totalmente sin conexión, sin anuncios, pasos de velocidad más finos. Inconveniente: ocupa disco.
- **YouTube incrustado** — no ocupa disco, siempre la mejor calidad. Inconvenientes: requiere red, tiene anuncios, menos pasos de velocidad.

### El coste de cada uno

**YouTube incrustado:**

- **Hay que poder acceder a `youtube.com`** — si un cortafuegos o una extensión lo bloquea, el reproductor incrustado no carga (la página muestra un aviso).
- **Trae los anuncios de YouTube** — durante un anuncio `getCurrentTime()` no avanza, así que el bucle de frase espera a que termine.
- **Los vídeos que no permiten incrustación no se reproducen** — algunas entradas devuelven el código 101/150.

**Audio local:**

- **Hay que descargarlo antes** — ver la sección «Descargar el audio» más abajo.
- **Ocupa disco** — unos 2,2 GB en total.

**La pista puede ser más corta que la fuente:**

En algunas grabaciones el vídeo de YouTube es unas decenas de segundos más corto que la versión usada para alinear las marcas de tiempo en el sitio de origen (se recortó la introducción, etc.). En ese caso el script de descarga anota un coeficiente de corrección (`timeScale`) y **ambas fuentes escalan el eje temporal con él** — al fin y al cabo lo corto es la versión de YouTube, y el audio local proviene de esa misma versión. En la gran mayoría de las grabaciones ambas coinciden (desviación por debajo del 0,1 %) y no se aplica ningún coeficiente.

---

## Descargar el audio

El audio no es obligatorio — por defecto la reproducción usa YouTube incrustado. Pero una vez descargado en local puedes escuchar totalmente sin conexión, con pasos de velocidad más finos y sin anuncios.

### Un solo comando

```bash
npm run audio
```

Obtiene el audio de todos los materiales aún no descargados, lo transcodifica al formato de reproducción y lo guarda en `public/data/<id>.opus`.

### Dependencias

- **`ffmpeg`** — instálalo tú mismo y ponlo en el `PATH` (en Windows, `choco install ffmpeg`).
- **`yt-dlp`** — se descarga automáticamente en `.cache/bin/` en la primera ejecución, no hay que hacer nada.
- **Red** — hay que poder acceder a `youtube.com`.

### Parámetros

```bash
npm run audio -- --limit=5          # solo 5 grabaciones para probar
npm run audio -- --id=xxx           # una grabación concreta
npm run audio -- --concurrency=2    # tareas en paralelo (por defecto 3)
npm run audio -- --delay=2000       # pausa entre tareas (ms)
npm run audio -- --force            # vuelve a descargar incluso lo existente
npm run audio -- --redo=failed      # solo reintenta los fallos anteriores
```

### Descarga reanudable

El progreso se escribe en `.cache/audio-state.json`. Si se interrumpe, vuelve a lanzar `npm run audio` y se saltará lo ya descargado.

### Formato de salida

```
public/data/<id>.opus               # mono 48kHz Opus 24kbps
```

Las 245 grabaciones / 219 horas ocupan unos **2,2 GB** en disco. La descarga usa la pista original (unos 9,5 GB), que se queda en `.cache/audio-work/` y **no se borra** — se conserva para poder revisar y para evitar `EBUSY` al borrar archivos en Windows. Puedes eliminar ese directorio entero cuando no lo necesites.

Al terminar, el script reescribe los campos `audio` / `audioBytes` de cada `<id>.json` y sincroniza `index.json`, para que el reproductor sepa que existe audio local y la lista muestre el tamaño.

### ¿Ya no quieres el audio?

Basta con borrar `public/data/*.opus`; la app vuelve automáticamente a YouTube incrustado.

### Sobre los límites de descarga de YouTube

YouTube aplica detección de bots a las descargas anónimas; el cliente por defecto es rechazado:

```
ERROR: Sign in to confirm you're not a bot.
```

El script lo sortea con `--extractor-args "youtube:player_client=tv_embedded"` (el cliente incrustado no está sujeto a ese límite) y, si falla, reintenta en el orden `tv_embedded` → `mediaconnect` → por defecto. Los errores transitorios `SSL: UNEXPECTED_EOF` casi siempre pasan en 3 intentos.

La pista descargada está estrictamente alineada con las marcas de tiempo del origen — en 239 grabaciones el id de vídeo de `sourceUrl` coincide exactamente con `ytId`, y la duración del audio transcodificado se desvía menos del 0,1 % del `durationSec` del material.

El script incluye además dos protecciones para vídeos largos:

- **Perro guardián** — si una descarga se queda atascada en un fragmento más de 90 segundos, se aborta y se reintenta con otro cliente.
- **Escritura atómica** — transcodifica primero a `<id>.<client>.part.opus` y solo renombra al tener éxito, para que la app nunca lea un archivo a medio escribir.

> **El audio es solo para estudio personal; no lo redistribuyas.** Fuente de los subtítulos: [Elon Musk Archive](https://elonmuskarchive.org).

---

### Completar los id de vídeo de YouTube

`scripts/fetch-yt-ids.mjs` extrae el id de vídeo de la página de la entrada de origen y lo escribe en el campo `ytId` de `<id>.json` y en `index.json`:

```bash
npm run yt-ids                # solo rellena los que faltan
node scripts/fetch-yt-ids.mjs --force    # vuelve a obtenerlo todo
node scripts/fetch-yt-ids.mjs --id=xxx   # procesa una sola grabación
```

Orden de extracción: primero busca el `<iframe src="...youtube...embed/VIDEO_ID">` de la página (es el vídeo que el propio sitio de origen usa para reproducir, así que coincide seguro con las marcas de tiempo), después recurre a buscar en todo el texto enlaces `watch?v=` / `youtu.be=`. Los resultados se guardan en caché en `.cache/yt-ids.json`.

De las 251 grabaciones, **245** obtuvieron un id de vídeo. Las 6 restantes provienen de fuentes que no son YouTube (Fox News, Fox Business, Apple Podcasts, etc.): ni se pueden incrustar ni descargar, solo hay subtítulos:

`hannity-solo-2025-musk`, `kudlow-doge-2025-musk`, `hannity-trump-musk-2025`, `jordan-peterson-2024-musk`, `recode-decode-with-kara-swisher-2018-11-02`, `spacex-2017-company-update`

---

## Funciones

- **Bucle en una frase** — al terminar la frase vuelve a su inicio; el intervalo se elige entre «sin pausa / 0,15 s / 0,4 s / 1 s»
- **Reproducción continua** — al terminar una frase pasa automáticamente a la siguiente
- **Velocidad** — 0,5× / 0,65× / 0,75× / 1× / 1,25× (local) / 0,5× / 0,75× / 1× / 1,25× / 1,5× (YouTube), sin cambiar el tono
- **Dos fuentes de audio** — audio local / YouTube incrustado, recordado por grabación, se cambia con un clic en la insignia superior
- **Comparación multilingüe** — original en inglés + una traducción, cambiable en cualquier momento; la traducción está desactivada por defecto, se activa cuando hace falta
- **Modo escucha a ciegas** — no se muestra ningún texto de frase, solo los controles; útil para comprobar si de verdad has entendido
- **Salto por clic** — haz clic en cualquier frase de la lista para reproducir desde ahí
- **Frases favoritas** — pulsa ☆ a la derecha de una frase (o `F`) para guardarla; luego pulsa un favorito para volver al material original y seguir en bucle esa frase
- **Materiales fijados** — el 📌 a la derecha de una fila (o en la cabecera del reproductor) fija un material arriba del todo; se permiten varios, el más reciente primero, y los fijados van en su propio bloque en vez de repetirse en la lista
- **Búsqueda de materiales** — un campo de filtro arriba de la lista para encontrar un material por título entre 251
- **Indicador de progreso** — cada fila muestra «continuar · frase N» para saber dónde lo dejaste
- **Memoria de progreso** — al reabrir vuelve a la frase, las preferencias y la fuente de audio donde lo dejaste
- **Teclado** — ver los atajos abajo

### Idiomas admitidos

La fuente de subtítulos [Elon Musk Archive](https://elonmuskarchive.org) ofrece seis idiomas:

| Idioma | Código | Botón de cambio |
| --- | --- | --- |
| Inglés (original) | `en` | `EN` |
| Chino | `zh` | `中文` |
| Francés | `fr` | `Français` |
| Alemán | `de` | `Deutsch` |
| Ruso | `ru` | `Русский` |
| Español | `es` | `Español` |

- El inglés es el **original**; los otros cinco son traducciones que ofrece el sitio — se cambia en la fila «mostrar».
- La cobertura de traducciones varía según la grabación — el selector solo lista los idiomas **realmente presentes**; los bloques sin traducción quedan vacíos y el resto funciona con normalidad.
- Cambiar de traducción no afecta a la reproducción; ambos conjuntos de subtítulos comparten las mismas marcas de tiempo por frase.

### Atajos de teclado

| Tecla | Acción |
| --- | --- |
| `Space` | Reproducir / pausar |
| `←` `→` | Frase anterior / siguiente |
| `R` | Repetir la frase actual |
| `H` | Alternar escucha a ciegas |
| `F` | Marcar / desmarcar como favorita la frase actual |
| `L` | Rotar el idioma de traducción (inglés → chino → francés → …) |

---

## Inicio rápido

```bash
npm install
npm run dev          # http://127.0.0.1:5180
```

`public/data/` ya trae dos materiales, uno de ellos (SpaceX) con el audio completo, así que tras instalar las dependencias puedes escuchar de inmediato.

Para descargar audio de forma masiva (escucha sin conexión, pasos de velocidad más finos), ejecuta:

```bash
npm run audio        # requiere ffmpeg, ver «Descargar el audio»
```

Build de producción:

```bash
npm run build        # salida en dist/
npm run preview
```

Requiere Node `^20.19.0 || >=22.12.0` (requisito de Vite 8). El build referencia los recursos con rutas relativas (`base: './'`), así que puede colocarse en cualquier directorio estático y abrirse directamente.

---

## Crear material nuevo

El material no se escribe a mano: `scripts/build-data.mjs` lo obtiene de [Elon Musk Archive](https://elonmuskarchive.org):

```bash
npm run data spacex-2026-company-update
npm run data <id-a> <id-b>          # varios a la vez
npm run data <id> --no-audio        # solo subtítulos, sin descargar audio
npm run data <id> --langs=zh,fr     # obtener solo estas traducciones
npm run data <id> --force           # vuelve a descargar también el audio (por defecto reutiliza el .opus existente)
```

`<id>` es el segmento de la URL de la entrada en Elon Musk Archive, por ejemplo `https://elonmuskarchive.org/video/spacex-2026-company-update` corresponde a `spacex-2026-company-update`.

### Descarga masiva

Para obtener muchas grabaciones de golpe, usa `scripts/fetch-catalog.mjs` (`npm run data:all`):

```bash
npm run data:all                          # entrevistas + ponencias, solo subtítulos
npm run data:all -- --type=keynotes       # solo ponencias
npm run data:all -- --limit=20            # prueba primero con 20
npm run data:all -- --langs=zh            # solo traducciones al chino
npm run data:all -- --audio               # descarga también el audio
npm run data:all -- --delay=2000          # pausa entre tareas (ms)
npm run data:all -- --concurrency=4     # tareas en paralelo
npm run data:all -- --retry=3           # reintentos en caso de fallo
npm run data:all -- --redo=failed         # solo reintenta los fallos anteriores
```

- **Reanudable:** el progreso se escribe en `.cache/catalog-state.json`; al relanzar se saltan las entradas terminadas y se reintentan automáticamente las fallidas.
- **Concurrente:** el sitio de origen anuncia «sin límite de frecuencia»; ajusta la concurrencia con `--concurrency=N` (por defecto 3). Cada tarea obtiene internamente 6 páginas de idioma en paralelo, así que la concurrencia no debería pasar de 5; los fallos de red ocasionales se reintentan solos.
- La lista de entradas viene de la API de catálogo del sitio (`/agents/index`), los id no se montan a mano — un id mal escrito da 404 directamente.
- Las entradas sin marcas de tiempo a nivel de palabra se omiten (no permiten posicionar por frase).
- Por defecto solo se generan subtítulos (unos 15-25 MB); el audio se añade con `--audio` o después. Los `.opus` existentes se reutilizan, así que volver a ejecutar las traducciones no descarga audio otra vez.

### Qué hace el pipeline

1. **Obtener subtítulos** — en la página inglesa cada palabra es un `<span>`, recompuesto en frases según la puntuación de final de frase; en las páginas de traducción cada frase es un `<span>`, tomado directamente.
2. **Alinear idiomas** — las URL de las páginas de traducción son `/{lang}/video/{id}` (`lang` ∈ `zh|fr|de|ru|es`) y su estructura es **idéntica** a la página inglesa: los mismos bloques de «botón de reproducir», y el número de frases de cada bloque corresponde uno a uno con el corte inglés. Así que la alineación es por «bloque + índice de frase dentro del bloque».
   - Los botones de reproducir se identifican por la clase `select-text` — el `aria-label` está localizado (`Play from here` / `从这里播放` / `Lire à partir d'ici` / …), así que no es fiable.
   - Número de bloques distinto → se descarta el idioma entero; número de frases distinto en unos pocos bloques → solo esos bloques quedan vacíos, el resto sigue.
   - Algunas entradas **no tienen traducción**; su página de traducción devuelve el original en inglés (estructura idéntica a la página inglesa, «una palabra por span» dentro de los bloques). El pipeline lo detecta y descarta esos idiomas, para no hacer pasar nunca el inglés por traducción.
3. **Análisis de respaldo** — dos tipos de página «no estándar» del sitio de origen se tratan con degradación controlada en lugar de error:
   - **Entradas solo de audio**: sin botones de reproducir por frase, el cuerpo son párrafos `<p>`. El pipeline corta por párrafo; inglés y traducciones quedan a nivel de párrafo, una granularidad lo bastante coherente para alinear.
   - **Entradas con cuerpo corrupto**: el cuerpo es el mismo texto repetido y desordenado, lo que provoca desajustes masivos en la alineación. Las marcas a nivel de palabra sí están limpias, así que cuando el desajuste supera el 25 % el pipeline reconstruye las frases directamente desde el flujo de palabras (marcas tomadas del flujo, sin alineación), y las traducciones quedan vacías porque la estructura de bloques no sirve.
4. **Marcas a nivel de palabra** — se piden por páginas mediante `/agents/excerpt`; como los límites de página se expanden hacia fuera por frase, las mismas palabras vuelven repetidas, por eso hace falta deduplicar por `(palabra, tiempo de inicio)`.
5. **Alineación** — se alinea de forma voraz el orden de palabras de cada frase inglesa contra el flujo de palabras del audio, permitiendo saltar algunas palabras, para obtener el inicio y el fin de cada frase. Las frases sin emparejar se rellenan interpolando desde las vecinas, sin dejar huecos.
6. **Descargar audio** — `yt-dlp` baja la pista original, `ffmpeg` la transcodifica a Opus mono 48 kHz (24 kbps).
7. **Validación** — número de frases coherente, tiempos monótonos sin retrocesos, frases sin solaparse, última frase dentro de la duración del audio. Los problemas generan avisos pero no abortan.
8. **Monotonización** — algunas entradas tienen marcas a nivel de palabra que retroceden ligeramente, haciendo que las frases vayan hacia atrás o se solapen. Antes de escribir se aplana todo: `start` no decreciente, `end >= start`, `start` de la frase siguiente `>=` `end` de la anterior. Los archivos ya generados también se pueden limpiar aparte con `node scripts/fix-timings.mjs` (sin volver a obtener).

### Herramientas externas

- `yt-dlp`: se descarga automáticamente en `.cache/bin/` en la primera ejecución y reutiliza la caché existente
- `ffmpeg`: instálalo tú mismo y ponlo en el `PATH`; el script no lo descarga
- Red: acceso a `elonmuskarchive.org` y a las fuentes de audio de YouTube / X

### Artefactos generados

```
public/data/
├── index.json                          # índice de materiales, lo lee la página de lista
├── spacex-2026-company-update.json     # multilingüe por frase + marcas de tiempo
└── spacex-2026-company-update.opus     # audio completo transcodificado
```

El índice se escribe de forma **incremental**: cada ejecución solo actualiza las entradas generadas en esa pasada, las demás se conservan.

---

## Formato de datos

### `index.json`

La página de lista solo necesita metadatos, sin frases, así que es muy ligero:

```json
{
  "generatedAt": "2026-12-08T01:24:27.114Z",
  "entries": [
    {
      "id": "spacex-2026-company-update",
      "title": "SpaceX Company Update",
      "date": "2026-08-11",
      "audio": "spacex-2026-company-update.opus",
      "ytId": "kwNyUTH0asI",
      "audioBytes": 5007826,
      "durationSec": 1744,
      "sentenceCount": 162,
      "languages": ["en", "zh", "fr", "de", "ru", "es"],
      "bilingual": true
    }
  ]
}
```

Un `audio` igual a `null` significa que esa grabación no tiene archivo de audio local; si `ytId` tiene valor, se usa YouTube incrustado.
Si ambos están vacíos, solo hay subtítulos.

### `<id>.json`

```json
{
  "id": "spacex-2026-company-update",
  "title": "SpaceX Company Update",
  "date": "2026-08-11",
  "sourceUrl": "https://x.com/SpaceX/status/2087283977866379361",
  "audio": "spacex-2026-company-update.opus",
  "ytId": "kwNyUTH0asI",
  "audioBytes": 5007826,
  "durationSec": 1744,
  "languages": ["en", "zh", "fr", "de", "ru", "es"],
  "bilingual": true,
  "sentenceCount": 162,
  "orphans": 1,
  "generatedAt": "2026-12-08T01:24:27.093Z",
  "sentences": [
    {
      "i": 0,
      "start": 74.68,
      "end": 85.48,
      "en": "In order to understand the nature of the universe ...",
      "tr": {
        "zh": "为了理解宇宙的本质 ...",
        "fr": "Pour comprendre la nature de l'univers ...",
        "de": "Um die Natur des Universums zu verstehen ...",
        "ru": "Чтобы понять природу вселенной ...",
        "es": "Para entender la naturaleza del universo ..."
      },
      "speaker": "Elon Musk"
    }
  ]
}
```

- `start` / `end` en segundos, con dos decimales
- `tr` son las traducciones indexadas por idioma; si falta una traducción, la clave no existe (el frontend decide si mostrar según si la clave existe)
- `languages` lista los idiomas que esa grabación tiene realmente; el selector del frontend se dibuja directamente a partir de él
- `ytId` es el id del vídeo de YouTube correspondiente; con él el reproductor incrustado funciona sin audio local
- `audio` es el nombre del archivo de audio local (`<id>.opus`), `null` significa que aún no se ha descargado
- `timeScale` es el coeficiente de corrección del eje temporal. En algunas grabaciones el vídeo de YouTube es más corto que la versión con la que se alineó en el sitio de origen (se recortó la introducción), así que las marcas de ambas fuentes deben multiplicarse por él para caer en la pista. Normalmente 1 o ausente.- `orphans` es el número de palabras que no se emparejaron al alinear; cuanto menor, mejor alineación
- `speaker` puede ser `null`

### Compatibilidad con el formato antiguo

Las primeras versiones tenían un solo campo `zh` por frase. Ahora el frontend normaliza automáticamente `sentence.zh` a `sentence.tr.zh`, y cuando falta `languages` lo deduce de las traducciones realmente presentes, así que los materiales antiguos se muestran correctamente sin volver a ejecutar el pipeline.

---

## Fuente del material y forks

La fuente por defecto es [Elon Musk Archive](https://elonmuskarchive.org): las tres partes de `scripts/build-data.mjs` — `const API`, `parsePage` y la obtención paginada de marcas vía `/agents/excerpt` — están escritas para la estructura de página de ese sitio.

El lado del reproductor es totalmente agnóstico a la fuente — solo lee `public/data/index.json` más un `<id>.json` / `<id>.opus` por grabación. **Así que tras un fork, si quieres pasar a discursos de otra persona, basta con producir archivos de la misma forma que describe la sección «Formato de datos», y el frontend no necesita cambiar ni una línea.** El «Elon» del nombre es la fuente actual del material, no un límite arquitectónico.

La fuente del audio también es sustituible — `scripts/fetch-audio.mjs` ahora descarga de YouTube; para otra fuente basta con cambiar las funciones `resolveSource()` y `downloadRaw()`.

## Estructura del proyecto

```
elon-on-repeat/
├── index.html
├── vite.config.ts
├── scripts/
│   ├── build-data.mjs          # pipeline de material (una entrada)
│   ├── fetch-catalog.mjs       # descarga masiva (reanudable)
│   ├── fetch-yt-ids.mjs        # completar id de vídeo de YouTube (reproducción incrustada)
│   ├── fetch-audio.mjs         # descargar audio + transcodificar (reanudable)
│   └── fix-timings.mjs         # limpiar solo las marcas de archivos existentes, sin volver a obtener
├── public/data/                # material generado (se copia tal cual a dist)
└── src/
    ├── App.tsx                 # vistas de lista / reproductor + persistencia
    ├── data.ts                 # carga de material (caché a nivel de módulo) + normalización del formato antiguo
    ├── storage.ts              # prefijo de claves de localStorage + respaldo de clave antigua
    ├── types.ts                # Sentence / Track / Library / Lang
    ├── yt.ts                   # envoltorio mínimo de la API YouTube IFrame
    ├── styles.css
    ├── hooks/
    │   ├── usePlayer.ts        # núcleo de reproducción de audio local: bucle, velocidad, salto
    │   ├── useYTPlayer.ts      # montaje y ciclo de vida de la instancia del reproductor de YouTube
    │   └── useYTPlayback.ts    # motor de bucle de YouTube (misma interfaz que usePlayer)
    └── components/
        ├── TrackPicker.tsx     # lista de materiales
        ├── PlayerScreen.tsx    # vista de reproducción (común a las dos fuentes)
        ├── Controls.tsx        # modo / velocidad / intervalo / visualización / idioma
        ├── PlayerBar.tsx       # barra de reproducción
        ├── TranscriptList.tsx  # lista de subtítulos
        └── YouTubeMedia.tsx    # área de vídeo de YouTube
```

### Algunos puntos clave del reproductor

- **Detecta el fin de frase con `requestAnimationFrame`, no con `timeupdate`** — este último solo corre a unos 4 Hz, así que el final de frase se arrastra decenas o cientos de ms y el bucle se siente pesado.
- **60 ms de margen al inicio de cada frase, salto 80 ms antes del final** — para no comerse la primera consonante ni arrastrar el silencio final.
- **El efecto que gobierna el bucle depende de `track`** — el elemento `<audio>` solo se renderiza cuando hay material; en el primer montaje aún no existe, y sin volver a ejecutar el efecto nunca se obtiene la ref, así que el bucle nunca arranca.
- **La espera del intervalo va antes de la comprobación de pausa** — en el camino «reproduce → pausa → espera intervalo → reproduce» el audio está en pausa, así que comprobar `paused` primero saldría de inmediato.
- **El idioma de la traducción queda fuera de la lógica de reproducción** — el multilingüe es solo otra visualización de las mismas frases, sin relación con las marcas de tiempo, así que cambiar de idioma nunca interrumpe la reproducción.
- **Los dos motores de reproducción comparten interfaz** — `usePlayer` (local) y `useYTPlayback` (YouTube) exponen los mismos campos; la App elige uno según la fuente de audio y a las capas superiores les da igual la diferencia.
- **`YT.Player` se adueña de su nodo de montaje** — por eso React solo renderiza un wrapper, el iframe real lo crea dinámicamente el hook; al desmontar se le hace `destroy()` manualmente y se vacía el wrapper, si no React y YT se pelean por el mismo DOM.
- **Los saltos se difieren mientras el reproductor de YouTube no está listo** — el reproductor incrustado no puede buscar hasta que el iframe está en pie, así que primero se guarda el tiempo objetivo y se aplica al estar listo.
- **Los pasos de velocidad de YouTube son fijos** — `setPlaybackRate(0.65)` vuelve a 0.5 o 0.75, así que los botones de velocidad difieren entre el modo YT y el local.
- **Al cambiar de fuente de audio hay que llevarse el índice** — cambiar de motor reconstruye el reproductor, y sin un `initialIndex` explícito vuelve a la frase de apertura.
- **Decidir con `effectiveSource`, no con el valor guardado** — el `source` guardado solo se actualiza al re-render, así que dos clics rápidos calculan el mismo destino.
- **El eje temporal debe corregirse con `timeScale`** — en algunas grabaciones el vídeo de YouTube es más corto que la versión de alineación del sitio de origen, así que ambas pistas son cortas y las marcas deben escalarse. El escalado vive en `trackForSource()` de `data.ts`, sin tocar el material original.
- **Cuando la pista termina pero la frase no** — hay que volver atrás y repetir, si no el bucle se queda atascado (en local mira `audio.ended`, en YouTube `getPlayerState() === ENDED`).

### Almacenamiento local

| Clave | Contenido |
| --- | --- |
| `elon-on-repeat:last-track` | id del último material escuchado |
| `elon-on-repeat:last-index:<id>` | hasta qué frase se escuchó ese material |
| `elon-on-repeat:source:<id>` | fuente de audio usada para ese material (`local` / `youtube`) |
| `elon-on-repeat:prefs` | velocidad, modo, intervalo de bucle, preferencias de visualización, idioma de traducción actual |
| `elon-on-repeat:favorites` | frases favoritas (array JSON de instantáneas: texto / material / índice de frase / marca de tiempo) |

Todas las lecturas y escrituras pasan por `src/storage.ts`, con el prefijo centralizado allí — renombrar implica cambiar una constante. Al leer hay un respaldo puntual al prefijo antiguo `elon-loop:`, así renombrar no pierde el progreso guardado; al escribir solo se usa el prefijo nuevo.

---

## Limitaciones conocidas

- **La reproducción incrustada necesita acceso a youtube.com** — si un cortafuegos o una extensión lo bloquea, el reproductor no carga. En ese caso descarga el audio local (`npm run audio`).
- **El modo YouTube solo tiene cinco pasos de velocidad: 0,5 / 0,75 / 1 / 1,25 / 1,5** — el reproductor no acepta valores como 0,65, los lleva al paso más cercano.
- **La reproducción incrustada trae los anuncios de YouTube** — durante un anuncio el tiempo no avanza, así que el bucle de frase espera a que termine.
- **Algunos vídeos no permiten incrustación** — esas grabaciones dan el error 101/150.
- **La descarga de audio puede toparse con la detección de bots de YouTube** — el script la sortea con el cliente incrustado y reintentos, pero si YouTube endurece su política quizá haga falta `--cookies-from-browser`.
- La precisión de las marcas depende de las que ofrece la página original; algunas muletillas o lapsus no se emparejan y se interpolan desde las vecinas, así que los límites de frase pueden desviarse un poco.
- El pipeline depende de la estructura de las páginas de Elon Musk Archive; si su DOM cambia, el análisis de `parsePage` se rompe y el script falla con error en vez de producir datos a medias.
- En algunos vídeos largos las páginas de traducción tienen uno o dos bloques menos que la página inglesa; esos bloques quedan vacíos en el idioma correspondiente.
- Algunas entradas **no tienen traducción** en el sitio de origen; el selector de esas solo muestra `EN`.
- Los iconos se generan con `npm run icons` desde `assets/logo-source.png` hacia `public/icons/`. La imagen original está fuera de `public/`, así que no se copia a `dist/` ni entra en la precaché del Service Worker.

---

## Notas

El material procede de discursos públicos y los subtítulos los ofrece Elon Musk Archive. Este proyecto es solo para estudio personal: no redistribuyas el audio ni los subtítulos descargados.

El audio lo **descarga el usuario en local** y no se distribuye con el repositorio — `.gitignore` ignora por defecto `public/data/*.opus` y `public/data/*.json`. Tras un fork, ejecuta tú mismo `npm run audio`.

