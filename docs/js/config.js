// Configurazione pubblica dell'app web Firebase.
// Questi valori sono pubblici per natura: la protezione sono le regole del database.
// Vengono compilati in fase 3 con l'output di `firebase apps:sdkconfig WEB`.
export const CONFIGURAZIONE = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};

// In locale (localhost o 127.0.0.1) il sito usa SEMPRE l'emulatore,
// con un progetto demo-: non può toccare la produzione.
export const EMULATORE = {
  attivo: typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname),
  progetto: 'demo-scriptanavigant',
  host: '127.0.0.1',
  porta: 8080,
};
