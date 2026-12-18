// UNICO file che parla con Firestore.
// Restituisce oggetti semplici (date come Date) e trasforma ogni errore in ErroreDati.

import {
  initializeApp, getFirestore, connectFirestoreEmulator,
  doc, collection, getDoc, getDocs, writeBatch, serverTimestamp,
} from '../vendor/firebase.js';
import { CONFIGURAZIONE, EMULATORE } from './config.js';

/**
 * Errore con un tipo che il resto del sito sa gestire:
 *  - 'rete'     nessuna connessione
 *  - 'permesso' il database ha rifiutato (viaggio non concluso, bottiglia già partita…)
 *  - 'servizio' database non raggiungibile o non disponibile, quota esaurita, altro
 */
export class ErroreDati extends Error {
  constructor(tipo, causa) {
    super(`Errore dati: ${tipo}`, { cause: causa });
    this.name = 'ErroreDati';
    this.tipo = tipo;
  }
}

let db;
function database() {
  if (!db) {
    if (EMULATORE.attivo) {
      const app = initializeApp({ projectId: EMULATORE.progetto, apiKey: 'emulatore' });
      db = getFirestore(app);
      connectFirestoreEmulator(db, EMULATORE.host, EMULATORE.porta);
    } else {
      db = getFirestore(initializeApp(CONFIGURAZIONE));
    }
  }
  return db;
}

function traduci(errore) {
  if (errore instanceof ErroreDati) return errore;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return new ErroreDati('rete', errore);
  if (errore?.code === 'permission-denied') return new ErroreDati('permesso', errore);
  return new ErroreDati('servizio', errore);
}

const bottigliaRef = (codice) => doc(database(), 'bottiglie', codice);
const messaggioRef = (codice, numero) => doc(database(), 'bottiglie', codice, 'messaggi', String(numero));

/**
 * Legge lo stato di una bottiglia.
 * @returns {Promise<{viaggio:number, partenza:Date|null, durataSecondi:number} | null>} null se il codice non esiste
 */
export async function leggiBottiglia(codice) {
  try {
    const s = await getDoc(bottigliaRef(codice));
    if (!s.exists()) return null;
    const d = s.data();
    return {
      viaggio: d.viaggio, partenza: d.partenza ? d.partenza.toDate() : null, durataSecondi: d.durataSecondi,
      mare: typeof d.mare === 'string' ? d.mare : null,
    };
  } catch (e) {
    throw traduci(e);
  }
}

/**
 * Legge un messaggio. Il database lo concede solo a viaggio concluso.
 * @returns {Promise<{numero:number, testo:string, creato:Date|null} | null>}
 */
export async function leggiMessaggio(codice, numero) {
  try {
    const s = await getDoc(messaggioRef(codice, numero));
    if (!s.exists()) return null;
    const d = s.data();
    return { numero, testo: d.testo, creato: d.creato ? d.creato.toDate() : null };
  } catch (e) {
    throw traduci(e);
  }
}

/**
 * Lancia un messaggio: UNA sola scrittura atomica che crea messaggi/{viaggio+1}
 * e aggiorna viaggio, partenza (ora del server) e durataSecondi scelta da chi lancia.
 * Se la bottiglia è collegata al registro pubblico (mareId), aggiorna anche la sua voce.
 */
export async function lancia(codice, viaggioAttuale, testo, durataSecondi, mareId = null) {
  try {
    const b = writeBatch(database());
    b.set(messaggioRef(codice, viaggioAttuale + 1), { testo, creato: serverTimestamp() });
    b.update(bottigliaRef(codice), { viaggio: viaggioAttuale + 1, partenza: serverTimestamp(), durataSecondi });
    if (mareId) b.update(doc(database(), 'mare', mareId), { partenza: serverTimestamp(), durataSecondi });
    await b.commit();
  } catch (e) {
    throw traduci(e);
  }
}

/**
 * Registro pubblico del mare: una voce anonima per bottiglia (nessun codice, nessun testo).
 * Serve solo alla grafica del viaggio: con qualsiasi errore restituisce null, mai un'eccezione.
 * @returns {Promise<{ id: string, partenza: Date|null, durataSecondi: number }[] | null>}
 */
export async function leggiMare() {
  try {
    const s = await getDocs(collection(database(), 'mare'));
    return s.docs.map((d) => {
      const v = d.data();
      return { id: d.id, partenza: v.partenza ? v.partenza.toDate() : null, durataSecondi: v.durataSecondi };
    });
  } catch {
    return null;
  }
}
