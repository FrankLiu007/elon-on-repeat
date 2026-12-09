# Elon on Repeat

[中文](README.cn.md) · [English](README.md) · **Français** · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Español](README.es.md)

> Un lecteur audio dédié à l'écoute intensive phrase par phrase. Les discours publics d'Elon Musk sont découpés en phrases, avec des sous-titres multilingues (zh / fr / de / ru / es) : boucle infinie sur une phrase, lecture continue, vitesse variable sans changer la hauteur du son, et mode écoute à l'aveugle.
>
> Le contenu et le lecteur tournent en local : pas de compte, pas de backend.

En une phrase : **le discours est découpé phrase par phrase ; par défaut le lecteur reste sur la même phrase et la répète, jusqu'à ce que chaque mot soit entendu avant de passer à la suivante.**

> Ce projet n'est affilié ni à Elon Musk ni à aucune de ses sociétés. Les contenus proviennent de discours publics ; les sous-titres sont compilés par [Elon Musk Archive](https://elonmuskarchive.org) et destinés à un usage personnel. Merci de ne pas redistribuer l'audio ni les sous-titres.

> **Source de lecture :** par défaut, le **lecteur YouTube intégré** (iframe) — aucun audio n'est téléchargé, la vidéo YouTube d'origine est lue directement dans la page, et les horodatages par phrase restent valables. L'audio `.opus` local reste disponible (quand le fichier existe) et il est prioritaire s'il est présent.

---

## Pourquoi Elon

Elon est mon héros — c'est la raison honnête d'existence de ce lecteur.

Et apprendre l'anglais, comme apprendre n'importe quoi, se résume à deux étapes : **choisir d'abord un contenu que l'on aime vraiment, puis le répéter à l'extrême.** Un contenu ennuyeux ne survit pas à la deuxième semaine, quelle que soit la méthode ; et sans répétition rien ne reste. Le matériel est donc choisi par affection avant tout — des discours que l'on a de toute façon envie de comprendre mot à mot. Le lecteur ne fait qu'une chose : rendre la répétition extrême peu coûteuse.

## Pourquoi la « boucle sur une phrase »

Le problème des longs discours : après une seule écoute on ne retient rien, et revenir en arrière ne tombe jamais sur la bonne phrase.

Ce lecteur découpe donc l'audio en phrases et, par défaut, **reste sur la même phrase et la répète** — on avance manuellement seulement quand chaque mot est entendu. Le sous-titre n'affiche que la phrase courante, pour qu'une pleine page de texte ne détourne pas l'attention.

## Source audio : audio local / YouTube intégré

Le lecteur accepte deux sources audio, **choisies matériel par matériel**, et le choix est mémorisé (il survit au rafraîchissement et au redémarrage). Le badge en haut est le bouton de bascule — un clic et l'on passe de l'une à l'autre.

| Cas | Badge affiché | Bascule possible ? | Vitesses |
| --- | --- | --- | --- |
| `.opus` local + id YouTube | « Audio local » / « YouTube intégré » | Oui, via le badge | Local 0.5 / 0.65 / 0.75 / 1 / 1.25 ; YouTube 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| id YouTube seul | « YouTube intégré » | Non | 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| `.opus` local seul | « Audio local » | Non | 0.5 / 0.65 / 0.75 / 1 / 1.25 |
| Ni l'un ni l'autre | « Aucune source » | Non | — sous-titres uniquement |

Les vitesses diffèrent parce que **le lecteur YouTube n'accepte qu'un jeu fixe de valeurs** — `setPlaybackRate(0.65)` est ramené de force à 0.5 ou 0.75 par le lecteur lui-même. L'audio local utilise le `playbackRate` natif, donc les paliers fins comme 0.65 ne sont possibles qu'en local.

### Comment choisir entre les deux

- **Audio local** — entièrement hors ligne, sans publicité, paliers de vitesse plus fins. Inconvénient : de l'espace disque.
- **YouTube intégré** — aucun espace disque, toujours la meilleure qualité. Inconvénients : connexion requise, publicités, moins de paliers de vitesse.

