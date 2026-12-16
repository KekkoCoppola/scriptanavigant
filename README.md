# ScriptaNavigant

Un messaggio in bottiglia per le bomboniere di laurea. Ogni bomboniera ha un tag NFC con un link
diverso (`https://kekkocoppola.github.io/scriptanavigant/?b=CODICE`). Chi lo apre scrive un
messaggio su una pergamena, la arrotola, la mette nella bottiglia e la lancia in mare. Per 365
giorni vede solo la bottiglia che naviga: il messaggio è illeggibile, anche aggirando la grafica.
Quando la bottiglia arriva a riva si può rileggere il messaggio e lanciarne uno nuovo, e il ciclo
ricomincia. Nessun login.

La manutenzione annuale è in [MANUTENZIONE.md](MANUTENZIONE.md).

## Come funziona

- **Sito**: HTML, CSS e moduli JavaScript nativi in `docs/`, pubblicati da GitHub Pages
  (cartella `/docs` del branch `main`). Nessuna compilazione, nessun framework, nessuna CDN.
  L'unica chiamata di rete è verso Firestore.
- **Dati**: Cloud Firestore, progetto Firebase `scriptanavigant`, database `(default)` in `eur3`,
  piano Spark (gratuito, nessuna carta collegata).
- **Blocco temporale**: lo impongono le regole del database (`firestore.rules`) con l'ora del
  server (`request.time`), non la grafica e non l'orologio del telefono.

### Dati

```
bottiglie/{codice}                 codice: 16 caratteri [A-Za-z0-9]
  viaggio        int               0 = mai lanciata; n = numero dell'ultimo messaggio
  partenza       timestamp | null  ora del server del lancio
  durataSecondi  int               365 giorni (120 secondi per le bottiglie di prova)

bottiglie/{codice}/messaggi/{n}    n = 1, 2, 3, ...
  testo          string            da 1 a 2000 caratteri
  creato         timestamp         ora del server
```

### Regole, in breve

- Lo stato di una bottiglia si legge sempre; le bottiglie non si possono elencare, creare o cancellare
  dal sito (le crea solo `strumenti/genera-codici.mjs`).
- Il messaggio `n` si legge solo se `n < viaggio`, oppure se `n == viaggio` e la bottiglia è arrivata.
- Un lancio è una scrittura atomica: crea il messaggio `viaggio + 1` e aggiorna la bottiglia con
  `viaggio + 1` e `partenza = ora del server`. È permesso solo alla prima volta o dopo l'arrivo.
- Messaggi e bottiglie non si modificano né si cancellano. Ogni altro percorso è chiuso.

## Struttura

```
docs/                  sito pubblicato
  index.html, css/base.css
  js/main.js           avvio, stato, bozza, errori
  js/stato.js          calcolo pergamena / viaggio / spiaggia (funzioni pure)
  js/dati.js           unico modulo che parla con Firestore
  js/config.js         configurazione pubblica dell'app web; in locale usa l'emulatore
  js/demo.js           anteprima delle scene con ?demo, senza rete
  js/scene/            una scena per file (segnaposto)
  vendor/firebase.js   SDK Firebase (app + firestore/lite) impacchettato
firestore.rules        regole di sicurezza
test/                  test dello stato e delle regole
strumenti/             genera-codici, backup, impacchetta-firebase
```

## Sviluppo in locale

Servono Node 24.12 o successivo e, per l'emulatore, Java 21 o successivo (`JAVA_HOME`).

```
npm ci
npm test                 # test dello stato + test delle regole sull'emulatore
npm run emulatore        # emulatore Firestore su 127.0.0.1:8080 (progetto demo-scriptanavigant)
python -m http.server 8000 --bind 127.0.0.1 -d docs
```

Su `localhost` e `127.0.0.1` il sito usa **sempre** l'emulatore: non può toccare la produzione.
Per una bottiglia di prova sull'emulatore (PowerShell):

```
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
node strumenti/genera-codici.mjs --prova --base-url http://localhost:8000/ --conferma
```

Modalità demo, senza rete (funziona anche sul sito pubblicato):
`?demo=pergamena` (`&esito=errore`), `?demo=lancio`, `?demo=viaggio&p=0.4`, `?demo=spiaggia`,
`?demo=errore&tipo=mancante|non-valido|rete|servizio`.

## Grafica

Le scene in `docs/js/scene/` sono segnaposto essenziali. Ognuna esporta
`monta(contenitore, contesto, azioni)` e restituisce una funzione che la smonta.

- `contesto`: `viaggio`, `partenza`, `arrivo`, `progresso` (0–1), `messaggio`, `precedenti`,
  `errore`, `bozza`.
- `azioni`: `lancia(testo)`, `apriMessaggio()`, `nuovoMessaggio()`, `avanti()`, `salvaBozza(testo)`.

Vincoli da mantenere: testi inseriti solo con `textContent` (mai `innerHTML`), nessuna risorsa
esterna (font, immagini e suoni vanno copiati dentro `docs/`), rispetto di `prefers-reduced-motion`.

## Script (in `strumenti/`)

In produzione usano la chiave di servizio `~/.scriptanavigant/chiave-servizio.json`, che non
viene mai stampata. Con `FIRESTORE_EMULATOR_HOST` impostata lavorano sull'emulatore. Senza
`--conferma` mostrano solo il riepilogo e non scrivono nulla.

- `genera-codici.mjs --quanti N [--scorta M] [--giorni G] --base-url URL`: crea i codici in
  `~/.scriptanavigant/codici.csv` e poi le bottiglie. `--prova` crea una bottiglia da 120 secondi.
  Non sovrascrive mai una bottiglia esistente; rilanciato con le stesse opzioni completa solo
  quelle mancanti.
- `backup.mjs`: salva bottiglie e messaggi in `~/.scriptanavigant/backup/AAAA-MM-GG.json`.
  `--ripristina FILE [--conferma]` ricrea solo i documenti mancanti.
- `impacchetta-firebase.mjs` (`npm run impacchetta`): rigenera `docs/vendor/firebase.js`.

## Pubblicare

- **Sito**: commit e push su `main`; GitHub Pages si aggiorna in 1–2 minuti.
- **Regole**: prima `npm test` (devono passare tutti), poi
  `npx firebase deploy --only firestore:rules`.

## Segreti

Il repo è pubblico e non contiene segreti. Elenco dei codici, chiave di servizio e backup stanno
fuori, in `~/.scriptanavigant/`. La configurazione in `docs/js/config.js` è pubblica per natura:
la protezione sono le regole.
