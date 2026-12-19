// Scena 3D: pergamena. Niente pulsanti nei minigiochi: testo guida + segno grafico dopo 2 s.
// Si tocca la bottiglia nella sabbia, poi si trascina su la pergamena 1:1 col dito fino al collo
// (altri movimenti non valgono; se si lascia prima torna a 0). Poi si scrive sul foglio.

import * as THREE from '../../vendor/three.js';
import { flussoPergamena } from '../mondo/flussi.js';
import { creaAptica } from '../mondo/aptica.js';
import { creaFoglio, cartaImmagine } from '../mondo/foglio.js';
import { NOTA_PRIVACY, creaSceltaDurata } from '../scene/pergamena.js';
import { SFILATA_PERGAMENA as SFILATA } from '../mondo/bottiglia.js';
import {
  creaAnimatore, creaGuidaGesto, pixelPerDistanzaInMano, rettangoloFoglio as misura,
  srotolaVersoFoglio, trascinaDirezione, DISTANZA_FOGLIO as DISTANZA, RAGGIO_ROTOLO as RAGGIO, liscio,
} from './comune.js';

export const sulMondo = true;

const MASSIMO = 2000;
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;
  const camera = mondo.camera;
  const flusso = flussoPergamena(contesto);
  const aptica = creaAptica();
  const stacchi = [];
  let attivo = true;

  const partenzaVai = mondo.vai(contesto.viaggio > 0 ? 'arrivo' : 'partenza');
  bottiglia.assetto('aperta');
  bottiglia.rimettiPergamena();
  mondo.fps(60);

  const anima = creaAnimatore(mondo, stacchi);

  // --- interfaccia ---------------------------------------------------------------------------------
  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = contesto.viaggio > 0 ? 'Un nuovo messaggio' : 'Scrivi il tuo messaggio';

  const superficie = document.createElement('div');
  superficie.className = 'superficie';
  superficie.hidden = true;

  const guida = creaGuidaGesto(contenitore);
  let tornaFuori = null;
  if (contesto.viaggio > 0) {
    tornaFuori = document.createElement('button');
    tornaFuori.type = 'button';
    tornaFuori.className = 'secondario torna-galleggiante';
    tornaFuori.textContent = 'Torna alla spiaggia';
    tornaFuori.addEventListener('click', () => azioni.avanti());
    guida.barra.append(tornaFuori);
  }

  const foglio = document.createElement('form');
  foglio.className = 'foglio';
  foglio.noValidate = true;
  foglio.style.backgroundImage = `url("${cartaImmagine()}")`;
  const etichetta = document.createElement('label');
  etichetta.htmlFor = 'testo-messaggio';
  etichetta.textContent = 'Il tuo messaggio';
  const testo = document.createElement('textarea');
  testo.id = 'testo-messaggio';
  testo.rows = 5;
  testo.maxLength = MASSIMO;
  testo.value = (contesto.bozza ?? '').slice(0, MASSIMO);
  testo.setAttribute('aria-describedby', 'contatore nota-privacy');
  const contatore = document.createElement('p');
  contatore.id = 'contatore';
  contatore.className = 'contatore';
  contatore.setAttribute('aria-live', 'polite');
  const avviso = document.createElement('p');
  avviso.className = 'errore';
  avviso.setAttribute('role', 'alert');
  avviso.textContent = contesto.errore ?? '';
  const azioniRiga = document.createElement('div');
  azioniRiga.className = 'azioni';
  const conferma = document.createElement('button');
  conferma.type = 'submit';
  conferma.textContent = 'Conferma';
  azioniRiga.append(conferma);
  if (contesto.viaggio > 0) {
    const torna = document.createElement('button');
    torna.type = 'button';
    torna.className = 'secondario';
    torna.textContent = 'Torna alla spiaggia';
    torna.addEventListener('click', () => azioni.avanti());
    azioniRiga.append(torna);
  }
  const nota = document.createElement('p');
  nota.id = 'nota-privacy';
  nota.className = 'nota';
  nota.textContent = NOTA_PRIVACY;
  const sceltaDurata = creaSceltaDurata(contesto.durate ?? [], {
    scegli: (secondi) => arrotolaESalva(secondi),
    modifica: () => {
      sceltaDurata.nascondi();
      azioniRiga.hidden = false;
      testo.readOnly = false;
      aggiornaContatore();
      testo.focus({ preventScroll: true });
    },
  });
  foglio.append(etichetta, testo, contatore, avviso, azioniRiga, sceltaDurata.elemento, nota);

  const stato = document.createElement('p');
  stato.className = 'avviso-mondo cartiglio stato-pergamena';
  stato.setAttribute('role', 'status');

  contenitore.append(titolo, superficie, foglio, stato);

  function adattaAltezza() {
    testo.style.height = 'auto';
    const stile = getComputedStyle(testo);
    const riga = parseFloat(stile.lineHeight) || 28;
    const pad = (parseFloat(stile.paddingTop) || 0) + (parseFloat(stile.paddingBottom) || 0);
    const minimo = Math.ceil(riga * 5 + pad);
    const maxFoglio = parseFloat(getComputedStyle(foglio).maxHeight) || window.innerHeight * 0.78;
    const fisso = Math.max(0, foglio.offsetHeight - testo.offsetHeight);
    const massimo = Math.max(minimo, Math.floor(maxFoglio - fisso));
    const naturale = Math.max(minimo, testo.scrollHeight);
    testo.style.height = `${Math.min(naturale, massimo)}px`;
    testo.style.overflowY = naturale > massimo ? 'auto' : 'hidden';
  }

  const aggiornaContatore = () => {
    contatore.textContent = `${testo.value.length} / ${MASSIMO} caratteri`;
    conferma.disabled = flusso.stato !== 'scrittura' || testo.value.trim() === '';
  };
  aggiornaContatore();
  adattaAltezza();
  // col corsivo del sito le righe vanno a capo in altri punti: si rimisura quando arriva
  document.fonts?.ready.then(() => { if (attivo) adattaAltezza(); });
  testo.addEventListener('input', () => {
    azioni.salvaBozza(testo.value);
    if (avviso.textContent) avviso.textContent = '';
    aggiornaContatore();
    adattaAltezza();
  });

  // --- tastiera del telefono: adatta solo il limite verticale del foglio senza spostare la UI ----
  const vista = window.visualViewport;
  function adattaAllaVista() {
    if (vista) {
      const sopra = foglio.offsetTop || 60;
      const disponibile = Math.max(220, Math.floor(vista.height + vista.offsetTop - sopra - 12));
      foglio.style.setProperty('--altezza-foglio', `${disponibile}px`);
    }
    adattaAltezza();
  }
  if (vista) {
    vista.addEventListener('resize', adattaAllaVista);
    vista.addEventListener('scroll', adattaAllaVista);
    adattaAllaVista();
  }
  testo.addEventListener('focus', () => {
    setTimeout(() => {
      if (attivo) adattaAllaVista();
    }, 350);
  });

  const foglio3d = creaFoglio();
  camera.add(foglio3d.mesh);
  const rettangoloFoglio = () => misura(mondo, foglio);

  // Calcola posizione e inclinazione sullo schermo lungo l'asse della pergamena
  const pBase = new THREE.Vector3();
  const pPunta = new THREE.Vector3();
  function orientamentoAsse() {
    bottiglia.corpo.updateMatrixWorld(true);
    bottiglia.pergamena.localToWorld(pBase.set(0, 0, 0));
    bottiglia.pergamena.localToWorld(pPunta.set(0, 0.25, 0));
    const a = mondo.inSchermo(pBase);
    const b = mondo.inSchermo(pPunta);
    const angoloRad = Math.atan2(b.x - a.x, -(b.y - a.y));
    return { x: a.x, y: Math.max(140, a.y - 20), angoloRad };
  }

  // --- 1. attesa: tocca la bottiglia nella sabbia --------------------------------------------------
  let timerLuccichio = 0;
  function tocco(ev) {
    if (flusso.stato !== 'attesa') return;
    const p = mondo.inSchermo(bottiglia.centro());
    const raggio = Math.max(70, Math.min(window.innerWidth, window.innerHeight) * 0.14);
    if (p.davanti && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < raggio) prendi();
  }
  mondo.canvas.addEventListener('pointerup', tocco);

  async function sollevaDallaSabbia() {
    aptica.sabbia();
    mondo.audio?.sabbia();
    bottiglia.luccichio(false);
    guida.nascondi();
    mondo.sfoca(true);
    mondo.inquadra('mano', 750);
    await anima(750, (p) => { bottiglia.mano.peso = p; });
  }

  async function prendi() {
    if (!flusso.invia('tocca')) return;
    clearTimeout(timerLuccichio);
    await sollevaDallaSabbia();
    if (attivo) inMano();
  }

  // --- 2. in mano: trascinamento stretto verso l'alto (1:1 col dito) -------------------------------
  let sfilata = 0;
  let staccaGesto = null;

  function inMano() {
    const asse = orientamentoAsse();
    guida.mostra('Trascina in su la pergamena', 'su', {
      attesaMs: 2000, x: asse.x, y: asse.y, angoloRad: asse.angoloRad,
    });
    superficie.hidden = false;
    staccaGesto?.();
    staccaGesto = trascinaDirezione(superficie, {
      verso: -1,
      distanzaPx: () => pixelPerDistanzaInMano(mondo, SFILATA),
      aptica,
      guida,
      suProgresso(p) {
        if (flusso.stato !== 'inMano') return;
        sfilata = p;
        bottiglia.posizionaPergamena(sfilata);
      },
      suCompleta() {
        if (flusso.stato === 'inMano') sfila();
      },
      suRitorno(da) {
        if (flusso.stato !== 'inMano' || da <= 0) {
          sfilata = 0;
          bottiglia.posizionaPergamena(0);
          return;
        }
        anima(240, (t) => {
          if (flusso.stato !== 'inMano') return;
          sfilata = da * (1 - liscio(t));
          bottiglia.posizionaPergamena(sfilata);
        });
      },
    });
  }

  async function sfila() {
    if (!flusso.invia('sfila')) return;
    staccaGesto?.();
    staccaGesto = null;
    guida.nascondi();
    superficie.hidden = true;
    aptica.tocca();
    mondo.audio?.scorrePergamena();
    const da = sfilata;
    await anima(220 * (1 - da) + 60, (p) => {
      sfilata = da + (1 - da) * liscio(p);
      bottiglia.posizionaPergamena(sfilata);
    });
    if (!attivo) return;

    const arrivato = await srotolaVersoFoglio({
      mondo, rettangolo: rettangoloFoglio(), foglio3d, anima, vivo: () => attivo,
    });
    if (!arrivato) return;
    flusso.invia('srotola');
    apriFoglio();
  }

  // --- 3. scrittura --------------------------------------------------------------------------------
  function apriFoglio() {
    adattaAltezza();
    foglio.classList.add('visibile');
    testo.readOnly = false;
    aggiornaContatore();
    setTimeout(() => {
      if (attivo && flusso.stato === 'scrittura') foglio3d.mesh.visible = false;
    }, 300);
    testo.focus({ preventScroll: true });
  }

  // --- 4. conferma: si arrotola e si salva ---------------------------------------------------------
  // "Conferma" non arrotola subito: prima si sceglie quando la bottiglia approda.
  foglio.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (testo.value.trim() === '' || flusso.stato !== 'scrittura') return;
    testo.readOnly = true;
    azioniRiga.hidden = true;
    sceltaDurata.mostra();
  });

  async function arrotolaESalva(durataSecondi) {
    if (testo.value.trim() === '' || !flusso.invia('conferma')) return;
    sceltaDurata.abilita(false);
    const scritto = testo.value;
    testo.readOnly = true;
    aggiornaContatore();
    testo.blur();
    await attendi(260);
    if (!attivo) return;

    const r = rettangoloFoglio();
    foglio3d.imposta(r, DISTANZA, RAGGIO);
    foglio3d.apri(1);
    foglio3d.mesh.position.set(0, 0, 0);
    foglio3d.mesh.visible = true;
    foglio.classList.remove('visibile');
    mondo.audio?.chiudiPergamena();
    await anima(850, (p) => foglio3d.apri(1 - liscio(p)));
    if (!attivo) return;
    const scendi = -(r.altezza * 0.4);
    await anima(450, (p) => { foglio3d.mesh.position.y = scendi * liscio(p); });
    if (!attivo) return;
    stato.textContent = 'Salvataggio…';

    try {
      await azioni.lancia(scritto, durataSecondi);
      if (!attivo) return;
      flusso.invia('riesce');
      stato.textContent = '';
    } catch (e) {
      if (!attivo) return;
      flusso.invia('fallisce');
      stato.textContent = '';
      await anima(300, (p) => { foglio3d.mesh.position.y = scendi * (1 - liscio(p)); });
      if (!attivo) return;
      mondo.audio?.apriPergamena();
      await anima(650, (p) => foglio3d.apri(liscio(p)));
      if (!attivo) return;
      avviso.textContent = e?.message || 'Invio non riuscito. Il testo è al sicuro: riprova.';
      testo.value = scritto;
      sceltaDurata.nascondi();
      azioniRiga.hidden = false;
      apriFoglio();
    }
  }

  // --- partenza ------------------------------------------------------------------------------------
  if (flusso.stato === 'attesa') {
    mondo.inquadra('spiaggia');
    mondo.sfoca(false);
    partenzaVai.then(() => {
      if (!attivo || flusso.stato !== 'attesa') return;
      bottiglia.gruppo.updateMatrixWorld(true);
      const p = mondo.inSchermo(bottiglia.centro());
      guida.mostra('Tocca la bottiglia', 'tocco', { attesaMs: 2000, x: p.x, y: p.y });
      bottiglia.luccichio(true);
    });
  } else if (flusso.stato === 'inMano') {
    mondo.inquadra('spiaggia');
    mondo.sfoca(false);
    bottiglia.mano.peso = 0;
    partenzaVai.then(async () => {
      if (!attivo || flusso.stato !== 'inMano') return;
      await sollevaDallaSabbia();
      if (attivo && flusso.stato === 'inMano') inMano();
    });
  } else {
    mondo.inquadra('mano');
    mondo.sfoca(true);
    bottiglia.mano.peso = 1;
    bottiglia.mano.giu = 1;
    bottiglia.pergamena.visible = false;
    apriFoglio();
  }

  return function smonta() {
    attivo = false;
    clearTimeout(timerLuccichio);
    staccaGesto?.();
    for (const stacca of stacchi) stacca();
    guida.distruggi();
    mondo.canvas.removeEventListener('pointerup', tocco);
    if (vista) {
      vista.removeEventListener('resize', adattaAllaVista);
      vista.removeEventListener('scroll', adattaAllaVista);
    }
    foglio3d.distruggi();
    bottiglia.luccichio(false);
    bottiglia.rimettiPergamena();
    bottiglia.mano.peso = 0;
    bottiglia.mano.giu = 0;
    mondo.sfoca(false);
  };
}