### Le coût de chacun

**YouTube intégré :**

- **Il faut pouvoir joindre `youtube.com`** — derrière un pare-feu ou un bloqueur, le lecteur intégré ne se charge pas (la page affiche un message).
- **Il y a les publicités YouTube** — pendant une pub, `getCurrentTime()` n'avance pas, et la boucle de phrase attend la fin de la publicité.
- **Les vidéos non intégrables ne se lisent pas** — quelques entrées renvoient le code 101/150.

**Audio local :**

- **Il faut télécharger à l'avance** — voir la section « Télécharger l'audio » ci-dessous.
- **Espace disque** — environ 2,2 Go pour l'ensemble.

**La piste peut être plus courte que la source :**

Pour quelques enregistrements, la vidéo YouTube est plus courte de quelques dizaines de secondes que la version ayant servi à l'alignement des horodatages sur le site source (générique coupé, etc.). Dans ce cas le script de téléchargement note un coefficient de correction (`timeScale`) et **les deux sources mettent l'axe temporel à l'échelle** — c'est bien la version YouTube qui est courte, et l'audio local provient de cette même version. Pour la grande majorité des enregistrements les deux concordent (écart inférieur à 0,1 %) et aucun coefficient n'est appliqué.

---

## Télécharger l'audio

L'audio n'est pas obligatoire — par défaut la lecture passe par YouTube intégré. Mais une fois téléchargé en local, on peut écouter entièrement hors ligne, avec des paliers de vitesse plus fins et sans publicité.

### Une seule commande

```bash
npm run audio
```

Elle récupère l'audio de tous les contenus pas encore téléchargés, le transcode au format de lecture et l'écrit dans `public/data/<id>.opus`.

### Dépendances

- **`ffmpeg`** — à installer soi-même et à mettre dans le `PATH` (sous Windows, `choco install ffmpeg`).
- **`yt-dlp`** — téléchargé automatiquement dans `.cache/bin/` au premier lancement, rien à faire.
- **Réseau** — il faut pouvoir joindre `youtube.com`.

### Paramètres

```bash
npm run audio -- --limit=5          # seulement 5 enregistrements pour essayer
npm run audio -- --id=xxx           # un seul enregistrement précis
npm run audio -- --concurrency=2    # nombre de tâches parallèles (défaut 3)
npm run audio -- --delay=2000       # délai entre deux tâches (ms)
npm run audio -- --force            # retélécharge même ce qui existe
npm run audio -- --redo=failed      # ne relance que les échecs précédents
```

### Reprise après interruption

La progression est écrite dans `.cache/audio-state.json`. En cas d'interruption, relancez simplement `npm run audio` : ce qui est déjà téléchargé est sauté.

### Format produit

```
public/data/<id>.opus               # mono 48kHz Opus 24kbps
```

Les 245 enregistrements / 219 heures occupent environ **2,2 Go** sur disque. Le téléchargement utilise la piste d'origine (environ 9,5 Go), conservée dans `.cache/audio-work/` et **non supprimée** — gardée pour vérification, et pour éviter `EBUSY` quand on supprime des fichiers sous Windows. Vous pouvez effacer tout ce répertoire si vous n'en avez pas besoin.

Une fois le téléchargement terminé, le script réécrit les champs `audio` / `audioBytes` de chaque `<id>.json` et synchronise `index.json` ; le lecteur sait ainsi que l'audio local existe, et la liste affiche la taille.

### Vous ne voulez plus de l'audio ?

Supprimez simplement `public/data/*.opus` : l'application revient automatiquement à YouTube intégré.

### À propos des limites de YouTube au téléchargement

YouTube pratique une détection de robots sur les téléchargements anonymes ; le client par défaut est refusé :

```
ERROR: Sign in to confirm you're not a bot.
```

