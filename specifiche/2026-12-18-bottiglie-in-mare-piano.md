# Bottiglie degli altri in mare: piano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** nel viaggio si vedono sullo sfondo le bottiglie degli altri in mare adesso, con il contatore "Bottiglie in mare: N".

**Architecture:** collezione pubblica `mare/{id}` (partenza, durataSecondi) aggiornata nella stessa scrittura del lancio;
`bottiglieInMare()` (pura, in `stato.js`) trasforma le voci in posti stabili e totale; `mondo/flottiglia.js` disegna
bottiglie leggere nei posti, attaccate alla propria bottiglia; la scena del viaggio mostra flottiglia e contatore.
Le bottiglie esistenti si collegano al registro con `strumenti/collega-mare.mjs`.

**Tech Stack:** moduli JS nativi, Three.js impacchettato, Firestore lite, firebase-admin negli script, `node --test`, emulatore.

**Spec:** `specifiche/2026-12-18-bottiglie-in-mare-design.md`

## Global Constraints

- Durate ammesse nel registro: 15724800, 31536000, 63072000 (solo bottiglie vere; le prova non hanno `mare`).
- `id` del registro: 20 caratteri `[A-Za-z0-9]` casuali (`node:crypto`), mai derivati dal codice.
- Posti sullo sfondo: 19 (`POSTI_MARE = 19`).
- Testo contatore: `Bottiglie in mare: ${totale}`; pillola in basso a sinistra, stile di `.data-arrivo`.
- Registro illeggibile: nessun contatore, nessuna bottiglia altrui, nessun messaggio.
- Un lancio non fallisce mai per il registro; il campo `mare` della bottiglia non si cambia dal sito.
- Viaggio a 30 fotogrammi al secondo anche con 19 bottiglie in più.
- Testi solo con `textContent`; nessuna risorsa esterna; scritture in produzione solo col via dell'utente.
- Commit su `main`, autore git dell'utente, senza Co-Authored-By; se un test delle regole fallisce si corregge la regola.
- `npm run test:regole` richiede Java 21: `JAVA_HOME` e PATH sul JBR di IntelliJ (`D:\ISTALLAZION_PROGRAMMI\IntelliJ IDEA 2024.3\jbr`).

## Review Focus

- Sito vecchio in cache che lancia senza toccare il registro: deve riuscire (Task 1).
- La propria bottiglia presente nel registro: non va contata due volte né disegnata sullo sfondo (Task 2).
- Più di 19 bottiglie in mare: al massimo 19 sullo sfondo, contatore giusto (Task 2).
- Bottiglie arrivate o mai partite: non compaiono (Task 2).
- Registro illeggibile o lento: la scena del viaggio resta come oggi (Task 4, demo `altre=errore`).

---

### Task 1: Regole del registro `mare`

**Files:** Modify `firestore.rules`; Test `test/regole.test.mjs`

**Interfaces:** Produces: `mare/{id}` leggibile ed elencabile da tutti; aggiornabile solo con `partenza == request.time` e durata ammessa.

- [ ] **Step 1: Test che falliscono.** Helper nel test: `preparaMare(id, dati)` (scrive con regole disattivate), `mareRef(db, id)`.
  - riescono: `getDoc(mareRef)`, `getDocs(collection(db, 'mare'))`; `updateDoc(mareRef, { partenza: serverTimestamp(), durataSecondi: 31536000 })`;
    lancio con batch che aggiorna anche `mare/{id}` (bottiglia preparata con `mare: id`); lancio senza toccare il registro su bottiglia con `mare`.
  - falliscono: `setDoc` nuovo in `mare`; `deleteDoc`; update con `durataSecondi: 120`; update con un campo in più (`x: 1`);
    update con `partenza` a una data fissa; lancio che cambia `mare` della bottiglia (`{ bottiglia: { mare: 'altro' } }`).
- [ ] **Step 2:** `npm run test:regole` → FAIL sui casi che devono riuscire.
- [ ] **Step 3:** in `firestore.rules`, `match /mare/{id}`: `allow get, list: if true; allow create, delete: if false;`
  `allow update` se `diff().affectedKeys().hasOnly(['partenza', 'durataSecondi'])`, `partenza == request.time`,
  `durataSecondi in [15724800, 31536000, 63072000]`.
- [ ] **Step 4:** `npm run test:regole` → tutti PASS.
- [ ] **Step 5:** `git commit -m "Regole: registro pubblico delle bottiglie in mare" -- firestore.rules test/regole.test.mjs`

### Task 2: `bottiglieInMare` in `stato.js`

