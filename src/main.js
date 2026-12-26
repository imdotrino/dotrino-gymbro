// Entrada de Vite: tema, estilos, componentes del ecosistema y la app.
import '@dotrino/theme/theme.css';
import './styles.css';
import '@dotrino/topbar';
import '@dotrino/install';
import { attachConfig, renderTexts } from './app.js';
import { createBackNav } from '@dotrino/nav';
import { Identity } from '@dotrino/identity';
import { Store } from '@dotrino/store';
import { getLang, setLang } from './i18n.js';

const topbar = document.querySelector('dotrino-topbar');
const modal = document.getElementById('modalConfig');
const btnConfig = document.getElementById('btnConfig');
if (!topbar || !modal || !btnConfig) throw new Error('gymbro: missing topbar, #modalConfig or #btnConfig');

// Idioma: lo elige y lo guarda la barra. El botón de instalar va aparte y hay que decírselo.
const install = document.querySelector('dotrino-install');
install?.setAttribute('lang', getLang());
topbar.addEventListener('dotrino-lang', e => {
  setLang(e.detail.lang);
  install?.setAttribute('lang', getLang());
  renderTexts();
});

// En el teléfono los ajustes van en la segunda fila de la barra: con el ES/EN no caben en la primera.
const narrow = matchMedia('(max-width: 600px)');
const placeConfig = () => { btnConfig.slot = narrow.matches ? '' : 'trailing'; };
narrow.addEventListener('change', placeConfig);
placeConfig();

// Navegación "volver" unificada del ecosistema: chevron del header + botón físico de Android /
// gesto de iOS / atrás del navegador → cierra el modal de config; si no hay nada → dotrino.com.
const nav = createBackNav();
/** @type {ReturnType<typeof nav.open> | null} */
let handle = null;
const sync = () => {
  const open = modal.classList.contains('open');
  if (open && !handle) handle = nav.open(() => modal.classList.remove('open'));
  else if (!open && handle) { const h = handle; handle = null; h.close(); }
};
new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['class'] });
sync();

// La identidad (§6.1) y el almacén (§4) llegan después: el timer ya funciona y no los espera. Sin
// conexión no abren, y los tiempos quedan en este navegador hasta la próxima vez.
async function openAccount() {
  // `promptUnlock: false`: una cuenta con contraseña no tapa el timer para pedirla.
  const identity = await Identity.connect({ promptUnlock: false });
  if (topbar) topbar.identity = identity;
  const store = await Store.connect({ identity, adoptCommon: ['gymbro.'] });
  if (topbar) topbar.store = store;
  await attachConfig(store);
}
openAccount().catch(e => console.error('[gymbro] account not available, the settings stay in this browser:', e));
