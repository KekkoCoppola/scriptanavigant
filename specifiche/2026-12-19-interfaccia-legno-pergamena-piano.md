# Interfaccia legno e pergamena: piano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tutta l'interfaccia in un solo stile: legno per ciò che si tocca, pergamena per ciò che si legge, un solo corsivo.

**Architecture:** colori, font, tasti (`button`), tondi (`.tondo`) e cartigli (`.cartiglio`) stanno in `base.css` e valgono per
scene semplici e 3D. `mondo.css` tiene solo posizioni e parti 3D. Con il mondo 3D attivo, `main.js` mette le trame
disegnate dal codice in due variabili CSS; senza, restano le sfumature.

**Tech Stack:** CSS e moduli JS nativi, canvas 2D per le trame, font woff2 in `docs/fonts/`, `node --test`.

**Spec:** `specifiche/2026-12-19-interfaccia-legno-pergamena-design.md`

## Global Constraints

- Ciò che si tocca è di legno, ciò che si legge è di pergamena. Nessun `backdrop-filter`, nessuna pillola di vetro.
- Nessuna risorsa remota a runtime, nessuna build. Font in `docs/fonts/` con la licenza OFL accanto.
- Contrasto almeno 4,5:1; area di tocco almeno 2,75rem (44 px); focus visibile; `textarea` ad almeno 1rem.
- Testi, gesti, flussi, scena 3D, regole e dati non cambiano. Testi solo con `textContent`.
- `.foglio` mantiene `cartaImmagine()` a `background-size: 100% 100%`: è ciò che rende invisibile il passaggio dal rotolo 3D.
- Commit su `main`, autore git dell'utente, senza Co-Authored-By. Download dei font e push solo col via dell'utente.

## Review Focus

- Avviso vuoto (`stato.textContent = ''` nel lancio): non deve restare un cartiglio vuoto sullo schermo (Task 1, test).
- Font lento o non scaricato: il testo si legge subito col carattere di riserva e il foglio si riadatta dopo (Task 1 e 3).
- Avviso lungo in viaggio ("La bottiglia è già partita…", 375 px): sta nel cartiglio e non copre la data (Task 3).
- Tastiera aperta su schermo basso (375×667): almeno 5 righe scrivibili e "Conferma" raggiungibile (Task 4).
- Accenti e segni italiani (`àèéìòù ‹ … ’`): stesso carattere del resto, nessuna lettera di riserva (Task 4).

---

### Task 1: Font, colori, tasti e cartigli comuni

**Files:** Create `docs/fonts/marck-script.woff2`, `docs/fonts/im-fell-english.woff2`, `docs/fonts/OFL-marck-script.txt`,
`docs/fonts/OFL-im-fell-english.txt`, `test/stile.test.mjs`; Modify `docs/css/base.css`, `docs/index.html`, `package.json`

**Interfaces:** Produces:
- variabili in `:root`: `--legno #6b3f1d`, `--legno-scuro #4a2a12`, `--legno-chiaro #c8955a`, `--inciso #fff1cf`,
  `--inchiostro #2c1a08`, `--carta #e2be67`, `--carta-chiara #eed387`, `--tenue #5c3d1b`, `--errore #8b1a14`,
  `--corsivo`, `--stampa`, `--trama-legno: none`, `--trama-carta: none`;
- `button` (asse scura, scritta `--inciso`), `button.secondario` (asse `--legno-chiaro`, scritta `--inchiostro`, più piccola),
  `button.tondo` (tondo di legno 2,75rem), `.cartiglio`, `.cartiglio.piccolo` (carattere `--stampa`).

