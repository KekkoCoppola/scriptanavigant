// Scena 3D: pergamena. La bottiglia aperta è infilata nella sabbia; toccandola sale in mano e il
// mondo si sfoca; si sfila la pergamena trascinandola in su, si srotola e diventa il foglio su cui
// scrivere. "Conferma" la riarrotola e salva subito: se fallisce si riapre col testo intatto.
// contesto: viaggio, errore (avviso testuale), bozza, mondo
// azioni:   lancia(testo) -> Promise (rifiutata con Error leggibile), salvaBozza(testo), avanti()

import { flussoPergamena } from '../mondo/flussi.js';
import { progressoTrascinamento } from '../mondo/gioco.js';
import { trascina } from '../mondo/gesti.js';
import { creaFoglio, cartaImmagine } from '../mondo/foglio.js';
import { NOTA_PRIVACY } from '../scene/pergamena.js';
import { SFILATA_PERGAMENA as SFILATA } from '../mondo/bottiglia.js';
import {
  creaAnimatore, rettangoloFoglio as misura, srotolaVersoFoglio, DISTANZA_FOGLIO as DISTANZA, RAGGIO_ROTOLO as RAGGIO,
  liscio,
} from './comune.js';

export const sulMondo = true;

const MASSIMO = 2000; // uguale a LUNGHEZZA_MASSIMA in stato.js e al limite delle regole
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;
  const camera = mondo.camera;
  const flusso = flussoPergamena(contesto);
  const stacchi = [];
  let attivo = true;

  mondo.vai(contesto.viaggio > 0 ? 'arrivo' : 'partenza');
  bottiglia.assetto('aperta');
  bottiglia.rimettiPergamena();
  mondo.fps(60);

  const anima = creaAnimatore(mondo, stacchi);

  // --- interfaccia ---------------------------------------------------------------------------------
  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = contesto.viaggio > 0 ? 'Un nuovo messaggio' : 'Scrivi il tuo messaggio';

  // superficie a tutto schermo per trascinare la pergamena
  const superficie = document.createElement('div');
  superficie.className = 'superficie';
  superficie.hidden = true;

  // suggerimento con il pulsante che fa la stessa cosa del gesto
  const guida = document.createElement('div');
  guida.className = 'invito';
  guida.hidden = true;
  const guidaTesto = document.createElement('p');
  const guidaPulsante = document.createElement('button');
  guidaPulsante.type = 'button';
  guida.append(guidaTesto, guidaPulsante);
  let azioneGuida = null;
  guidaPulsante.addEventListener('click', () => azioneGuida?.());
  if (contesto.viaggio > 0) {
    const torna = document.createElement('button');
    torna.type = 'button';
    torna.className = 'secondario';
    torna.textContent = 'Torna alla spiaggia';
    torna.addEventListener('click', () => azioni.avanti());
    guida.append(torna);
  }

  // il foglio: campo di testo vero, con l'aspetto della carta
  const foglio = document.createElement('form');
  foglio.className = 'foglio';
  foglio.noValidate = true;
  foglio.style.backgroundImage = `url("${cartaImmagine()}")`;
  const etichetta = document.createElement('label');
  etichetta.htmlFor = 'testo-messaggio';
  etichetta.textContent = 'Il tuo messaggio';
  const testo = document.createElement('textarea');
  testo.id = 'testo-messaggio';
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
  const conferma = document.createElement('button');
  conferma.type = 'submit';
  conferma.textContent = 'Conferma';
  const nota = document.createElement('p');
  nota.id = 'nota-privacy';
  nota.className = 'nota';
  nota.textContent = NOTA_PRIVACY;
  foglio.append(etichetta, testo, contatore, avviso, conferma);
  if (contesto.viaggio > 0) {
    const torna = document.createElement('button');
    torna.type = 'button';
    torna.className = 'secondario';
    torna.textContent = 'Torna alla spiaggia';
    torna.addEventListener('click', () => azioni.avanti());
    foglio.append(torna);
  }
  foglio.append(nota);

  const stato = document.createElement('p');
  stato.className = 'avviso-mondo stato-pergamena';
  stato.setAttribute('role', 'status');

  contenitore.append(titolo, superficie, guida, foglio, stato);

  const aggiornaContatore = () => {
    contatore.textContent = `${testo.value.length} / ${MASSIMO} caratteri`;
    conferma.disabled = flusso.stato !== 'scrittura' || testo.value.trim() === '';
  };
  aggiornaContatore();
  testo.addEventListener('input', () => {
    azioni.salvaBozza(testo.value);
    if (avviso.textContent) avviso.textContent = '';
    aggiornaContatore();
  });

  function mostraGuida(frase, pulsante, azione) {
    guidaTesto.textContent = frase;
    guidaPulsante.textContent = pulsante;
    azioneGuida = azione;
    guida.hidden = false;
  }
  function nascondiGuida() {
    guida.hidden = true;
    azioneGuida = null;
  }

  // --- tastiera del telefono: la scena occupa solo la parte visibile sopra la tastiera ---------------
  const vista = window.visualViewport;
  function adattaAllaVista() {
    contenitore.style.top = `${vista.offsetTop}px`;
    contenitore.style.height = `${vista.height}px`;
    contenitore.style.bottom = 'auto';
  }
  if (vista) {
    vista.addEventListener('resize', adattaAllaVista);
    vista.addEventListener('scroll', adattaAllaVista);
    adattaAllaVista();
  }
  testo.addEventListener('focus', () => {
    setTimeout(() => {
      if (attivo) testo.scrollIntoView({ block: 'nearest' });
    }, 350);
  });

  // --- foglio 3D ------------------------------------------------------------------------------------
  const foglio3d = creaFoglio();
  camera.add(foglio3d.mesh);

  const rettangoloFoglio = () => misura(mondo, foglio);

  // --- 1. attesa: la bottiglia nella sabbia ----------------------------------------------------------
  let timerInvito = 0;
  function tocco(ev) {
    if (flusso.stato !== 'attesa') return;
    const p = mondo.inSchermo(bottiglia.centro());
    const raggio = Math.max(60, Math.min(window.innerWidth, window.innerHeight) * 0.12);
    if (p.davanti && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < raggio) prendi();
  }
  mondo.canvas.addEventListener('pointerup', tocco);

  async function prendi() {
    if (!flusso.invia('tocca')) return;
    clearTimeout(timerInvito);
    bottiglia.luccichio(false);
    nascondiGuida();
    mondo.sfoca(true);
    mondo.inquadra('mano', 750);
    await anima(750, (p) => { bottiglia.mano.peso = p; });
    if (attivo) inMano();
  }

  // --- 2. in mano: si sfila la pergamena --------------------------------------------------------------
  let sfilata = 0;
  const altezzaSfilata = () => 0.1 + SFILATA * sfilata;
  function inMano() {
    mostraGuida('Trascina in su la pergamena', 'Sfila la pergamena', () => sfila());
    superficie.hidden = false;
    stacchi.push(trascina(superficie, {
      muovi(dx, dy) {
        if (flusso.stato !== 'inMano') return;
        sfilata = progressoTrascinamento(dy, window.innerHeight, 0.25);
        bottiglia.pergamena.position.y = altezzaSfilata();
      },
      fine(dx, dy, eTocco) {
        if (flusso.stato !== 'inMano') return;
        if (eTocco || sfilata >= 0.5) {
          sfila();
        } else {
          const da = sfilata;
          anima(250, (p) => {
            sfilata = da * (1 - liscio(p));
            bottiglia.pergamena.position.y = altezzaSfilata();
          });
        }
      },
    }));
  }

  async function sfila() {
    if (!flusso.invia('sfila')) return;
    nascondiGuida();
    superficie.hidden = true;
    const da = sfilata;
    await anima(260 * (1 - da) + 80, (p) => {
      sfilata = da + (1 - da) * liscio(p);
      bottiglia.pergamena.position.y = altezzaSfilata();
    });
    if (!attivo) return;

    // il rotolo vola davanti alla camera e si srotola nel foglio
    const arrivato = await srotolaVersoFoglio({
      mondo, rettangolo: rettangoloFoglio(), foglio3d, anima, vivo: () => attivo,
    });
    if (!arrivato) return;
    flusso.invia('srotola');
    apriFoglio();
  }

  // --- 3. scrittura ------------------------------------------------------------------------------------
  function apriFoglio() {
    foglio.classList.add('visibile');
    testo.readOnly = false;
    aggiornaContatore();
    setTimeout(() => {
      if (attivo && flusso.stato === 'scrittura') foglio3d.mesh.visible = false;
    }, 300);
    testo.focus({ preventScroll: true });
  }

  // --- 4. conferma: si arrotola e si salva ----------------------------------------------------------
  foglio.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (testo.value.trim() === '' || !flusso.invia('conferma')) return;
    const scritto = testo.value;
    testo.readOnly = true;
    aggiornaContatore();
    testo.blur(); // chiude la tastiera prima di misurare il foglio
    await attendi(260);
    if (!attivo) return;

    const r = rettangoloFoglio();
    foglio3d.imposta(r, DISTANZA, RAGGIO);
    foglio3d.apri(1);
    foglio3d.mesh.position.set(0, 0, 0);
    foglio3d.mesh.visible = true;
    foglio.classList.remove('visibile');
    await anima(850, (p) => foglio3d.apri(1 - liscio(p)));
    if (!attivo) return;
    const scendi = -(r.altezza * 0.4);
    await anima(450, (p) => { foglio3d.mesh.position.y = scendi * liscio(p); });
    if (!attivo) return;
    stato.textContent = 'Salvataggio…';

    try {
      await azioni.lancia(scritto);
      if (!attivo) return; // di norma la scena è già stata sostituita da quella del lancio
      flusso.invia('riesce');
      stato.textContent = '';
    } catch (e) {
      if (!attivo) return;
      flusso.invia('fallisce');
      stato.textContent = '';
      await anima(300, (p) => { foglio3d.mesh.position.y = scendi * (1 - liscio(p)); });
      if (!attivo) return;
      await anima(650, (p) => foglio3d.apri(liscio(p)));
      if (!attivo) return;
      avviso.textContent = e?.message || 'Invio non riuscito. Il testo è al sicuro: riprova.';
      testo.value = scritto;
      apriFoglio();
    }
  });

  // --- partenza ---------------------------------------------------------------------------------------
  if (flusso.stato === 'attesa') {
    mondo.inquadra('spiaggia');
    mondo.sfoca(false);
    timerInvito = setTimeout(() => {
      if (flusso.stato !== 'attesa') return;
      mostraGuida('Tocca la bottiglia', 'Prendi la bottiglia', () => prendi());
      bottiglia.luccichio(true);
    }, 3000);
  } else if (flusso.stato === 'inMano') {
    // nuovo messaggio dalla spiaggia d'arrivo: la bottiglia è già in mano
    mondo.inquadra('mano');
    mondo.sfoca(true);
    bottiglia.mano.peso = 1;
    inMano();
  } else {
    // c'è un avviso da leggere: subito il foglio, senza animazioni
    mondo.inquadra('mano');
    mondo.sfoca(true);
    bottiglia.mano.peso = 1;
    bottiglia.mano.giu = 1;
    bottiglia.pergamena.visible = false;
    apriFoglio();
  }

  return function smonta() {
    attivo = false;
    clearTimeout(timerInvito);
    for (const stacca of stacchi) stacca();
    mondo.canvas.removeEventListener('pointerup', tocco);
    if (vista) {
      vista.removeEventListener('resize', adattaAllaVista);
      vista.removeEventListener('scroll', adattaAllaVista);
    }
    contenitore.style.top = '';
    contenitore.style.height = '';
    contenitore.style.bottom = '';
    foglio3d.distruggi();
    bottiglia.luccichio(false);
    bottiglia.rimettiPergamena();
    bottiglia.mano.peso = 0;
    bottiglia.mano.giu = 0;
    mondo.sfoca(false);
  };
}
