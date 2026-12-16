// Scena 3D: spiaggia d'arrivo. La bottiglia è conficcata nella sabbia, sporca, col tappo. Toccandola
// sale in mano e il mondo si sfoca; si stappa tirando su il tappo (o "Stappa"), la pergamena esce e si
// srotola con il messaggio e la data. Poi "Scrivi un nuovo messaggio" o "Messaggi precedenti".
// contesto: messaggio { numero, testo, creato }, precedenti [...], errore (avviso testuale), mondo
// azioni:   apriMessaggio() -> Promise<messaggio>, nuovoMessaggio()

import { flussoSpiaggia } from '../mondo/flussi.js';
import { progressoTrascinamento } from '../mondo/gioco.js';
import { trascina } from '../mondo/gesti.js';
import { creaFoglio, cartaImmagine } from '../mondo/foglio.js';
import { SFILATA_PERGAMENA } from '../mondo/bottiglia.js';
import { creaAnimatore, rettangoloFoglio, srotolaVersoFoglio, liscio } from './comune.js';

export const sulMondo = true;

const formato = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long' });
const uscita = (p) => 1 - (1 - p) * (1 - p);

function testoMessaggio(m, classe = 'messaggio') {
  const p = document.createElement('p');
  p.className = classe;
  p.textContent = m?.testo ?? '';
  return p;
}

