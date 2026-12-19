// Avvio e cambio scena. Collega stato (puro), dati (Firestore) e scene (grafica).

import { calcolaStato, codiceValido, LUNGHEZZA_MASSIMA, opzioniDurata, bottiglieInMare } from './stato.js';
import * as caricamento from './scene/caricamento.js';
import * as pergamena from './scene/pergamena.js';
import * as lancio from './scene/lancio.js';
import * as viaggio from './scene/viaggio.js';
import * as spiaggia from './scene/spiaggia.js';
import * as errore from './scene/errore.js';
import { supportaMondo } from './mondo/supporto.js';

// Scene semplici: sempre disponibili, usate senza WebGL2, con "riduci movimento" o con ?semplice.
let SCENE = { caricamento, pergamena, lancio, viaggio, spiaggia, errore };
const contenitore = document.getElementById('scena');
let smontaAttuale = null;
let scenaAttuale = null;
let mondo = null;

/** Smonta la scena corrente e monta quella richiesta. */
function mostra(nome, contesto = {}, azioni = {}) {
  if (smontaAttuale) {
    try { smontaAttuale(); } catch (e) { console.error(e); }
  }
  contenitore.replaceChildren();
  contenitore.focus({ preventScroll: true });
  scenaAttuale = nome;
  contenitore.classList.toggle('su-mondo', Boolean(mondo && SCENE[nome].sulMondo));
  const completo = {
    viaggio: 0, partenza: null, arrivo: null, progresso: 0,
    messaggio: null, precedenti: [], errore: null, ...contesto, mondo,
  };
  const nulla = () => {};
  smontaAttuale = SCENE[nome].monta(contenitore, completo, {
    lancia: async () => {}, apriMessaggio: async () => completo.messaggio,
    nuovoMessaggio: nulla, avanti: nulla, salvaBozza: nulla, ...azioni,
  }) ?? null;
}

// --- avvio --------------------------------------------------------------------

const parametri = new URLSearchParams(location.search);

if (!parametri.has('semplice') && supportaMondo(window)) {
  try {
    mondo = await preparaMondo();
  } catch (e) {
    console.error(e); // senza mondo restano le scene semplici
    mondo = null;
  }
}

/** Carica Three.js e le scene 3D, crea il mondo una volta sola. */
async function preparaMondo() {
  const [
    { creaMondo }, { creaAudio }, { cartaCanvas }, { legnoCanvas },
    caricamento3d, errore3d, pergamena3d, lancio3d, viaggio3d, spiaggia3d,
  ] = await Promise.all([
    import('./mondo/mondo.js'),
    import('./mondo/audio.js'),
    import('./mondo/foglio.js'),
    import('./mondo/legno.js'),
    import('./scene3d/caricamento.js'),
    import('./scene3d/errore.js'),
    import('./scene3d/pergamena.js'),
    import('./scene3d/lancio.js'),
    import('./scene3d/viaggio.js'),
    import('./scene3d/spiaggia.js'),
  ]);
  const audio = creaAudio('audio/');
  const creato = creaMondo(document.getElementById('mondo'), { audio });
  await Promise.all([impostaTrama('--trama-legno', legnoCanvas()), impostaTrama('--trama-carta', cartaCanvas())]);
  document.body.classList.add('con-mondo');
  SCENE = {
    ...SCENE,
    caricamento: caricamento3d, errore: errore3d, pergamena: pergamena3d,
    lancio: lancio3d, viaggio: viaggio3d, spiaggia: spiaggia3d,
  };
  // il browser concede il suono solo dopo un gesto: ogni tocco o tasto prova a sbloccarlo
  const sblocca = () => { audio.sblocca().catch(() => {}); };
  document.addEventListener('pointerup', sblocca, true);
  document.addEventListener('keydown', sblocca, true);
  creaPulsanteAudio(audio);
  return creato;
}

/** Mette un disegno in una variabile CSS di base.css. Se non riesce restano le sfumature. */
async function impostaTrama(variabile, canvas) {
  const immagine = await new Promise((risolvi) => canvas.toBlob(risolvi, 'image/jpeg', 0.88));
  if (immagine) document.documentElement.style.setProperty(variabile, `url("${URL.createObjectURL(immagine)}")`);
}