**Files:** Modify `docs/js/stato.js`; Test `test/stato.test.mjs`

**Interfaces:** Produces `export const POSTI_MARE = 19;`
`export function bottiglieInMare(voci: Array<{ id: string, partenza: Date|null, durataSecondi: number }>, mioId: string|null, ora: Date|number): { posti: number[], totale: number }`.
Ordine: id altrui (escluso `mioId`) ordinati; posto = indice in quell'ordine `% POSTI_MARE`; `posti` senza doppioni, crescenti, solo voci in mare
(`partenza` valida e `partenza + durataSecondi * 1000 > ora`); `totale` = voci altrui in mare + 1. Voci malformate ignorate.

- [ ] **Step 1: Test che falliscono**

```js
const ora = Date.UTC(2027, 5, 1);
const v = (id, giorniFa, durataGiorni = 365) => ({ id, partenza: giorniFa === null ? null : new Date(ora - giorniFa * 86400000), durataSecondi: durataGiorni * 86400 });
test('solo le altre in mare, posto stabile', () => {
  const r = bottiglieInMare([v('c', null), v('a', 10), v('b', 400), v('m', 5)], 'm', ora);
  assert.deepEqual(r, { posti: [0], totale: 2 });
});
test('la propria non è disegnata né contata due volte', () => {
  assert.deepEqual(bottiglieInMare([v('m', 5)], 'm', ora), { posti: [], totale: 1 });
});
test('al massimo 19 posti', () => {
  const voci = Array.from({ length: 25 }, (_, i) => v(`id${String(i).padStart(2, '0')}`, 1));
  const r = bottiglieInMare(voci, null, ora);
  assert.equal(r.totale, 26);
  assert.deepEqual(r.posti, Array.from({ length: 19 }, (_, i) => i));
});
test('voci malformate ignorate', () => {
  assert.deepEqual(bottiglieInMare([{ id: 'x' }, v('a', 1)], null, ora), { posti: [0], totale: 2 });
});
```

- [ ] **Step 2:** `npm run test:stato` → FAIL. **Step 3:** implementare. **Step 4:** `npm run test:stato` → PASS.
- [ ] **Step 5:** `git commit -m "Stato: bottiglie in mare e posti stabili" -- docs/js/stato.js test/stato.test.mjs`

### Task 3: Dati e collegamento in `main.js` e demo

**Files:** Modify `strumenti/impacchetta-firebase.mjs`, `docs/vendor/firebase.js` (rigenerato), `docs/js/dati.js`, `docs/js/main.js`, `docs/js/demo.js`

**Interfaces:**
- Consumes `bottiglieInMare` (Task 2).
- Produces: `leggiBottiglia()` restituisce anche `mare: string|null`; `export async function leggiMare(): Promise<Array<{ id, partenza: Date|null, durataSecondi }>|null>` (null su qualsiasi errore);
  `lancia(codice, viaggioAttuale, testo, durataSecondi, mareId = null)`: se `mareId`, lo stesso batch fa `update(mare/{mareId}, { partenza: serverTimestamp(), durataSecondi })`.
  Scena `viaggio`: `contesto.inMare: Promise<{ posti: number[], totale: number } | null>`.
  Demo: `?demo=viaggio&altre=N` → `{ posti: [0..N-1], totale: N + 1 }` (N limitato a 0–19); `altre=errore` → `null`; senza `altre` → `null`.

- [ ] **Step 1:** aggiungere `collection`, `getDocs` all'ingresso di `impacchetta-firebase.mjs`; `npm run impacchetta`; verificare che `docs/vendor/firebase.js` esporti i due nomi.
- [ ] **Step 2:** `dati.js`, `main.js` (`lancia` passa `bottiglia.mare`; `mostraViaggio` passa `inMare` = `dati.leggiMare().then(v => v && bottiglieInMare(v, bottiglia.mare, Date.now()))`), `demo.js`.
- [ ] **Step 3:** `npm test` → tutto PASS (le regole del Task 1 coprono il batch del lancio).
- [ ] **Step 4:** `git commit -m "Dati: registro del mare letto e aggiornato al lancio" -- <file del task>`

### Task 4: Flottiglia 3D e contatore

**Files:** Create `docs/js/mondo/flottiglia.js`; Modify `docs/js/scene3d/viaggio.js`, `docs/css/mondo.css`

