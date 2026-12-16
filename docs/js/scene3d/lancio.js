// Scena 3D: lancio. Parte solo dopo che il server ha salvato il messaggio.
// La pergamena entra nella bottiglia; si spinge giù il tappo (o "Chiudi"); si tira indietro come una
// fionda e si lascia andare (o "Lancia"): la bottiglia vola, cade in mare e la corrente la porta via.
// contesto: viaggio (il numero del viaggio appena salvato), mondo
// azioni:   avanti()

import * as THREE from '../../vendor/three.js';
import { flussoLancio } from '../mondo/flussi.js';
import { spingiTappo, forzaLancio, voloDa, DERIVA } from '../mondo/gioco.js';
import { trascina } from '../mondo/gesti.js';
import { creaSchizzi } from '../mondo/schizzi.js';
import { SFILATA_PERGAMENA } from '../mondo/bottiglia.js';

export const sulMondo = true;

const FORZA_PULSANTE = 0.5; // "Lancia" equivale a un lancio di media forza
const FORZA_MINIMA = 0.1; // sotto, il rilascio non lancia: la bottiglia torna in mano
const RIVA_PREDEFINITA = { lato: -1, fase: 0 };
const liscio = (p) => p * p * (3 - 2 * p);
const uscita = (p) => 1 - (1 - p) * (1 - p);

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;
  const flusso = flussoLancio();
  const stacchi = [];
  let attivo = true;

  // di solito si arriva dalla pergamena, già sul posto con la bottiglia in mano; nella demo no
  mondo.vai(contesto.viaggio > 1 ? 'arrivo' : 'partenza');
  mondo.fps(60);
  mondo.sfoca(true);
  mondo.inquadra('mano');
  bottiglia.assetto('aperta');
  bottiglia.rimettiPergamena();
  const pergamena = bottiglia.pergamena;
  const baseY = pergamena.position.y;
  const FUORI = SFILATA_PERGAMENA - 0.045; // il fondo del rotolo appoggiato alla bocca del collo
  pergamena.position.y = baseY + FUORI;
  bottiglia.mano.peso = 1;
  bottiglia.mano.giu = 1;

  const schizzi = creaSchizzi(mondo.scena);
  stacchi.push(mondo.ogniFotogramma((t, dt) => schizzi.aggiorna(dt)));

  /** Anima per `durata` ms chiamando passo(p) con p da 0 a 1, sincronizzata coi fotogrammi. */
  function anima(durata, passo) {
    return new Promise((risolvi) => {
      const inizio = performance.now();
      const stacca = mondo.ogniFotogramma(() => {
        const p = Math.min(1, (performance.now() - inizio) / durata);
        passo(p);
        if (p >= 1) {
          stacca();
          risolvi();
        }
      });
      stacchi.push(stacca);
    });
  }

  // --- interfaccia ---------------------------------------------------------------------------------
  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = 'Il messaggio è salvato: chiudi la bottiglia e lanciala';

  const superficie = document.createElement('div');
  superficie.className = 'superficie';
  superficie.hidden = true;

  const guida = document.createElement('div');
  guida.className = 'invito';
  guida.hidden = true;
  const guidaTesto = document.createElement('p');
  const guidaPulsante = document.createElement('button');
  guidaPulsante.type = 'button';
  guida.append(guidaTesto, guidaPulsante);
  let azioneGuida = null;
  guidaPulsante.addEventListener('click', () => azioneGuida?.());

  const stato = document.createElement('p');
  stato.className = 'avviso-mondo stato-pergamena in-basso';
  stato.setAttribute('role', 'status');

  contenitore.append(titolo, superficie, guida, stato);

  function mostraGuida(frase, pulsante, azione) {
    guidaTesto.textContent = frase;
    guidaPulsante.textContent = pulsante;
    azioneGuida = azione;
    guida.hidden = false;
    superficie.hidden = false;
  }
  function nascondiGuida() {
    guida.hidden = true;
    superficie.hidden = true;
    azioneGuida = null;
  }

  // un solo gesto attivo alla volta sulla superficie
  let staccaGesto = null;
  function gesto(opzioni) {
    staccaGesto?.();
    staccaGesto = opzioni ? trascina(superficie, opzioni) : null;
  }

  // --- 1. la pergamena entra nella bottiglia --------------------------------------------------------
  async function inserisci() {
    await anima(650, (p) => { bottiglia.mano.giu = 1 - liscio(p); });
    await anima(750, (p) => { pergamena.position.y = baseY + FUORI * (1 - liscio(p)); });
    if (!attivo || !flusso.invia('inserita')) return;
    tappo();
  }

  // --- 2. il tappo: si spinge giù col dito ----------------------------------------------------------
  let posTappo = 0;
  function tappo() {
    // il tappo arriva dall'alto e si appoggia sul collo
    anima(450, (p) => bottiglia.posizioneTappo(-6 * (1 - uscita(p)))).then(() => {
      if (!attivo || flusso.stato !== 'tappo') return;
      mostraGuida('Spingi giù il tappo', 'Chiudi', () => chiudi(1, 380));
      let ultimo = 0;
      gesto({
        muovi(dx, dy) {
          if (flusso.stato !== 'tappo') return;
          const delta = dy - ultimo;
          ultimo = dy;
          posTappo = spingiTappo(posTappo, delta, window.innerHeight);
          bottiglia.posizioneTappo(posTappo);
          if (posTappo >= 1) tappata();
        },
        fine(dx, dy, tocco) {
          ultimo = 0;
          if (tocco && flusso.stato === 'tappo') chiudi(Math.min(1, posTappo + 0.4), 160);
        },
      });
    });
  }

  async function chiudi(fino, durata) {
    const da = posTappo;
    await anima(durata, (p) => {
      posTappo = da + (fino - da) * liscio(p);
      bottiglia.posizioneTappo(posTappo);
    });
    if (posTappo >= 1) tappata();
  }

  async function tappata() {
    if (!flusso.invia('tappata')) return;
    nascondiGuida();
    gesto(null);
    // un piccolo colpo: la bottiglia sobbalza quando il tappo entra
    await anima(220, (p) => { bottiglia.mano.giu = 0.05 * Math.sin(Math.PI * p); });
    if (attivo) fionda();
  }

  // --- 3. la fionda: si tira indietro e si lascia andare --------------------------------------------
  function fionda() {
    mostraGuida('Tira indietro la bottiglia e lasciala andare', 'Lancia', () => lancia(FORZA_PULSANTE));
    gesto({
      muovi(dx, dy) {
        if (flusso.stato !== 'fionda') return;
        bottiglia.mano.giu = 0.32 * forzaLancio(dy, window.innerHeight);
      },
      fine(dx, dy) {
        if (flusso.stato !== 'fionda') return;
        const forza = forzaLancio(dy, window.innerHeight);
        if (forza >= FORZA_MINIMA) {
          lancia(forza);
        } else {
          const da = bottiglia.mano.giu;
          anima(200, (p) => { bottiglia.mano.giu = da * (1 - p); });
        }
      },
    });
  }

  // --- 4. il volo e il tuffo ------------------------------------------------------------------------
  async function lancia(forza) {
    if (!flusso.invia('lanciata')) return;
    nascondiGuida();
    gesto(null);

    // il braccio scatta in avanti e in su prima di lasciare la bottiglia
    const da = bottiglia.mano.giu;
    await anima(160, (p) => { bottiglia.mano.giu = da + (-0.25 - da) * liscio(p); });
    if (!attivo) return;

    const g = bottiglia.gruppo;
    bottiglia.staccaDallaMano();
    mondo.sfoca(false);
    mondo.inquadra('volo');
    const partenza = { x: g.position.x, y: g.position.y, z: g.position.z };
    const q0 = g.quaternion.clone();
    const giro = new THREE.Quaternion();
    const asse = new THREE.Vector3(1, 0, 0.3).normalize(); // capriole, un po' storte
    const giri = (1.2 + forza * 1.6) * Math.PI * 2;
    const riva = mondo.riva ?? RIVA_PREDEFINITA;
    await anima(1250 + forza * 650, (p) => {
      const q = voloDa(partenza, forza, p, riva);
      g.position.set(q.x, q.y, q.z);
      g.quaternion.copy(q0).multiply(giro.setFromAxisAngle(asse, giri * p));
    });
    if (!attivo) return;

    // in acqua: splash, un tuffo sotto la superficie e poi a galla, portata dalla corrente
    mondo.audio?.splash();
    schizzi.lancia(g.position);
    bottiglia.galleggia(true, { riva: mondo.riva, deriva: [DERIVA, 0] });
    g.position.y = -0.14;
    flusso.invia('ammarata');
    stato.textContent = 'La bottiglia è in mare.';
    await mondo.inquadra('laterale', 1800);
    if (!attivo) return;
    mondo.fps(30);
    await anima(2200, () => {});
    if (attivo) azioni.avanti();
  }

  inserisci();

  return function smonta() {
    attivo = false;
    staccaGesto?.();
    for (const stacca of stacchi) stacca();
    schizzi.distruggi();
    if (flusso.stato !== 'inMare') {
      // interrotta a metà: la bottiglia torna come prima, la scena seguente la rimette a posto
      bottiglia.galleggia(false);
      bottiglia.mano.peso = 0;
      bottiglia.mano.giu = 0;
      bottiglia.rimettiPergamena();
    }
    mondo.sfoca(false);
  };
}
