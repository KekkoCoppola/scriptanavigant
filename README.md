# ScriptaNavigant

Un messaggio in bottiglia per le bomboniere di laurea. Ogni bomboniera ha un tag NFC con un link
diverso (`https://kekkocoppola.github.io/scriptanavigant/?b=CODICE`). Chi lo apre scrive un
messaggio su una pergamena e sceglie quando ritrovarla: fra 6 mesi, 1 anno o 2 anni. Poi la arrotola,
la mette nella bottiglia e la lancia in mare. Fino all'arrivo vede solo la bottiglia che naviga: il
messaggio è illeggibile, anche aggirando la grafica.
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
  durataSecondi  int               scelta al lancio: 182, 365 o 730 giorni (prova: 60, 120 o 240 s)
  mare           string            id della sua voce nel registro del mare (solo bottiglie vere)

bottiglie/{codice}/messaggi/{n}    n = 1, 2, 3, ...
  testo          string            da 1 a 2000 caratteri
  creato         timestamp         ora del server

mare/{id}                          registro pubblico: id casuale di 20 caratteri, non deriva dal codice
  partenza       timestamp | null  copia della partenza della bottiglia
  durataSecondi  int               copia della durata
```

Il registro serve solo alla grafica del viaggio: sullo sfondo si vedono le bottiglie degli altri
in mare in quel momento (fino a 19, ognuna sempre nello stesso posto) e il contatore
"Bottiglie in mare: N". Non contiene codici né testi.

### Regole, in breve

- Lo stato di una bottiglia si legge sempre; le bottiglie non si possono elencare, creare o cancellare
  dal sito (le crea solo `strumenti/genera-codici.mjs`).
- Il messaggio `n` si legge solo se `n < viaggio`, oppure se `n == viaggio` e la bottiglia è arrivata.
- Un lancio è una scrittura atomica: crea il messaggio `viaggio + 1` e aggiorna la bottiglia con
  `viaggio + 1`, `partenza = ora del server` e `durataSecondi` scelta tra le tre della sua famiglia
  (di prova se la durata attuale è sotto un'ora, altrimenti vera). È permesso solo alla prima volta o dopo l'arrivo.
- Il registro `mare` si legge e si elenca; il sito aggiorna solo `partenza` (ora del server) e
  `durataSecondi` (una delle tre vere), nella stessa scrittura del lancio. Le voci le crea solo
  uno script; il campo `mare` della bottiglia non si cambia dal sito.
- Messaggi e bottiglie non si modificano né si cancellano. Ogni altro percorso è chiuso.

## Struttura

```
docs/                  sito pubblicato
  index.html
  css/base.css         aspetto comune: font, colori, tasti di legno, cartigli di pergamena
  css/mondo.css        scene 3D: solo posizioni e parti 3D
  fonts/               Marck Script e IM Fell English (.woff2) con le licenze OFL
  js/main.js           avvio, stato, bozza, errori; sceglie scene 3D o semplici
  js/stato.js          calcolo pergamena / viaggio / spiaggia (funzioni pure)
  js/dati.js           unico modulo che parla con Firestore
  js/config.js         configurazione pubblica dell'app web; in locale usa l'emulatore
  js/demo.js           anteprima delle scene con ?demo, senza rete
  js/scene/            scene semplici, una per file (senza 3D)
  js/scene3d/          le stesse scene sopra il mondo 3D, con i minigiochi
  js/mondo/            mondo 3D: cielo, mare, spiagge, bottiglia, camera, audio, logica pura
  audio/               onde, gabbiani, splash (.m4a) e CREDITI.txt
  vendor/firebase.js   SDK Firebase (app + firestore/lite) impacchettato
  vendor/three.js      parti di Three.js usate dal mondo, impacchettate
firestore.rules        regole di sicurezza
test/                  test dello stato, del mondo (logica pura), dello stile e delle regole
strumenti/             genera-codici, collega-mare, backup, impacchetta-firebase, impacchetta-three
```

## Sviluppo in locale

Servono Node 24.12 o successivo e, per l'emulatore, Java 21 o successivo (`JAVA_HOME`).

```
npm ci
npm test                 # test dello stato, del mondo, dello stile e delle regole sull'emulatore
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
`?demo=pergamena` (`&esito=errore`), `?demo=lancio`, `?demo=viaggio&p=0.4` (`&altre=0..19` bottiglie
degli altri sullo sfondo, `&altre=errore` registro illeggibile),
`?demo=spiaggia` (`&testo=...`, `&esito=errore`), `?demo=errore&tipo=mancante|non-valido|rete|servizio`.
Si combinano con `&semplice` per vedere le scene senza 3D.

## Grafica

Il sito ha due serie di scene con lo stesso contratto: ognuna esporta
`monta(contenitore, contesto, azioni)` e restituisce una funzione che la smonta.

- `contesto`: `viaggio`, `partenza`, `arrivo`, `progresso` (0–1), `messaggio`, `precedenti`,
  `errore`, `bozza`; le scene 3D ricevono anche `mondo`.
- `azioni`: `lancia(testo)`, `apriMessaggio()`, `nuovoMessaggio()`, `avanti()`, `salvaBozza(testo)`.