- [ ] **Step 1: Test che falliscono** (`test/stile.test.mjs`; legge i file con `node:fs`, `colore(nome)` prende l'esadecimale da `:root`, `contrasto(a, b)` è la formula WCAG)

```js
test('contrasto almeno 4,5:1 su legno e pergamena', () => {
  for (const [testo, fondo] of [
    ['--inciso', '--legno'], ['--inciso', '--legno-scuro'], ['--inchiostro', '--legno-chiaro'],
    ['--inchiostro', '--carta'], ['--tenue', '--carta'], ['--errore', '--carta'],
  ]) assert.ok(contrasto(colore(testo), colore(fondo)) >= 4.5, `${testo} su ${fondo}`);
});
test('font nel sito: woff2 veri, leggeri, con licenza', () => {
  for (const nome of ['marck-script', 'im-fell-english']) {
    const f = readFileSync(`docs/fonts/${nome}.woff2`);
    assert.equal(f.subarray(0, 4).toString('latin1'), 'wOF2');
    assert.ok(f.length < 60_000, `${nome}: ${f.length} byte`);
    assert.match(readFileSync(`docs/fonts/OFL-${nome}.txt`, 'utf8'), /SIL OPEN FONT LICENSE/i);
    assert.ok(base.includes(`../fonts/${nome}.woff2`));
  }
  assert.equal(base.match(/font-display:\s*swap/g)?.length, 2);
});
test('nessuna risorsa remota e nessuna variante scura', () => {
  assert.doesNotMatch(base + mondo, /url\(\s*["']?(https?:)?\/\//);
  assert.doesNotMatch(base, /prefers-color-scheme/);
});
test('un cartiglio vuoto non si vede', () => assert.match(base, /\.cartiglio:empty\s*\{[^}]*background:\s*none/));
```

- [ ] **Step 2:** `package.json`: `"test:stile": "node --test test/stile.test.mjs"`, aggiunto in `test` dopo `test:mondo`. `npm run test:stile` → FAIL.
- [ ] **Step 3 (solo col via dell'utente):** nella cartella temporanea della sessione, `npm pack @fontsource/marck-script@5.3.1 @fontsource/im-fell-english@5.3.1`;
  estrarre ogni pacchetto in una cartella sua; copiare in `docs/fonts/` i file `*-latin-400-normal.woff2` e le `LICENSE`, coi nomi qui sopra.
- [ ] **Step 4:** `base.css`: `@font-face` con `font-display: swap`; riserve `cursive` per `--corsivo` e `Georgia, serif` per `--stampa`;
  `font-synthesis: none` e peso 400 sul corsivo. Via la variante scura. Corsivo su titoli, tasti, `label`, `textarea`, `.messaggio`, `.cartiglio`;
  `--stampa` su `.contatore`, `.nota`, `.data`, `.arrivo-durata`, `.cartiglio.piccolo`. `.cartiglio:empty` senza fondo, bordo, ombra e spazio
  (non `display: none`: è anche la zona letta dagli screen reader). Tasto premuto: scende di 1px; disattivato: opacità 0,5.
- [ ] **Step 5:** `index.html`: `color-scheme` solo `light`; `<link rel="preload" href="fonts/marck-script.woff2" as="font" type="font/woff2" crossorigin>`;
  classe `cartiglio` sul "Caricamento…" iniziale.
- [ ] **Step 6:** `npm run test:stile` → PASS. Commit: `Stile: font, legno e pergamena comuni a tutte le scene`.

### Task 2: Tasti di legno nelle scene 3D

**Files:** Create `docs/js/mondo/legno.js`; Modify `docs/js/main.js`, `docs/js/scene3d/spiaggia.js`, `docs/css/mondo.css`, `test/stile.test.mjs`

**Interfaces:** Consumes le variabili e `button.tondo` del Task 1, `cartaImmagine()` da `mondo/foglio.js`.
Produces `export function legnoImmagine(): string` (data URL JPEG, canvas 512×256, venature orizzontali, disegnata una volta sola, caso a seme fisso).

- [ ] **Step 1: Test che fallisce**

```js
test('mondo.css non ridisegna i tasti e non usa vetro', () => {
  assert.doesNotMatch(mondo, /backdrop-filter/);
  assert.doesNotMatch(mondo, /Segoe Print|Bradley Hand/);
  for (const s of ['.foglio button.secondario', '.invito .secondario', '.invito button {']) assert.ok(!mondo.includes(s), s);
});
```

- [ ] **Step 2:** `npm run test:stile` → FAIL.
- [ ] **Step 3:** `legno.js`. In `preparaMondo()` impostare su `document.documentElement` `--trama-legno` e `--trama-carta` come `url("…")`.
  Venature tenui: la luminosità resta vicina a `--legno`, così il contrasto provato nel test vale anche sulla trama. `button.secondario` usa la stessa trama schiarita.
- [ ] **Step 4:** pulsante audio `audio tondo`, frecce `freccia-pergamena tondo`. In `mondo.css` togliere gli stili propri di tasti, audio e frecce:
  restano posizione, `pointer-events` e disposizione (`.azioni`, `.durate`, `.scelte-azioni`). I tre tasti della durata restano in colonna: nome in corsivo, data in `--stampa` ad almeno 0,85rem.
- [ ] **Step 5:** `npm run test:stile` e `npm run test:mondo` → PASS. Commit: `Tasti: assi di legno uguali in tutte le scene`.

### Task 3: Informazioni su pergamena nelle scene 3D

**Files:** Modify `docs/js/scene3d/{comune,viaggio,spiaggia,lancio,pergamena,caricamento,errore}.js`, `docs/css/mondo.css`, `test/stile.test.mjs`

**Interfaces:** Consumes `.cartiglio` e `.cartiglio.piccolo` (Task 1), `--trama-carta` (Task 2).

- [ ] **Step 1: Test che fallisce:** per ogni coppia file → classe, il sorgente contiene la stringa: `comune.js` → `'cartiglio'`; `viaggio.js` → `'avviso-mondo cartiglio'`,
  `'data-arrivo cartiglio'`, `'contatore-mare cartiglio piccolo'`; `spiaggia.js` → `'indicatore-pergamene cartiglio piccolo'`; `lancio.js` e `pergamena.js` →
  `'avviso-mondo cartiglio stato-pergamena`; `caricamento.js` → `'avviso-mondo cartiglio'`; `errore.js` → `'pannello-mondo cartiglio'`.
- [ ] **Step 2:** `npm run test:stile` → FAIL.
- [ ] **Step 3:** classi nei file. In `mondo.css` togliere fondi, bordi, ombre e colori propri di `.invito p`, `.avviso-mondo`, `.data-arrivo`, `.contatore-mare`,
  `.nav-pergamene`, `.indicatore-pergamene`, `.pannello-mondo`: restano posizione e dimensioni. `.stato-pergamena` largo quanto il testo e centrato.
  `.avviso-mondo` al massimo 34rem e largo quanto lo schermo meno i margini. Il segno guida (freccia, anello) resta bianco: indica un gesto, non è un testo.
- [ ] **Step 4:** `pergamena.js`: `document.fonts?.ready.then(() => { if (attivo) adattaAltezza(); })`.
- [ ] **Step 5:** `npm run test:stile` e `npm run test:mondo` → PASS. Commit: `Informazioni: cartigli di pergamena in tutte le scene`.

### Task 4: Verifica sulle schermate e documenti

**Files:** Modify `README.md`; ritocchi a `docs/css/*.css` e `docs/js/mondo/legno.js` se la verifica li chiede

- [ ] **Step 1:** server `sito` (serve l'approvazione dell'utente sul PC), 375×812, schermata di: `?demo=pergamena` (guida, foglio, scelta della durata, `&esito=errore`),
  `?demo=lancio`, `?demo=viaggio&altre=19`, `?demo=spiaggia` (lettura con frecce, scelte finali), `?demo=errore&tipo=rete`. Le stesse con `&semplice`.
  Atteso: nessun tasto o testo fuori stile, bottiglia mai coperta, console senza errori.
- [ ] **Step 2:** casi del Review Focus: avviso lungo in viaggio (impostato da console su `.avviso-mondo`), foglio a 375×667 con `--altezza-foglio: 300px`,
  `?demo=spiaggia&testo=àèéìòù ‹ … ’`, font bloccati. Passaggio rotolo → foglio senza salto di colore.
- [ ] **Step 3:** 360×640 e orizzontale 812×375: niente testo tagliato, i tre tasti della durata leggibili.
- [ ] **Step 4:** README: `docs/fonts/`, `test/stile.test.mjs`, regola "legno si tocca, pergamena si legge", licenze dei font.
- [ ] **Step 5:** `npm test` → PASS (Java 21 dal JBR di IntelliJ nel PATH). Commit: `Documenti: stile legno e pergamena`. Schermate all'utente.

### Task 5: Pubblicazione (solo con il via dell'utente)

- [ ] **Step 1:** chiedere il via al push su `main`. Con il via: push, poi controllo di `?demo=viaggio&altre=5` e `?demo=spiaggia` sul sito pubblico.
