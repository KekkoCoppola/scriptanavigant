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
