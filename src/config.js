// Los tiempos y las rondas del usuario (CONVENCIONES §4). Su sitio es @dotrino/store, atado a la
// cuenta. En este navegador queda una copia (`gymbro_cfg`, la clave de siempre y con la misma forma):
// de ella arranca el timer, al instante, sin conexión y sin cuenta.
//
// `gymbro_cfg_sync` dice de qué cuenta es la copia, cuándo se cambió y si falta subirla. Si no está,
// la copia es de una versión anterior al almacén: se conserva y se sube.

/** @typedef {'prep' | 'work' | 'rest' | 'rounds'} CfgKey */
/** @typedef {Record<CfgKey, number>} Config */
/** @typedef {{ profile: string | null, ts: number, pending: boolean }} Sync */
/** @typedef {{ ts: number, doc: Config }} Remote */
/** @typedef {import('@dotrino/store').Store} Store */

/** @type {Config} */
export const DEF = { prep: 10, work: 30, rest: 15, rounds: 8 };
/** @type {Record<CfgKey, { step: number, min: number, max: number }>} */
export const LIM = {
  work:   { step: 5, min: 5, max: 900 },
  rest:   { step: 5, min: 0, max: 900 },
  prep:   { step: 5, min: 0, max: 60  },
  rounds: { step: 1, min: 1, max: 99  }
};
const KEYS = /** @type {CfgKey[]} */ (Object.keys(DEF));

const CFG_KEY = 'gymbro_cfg';
const SYNC_KEY = 'gymbro_cfg_sync';
export const THREAD = 'gymbro.config';
/** Una sola entrada: guardar otra vez con el mismo id la reemplaza. */
const ENTRY = 'config';

/** @param {string} key @returns {any} el objeto guardado, o null si no hay o no se entiende */
function read(key) {
  try {
    const d = JSON.parse(/** @type {string} */ (localStorage.getItem(key)));
    return d && typeof d === 'object' ? d : null;
  } catch { return null; }
}
/** @returns {Sync | null} */
const readSync = () => read(SYNC_KEY);
/** @param {Sync} s */
const writeSync = s => localStorage.setItem(SYNC_KEY, JSON.stringify(s));

/** @returns {Config} */
export function loadConfig() { return { ...DEF, ...read(CFG_KEY) }; }

/** @param {any} d @returns {d is Config} */
const isConfig = d => !!d && KEYS.every(k => Number.isFinite(d[k]) && d[k] >= LIM[k].min && d[k] <= LIM[k].max);

/**
 * Qué hacer con la copia de este navegador y lo que hay en la cuenta.
 * @param {{ local: boolean, sync: Sync | null, remote: Remote | null, profile: string | null }} o
 * @returns {'upload' | 'apply' | 'keep'} `apply` sin nada en la cuenta es volver a los valores de fábrica
 */
export function decide({ local, sync, remote, profile }) {
  if (!local) return remote ? 'apply' : 'keep';
  if (!sync) return 'upload';                                        // de antes del almacén: no se pierde
  if (sync.profile && sync.profile !== profile) return 'apply';      // la copia es de otra cuenta
  if (sync.pending) return remote && remote.ts > sync.ts ? 'apply' : 'upload';
  return remote && remote.ts !== sync.ts ? 'apply' : 'keep';
}

/** @type {Store | null} */
let store = null;
/** @type {{ busy: () => boolean, show: () => void } | null} */
let app = null;
/** Lo que llegó de la cuenta con un entrenamiento en marcha: espera a que acabe. @type {Remote | null} */
let incoming = null;

/** @param {unknown} e */
const report = e => console.error('[gymbro] could not sync the settings, they stay in this browser:', e);

/** @param {Config} cfg */
export function saveConfig(cfg) {
  incoming = null; // lo que el usuario acaba de tocar es lo último
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  writeSync({ profile: store?.profileId ?? readSync()?.profile ?? null, ts: Date.now(), pending: true });
  if (store) upload(store).catch(report);
}

/** @param {Store} s */
async function upload(s) {
  const sync = readSync();
  if (!sync) throw new Error('nothing to upload');
  const { prep, work, rest, rounds } = loadConfig();
  const doc = { prep, work, rest, rounds };
  if (!isConfig(doc)) throw new Error('the saved settings are not valid');
  await s.appendMessage(THREAD, { id: ENTRY, ts: sync.ts, doc });
  // Si se tocó algo mientras subía, queda pendiente lo nuevo, que ya va en su propia subida.
  if (readSync()?.ts === sync.ts) writeSync({ profile: s.profileId, ts: sync.ts, pending: false });
}

/** @param {Remote} remote */
function adopt(remote) {
  localStorage.setItem(CFG_KEY, JSON.stringify(remote.doc));
  writeSync({ profile: store?.profileId ?? null, ts: remote.ts, pending: false });
  app?.show();
}

/** Aplica lo que esperaba a que acabara el entrenamiento. */
export function takeIncoming() {
  if (!incoming) return;
  const remote = incoming;
  incoming = null;
  adopt(remote);
}

/** @param {Store} s */
async function pull(s) {
  const entry = (await s.listThread(THREAD)).find(e => e.id === ENTRY);
  if (entry && !(isConfig(entry.doc) && entry.ts)) throw new Error('the settings in the account are not valid');
  const remote = entry ? /** @type {Remote} */ ({ ts: entry.ts, doc: entry.doc }) : null;
  const sync = readSync();
  const what = decide({ local: !!read(CFG_KEY), sync, remote, profile: s.profileId });
  if (what === 'upload') {
    if (!sync) writeSync({ profile: s.profileId, ts: Date.now(), pending: true });
    await upload(s);
  } else if (what === 'apply') {
    const next = remote ?? { ts: 0, doc: { ...DEF } };
    if (app?.busy()) incoming = next;
    else adopt(next);
  }
}

/**
 * Engancha el almacén de la cuenta, ya abierto.
 * @param {Store} s
 * @param {{ busy: () => boolean, show: () => void }} ui `busy`: hay un entrenamiento en marcha; `show`: repinta lo guardado
 */
export async function attachStore(s, ui) {
  store = s;
  app = ui;
  // Lo que se cambió en otro aparato llega después de abrir, por la bóveda.
  s.on('vault', e => { if (e.changed.includes(THREAD)) pull(s).catch(report); });
  await pull(s);
}
