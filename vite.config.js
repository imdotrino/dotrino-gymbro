import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import prerender from '@dotrino/prerender/vite'

/** <meta name="commit"> con el hash del commit del build (CONVENCIONES-APPS §3). */
function commitMeta () {
  let hash = 'dev'
  try { hash = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* sin git */ }
  return {
    name: 'commit-meta',
    /** @param {string} html */
    transformIndexHtml: (html) => html.replace('</head>', `<meta name="commit" content="${hash}" />\n</head>`)
  }
}

/**
 * Escribe en dist/sw.js los archivos con hash del build, para que se guarden al instalar: con una sola
 * visita la app ya funciona sin conexión, barra y tipografías incluidas.
 */
function precacheAssets () {
  const MARK = 'const BUILD_ASSETS = [];'
  return {
    name: 'precache-assets',
    apply: /** @type {const} */ ('build'),
    /** @param {{ dir?: string }} options @param {Record<string, unknown>} bundle */
    writeBundle (options, bundle) {
      const file = path.join(options.dir || 'dist', 'sw.js')
      const code = readFileSync(file, 'utf8')
      if (!code.includes(MARK)) throw new Error('precache-assets: BUILD_ASSETS not found in sw.js')
      const assets = Object.keys(bundle).filter(f => f.startsWith('assets/')).sort().map(f => './' + f)
      writeFileSync(file, code.replace(MARK, `const BUILD_ASSETS = ${JSON.stringify(assets)};`))
    }
  }
}

// base './' → rutas relativas. Lo de public/ (manifest, sw.js, iconos, og.jpg, robots, sitemap) se
// copia tal cual a la raíz de dist/.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  build: { target: 'es2022' },
  plugins: [prerender(), commitMeta(), precacheAssets()]
})
