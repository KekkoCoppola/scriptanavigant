# Manutenzione di ScriptaNavigant

Nessuna scadenza e nessun costo: piano Firebase Spark, sito su GitHub Pages. Serve solo questo.

## Una volta l'anno (10 minuti)

1. **Entra nell'account Google** del progetto (Gmail o console Firebase). Google può cancellare gli
   account personali inattivi da 2 anni, e con loro il progetto e tutti i messaggi. Entra anche in GitHub.
2. **Backup**: dalla cartella del repo, con la chiave in `~/.scriptanavigant/chiave-servizio.json`,
   esegui `node strumenti/backup.mjs`. Poi copia tutta la cartella `~/.scriptanavigant/` (codici,
   chiave, backup) su una chiavetta o in un cloud privato.
3. **Bottiglia di prova**: apri il link della riga `P1` di `codici.csv`, scrivi, scegli "2 minuti",
   lancia, aspetta 2 minuti e rileggi. Se funziona, funziona per tutti.
4. **Piano**: nella [console Firebase](https://console.firebase.google.com/project/scriptanavigant/overview)
   in basso a sinistra deve esserci ancora **Spark**, senza fatturazione.

## Un secondo proprietario

Console Firebase → ⚙️ Impostazioni progetto → **Utenti e autorizzazioni** → Aggiungi membro →
email Google di una persona fidata, ruolo **Proprietario**. Deve accettare l'invito. Se perdi
l'accesso al tuo account, il progetto resta raggiungibile.

## Mai

- **Mai rinominare l'utente GitHub o il repo**, né renderlo privato: i link scritti nei tag
  (`kekkocoppola.github.io/scriptanavigant/?b=…`) smetterebbero di funzionare per sempre.
- Mai cancellare il progetto Firebase, passare al piano Blaze o pubblicare regole senza `npm test`.
- Mai condividere `chiave-servizio.json`: dà accesso completo al database. Se finisce in giro:
  Google Cloud → IAM → Account di servizio → elimina la chiave, poi generane una nuova dalla console
  Firebase (Impostazioni progetto → Account di servizio → Genera nuova chiave privata).

## Leggere i messaggi

Console Firebase → **Firestore Database** → Dati → `bottiglie` → codice → `messaggi` → numero →
campo `testo`. Il codice corrisponde a una riga di `codici.csv`, dove `numero` è il numero scritto
sotto la bomboniera. Gli invitati lo sanno: la pergamena avvisa che chi gestisce il database può leggerli.

## Correggere una bottiglia dalla console

Dalla console le regole non valgono: si può cambiare tutto. **Prima fai il backup**
(`node strumenti/backup.mjs`). Console Firebase → Firestore Database → Dati → `bottiglie` → codice
(la riga di `codici.csv`).

- **Durata sbagliata**: cambia `durataSecondi` in `15724800` (6 mesi), `31536000` (1 anno) o
  `63072000` (2 anni). L'arrivo è `partenza` + durata e si ricalcola da solo.
- **Farla arrivare subito**: porta `partenza` indietro, a una data più lontana della durata.
  **Mai** abbassare `durataSecondi` sotto `3600` su una bottiglia vera: diventerebbe "di prova" e ai
  lanci successivi offrirebbe solo 1, 2 o 4 minuti.
- **Annullare un lancio** (messaggio `n` sbagliato): cancella `messaggi/{n}` e metti `viaggio` a
  `n − 1`. Se era il primo lancio metti `partenza` a null; altrimenti a una data vecchia, così il
  viaggio precedente risulta arrivato.

I campi devono restare dello stesso tipo: numeri interi senza decimali, `partenza` di tipo
timestamp. Con un tipo sbagliato la bottiglia resta bloccata finché non lo correggi.

Ogni bottiglia vera ha anche il campo `mare`: l'id della sua voce nel registro `mare`, che decide
solo se e quanto a lungo la si vede sullo sfondo del viaggio degli altri. Se cambi `partenza` o
`durataSecondi` di una bottiglia, copia gli stessi valori nella sua voce `mare/{id}`; se annulli il
primo lancio, metti a null anche la `partenza` della voce. **Mai** cancellare una voce `mare` né il
campo `mare` di una bottiglia: con il campo e senza la voce i lanci di quella bottiglia fallirebbero.
Se succede, `node strumenti/collega-mare.mjs --conferma` ricrea le voci mancanti.

## Registro del mare

Le bottiglie create prima del registro non sono collegate: una volta sola, dopo aver pubblicato
le regole, lancia `node strumenti/collega-mare.mjs` (riepilogo) e poi con `--conferma`.
`genera-codici.mjs` collega da solo le bottiglie nuove. Dopo un ripristino dal backup
(`backup.mjs --ripristina`) rilancia `collega-mare.mjs --conferma`: il backup non contiene il
registro, che si ricostruisce dalle bottiglie.

## Tag NFC: scrivere, controllare, bloccare

1. **Scrivere** (Android, app NFC Tools): Scrivi → Aggiungi un record → URL/URI → incolla il link
   della riga del CSV → Scrivi → avvicina il tag. Annota il `numero` sotto la bomboniera.
2. **Controllare**: telefono sbloccato, avvicina il tag. Deve aprirsi la pergamena e il codice
   nell'indirizzo deve essere quello della riga giusta. Prova con almeno un Android e un iPhone
   (iPhone XS e successivi leggono il tag senza app).
3. **Bloccare** (NFC Tools → Altro → Blocca il tag), solo dopo il controllo. **Il blocco è
   irreversibile**: il tag non si potrà più riscrivere. Se un tag bloccato si rompe o è sbagliato,
   scrivi lo **stesso link** su un tag nuovo: la bottiglia e i suoi messaggi restano.
