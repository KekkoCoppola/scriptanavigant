// Registro pubblico del mare: una voce anonima per ogni bottiglia vera (id casuale, partenza, durata).
// Il sito lo legge per mostrare le bottiglie degli altri durante il viaggio. Nessun codice, nessun testo:
// l'id non deriva dal codice e non permette di risalire alla bottiglia.
// Lo usano genera-codici.mjs (bottiglie nuove) e collega-mare.mjs (bottiglie già esistenti).

import { randomInt } from 'node:crypto';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Sotto questa durata la bottiglia è di prova e resta fuori dal registro (come SOGLIA_PROVA del sito). */
const SOGLIA_PROVA = 3600;

/** Id casuale di 20 caratteri per una voce del registro. */
export function nuovoIdMare() {
  let id = '';
  for (let i = 0; i < 20; i++) id += ALFABETO[randomInt(ALFABETO.length)];
  return id;
}

/**
 * Collega una bottiglia al registro, in una transazione: crea la voce `mare/{id}` con partenza e durata
 * della bottiglia e scrive `mare: id` nella bottiglia. Non tocca bottiglie già collegate o di prova.
 * Ripara un collegamento rotto (la bottiglia ha `mare` ma la voce non esiste più, per esempio dopo un
 * ripristino dal backup): senza la voce ogni lancio dal sito fallirebbe, quindi la ricrea con lo stesso id.
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {string} codice
 * @returns {Promise<'collegata' | 'ricollegata' | 'gia-collegata' | 'prova' | 'mancante'>}
 */
export function collegaMare(db, codice) {
  const rif = db.collection('bottiglie').doc(codice);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(rif);
    if (!s.exists) return 'mancante';
    const b = s.data();
    if (typeof b.mare === 'string') {
      const voce = db.collection('mare').doc(b.mare);
      if ((await tx.get(voce)).exists) return 'gia-collegata';
      tx.create(voce, { partenza: b.partenza ?? null, durataSecondi: b.durataSecondi });
      return 'ricollegata';
    }
    if (typeof b.durataSecondi !== 'number' || b.durataSecondi < SOGLIA_PROVA) return 'prova';
    const voce = db.collection('mare').doc(nuovoIdMare());
    tx.create(voce, { partenza: b.partenza ?? null, durataSecondi: b.durataSecondi });
    tx.update(rif, { mare: voce.id });
    return 'collegata';
  });
}
