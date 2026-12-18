# Durata del viaggio scelta da chi lancia: design

Data: 2026-12-18. Stato: approvato.
Fuori da `docs/` di proposito: `docs/` è il sito pubblicato.

## Intento

Come in una capsula del tempo, chi lancia sceglie quando la bottiglia approda, invece di un anno
uguale per tutti. Il messaggio diventa più personale e chi l'ha scritto sa quando tornare (non ci
sono login né notifiche).

## Obiettivi

- Dopo "Conferma" sulla pergamena, al posto del pulsante compaiono la domanda "Quando vuoi
  ritrovarla?" e tre pulsanti nello stesso stile: **6 mesi**, **1 anno**, **2 anni**.
- Sotto ogni pulsante la data d'arrivo reale (es. "18 giu 2027").
- Un collegamento "‹ Modifica il messaggio" riporta alla scrittura: dopo il salvataggio non si
  cambia più nulla.
- Toccata una durata, parte la sequenza di oggi: la pergamena si arrotola, si salva, tappo, fionda.
- Stesso comportamento nelle scene semplici (senza 3D) e nella demo (`?demo=pergamena`).
- Si sceglie di nuovo a ogni lancio.

## Non obiettivi

- Una data libera a calendario o altre durate.
- Notifiche, promemoria, "Aggiungi al calendario" (idea per più avanti).
- Script di manutenzione per correggere una bottiglia: l'utente corregge dalla console Firebase.
  MANUTENZIONE.md spiega come (durata sbagliata, far arrivare subito spostando `partenza` indietro,
  annullare un lancio), con l'avvertenza di non abbassare `durataSecondi` sotto un'ora su una
  bottiglia vera: diventerebbe di prova.

## Anti-obiettivi

- Un invitato riesce a impostare una durata diversa dalle tre (es. "tra 5 minuti") aggirando la
  grafica.
- Le bottiglie già create o già in viaggio smettono di funzionare o vanno modificate a mano.
- La data mostrata sul pulsante non coincide con l'arrivo vero.

## Vincoli

- Il blocco temporale resta nelle regole Firestore con l'ora del server.
- Nessuna scrittura sui dati di produzione per migrare: basta pubblicare le regole nuove.
- Le regole si pubblicano solo dopo `npm test` verde e il via esplicito dell'utente.
- Testi solo con `textContent`, rispetto di `prefers-reduced-motion`, nessuna risorsa esterna.

## Approcci considerati

- **A. Calendario libero**: chiaro, ma poco poetico e serve un minimo e un massimo.
- **B. Approdi con un nome** (scelto): poche durate pronte. Chiaro come un calendario, racconta
  qualcosa, e il server può accettare solo quei valori. L'utente ha fissato tre durate senza data
  libera.
- **C. La fionda decide**: più tiri, più lontano e più tardi. Legato al minigioco, ma impreciso.
- Scartato: durata a caso decisa dal mare. Senza notifiche nessuno saprebbe quando tornare.

## Decisioni

Dell'utente:
- Approccio B, tre pulsanti dopo "Conferma", nello stesso stile: 6 mesi, 1 anno, 2 anni.

Di chi costruisce (proposte accettate):
- Durate esatte: 182, 365, 730 giorni. La data sul pulsante è calcolata con gli stessi secondi.
- Bottiglie di prova: 1, 2 e 4 minuti (60, 120, 240 secondi). Il controllo annuale resta
  "aspetta 2 minuti".
- Dati: il lancio scrive anche `durataSecondi` nella stessa scrittura atomica. Le regole accettano
  solo i valori della famiglia della bottiglia, riconosciuta dalla durata che ha già:
  sotto un'ora è di prova (60/120/240), altrimenti vera (182/365/730 giorni). Le bottiglie create
  oggi (365 giorni o 120 secondi) restano compatibili senza migrazione; quelle in viaggio
  finiscono il loro anno.
- `genera-codici.mjs`: l'opzione `--giorni` sparisce; la durata iniziale (365 giorni o 120
  secondi) serve solo a indicare la famiglia.
- Interfaccia: i pulsanti prendono il posto di "Conferma" sulla pergamena; il testo diventa sola
  lettura mentre si sceglie.

## Lasciato a chi costruisce

- Formato della data sotto i pulsanti e come la pergamena si adatta su schermi stretti.
- Come la durata scelta passa da scena ad `azioni.lancia` e a `dati.js`.
- Aggiornamento di test (regole e stato), README e MANUTENZIONE.
