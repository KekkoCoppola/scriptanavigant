// Scena 3D: spiaggia d'arrivo. Niente pulsanti nei minigiochi: testo guida + segno dopo 2 s + aptica.
// Si tocca la bottiglia nella sabbia, si tira su il tappo 1:1 col dito (altri movimenti non valgono;
// se si lascia prima rientra), poi la pergamena esce, si srotola e mostra il messaggio.

import * as THREE from '../../vendor/three.js';
import { flussoSpiaggia } from '../mondo/flussi.js';
import { creaAptica } from '../mondo/aptica.js';
import { creaFoglio, cartaImmagine } from '../mondo/foglio.js';
import { SFILATA_PERGAMENA } from '../mondo/bottiglia.js';
import {
  creaAnimatore, creaGuidaGesto, pixelPerDistanzaInMano, rettangoloFoglio,
  srotolaVersoFoglio, trascinaDirezione, DISTANZA_FOGLIO as DISTANZA, RAGGIO_ROTOLO as RAGGIO, liscio,
} from './comune.js';

export const sulMondo = true;

const SVG_NS = 'http://www.w3.org/2000/svg';
const formato = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long' });
const uscita = (p) => 1 - (1 - p) * (1 - p);
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

function testoMessaggio(m, classe = 'messaggio') {
  const p = document.createElement('p');
  p.className = classe;
  p.textContent = m?.testo ?? '';
  return p;
}

function raccogliMessaggi(arrivato, precedenti = []) {
  const tutti = [];
  if (Array.isArray(precedenti)) {
    for (const m of precedenti) if (m) tutti.push(m);
  }
  if (arrivato) tutti.push(arrivato);
  tutti.sort((a, b) => (a.numero ?? 0) - (b.numero ?? 0));
  return tutti;
}

