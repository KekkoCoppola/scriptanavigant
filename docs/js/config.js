// Configurazione pubblica dell'app web Firebase.
// Questi valori sono pubblici per natura: la protezione sono le regole del database.
// Valori presi da `firebase apps:sdkconfig WEB` (progetto scriptanavigant).
export const CONFIGURAZIONE = {
  apiKey: 'AIzaSyA0Fgq5uCBU91dK2YxTgi6Qwkg22942zwM',
  authDomain: 'scriptanavigant.firebaseapp.com',
  projectId: 'scriptanavigant',
  appId: '1:431497670192:web:f08ba753f618680d6ec7f5',
};

// In locale (localhost o 127.0.0.1) il sito usa SEMPRE l'emulatore,
// con un progetto demo-: non può toccare la produzione.
export const EMULATORE = {
  attivo: typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname),
  progetto: 'demo-scriptanavigant',
  host: '127.0.0.1',
  porta: 8080,
};
