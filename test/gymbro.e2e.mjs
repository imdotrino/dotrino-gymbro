/**
 * Prueba de navegador de dist/ (y de la última versión sin build, leída de git, para lo que se compara).
 *
 *   npm run build && npm run test:e2e            todo
 *   npm run test:e2e -- upgrade browsers         solo esas partes
 *
 * Chromium propio de Playwright, sin ventana y con su perfil. No sale nada a la red: ningún nombre
 * resuelve, y id.dotrino.com y store.dotrino.com son las páginas de verdad, servidas desde node_modules.
 * Las capturas quedan en test-results/, para mirarlas a ojo.
 */
import { chromium, devices } from 'playwright'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { ROOT, readFile, serve, typeOf } from './harness.mjs'
import { LIM, decide } from '../src/config.js'

/** @typedef {import('playwright').Page} Page */
/** @typedef {'es' | 'en'} Lang */

// Las pruebas no hablan con ninguna identidad de la máquina.
process.env.DOTRINO_IDENTITY_SOCKET = '/nonexistent'

const OUT = path.join(ROOT, 'test-results')
const VERSION = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version
const pkgDir = (/** @type {string} */ name) => path.join(ROOT, 'node_modules/@dotrino', name)

let failed = 0
/** @param {string} name @param {boolean} ok @param {unknown} [detail] */
function check (name, ok, detail) {
  if (!ok) failed++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok || detail === undefined ? '' : ' — ' + JSON.stringify(detail)}`)
}

const site = await serve()
// Ningún nombre resuelve: lo que no se sirve aquí, falla.
const browser = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] })
const { defaultBrowserType: _, ...pixel } = devices['Pixel 7']
const LOCALE = { es: 'es-EC', en: 'en-US' }

/**
 * @param {import('playwright').BrowserContextOptions & { account?: boolean, lang?: Lang }} [options]
 * `account: false`: sin identidad ni almacén, como con esos dominios caídos.
 */
async function open ({ account = true, lang = 'es', ...options } = {}) {
  const ctx = await browser.newContext({ ...pixel, locale: LOCALE[lang], ...options })
  const net = { account, /** @type {string[]} */ outside: [] }
  /** @type {string[]} */
  const errors = []
  ctx.on('page', page => page.on('pageerror', e => errors.push(e.message)))
  await ctx.route(url => !url.href.startsWith(site.url), async route => {
    const url = new URL(route.request().url())
    net.outside.push(url.origin)
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname
    /** @type {string | null} */
    let full = null
    if (net.account && !site.down && url.hostname === 'id.dotrino.com') full = path.join(pkgDir('identity'), 'vault', file)
    if (net.account && !site.down && url.hostname === 'store.dotrino.com') full = path.join(pkgDir('store'), 'store', file)
    // La versión de antes saca del CDN los avisos y el «volver»: se le da el mismo código.
    const cdn = url.href.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@dotrino\/(notifications|nav)@[\d.]+\/\+esm$/)
    if (cdn && site.version === 'legacy') full = path.join(pkgDir(cdn[1]), 'src/index.js')
    if (!full || !existsSync(full)) { await route.abort(); return }
    await route.fulfill({ body: readFileSync(full), contentType: typeOf(full), headers: { 'access-control-allow-origin': '*' } })
  })
  const page = await ctx.newPage()
  return { ctx, page, net, errors }
}

// ---------- lo que se lee de la página ----------

/** El toque va directo al elemento: en la versión de antes la barra venía del CDN y no se pinta. @param {Page} page @param {string} sel */
const tap = (page, sel) => page.dispatchEvent(sel, 'click')
const step = (/** @type {string} */ key, /** @type {number} */ d) => `[data-key="${key}"] button[data-d="${d}"]`
/** @param {Page} page @param {Lang} lang */
const pickLang = (page, lang) => page.click(`dotrino-topbar [data-lang="${lang}"]`)
/** @param {Page} page @returns {Promise<Record<string, any>>} */
const stored = page => page.evaluate(() => Object.fromEntries(
  ['gymbro_cfg', 'gymbro_state', 'gymbro_cfg_sync'].map(k => [k, JSON.parse(localStorage.getItem(k) ?? 'null')])))
/** @param {Page} page */
const screen = page => page.evaluate(() => {
  const text = (/** @type {string} */ id) => document.getElementById(id)?.textContent
  return {
    phase: document.body.className, bar: text('roundBar'), label: text('labelWork'), work: text('timeWork'),
    rest: text('timeRest'), play: text('btnPlay'), total: text('totalEst'), modal: document.getElementById('modalConfig')?.className
  }
})
/** Todo lo que se lee o dice un lector de pantalla, la barra aparte. @param {Page} page */
const words = page => page.evaluate(() => [
  document.documentElement.lang, document.title, document.querySelector('meta[name="description"]')?.getAttribute('content'),
  ...[...document.querySelectorAll('body *:not(script)')].flatMap(el => [
    ...[...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent?.trim()), el.getAttribute('aria-label')])
].filter(Boolean).join('\n'))
/** La barra y el botón de instalar ya pintados, y las letras cargadas. @param {Page} page */
async function ready (page) {
  await page.waitForFunction(() => customElements.get('dotrino-install') &&
    document.querySelector('dotrino-topbar')?.shadowRoot?.querySelector('dotrino-support')?.shadowRoot)
  await page.evaluate(() => document.fonts.ready.then(() => {}))
}
/** @param {Page} page */
const controlled = page => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')

/** Una petición a la página del almacén, como la hace la app. @param {Page} page @param {string} method @param {object} params */
const askStore = (page, method, params) => page.evaluate(([method, params]) => new Promise((resolve, reject) => {
  const f = /** @type {HTMLIFrameElement | null} */ (document.querySelector('iframe[src^="https://store.dotrino.com"]'))
  if (!f) { reject(new Error('no store yet')); return }
  const id = 'test_' + Math.random()
  window.addEventListener('message', e => {
    if (e.source !== f.contentWindow || e.data?.id !== id) return
    if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result)
  })
  f.contentWindow?.postMessage({ _ccs: true, type: 'request', id, method, params }, '*')
}), /** @type {const} */ ([method, params]))
/** Lo guardado en la cuenta, cuando cumple `ok` (o lo último que se vio). @param {Page} page @param {(doc: any) => boolean} ok */
async function inAccount (page, ok) {
  /** @type {any} */
  let entries = null
  for (let i = 0; i < 80; i++) {
    entries = await Promise.race([askStore(page, 'listThread', { threadKey: 'gymbro.config' }).catch(() => null), new Promise(resolve => setTimeout(resolve, 1000, null))])
    if (entries?.length === 1 && ok(entries[0].doc)) break
    await page.waitForTimeout(100)
  }
  return entries?.length === 1 ? entries[0].doc : entries
}
/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ---------- las pruebas ----------

/** Anota lo que suena, vibra y se notifica. */
function record () {
  /** @type {unknown[]} */
  const log = []
  Object.assign(window, { __log: log, __hidden: false })
  Object.defineProperty(document, 'hidden', { get: () => /** @type {any} */ (window).__hidden })
  const make = AudioContext.prototype.createOscillator
  AudioContext.prototype.createOscillator = function () {
    const o = make.call(this)
    const start = o.start
    o.start = function (...a) { log.push(['beep', o.frequency.value]); return start.apply(this, a) }
    return o
  }
  Object.defineProperty(navigator, 'vibrate', { value: (/** @type {unknown} */ v) => { log.push(['vibrate', v]); return true } })
  // Aquí no hay service worker (serviceWorkers: 'block'): el controlador usa `new Notification`.
  class FakeNotification {
    static permission = 'default'
    static async requestPermission () { log.push(['permission']); FakeNotification.permission = 'granted'; return 'granted' }
    /** @param {string} title @param {NotificationOptions} o */
    constructor (title, o) { log.push(['notify', title, o.body, o.tag, o.icon]) }
    close () {}
  }
  Object.assign(window, { Notification: FakeNotification })
}

/**
 * Una sesión entera con el reloj parado, sin cuenta: qué se lee cada segundo, qué suena y qué se guarda.
 * @param {'legacy' | 'dist'} version @param {Lang} lang
 */
async function session (version, lang) {
  site.version = version
  const { ctx, page, errors } = await open({ account: false, lang, serviceWorkers: 'block' })
  await ctx.addInitScript(record)
  await page.clock.install({ time: new Date('2026-12-23T12:00:00Z') })
  await page.goto(site.url)
  await new Promise(resolve => setTimeout(resolve, 500))
  await page.clock.pauseAt(new Date('2026-12-23T12:01:00Z'))
  /** @type {unknown[]} */
  const trace = []
  /** @type {any[]} */
  const log = []
  const snap = async (/** @type {string} */ name) => {
    const events = await page.evaluate(() => /** @type {any} */ (window).__log.splice(0))
    log.push(...events)
    const { gymbro_cfg, gymbro_state } = await stored(page)
    trace.push([name, await screen(page), events, gymbro_cfg, gymbro_state])
  }
  const click = async (/** @type {string} */ sel) => { await tap(page, sel); await snap('click ' + sel) }

  await snap('start')
  await click(step('work', -1))
  await click(step('rest', 1))
  await click('#btnConfig')
  await click(step('prep', -1))
  for (let i = 0; i < 6; i++) await click(step('rounds', -1))
  await click('#btnClose')
  await click('#btnConfig')
  await page.goBack().catch(() => {}) // «atrás» cierra los ajustes
  await page.clock.runFor(500)
  await snap('back')
  await click('#btnPlay')
  await page.evaluate(() => { /** @type {any} */ (window).__hidden = true })
  for (let i = 0; i < 12; i++) { await page.clock.runFor(1000); await snap('second ' + i) }
  await click(step('work', 1)) // en marcha: cambia lo que queda, no la base
  await click('#btnPlay')
  await click(step('work', -1))
  await click('#btnPlay')
  await click('#btnSkip')
  for (let i = 0; i < 60; i++) { await page.clock.runFor(1000); await snap('second b' + i) }
  await click('#btnPlay')
  await click('#btnReset')
  check(`no page errors (session ${version} ${lang})`, errors.length === 0, errors)
  await ctx.close()
  return { trace, notices: log.filter(e => e[0] === 'notify').map(e => `${e[1]} | ${e[2]}`) }
}

/** La sesión hace lo mismo que antes del build, y sus avisos salen en los dos idiomas. */
async function sessions () {
  const before = await session('legacy', 'es')
  const es = await session('dist', 'es')
  const at = before.trace.findIndex((s, i) => !same(s, es.trace[i]))
  check(`a whole session does the same as before (${before.trace.length} steps)`, at === -1 && before.trace.length === es.trace.length, [before.trace[at], es.trace[at]])
  check('notifications in Spanish', same(es.notices, ['💪 ¡Entrenamiento! | Ronda 1 de 2', '😮‍💨 Descanso | Ronda 1 de 2', '💪 ¡Entrenamiento! | Ronda 2 de 2', '✅ ¡Sesión completada! | 2 rondas terminadas 💪']), es.notices)
  const en = await session('dist', 'en')
  check('notifications in English', same(en.notices, ['💪 Workout! | Round 1 of 2', '😮‍💨 Rest | Round 1 of 2', '💪 Workout! | Round 2 of 2', '✅ Session complete! | 2 rounds finished 💪']), en.notices)
}

/** El móvil suspende los intervalos: al volver se pone al día por la hora real. */
async function sleepingTimer () {
  site.version = 'dist'
  const setup = async (/** @type {object} */ cfg) => {
    const made = await open({ account: false, serviceWorkers: 'block' })
    await made.ctx.addInitScript(c => { if (window === top) localStorage.setItem('gymbro_cfg', JSON.stringify(c)) }, cfg)
    await made.ctx.addInitScript(record)
    await made.page.clock.install({ time: new Date('2026-12-23T12:00:00Z') })
    await made.page.goto(site.url)
    await ready(made.page)
    await made.page.clock.pauseAt(new Date('2026-12-23T12:01:00Z'))
    await tap(made.page, '#btnPlay')
    await made.page.evaluate(() => {
      const w = /** @type {any} */ (window)
      w.__hidden = true
      // El aviso inicial de la fase ya existía al pulsar Iniciar: solo cuenta lo que añade la vuelta.
      w.__log.length = 0
    })
    return made
  }
  /** @param {Page} page */
  const notifications = page => page.evaluate(() => /** @type {any[]} */ (window).__log
    .filter(e => e[0] === 'notify').map(e => [e[1], e[2]]))

  {
    const { ctx, page, errors } = await setup({ prep: 0, work: 10, rest: 5, rounds: 3 })
    await page.clock.fastForward(17000)
    const s = await screen(page)
    const { gymbro_state: state } = await stored(page)
    check('after a suspension, every skipped phase is caught up by the real clock',
      s.phase === 'phase-work' && s.bar === 'Ronda 2 / 3' && s.work === '00:08' &&
      state.phase === 'work' && state.round === 2 && state.remaining === 8, { s, state })
    check('and there is only one notice, for the phase it lands on',
      same(await notifications(page), [['💪 ¡Entrenamiento!', 'Ronda 2 de 3']]), await notifications(page))
    check('no page errors (sleeping timer)', errors.length === 0, errors)
    await ctx.close()
  }

  {
    const { ctx, page, errors } = await setup({ prep: 0, work: 10, rest: 5, rounds: 3 })
    await page.clock.setSystemTime(new Date('2026-12-23T12:01:06Z'))
    await tap(page, '#btnPlay')
    const s = await screen(page)
    const { gymbro_state: state } = await stored(page)
    check('waking inside a phase keeps the real remaining time',
      s.phase === 'phase-work' && s.work === '00:04' && s.play === '▶ Seguir', s)
    check('pausing after a suspension saves the right time',
      !state.running && state.phase === 'work' && state.round === 1 && state.remaining === 4, state)
    check('no page errors (sleeping, less than a phase)', errors.length === 0, errors)
    await ctx.close()
  }

  {
    const { ctx, page, errors } = await setup({ prep: 0, work: 5, rest: 5, rounds: 2 })
    await page.clock.fastForward(16000)
    const s = await screen(page)
    const { gymbro_state: state } = await stored(page)
    check('a suspension past the end finishes the session',
      s.phase === '' && s.bar === '💪 ¡Completado! 2 rondas' && s.play === '▶ Iniciar' &&
      state.finished && !state.running && state.phase === null, { s, state })
    check('and only announces the end',
      same(await notifications(page), [['✅ ¡Sesión completada!', '2 rondas terminadas 💪']]), await notifications(page))
    check('no page errors (sleeping until the end)', errors.length === 0, errors)
    await ctx.close()
  }

  {
    const events = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any[]} */ (window).__log
      .filter(e => e[0] === 'beep' || e[0] === 'notify').map(e => [e[0], e[1], e[2] ?? null]))
    const run = async (/** @type {number} */ stepMs) => {
      const { ctx, page, errors } = await setup({ prep: 0, work: 4, rest: 4, rounds: 2 })
      for (let elapsed = 0; elapsed < 7000; elapsed += stepMs) await page.clock.fastForward(stepMs)
      const log = await events(page)
      await ctx.close()
      return { log, errors }
    }
    const fine = await run(100)
    const coarse = await run(1000)
    check('one-second ticks keep the same beeps and notices as 100 ms ticks over two phases',
      fine.errors.length === 0 && coarse.errors.length === 0 && same(coarse.log, fine.log),
      { coarse: coarse.log, fine: fine.log })
  }
}

const CFG = { prep: 20, work: 45, rest: 25, rounds: 5 }
const paused = (/** @type {string} */ phase, /** @type {number} */ round, /** @type {number} */ remaining) => ({ phase, round, running: false, finished: false, phaseEndTs: 0, remaining })
/** @type {Record<string, { state?: object, cfg?: object, config?: boolean, bar: Record<Lang, string>, play: Record<Lang, string> }>} */
const STATES = {
  ready: { bar: { es: 'Listo para entrenar', en: 'Ready to train' }, play: { es: '▶ Iniciar', en: '▶ Start' } },
  settings: { config: true, bar: { es: 'Listo para entrenar', en: 'Ready to train' }, play: { es: '▶ Iniciar', en: '▶ Start' } },
  prep: { state: paused('prep', 0, 12), bar: { es: '¡Prepárate!', en: 'Get ready!' }, play: { es: '▶ Seguir', en: '▶ Resume' } },
  rest: { state: paused('rest', 2, 7), bar: { es: 'Ronda 2 / 5', en: 'Round 2 / 5' }, play: { es: '▶ Seguir', en: '▶ Resume' } },
  finished: { state: { phase: null, round: 0, running: false, finished: true, phaseEndTs: 0, remaining: 0 }, bar: { es: '💪 ¡Completado! 5 rondas', en: '💪 Done! 5 rounds' }, play: { es: '▶ Iniciar', en: '▶ Start' } },
  single: { state: { phase: null, round: 0, running: false, finished: true, phaseEndTs: 0, remaining: 0 }, cfg: { ...CFG, rounds: 1 }, bar: { es: '💪 ¡Completado! 1 ronda', en: '💪 Done! 1 round' }, play: { es: '▶ Iniciar', en: '▶ Start' } }
}
const SPANISH = /[áéíóúñ¡¿]|\b(ronda|descanso|entrena|ajust|cerrar|menos|m[aá]s|tiempo|iniciar|reiniciar|saltar|pausa|total estimado|versión \d)/i
const ENGLISH = /\b(workout|rest\b|round|ready|settings|close|less|more time|start|reset|skip|adjust|estimated|version \d)/i

/** A lo ancho de un teléfono: textos, y nada cortado ni fuera de la pantalla. @param {Lang} lang */
async function phone (lang) {
  site.version = 'dist'
  await Promise.all([360, 412].map(async width => {
    for (const [name, { state, cfg = CFG, config, bar, play }] of Object.entries(STATES)) {
      const { ctx, page, errors } = await open({ account: false, lang, viewport: { width, height: 760 }, serviceWorkers: 'block', colorScheme: width === 360 ? 'dark' : 'light' })
      await ctx.addInitScript(s => { if (window === top) for (const [k, v] of Object.entries(s)) if (v) localStorage.setItem(k, JSON.stringify(v)) }, { gymbro_cfg: cfg, gymbro_state: state })
      await page.goto(site.url)
      await ready(page)
      if (config) await page.click('#btnConfig')
      await page.waitForTimeout(400)
      await page.screenshot({ path: path.join(OUT, `${lang}-${width}-${name}.png`), animations: 'disabled' })
      const tag = `${lang} ${width}px ${name}`
      const s = await screen(page)
      check(`texts (${tag})`, s.bar === bar[lang] && s.play === play[lang], s)
      const all = await words(page)
      const wrong = all.split('\n').filter(w => (lang === 'en' ? SPANISH : ENGLISH).test(w))
      check(`only one language, screen reader included (${tag})`, all.startsWith(lang + '\n') && wrong.length === 0, wrong)
      const cut = await page.evaluate(() => {
        const visible = [...document.querySelectorAll('button, .clabel, .round-bar, .hint, .field-name, .field-sub, .total, .version')]
          .concat([...(document.querySelector('dotrino-topbar')?.shadowRoot?.querySelectorAll('.bar button, .bar dotrino-support') ?? [])])
        return visible.filter(el => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && (r.left < 0 || r.right > innerWidth + 0.5 || el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')
        }).map(el => el.id || el.className || el.textContent)
      })
      check(`nothing cut off (${tag})`, cut.length === 0, cut)
      const names = await page.evaluate(() => [...document.querySelectorAll('.cstepper button, .stepper button, #btnClose')].map(b => b.getAttribute('aria-label')))
      check(`every −, + and ✕ has its own name (${tag})`, names.length === 9 && new Set(names).size === 9 && !names.includes(null), names)
      check(`no page errors (${tag})`, errors.length === 0, errors)
      await ctx.close()
    }
  }))
}

/** Cambiar de idioma en marcha: sin recargar, sin tocar el timer, y se recuerda. */
async function language () {
  site.version = 'dist'
  const { ctx, page, errors } = await open({ account: false, serviceWorkers: 'block' })
  await page.goto(site.url)
  await ready(page)
  await page.click('#btnPlay')
  const before = await stored(page)
  await page.evaluate(() => { Object.assign(window, { __same: true }) })
  await pickLang(page, 'en')
  const s = await screen(page)
  check('the running session switches to English', s.bar === 'Get ready!' && s.play === '⏸ Pause' && s.label === 'Get ready', s)
  check('without reloading', await page.evaluate(() => '__same' in window))
  check('and the timer goes on', same((await stored(page)).gymbro_state, before.gymbro_state))
  check('the title and the install button too', await page.title() === 'GymBro Timer — Workout and rest' && await page.getAttribute('dotrino-install', 'lang') === 'en')
  await page.reload()
  await ready(page)
  check('it is remembered', (await screen(page)).play === '⏸ Pause' && await page.getAttribute('html', 'lang') === 'en', await screen(page))
  await pickLang(page, 'es')
  check('and back to Spanish', (await screen(page)).play === '⏸ Pausa' && !ENGLISH.test(await words(page)), await words(page))
  check('no page errors (language)', errors.length === 0, errors)
  await ctx.close()
}

/** Una instalación con datos de la versión de antes, que se encuentra la nueva. */
async function upgrade () {
  site.version = 'legacy'
  const { ctx, page, errors } = await open()
  await page.goto(site.url)
  await controlled(page)
  for (const sel of [step('work', 1), step('rest', -1), step('rounds', 1), step('prep', -1), '#btnPlay']) await tap(page, sel)
  const before = await stored(page)
  const OLD = { prep: 5, work: 35, rest: 10, rounds: 9 }
  check('the old version saved its settings and a running session', same(before.gymbro_cfg, OLD) && before.gymbro_state.running && !before.gymbro_cfg_sync, before)
  check('the old service worker is in charge', same(await page.evaluate(() => caches.keys()), ['gymbro-v10']))

  site.version = 'dist'
  await page.reload()
  await ready(page)
  check('the page is now the build', await page.locator('script[type="module"][src*="assets/"]').count() === 1)
  const after = await stored(page)
  check('the old settings are untouched', same(after.gymbro_cfg, OLD), after)
  check('the running timer goes on', after.gymbro_state.running && after.gymbro_state.phaseEndTs === before.gymbro_state.phaseEndTs, after)
  const doc = await inAccount(page, d => same(d, OLD))
  check('the old settings are copied to the account', same(doc, OLD), doc)
  await tap(page, '#btnReset')
  check('the screen shows them', (await screen(page)).work === '00:35' && (await screen(page)).rest === '00:10', await screen(page))

  /** @type {string[]} */
  let names = []
  for (let i = 0; i < 50 && names.join() !== 'gymbro-v11'; i++) { await page.waitForTimeout(200); names = await page.evaluate(() => caches.keys()) }
  check('the new service worker replaced the old cache', names.join() === 'gymbro-v11', names)
  await page.reload()
  await ready(page)
  await page.waitForTimeout(1500)
  check('opening again changes nothing', same((await stored(page)).gymbro_cfg, OLD) && !(await stored(page)).gymbro_cfg_sync.pending, await stored(page))

  // Y de vuelta: si hubiera que volver a la versión de antes, también lee lo guardado.
  site.version = 'legacy'
  const back = await ctx.newPage()
  await back.goto(site.url)
  check('the old version still reads it', await back.textContent('#timeWork') === '00:35')
  check('no page errors (upgrade)', errors.length === 0, errors)
  await ctx.close()
}

/** Una sola visita y sin red; y sin cuenta desde el principio. Al volver la conexión, la cuenta se pone al día. */
async function offline () {
  site.version = 'dist'
  const { ctx, page, net, errors } = await open()
  await page.goto(site.url)
  await controlled(page)
  await ready(page)
  await page.waitForFunction(() => /** @type {any} */ (document.querySelector('dotrino-topbar')).store?.profileId)
  check('the bar has the identity and the store', await page.evaluate(() => !!(/** @type {any} */ (document.querySelector('dotrino-topbar')).identity)))
  const hosts = [...new Set(net.outside)].sort()
  check('no code from outside Dotrino', hosts.every(h => /^https:\/\/[a-z]+\.dotrino\.com$/.test(h)), hosts)
  check('nobody touched anything: nothing is written', !(await stored(page)).gymbro_cfg, await stored(page))

  site.down = true
  await ctx.setOffline(true)
  await page.reload()
  await ready(page)
  const fonts = await page.evaluate(async () => (await Promise.all(['Quicksand', 'Comfortaa'].map(f => document.fonts.load(`700 16px ${f}`)))).flat().length)
  check('it opens without a connection, fonts included', (await screen(page)).work === '00:30' && fonts >= 2, fonts)
  await tap(page, step('work', 1))
  await page.click('#btnPlay')
  await page.waitForTimeout(1200)
  check('the timer runs without a connection', (await screen(page)).phase === 'phase-prep' && (await screen(page)).work !== '00:10', await screen(page))
  await page.reload()
  check('and goes on after closing it', (await stored(page)).gymbro_state.running)
  await tap(page, '#btnReset')
  check('the change stays in this browser, waiting', (await stored(page)).gymbro_cfg.work === 35 && (await stored(page)).gymbro_cfg_sync.pending, await stored(page))

  site.down = false
  await ctx.setOffline(false)
  await page.reload()
  const doc = await inAccount(page, d => d.work === 35)
  check('with the connection back, it reaches the account', doc?.work === 35, doc)
  check('no page errors (offline)', errors.length === 0, errors)
  await ctx.close()

  const alone = await open({ account: false })
  await alone.page.goto(site.url)
  await ready(alone.page)
  await tap(alone.page, step('rest', 1))
  await alone.page.click('#btnPlay')
  await alone.page.click('#btnSkip')
  await alone.page.waitForTimeout(6000) // más que lo que espera la identidad antes de rendirse
  const s = await screen(alone.page)
  check('without an account the timer works the same', s.phase === 'phase-work' && s.play === '⏸ Pausa' && (await stored(alone.page)).gymbro_cfg.rest === 20, s)
  check('no page errors (no account)', alone.errors.length === 0, alone.errors)
  await alone.ctx.close()
}

/** Lo que se cambió en otro aparato: llega al abrir, y nunca en mitad de un entrenamiento. */
async function account () {
  site.version = 'dist'
  const { ctx, page, errors } = await open()
  await page.goto(site.url)
  await ready(page)
  await tap(page, step('work', 1))
  await inAccount(page, d => d.work === 35)
  const fromOther = (/** @type {object} */ doc) => askStore(page, 'appendMessage', { threadKey: 'gymbro.config', entry: { id: 'config', ts: Date.now(), doc } })
  await fromOther({ prep: 5, work: 60, rest: 40, rounds: 3 })
  await page.reload()
  await page.waitForFunction(() => document.getElementById('timeWork')?.textContent === '01:00', null, { timeout: 10000 }).catch(() => {})
  check('the times changed on another device arrive', (await screen(page)).work === '01:00' && (await screen(page)).rest === '00:40', await screen(page))

  await page.click('#btnPlay')
  await fromOther({ prep: 5, work: 90, rest: 40, rounds: 3 })
  await page.reload()
  await page.waitForFunction(() => /** @type {any} */ (document.querySelector('dotrino-topbar')).store?.profileId)
  await page.waitForTimeout(1500)
  check('not in the middle of a session', (await stored(page)).gymbro_cfg.work === 60 && (await screen(page)).play === '⏸ Pausa', await stored(page))
  await page.click('#btnReset')
  check('but as soon as it ends', (await screen(page)).work === '01:30' && (await stored(page)).gymbro_cfg.work === 90, await screen(page))

  await fromOther({ prep: 5, work: -4, rest: 'x', rounds: 3 })
  await page.reload()
  await page.waitForFunction(() => /** @type {any} */ (document.querySelector('dotrino-topbar')).store?.profileId)
  await page.waitForTimeout(1000)
  check('settings that make no sense are not applied', (await stored(page)).gymbro_cfg.work === 90, await stored(page))
  check('no page errors (account)', errors.length === 0, errors)
  await ctx.close()

  const doc = { prep: 1, work: 2, rest: 3, rounds: 4 }
  const mine = (/** @type {number} */ ts, pending = false) => ({ profile: 'a', ts, pending })
  /** @type {[string, Parameters<typeof decide>[0], ReturnType<typeof decide>][]} */
  const RULES = [
    ['nothing anywhere', { local: false, sync: null, remote: null, profile: 'a' }, 'keep'],
    ['only in the account', { local: false, sync: null, remote: { ts: 5, doc }, profile: 'a' }, 'apply'],
    ['old data wins the first time', { local: true, sync: null, remote: { ts: 5, doc }, profile: 'a' }, 'upload'],
    ['pending and newer', { local: true, sync: mine(9, true), remote: { ts: 5, doc }, profile: 'a' }, 'upload'],
    ['pending but older', { local: true, sync: mine(3, true), remote: { ts: 5, doc }, profile: 'a' }, 'apply'],
    ['pending with no account at the time', { local: true, sync: { profile: null, ts: 9, pending: true }, remote: null, profile: 'a' }, 'upload'],
    ['up to date', { local: true, sync: mine(5), remote: { ts: 5, doc }, profile: 'a' }, 'keep'],
    ['another account is never uploaded here', { local: true, sync: { profile: 'b', ts: 9, pending: true }, remote: null, profile: 'a' }, 'apply']
  ]
  for (const [name, input, want] of RULES) check(`rule: ${name}`, decide(input) === want, decide(input))
}

/**
 * Los topes de cada tiempo, por los dos lados, y lo que pasa con un valor guardado fuera de ellos:
 * igual que en la versión de antes.
 */
async function limits (/** @type {Lang} */ lang) {
  const KEYS = /** @type {(keyof typeof LIM)[]} */ (Object.keys(LIM))
  const clock = (/** @type {number} */ s) => [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':')
  const shown = (/** @type {keyof typeof LIM} */ k, /** @type {number} */ v) => k === 'rounds' ? String(v) : clock(Math.max(0, v))
  const where = { work: '#timeWork', rest: '#timeRest', prep: '[data-key="prep"] .val', rounds: '[data-key="rounds"] .val' }
  /** @param {'legacy' | 'dist'} version @param {object} [cfg] */
  const load = async (version, cfg) => {
    site.version = version
    const made = await open({ account: false, lang, serviceWorkers: 'block' })
    if (cfg) await made.ctx.addInitScript(c => { if (window === top) localStorage.setItem('gymbro_cfg', JSON.stringify(c)) }, cfg)
    await made.page.goto(site.url)
    await made.page.waitForTimeout(500)
    await tap(made.page, '#btnConfig')
    return made
  }
  /** Lo que se lee y lo guardado. @param {Page} page @param {keyof typeof LIM} k */
  const read = async (page, k) => ({ text: await page.textContent(where[k]), value: (await stored(page)).gymbro_cfg?.[k] })
  /** @param {Page} page @param {keyof typeof LIM} k @param {number} d @param {number} times */
  const press = (page, k, d, times) => page.evaluate(([sel, times]) => {
    const button = /** @type {HTMLElement} */ (document.querySelector(String(sel)))
    for (let i = 0; i < Number(times); i++) button.click()
  }, [step(k, d), times])

  const { ctx, page, errors } = await load('dist')
  for (const k of KEYS) {
    const l = LIM[k]
    const times = Math.ceil((l.max - l.min) / l.step) + 2 // de sobra: tiene que pararse solo
    for (const [name, d, want] of /** @type {const} */ ([['bottom', -1, l.min], ['top', 1, l.max], ['bottom again', -1, l.min]])) {
      await press(page, k, d, times)
      const got = await read(page, k)
      check(`${k} stops at the ${name} (${want}, ${lang})`, got.value === want && got.text === shown(k, want), got)
    }
  }
  check(`no page errors (limits ${lang})`, errors.length === 0, errors)
  await ctx.close()

  const OUT_OF_RANGE = {
    above: { prep: 500, work: 9999, rest: 5000, rounds: 500 },
    below: { prep: -20, work: 1, rest: -20, rounds: -3 }
  }
  for (const [side, cfg] of Object.entries(OUT_OF_RANGE)) {
    for (const d of [-1, 1]) {
      /** @param {'legacy' | 'dist'} version */
      const run = async version => {
        const made = await load(version, cfg)
        const trace = []
        for (const k of KEYS) {
          const before = await read(made.page, k)
          await press(made.page, k, d, 1)
          trace.push([k, before, await read(made.page, k)])
        }
        await made.ctx.close()
        return trace
      }
      const old = await run('legacy')
      const now = await run('dist')
      check(`a saved value ${side} the range is treated as before (${d < 0 ? '−' : '+'}, ${lang})`, same(old, now), { old, now })
    }
  }
}

/** El aviso de navegador antiguo: nada con uno al día; con uno viejo, qué falta y en su idioma. */
async function browsers () {
  site.version = 'dist'
  for (const lang of /** @type {const} */ (['es', 'en'])) {
    const now = await open({ lang, account: false, serviceWorkers: 'allow' })
    await now.page.goto(site.url)
    await ready(now.page)
    check(`an up-to-date browser shows no notice (${lang})`, !await now.page.isVisible('[data-testid="old-browser"]') && await now.page.textContent('[data-testid="old-browser"]') === '')
    await now.page.click('#btnConfig')
    const version = await now.page.textContent('[data-testid="version"]')
    check(`the version is at the foot of the settings (${lang})`, version === `${lang === 'es' ? 'Versión' : 'Version'} ${VERSION}`, version)
    await now.ctx.close()

    const old = await open({ lang, account: false, viewport: { width: 360, height: 760 } })
    await old.ctx.addInitScript(() => {
      Reflect.deleteProperty(window, 'AudioContext')
      Reflect.deleteProperty(window, 'webkitAudioContext')
      Reflect.deleteProperty(Navigator.prototype, 'wakeLock')
      Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
      Reflect.deleteProperty(Object, 'hasOwn')
    })
    await old.page.goto(site.url)
    const notice = old.page.locator('[data-testid="old-browser"]')
    const want = {
      es: 'Con este navegador no tienes: avisos sonoros, pantalla siempre encendida, uso sin conexión, tus tiempos guardados en tu cuenta. Actualízalo para usar GymBro completo.',
      en: 'This browser does not give you: sound alerts, a screen that stays on, offline use, your times saved to your account. Update it to get all of GymBro.'
    }
    check(`an old one says what is missing (${lang})`, await notice.isVisible() && await notice.textContent() === want[lang] && await notice.getAttribute('role') === 'status', await notice.textContent())
    await old.page.click('#btnPlay')
    await old.page.waitForTimeout(1200)
    check(`and the timer still runs (${lang})`, (await screen(old.page)).phase === 'phase-prep' && (await screen(old.page)).work !== '00:10', await screen(old.page))
    await old.page.screenshot({ path: path.join(OUT, `${lang}-360-old-browser.png`) })
    const other = lang === 'es' ? 'en' : 'es'
    if (await old.page.locator(`dotrino-topbar [data-lang="${other}"]`).count()) {
      await pickLang(old.page, other)
      check(`the notice changes language too (${lang} → ${other})`, await notice.textContent() === want[other], await notice.textContent())
    } else check(`the bar is there in an old browser (${lang})`, false, old.errors)
    await old.ctx.close()
  }
}

/** Lo que se publica. */
function files () {
  for (const f of ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'og.jpg', 'robots.txt', 'sitemap.xml']) {
    const a = readFile('legacy', f); const b = readFile('dist', f)
    check(`/${f} is the same file`, !!a && !!b && a.equals(b))
  }
  check('/sw.js is still there', !!readFile('dist', 'sw.js'))
  /** Lo que la página dice de sí misma en el <head>. @param {'legacy' | 'dist'} v */
  const head = v => [...String(readFile(v, 'index.html')).matchAll(/<(?:meta|title|link rel="canonical")[^>]*>(?:[^<]*<\/title>)?/g)]
    .map(m => m[0].replace(/\s*\/?>$/, '>')).filter(t => !t.includes('name="commit"')).sort().join('\n')
  check('same title, description, Open Graph and canonical', head('legacy') === head('dist'))
  /** @param {'legacy' | 'dist'} v */
  const block = v => String(readFile(v, 'index.html')).match(/<!--dotrino-prerender-->.*<!--\/dotrino-prerender-->/s)?.[0]
  check('same content without JavaScript', !!block('dist') && block('legacy') === block('dist'))
  check('the page loads nothing from a CDN', !/<(?:script|link)[^>]*(?:jsdelivr|unpkg)/.test(String(readFile('dist', 'index.html'))))
}

// Cada proceso tiene su servidor y su navegador: se pueden correr varias partes a la vez.
/** @type {Record<string, () => unknown>} */
const PARTS = { files, 'phone-es': () => phone('es'), 'phone-en': () => phone('en'), language, sessions, 'sleeping-timer': sleepingTimer, upgrade, offline, account, 'limits-es': () => limits('es'), 'limits-en': () => limits('en'), browsers }
mkdirSync(OUT, { recursive: true })
const wanted = process.argv.slice(2)
try {
  for (const name of wanted) if (!PARTS[name]) throw new Error(`unknown part: ${name} (${Object.keys(PARTS).join(', ')})`)
  for (const name of wanted.length ? wanted : Object.keys(PARTS)) await PARTS[name]()
} finally {
  await browser.close()
  site.close()
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed')
process.exitCode = failed ? 1 : 0
