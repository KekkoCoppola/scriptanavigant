# Interfaccia legno e pergamena: design

Data: 2026-12-19. Stato: approvato (strada 2, "legno = si tocca, pergamena = si legge").
Fuori da `docs/` di proposito: `docs/` è il sito pubblicato.

## Intento

Tasti e informazioni a schermo sembrano venire da app diverse: pillole bianche, vetro scuro, incisioni
sulla carta, blu piatto. Tutta l'interfaccia deve appartenere allo stesso mondo della bottiglia e della
spiaggia: stile pirata e caraibico, scrittura corsiva, legno e pergamena.

## Obiettivi

- **Una regola sola:** ciò che si tocca è di legno, ciò che si legge è di pergamena.
- **Tasti:** assi di legno con scritta incisa, identiche in ogni scena, anche sopra la pergamena.
  Il tasto secondario è un'asse più piccola e chiara. "Torna alla spiaggia" ha un solo aspetto.
- **Audio e frecce tra i messaggi:** tondi di legno.
- **Data d'arrivo:** cartiglio di pergamena in alto. **Bottiglie in mare:** etichetta di pergamena più
  piccola, in basso a sinistra.
- **Guide dei gesti, avvisi, errori, caricamento:** su pergamena, mai testo nudo sul mare.
- **Scrittura:** un solo corsivo incluso nel sito, uguale su tutti i telefoni, per messaggi, titoli,
  tasti e guide. Un carattere da vecchia mappa per le scritte piccole (date, contatori, note).
- **Versione semplice** (senza 3D o con "riduci movimento"): stessi colori e stessi caratteri.

## Non obiettivi

- Cambiare gesti, scena 3D, testi, flussi, regole o dati.
- Oggetti 3D interattivi al posto dei tasti HTML; nuovi suoni; nuove decorazioni nella scena.

## Anti-obiettivi

- Un invitato non riesce a leggere una scritta o a capire cosa si tocca.
- L'interfaccia copre la bottiglia o ruba spazio al foglio quando la tastiera è aperta.
- Il passaggio dal rotolo 3D al foglio HTML si vede (oggi è invisibile: stessa carta).

## Vincoli

- Nessuna risorsa remota a runtime e nessuna build: i font stanno in `docs/`, con la licenza accanto.
- Legno e carta disegnati dal codice, come la pergamena attuale: si scaricano solo i font.
- Contrasto del testo almeno 4,5:1; area di tocco almeno 44 px; focus da tastiera visibile.
- Campo di testo ad almeno 16 px (sotto, iPhone fa zoom da solo).
- Testi solo con `textContent`; rispetto di `prefers-reduced-motion`.
- Download dei font e push solo con il via dell'utente.

## Approcci considerati

1. **Tutto pergamena.** Il più semplice, ma tasti e informazioni si confondono.
2. **Legno per i tasti, pergamena per le informazioni (scelto dall'utente).** Si capisce subito cosa si
   tocca; resta HTML, quindi leggibile e accessibile.
3. **Oggetti 3D nella scena** (cartello piantato nella sabbia). Più immersivo, ma più lungo da fare, più
   difficile da leggere su telefono e da rendere accessibile.

## Decisioni di chi costruisce

- **Caratteri:** Marck Script (corsivo) e IM Fell English (vecchia stampa), da verificare sulle schermate.
  Se il corsivo non si legge bene nei messaggi lunghi si cambia solo il file, non lo stile.
- **Dove vive lo stile:** colori, caratteri, tasti e cartigli in `base.css`, comuni alle due versioni;
  in `mondo.css` restano posizioni e parti solo 3D. Gli stili doppi dei tasti si tolgono.
- **Trame:** la carta è quella già condivisa col rotolo 3D; il legno è un disegno nuovo, fatto una volta
  all'avvio del mondo. La versione semplice usa solo colori e sfumature.
- **Modalità scura del telefono:** non cambia più i colori; legno e pergamena sono uguali per tutti.
- **Vetro sfocato tolto ovunque:** fuori stile, e costa lavoro al telefono sopra una scena 3D in movimento.

## Lasciato a chi costruisce

Tinte esatte, venature, chiodi e bordi; dimensioni dei cartigli; verifica con schermate in verticale su
tutte le scene della modalità demo.
