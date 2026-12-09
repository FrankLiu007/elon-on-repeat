# Elon on Repeat

[中文](README.cn.md) · [English](README.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md) · [Español](README.es.md)

> Ein Player für intensives Satz-für-Satz-Hören. Die öffentlichen Reden von Elon Musk werden in einzelne Sätze zerlegt und mit mehrsprachigen Untertiteln (zh / fr / de / ru / es) versehen: eine Endlosschleife pro Satz, fortlaufende Wiedergabe der ganzen Rede, Geschwindigkeitsänderung ohne Tonhöhenänderung und Blindhören mit ausgeblendetem Text.
>
> Material und Player laufen lokal: kein Konto, kein Backend.

In einem Satz: **Die Rede wird in Sätze zerlegt; standardmäßig bleibt der Player auf demselben Satz und wiederholt ihn, bis jedes Wort verstanden ist, bevor es weitergeht.**

> Dieses Projekt ist weder mit Elon Musk noch mit einem seiner Unternehmen verbunden. Das Material stammt aus öffentlichen Reden; die Untertitel wurden von [Elon Musk Archive](https://elonmuskarchive.org) zusammengestellt und dienen nur dem persönlichen Lernen. Audio und Untertitel bitte nicht weiterverbreiten.

> **Wiedergabequelle:** Standardmäßig läuft die Wiedergabe über den **eingebetteten YouTube-Player** (iframe) — es wird kein Audio heruntergeladen, das Originalvideo von YouTube spielt direkt in der Seite, und die Zeitstempel pro Satz gelten weiterhin. Lokales `.opus`-Audio bleibt verfügbar (wo eine Datei existiert) und hat Vorrang, wenn vorhanden.

---

## Warum Elon

Elon ist mein Held — das ist der ehrliche Grund, warum es diesen Player gibt.

Und Englisch zu lernen heißt, wie alles andere zu lernen, im Kern zwei Schritte: **zuerst Inhalte wählen, die man wirklich liebt, dann extrem wiederholen.** Langweiliges Material überlebt die zweite Woche nicht, egal wie gut die Methode ist; und ohne Wiederholung bleibt nichts hängen. Das Material ist deshalb zuerst nach Zuneigung gewählt — Reden, die man ohnehin Wort für Wort verstehen möchte. Der Player tut dann nur das eine, was zählt: extreme Wiederholung billig machen.

## Warum „Satzschleife“

Das Problem bei langen Reden: Nach einem Durchlauf erinnert man sich an nichts, und beim Zurückspulen landet man nie an der richtigen Stelle.

Deshalb zerlegt dieser Player das Audio in Sätze und **bleibt standardmäßig auf demselben Satz und wiederholt ihn** — weiter geht es erst manuell, wenn jedes Wort verstanden ist. Der Untertitel zeigt nur den aktuellen Satz, damit eine ganze Textseite die Aufmerksamkeit nicht ablenkt.

## Audioquelle: lokales Audio / YouTube eingebettet

Der Player unterstützt zwei Audioquellen, **pro Material gewählt**, und die Wahl wird gemerkt (übersteht Neuladen und Neustart). Das Abzeichen oben ist der Umschaltknopf — ein Klick wechselt zwischen beiden.

| Fall | Anzeige im Abzeichen | Umschaltbar? | Geschwindigkeiten |
| --- | --- | --- | --- |
| Lokales `.opus` + YouTube-ID | „Lokales Audio" / „YouTube eingebettet" | Ja, per Abzeichen | Lokal 0.5 / 0.65 / 0.75 / 1 / 1.25; YouTube 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| Nur YouTube-ID | „YouTube eingebettet" | Nein | 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| Nur lokales `.opus` | „Lokales Audio" | Nein | 0.5 / 0.65 / 0.75 / 1 / 1.25 |
| Beides nicht | „Keine Audioquelle" | Nein | — nur Untertitel |

Die Geschwindigkeitsstufen unterscheiden sich, weil **der YouTube-Player nur einen festen Satz von Werten akzeptiert** — `setPlaybackRate(0.65)` wird vom Player selbst auf 0.5 oder 0.75 zurückgesetzt. Lokales Audio nutzt das native `playbackRate`, daher sind feine Stufen wie 0.65 nur lokal möglich.

### Welche der beiden Quellen wählen

- **Lokales Audio** — vollständig offline, keine Werbung, feinere Geschwindigkeitsstufen. Nachteil: belegt Speicherplatz.
- **YouTube eingebettet** — kein Speicherplatz, immer aktuelle Qualität. Nachteile: braucht Netz, enthält Werbung, weniger Geschwindigkeitsstufen.

### Die Kosten der jeweiligen Variante

**YouTube eingebettet:**

- **`youtube.com` muss erreichbar sein** — blockiert eine Firewall oder ein Add-on den Zugriff, lädt der eingebettete Player nicht (die Seite zeigt einen Hinweis).
- **Enthält YouTube-Werbung** — während einer Anzeige läuft `getCurrentTime()` nicht weiter, die Satzschleife wartet, bis die Anzeige zu Ende ist.
- **Videos ohne Einbettungserlaubnis laufen nicht** — einige Einträge melden Code 101/150.

**Lokales Audio:**

- **Muss vorher heruntergeladen werden** — siehe Abschnitt „Audio herunterladen" unten.
- **Speicherplatz** — insgesamt etwa 2,2 GB.

**Die Tonspur kann kürzer sein als die Quelle:**

Bei einigen Aufnahmen ist das YouTube-Video einige zig Sekunden kürzer als die Fassung, mit der die Zeitstempel auf der Quellseite ausgerichtet wurden (Vorspann gekürzt usw.). In diesem Fall vermerkt das Download-Skript einen Korrekturfaktor (`timeScale`), und **beide Quellen skalieren die Zeitachse damit** — kurz ist schließlich die YouTube-Fassung, und das lokale Audio stammt aus derselben Fassung. Bei der überwiegenden Mehrheit der Aufnahmen stimmen beide überein (Abweichung unter 0,1 %), dann wird kein Faktor angewendet.

---

## Audio herunterladen

Audio ist nicht zwingend — standardmäßig läuft die Wiedergabe über YouTube eingebettet. Einmal lokal heruntergeladen lässt sich aber komplett offline hören, mit feineren Geschwindigkeitsstufen und ohne Werbung.

### Ein einziger Befehl

```bash
npm run audio
```

Er holt das Audio für jedes noch nicht heruntergeladene Material, transkodiert es ins Wiedergabeformat und speichert es unter `public/data/<id>.opus`.

### Abhängigkeiten

- **`ffmpeg`** — selbst installieren und in den `PATH` legen (unter Windows: `choco install ffmpeg`).
- **`yt-dlp`** — wird beim ersten Lauf automatisch nach `.cache/bin/` geladen, nichts zu tun.
- **Netzwerk** — `youtube.com` muss erreichbar sein.

### Argumente

```bash
npm run audio -- --limit=5          # erst nur 5 Aufnahmen testen
npm run audio -- --id=xxx           # genau eine Aufnahme
npm run audio -- --concurrency=2    # parallele Jobs (Standard 3)
npm run audio -- --delay=2000       # Pause zwischen Jobs (ms)
npm run audio -- --force            # auch vorhandene neu herunterladen
npm run audio -- --redo=failed      # nur zuvor gescheiterte erneut versuchen
```

### Unterbrechbarer Download

Der Fortschritt steht in `.cache/audio-state.json`. Nach einer Unterbrechung einfach `npm run audio` erneut starten — bereits Heruntergeladenes wird übersprungen.

### Erzeugtes Format

```
public/data/<id>.opus               # mono 48kHz Opus 24kbps
```

Alle 245 Aufnahmen / 219 Stunden belegen etwa **2,2 GB**. Der Download nutzt die Originaltonspur (etwa 9,5 GB), liegt in `.cache/audio-work/` und wird **nicht gelöscht** — praktisch zur Nachprüfung und um `EBUSY` beim Löschen unter Windows zu vermeiden. Wer das Verzeichnis nicht braucht, kann es jederzeit komplett entfernen.

Nach dem Download schreibt das Skript die Felder `audio` / `audioBytes` jeder `<id>.json` zurück und synchronisiert `index.json`; der Player weiß dadurch, dass lokales Audio existiert, und die Liste zeigt die Größe an.

### Kein Audio mehr gewünscht?

Einfach `public/data/*.opus` löschen — die App fällt automatisch auf YouTube eingebettet zurück.

### Zu den Download-Beschränkungen von YouTube

YouTube prüft anonyme Downloads auf Bots; der Standard-Client wird abgewiesen:

```
ERROR: Sign in to confirm you're not a bot.
```

Das Skript umgeht das mit `--extractor-args "youtube:player_client=tv_embedded"` (der eingebettete Client unterliegt dieser Beschränkung nicht) und versucht bei Fehlern in der Reihenfolge `tv_embedded` → `mediaconnect` → Standard erneut. Vorübergehende `SSL: UNEXPECTED_EOF`-Fehler gehen in aller Regel innerhalb von 3 Versuchen durch.

Die heruntergeladene Tonspur ist strikt auf die Zeitstempel der Quelle ausgerichtet — bei 239 Aufnahmen stimmt die Video-ID von `sourceUrl` exakt mit `ytId` überein, und die Dauer des transkodierten Audios weicht um weniger als 0,1 % von `durationSec` des Materials ab.

Das Skript enthält außerdem zwei Schutzmechanismen für lange Videos:

- **Watchdog** — hängt ein Download länger als 90 Sekunden an einem Fragment, wird er abgebrochen und mit einem anderen Client neu versucht.
- **Atomares Schreiben** — transkodiert zuerst nach `<id>.<client>.part.opus` und benennt erst bei Erfolg um, damit die App nie eine halb geschriebene Datei liest.

> **Audio dient nur dem persönlichen Lernen; bitte nicht weiterverbreiten.** Quelle der Untertitel: [Elon Musk Archive](https://elonmuskarchive.org).

---

### YouTube-Video-IDs nachtragen

`scripts/fetch-yt-ids.mjs` liest die Video-ID aus der Seite des Quelleintrags und schreibt sie in das Feld `ytId` von `<id>.json` und in `index.json`:

```bash
npm run yt-ids                # nur fehlende ergänzen
node scripts/fetch-yt-ids.mjs --force    # alles neu holen
node scripts/fetch-yt-ids.mjs --id=xxx   # nur eine Aufnahme bearbeiten
```

Reihenfolge beim Parsen: zuerst nach dem `<iframe src="...youtube...embed/VIDEO_ID">` auf der Seite suchen (das ist das Video, das die Quellseite selbst abspielt, passt also sicher zu den Zeitstempeln), dann als Rückfall den gesamten Text nach `watch?v=` / `youtu.be=`-Links durchsuchen. Ergebnisse werden in `.cache/yt-ids.json` zwischengespeichert.

Von den 251 Aufnahmen haben **245** eine Video-ID. Die restlichen 6 stammen von Quellen, die nicht YouTube sind (Fox News, Fox Business, Apple Podcasts usw.) — weder einbettbar noch herunterladbar, dort gibt es nur Untertitel:

`hannity-solo-2025-musk`, `kudlow-doge-2025-musk`, `hannity-trump-musk-2025`, `jordan-peterson-2024-musk`, `recode-decode-with-kara-swisher-2018-11-02`, `spacex-2017-company-update`

---

## Funktionen

- **Satzschleife** — endet ein Satz, springt er zurück; Pause wählbar: „nahtlos / 0,15 s / 0,4 s / 1 s"
- **Fortlaufende Wiedergabe** — nach Satzende geht es automatisch zum nächsten Satz
- **Geschwindigkeit** — 0,5× / 0,65× / 0,75× / 1× / 1,25× (lokal) / 0,5× / 0,75× / 1× / 1,25× / 1,5× (YouTube), ohne Tonhöhenänderung
- **Zwei Audioquellen** — lokales Audio / YouTube eingebettet, pro Aufnahme gemerkt, ein Klick auf das Abzeichen oben wechselt
- **Mehrsprachiger Vergleich** — englischer Originaltext + eine Übersetzung, jederzeit umschaltbar; Übersetzung standardmäßig aus, bei Bedarf einschaltbar
- **Blindhören** — kein Satztext sichtbar, nur die Wiedergabesteuerung; gut, um zu prüfen, ob man wirklich verstanden hat
- **Klicken zum Springen** — ein Klick auf einen beliebigen Satz in der Untertitelliste spielt ab dort
- **Satz-Favoriten** — ☆ rechts an einem Satz antippen (oder `F` drücken), um ihn zu merken; ein Klick auf einen Favoriten springt zurück zum Originalmaterial und spielt ihn weiter in Schleife
- **Angepinnte Materialien** — das 📌 rechts an einer Zeile (oder im Kopf des Players) pinnt ein Material ganz nach oben; mehrere Pins möglich, der neueste zuerst, und angepinnte Materialien stehen in einem eigenen Block statt in der Liste darunter zu erscheinen
- **Materialsuche** — ein Filterfeld oben in der Liste, um unter 251 Einträgen nach Titel zu suchen
- **Fortschrittshinweis** — jede Zeile zeigt „weiterhören · Satz N", damit man weiß, wo man aufgehört hat
- **Fortschritt gemerkt** — beim erneuten Öffnen geht es zurück zum zuletzt gehörten Satz, den Einstellungen und der Audioquelle
- **Tastatur** — siehe Tastenkürzel unten

### Unterstützte Sprachen

Die Untertitelquelle [Elon Musk Archive](https://elonmuskarchive.org) bietet sechs Sprachen:

| Sprache | Code | Umschaltknopf |
| --- | --- | --- |
| Englisch (Original) | `en` | `EN` |
| Chinesisch | `zh` | `中文` |
| Französisch | `fr` | `Français` |
| Deutsch | `de` | `Deutsch` |
| Russisch | `ru` | `Русский` |
| Spanisch | `es` | `Español` |

- Englisch ist das **Original**; die anderen fünf sind Übersetzungen der Seite — gewechselt wird über die „Anzeige"-Reihe.
- Die Übersetzungsabdeckung ist je Aufnahme unterschiedlich — die Umschaltleiste listet nur die Sprachen, die **tatsächlich vorhanden** sind; Blöcke ohne Übersetzung bleiben leer, der Rest funktioniert normal.
- Der Sprachwechsel beeinflusst die Audiowiedergabe nicht; beide Untertitelvarianten teilen dieselben Zeitstempel pro Satz.

### Tastenkürzel

| Taste | Wirkung |
| --- | --- |
| `Space` | Wiedergabe / Pause |
| `←` `→` | vorheriger / nächster Satz |
| `R` | aktuellen Satz erneut hören |
| `H` | Blindhören umschalten |
| `F` | aktuellen Satz zu den Favoriten hinzufügen / entfernen |
| `L` | Übersetzungssprache weiterschalten (Englisch → Chinesisch → Französisch → …) |

---

## Schnellstart

```bash
npm install
npm run dev          # http://127.0.0.1:5180
```

`public/data/` enthält bereits zwei Materialien, eines davon (SpaceX) mit vollständigem Audio — nach der Installation der Abhängigkeiten ist direktes Hören möglich.

Um Audio in größerem Umfang herunterzuladen (Offline-Hören, feinere Geschwindigkeitsstufen), ausführen:

```bash
npm run audio        # benötigt ffmpeg, siehe Abschnitt „Audio herunterladen"
```

Produktions-Build:

```bash
npm run build        # Ausgabe in dist/
npm run preview
```

Erfordert Node `^20.19.0 || >=22.12.0` (Vorgabe von Vite 8). Der Build referenziert Ressourcen über relative Pfade (`base: './'`), kann also in ein beliebiges statisches Verzeichnis gelegt und direkt geöffnet werden.

---

## Neues Material erstellen

Material wird nicht von Hand geschrieben, sondern von `scripts/build-data.mjs` aus [Elon Musk Archive](https://elonmuskarchive.org) geholt:

```bash
npm run data spacex-2026-company-update
npm run data <id-a> <id-b>          # mehrere auf einmal
npm run data <id> --no-audio        # nur Untertitel, kein Audio-Download
npm run data <id> --langs=zh,fr     # nur diese Übersetzungen holen
npm run data <id> --force           # Audio ebenfalls neu laden (Standard: vorhandene .opus wiederverwenden)
```

`<id>` ist das Segment in der URL des Eintrags auf Elon Musk Archive, zum Beispiel gehört `https://elonmuskarchive.org/video/spacex-2026-company-update` zu `spacex-2026-company-update`.

### Stapel-Download

Um viele Aufnahmen auf einmal zu holen, `scripts/fetch-catalog.mjs` (`npm run data:all`) verwenden:

```bash
npm run data:all                          # Interviews + Keynotes, nur Untertitel
npm run data:all -- --type=keynotes       # nur Keynotes
npm run data:all -- --limit=20            # erst 20 ausprobieren
npm run data:all -- --langs=zh            # nur chinesische Übersetzungen
npm run data:all -- --audio               # Audio mit herunterladen
npm run data:all -- --delay=2000          # Pause zwischen Jobs (ms)
npm run data:all -- --concurrency=4     # parallele Jobs
npm run data:all -- --retry=3           # Anzahl Wiederholungen bei Fehlern
npm run data:all -- --redo=failed         # nur zuvor gescheiterte erneut versuchen
```

- **Unterbrechbar:** Der Fortschritt steht in `.cache/catalog-state.json`; ein erneuter Lauf überspringt fertige Einträge und versucht gescheiterte automatisch erneut.
- **Parallel:** Die Quellseite gibt „kein Rate-Limit" an; die Parallelität wird über `--concurrency=N` gesteuert (Standard 3). Jeder Job holt intern 6 Sprachseiten parallel, daher sollte die Parallelität 5 nicht übersteigen; gelegentliche Netzwerkfehler werden automatisch wiederholt.
- Die Eintragsliste kommt aus der Katalog-API der Seite (`/agents/index`), IDs werden nicht von Hand zusammengesetzt — eine falsch getippte ID führt direkt zu 404.
- Einträge ohne Wort-Zeitstempel werden übersprungen (damit ist keine Positionierung pro Satz möglich).
- Standardmäßig werden nur Untertitel erzeugt (etwa 15-25 MB); Audio kommt über `--audio` oder später hinzu. Vorhandene `.opus` werden wiederverwendet, daher lädt ein erneuter Übersetzungslauf kein Audio neu.

### Was die Pipeline macht

1. **Untertitel holen** — auf der englischen Seite ist jedes Wort ein `<span>`, anhand der Satzzeichen am Satzende wieder zu Sätzen zusammengesetzt; auf den Übersetzungsseiten ist jeder Satz ein `<span>`, direkt übernommen.
2. **Sprachen ausrichten** — die URLs der Übersetzungsseiten sind `/{lang}/video/{id}` (`lang` ∈ `zh|fr|de|ru|es`), ihre Struktur ist **identisch** zur englischen Seite: gleiche „Wiedergabeknopf"-Blöcke, und die Satzanzahl in jedem Block entspricht eins zu eins der englischen Aufteilung. Die Ausrichtung erfolgt also über „Block + Satzindex im Block".
   - Wiedergabeknöpfe werden über die Klasse `select-text` erkannt — `aria-label` ist lokalisiert (`Play from here` / `从这里播放` / `Lire à partir d'ici` / …) und daher unzuverlässig.
   - Unterschiedliche Blockanzahl → die ganze Sprache wird verworfen; abweichende Satzanzahl in einzelnen Blöcken → nur diese Blöcke bleiben leer, der Rest läuft normal.
   - Manche Einträge **haben überhaupt keine Übersetzung**; ihre Übersetzungsseite gibt den englischen Originaltext zurück (Struktur identisch zur englischen Seite, „ein Wort pro Span" in den Blöcken). Die Pipeline erkennt das und verwirft solche Sprachen, damit Englisch nie als Übersetzung durchgeht.
3. **Rückfall-Parsing** — zwei „nicht standardmäßige" Seitentypen der Quellseite werden mit kontrollierter Degradierung statt Fehler behandelt:
   - **Nur-Audio-Einträge**: keine Wiedergabeknöpfe pro Satz, der Text besteht aus `<p>`-Absätzen. Die Pipeline teilt nach Absatz; Englisch und Übersetzungen bleiben auf Absatzebene, was für die Ausrichtung konsistent genug ist.
   - **Einträge mit beschädigtem Text**: der Text besteht aus demselben, durcheinandergewürfelten Text, was zu massiven Ausrichtungsfehlern führt. Die Wort-Zeitstempel selbst sind sauber, daher baut die Pipeline bei mehr als 25 % Fehlausrichtung die Sätze direkt aus dem Wortstrom neu auf (Zeitstempel direkt aus dem Wortstrom, ohne Ausrichtung), und Übersetzungen bleiben leer, weil die Blockstruktur unbrauchbar ist.
4. **Wort-Zeitstempel** — seitenweise über `/agents/excerpt` geholt; weil sich Seitengrenzen satzweise nach außen erweitern, kommen dieselben Wörter mehrfach zurück, daher ist eine Deduplizierung nach `(Wort, Startzeit)` nötig.
5. **Ausrichtung** — die Wortreihenfolge jedes englischen Satzes wird gierig gegen den Audio-Wortstrom ausgerichtet, wobei einige übersprungene Wörter erlaubt sind, um Start- und Endzeit jedes Satzes zu erhalten. Nicht zugeordnete Sätze werden durch Interpolation aus den Nachbarn gefüllt, ohne Lücken zu lassen.
6. **Audio herunterladen** — `yt-dlp` holt die Rohspur, `ffmpeg` transkodiert zu mono 48 kHz Opus (24 kbps).
7. **Validierung** — Satzanzahl stimmig, Zeiten monoton ohne Rücklauf, Sätze überlappen nicht, letzter Satz überschreitet die Audiodauer nicht. Probleme erzeugen Warnungen, brechen aber nicht ab.
8. **Monotonisierung** — bei einigen Einträgen laufen die Wort-Zeitstempel leicht zurück, wodurch Sätze rückwärts laufen oder überlappen. Vor dem Schreiben wird alles geglättet: `start` nicht fallend, `end >= start`, `start` des nächsten Satzes `>=` `end` des vorigen. Bereits erzeugte Dateien lassen sich auch separat mit `node scripts/fix-timings.mjs` bereinigen (ohne erneutes Holen).

### Externe Werkzeuge

- `yt-dlp`: wird beim ersten Lauf automatisch nach `.cache/bin/` geladen, vorhandener Cache wird wiederverwendet
- `ffmpeg`: selbst installieren und in den `PATH` legen; das Skript lädt es nicht automatisch
- Netzwerk: Zugriff auf `elonmuskarchive.org` und die Audioquellen YouTube / X

### Erzeugte Artefakte

```
public/data/
├── index.json                          # Materialindex, von der Listenseite gelesen
├── spacex-2026-company-update.json     # mehrsprachig pro Satz + Zeitstempel
└── spacex-2026-company-update.opus     # transkodiertes Gesamtaudio
```

Der Index wird **inkrementell** geschrieben: Jeder Lauf aktualisiert nur die diesmal erzeugten Einträge, alle anderen bleiben erhalten.

---

## Datenformat

### `index.json`

Die Listenseite braucht nur Metadaten, keine Sätze, daher ist die Datei sehr leicht:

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

Ein `audio` von `null` bedeutet: Diese Aufnahme hat keine lokale Audiodatei; ist `ytId` gesetzt, wird YouTube eingebettet verwendet.
Sind beide leer, gibt es nur Untertitel.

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

- `start` / `end` in Sekunden, auf zwei Nachkommastellen gerundet
- `tr` enthält die Übersetzungen nach Sprache indexiert; fehlt eine Übersetzung, fehlt der Schlüssel (das Frontend entscheidet anhand der Existenz des Schlüssels, ob es anzeigt)
- `languages` listet die Sprachen, die diese Aufnahme tatsächlich hat; die Umschaltleiste im Frontend rendert direkt daraus
- `ytId` ist die zugehörige YouTube-Video-ID; damit funktioniert der eingebettete Player auch ohne lokales Audio
- `audio` ist der Dateiname des lokalen Audios (`<id>.opus`), `null` bedeutet noch nicht heruntergeladen
- `timeScale` ist der Korrekturfaktor der Zeitachse. Bei einigen Aufnahmen ist das YouTube-Video kürzer als die Fassung, mit der auf der Quellseite ausgerichtet wurde (Vorspann gekürzt), daher müssen die Zeitstempel beider Quellen damit multipliziert werden, um auf der Tonspur zu landen. Normalerweise 1 oder nicht vorhanden.- `orphans` ist die Anzahl der bei der Ausrichtung nicht zugeordneten Wörter; kleiner heißt besser ausgerichtet
- `speaker` kann `null` sein

### Kompatibilität mit dem alten Format

Frühe Versionen hatten pro Satz nur ein Feld `zh`. Das Frontend normalisiert inzwischen automatisch `sentence.zh` nach `sentence.tr.zh` und leitet `languages` aus den tatsächlich vorhandenen Übersetzungen ab, wenn es fehlt — alte Materialien werden also ohne erneuten Pipeline-Lauf korrekt angezeigt.

---

## Materialquelle und Forks

Die Standardquelle ist [Elon Musk Archive](https://elonmuskarchive.org): Die drei Teile in `scripts/build-data.mjs` — `const API`, `parsePage` und das seitenweise Holen der Zeitstempel über `/agents/excerpt` — sind auf die Seitenstruktur jener Site zugeschnitten.

Die Playerseite ist völlig quellenagnostisch — sie liest nur `public/data/index.json` plus je Aufnahme eine `<id>.json` / `<id>.opus`. **Nach einem Fork, wenn man auf die Reden von jemand anderem wechseln will, müssen nur Dateien derselben Form wie im Abschnitt „Datenformat" erzeugt werden; das Frontend braucht keine einzige Änderung.** Das „Elon" im Namen steht für die aktuelle Materialquelle, nicht für eine Architekturgrenze.

Auch die Audioquelle ist austauschbar — `scripts/fetch-audio.mjs` holt derzeit von YouTube; für eine andere Quelle müssen nur die Funktionen `resolveSource()` und `downloadRaw()` geändert werden.

## Projektstruktur

```
elon-on-repeat/
├── index.html
├── vite.config.ts
├── scripts/
│   ├── build-data.mjs          # Material-Pipeline (einzelner Eintrag)
│   ├── fetch-catalog.mjs       # Stapelabruf (unterbrechbar)
│   ├── fetch-yt-ids.mjs        # YouTube-Video-IDs nachtragen (für eingebettete Wiedergabe)
│   ├── fetch-audio.mjs         # Audio herunterladen + transkodieren (unterbrechbar)
│   └── fix-timings.mjs         # nur Zeitstempel vorhandener Dateien bereinigen, ohne erneutes Holen
├── public/data/                # erzeugtes Material (wird unverändert nach dist kopiert)
└── src/
    ├── App.tsx                 # Listen-/Player-Ansichten + Persistenz
    ├── data.ts                 # Materialladen (Cache auf Modulebene) + Normalisierung des alten Formats
    ├── storage.ts              # localStorage-Schlüsselpräfix + Rückfall auf alte Schlüssel
    ├── types.ts                # Sentence / Track / Library / Lang
    ├── yt.ts                   # minimaler Wrapper um die YouTube-IFrame-API
    ├── styles.css
    ├── hooks/
    │   ├── usePlayer.ts        # Kern der lokalen Audiowiedergabe: Schleife, Geschwindigkeit, Sprung
    │   ├── useYTPlayer.ts      # Einbindung und Lebenszyklus der YouTube-Player-Instanz
    │   └── useYTPlayback.ts    # YouTube-Schleifenmotor (gleiche Schnittstelle wie usePlayer)
    └── components/
        ├── TrackPicker.tsx     # Materialliste
        ├── PlayerScreen.tsx    # Wiedergabeansicht (beide Quellen gemeinsam)
        ├── Controls.tsx        # Modus / Geschwindigkeit / Pause / Anzeige / Sprache
        ├── PlayerBar.tsx       # Wiedergabeleiste
        ├── TranscriptList.tsx  # Untertitelliste
        └── YouTubeMedia.tsx    # YouTube-Videobereich
```

### Einige Kernpunkte des Players

- **Satzende wird über `requestAnimationFrame` erkannt, nicht über `timeupdate`** — letzteres läuft nur mit etwa 4 Hz, wodurch das Satzende um zig bis hunderte Millisekunden verzögert wird und die Schleife zäh wirkt.
- **60 ms Vorlauf am Satzanfang, 80 ms früher Rücksprung am Ende** — damit der erste Konsonant nicht verschluckt wird und nicht in die Stille hineingelaufen wird.
- **Der schleifensteuernde Effekt hängt von `track` ab** — das `<audio>`-Element wird nur gerendert, wenn Material existiert; beim ersten Mounten ist es noch nicht da, und ohne erneuten Effektlauf wird die Ref nie erhalten, die Schleife startet also nie.
- **Das Warten auf die Pause steht vor der Paused-Prüfung** — auf dem Pfad „Wiedergabe → Pause → Pause abwarten → erneut abspielen" ist das Audio pausiert, eine Prüfung auf `paused` würde also sofort zurückkehren.
- **Die Übersetzungssprache bleibt außerhalb der Wiedergabelogik** — Mehrsprachigkeit ist nur eine andere Anzeige derselben Sätze, unabhängig von Zeitstempeln, ein Sprachwechsel unterbricht die Wiedergabe daher nie.
- **Beide Wiedergabemotoren teilen eine Schnittstelle** — `usePlayer` (lokal) und `useYTPlayback` (YouTube) bieten dieselben Felder; die App wählt je nach Audioquelle einen, die oberen Schichten interessiert der Unterschied nicht.
- **`YT.Player` übernimmt seinen Mount-Knoten** — React rendert daher nur einen Wrapper, das eigentliche iframe wird vom Hook dynamisch erzeugt; beim Unmount wird es manuell `destroy()`t und der Wrapper geleert, sonst streiten React und YT um dasselbe DOM.
- **Seeks werden aufgeschoben, solange der YouTube-Player nicht bereit ist** — der eingebettete Player kann erst suchen, wenn das iframe läuft, daher wird die Zielzeit erst gemerkt und dann angewendet.
- **Die Geschwindigkeitsstufen von YouTube sind fest** — `setPlaybackRate(0.65)` wird auf 0.5 oder 0.75 zurückgesetzt, daher unterscheiden sich die Geschwindigkeitsknöpfe zwischen YT- und lokalem Modus.
- **Beim Wechsel der Audioquelle muss der Index mitgenommen werden** — ein Motortausch baut den Player neu auf, und ohne expliziten `initialIndex` springt er zurück zum Eröffnungssatz.
- **Mit `effectiveSource` entscheiden, nicht mit dem gespeicherten Wert** — das gespeicherte `source` wird erst beim Re-Render aktualisiert, zwei schnelle Klicks berechnen also dasselbe Ziel.
- **Die Zeitachse muss über `timeScale` korrigiert werden** — bei einigen Aufnahmen ist das YouTube-Video kürzer als die Fassung für die Ausrichtung auf der Quellseite, beide Tonspuren sind also kurz und die Zeitstempel müssen mitskalieren. Die Skalierung liegt in `trackForSource()` in `data.ts`, ohne das Originalmaterial zu verändern.
- **Wenn die Tonspur endet, der Satz aber noch nicht** — es muss zurückgesprungen und neu abgespielt werden, sonst hängt die Schleife (lokal über `audio.ended`, YouTube über `getPlayerState() === ENDED`).

### Lokaler Speicher

| Schlüssel | Inhalt |
| --- | --- |
| `elon-on-repeat:last-track` | ID des zuletzt gehörten Materials |
| `elon-on-repeat:last-index:<id>` | bis zu welchem Satz dieses Materials gehört wurde |
| `elon-on-repeat:source:<id>` | verwendete Audioquelle für dieses Material (`local` / `youtube`) |
| `elon-on-repeat:prefs` | Geschwindigkeit, Modus, Schleifenpause, Anzeigeeinstellungen, aktuelle Übersetzungssprache |
| `elon-on-repeat:favorites` | gemerkte Sätze (JSON-Array von Momentaufnahmen: Text / Material / Satzindex / Zeitstempel) |

Alle Zugriffe laufen über `src/storage.ts`, das Präfix ist dort zentralisiert — eine Umbenennung ändert nur eine Konstante. Beim Lesen gibt es einmalig einen Rückfall auf das alte Präfix `elon-loop:`, damit eine Umbenennung gespeicherten Fortschritt nicht verliert; geschrieben wird nur das neue Präfix.

---

## Bekannte Einschränkungen

- **Eingebettete Wiedergabe braucht Zugriff auf youtube.com** — blockiert eine Firewall oder ein Add-on den Zugriff, lädt der Player nicht. Dann lokales Audio herunterladen (`npm run audio`).
- **Der YouTube-Modus hat nur fünf Geschwindigkeitsstufen: 0,5 / 0,75 / 1 / 1,25 / 1,5** — der Player akzeptiert Werte wie 0,65 nicht, sie werden auf die nächste Stufe gesetzt.
- **Eingebettete Wiedergabe enthält YouTube-Werbung** — während einer Anzeige läuft die Wiedergabezeit nicht weiter, die Satzschleife wartet auf das Ende der Anzeige.
- **Einige Videos erlauben keine Einbettung** — diese Aufnahmen melden Fehler 101/150.
- **Der Audio-Download kann auf YouTubes Bot-Erkennung treffen** — das Skript umgeht sie mit dem eingebetteten Client und Wiederholungen, verschärft YouTube die Richtlinie, kann aber `--cookies-from-browser` nötig werden.
- Die Zeitstempelgenauigkeit hängt von den Wort-Zeitstempeln der Originalseite ab; einzelne Füllwörter oder Versprecher passen nicht und werden aus den Nachbarn interpoliert, Satzgrenzen können also leicht verschoben sein.
- Die Pipeline hängt von der Seitenstruktur von Elon Musk Archive ab; ändert sich deren DOM, bricht das Parsing von `parsePage` und das Skript bricht mit Fehler ab, statt halbfertige Daten zu erzeugen.
- Bei einigen langen Videos haben die Übersetzungsseiten ein oder zwei Blöcke weniger als die englische Seite; diese Blöcke bleiben in der jeweiligen Sprache leer.
- Manche Einträge **haben auf der Quellseite keine Übersetzung**; deren Umschaltleiste zeigt nur `EN`.
- Die Icons werden mit `npm run icons` aus `assets/logo-source.png` nach `public/icons/` erzeugt. Das Ausgangsbild liegt außerhalb von `public/` und landet daher weder in `dist/` noch im Precache des Service Workers.

---

## Hinweise

Das Material stammt aus öffentlichen Reden, die Untertitel werden von Elon Musk Archive bereitgestellt. Dieses Projekt dient nur dem persönlichen Lernen: heruntergeladenes Audio und Untertitel bitte nicht weiterverbreiten.

Audio wird **vom Nutzer lokal heruntergeladen** und nicht mit dem Repository verteilt — `.gitignore` ignoriert standardmäßig `public/data/*.opus` und `public/data/*.json`. Nach einem Fork einfach selbst `npm run audio` ausführen.

