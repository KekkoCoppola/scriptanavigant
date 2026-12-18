# Bottiglie degli altri in mare: design

Data: 2026-12-18. Stato: approvato.
Fuori da `docs/` di proposito: `docs/` è il sito pubblicato.

## Intento

Durante il viaggio chi apre il link non vede solo la propria bottiglia: sullo sfondo navigano le
bottiglie degli altri invitati che sono in mare in quel momento. Il viaggio diventa condiviso: il mare
è popolato da persone vere della stessa festa, non da un effetto grafico. Tutto resta anonimo.

## Obiettivi

- Scena del viaggio (3D): la propria bottiglia in primo piano come oggi; sullo sfondo una bottiglia
  per ogni altra bottiglia **in mare adesso** (partita e non ancora arrivata), fino a 19.
- 19 posti fissi sullo sfondo, a distanze diverse, tutti dentro l'inquadratura laterale anche su
  telefono in verticale. Ogni bottiglia occupa **sempre lo stesso posto** (assegnazione stabile, non a
  caso a ogni visita). Le bottiglie dondolano con le onde e vanno con la corrente insieme alla propria.
- Contatore "Bottiglie in mare: N" (N comprende la propria), piccola pillola in basso a sinistra nello
  stile di `.data-arrivo`.
- Una bottiglia che arriva sparisce dallo sfondo (al più tardi alla visita successiva).
- Se il registro non si legge: solo la propria bottiglia, nessun contatore, nessun messaggio d'errore.
- Demo: `?demo=viaggio&altre=N` (N da 0 a 19) mostra N bottiglie altrui e il contatore N + 1.

## Non obiettivi

- Nomi, numeri di bomboniera, messaggi o qualsiasi dato che identifichi chi ha lanciato.
- Bottiglie altrui nelle altre scene (spiaggia, pergamena, lancio) o nelle scene semplici senza 3D.
- Aggiornamento in tempo reale mentre la pagina è aperta (basta la lettura all'apertura della scena).
- Garanzia crittografica che ogni voce del registro sia un lancio vero (vedi Decisioni).

## Anti-obiettivi

- Il sito può elencare o dedurre i codici delle bottiglie (oggi `list` è chiuso apposta: il codice è
  la chiave per leggere i messaggi e lanciare).
- Un lancio fallisce per colpa del registro (sito vecchio in cache, registro mancante).
- Il telefono scalda o scende sotto i 30 fotogrammi al secondo nel viaggio per le bottiglie in più.
- La bottiglia di prova P1 compare in mare a ogni controllo annuale.

## Vincoli

- Piano Spark: nessuna funzione sul server; tutto con regole Firestore e scritture del client.
- Il blocco temporale resta nelle regole con l'ora del server. Nessuna CDN, nessuna build.
- Scritture in produzione (configurazione delle bottiglie esistenti, regole, push) solo con il via
  esplicito dell'utente; `npm test` verde prima di pubblicare le regole.
- Testi solo con `textContent`; rispetto di `prefers-reduced-motion`.

## Approcci considerati

- **Registro pubblico "mare"** (scelto): a ogni lancio la stessa scrittura atomica aggiorna anche una
  voce anonima (partenza, durata). Il sito legge le voci e conta quelle in mare. Unico modo per sapere
  chi è in mare adesso senza esporre i codici.
- **Aprire l'elenco delle bottiglie**: scartato, esporrebbe tutti i codici.
- **Bottiglie decorative in numero fisso**: scartato, non riflette ciò che fanno gli altri.
- **Contatore che cresce soltanto**: scartato, l'utente vuole solo quelle in mare adesso.

## Decisioni

Dell'utente:
- Solo le bottiglie in mare adesso; spariscono all'arrivo.
- Posti fissi sullo sfondo (max 19) e la propria in primo piano.
- Contatore "Bottiglie in mare: N" in un punto poco invasivo.

Di chi costruisce (proposte accettate):
- **Dati**: collezione `mare/{id}`, un documento per bottiglia vera, `id` casuale di 20 caratteri
  `[A-Za-z0-9]` che non deriva dal codice. Campi: `partenza` (timestamp | null) e `durataSecondi`
  (int). Il documento della bottiglia riceve il campo `mare` (string, l'id), scritto solo dagli script.
  Le bottiglie di prova non hanno `mare`.
- **Lancio**: se la bottiglia ha `mare`, la stessa scrittura atomica aggiorna `mare/{id}` con
  `partenza = ora del server` e la `durataSecondi` scelta. Il registro non è obbligatorio per il
  lancio (un sito vecchio in cache lancia lo stesso, la sua bottiglia non comparirà in mare).
  `mare/{id}` e il campo `mare` nascono insieme (stessa transazione dello script), così un lancio non
  tenta mai di aggiornare una voce che non esiste.
- **Regole di `mare/{id}`**: `get` e `list` liberi; `create` e `delete` chiusi; `update` solo se
  cambiano soltanto `partenza` e `durataSecondi`, con `partenza == request.time` e `durataSecondi` tra
  15724800, 31536000, 63072000. Il campo `mare` della bottiglia non si può cambiare dal sito.
  Rischio accettato: chi conosce la struttura può far "ripartire" una voce del registro e far
  comparire una bottiglia in più; il danno è solo grafico.
- **In mare adesso**: `partenza != null` e `partenza + durataSecondi > ora`. La propria bottiglia si
  esclude con il suo id `mare`; il contatore la comprende (se è in viaggio è per forza in mare).
- **Posto stabile**: si ordinano tutti gli id del registro; il posto di una bottiglia è la sua
  posizione in quell'ordine (esclusa la propria), modulo 19. Gli id non cambiano, quindi il posto non
  cambia; due bottiglie sullo stesso posto (oltre 19) mostrano una sola bottiglia, il contatore resta
  giusto.
- **Grafica**: un modello leggero della bottiglia (vetro semplice, tappo, pergamena), geometrie
  condivise, nessun effetto speciale per bottiglia; i posti sono fissi rispetto alla propria
  bottiglia (si muovono con lei nella corrente) e ciascuno dondola con `galleggiamento()` nella sua
  posizione. Dimensioni e distanze tali che le più vicine si riconoscano e le più lontane siano punti.
- **Configurazione iniziale**: script `strumenti/collega-mare.mjs` (come gli altri: riepilogo, scrive
  solo con `--conferma`, emulatore con `FIRESTORE_EMULATOR_HOST`). Per ogni bottiglia vera senza `mare`
  crea `mare/{id}` copiando `partenza` e `durataSecondi` attuali e scrive `mare` nella bottiglia, in
  un'unica transazione per bottiglia. `genera-codici.mjs` fa lo stesso per le nuove bottiglie vere.
- **Lettura**: `dati.leggiMare()` legge tutta la collezione (circa 20 documenti) all'apertura della
  scena del viaggio; con un errore restituisce null.

## Lasciato a chi costruisce

- Coordinate esatte dei 19 posti e scala del modello leggero, verificate con schermate in verticale.
- Dove vive il modello leggero (`mondo/`), come si aggiorna ogni fotogramma, come si nasconde fuori
  dalla scena del viaggio.
- Testo e stile esatti della pillola, aggiornamento di README e MANUTENZIONE, test di regole,
  stato e mondo.