Le script contourne cela avec `--extractor-args "youtube:player_client=tv_embedded"` (le client embarqué n'est pas soumis à cette limite), et en cas d'échec réessaie dans l'ordre `tv_embedded` → `mediaconnect` → défaut. Les erreurs transitoires `SSL: UNEXPECTED_EOF` passent presque toujours en 3 tentatives.

La piste téléchargée est strictement alignée sur les horodatages de la source — pour 239 enregistrements, l'id vidéo de `sourceUrl` correspond exactement à `ytId`, et la durée de l'audio transcodé diffère de moins de 0,1 % du `durationSec` du contenu.

Le script inclut aussi deux protections pour les longues vidéos :

- **Chien de garde** — si un téléchargement reste bloqué sur un fragment plus de 90 secondes, il est interrompu et relancé avec un autre client.
- **Écriture atomique** — le transcodage se fait d'abord dans `<id>.<client>.part.opus`, renommé seulement en cas de succès, pour que l'application ne lise jamais un fichier à moitié écrit.

> **L'audio est réservé à un usage personnel ; ne le redistribuez pas.** Source des sous-titres : [Elon Musk Archive](https://elonmuskarchive.org).

---

### Compléter les id vidéo YouTube

`scripts/fetch-yt-ids.mjs` extrait l'id vidéo de la page de l'entrée source et l'écrit dans le champ `ytId` de `<id>.json` et dans `index.json` :

```bash
npm run yt-ids                # ne complète que les manquants
node scripts/fetch-yt-ids.mjs --force    # tout récupérer à nouveau
node scripts/fetch-yt-ids.mjs --id=xxx   # traiter un seul enregistrement
```

Ordre d'extraction : d'abord chercher l'`<iframe src="...youtube...embed/VIDEO_ID">` de la page (c'est la vidéo que le site source utilise lui-même, donc forcément cohérente avec les horodatages), puis, en repli, parcourir tout le texte à la recherche de liens `watch?v=` / `youtu.be=`. Les résultats sont mis en cache dans `.cache/yt-ids.json`.

Sur les 251 enregistrements, **245** ont obtenu un id vidéo. Les 6 restants viennent de sources qui ne sont pas YouTube (Fox News, Fox Business, Apple Podcasts, etc.) : ni intégrables ni téléchargeables, seuls les sous-titres sont disponibles :

`hannity-solo-2025-musk`, `kudlow-doge-2025-musk`, `hannity-trump-musk-2025`, `jordan-peterson-2024-musk`, `recode-decode-with-kara-swisher-2018-11-02`, `spacex-2017-company-update`

---

## Fonctionnalités

- **Boucle sur une phrase** — la phrase se relit automatiquement à sa fin ; intervalle au choix : « enchaîné / 0,15 s / 0,4 s / 1 s »
- **Lecture continue** — à la fin d'une phrase, passage automatique à la suivante
- **Vitesse** — 0,5× / 0,65× / 0,75× / 1× / 1,25× (local) / 0,5× / 0,75× / 1× / 1,25× / 1,5× (YouTube), sans changer la hauteur du son
- **Double source audio** — audio local / YouTube intégré, mémorisé par enregistrement, bascule en un clic sur le badge du haut
- **Comparaison multilingue** — texte anglais original + une traduction, changeable à tout moment ; traduction désactivée par défaut, activable au besoin
- **Mode écoute à l'aveugle** — aucun texte de phrase affiché, seulement les commandes de lecture ; idéal pour vérifier qu'on a vraiment compris
- **Saut par clic** — cliquez sur n'importe quelle phrase de la liste pour la lire depuis là
- **Favoris de phrases** — cliquez sur ☆ à droite d'une phrase (ou appuyez sur `F`) pour l'enregistrer ; cliquez ensuite sur un favori pour revenir au contenu d'origine et continuer à la boucler
- **Épinglage de contenus** — le 📌 à droite d'une ligne (ou dans l'en-tête du lecteur) épingle un contenu en haut de la liste ; plusieurs épingles possibles, la plus récente en premier, et les contenus épinglés ont leur propre bloc au lieu d'être répétés dans la liste
- **Recherche de contenus** — un champ de filtre en haut de la liste pour trouver un contenu par titre parmi 251
- **Indicateur de progression** — chaque ligne affiche « reprendre · phrase N » pour savoir où vous en étiez
- **Mémoire de progression** — à la réouverture, retour à la phrase, aux préférences et à la source audio laissées la dernière fois
- **Clavier** — voir les raccourcis ci-dessous