function creaPulsanteAudio(audio) {
  const pulsante = document.createElement('button');
  pulsante.type = 'button';
  pulsante.className = 'audio tondo';
  pulsante.setAttribute('aria-label', 'Silenzia i suoni');
  const aggiorna = () => {
    const muto = audio.muto();
    pulsante.setAttribute('aria-pressed', String(muto));
    pulsante.replaceChildren(iconaAudio(muto));
  };
  pulsante.addEventListener('click', () => {
    audio.impostaMuto(!audio.muto());
    aggiorna();
  });
  aggiorna();
  document.body.append(pulsante);
}

function iconaAudio(muto) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const tratti = ['M4 9h4l5-4v14l-5-4H4z'];
  tratti.push(...(muto ? ['M16 9l5 6', 'M21 9l-5 6'] : ['M16 8.5a5 5 0 0 1 0 7', 'M18.5 6a8.5 8.5 0 0 1 0 12']));
  for (const d of tratti) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', d.startsWith('M4') ? 'currentColor' : 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.append(p);
  }
  return svg;
}

if (parametri.has('demo')) {
  // Modalità demo: non carica nemmeno il modulo che parla con Firestore.
  const demo = await import('./demo.js');
  demo.avvia(mostra, parametri);
} else {
  await avvia(parametri.get('b'));
}

