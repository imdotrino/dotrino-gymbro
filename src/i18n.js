// Textos es/en (CONVENCIONES §9). El idioma lo elige y lo guarda la barra (`dotrino.lang`, la misma
// preferencia en todo el ecosistema); aquí se lee al abrir y se cambia con su evento `dotrino-lang`.

/** @typedef {'es' | 'en'} Lang */

/** @param {number} n */
const roundsEs = n => `${n} ${n === 1 ? 'ronda' : 'rondas'}`;
/** @param {number} n */
const roundsEn = n => `${n} ${n === 1 ? 'round' : 'rounds'}`;

const es = {
  title: 'GymBro Timer — Entrenamiento y descanso',
  description: 'Timer por intervalos para el gimnasio: define tu tiempo de entrenamiento y de descanso, el número de rondas y entrena con avisos sonoros. Funciona sin conexión.',
  openSettings: '⚙ Prep · Rondas',
  ready: 'Listo para entrenar',
  getReady: '¡Prepárate!',
  round: (/** @type {number} */ n, /** @type {number} */ of) => `Ronda ${n} / ${of}`,
  done: (/** @type {number} */ n) => `💪 ¡Completado! ${roundsEs(n)}`,
  work: 'Entrenamiento',
  rest: 'Descanso',
  prep: 'Preparación',
  adjust: 'ajustar',
  reset: '↺ Reiniciar',
  start: '▶ Iniciar',
  pause: '⏸ Pausa',
  resume: '▶ Seguir',
  skip: '⏭ Saltar',
  settings: 'Ajustes',
  close: 'Cerrar',
  prepHint: 'Cuenta atrás antes de empezar',
  rounds: 'Rondas',
  roundsHint: 'Número de series',
  total: 'Total estimado:',
  version: (/** @type {string} */ v) => `Versión ${v}`,
  // Lector de pantalla: los botones − y + no dicen por sí solos qué cambian.
  workLess: 'Menos tiempo de entrenamiento',
  workMore: 'Más tiempo de entrenamiento',
  restLess: 'Menos tiempo de descanso',
  restMore: 'Más tiempo de descanso',
  prepLess: 'Menos tiempo de preparación',
  prepMore: 'Más tiempo de preparación',
  roundsLess: 'Una ronda menos',
  roundsMore: 'Una ronda más',
  // Avisos con la app en segundo plano.
  notifyWork: '💪 ¡Entrenamiento!',
  notifyRest: '😮‍💨 Descanso',
  notifyRound: (/** @type {number} */ n, /** @type {number} */ of) => `Ronda ${n} de ${of}`,
  notifyDone: '✅ ¡Sesión completada!',
  notifyDoneBody: (/** @type {number} */ n) => `${roundsEs(n)} ${n === 1 ? 'terminada' : 'terminadas'} 💪`,
  // Navegador antiguo (compat.js).
  oldBrowser: (/** @type {string} */ list) => `Con este navegador no tienes: ${list}. Actualízalo para usar GymBro completo.`,
  noSound: 'avisos sonoros',
  noWakeLock: 'pantalla siempre encendida',
  noOffline: 'uso sin conexión',
  noAccount: 'tus tiempos guardados en tu cuenta'
};

/** @type {typeof es} */
const en = {
  title: 'GymBro Timer — Workout and rest',
  description: 'Interval timer for the gym: set your workout and rest times and the number of rounds, and train with sound alerts. Works offline.',
  openSettings: '⚙ Prep · Rounds',
  ready: 'Ready to train',
  getReady: 'Get ready!',
  round: (n, of) => `Round ${n} / ${of}`,
  done: n => `💪 Done! ${roundsEn(n)}`,
  work: 'Workout',
  rest: 'Rest',
  prep: 'Get ready',
  adjust: 'adjust',
  reset: '↺ Reset',
  start: '▶ Start',
  pause: '⏸ Pause',
  resume: '▶ Resume',
  skip: '⏭ Skip',
  settings: 'Settings',
  close: 'Close',
  prepHint: 'Countdown before you start',
  rounds: 'Rounds',
  roundsHint: 'Number of sets',
  total: 'Estimated total:',
  version: v => `Version ${v}`,
  workLess: 'Less workout time',
  workMore: 'More workout time',
  restLess: 'Less rest time',
  restMore: 'More rest time',
  prepLess: 'Less countdown time',
  prepMore: 'More countdown time',
  roundsLess: 'One round less',
  roundsMore: 'One round more',
  notifyWork: '💪 Workout!',
  notifyRest: '😮‍💨 Rest',
  notifyRound: (n, of) => `Round ${n} of ${of}`,
  notifyDone: '✅ Session complete!',
  notifyDoneBody: n => `${roundsEn(n)} finished 💪`,
  oldBrowser: list => `This browser does not give you: ${list}. Update it to get all of GymBro.`,
  noSound: 'sound alerts',
  noWakeLock: 'a screen that stays on',
  noOffline: 'offline use',
  noAccount: 'your times saved to your account'
};

const TEXTS = { es, en };

/** Lo elegido en la barra o, si no hay, el del navegador (la misma regla que la barra). @returns {Lang} */
function detectLang() {
  let saved = null;
  try { saved = localStorage.getItem('dotrino.lang'); } catch { /* modo privado */ }
  if (saved === 'es' || saved === 'en') return saved;
  return (navigator.language || 'es').toLowerCase().startsWith('en') ? 'en' : 'es';
}

let lang = detectLang();
/** @returns {Lang} */
export const getLang = () => lang;
/** @param {Lang} l */
export function setLang(l) { lang = l; }
/** Los textos del idioma en uso. @returns {typeof es} */
export const t = () => TEXTS[lang];

/**
 * Un texto fijo por su clave (las que están escritas en index.html).
 * @param {string | undefined} key
 * @returns {string}
 */
function fixed(key) {
  const text = /** @type {Record<string, unknown>} */ (t())[key ?? ''];
  if (typeof text !== 'string') throw new Error(`gymbro: missing text "${key}"`);
  return text;
}

/** Pone en el idioma en uso lo que index.html marca con `data-i18n` (texto) y `data-i18n-label` (lector de pantalla). */
export function translatePage() {
  document.documentElement.lang = lang;
  document.title = t().title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', t().description);
  /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-i18n]')).forEach(el => { el.textContent = fixed(el.dataset.i18n); });
  /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-i18n-label]')).forEach(el => { el.setAttribute('aria-label', fixed(el.dataset.i18nLabel)); });
}