### Langues prises en charge

La source des sous-titres, [Elon Musk Archive](https://elonmuskarchive.org), propose six langues :

| Langue | Code | Bouton de bascule |
| --- | --- | --- |
| Anglais (original) | `en` | `EN` |
| Chinois | `zh` | `中文` |
| Français | `fr` | `Français` |
| Allemand | `de` | `Deutsch` |
| Russe | `ru` | `Русский` |
| Espagnol | `es` | `Español` |

- L'anglais est l'**original** ; les cinq autres sont des traductions fournies par le site — on change via la rangée « affichage ».
- La couverture des traductions varie selon l'enregistrement — le sélecteur ne liste que les langues **réellement présentes** ; les blocs sans traduction restent vides, le reste s'affiche normalement.
- Changer de traduction n'interrompt pas la lecture audio ; les deux jeux de sous-titres partagent les mêmes horodatages par phrase.

### Raccourcis

| Touche | Action |
| --- | --- |
| `Space` | Lecture / pause |
| `←` `→` | Phrase précédente / suivante |
| `R` | Réécouter la phrase courante |
| `H` | Basculer l'écoute à l'aveugle |
| `F` | Ajouter / retirer la phrase courante des favoris |
| `L` | Faire défiler la langue de traduction (anglais → chinois → français → …) |

---

## Démarrage rapide

```bash
npm install
npm run dev          # http://127.0.0.1:5180
```

`public/data/` contient déjà deux contenus, dont l'enregistrement SpaceX avec l'audio complet : après installation des dépendances, l'écoute est immédiate.

Pour télécharger l'audio en lot (écoute hors ligne, paliers de vitesse plus fins), lancez :

```bash
npm run audio        # nécessite ffmpeg, voir la section « Télécharger l'audio »
```

Build de production :

```bash
npm run build        # sortie dans dist/
npm run preview
```

Nécessite Node `^20.19.0 || >=22.12.0` (exigence de Vite 8). Le build référence les ressources par chemins relatifs (`base: './'`), il peut donc être déposé dans n'importe quel répertoire statique et ouvert directement.

---

## Créer de nouveaux contenus

Les contenus ne sont pas écrits à la main : `scripts/build-data.mjs` les récupère depuis [Elon Musk Archive](https://elonmuskarchive.org) :

```bash
npm run data spacex-2026-company-update
npm run data <id-a> <id-b>          # plusieurs d'un coup
npm run data <id> --no-audio        # sous-titres seulement, sans audio
npm run data <id> --langs=zh,fr     # ne récupérer que ces traductions
npm run data <id> --force           # retélécharger aussi l'audio (par défaut réutilise l'.opus existant)
```

`<id>` est le segment de l'URL de l'entrée sur Elon Musk Archive, par exemple `https://elonmuskarchive.org/video/spacex-2026-company-update` correspond à `spacex-2026-company-update`.

### Téléchargement en lot

Pour récupérer beaucoup d'enregistrements d'un coup, utilisez `scripts/fetch-catalog.mjs` (`npm run data:all`) :

```bash
npm run data:all                          # interviews + keynotes, sous-titres seulement
npm run data:all -- --type=keynotes       # keynotes seulement
npm run data:all -- --limit=20            # essayer 20 d'abord
npm run data:all -- --langs=zh            # traduction chinoise seulement
npm run data:all -- --audio               # télécharger aussi l'audio
npm run data:all -- --delay=2000          # délai entre deux tâches (ms)
npm run data:all -- --concurrency=4     # nombre de tâches parallèles
npm run data:all -- --retry=3           # nombre de tentatives en cas d'échec
npm run data:all -- --redo=failed         # ne relancer que les échecs précédents
```

- **Reprenable** : la progression est écrite dans `.cache/catalog-state.json` ; une relance saute les entrées terminées et retente automatiquement les échecs.
- **Concurrent** : le site source annonce « pas de limite de débit » ; réglez la concurrence avec `--concurrency=N` (défaut 3). Chaque tâche récupère en interne 6 pages de langue en parallèle, donc la concurrence ne devrait pas dépasser 5 ; les échecs réseau ponctuels sont retentés automatiquement.
- La liste des entrées vient de l'API de catalogue du site (`/agents/index`), les id ne sont pas assemblés à la main — un id mal saisi renvoie directement un 404.
- Les entrées sans horodatages au niveau du mot sont ignorées (elles ne permettent pas le positionnement par phrase).
- Par défaut seuls les sous-titres sont générés (environ 15-25 Mo) ; l'audio s'ajoute via `--audio` ou plus tard. Les `.opus` existants sont réutilisés, donc relancer les traductions ne retélécharge pas l'audio.

### Ce que fait le pipeline

1. **Récupérer les sous-titres** — sur la page anglaise chaque mot est un `<span>`, reconstitué en phrases d'après la ponctuation de fin de phrase ; sur les pages de traduction chaque phrase est un `<span>`, pris directement.
2. **Aligner les langues** — les URL des pages de traduction sont `/{lang}/video/{id}` (`lang` ∈ `zh|fr|de|ru|es`), et leur structure est **identique** à la page anglaise : mêmes blocs de « bouton de lecture », et le nombre de phrases dans chaque bloc correspond un à un au découpage anglais. L'alignement se fait donc par « bloc + index de phrase dans le bloc ».
   - Les boutons de lecture sont identifiés par la classe `select-text` — l'`aria-label` est localisé (`Play from here` / `从这里播放` / `Lire à partir d'ici` / …), donc peu fiable.
   - Nombre de blocs différent → toute la langue est écartée ; nombre de phrases différent dans quelques blocs → seuls ces blocs restent vides, le reste continue.
   - Certaines entrées **n'ont aucune traduction** ; leur page de traduction renvoie l'anglais original (structure identique à la page anglaise, « un mot par span » dans les blocs). Le pipeline le détecte et écarte ces langues, pour ne jamais faire passer de l'anglais pour une traduction.
3. **Analyse de repli** — deux types de pages « non standard » du site source sont traités en dégradation gracieuse plutôt qu'en erreur :
   - **Entrées audio uniquement** : pas de bouton de lecture par phrase, le corps est fait de paragraphes `<p>`. Le pipeline découpe par paragraphe ; l'anglais et les traductions restent au niveau du paragraphe, une granularité cohérente pour l'alignement.
   - **Entrées au corps corrompu** : le corps est le même texte répété et mélangé, ce qui provoque de gros décalages d'alignement. Les horodatages au niveau du mot sont eux-mêmes propres, donc quand le décalage dépasse 25 % le pipeline reconstruit les phrases directement depuis le flux de mots (horodatages issus du flux, sans alignement), et les traductions restent vides car la structure de blocs est inutilisable.
4. **Horodatages au niveau du mot** — récupérés par pages via `/agents/excerpt` ; comme les frontières de page s'étendent vers l'extérieur par phrase, les mêmes mots reviennent plusieurs fois, d'où une déduplication par `(mot, temps de début)`.
5. **Alignement** — alignement glouton de l'ordre des mots de chaque phrase anglaise sur le flux de mots audio, en autorisant quelques mots sautés, pour obtenir les temps de début et de fin. Les phrases non appariées sont comblées par interpolation entre voisines, sans laisser de trou.
6. **Télécharger l'audio** — `yt-dlp` récupère la piste brute, `ffmpeg` transcode en Opus mono 48 kHz (24 kbps).
7. **Validation** — nombre de phrases cohérent, temps monotones sans retour en arrière, phrases sans chevauchement, dernière phrase dans la durée de l'audio. Les problèmes donnent un avertissement mais n'interrompent pas.
8. **Monotonisation** — quelques entrées ont des horodatages au niveau du mot légèrement régressifs, faisant revenir les phrases en arrière ou se chevaucher. Avant l'écriture, tout est aplati : `start` non décroissant, `end >= start`, `start` de la phrase suivante `>=` `end` de la précédente. Les fichiers déjà générés peuvent aussi être nettoyés séparément avec `node scripts/fix-timings.mjs` (sans nouvelle récupération).

### Outils externes requis

- `yt-dlp` : téléchargé automatiquement dans `.cache/bin/` au premier lancement, réutilise le cache existant
- `ffmpeg` : à installer soi-même et à mettre dans le `PATH` ; le script ne le télécharge pas
- Réseau : accès à `elonmuskarchive.org` et aux sources audio YouTube / X

### Artefacts générés

```
public/data/
├── index.json                          # index des contenus, lu par la page de liste
├── spacex-2026-company-update.json     # multilingue phrase par phrase + horodatages
└── spacex-2026-company-update.opus     # audio complet transcodé
```

L'index est écrit de façon **incrémentale** : chaque exécution ne met à jour que les entrées produites cette fois, les autres sont conservées.

## Format des données

### `index.json`

La page de liste n'a besoin que des métadonnées, pas des phrases, donc c'est très léger :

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

Un `audio` à `null` signifie que l'enregistrement n'a pas d'audio local ; si `ytId` a une valeur, l'intégration YouTube est utilisée.
Si les deux sont vides, seuls les sous-titres sont disponibles.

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

- `start` / `end` sont en secondes, arrondis à deux décimales
- `tr` regroupe les traductions indexées par langue ; si une traduction manque, la clé est absente (le front décide de l'affichage selon la présence de la clé)
- `languages` liste les langues réellement disponibles pour l'enregistrement ; le sélecteur du front se dessine directement à partir de là
- `ytId` est l'id de la vidéo YouTube correspondante ; avec lui le lecteur intégré fonctionne sans audio local
- `audio` est le nom du fichier audio local (`<id>.opus`), `null` signifie pas encore téléchargé
- `timeScale` est le coefficient de correction de l'axe temporel. Pour quelques enregistrements la vidéo YouTube est plus courte que la version ayant servi à l'alignement (intro coupée), et les horodatages des deux sources doivent être multipliés par lui pour tomber sur la piste. Normalement 1 ou absent.- `orphans` est le nombre de mots non appariés pendant l'alignement ; plus petit = alignement meilleur
- `speaker` peut être `null`

### Compatibilité avec l'ancien format

Les premières versions n'avaient qu'un champ `zh` par phrase. Le front normalise désormais automatiquement `sentence.zh` en `sentence.tr.zh`, et déduit `languages` des traductions réellement présentes quand il manque, si bien que les anciens contenus s'affichent correctement sans relancer le pipeline.

---

## Source des contenus et fork

La source par défaut est [Elon Musk Archive](https://elonmuskarchive.org) : les trois parties de `scripts/build-data.mjs` — `const API`, `parsePage`, et la récupération paginée des horodatages via `/agents/excerpt` — sont écrites pour la structure de cette page.

Côté lecteur, la source est totalement transparente — il ne lit que `public/data/index.json` plus un `<id>.json` / `<id>.opus` par enregistrement. **Donc après un fork, pour passer aux discours de quelqu'un d'autre, il suffit de produire des fichiers de même forme que dans la section « Format des données » ; le front n'a pas une ligne à changer.** Le « Elon » du nom désigne la source actuelle, pas une limite d'architecture.

La source audio aussi est remplaçable — `scripts/fetch-audio.mjs` récupère aujourd'hui depuis YouTube ; pour une autre source, il suffit de modifier les fonctions `resolveSource()` et `downloadRaw()`.

## Structure du projet

```
elon-on-repeat/
├── index.html
├── vite.config.ts
├── scripts/
│   ├── build-data.mjs          # pipeline de contenus (une entrée)
│   ├── fetch-catalog.mjs       # récupération en lot (reprenable)
│   ├── fetch-yt-ids.mjs        # compléter les id vidéo YouTube (lecture intégrée)
│   ├── fetch-audio.mjs         # télécharger l'audio + transcoder (reprenable)
│   └── fix-timings.mjs         # nettoyer seulement les horodatages des fichiers existants, sans refetch
├── public/data/                # contenus générés (copiés tels quels dans dist)
└── src/
    ├── App.tsx                 # vues liste / lecteur + persistance
    ├── data.ts                 # chargement des contenus (cache au niveau module) + normalisation de l'ancien format
    ├── storage.ts              # préfixe des clés localStorage + repli sur l'ancienne clé
    ├── types.ts                # Sentence / Track / Library / Lang
    ├── yt.ts                   # enrobage minimal de l'API YouTube IFrame
    ├── styles.css
    ├── hooks/
    │   ├── usePlayer.ts        # cœur de lecture audio local : boucle, vitesse, saut
    │   ├── useYTPlayer.ts      # montage et cycle de vie de l'instance du lecteur YouTube
    │   └── useYTPlayback.ts    # moteur de boucle YouTube (même interface que usePlayer)
    └── components/
        ├── TrackPicker.tsx     # liste des contenus
        ├── PlayerScreen.tsx    # vue de lecture (commune aux deux sources)
        ├── Controls.tsx        # mode / vitesse / intervalle / affichage / langue
        ├── PlayerBar.tsx       # barre de lecture
        ├── TranscriptList.tsx  # liste des sous-titres
        └── YouTubeMedia.tsx    # zone vidéo YouTube
```

### Quelques points clés du lecteur

- **Détection de fin de phrase par `requestAnimationFrame`, pas par `timeupdate`** — ce dernier ne tourne qu'à environ 4 Hz, ce qui retarde la fin de phrase de dizaines à centaines de ms et rend la boucle pâteuse.
- **60 ms d'amorce en début de phrase, retour 80 ms avant la fin** — pour ne pas manger la première consonne ni déborder sur le silence final.
- **L'effet qui pilote la boucle dépend de `track`** — l'élément `<audio>` n'est rendu que s'il y a un contenu ; au premier montage il n'existe pas encore, et sans relancer l'effet la ref n'est jamais obtenue, donc la boucle ne démarre jamais.
- **L'attente d'intervalle passe avant le test de pause** — sur le chemin « lecture → pause → attente → relecture » l'audio est en pause, donc tester `paused` d'abord sortirait tout de suite.
- **La langue de traduction reste hors de la logique de lecture** — le multilingue n'est qu'un autre affichage des mêmes phrases, sans lien avec les horodatages, donc changer de langue n'interrompt jamais la lecture.
- **Les deux moteurs de lecture partagent une interface** — `usePlayer` (local) et `useYTPlayback` (YouTube) exposent les mêmes champs ; l'App en choisit un selon la source, les couches supérieures ignorent la différence.
- **`YT.Player` prend la main sur son nœud de montage** — React ne rend donc qu'un wrapper, l'iframe réelle est créée dynamiquement par le hook ; au démontage elle est `destroy()` manuellement et le wrapper vidé, sinon React et YT se disputent le même DOM.
- **Les seeks sont différés tant que le lecteur YouTube n'est pas prêt** — le lecteur intégré ne peut pas chercher avant que l'iframe soit là, donc l'instant visé est mémorisé puis appliqué une fois prêt.
- **Les paliers de vitesse YouTube sont fixes** — `setPlaybackRate(0.65)` est ramené à 0.5 ou 0.75, donc les boutons de vitesse diffèrent entre le mode YT et le mode local.
- **L'index doit être transporté lors du changement de source** — changer de moteur reconstruit le lecteur, et sans `initialIndex` explicite il revient à la phrase d'ouverture.
- **Décider avec `effectiveSource`, pas avec la valeur stockée** — le `source` stocké n'est mis à jour qu'au re-render, donc deux clics rapprochés calculent la même cible.
- **L'axe temporel doit être corrigé par `timeScale`** — pour quelques enregistrements la vidéo YouTube est plus courte que la version d'alignement, donc les deux pistes sont courtes et les horodatages doivent suivre. La mise à l'échelle vit dans `trackForSource()` de `data.ts`, sans toucher au contenu original.
- **Quand la piste est finie mais pas la phrase** — il faut revenir en arrière et relire, sinon la boucle se bloque (en local `audio.ended`, en YouTube `getPlayerState() === ENDED`).

### Stockage local

| Clé | Contenu |
| --- | --- |
| `elon-on-repeat:last-track` | id du dernier contenu écouté |
| `elon-on-repeat:last-index:<id>` | phrase atteinte dans ce contenu |
| `elon-on-repeat:source:<id>` | source audio utilisée pour ce contenu (`local` / `youtube`) |
| `elon-on-repeat:prefs` | vitesse, mode, intervalle de boucle, préférences d'affichage, langue de traduction courante |
| `elon-on-repeat:favorites` | phrases mises en favori (tableau JSON d'instantanés : texte / contenu / index de phrase / horodatage) |

Toutes les lectures/écritures passent par `src/storage.ts`, le préfixe est centralisé là — le renommer ne touche qu'une constante. À la lecture, un repli unique sur l'ancien préfixe `elon-loop:` évite de perdre la progression enregistrée ; l'écriture n'utilise que le nouveau préfixe.

---

## Limitations connues

- **La lecture intégrée exige l'accès à youtube.com** — derrière un pare-feu ou un bloqueur, le lecteur ne se charge pas. Dans ce cas, téléchargez l'audio local (`npm run audio`).
- **Le mode YouTube n'a que cinq paliers de vitesse : 0,5 / 0,75 / 1 / 1,25 / 1,5** — le lecteur n'accepte pas des valeurs comme 0,65, il les ramène au palier le plus proche.
- **La lecture intégrée comporte les publicités YouTube** — le temps de lecture n'avance pas pendant une pub, donc la boucle de phrase attend la fin.
- **Quelques vidéos interdisent l'intégration** — ces enregistrements renvoient l'erreur 101/150.
- **Le téléchargement audio peut heurter la détection de robots de YouTube** — le script la contourne via le client embarqué et réessaie, mais si YouTube durcit sa politique il faudra peut-être `--cookies-from-browser`.
- La précision des horodatages dépend de ceux fournis par la page d'origine ; quelques mots de remplissage ou lapsus ne s'apparient pas et sont interpolés depuis les voisins, donc les frontières de phrase peuvent être légèrement décalées.
- Le pipeline dépend de la structure des pages d'Elon Musk Archive ; si leur DOM change, l'analyse de `parsePage` casse et le script s'arrête avec une erreur plutôt que de produire des données à moitié faites.
- Les pages de traduction de quelques longues vidéos ont un ou deux blocs de moins que la page anglaise ; ces blocs restent vides dans la langue concernée.
- Certaines entrées **n'ont pas de traduction** sur le site source ; le sélecteur n'y affiche que `EN`.
- Les icônes sont générées par `npm run icons` depuis `assets/logo-source.png` vers `public/icons/`. L'image source n'est pas dans `public/`, donc elle n'est ni copiée dans `dist/` ni précachée par le Service Worker.

---

## Notes

Les contenus viennent de discours publics, les sous-titres sont fournis par Elon Musk Archive. Ce projet sert uniquement à un usage personnel : ne pas redistribuer l'audio ni les sous-titres téléchargés.

L'audio est **téléchargé localement par l'utilisateur** et n'est pas distribué avec le dépôt — `.gitignore` ignore par défaut `public/data/*.opus` et `public/data/*.json`. Après un fork, lancez simplement `npm run audio`.