async function avvia(codice) {
  if (!codice) return mostra('errore', { errore: { tipo: 'mancante' } });
  if (!codiceValido(codice)) return mostra('errore', { errore: { tipo: 'non-valido' } });

  let dati;
  try {
    dati = await import('./dati.js');
  } catch (e) {
    console.error(e);
    return mostra('errore', { errore: { tipo: navigator.onLine === false ? 'rete' : 'servizio' } },
      { avanti: () => location.reload() });
  }

  let bottiglia = null;
  let timer = null;
  let generazione = 0; // scarta i risultati di caricamenti superati da uno più recente

  // --- bozza: il testo scritto non si perde mai ---------------------------------
  const chiaveBozza = `scriptanavigant:bozza:${codice}`;
  let bozzaInMemoria = '';
  const leggiBozza = () => {
    try { return sessionStorage.getItem(chiaveBozza) ?? bozzaInMemoria; } catch { return bozzaInMemoria; }
  };
  const salvaBozza = (testo) => {
    bozzaInMemoria = testo;
    try {
      if (testo) sessionStorage.setItem(chiaveBozza, testo);
      else sessionStorage.removeItem(chiaveBozza);
    } catch { /* sessionStorage non disponibile: resta la copia in memoria */ }
  };

  const programma = (ms) => {
    clearTimeout(timer);
    // setTimeout non regge attese lunghe: al massimo un'ora, poi si ricontrolla.
    timer = setTimeout(() => carica({ silenzioso: true }), Math.min(Math.max(ms, 0), 3_600_000));
  };

  function mostraErrore(e) {
    console.error(e);
    clearTimeout(timer);
    mostra('errore', { errore: { tipo: e?.tipo === 'rete' ? 'rete' : 'servizio' } }, { avanti: () => carica() });
  }

  async function carica({ silenzioso = false, avviso = null } = {}) {
    const mia = ++generazione;
    clearTimeout(timer);
    if (!silenzioso) mostra('caricamento');

    let letta;
    try {
      letta = await dati.leggiBottiglia(codice);
    } catch (e) {
      if (mia === generazione) mostraErrore(e);
      return;
    }
    if (mia !== generazione) return;
    if (!letta) return mostra('errore', { errore: { tipo: 'non-valido' } });

    // Sulla pergamena non si interrompe chi sta scrivendo, se nulla è cambiato.
    const invariata = bottiglia && letta.viaggio === bottiglia.viaggio;
    bottiglia = letta;
    if (silenzioso && scenaAttuale === 'pergamena' && invariata) return;

    let stato;
    try {
      stato = calcolaStato(bottiglia, Date.now());
    } catch (e) {
      return mostraErrore(e);
    }
    if (stato.scena === 'pergamena') return mostraPergamena(avviso);
    if (stato.scena === 'viaggio') return mostraViaggio(stato, avviso);
    return mostraSpiaggia(stato, mia);
  }

  function mostraPergamena(avviso = null) {
    clearTimeout(timer);
    mostra('pergamena', {
      viaggio: bottiglia.viaggio, errore: avviso, bozza: leggiBozza(),
      durate: opzioniDurata(bottiglia.durataSecondi, Date.now()),
    }, {
      salvaBozza,
      lancia,
      avanti: () => carica(), // "torna alla spiaggia" quando si sta scrivendo un nuovo messaggio
    });
  }

  async function lancia(testo, durataSecondi) {
    if (typeof testo !== 'string' || !testo.trim()) throw new Error('Scrivi qualcosa prima di lanciare la bottiglia.');
    if (!Number.isInteger(durataSecondi)) throw new Error('Scegli quando vuoi ritrovare la bottiglia.');
    if (testo.length > LUNGHEZZA_MASSIMA) throw new Error(`Il messaggio può avere al massimo ${LUNGHEZZA_MASSIMA} caratteri.`);
    salvaBozza(testo);
    const viaggioAttuale = bottiglia.viaggio;
    try {
      await dati.lancia(codice, viaggioAttuale, testo, durataSecondi, bottiglia.mare);
    } catch (e) {
      if (e.tipo === 'rete') throw new Error('Non sei connesso a internet. Il testo è al sicuro: riprova quando torna la connessione.');
      if (e.tipo === 'permesso') {
        // Probabilmente qualcun altro ha lanciato la bottiglia un attimo prima.
        let attuale = null;
        try { attuale = await dati.leggiBottiglia(codice); } catch { /* resta null */ }
        if (attuale && attuale.viaggio !== viaggioAttuale) {
          carica({ avviso: 'La bottiglia è già partita: qualcuno l\'ha lanciata poco fa. Il tuo testo resta salvato su questo telefono finché non chiudi la pagina.' });
          return;
        }
        throw new Error('La bottiglia non può partire adesso. Il testo è al sicuro: ricarica la pagina e riprova.');
      }
      console.error(e);
      throw new Error('Il servizio non risponde. Il testo è al sicuro: riprova tra poco.');
    }
    // Scrittura confermata dal server: solo ora parte l'animazione del lancio.
    salvaBozza('');
    generazione++;
    mostra('lancio', { viaggio: viaggioAttuale + 1 }, { avanti: () => carica() });
  }

  function mostraViaggio(stato, avviso = null) {
    mostra('viaggio', {
      viaggio: bottiglia.viaggio, partenza: bottiglia.partenza,
      arrivo: stato.arrivo, progresso: stato.progresso, errore: avviso,
      inMare: dati.leggiMare().then((voci) => voci && bottiglieInMare(voci, bottiglia.mare, Date.now())),
    });
    programma(stato.arrivo.getTime() - Date.now() + 500);
  }

  async function mostraSpiaggia(stato, mia) {
    const n = bottiglia.viaggio;
    let messaggio;
    try {
      messaggio = await dati.leggiMessaggio(codice, n);
    } catch (e) {
      if (mia !== generazione) return;
      if (e.tipo === 'permesso') {
        // L'orologio del telefono è avanti: per il server la bottiglia è ancora in mare.
        mostra('viaggio', {
          viaggio: n, partenza: bottiglia.partenza, arrivo: stato.arrivo, progresso: 0.999,
        });
        programma(30_000);
        return;
      }
      return mostraErrore(e);
    }

    const numeri = Array.from({ length: n - 1 }, (_, i) => n - 1 - i); // dal più recente
    const esiti = await Promise.allSettled(numeri.map((i) => dati.leggiMessaggio(codice, i)));
    if (mia !== generazione) return;
    const precedenti = esiti.filter((e) => e.status === 'fulfilled' && e.value).map((e) => e.value);
    const mancanti = esiti.some((e) => e.status === 'rejected');

    clearTimeout(timer);
    mostra('spiaggia', {
      viaggio: n, partenza: bottiglia.partenza, arrivo: stato.arrivo, progresso: 1,
      messaggio, precedenti,
      errore: mancanti ? 'Alcuni messaggi dei viaggi precedenti non sono stati caricati. Riprova più tardi.' : null,
    }, {
      apriMessaggio: async () => messaggio,
      nuovoMessaggio: () => mostraPergamena(),
    });
  }

  // Ricalcola lo stato quando la pagina torna visibile.
  const ricontrolla = () => {
    if (document.visibilityState !== 'visible') return;
    if (scenaAttuale === 'lancio' || scenaAttuale === 'caricamento') return;
    carica({ silenzioso: scenaAttuale !== 'errore' });
  };
  document.addEventListener('visibilitychange', ricontrolla);
  window.addEventListener('pageshow', (ev) => { if (ev.persisted) ricontrolla(); });

  await carica();
}
