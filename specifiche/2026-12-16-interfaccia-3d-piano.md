# Interfaccia 3D: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** sostituire le scene segnaposto con un gioco 3D per telefono (spiaggia di partenza, tappo e lancio, viaggio in loop, spiaggia di arrivo) senza toccare logica, regole e dati.

**Architecture:** un mondo Three.js persistente in un canvas sotto `#scena`, creato una volta da `main.js`. Nuove scene in `docs/js/scene3d/` con lo stesso contratto `monta(contenitore, contesto, azioni)` comandano il mondo tramite `contesto.mondo` e disegnano l'interfaccia DOM sopra. Senza WebGL o con "riduci movimento" restano le scene semplici di `docs/js/scene/`.

**Tech Stack:** Three.js 0.187.0 impacchettato con esbuild in `docs/vendor/three.js`; moduli ES nativi; Web Audio; test con `node --test`.

**Spec:** `specifiche/2026-12-16-interfaccia-3d-design.md`

## Global Constraints

- Nessuna risorsa remota; l'unica rete è Firestore. Nessuna build per pubblicare: `docs/vendor/three.js` si genera con uno script e si committa.
- Moduli JavaScript nativi, nessun framework. Testi solo con `textContent` (mai `innerHTML`).
- Peso al primo caricamento: al massimo ~450 KB compressi; l'audio si scarica dopo il primo tocco.
- Densità pixel al massimo 2 (1,5 se il telefono rallenta); 60 fps nelle interazioni, 30 fps nel loop del viaggio; nessun disegno a scheda nascosta.
- Regole, `dati.js`, `stato.js` e il database non cambiano. `npm test` resta verde (13 + 35 test, più i nuovi).
- Messaggio massimo 2000 caratteri; bozza in `sessionStorage` come oggi.
- `lancia(testo)` si chiama alla conferma; tappo e lancio partono solo dopo il successo.
- Ogni minigioco ha un pulsante alternativo che fa la stessa cosa con un tocco.
- Commit solo quando l'utente lo chiede, col suo nome, senza coautori, sul branch `main`; push solo con conferma.
- File audio in `docs/audio/` in `.m4a` (AAC); licenze in `docs/audio/CREDITI.txt`. Non pubblicare finché la licenza di gabbiani e splash non è chiarita.

## Review Focus

- Salvataggio fallito dopo "Conferma" (offline o servizio giù): la pergamena si riapre col testo intatto e l'errore visibile. Test nel Task 5.
- Tastiera del telefono aperta sopra la pergamena: campo di testo e "Conferma" restano visibili. Controllo nel Task 5.
- Telefono senza WebGL, "riduci movimento" attivo o `?semplice`: funzionano le scene semplici di oggi. Test nel Task 2, controllo nel Task 9.
- Scheda nascosta o telefono bloccato durante il viaggio: niente disegno, audio sospeso; al ritorno riprende e ricontrolla l'arrivo. Test nel Task 2, controllo nel Task 7.
- Pagina chiusa durante tappo o lancio, dopo il salvataggio: riaprendo il link si vede il viaggio, mai di nuovo la pergamena. Controllo nel Task 6.

---

## Tappa 1: mondo e spiaggia di partenza

### Task 1: Three.js impacchettato

**Files:**
- Create: `strumenti/impacchetta-three.mjs`
- Create (generato): `docs/vendor/three.js`
- Modify: `package.json` (devDependency `three` `0.187.0` esatta; script `"impacchetta:three": "node strumenti/impacchetta-three.mjs"`)

**Interfaces:**
- Produces: `docs/vendor/three.js`, modulo ES con le sole esportazioni nominate di `three` usate dal mondo (elenco dentro lo script, aggiornato quando un task ne aggiunge una).

- [ ] **Step 1:** `npm install --save-dev --save-exact three@0.187.0`
- [ ] **Step 2:** scrivere lo script sul modello di `strumenti/impacchetta-firebase.mjs` (esbuild, entry da stdin con `export { … } from 'three'`, formato esm, target es2020, minify, banner con versione e data, stampa dimensione e gzip).
- [ ] **Step 3:** `npm run impacchetta:three`. Atteso: file creato, gzip ≤ 180 KB.
- [ ] **Step 4:** `grep -c "https\?://" docs/vendor/three.js` mostra solo URL di licenza o commenti, nessun caricamento remoto.

