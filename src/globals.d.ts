// Globales que la app usa y que no vienen en lib.dom.
interface Window {
  /** Safari viejo. */
  webkitAudioContext?: typeof AudioContext
}

/** La versión del package.json; la pone vite.config.js en el build. */
declare const __APP_VERSION__: string

// @dotrino/compat 0.5.1 no publica tipos: aquí va lo que se usa.
declare module '@dotrino/compat' {
  export interface Declaration { product: string, version: string, protocol: number, speaks: number[] }
  export function declare (d: { product: string, version: string, protocol: number, speaks?: number[] }): Declaration
}
