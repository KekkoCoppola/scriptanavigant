# Durata del viaggio scelta da chi lancia: piano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dopo "Conferma" chi lancia sceglie 6 mesi, 1 anno o 2 anni; il server accetta solo quelle durate.

**Architecture:** il lancio scrive anche `durataSecondi` nella stessa scrittura atomica; le regole
accettano solo le durate della famiglia della bottiglia (prova se la durata attuale è sotto un'ora).
Una funzione pura in `stato.js` dà le opzioni con la data d'arrivo; `main.js` le passa alle scene
nel `contesto`, le scene le mostrano al posto di "Conferma" e chiamano `azioni.lancia(testo, secondi)`.

**Tech Stack:** moduli JS nativi, Firestore (firestore/lite), regole Firestore, `node --test`,
`@firebase/rules-unit-testing` sull'emulatore.

**Spec:** `specifiche/2026-12-18-durata-viaggio-design.md`

## Global Constraints

- Durate vere: 15724800, 31536000, 63072000 secondi (182, 365, 730 giorni), etichette "6 mesi", "1 anno", "2 anni".
- Durate di prova: 60, 120, 240 secondi, etichette "1 minuto", "2 minuti", "4 minuti".
- Famiglia: prova se `durataSecondi < 3600`, altrimenti vera.
- Domanda: "Quando vuoi ritrovarla?"; ritorno: "‹ Modifica il messaggio".
- Data sotto i pulsanti: `toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })`.
- Testi solo con `textContent`; rispetto di `prefers-reduced-motion`; nessuna risorsa esterna.
- Nessuna scrittura in produzione; le regole si pubblicano solo dopo `npm test` verde e via esplicito dell'utente.
- Commit sul branch `main`, autore git dell'utente, nessuna riga Co-Authored-By. Se un test delle regole fallisce si corregge la regola, non il test.

## Review Focus

- Sito vecchio in cache che lancia senza `durataSecondi` su una bottiglia da 365 giorni: deve riuscire (Task 1).
- Bottiglia di prova che prova una durata vera, o viceversa: deve fallire (Task 1).
- Doppio tocco su un pulsante di durata: un solo lancio (Task 3, Task 4).
- Salvataggio fallito dopo la scelta: il foglio si riapre col testo intatto e "Conferma" di nuovo visibile (Task 3, Task 4).
- Data mostrata diversa dall'arrivo vero: `arrivo = ora + secondi * 1000` esatto (Task 2).

---

### Task 1: Regole che accettano solo le tre durate

**Files:** Modify `firestore.rules`; Test `test/regole.test.mjs`

**Interfaces:** Produces: un lancio valido può scrivere `durataSecondi` in `bottiglie/{codice}`.

- [ ] **Step 1: Test che falliscono** (helper esistenti `lancio(db, viaggio, testo, { bottiglia })`, `nuova(durata)`, `leggiAdmin`)

```js
// devono riuscire
for (const s of [15724800, 31536000, 63072000]) {
  test(`lancio con durata ${s}`, async () => {
    await nuova();
    await assertSucceeds(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: s } }));
    assert.equal((await leggiAdmin(`bottiglie/${C}`)).durataSecondi, s);
  });
}
for (const s of [60, 120, 240]) {
  test(`bottiglia di prova con durata ${s}`, async () => {
    await nuova(120);
    await assertSucceeds(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: s } }));
  });
}
test('lancio senza durataSecondi (sito vecchio in cache)', async () => {
  await nuova();
  await assertSucceeds(lancio(ospite(), 0, 'ciao'));
});
// devono fallire
test('durata fuori elenco', async () => {
  await nuova();
  await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 86400 } }));
});
test('bottiglia vera con durata di prova', async () => {
  await nuova();
  await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 120 } }));
});
test('bottiglia di prova con durata vera', async () => {
  await nuova(120);
  await assertFails(lancio(ospite(), 0, 'ciao', { bottiglia: { durataSecondi: 31536000 } }));
});
```

Il test esistente `cambio di durataSecondi` resta com'è.

- [ ] **Step 2:** `npm run test:regole` (JAVA_HOME su Java 21) → FAIL sulle durate diverse dall'attuale.
- [ ] **Step 3:** in `firestore.rules` aggiungere `function durateAmmesse(b)`: `[60, 120, 240]` se `b.durataSecondi < 3600`, altrimenti `[15724800, 31536000, 63072000]`. In `lancioValido`: `hasOnly(['viaggio', 'partenza', 'durataSecondi'])` e `dopo.durataSecondi in durateAmmesse(prima)`.
- [ ] **Step 4:** `npm run test:regole` → tutti PASS.
- [ ] **Step 5:** `git commit -m "Regole: durata del viaggio scelta al lancio" -- firestore.rules test/regole.test.mjs`

### Task 2: Opzioni di durata in `stato.js`

**Files:** Modify `docs/js/stato.js`; Test `test/stato.test.mjs`

**Interfaces:** Produces `export function opzioniDurata(durataSecondi: number, ora: Date|number): Array<{ secondi: number, etichetta: string, arrivo: Date }>` (tre elementi crescenti; `TypeError` se `durataSecondi` non è finito > 0). Esporta anche `DURATE_VERE`, `DURATE_PROVA` (`[{ secondi, etichetta }]`).

- [ ] **Step 1: Test che falliscono**

```js
test('opzioni per bottiglia vera', () => {
  const ora = new Date('2026-12-18T10:00:00Z');
  const o = opzioniDurata(31536000, ora);
  assert.deepEqual(o.map((x) => x.secondi), [15724800, 31536000, 63072000]);
  assert.deepEqual(o.map((x) => x.etichetta), ['6 mesi', '1 anno', '2 anni']);
  assert.equal(o[2].arrivo.getTime(), ora.getTime() + 63072000 * 1000);
});
test('opzioni per bottiglia di prova', () => {
  const o = opzioniDurata(120, 0);
  assert.deepEqual(o.map((x) => x.secondi), [60, 120, 240]);
  assert.deepEqual(o.map((x) => x.etichetta), ['1 minuto', '2 minuti', '4 minuti']);
});
test('opzioni con durata non valida', () => {
  assert.throws(() => opzioniDurata(0, 0), TypeError);
});
```

- [ ] **Step 2:** `npm run test:stato` → FAIL.
- [ ] **Step 3:** implementare.
- [ ] **Step 4:** `npm run test:stato` → PASS.
- [ ] **Step 5:** `git commit -m "Stato: opzioni di durata del viaggio" -- docs/js/stato.js test/stato.test.mjs`

### Task 3: Dati, avvio e pergamena 3D

**Files:** Modify `docs/js/dati.js`, `docs/js/main.js`, `docs/js/demo.js`, `docs/js/scene3d/pergamena.js`, `docs/css/mondo.css`

**Interfaces:**
- Consumes `opzioniDurata` (Task 2).
- Produces `dati.lancia(codice, viaggioAttuale, testo, durataSecondi)` (scrive `durataSecondi` nello stesso `b.update`);
  `contesto.durate` = `opzioniDurata(bottiglia.durataSecondi, Date.now())` per la scena `pergamena` (demo: `opzioniDurata(31536000, Date.now())`);
  `azioni.lancia(testo, durataSecondi)` in `main.js` e `demo.js`.

- [ ] **Step 1:** `dati.js` e `main.js`: parametro `durataSecondi` passato fino alla scrittura; `main.js` rifiuta con `Error` leggibile se manca.
- [ ] **Step 2:** pergamena 3D: riga `scelta` nascosta sotto `azioniRiga` con la domanda, tre `button` (etichetta + data in `span`) e `button.secondario` "‹ Modifica il messaggio". Il `submit` non arrotola più: testo `readOnly`, nasconde `azioniRiga`, mostra `scelta`, fuoco sul primo pulsante. "Modifica" fa l'inverso. Tocco su una durata: disabilita i pulsanti e avvia la sequenza attuale estratta in `async function arrotolaESalva(durataSecondi)` che chiama `azioni.lancia(scritto, durataSecondi)`; se `flusso.invia('conferma')` è false non fa nulla. Su errore la riapertura rimostra `azioniRiga` e nasconde `scelta`.
- [ ] **Step 3:** CSS in `mondo.css`: `scelta` con lo stile di `.foglio .azioni`, tre pulsanti affiancati, a capo sotto 360 px.
- [ ] **Step 4:** verifica su `/?demo=pergamena` e `&esito=errore` (scelta, Modifica, lancio, errore con testo intatto), console pulita; `npm run test:stato && npm run test:mondo` PASS.
- [ ] **Step 5:** `git commit -m "Pergamena 3D: scelta della durata del viaggio" -- <file del task>`

### Task 4: Pergamena semplice

**Files:** Modify `docs/js/scene/pergamena.js`, `docs/css/base.css`

- [ ] **Step 1:** stesso comportamento del Task 3 senza animazioni: "Lancia in mare" mostra la scelta; durata → `azioni.lancia(testo.value, secondi)` con pulsanti disabilitati; errore → torna a "Lancia in mare" col testo intatto.
- [ ] **Step 2:** verifica su `/?demo=pergamena&semplice` e `&esito=errore`.
- [ ] **Step 3:** `git commit -m "Pergamena semplice: scelta della durata" -- docs/js/scene/pergamena.js docs/css/base.css`

### Task 5: Codici e documenti

**Files:** Modify `strumenti/genera-codici.mjs`, `README.md`, `MANUTENZIONE.md`

- [ ] **Step 1:** togliere `--giorni` da `genera-codici.mjs` (opzione, uso, riepilogo): vere 31536000, prova 120. Verifica: senza `--conferma` stampa il riepilogo e non scrive.
- [ ] **Step 2:** README: campo `durataSecondi` scelto al lancio, regole in breve, introduzione ("Per 365 giorni" → durata scelta).
- [ ] **Step 3:** MANUTENZIONE.md, sezione "Correggere una bottiglia dalla console": durata sbagliata (15724800 / 31536000 / 63072000); far arrivare subito spostando `partenza` indietro; annullare un lancio (cancellare `messaggi/{n}`, `viaggio` a n−1, `partenza` a null se era il primo o a una data vecchia). Avvertenze: backup prima, numeri interi, mai `durataSecondi` sotto 3600 su una bottiglia vera. Controllo annuale: scegliere "2 minuti".
- [ ] **Step 4:** `npm test` → tutto PASS.
- [ ] **Step 5:** `git commit -m "Codici e documenti: durata scelta al lancio" -- strumenti/genera-codici.mjs README.md MANUTENZIONE.md`

### Task 6: Pubblicazione (solo con il via dell'utente)

- [ ] **Step 1:** chiedere il via per `npx firebase deploy --only firestore:rules --project scriptanavigant` e per il push su `main`.
- [ ] **Step 2:** con il via: prima le regole, poi il push (le regole nuove accettano anche il sito vecchio).
- [ ] **Step 3:** controllo con la bottiglia di prova `P1`: lancio con "2 minuti", attesa, rilettura.
