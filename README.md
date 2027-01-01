# GymBro Timer

> **Parte del ecosistema [Dotrino](https://dotrino.com).** Dotrino es un ecosistema de aplicaciones centradas en la privacidad de los datos: tu información es tuya, y las decisiones sobre ella también — qué compartes, con quién, cuándo y por qué. Sin anuncios, sin cookies, sin rastreo de datos, sin vender tu identidad a nadie.

Timer por intervalos para el gimnasio: define tu **tiempo de entrenamiento** y tu **tiempo de descanso**, el número de rondas y una cuenta atrás de preparación. Avisos sonoros en los últimos 3 segundos y al cambiar de fase, vibración, pantalla siempre encendida (wake lock) y funcionamiento sin conexión (PWA instalable). Parte del ecosistema [Dotrino](https://dotrino.github.io/dotrino/).

Está en español y en inglés: el idioma se cambia en la barra, sin recargar, y se recuerda.

Tus tiempos y rondas se guardan en tu cuenta de Dotrino (`@dotrino/store`), con una copia en el navegador. El timer arranca de esa copia: funciona sin conexión y sin cuenta, y lo que cambies se sube cuando la cuenta se pueda abrir. Lo que llega de otro aparato no se aplica en mitad de un entrenamiento. La sesión en curso se queda solo en este navegador.

## Desarrollo

Vite sin framework. La forja construye y publica `dist/` con cada push a `main`.

| Archivo | Qué hace |
|---|---|
| `index.html` | La página y su metadata |
| `src/main.js` | Entrada: tema, estilos, componentes de Dotrino, idioma, cuenta y el «volver» |
| `src/app.js` | El timer: fases, sonidos, avisos y la sesión en curso (`gymbro_state`) |
| `src/config.js` | Los tiempos y rondas: la copia del navegador (`gymbro_cfg`, `gymbro_cfg_sync`) y la de la cuenta (hilo `gymbro.config`) |
| `src/i18n.js` | Todos los textos, en español e inglés |
| `src/compat.js` | La versión de la app (`@dotrino/compat`) y qué le falta a un navegador antiguo |
| `src/styles.css` | Los estilos |
| `public/` | Lo que se copia a la raíz: manifest, service worker, iconos, `og.jpg`, robots y sitemap |

El build escribe en `dist/sw.js` la lista de archivos con hash, para que la app funcione sin conexión desde la primera visita. Si cambias lo que guarda el service worker, sube el número de `CACHE` en `public/sw.js`.

```bash
npm ci
npm run dev
npm run type-check
npm run build
npm run test:e2e   # después del build; necesita el Chromium de Playwright
```

La prueba usa el Chromium de Playwright sin ventana y sin salir a la red: la identidad y el almacén son sus páginas de verdad, servidas desde `node_modules`. Comprueba los dos idiomas a ancho de teléfono, el cambio de idioma en marcha, el uso sin conexión y sin cuenta, los tiempos que llegan de otro aparato, los topes de cada tiempo (también con un valor guardado fuera de ellos), el aviso de navegador antiguo y que al volver de una suspensión el cronómetro se ponga al día por la hora real. También abre con la versión nueva los datos de la última versión sin build (commit `a58f53f`, leído del historial de git) y compara una sesión completa con ella.

Cada parte se puede correr sola: `npm run test:e2e -- upgrade offline`. Las capturas quedan en `test-results/`.

## Filosofía

El eje del ecosistema **[Dotrino](https://dotrino.com)** es el **autohosteo** y el **control sobre la propia información**: qué comparto, cómo lo comparto y cuándo lo comparto.

### Manifiesto

> **Tu información, en tu servidor, bajo tus reglas.**
> Dotrino nace de una idea simple: lo que es tuyo, se queda contigo. Tú decides **qué** compartes, **cómo** lo compartes y **cuándo** lo compartes. Sin intermediarios, sin nubes ajenas, sin letra pequeña.
>
> Cada aplicación del ecosistema Dotrino vive donde tú quieras: tu propio servidor, tu propia infraestructura. Tus datos no viajan a empresas que los monetizan. Tú eres el dueño y el administrador. Compartes solo lo que eliges, con quien eliges, durante el tiempo que eliges.

### Tres pilares

> - **Qué comparto:** solo la información que decido exponer, nada más.
> - **Cómo lo comparto:** con el formato, el acceso y las condiciones que yo defino.
> - **Cuándo lo comparto:** en el momento que quiero, y lo retiro cuando quiero.
>
> Todo sobre infraestructura que tú controlas. Eso es autohosteo. Eso es soberanía digital.

---
