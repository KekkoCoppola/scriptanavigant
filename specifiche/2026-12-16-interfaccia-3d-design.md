# Interfaccia 3D: design

Data: 2026-12-16. Stato: da approvare.
Fuori da `docs/` di proposito: `docs/` è il sito pubblicato.

## Intento

Trasformare le scene segnaposto in un piccolo gioco 3D per telefono. Gli invitati sono poco
propensi a "compilare" qualcosa: un gesto da giocare (raccogliere la bottiglia, sfilare la
pergamena, tappare, lanciare) deve far venire voglia di scrivere, non ostacolarla.

## Obiettivi

- Le quattro esperienze descritte sotto, su telefono in verticale, Android e iPhone.
- Logica, regole e dati invariati: il blocco di un anno resta nelle regole del database.
- Atmosfera sonora: onde in loop, gabbiani a caso, splash quando la bottiglia tocca l'acqua.

## Non obiettivi

- Nuovi campi nel database; identificare chi scrive (le bomboniere restano anonime).
- Login, statistiche, servizi esterni, CDN.
- Una versione desktop curata: funziona, ma si progetta per il telefono.

## Anti-obiettivi (fallimento anche se "funziona")

- Un invitato non riesce a lanciare perché un minigioco è difficile o lungo.
- Il testo scritto va perso (rete, scheda chiusa, minigioco interrotto).
- Il lancio sembra riuscito ma il messaggio non è salvato.
- Il telefono scalda o la batteria crolla durante il loop del viaggio.
- Il messaggio diventa leggibile durante il viaggio (resta impossibile: lo garantiscono le regole).

## Vincoli

- Nessuna risorsa remota; l'unica rete è Firestore. Nessuna build per pubblicare: le librerie si
  impacchettano una volta in `docs/vendor/` e si committano, come già Firebase.
- Moduli JavaScript nativi, nessun framework. Testi solo con `textContent`.
- Peso: al primo caricamento al massimo ~450 KB compressi; l'audio si scarica dopo il primo tocco.

## Le esperienze

**1. Spiaggia di partenza** (scena `pergamena`: primo messaggio o nuovo messaggio)

- Inquadratura fissa: spiaggia di un'isola deserta sul lato **sinistro**, mare che si apre verso
  destra, onde che arrivano sul bagnasciuga, palme, cielo di giorno.
- Bottiglia di vetro piantata di sbieco nella sabbia, **aperta**: tappo di sughero accanto,
  pergamena arrotolata visibile dentro. Dopo qualche secondo un leggero luccichio invita a toccarla.
- Tocco: la bottiglia si solleva verso la camera, lo sfondo si sfoca.
- Si sfila la pergamena trascinandola verso l'alto (un tocco la fa uscire da sola).
- La pergamena si srotola e diventa il foglio: campo di testo vero sopra la carta, contatore
  "N / 2000", pulsante "Conferma", nota sulla privacy. La bozza si salva a ogni lettera, come oggi.
- **Conferma = salvataggio nel database, subito.** La pergamena si arrotola mentre salva.
  Se fallisce si riapre con il testo intatto e l'errore. Se qualcuno l'ha lanciata un attimo prima,
  si passa al viaggio con l'avviso (come oggi). Se riesce, esperienza 2.

**2. Tappo e lancio** (scena `lancio`, solo dopo il salvataggio riuscito)

- La pergamena entra nella bottiglia.
- Tappo: il sughero è sopra il collo; si spinge verso il basso con il dito, 2–3 spinte e entra.
- Lancio: si tiene premuto e si trascina indietro come una fionda, poi si rilascia; più forza, più
  lontano. Anche il lancio più debole arriva in acqua.
- Ogni minigioco ha un pulsante alternativo ("Chiudi", "Lancia") che fa la stessa cosa con un tocco.
- Volo ad arco con la camera che segue, splash, la bottiglia galleggia, la camera si porta di lato:
  si entra nel viaggio senza stacchi. Dalla conferma al viaggio: circa 10–20 secondi.