**Stile.** Una regola sola, uguale in tutte le scene: ciò che si tocca è di legno (`button`,
`button.secondario`, `button.tondo`), ciò che si legge è di pergamena (`.cartiglio`,
`.cartiglio.piccolo` e il foglio). L'aspetto sta tutto in `css/base.css`; `css/mondo.css` non
ridisegna i tasti. Titoli, tasti e messaggi sono in corsivo (Marck Script), note e date in
IM Fell English. Le trame del legno e della carta le disegna il codice (`js/mondo/legno.js`,
`js/mondo/foglio.js`); nelle scene semplici restano colori e sfumature. `test/stile.test.mjs`
controlla contrasti (almeno 4,5:1), font e classi.

**Mondo 3D** (`js/mondo/`, `js/scene3d/`). Un solo canvas fisso dietro l'interfaccia, creato una
volta e riusato da tutte le scene: spiaggia di partenza, spiaggia d'arrivo (specchiata, al
tramonto), mare aperto. La bottiglia si raccoglie, la pergamena si sfila e si srotola nel foglio
dove si scrive; dopo la conferma (e solo se il server ha salvato) si spinge il tappo e si lancia
con una fionda; la camera segue la bottiglia in mare e resta di lato mentre le onde la portano.
All'arrivo la bottiglia è conficcata nella sabbia, col tappo: si stappa e si legge. Ogni
minigioco ha un pulsante che fa la stessa cosa con un tocco. La logica pura (stati delle scene,
volo, galleggiamento, gesti) è in moduli senza Three.js, coperti da `test/mondo.test.mjs`.

**Scene semplici** (`js/scene/`). Solo HTML e CSS. Si usano senza WebGL2, con "riduci movimento"
attivo nel telefono, oppure aggiungendo `?semplice` al link. In quel caso Three.js e l'audio non
vengono nemmeno scaricati.

**Prestazioni.** Primo caricamento circa 300 KB compressi (Three.js 134 KB, font 73 KB, Firebase 38 KB);
l'audio (circa 120 KB) si scarica dopo il primo tocco. Densità dei pixel al massimo 2 (1,5 se il
telefono rallenta), 60 fotogrammi al secondo nelle interazioni e 30 nel viaggio; a scheda
nascosta o telefono bloccato non si disegna e l'audio è sospeso.

**Three.js** si aggiorna con `npm run impacchetta:three`: impacchetta in `docs/vendor/three.js` solo
i nomi elencati in `USATI` dentro `strumenti/impacchetta-three.mjs` (aggiungere lì un nome prima
di usarlo) e il risultato si committa.

Vincoli da mantenere: testi inseriti solo con `textContent` (mai `innerHTML`), nessuna risorsa
esterna (font, immagini e suoni vanno copiati dentro `docs/`, con la licenza: suoni in
`docs/audio/CREDITI.txt`, font in `docs/fonts/OFL-*.txt`), rispetto di `prefers-reduced-motion`.

## Script (in `strumenti/`)

In produzione usano la chiave di servizio `~/.scriptanavigant/chiave-servizio.json`, che non
viene mai stampata. Con `FIRESTORE_EMULATOR_HOST` impostata lavorano sull'emulatore. Senza
`--conferma` mostrano solo il riepilogo e non scrivono nulla.

- `genera-codici.mjs --quanti N [--scorta M] --base-url URL`: crea i codici in
  `~/.scriptanavigant/codici.csv` e poi le bottiglie. `--prova` crea una bottiglia da 120 secondi.
  Non sovrascrive mai una bottiglia esistente; rilanciato con le stesse opzioni completa solo
  quelle mancanti. Collega le bottiglie vere al registro del mare.
- `collega-mare.mjs`: collega al registro del mare le bottiglie vere che non lo sono (quelle create
  prima del registro) e ripara i collegamenti rotti, per esempio dopo un ripristino. Rilanciarlo non
  cambia nulla.
- `backup.mjs`: salva bottiglie e messaggi in `~/.scriptanavigant/backup/AAAA-MM-GG.json`.
  `--ripristina FILE [--conferma]` ricrea solo i documenti mancanti.
- `impacchetta-firebase.mjs` (`npm run impacchetta`): rigenera `docs/vendor/firebase.js`.
- `impacchetta-three.mjs` (`npm run impacchetta:three`): rigenera `docs/vendor/three.js`.

## Pubblicare

- **Sito**: commit e push su `main`; GitHub Pages si aggiorna in 1–2 minuti.
  GitHub Pages fa tenere i file in cache ai browser per 10 minuti: chi ha aperto il sito poco
  prima può vedere la versione vecchia (o un misto) finché non ricarica la pagina dopo quel tempo.
- **Regole**: prima `npm test` (devono passare tutti), poi
  `npx firebase deploy --only firestore:rules`.

## Segreti

Il repo è pubblico e non contiene segreti. Elenco dei codici, chiave di servizio e backup stanno
fuori, in `~/.scriptanavigant/`. La configurazione in `docs/js/config.js` è pubblica per natura:
la protezione sono le regole.
