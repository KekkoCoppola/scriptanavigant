// Scena 3D: lancio. Niente pulsanti nei minigiochi: testo guida + segno grafico dopo 2 s + aptica.
// La pergamena si reinserisce trascinando in giù 1:1; il tappo si avvicina trascinando in giù
// finché è quasi dentro e poi si tappa per inserirlo (suono + shake); poi si tocca per lanciare.

import * as THREE from '../../vendor/three.js';
import { flussoLancio } from '../mondo/flussi.js';
import { creaAptica } from '../mondo/aptica.js';
import { voloDa, DERIVA } from '../mondo/gioco.js';
import { creaSchizzi } from '../mondo/schizzi.js';
import { SFILATA_PERGAMENA } from '../mondo/bottiglia.js';
import {
  creaAnimatore, creaGuidaGesto, pixelPerDistanzaInMano, suToccoSemplice, trascinaDirezione, liscio,
} from './comune.js';

export const sulMondo = true;

const FORZA_PULSANTE = 0.5;
const RIVA_PREDEFINITA = { lato: -1, fase: 0 };
const uscita = (p) => 1 - (1 - p) * (1 - p);

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;
  const flusso = flussoLancio();
  const aptica = creaAptica();
  const stacchi = [];
  let attivo = true;

  mondo.vai(contesto.viaggio > 1 ? 'arrivo' : 'partenza');
  mondo.fps(60);
  mondo.sfoca(true);
  mondo.inquadra('mano');
  bottiglia.assetto('aperta');
  bottiglia.rimettiPergamena();
  const pergamena = bottiglia.pergamena;
  const FUORI = SFILATA_PERGAMENA - 0.045;
  const FRAZIONE_FUORI = FUORI / SFILATA_PERGAMENA;
  bottiglia.posizionaPergamena(FRAZIONE_FUORI);
  bottiglia.mano.peso = 1;
  bottiglia.mano.giu = 1;

  const schizzi = creaSchizzi(mondo.scena);
  stacchi.push(mondo.ogniFotogramma((t, dt) => schizzi.aggiorna(dt)));
  const anima = creaAnimatore(mondo, stacchi);

  // --- interfaccia ---------------------------------------------------------------------------------
  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = 'Il messaggio è salvato: reinserisci la pergamena, chiudi la bottiglia e lanciala';

  const superficie = document.createElement('div');
  superficie.className = 'superficie';
  superficie.hidden = true;

  const guida = creaGuidaGesto(contenitore);

  const stato = document.createElement('p');
  stato.className = 'avviso-mondo cartiglio stato-pergamena in-basso';
  stato.setAttribute('role', 'status');

  contenitore.append(titolo, superficie, stato);

  let staccaGesto = null;
  function impostaGesto(fn) {
    staccaGesto?.();
    staccaGesto = fn ?? null;
  }

  const pBase = new THREE.Vector3();
  const pPunta = new THREE.Vector3();
  function orientamentoAsse(target = pergamena) {
    bottiglia.corpo.updateMatrixWorld(true);
    target.localToWorld(pBase.set(0, 0, 0));
    target.localToWorld(pPunta.set(0, 0.25, 0));
    const a = mondo.inSchermo(pBase);
    const b = mondo.inSchermo(pPunta);
    const angoloRad = Math.atan2(b.x - a.x, -(b.y - a.y));
    return { x: a.x, y: Math.max(150, a.y + 30), angoloRad };
  }

  // --- 1. reinserimento interattivo della pergamena ------------------------------------------------
  let inserita = 0; // 0 = fuori sopra il collo, 1 = dentro la bottiglia
  const applicaInserita = () => bottiglia.posizionaPergamena(FRAZIONE_FUORI * (1 - inserita));

  async function inserisci() {
    await anima(650, (p) => { bottiglia.mano.giu = 1 - liscio(p); });
    if (!attivo || flusso.stato !== 'inserimento') return;
    const asse = orientamentoAsse(pergamena);
    guida.mostra('Trascina giù la pergamena', 'giu', {
      attesaMs: 2000, x: asse.x, y: asse.y, angoloRad: asse.angoloRad,
    });
    superficie.hidden = false;

    impostaGesto(trascinaDirezione(superficie, {
      verso: 1,
      distanzaPx: () => pixelPerDistanzaInMano(mondo, FUORI),
      aptica,
      guida,
      suProgresso(p) {
        if (flusso.stato !== 'inserimento') return;
        inserita = p;
        applicaInserita();
      },
      async suCompleta() {
        if (!flusso.invia('inserita')) return;
        impostaGesto(null);
        guida.nascondi();
        superficie.hidden = true;
        aptica.tocca();
        mondo.audio?.scorrePergamena();
        const da = inserita;
        await anima(180 * (1 - da) + 60, (p) => {
          inserita = da + (1 - da) * liscio(p);
          applicaInserita();
        });
        if (attivo) tappo();
      },
      suRitorno(da) {
        if (flusso.stato !== 'inserimento' || da <= 0) {
          inserita = 0;
          applicaInserita();
          return;
        }
        anima(240, (t) => {
          if (flusso.stato !== 'inserimento') return;
          inserita = da * (1 - liscio(t));
          applicaInserita();
        });
      },
    }));
  }

  // --- 2. il tappo: avvicina trascinando giù finché è quasi dentro, poi tocca per chiudere ---------
  const TAPPO_ALTO = -1.6;
  const TAPPO_QUASI = 0.74;
  let progressoTappo = 0;
  let posTappo = TAPPO_ALTO;

  function applicaTappo(p) {
    progressoTappo = p;
    posTappo = TAPPO_ALTO + (TAPPO_QUASI - TAPPO_ALTO) * p;
    bottiglia.posizioneTappo(posTappo);
  }

  function tappo() {
    anima(420, (p) => bottiglia.posizioneTappo(-6 + (TAPPO_ALTO + 6) * uscita(p))).then(() => {
      if (!attivo || flusso.stato !== 'tappo') return;
      const asse = orientamentoAsse(bottiglia.tappo);
      guida.mostra('Trascina giù il tappo', 'giu', {
        attesaMs: 2000, x: asse.x, y: asse.y, angoloRad: asse.angoloRad,
      });
      superficie.hidden = false;

      impostaGesto(trascinaDirezione(superficie, {
        verso: 1,
        distanzaPx: () => pixelPerDistanzaInMano(mondo, 0.12),
        aptica,
        guida,
        suProgresso(p) {
          if (flusso.stato !== 'tappo') return;
          applicaTappo(p);
        },
        suCompleta() {
          if (flusso.stato !== 'tappo') return;
          applicaTappo(1);
          aptica.tocca();
          attendiToccoTappo();
        },
        suRitorno(da) {
          if (flusso.stato !== 'tappo' || da <= 0) {
            applicaTappo(0);
            return;
          }
          anima(220, (t) => {
            if (flusso.stato !== 'tappo') return;
            applicaTappo(da * (1 - liscio(t)));
          });
        },
      }));
    });
  }

  function attendiToccoTappo() {
    bottiglia.corpo.updateMatrixWorld(true);
    const pt = mondo.inSchermo(bottiglia.tappo.localToWorld(pBase.set(0, 0, 0)));
    guida.mostra('Tocca il tappo per chiudere', 'tocco', { attesaMs: 2000, x: pt.x, y: pt.y });
    impostaGesto(suToccoSemplice(superficie, {
      guida,
      async suTap() {
        if (flusso.stato !== 'tappo') return;
        impostaGesto(null);
        guida.nascondi();
        superficie.hidden = true;
        const da = posTappo;
        await anima(110, (p) => {
          posTappo = da + (1 - da) * liscio(p);
          bottiglia.posizioneTappo(posTappo);
        });
        if (attivo) tappata();
      },
    }));
  }

  async function tappata() {
    if (!flusso.invia('tappata')) return;
    impostaGesto(null);
    guida.nascondi();
    superficie.hidden = true;
    aptica.tappo();
    mondo.audio?.chiusoTappo();
    // colpo deciso sulla bottiglia quando il tappo entra
    await anima(260, (p) => { bottiglia.mano.giu = 0.065 * Math.sin(Math.PI * 2.5 * p) * (1 - p); });
    bottiglia.mano.giu = 0;
    if (attivo) fionda();
  }

  // --- 3. lancio: semplice tap ----------------------------------------------------------------------
  function fionda() {
    bottiglia.corpo.updateMatrixWorld(true);
    const c = mondo.inSchermo(bottiglia.centro());
    guida.mostra('Tocca per lanciare', 'tocco', { attesaMs: 2000, x: c.x, y: c.y });
    superficie.hidden = false;
    impostaGesto(suToccoSemplice(superficie, {
      guida,
      suTap() {
        if (flusso.stato !== 'fionda') return;
        aptica.lancio();
        lancia(FORZA_PULSANTE);
      },
    }));
  }

  // --- 4. il volo e il tuffo ------------------------------------------------------------------------
  async function lancia(forza) {
    if (!flusso.invia('lanciata')) return;
    impostaGesto(null);
    guida.nascondi();
    superficie.hidden = true;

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
    const asse = new THREE.Vector3(1, 0, 0.3).normalize();
    const giri = (1.2 + forza * 1.6) * Math.PI * 2;
    const riva = mondo.riva ?? RIVA_PREDEFINITA;
    await anima(1250 + forza * 650, (p) => {
      const q = voloDa(partenza, forza, p, riva);
      g.position.set(q.x, q.y, q.z);
      g.quaternion.copy(q0).multiply(giro.setFromAxisAngle(asse, giri * p));
    });
    if (!attivo) return;

    aptica.schizzo();
    mondo.audio?.splash();
    schizzi.lancia(g.position);
    bottiglia.galleggia(true, { riva: mondo.riva, deriva: [-riva.lato * DERIVA, 0] });
    g.position.y = -0.14;
    flusso.invia('ammarata');
    stato.textContent = 'La bottiglia è in mare.';
    await mondo.inquadra('laterale', 1600);
    if (!attivo) return;
    await anima(700, () => {});
    if (!attivo) return;
    stato.textContent = '';
    await mondo.passaDalCielo('mare');
    if (!attivo) return;
    mondo.fps(30);
    azioni.avanti();
  }

  inserisci();

  return function smonta() {
    attivo = false;
    impostaGesto(null);
    guida.distruggi();
    for (const stacca of stacchi) stacca();
    schizzi.distruggi();
    if (flusso.stato !== 'inMare') {
      bottiglia.galleggia(false);
      bottiglia.mano.peso = 0;
      bottiglia.mano.giu = 0;
      bottiglia.rimettiPergamena();
    }
    mondo.sfoca(false);
  };
}