**3. In viaggio** (scena `viaggio`; anche chi riapre il link durante l'anno)

- Camera laterale ad altezza mare. La bottiglia, tappata con la pergamena dentro, galleggia e
  dondola sulle onde che scorrono da sinistra a destra. Loop continuo, senza fine.
- In sovrimpressione, discreto: "Arriverà a riva il {data}".
- Se la pagina è aperta al momento dell'arrivo, si passa da soli all'esperienza 4.

**4. Spiaggia di arrivo** (scena `spiaggia`)

- Spiaggia dell'altro lato: isola sul lato **destro**, composizione specchiata rispetto alla
  partenza e diversa (altre palme, scogli, conchiglie). Proposta: luce del tramonto, per sentire
  che è passato del tempo.
- Bottiglia conficcata nella sabbia, sporca di sabbia, **col tappo**.
- Tocco: si solleva, sfondo sfocato. Si stappa trascinando il tappo verso l'alto (o con un tocco).
- La pergamena esce e si srotola con il messaggio e la data in cui è stato scritto.
- Azioni: "Scrivi un nuovo messaggio" (pergamena nuova e vuota, poi esperienze 1 e 2 lanciando da
  questa spiaggia) e "Messaggi precedenti" (l'elenco dei viaggi passati che già esiste).

**Caricamento ed errori**: mare e cielo che si muovono mentre arrivano i dati; gli errori (codice
mancante, non trovato, rete, servizio) sono un pannello sopra il mare calmo, con i testi di oggi.

## Approcci considerati

1. **Three.js impacchettato in `docs/vendor/` (scelto).** Vero 3D con camera che segue, onde in
   shader, poco codice nostro. Costo: una dipendenza (~150 KB compressi), aggiornabile con uno script.
2. WebGL scritto a mano. Nessuna dipendenza, ma molto più codice e più bug per lo stesso risultato.
3. 2.5D con livelli illustrati e Canvas 2D. Più leggero, ma niente vera camera che segue la
   bottiglia, e servirebbero illustrazioni che il progetto non ha.

## Come è fatto (decisioni)

- **Mondo persistente.** Un solo canvas WebGL fuori da `#scena`, sotto l'interfaccia, creato una
  volta e mai smontato tra una scena e l'altra (niente lampi né ricariche). Le scene in
  `docs/js/scene/` restano il punto d'ingresso: comandano il mondo (es. "vai alla spiaggia di
  arrivo") e disegnano sopra l'interfaccia DOM (campo di testo, pulsanti, date). `main.js` e il
  contratto `monta(contenitore, contesto, azioni)` non cambiano, salvo l'avvio del mondo.
- **Modelli generati nel codice**, stile low-poly luminoso: bottiglia per rivoluzione, tappo,
  pergamena deformabile, sabbia, palme, scogli, mare con onde in shader, cielo a gradiente.
  Blender solo se un elemento non rende (es. le palme), esportato come `.glb` dentro `docs/`.
- **Sfocatura**: lo sfondo si disegna a bassa risoluzione e sfocato quando la bottiglia è in mano;
  la bottiglia sopra, a piena risoluzione.
- **Pergamena**: srotolamento in 3D; il testo vive in un campo di testo DOM con aspetto di carta,
  allineato alla pergamena. In lettura il messaggio è un elemento DOM riempito con `textContent`.
- **Salvataggio**: `azioni.lancia(testo)` alla conferma; i minigiochi partono solo dopo il successo;
  alla fine `azioni.avanti()` porta al viaggio, con il mondo già in posizione.
- **Audio** (Web Audio): parte al primo tocco, come impongono i browser; su iPhone l'interruttore
  silenzioso lo spegne. Onde: il file è di soli 4 s, due copie sfasate in loop per mascherare la
  ripetizione. Gabbiani: uno a caso ogni 8–25 s, volume e posizione stereo variabili. Splash
  all'impatto. Pulsante per togliere l'audio sempre visibile. File convertiti in `.m4a` (AAC) in
  `docs/audio/`, con le licenze in `docs/audio/CREDITI.txt`.
- **Prestazioni**: densità pixel al massimo 2 (1,5 se il telefono rallenta), 60 fps durante le
  interazioni, 30 fps nel loop del viaggio, nessun disegno a scheda nascosta.
- **Ripiego e accessibilità**: senza WebGL o con "riduci movimento" attivo si usano le scene semplici
  di oggi, conservate. Il canvas è nascosto agli screen reader; testi e stati sono nel DOM.
- **Anteprima**: `?demo=` funziona per ogni momento anche in 3D, senza rete. Dal telefono si può
  vedere in rete locale (`http://IP-del-PC:8000/?demo=...`).
- **Libreria**: `three` a versione fissa tra le dipendenze di sviluppo, impacchettata con esbuild
  (solo le parti usate) in `docs/vendor/three.js` da `strumenti/impacchetta-three.mjs`.

## Lasciato al costruttore

Palette, luci e proporzioni dentro lo stile scelto; curve e tempi delle animazioni; soglie dei
gesti (purché ogni minigioco si chiuda in pochi secondi); organizzazione interna dei moduli del mondo.

## Ancora aperto (dell'utente)

- Licenza di gabbiani e splash: il repo è pubblico, serve sapere da dove vengono.
- Suoni aggiuntivi (tappo, stappo, pergamena): si decidono dopo.

## Consegna a tappe, ognuna mostrata all'utente

1. Mondo e spiaggia di partenza ferma: bottiglia, onde, palme, audio d'ambiente.
2. Raccolta, sfocatura, pergamena, scrittura, conferma con salvataggio.
3. Tappo, lancio, volo, splash, viaggio in loop.
4. Spiaggia di arrivo: stappare, leggere, nuovo messaggio, messaggi precedenti.
5. Ripiego, accessibilità, prestazioni, prova sui telefoni, pubblicazione.