function creaFrecciaNav(verso, etichetta) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'freccia-pergamena tondo';
  btn.setAttribute('aria-label', etichetta);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', verso === 'sinistra' ? 'M15 5 L8 12 L15 19' : 'M9 5 L16 12 L9 19');
  svg.append(path);
  btn.append(svg);
  return btn;
}

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;
  const flusso = flussoSpiaggia();
  const aptica = creaAptica();
  const stacchi = [];
  const anima = creaAnimatore(mondo, stacchi);
  let attivo = true;
  let pronto = false;

  const messaggio = Promise.resolve()
    .then(() => azioni.apriMessaggio())
    .catch(() => contesto.messaggio);

  bottiglia.rimettiPergamena();
  mondo.fps(60);
  mondo.sfoca(false);

  // --- interfaccia ---------------------------------------------------------------------------------
  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = 'La bottiglia è arrivata a riva';

  const superficie = document.createElement('div');
  superficie.className = 'superficie';
  superficie.hidden = true;

  const guida = creaGuidaGesto(contenitore);

  const cornice = document.createElement('div');
  cornice.className = 'lettura-cornice';

  const foglio = document.createElement('div');
  foglio.className = 'foglio lettura';
  foglio.style.backgroundImage = `url("${cartaImmagine()}")`;
  const data = document.createElement('p');
  data.className = 'data';
  const testo = testoMessaggio(null);
  testo.id = 'messaggio-arrivato';
  testo.tabIndex = -1;
  const avviso = document.createElement('p');
  avviso.className = 'errore';
  avviso.setAttribute('role', 'alert');
  const pulsanti = document.createElement('div');
  pulsanti.className = 'azioni';
  const chiudi = document.createElement('button');
  chiudi.type = 'button';
  chiudi.textContent = 'Chiudi';
  chiudi.addEventListener('click', () => chiudiFoglio());
  pulsanti.append(chiudi);
  foglio.append(data, testo, avviso, pulsanti);

  const navPergamene = document.createElement('nav');
  navPergamene.className = 'nav-pergamene';
  navPergamene.setAttribute('aria-label', 'Messaggi della bottiglia');
  navPergamene.hidden = true;
  const frecciaSx = creaFrecciaNav('sinistra', 'Pergamena precedente');
  const indicatore = document.createElement('span');
  indicatore.className = 'indicatore-pergamene cartiglio piccolo';
  indicatore.setAttribute('aria-live', 'polite');
  const frecciaDx = creaFrecciaNav('destra', 'Pergamena successiva');
  navPergamene.append(frecciaSx, indicatore, frecciaDx);

  cornice.append(foglio, navPergamene);

  const scelte = document.createElement('div');
  scelte.className = 'invito scelte';
  scelte.hidden = true;
  const scelteTesto = document.createElement('p');
  scelteTesto.className = 'cartiglio';
  scelteTesto.textContent = 'La bottiglia è di nuovo sulla spiaggia';
  const scelteAzioni = document.createElement('div');
  scelteAzioni.className = 'scelte-azioni';
  const nuovo = document.createElement('button');
  nuovo.type = 'button';
  nuovo.textContent = 'Scrivi un nuovo messaggio';
  nuovo.addEventListener('click', () => azioni.nuovoMessaggio());
  const rileggiBtn = document.createElement('button');
  rileggiBtn.type = 'button';
  rileggiBtn.className = 'secondario';
  rileggiBtn.textContent = 'Rileggi';
  rileggiBtn.addEventListener('click', () => riapriLettura());
  scelteAzioni.append(nuovo, rileggiBtn);
  scelte.append(scelteTesto, scelteAzioni);

  contenitore.append(titolo, superficie, cornice, scelte);

  let pergamene = [];
  let indice = 0;
  let inCambio = false;
  const riduciMoto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function aggiornaPergamenaCorrente() {
    const m = pergamene[indice];
    const multi = pergamene.length > 1;
    const prefisso = multi && m?.numero ? `Viaggio ${m.numero} · ` : '';
    data.textContent = m?.creato ? `${prefisso}Scritto il ${formato.format(m.creato)}` : (multi && m?.numero ? `Viaggio ${m.numero}` : '');
    testo.textContent = m?.testo ?? '';
    testo.scrollTop = 0;
    avviso.textContent = contesto.errore ?? '';
    navPergamene.hidden = !multi;
    if (multi) {
      indicatore.textContent = `${indice + 1} / ${pergamene.length}`;
      frecciaSx.disabled = indice <= 0;
      frecciaDx.disabled = indice >= pergamene.length - 1;
    }
  }

  async function cambiaPergamena(delta) {
    const prossimo = indice + delta;
    if (inCambio || flusso.stato !== 'lettura' || prossimo < 0 || prossimo >= pergamene.length) return;
    inCambio = true;
    aptica.tocca();
    indice = prossimo;
    if (!riduciMoto) {
      foglio.classList.add(delta > 0 ? 'esce-sinistra' : 'esce-destra');
      await attendi(150);
      if (!attivo) return;
    }
    aggiornaPergamenaCorrente();
    if (!riduciMoto) {
      foglio.classList.remove('esce-sinistra', 'esce-destra');
      foglio.classList.add(delta > 0 ? 'entra-destra' : 'entra-sinistra');
      void foglio.offsetWidth;
      foglio.classList.remove('entra-destra', 'entra-sinistra');
    }
    inCambio = false;
  }

  frecciaSx.addEventListener('click', () => cambiaPergamena(-1));
  frecciaDx.addEventListener('click', () => cambiaPergamena(1));
  cornice.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft') cambiaPergamena(-1);
    else if (ev.key === 'ArrowRight') cambiaPergamena(1);
  });

  const foglio3d = creaFoglio();
  mondo.camera.add(foglio3d.mesh);

  const pBase = new THREE.Vector3();
  const pPunta = new THREE.Vector3();
  function orientamentoTappo() {
    bottiglia.corpo.updateMatrixWorld(true);
    bottiglia.tappo.localToWorld(pBase.set(0, 0, 0));
    bottiglia.tappo.localToWorld(pPunta.set(0, 0.25, 0));
    const a = mondo.inSchermo(pBase);
    const b = mondo.inSchermo(pPunta);
    const angoloRad = Math.atan2(b.x - a.x, -(b.y - a.y));
    return { x: a.x, y: a.y, angoloRad };
  }

  // --- 1. attesa: tocca la bottiglia conficcata nella sabbia -------------------------------------
  function tocco(ev) {
    if (!pronto) return;
    if (flusso.stato !== 'attesa' && flusso.stato !== 'chiusa') return;
    const p = mondo.inSchermo(bottiglia.centro());
    const raggio = Math.max(70, Math.min(window.innerWidth, window.innerHeight) * 0.14);
    if (p.davanti && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < raggio) {
      if (flusso.stato === 'attesa') prendi();
      else riapriLettura();
    }
  }
  mondo.canvas.addEventListener('pointerup', tocco);

  async function prendi() {
    if (!pronto || !flusso.invia('tocca')) return;
    aptica.sabbia();
    mondo.audio?.sabbia();
    bottiglia.luccichio(false);
    guida.nascondi();
    mondo.sfoca(true);
    mondo.inquadra('mano', 750);
    await anima(750, (p) => { bottiglia.mano.peso = p; });
    if (attivo) inMano();
  }

  // --- 2. in mano: trascinamento stretto verso l'alto per stappare (1:1 col dito) -----------------
  let tappo = 1;
  let tirato = 0;
  let staccaGesto = null;
  const tiraTappo = (p) => {
    tirato = p;
    tappo = 1 - 1.25 * p;
    bottiglia.posizioneTappo(tappo);
  };

  function inMano() {
    const asse = orientamentoTappo();
    guida.mostra('Trascina in su il tappo', 'su', {
      attesaMs: 2000, x: asse.x, y: asse.y, angoloRad: asse.angoloRad,
    });
    superficie.hidden = false;
    staccaGesto?.();
    staccaGesto = trascinaDirezione(superficie, {
      verso: -1,
      distanzaPx: () => pixelPerDistanzaInMano(mondo, 0.11),
      aptica,
      guida,
      suProgresso(p) {
        if (flusso.stato !== 'inMano') return;
        tiraTappo(p);
      },
      suCompleta() {
        if (flusso.stato === 'inMano') stappa();
      },
      suRitorno(da) {
        if (flusso.stato !== 'inMano' || da <= 0) {
          tiraTappo(0);
          return;
        }
        anima(220, (t) => {
          if (flusso.stato !== 'inMano') return;
          tiraTappo(da * (1 - liscio(t)));
        });
      },
    });
  }

  // --- 3. stappata: il tappo salta via, la pergamena esce e si srotola ---------------------------
  async function stappa() {
    if (!flusso.invia('stappa')) return;
    staccaGesto?.();
    staccaGesto = null;
    guida.nascondi();
    superficie.hidden = true;
    aptica.tappo();
    mondo.audio?.stappo();
    const da = tappo;
    await anima(260, (p) => bottiglia.posizioneTappo(da + (-5 - da) * uscita(p)));
    if (!attivo) return;
    bottiglia.stappa();
    mondo.audio?.scorrePergamena();
    await anima(700, (p) => bottiglia.posizionaPergamena(liscio(p)));
    if (!attivo) return;
    const m = await messaggio;
    if (!attivo) return;
    pergamene = raccogliMessaggi(m, contesto.precedenti);
    indice = Math.max(0, pergamene.length - 1);
    aggiornaPergamenaCorrente();
    const arrivato = await srotolaVersoFoglio({
      mondo, rettangolo: rettangoloFoglio(mondo, foglio), foglio3d, anima, vivo: () => attivo,
    });
    if (!arrivato) return;
    flusso.invia('srotola');
    apriFoglio();
  }

  // --- 4. lettura e chiusura ----------------------------------------------------------------------
  function apriFoglio() {
    chiudi.disabled = false;
    cornice.classList.add('visibile');
    setTimeout(() => {
      if (attivo && flusso.stato === 'lettura') foglio3d.mesh.visible = false;
    }, 300);
    testo.focus({ preventScroll: true });
  }

  async function chiudiFoglio() {
    if (flusso.stato !== 'lettura' || !flusso.invia('chiudi')) return;
    chiudi.disabled = true;
    aptica.tocca();
    const r = rettangoloFoglio(mondo, foglio);
    foglio3d.imposta(r, DISTANZA, RAGGIO);
    foglio3d.apri(1);
    foglio3d.mesh.position.set(0, 0, 0);
    foglio3d.mesh.visible = true;
    cornice.classList.remove('visibile');
    mondo.audio?.chiudiPergamena();
    await anima(750, (p) => foglio3d.apri(1 - liscio(p)));
    if (!attivo) return;
    bottiglia.assetto('aperta');
    bottiglia.rimettiPergamena();
    const scendi = -(r.altezza * 0.45);
    await anima(320, (p) => { foglio3d.mesh.position.y = scendi * liscio(p); });
    if (!attivo) return;
    foglio3d.mesh.visible = false;
    foglio3d.mesh.position.set(0, 0, 0);
    mondo.sfoca(false);
    await mondo.inquadra('spiaggia', 650);
    if (!attivo || flusso.stato !== 'chiusa') return;
    bottiglia.luccichio(true);
    scelte.hidden = false;
    chiudi.disabled = false;
  }

  async function riapriLettura() {
    if (!flusso.invia('rileggi')) return;
    scelte.hidden = true;
    bottiglia.luccichio(false);
    aptica.sabbia();
    mondo.audio?.sabbia();
    mondo.sfoca(true);
    mondo.inquadra('mano', 650);
    await anima(650, (p) => { bottiglia.mano.peso = p; });
    if (!attivo) return;
    mondo.audio?.scorrePergamena();
    await anima(550, (p) => bottiglia.posizionaPergamena(liscio(p)));
    if (!attivo) return;
    aggiornaPergamenaCorrente();
    const arrivato = await srotolaVersoFoglio({
      mondo, rettangolo: rettangoloFoglio(mondo, foglio), foglio3d, anima, vivo: () => attivo,
    });
    if (!arrivato) return;
    flusso.invia('srotola');
    apriFoglio();
  }

  // --- partenza -----------------------------------------------------------------------------------
  mondo.vai('arrivo', { assetto: 'insabbiata', inquadratura: 'spiaggia' }).then(() => {
    if (!attivo) return;
    pronto = true;
    bottiglia.gruppo.updateMatrixWorld(true);
    const p = mondo.inSchermo(bottiglia.centro());
    guida.mostra('Tocca la bottiglia', 'tocco', { attesaMs: 2000, x: p.x, y: p.y });
    bottiglia.luccichio(true);
  });

  return function smonta() {
    attivo = false;
    staccaGesto?.();
    guida.distruggi();
    for (const stacca of stacchi) stacca();
    mondo.canvas.removeEventListener('pointerup', tocco);
    foglio3d.distruggi();
    bottiglia.luccichio(false);
    bottiglia.rimettiPergamena();
    bottiglia.mano.peso = 0;
    bottiglia.mano.giu = 0;
    mondo.sfoca(false);
  };
}