**Interfaces:**
- Consumes `contesto.inMare` (Task 3), `mondo.scena`, `mondo.bottiglia.gruppo`, `mondo.ogniFotogramma(fn)`, `galleggiamento(x, z, t, null)` da `mondo/gioco.js`.
- Produces `export function creaFlottiglia(mondo): { mostra(posti: number[]): void, distruggi(): void }` e `export const POSTI` (19 offset `{ x, z, scala }` rispetto alla propria bottiglia, `z < 0`, dentro l'inquadratura `laterale`).

- [ ] **Step 1:** `flottiglia.js`: modello leggero (vetro `MeshStandardMaterial` trasparente su `LatheGeometry`, tappo e pergamena) con geometrie e materiali condivisi; un gruppo per posto, nascosto finché `mostra` non lo accende; ogni fotogramma posizione = bottiglia propria + offset, quota e inclinazione da `galleggiamento`; `distruggi` toglie tutto dalla scena e libera geometrie e materiali.
- [ ] **Step 2:** `viaggio.js`: crea la flottiglia, attende `contesto.inMare`; se non null mostra i posti e aggiunge `p.contatore-mare` con `Bottiglie in mare: ${totale}`; `smonta` chiama `distruggi`. Ignora risultati arrivati dopo lo smontaggio.
- [ ] **Step 3:** CSS `.contatore-mare`: in basso a sinistra (`position: fixed`, margini con `env(safe-area-inset-*)`), stile pillola di `.data-arrivo`, più piccola.
- [ ] **Step 4: Verificare** con il server `sito-rete` in verticale (375×812): `?demo=viaggio&altre=19` tutte le bottiglie visibili e distinte, `&altre=3`, `&altre=0` (contatore 1), `&altre=errore` (nessun contatore), `?demo=viaggio&semplice` invariata; console pulita; `mondo.fotogrammi` in 10 s ≈ 300.
- [ ] **Step 5:** `npm run test:mondo` → PASS. `git commit -m "Viaggio: bottiglie degli altri e contatore" -- docs/js/mondo/flottiglia.js docs/js/scene3d/viaggio.js docs/css/mondo.css`

### Task 5: Script di collegamento e documenti

**Files:** Create `strumenti/mare.mjs`, `strumenti/collega-mare.mjs`, `test/strumenti.test.mjs`; Modify `strumenti/genera-codici.mjs`, `package.json`, `README.md`, `MANUTENZIONE.md`

**Interfaces:** Produces `export async function collegaMare(db, codice): Promise<'collegata' | 'gia-collegata' | 'prova' | 'mancante'>` in `strumenti/mare.mjs`
(transazione firebase-admin: legge la bottiglia; prova se `durataSecondi < 3600`; se manca `mare` crea `mare/{id}` con `partenza` e `durataSecondi` della bottiglia e scrive `mare` nella bottiglia).

- [ ] **Step 1: Test che falliscono** (`test/strumenti.test.mjs`, firebase-admin sull'emulatore, progetto `demo-scriptanavigant`):
  bottiglia vera mai lanciata → `'collegata'`, voce con `partenza: null`, `durataSecondi` uguale, id di 20 caratteri; seconda chiamata → `'gia-collegata'` e nessuna nuova voce;
  bottiglia in viaggio → voce con la stessa `partenza`; bottiglia con durata 120 → `'prova'` e nessuna voce; codice inesistente → `'mancante'`.
- [ ] **Step 2:** `package.json`: `test:regole` esegue `node --test test/regole.test.mjs test/strumenti.test.mjs`; `npm run test:regole` → FAIL.
- [ ] **Step 3:** `mare.mjs`; `collega-mare.mjs` (stessa apertura di `genera-codici`: emulatore o chiave; elenca le bottiglie, riepilogo per esito, scrive solo con `--conferma`); `genera-codici.mjs` chiama `collegaMare` per ogni bottiglia vera creata.
- [ ] **Step 4:** `npm test` → tutto PASS; `collega-mare.mjs` senza `--conferma` sull'emulatore stampa il riepilogo e non scrive.
- [ ] **Step 5:** README (dati `mare/{id}`, campo `mare`, regole, script); MANUTENZIONE (dopo `genera-codici`, e una volta per le bottiglie esistenti: `node strumenti/collega-mare.mjs --conferma`; il registro non contiene codici né testi).
- [ ] **Step 6:** `git commit -m "Script e documenti: registro del mare"` con i file del task.

### Task 6: Produzione (solo con il via dell'utente)

- [ ] **Step 1:** chiedere il via per: regole (`npx firebase deploy --only firestore:rules --project scriptanavigant`), `node strumenti/collega-mare.mjs` (prima senza `--conferma`, poi con), push su `main`.
- [ ] **Step 2:** con il via, in quest'ordine: regole, collegamento, push. Verificare il sito pubblico e `?demo=viaggio&altre=5`.