export function monta(contenitore, contesto, azioni) {
  const mondo = contesto.mondo;
  const bottiglia = mondo.bottiglia;
  const flusso = flussoSpiaggia();
  const stacchi = [];
  const anima = creaAnimatore(mondo, stacchi);
  let attivo = true;
  let pronto = false; // la bottiglia è al suo posto nella sabbia: si può toccare

  // il messaggio è già stato letto da main.js: qui lo si chiede soltanto
  const messaggio = Promise.resolve()
    .then(() => azioni.apriMessaggio())
    .catch(() => contesto.messaggio);

  bottiglia.rimettiPergamena();
  const baseY = bottiglia.pergamena.position.y;
  mondo.fps(60);
  mondo.sfoca(false);

  // --- interfaccia ---------------------------------------------------------------------------------
  const titolo = document.createElement('h1');
  titolo.className = 'solo-lettori';
  titolo.textContent = 'La bottiglia è arrivata a riva';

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

  // il foglio in lettura: data, testo (solo textContent) e le azioni
  const foglio = document.createElement('div');
  foglio.className = 'foglio lettura';
  foglio.style.backgroundImage = `url("${cartaImmagine()}")`;
  const data = document.createElement('p');
  data.className = 'data';
  const testo = testoMessaggio(null);
  testo.id = 'messaggio-arrivato';
  testo.tabIndex = -1;
  const avviso = document.createElement('p'); // es. messaggi precedenti non caricati
  avviso.className = 'errore';
  avviso.setAttribute('role', 'alert');
  const pulsanti = document.createElement('div');
  pulsanti.className = 'azioni';
  const nuovo = document.createElement('button');
  nuovo.type = 'button';
  nuovo.textContent = 'Scrivi un nuovo messaggio';
  nuovo.addEventListener('click', () => azioni.nuovoMessaggio());
  pulsanti.append(nuovo);
  foglio.append(data, testo, avviso, pulsanti);

  // i messaggi dei viaggi precedenti, in un pannello che si apre e si chiude
  let pannello = null;
  if (contesto.precedenti?.length) {
    const apri = document.createElement('button');
    apri.type = 'button';
    apri.className = 'secondario';
    apri.textContent = 'Messaggi precedenti';
    apri.setAttribute('aria-expanded', 'false');
    apri.setAttribute('aria-controls', 'messaggi-precedenti');
    pulsanti.append(apri);

    pannello = document.createElement('section');
    pannello.id = 'messaggi-precedenti';
    pannello.className = 'pannello-mondo precedenti-mondo';
    pannello.setAttribute('aria-labelledby', 'titolo-precedenti');
    pannello.hidden = true;
    const h2 = document.createElement('h2');
    h2.id = 'titolo-precedenti';
    h2.textContent = 'Messaggi dei viaggi precedenti';
    h2.tabIndex = -1;
    const lista = document.createElement('ol');
    lista.className = 'precedenti';
    for (const m of contesto.precedenti) {
      const voce = document.createElement('li');
      const quando = document.createElement('p');
      quando.className = 'data';
      quando.textContent = `Viaggio ${m.numero}${m.creato ? `, scritto il ${formato.format(m.creato)}` : ''}`;
      voce.append(quando, testoMessaggio(m));
      lista.append(voce);
    }
    const chiudi = document.createElement('button');
    chiudi.type = 'button';
    chiudi.textContent = 'Chiudi';
    pannello.append(h2, lista, chiudi);

    const mostraPannello = (aperto) => {
      pannello.hidden = !aperto;
      apri.setAttribute('aria-expanded', String(aperto));
      (aperto ? h2 : apri).focus();
    };
    apri.addEventListener('click', () => mostraPannello(pannello.hidden));
    chiudi.addEventListener('click', () => mostraPannello(false));
  }

  contenitore.append(titolo, superficie, guida, foglio);
  if (pannello) contenitore.append(pannello);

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

  const foglio3d = creaFoglio();
  mondo.camera.add(foglio3d.mesh);

  // --- 1. attesa: la bottiglia conficcata nella sabbia --------------------------------------------
  let timerInvito = 0;
  function tocco(ev) {
    if (!pronto || flusso.stato !== 'attesa') return;
    const p = mondo.inSchermo(bottiglia.centro());
    const raggio = Math.max(60, Math.min(window.innerWidth, window.innerHeight) * 0.12);
    if (p.davanti && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < raggio) prendi();
  }
  mondo.canvas.addEventListener('pointerup', tocco);

  async function prendi() {
    if (!pronto || !flusso.invia('tocca')) return;
    clearTimeout(timerInvito);
    bottiglia.luccichio(false);
    nascondiGuida();
    mondo.sfoca(true);
    mondo.inquadra('mano', 750);
    await anima(750, (p) => { bottiglia.mano.peso = p; });
    if (attivo) inMano();
  }

  // --- 2. in mano: si tira su il tappo --------------------------------------------------------------
  let tappo = 1; // posizione del tappo: 1 dentro, sotto 0 sempre più in alto
  const tiraTappo = (p) => { tappo = 1 - 0.9 * p; bottiglia.posizioneTappo(tappo); };
  function inMano() {
    mostraGuida('Tira su il tappo', 'Stappa', () => stappa());
    superficie.hidden = false;
    let tirato = 0;
    stacchi.push(trascina(superficie, {
      muovi(dx, dy) {
        if (flusso.stato !== 'inMano') return;
        tirato = progressoTrascinamento(dy, window.innerHeight, 0.2);
        tiraTappo(tirato);
        if (tirato >= 1) stappa();
      },
      fine(dx, dy, eTocco) {
        if (flusso.stato !== 'inMano') return;
        if (eTocco || tirato >= 0.6) {
          stappa();
        } else {
          const da = tirato;
          anima(220, (p) => tiraTappo(da * (1 - liscio(p))));
        }
      },
    }));
  }

  // --- 3. stappata: il tappo salta via, la pergamena esce e si srotola -----------------------------
  async function stappa() {
    if (!flusso.invia('stappa')) return;
    nascondiGuida();
    superficie.hidden = true;
    const da = tappo;
    await anima(280, (p) => bottiglia.posizioneTappo(da + (-5 - da) * uscita(p)));
    if (!attivo) return;
    bottiglia.stappa(); // il tappo cade sulla sabbia
    await anima(700, (p) => { bottiglia.pergamena.position.y = baseY + SFILATA_PERGAMENA * liscio(p); });
    if (!attivo) return;
    const arrivato = await srotolaVersoFoglio({
      mondo, rettangolo: rettangoloFoglio(mondo, foglio), foglio3d, anima, vivo: () => attivo,
    });
    if (!arrivato) return;
    flusso.invia('srotola');
    await apriFoglio();
  }

  // --- 4. lettura -----------------------------------------------------------------------------------
  async function apriFoglio() {
    const m = await messaggio;
    if (!attivo) return;
    data.textContent = m?.creato ? `Scritto il ${formato.format(m.creato)}` : '';
    testo.textContent = m?.testo ?? '';
    foglio.classList.add('visibile');
    avviso.textContent = contesto.errore ?? ''; // a foglio visibile, così viene annunciato
    setTimeout(() => {
      if (attivo) foglio3d.mesh.visible = false;
    }, 300);
    testo.focus({ preventScroll: true });
  }

  // --- partenza: quando il velo ha scoperto la spiaggia, con la bottiglia al suo posto ---------------
  mondo.vai('arrivo', { assetto: 'insabbiata', inquadratura: 'spiaggia' }).then(() => {
    if (!attivo) return;
    pronto = true;
    timerInvito = setTimeout(() => {
      if (!attivo || flusso.stato !== 'attesa') return;
      mostraGuida('Tocca la bottiglia', 'Prendi la bottiglia', () => prendi());
      bottiglia.luccichio(true);
    }, 3000);
  });

  return function smonta() {
    attivo = false;
    clearTimeout(timerInvito);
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
