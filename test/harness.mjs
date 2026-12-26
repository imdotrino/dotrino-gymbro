/**
 * Lo común de las pruebas: un servidor que sirve la app de antes (la última sin build, leída de git)
 * o la de ahora (dist/) en la MISMA dirección, para poder pasar de una a otra con los mismos datos.
 */
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
/** La última versión sin build: index.html + app.js servidos tal cual. */
export const LEGACY = 'a58f53f'

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
  '.xml': 'application/xml', '.woff2': 'font/woff2'
}

/** @param {string} file */
export const typeOf = file => TYPES[path.extname(file)] || 'application/octet-stream'

/** @param {'legacy' | 'dist'} version @param {string} file @returns {Buffer | null} */
export function readFile (version, file) {
  if (version === 'dist') {
    const full = path.join(ROOT, 'dist', file)
    return existsSync(full) ? readFileSync(full) : null
  }
  try { return execFileSync('git', ['show', `${LEGACY}:${file}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null }
}

export async function serve () {
  const site = { version: /** @type {'legacy' | 'dist'} */ ('legacy'), down: false, url: '', close: () => {} }
  const server = createServer((req, res) => {
    if (site.down) { req.socket.destroy(); return }
    const name = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname).slice(1) || 'index.html'
    const body = name.includes('..') ? null : readFile(site.version, name)
    if (!body) { res.writeHead(404); res.end(); return }
    // Como la forja: assets/ inmutable y el resto no-cache.
    res.writeHead(200, {
      'content-type': typeOf(name),
      'cache-control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
    })
    res.end(body)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)))
  const address = /** @type {import('node:net').AddressInfo} */ (server.address())
  site.url = `http://127.0.0.1:${address.port}/`
  site.close = () => { server.closeAllConnections(); server.close() }
  return site
}
