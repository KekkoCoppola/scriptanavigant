// Funzioni pure: nessun accesso a rete, DOM o orologio.
// L'ora corrente arriva sempre da fuori (parametro `adesso`).

/** Formato dei codici delle bottiglie: 16 caratteri tra A-Z a-z 0-9. */
const FORMATO_CODICE = /^[A-Za-z0-9]{16}$/;

/** Lunghezza massima del messaggio, uguale al limite in firestore.rules. */
export const LUNGHEZZA_MASSIMA = 2000;

/**
 * Vero se il codice ha il formato giusto. Da controllare prima di
 * interrogare il database.
 * @param {unknown} codice
 * @returns {boolean}
 */
export function codiceValido(codice) {
  return typeof codice === 'string' && FORMATO_CODICE.test(codice);
}

/** Converte Date o millisecondi in millisecondi; NaN se non valido. */
function inMillisecondi(valore) {
  if (valore instanceof Date) return valore.getTime();
  if (typeof valore === 'number') return valore;
  return NaN;
}

/**
 * Calcola la scena da mostrare.
 *
 * @param {{ viaggio: number, partenza: Date|number|null, durataSecondi: number }} bottiglia
 *   Stato della bottiglia. `partenza` è null finché non viene lanciata.
 * @param {Date|number} adesso  Ora corrente (Date o millisecondi).
 * @returns {{ scena: 'pergamena'|'viaggio'|'spiaggia', arrivo: Date|null, progresso: number }}
 *   `progresso` va da 0 (appena partita) a 1 (arrivata).
 * @throws {TypeError} se i dati della bottiglia non sono coerenti.
 */
export function calcolaStato(bottiglia, adesso) {
  const viaggio = bottiglia?.viaggio;
  if (!Number.isInteger(viaggio) || viaggio < 0) {
    throw new TypeError('Bottiglia non valida: viaggio');
  }

  if (viaggio === 0) {
    return { scena: 'pergamena', arrivo: null, progresso: 0 };
  }

  const partenza = inMillisecondi(bottiglia.partenza);
  const durata = bottiglia.durataSecondi * 1000;
  const ora = inMillisecondi(adesso);
  if (!Number.isFinite(partenza)) throw new TypeError('Bottiglia non valida: partenza');
  if (!Number.isFinite(durata) || durata <= 0) throw new TypeError('Bottiglia non valida: durataSecondi');
  if (!Number.isFinite(ora)) throw new TypeError('Ora corrente non valida');

  const arrivo = partenza + durata;

  if (ora >= arrivo) {
    return { scena: 'spiaggia', arrivo: new Date(arrivo), progresso: 1 };
  }

  // Se l'orologio del telefono è indietro rispetto alla partenza, resta a 0.
  const progresso = Math.min(1, Math.max(0, (ora - partenza) / durata));
  return { scena: 'viaggio', arrivo: new Date(arrivo), progresso };
}

/** Durate che chi lancia può scegliere (le stesse accettate da firestore.rules). */
export const DURATE_VERE = Object.freeze([
  { secondi: 15724800, etichetta: '6 mesi' },
  { secondi: 31536000, etichetta: '1 anno' },
  { secondi: 63072000, etichetta: '2 anni' },
]);
export const DURATE_PROVA = Object.freeze([
  { secondi: 60, etichetta: '1 minuto' },
  { secondi: 120, etichetta: '2 minuti' },
  { secondi: 240, etichetta: '4 minuti' },
]);
const SOGLIA_PROVA = 3600; // sotto un'ora la bottiglia è di prova

/**
 * Le tre durate offerte per una bottiglia, con la data d'arrivo se partisse `ora`.
 * La famiglia (prova o vera) si riconosce dalla durata attuale, come nelle regole.
 * @param {number} durataSecondi durata attuale della bottiglia
 * @param {Date|number} ora
 * @returns {{ secondi: number, etichetta: string, arrivo: Date }[]}
 */
export function opzioniDurata(durataSecondi, ora) {
  if (!Number.isFinite(durataSecondi) || durataSecondi <= 0) throw new TypeError('Bottiglia non valida: durataSecondi');
  const inizio = inMillisecondi(ora);
  if (!Number.isFinite(inizio)) throw new TypeError('Ora non valida');
  const elenco = durataSecondi < SOGLIA_PROVA ? DURATE_PROVA : DURATE_VERE;
  return elenco.map(({ secondi, etichetta }) => ({ secondi, etichetta, arrivo: new Date(inizio + secondi * 1000) }));
}

/** Posti fissi sullo sfondo del viaggio per le bottiglie degli altri. */
export const POSTI_MARE = 19;

/**
 * Dalle voci del registro pubblico `mare` ai posti da disegnare sullo sfondo del viaggio.
 * Il posto di una bottiglia è la sua posizione tra gli id altrui ordinati (modulo POSTI_MARE):
 * gli id non cambiano, quindi ogni bottiglia ritrova sempre lo stesso posto.
 * @param {{ id: string, partenza: Date|number|null, durataSecondi: number }[]} voci
 * @param {string|null} mioId id `mare` della propria bottiglia (esclusa dallo sfondo)
 * @param {Date|number} ora
 * @returns {{ posti: number[], totale: number }} posti occupati (crescenti) e bottiglie in mare, propria compresa
 */
export function bottiglieInMare(voci, mioId, ora) {
  const adesso = inMillisecondi(ora);
  const altre = voci
    .filter((v) => v && typeof v.id === 'string' && v.id !== mioId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const posti = new Set();
  let inMare = 0;
  altre.forEach((v, i) => {
    const partenza = inMillisecondi(v.partenza);
    const durata = v.durataSecondi * 1000;
    if (!Number.isFinite(partenza) || !Number.isFinite(durata) || durata <= 0) return;
    if (partenza + durata <= adesso) return;
    inMare++;
    posti.add(i % POSTI_MARE);
  });
  return { posti: [...posti].sort((a, b) => a - b), totale: inMare + 1 };
}
