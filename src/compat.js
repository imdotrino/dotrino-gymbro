// Qué versión soy (CONVENCIONES §14) y qué le falta a este navegador. Informa, no bloquea.
// GymBro no habla con otra pieza: no hay a quién juzgar, y la versión se enseña en los ajustes.
import { declare } from '@dotrino/compat';

export const MINE = declare({ product: 'gymbro', version: __APP_VERSION__, protocol: 1, speaks: [1] });

/** @typedef {'noSound' | 'noWakeLock' | 'noOffline' | 'noAccount'} Missing */

/**
 * Lo que este navegador no puede hacer, como claves de i18n. Vacío en uno al día. La vibración no
 * cuenta: Safari y Firefox al día tampoco la tienen.
 * @returns {Missing[]}
 */
export function missingFeatures() {
  /** @type {[Missing, boolean][]} */
  const needed = [
    ['noSound', !!(window.AudioContext || window.webkitAudioContext)],
    ['noWakeLock', 'wakeLock' in navigator],
    ['noOffline', 'serviceWorker' in navigator],
    // Lo que la identidad y el almacén usan sin alternativa.
    ['noAccount', !!globalThis.crypto?.subtle && typeof crypto.randomUUID === 'function' && !!globalThis.indexedDB && typeof Object.hasOwn === 'function']
  ];
  return needed.filter(([, ok]) => !ok).map(([key]) => key);
}