### Task 2: logica pura del mondo, con test

**Files:**
- Create: `docs/js/mondo/supporto.js`, `docs/js/mondo/ritmo.js`, `docs/js/mondo/onde.js`, `docs/js/mondo/gioco.js`
- Create: `test/mondo.test.mjs`
- Modify: `package.json` (script `"test:mondo": "node --test test/mondo.test.mjs"`, incluso in `test`)

**Interfaces:**
- Produces:
  - `supportaMondo(finestra) → boolean`: `false` se `finestra.matchMedia('(prefers-reduced-motion: reduce)').matches` o se né `webgl2` né `webgl` si ottengono da un canvas di `finestra.document`.
  - `deveDisegnare(ora: number, ultimo: number, fps: number) → boolean` (vero se sono passati almeno `1000/fps − 1` ms); `limitaDensita(dpr: number, lento: boolean) → number` (`min(dpr, lento ? 1.5 : 2)`).
  - `ONDE` (elenco di `{ampiezza, lunghezza, velocita, direzione:[x,z]}`) e `altezzaOnda(x, z, t) → number`: la stessa formula dello shader del mare, usata per far galleggiare la bottiglia.
  - In `gioco.js`: `RIVA_X`, `DISTANZA_MIN = 3`, `DISTANZA_MAX = 15`;
    `progressoTrascinamento(dyPx, altezzaPx, quota) → 0..1` (verso l'alto è negativo; `quota` è la frazione di schermo per arrivare a 1);
    `spingiTappo(posizione: 0..1, dyPx, altezzaPx) → 0..1` (solo verso il basso, ogni spinta di 0,15 × altezza vale 0,4);
    `forzaLancio(trascinamentoPx, altezzaPx) → 0..1` (1 a 0,35 × altezza);
    `traiettoria(forza, t: 0..1) → {x, y, z}` (arco dalla mano all'acqua, atterraggio a `x = RIVA_X + DISTANZA_MIN + forza × (DISTANZA_MAX − DISTANZA_MIN)`, `y = 0` a `t = 1`).

- [ ] **Step 1: test che falliscono** in `test/mondo.test.mjs`:
  - `supportaMondo` falso con riduci movimento; falso senza WebGL; vero con `webgl2`.
  - `deveDisegnare(1000, 990, 60)` falso; `deveDisegnare(1000, 983, 60)` vero; `deveDisegnare(1000, 967, 30)` vero.
  - `limitaDensita(3, false) === 2`; `limitaDensita(3, true) === 1.5`; `limitaDensita(1, true) === 1`.
  - `altezzaOnda` limitata da `Σ ampiezza` su una griglia di punti e tempi; continua (differenza < 0,05 tra t e t + 1 ms).
  - `spingiTappo(0, 0.15*h, h) ≈ 0.4`; tre spinte → `1`; spinta verso l'alto → invariato; mai oltre 1.
  - `forzaLancio(0, h) === 0`; `forzaLancio(0.35*h, h) === 1`; oltre → 1; negativo → 0.
  - `traiettoria(0, 1).x > RIVA_X`; `traiettoria(1, 1).x > traiettoria(0, 1).x`; `traiettoria(f, 1).y === 0`; `traiettoria(f, 0.5).y > 0`.
- [ ] **Step 2:** `npm run test:mondo`. Atteso: FAIL (moduli mancanti).
- [ ] **Step 3:** implementare i quattro moduli con le firme sopra.
- [ ] **Step 4:** `npm run test:mondo`. Atteso: tutti PASS.

### Task 3: audio

**Files:**
- Create: `docs/audio/onde.m4a`, `docs/audio/gabbiano-1.m4a`, `gabbiano-2.m4a`, `gabbiano-3.m4a`, `docs/audio/splash.m4a`, `docs/audio/CREDITI.txt`
- Create: `docs/js/mondo/audio.js`
- Modify: `test/mondo.test.mjs`

**Interfaces:**
- Produces:
  - `prossimoGabbiano(caso: () => number) → {ritardoMs, indice, volume, pan}`, puro: `ritardoMs` in [8000, 25000], `indice` in {0, 1, 2}, `volume` in [0.35, 0.8], `pan` in [−0.8, 0.8].
  - `creaAudio(base: string) → Audio` con `sblocca(): Promise<void>` (da chiamare al primo tocco: crea l'`AudioContext` e scarica i file), `ambiente(attivo: boolean)`, `splash()`, `impostaMuto(muto: boolean)`, `muto(): boolean`, `sospendi()`, `riprendi()`. Lo stato muto si salva in `localStorage` alla chiave `scriptanavigant:muto`, dentro try/catch.
  - Onde: due sorgenti in loop dello stesso buffer, la seconda sfasata di metà durata, per mascherare la ripetizione.

- [ ] **Step 1:** convertire con ffmpeg: onde da `C:\Users\franc\Downloads\wave_01_cc0-18363__jasinski__alkaibeach.flac` (AAC 128k stereo); gabbiani da `C:\Users\franc\AppData\Local\Temp\gull_01..03.ogg` (AAC 64k mono); splash da `C:\Users\franc\Downloads\splash\splash2.wav` (AAC 96k mono). Scrivere `CREDITI.txt`: onde "alkaibeach" di jasinski, freesound 18363, CC0; gabbiani e splash: "provenienza da confermare".
- [ ] **Step 2: test che fallisce:** `prossimoGabbiano` con `caso` fissato a 0, 0,5 e 0,999 resta negli intervalli sopra.
- [ ] **Step 3:** `npm run test:mondo` → FAIL; implementare `audio.js`; `npm run test:mondo` → PASS.

### Task 4: mondo, spiaggia di partenza, collegamento al sito

**Files:**
- Create: `docs/js/mondo/mondo.js`, `docs/js/mondo/mare.js`, `docs/js/mondo/cielo.js`, `docs/js/mondo/spiaggia.js`, `docs/js/mondo/bottiglia.js`
- Create: `docs/js/scene3d/caricamento.js`, `docs/js/scene3d/errore.js`, `docs/js/scene3d/pergamena.js` (per ora: spiaggia con bottiglia aperta, in attesa del tocco)
- Create: `docs/css/mondo.css`
- Modify: `docs/index.html` (`<div id="mondo" aria-hidden="true"></div>` prima di `<main>`; link a `css/mondo.css`)
- Modify: `docs/js/main.js` (scelta dell'insieme di scene; `mondo` nel contesto)

**Interfaces:**
- Consumes: Task 1, 2, 3.
- Produces:
  - `creaMondo(contenitore: HTMLElement, { audio }) → Mondo` con:
    - `vai(luogo: 'partenza' | 'arrivo' | 'mare')`: cambia l'ambientazione. Partenza: isola a sinistra, giorno. Arrivo: isola a destra, composizione diversa, tramonto. Mare: solo acqua e cielo.
    - `inquadra(nome: 'spiaggia' | 'mano' | 'volo' | 'laterale', durataMs = 0) → Promise<void>`;
    - `sfoca(attivo: boolean)`;
    - `fps(n: 30 | 60)`;
    - `bottiglia: Bottiglia`;
    - `audio`;
    - `distruggi()`.
  - Il mondo sospende disegno e audio su `visibilitychange` nascosto e li riprende al ritorno.
  - `creaBottiglia() → Bottiglia` con `gruppo`, `assetto(nome: 'aperta' | 'tappata' | 'insabbiata')` (insabbiata = tappata, sporca di sabbia, conficcata) e `tappo`, `pergamena` (oggetti animabili).
  - In `main.js`: se `supportaMondo(window)` e l'URL non ha `?semplice`, importa dinamicamente `./mondo/mondo.js` e le scene di `./scene3d/`, crea il mondo una volta e aggiunge `mondo` al contesto di ogni scena. Altrimenti usa le scene di `./scene/` come oggi, con `contesto.mondo = null`. Il primo tocco ovunque chiama `mondo.audio.sblocca()`.
  - Pulsante audio (muto/attivo) fisso in un angolo, con `aria-pressed`, creato in `main.js` solo col mondo.

- [ ] **Step 1:** implementare mare (piano suddiviso, shader con le stesse `ONDE` di `onde.js`, schiuma sul bagnasciuga), cielo a gradiente, spiaggia (sabbia, palme, scogli; parametri `lato` e `luce`), bottiglia (vetro per rivoluzione, sughero, pergamena arrotolata).
- [ ] **Step 2:** implementare `creaMondo` con renderer, `limitaDensita`, ciclo con `deveDisegnare` e pausa a scheda nascosta.
- [ ] **Step 3:** scene3d minime: `caricamento` (mare e cielo, testo "Caricamento…"), `errore` (pannello sopra il mare, testi di `scene/errore.js` riusati), `pergamena` (spiaggia di partenza, bottiglia aperta, luccichio dopo 3 s).
- [ ] **Step 4:** `npm test` (con JAVA_HOME del JBR 21). Atteso: 13 + 35 + test del mondo, tutti PASS.
- [ ] **Step 5: controllo nel browser:** server "sito" di `.claude/launch.json`.
  - `http://localhost:8000/?demo=pergamena`: spiaggia 3D, bottiglia aperta, onde in movimento, nessun errore in console; al primo tocco onde e gabbiani.
  - `?demo=pergamena&semplice`: la scena semplice di oggi.
  - Rete: solo `localhost`.
- [ ] **Step 6: mostrare all'utente** gli screenshot e il link in rete locale; raccogliere le osservazioni; commit della tappa solo col suo ok (design, piano, Task 1–4).

## Tappa 2: raccolta, pergamena, conferma

### Task 5: scena `pergamena` completa

**Files:**
- Modify: `docs/js/scene3d/pergamena.js`, `docs/js/mondo/bottiglia.js`, `docs/js/mondo/mondo.js` (sfocatura), `docs/css/mondo.css`
- Create: `docs/js/mondo/gesti.js` (`trascina(elemento, { muovi(dx, dy), fine(dx, dy) }) → stacca`, con pointer events)

**Interfaces:**
- Consumes: `contesto.{viaggio, bozza, errore, mondo}`, `azioni.{lancia, salvaBozza, avanti}`.
- Produces:
  - Stati interni della scena, in ordine: `attesa` → `inMano` → `sfilata` → `scrittura` → `salvataggio` → (errore: di nuovo `scrittura` | riuscito: la scena resta ferma con la pergamena arrotolata in mano, finché `main.js` monta `lancio`).
  - Con `viaggio > 0` (nuovo messaggio dalla spiaggia di arrivo) si parte da `inMano` sulla spiaggia di arrivo con una pergamena vuota; "Torna alla spiaggia" chiama `azioni.avanti()`.

- [ ] **Step 1:** tocco sulla bottiglia → `inquadra('mano')` e `sfoca(true)`; trascinamento verso l'alto con `progressoTrascinamento(dy, h, 0.25)` per sfilare (un tocco completa).
- [ ] **Step 2:** srotolamento 3D, poi pergamena DOM sopra (aspetto di carta in CSS): `<label>`, `<textarea maxlength=2000>` con la bozza, contatore "N / 2000 caratteri" (`aria-live`), pulsante "Conferma", nota sulla privacy con il testo di `scene/pergamena.js`. `salvaBozza` a ogni input.
- [ ] **Step 3:** la pergamena resta visibile con la tastiera aperta (`visualViewport`: altezza ridotta, scorrimento del campo in vista).
- [ ] **Step 4:** "Conferma" → stato `salvataggio`, arrotolamento, `await azioni.lancia(testo)`; in caso di errore si torna a `scrittura` col testo intatto e `e.message` in un `role=alert`.
- [ ] **Step 5: controllo nel browser:**
  - `?demo=pergamena`: tutto il percorso fino alla conferma, poi la scena di lancio di oggi.
  - `?demo=pergamena&esito=errore`: la pergamena si riapre col testo e l'errore.
  - Viewport 375×812 e poi 375×400 per simulare la tastiera: campo e "Conferma" visibili.
- [ ] **Step 6:** mostrare all'utente; commit col suo ok.

## Tappa 3: tappo, lancio, viaggio

### Task 6: scena `lancio`

**Files:**
- Create: `docs/js/scene3d/lancio.js`
- Modify: `docs/js/mondo/bottiglia.js`, `docs/js/mondo/mondo.js`

**Interfaces:**
- Consumes: `spingiTappo`, `forzaLancio`, `traiettoria`, `trascina`, `mondo.audio.splash()`, `azioni.avanti()`.

- [ ] **Step 1:** la pergamena entra nella bottiglia. Tappo sopra il collo, spinto col trascinamento verso il basso (`spingiTappo`); a 1 è tappata. Pulsante "Chiudi" equivalente.
- [ ] **Step 2:** fionda: trascina indietro (`forzaLancio`), rilascia; pulsante "Lancia" equivale a forza 0,5. Volo con `traiettoria` e `inquadra('volo')`, splash all'arrivo in acqua, poi `inquadra('laterale', 1500)`, `fps(30)` e `azioni.avanti()`.
- [ ] **Step 3: controllo:**
  - `?demo=lancio`: percorso completo fino al viaggio.
  - Sull'emulatore: lanciare con la bottiglia di prova, ricaricare la pagina durante il tappo → si apre il viaggio.

### Task 7: scena `viaggio`

**Files:**
- Create: `docs/js/scene3d/viaggio.js`

**Interfaces:**
- Consumes: `contesto.{arrivo, mondo, errore}`, `altezzaOnda`.

- [ ] **Step 1:** `vai('mare')`, `inquadra('laterale')`, bottiglia tappata che galleggia con `altezzaOnda`; il mare scorre da sinistra a destra, loop infinito a 30 fps. Testo in sovrimpressione "Arriverà a riva il {data}" (stesso formato di `scene/viaggio.js`) e avviso in `role=alert` se presente.
- [ ] **Step 2: controllo:**
  - `?demo=viaggio&p=0.4`: loop fluido;
  - scheda nascosta per 10 s: nessun fotogramma disegnato (contatore nel mondo, letto da console);
  - bottiglia di prova da 120 s sull'emulatore: passaggio automatico alla spiaggia di arrivo.
- [ ] **Step 3:** mostrare all'utente (Task 6–7); commit col suo ok.

## Tappa 4: spiaggia di arrivo

### Task 8: scena `spiaggia`

**Files:**
- Create: `docs/js/scene3d/spiaggia.js`

**Interfaces:**
- Consumes: `contesto.{messaggio, precedenti, errore, mondo}`, `azioni.{apriMessaggio, nuovoMessaggio}`, `progressoTrascinamento`, `trascina`.

- [ ] **Step 1:** `vai('arrivo')`, bottiglia in assetto `insabbiata`, luccichio dopo 3 s.
- [ ] **Step 2:** tocco → `inquadra('mano')`, `sfoca(true)`; stappo trascinando verso l'alto (`progressoTrascinamento(dy, h, 0.2)`) o con un tocco; la pergamena esce e si srotola.
- [ ] **Step 3:** pergamena DOM di lettura: "Scritto il {data}" e il testo con `textContent` (da `await azioni.apriMessaggio()`). Pulsanti "Scrivi un nuovo messaggio" (`azioni.nuovoMessaggio()`) e "Messaggi precedenti" (elenco `precedenti` come in `scene/spiaggia.js`, in un pannello richiudibile).
- [ ] **Step 4: controllo:**
  - `?demo=spiaggia`: stappo, lettura, elenco precedenti;
  - "Scrivi un nuovo messaggio" porta alla pergamena vuota sulla stessa spiaggia;
  - un testo `<b>non html</b>` appare letterale.
- [ ] **Step 5:** mostrare all'utente; commit col suo ok.

## Tappa 5: rifinitura e pubblicazione

### Task 9: ripiego, prestazioni, telefoni, documenti

**Files:**
- Modify: `README.md` (sezione Grafica: mondo, scene3d, `?semplice`), `docs/audio/CREDITI.txt`

- [ ] **Step 1:** con "riduci movimento" emulato e con `?semplice`, tutto il percorso funziona con le scene semplici.
- [ ] **Step 2:** peso: somma compressa di HTML, CSS, JS e vendor al primo caricamento ≤ 450 KB; audio scaricato solo dopo il primo tocco.
- [ ] **Step 3:** CPU rallentata 4× nel browser: interazioni fluide, loop del viaggio a 30 fps.
- [ ] **Step 4:** `npm test` completo; ricerca di `innerHTML`, `eval` e URL esterni in `docs/js`: nessun risultato.
- [ ] **Step 5:** l'utente prova su Android (e iPhone se possibile), anche in rete locale, prima della pubblicazione.
- [ ] **Step 6:** chiarita la licenza di gabbiani e splash, aggiornare `CREDITI.txt`; commit e push solo con conferma.
