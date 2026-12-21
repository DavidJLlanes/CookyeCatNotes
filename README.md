# CookyeCat Notes 🍪🐱

Notas, agenda, lista de la compra y recordatorios con un diseño cuidado al detalle: animaciones con física a 60 fps, sonidos de toque, vibración, modo claro y oscuro, texto enriquecido, avisos por notificación y sincronización cifrada entre dispositivos. Funciona sin conexión y se instala como app en PC, Android e iPhone.

## Capturas

Agenda en escritorio, con el cuaderno abierto en mes y día:

![Agenda en escritorio](docs/capturas/agenda-escritorio.png)

Notas en el muro, en escritorio:

![Notas en escritorio](docs/capturas/notas-escritorio.png)

Lista de la compra en modo oscuro:

![Lista de la compra en escritorio, modo oscuro](docs/capturas/compra-escritorio-oscuro.png)

En móvil, el día de la agenda (modo oscuro) y los productos de la compra:

<p align="center">
  <img src="docs/capturas/agenda-movil-dia-oscuro.png" alt="Día de la agenda en móvil, modo oscuro" width="300">
  &nbsp;
  <img src="docs/capturas/compra-movil-productos.png" alt="Productos de la lista de la compra en móvil" width="300">
</p>

## Funciones

- **Vistas**: Mosaico (estilo Keep, por defecto), Cuadrícula, Lista y Cronología (Hoy, Ayer, Esta semana, Anteriores).
- **Reordenar arrastrando**: con el ratón se arrastra sin más; en el móvil, mantén pulsada la nota. La tarjeta se inclina según la velocidad y las demás se recolocan con muelles.
- **Editor** que crece desde la tarjeta (animación FLIP). Título, texto enriquecido, casillas, listas, citas, código, resaltado, deshacer y rehacer.
- **Formato sin conflictos con la selección del móvil**: la barra de formato va fija sobre el teclado y nunca flota encima del texto. Sin selección, el estilo se activa para lo que escribas a continuación; con selección, se aplica a lo seleccionado. Los botones no quitan el foco, así que el teclado no se cierra.
- **12 colores** de nota con su versión clara y oscura.
- **Recordatorios** por fecha y hora, con repetición cada N días, semanas, meses o años, atajos rápidos, notificación del sistema con «Posponer 10 min» y «Hecho».
- **Etiquetas**, fijar, archivar, papelera (se vacía sola tras 7 días) y deshacer en cada acción.
- **Búsqueda** instantánea sin tener en cuenta acentos ni mayúsculas.
- **Versiones anteriores** de cada nota, solo en el dispositivo: se guarda una al volver a editar tras 10 minutos de pausa y antes de juntar cambios de otro dispositivo (hasta 50 por nota, 90 días). Se restauran desde Más opciones y la restauración se puede deshacer.
- **Sin conexión**: un aviso discreto dice que estás sin red (o que no se llega al servidor) y cuántos cambios quedan por subir.
- **Copia de seguridad**: exportar e importar en JSON desde Ajustes.
- **Atajos**: `c` o `n` crea una nota, `/` busca, `Ctrl+K` (`⌘K` en Mac) abre la paleta de comandos y `Esc` cierra.
- **Agenda**: un cuaderno de anillas con vista de mes o de día (una o dos hojas según la pantalla). Cada día es una nota con su fecha; las actividades tienen estado (por hacer, en curso, hecho), hora, rutinas repetibles y se pueden aplazar o arrastrar a otro día. Una nota se puede enviar a la agenda y al revés.
- **Lista de la compra**: una lista pendiente y otra de productos permanentes. Lo que se marca sale de Pendiente y queda en Productos; un producto se vuelve a añadir con un toque. Acepta cantidades («leche x2», «3 tomates»).
- **Sincronización cifrada** entre dispositivos: el servidor solo guarda registros cifrados.
- **El tiempo junto al saludo**: temperatura y estado del cielo a la derecha de «Buenas tardes». En Ajustes › El tiempo se elige una ciudad (sugerencias al escribir: «Le» → León, Lérida, Lepe…) o la ubicación del dispositivo. Datos de [Open-Meteo](https://open-meteo.com) y nombres de lugares de [Photon](https://photon.komoot.io) (OpenStreetMap), sin claves ni cuentas; se actualiza cada 20 minutos como mucho.

## Novedades

Versión actual: **1.27.1**. El historial completo está en las [releases](https://github.com/DavidJLlanes/cookyecatnotes/releases).

- **1.27**: avisos con hora en la agenda: al añadir una actividad con hora (o desde su menú) eliges la campanita (a la hora, 5, 15 o 30 min antes, 1 hora antes o el día antes) y te llega una notificación, también con la app cerrada gracias al servidor de avisos. Funciona en las rutinas, no avisa de lo ya hecho y la notificación trae «Hecho» para tacharla sin abrir la app.
- **1.26**: pasar las hojas de la agenda como papel de verdad: la hoja se dobla desde la esquina con su sombra y su reverso, sigue al dedo (o al ratón desde el borde, con la esquina que se levanta al acercarse) y se queda donde la dejes si no pasa de la mitad; con dos hojas, la derecha cae sobre la izquierda. La hoja del día tiene su propio scroll dentro del marco cuando hay muchas tareas.
- **1.25**: iconos nuevos del menú (notas, recordatorios, agenda, compra, editar etiquetas, archivo, papelera y ajustes) pintados en latón y cuero, con fondo transparente y bordes redondeados, en AVIF (con WebP de reserva) a 1x, 2x y 3x: unos 1–2 KB cada uno.
- **1.24.1**: el despliegue de 1.24.0 se paraba sin decir nada al instalar el vigilante por primera vez; arreglado, y ahora un fallo de la actualización dice en qué línea se paró.
- **1.24**: historial de versiones de cada nota (Más opciones → Versiones anteriores, con restaurar y deshacer), paleta de comandos con `Ctrl+K`, aviso «Sin conexión» con los cambios pendientes de subir, arreglos de accesibilidad (campo de texto con nombre, tarjetas sin botones anidados, foco atrapado en los diálogos), prueba de humo con navegador y axe en el CI, y vigilante del VPS que avisa si el servidor, la copia diaria, el disco o la web fallan.
- **1.23.1**: más fluida y sin saltos: el cuaderno no se mueve ni cambia de tamaño al pasar de Agenda a Compra, el buscador del móvil mantiene su ancho en todas las secciones, la tapa del cuaderno no vuelve a abrirse si cambias de sección a mitad, la app no se desplaza de lado al aparecer o desaparecer la barra de desplazamiento y cada sección empieza arriba sin deslizarse.
- **1.23**: recordatorios cada N días, semanas, meses o años. Acabado premium: barra superior según la sección, Agenda y Compra en la barra del móvil, la primera línea hace de título en el editor, formato solo al escribir, arranque más ligero, cuaderno a la luz de una lámpara en modo oscuro, iconos en tonos de pastelería y la agenda pasa a la compra sin cerrar el cuaderno.
- **1.20**: el cuaderno como hogar de la app: separadores de sección, pasar página, apertura de la tapa, luz de escritorio y grabados en las hojas vacías.
- **1.19**: lista de la compra con pendiente y productos, y sincronización.
- **1.18**: acabado premium: el día crece desde su casilla, tachado a tinta y sonidos de papel.
- **1.17**: selectores de hora, repetición y fecha con el mismo papel de la agenda, y la barra inferior se aparta al escribir en el móvil.

### Historial 1.6

- Muro Keep con tipografía Geist, superficies limpias, acento cobalto y títulos derivados de la primera línea.
- Casillas interactivas desde las tarjetas, filtros combinados por tipo, etiqueta y texto, orden reciente o manual, y acceso directo a los fragmentos resaltados.
- Dock móvil para texto, listas, fotos, cámara y voz; una, dos o tres columnas mediante el selector o un pellizco.
- Pilas con nombre y portada que conservan las notas independientes. Mantener pulsado selecciona; mantener y desplazar arrastra. Soltar una tarjeta sobre otra crea una pila.
- Selección múltiple para etiquetar, fijar, archivar, restaurar, enviar a la papelera y exportar.
- Fotos con pie y trazos a mano alzada, audio con onda y transcripción local en español mediante Whisper Tiny. El modelo se descarga al solicitar la primera transcripción y después se conserva en la caché del navegador; no se envía la grabación a un servicio de transcripción.
- Editor lateral en escritorio y tableta; apertura con fundido cuando se solicita movimiento reducido.
- Composiciones con orden editable, portada fotográfica si la primera nota contiene una imagen, PNG por página y PDF multipágina.
- Copias JSON v2 con archivos, importación de copias v1 y sincronización cifrada de archivos por bloques. Las notas duplicadas reciben sus propios archivos para poder borrarse de forma independiente.

### Servidor de sincronización anterior a 1.6

La web y el servicio de sincronización deben actualizarse juntos. El servicio anterior no acepta los nuevos registros de archivos `m:`. Actualiza el código del servicio existente, instala sus dependencias y reinícialo según `server/README.md` antes de desplegar la web. El formato de notas anterior sigue siendo compatible; los clientes antiguos omiten los archivos hasta actualizarse.

Las pruebas de interfaz se realizan en Chromium con tamaños de móvil, tableta y escritorio. Los permisos de cámara/micrófono y el comportamiento del Apple Pencil requieren comprobación en el dispositivo real.

## Arquitectura

```
src/
  core/        Modelo de dominio puro (tipos, reglas de recordatorios). Sin React ni navegador.
  data/        Persistencia (IndexedDB con Dexie) tras la interfaz NotesRepository.
  i18n/        Todos los textos de la interfaz y el formato de fechas.
  ui/          Sistema de diseño: iconos y glifos, Icon3D, botones, Sheet (también en papel), Toaster, muelles y texturas (textures/).
  features/
    board/     Motor de maquetación puro (masonry/grid/list), estimación de alturas y celdas con arrastre.
    notes/     Store, selectores, búsqueda (search/), tarjeta, vista y acciones con deshacer.
    editor/    Editor TipTap, barra de formato, selector de color y transición tarjeta ↔ editor (transition.ts).
    notebook/  Cuaderno compartido: tapa de piel, hojas, anillas, adornos, grabados, pestañas de índice y de sección, tarjeta emergente.
    agenda/    Libreta (mes/día, 1 o 2 hojas), actividades con estados, horario, rutinas y paso de notas a la agenda.
    shopping/  Lista de la compra: pendiente y productos, con su propia hoja desplazable.
    reminders/ Planificador, permisos, notificaciones y puente Web Push.
    labels/    Selector y editor de etiquetas.
    settings/  Preferencias persistidas y diálogo de ajustes.
    theme/     Tema claro/oscuro con transición circular.
    sound/     Sonidos sintetizados con Web Audio y vibración.
    shell/     Barra superior, menú lateral, botón flotante, estado de la UI.
  app/         Composición y ciclo de vida (conexión a datos, enlaces profundos, SW).
  sw.ts        Service worker: caché offline, push y clics en notificaciones.
```

Reglas para que no haga falta refactorizar:

- Las dependencias van en un solo sentido: `core` ← `data` ← `features` ← `app`. `core` no importa nada de la app.
- Los componentes nunca tocan IndexedDB: llaman al store, y el store a `NotesRepository`. Para sincronizar con un servidor basta con añadir otra implementación del repositorio.
- Los textos solo viven en `i18n/`. Para traducir, se añade otro archivo con el tipo `Messages`.
- El aspecto solo sale de los tokens CSS (`styles/tokens.css`). Todo el movimiento usa los muelles de `ui/motion.ts`.
- El esquema de la base de datos está versionado (`data/db.ts`). Cada cambio se hace con una versión nueva y su migración.

## Tecnología

React 19 y TypeScript con Vite. Estado con Zustand (persistido), base de datos local con Dexie sobre IndexedDB, editor TipTap, animaciones con `motion`, service worker con Workbox y pruebas con Vitest.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173/notas/
npm test           # pruebas unitarias (Vitest)
npm run build      # comprobación de tipos + build de producción en dist/
npm run icons      # regenera mascota, logo (AVIF/WebP), favicon, iconos PWA y pantallas de arranque de iOS desde scripts/art/cat.webp
npm run perf       # presupuesto de rendimiento con miles de notas (ver «Rendimiento»)
npm run e2e        # prueba de humo en Chrome con axe (necesita `npx vite preview --port 4173` en marcha)
```

El CI pasa `npm run e2e` en cada push y PR con el Chrome del runner: carga, guardado tras recargar, historial de versiones, paleta, aviso sin conexión y un análisis de accesibilidad (axe) del muro, la agenda, la compra, los ajustes y el editor en escritorio y móvil. Un problema grave o crítico de axe hace fallar el CI.

## Agenda

Aspecto: agenda de anillas con tapa de piel cosida y broche, hojas envejecidas con marco y adornos, taco de hojas visible y seis anillas doradas sobre barra (`Notebook.tsx`, `Rings.tsx`). Las texturas de piel y papel son dos imágenes pequeñas y repetibles en `src/ui/textures/` (`leather.webp` y `paper.webp`). La hora, la repetición y el día se eligen con selectores propios sobre el mismo papel (`features/agenda/pickers/`), nunca con los del sistema. En móvil, la barra inferior se aparta mientras se escribe para no subir con el teclado (`shell/useTyping.ts`).

La agenda es una sección más del menú. Cada día es una **nota normal** con id estable `agenda-AAAA-MM-DD` (`Note.agenda` en `core/note.ts`), así que usa el mismo editor, etiquetas, color y sincronización, y aparece en Notas con la fecha. Solo se crea al escribir algo, y las actividades se fusionan una a una entre dispositivos (`noteMerge.ts`). Las rutinas son notas ocultas con `agenda.routine`; cada día muestra las que le tocan y se guardan en él al cambiarlas. La lógica de fechas, rutinas y estados es pura y vive en `core/agenda.ts`. Al pulsar un día se abre su hoja; en móvil, el + de la barra inferior añade a la agenda sin salir del mes.

Rendimiento de la agenda: el índice de días se actualiza solo con las notas que cambian (`useAgenda.ts`), escribir en una hoja no vuelve a renderizar la vista, el papel, las anillas y las líneas están en capas propias que no se repintan al escribir, y el paso de páginas solo anima `transform` y `opacity` sin medir el layout (mide el cuaderno una vez al empezar a pasar la hoja). `npm run perf` incluye escenarios de agenda. No hizo falta migrar la base de datos: `agenda` es un campo opcional más de la nota.

## Lista de la compra

Sección propia con el mismo cuaderno (`features/shopping/`, lógica pura en `core/shopping.ts`). Cada producto es una nota oculta con id estable a partir de su nombre (`shop-leche`), así que se sincroniza cifrado y dos dispositivos que añaden lo mismo coinciden en un solo producto.

- **Pendiente**: lo que hay que comprar, en el orden en que se escribió. Al marcarlo sale de la lista con un tachado a tinta y se guarda en Productos.
- **Productos**: la lista permanente, alfabética y por letras. Al marcar uno pasa a Pendiente y sigue en Productos; volver a tocarlo lo quita de Pendiente.
- La cantidad se escribe con el nombre: «leche x2», «3 tomates», «arroz 1 kg».
- La hoja tiene su propio scroll; la app no se desplaza. Las pestañas Pendiente y Productos van arriba, en escritorio y en móvil, para que la hoja conserve todo el ancho. El borde derecho queda para las secciones (`notebook/SectionTabs.tsx`).

Para añadir otra sección: su tipo en `Section` (`features/notes/selectors.ts`), su entrada en `navigation.ts` y el menú, y una línea en `app/SectionView.tsx`.

## Acabado del cuaderno

- **Separadores de sección**: en pantallas anchas, Agenda, Compra, Avisos y Notas son pestañas en el borde derecho del cuaderno (`notebook/SectionTabs.tsx`).
- **Pasar página** (`agenda/PageCurl.tsx`): la hoja se dobla por una línea que sigue a la esquina o al dedo; lo doblado muestra el reverso y proyecta sombra sobre la hoja de debajo. Solo se animan transformaciones: al pulsar, todo el recorrido va al compositor como fotogramas clave; al arrastrar, cada movimiento escribe unas pocas transformaciones. Con «reducir animaciones» la hoja cambia sin doblarse.
- **Primera apertura**: la primera vez en cada dispositivo, el broche cede y la tapa se abre (no se repite, y no ocurre con animaciones reducidas).
- **Escritorio**: luz cálida de lámpara alrededor del cuaderno y su sombra sobre la mesa; las anillas reciben un brillo al aparecer.
- **Grabados** para las hojas vacías (`notebook/Engravings.tsx`) y **ajustes impresos** en papel (`<Sheet paper>`).
- **Escala tipográfica** común en `styles/tokens.css`: `--type-title`, `--type-kicker`, `--type-margin` y sus espaciados.

## Rendimiento

La app está pensada para mantener 60 fps con bibliotecas de miles de notas. Las reglas que lo hacen posible, para no romperlas sin querer:

- **Una nota que no cambia conserva su objeto.** El repositorio (`data/repository.ts`) solo lee de IndexedDB las notas cuyo `updatedAt` cambió y devuelve el mismo objeto para el resto; el store lo respeta. Así un guardado cuesta lo que cambió, no el tamaño de la biblioteca, y `NoteCard`/`BoardSlot` se saltan las tarjetas intactas por referencia.
- **Mientras hay una nota abierta, el muro no se recalcula** (`features/notes/useWallNotes.ts`): está tapado por el editor, y se pone al día de una vez al empezar a cerrar.
- **Abrir y cerrar la nota solo usa `transform` y `opacity` con la Web Animations API** (`features/editor/transition.ts`), que el navegador ejecuta en el hilo del compositor. El hilo principal puede estar guardando o montando el editor sin que se pierda un fotograma.
- **Las salidas de tarjeta (papelera, archivo, fusión, swipe) se reproducen en una copia fantasma** fuera de la lista viva, así que el scroll no paga nada por ellas.
- **La búsqueda** pliega el texto de cada nota una sola vez (`features/notes/search/`) y se aplaza mientras se escribe.
- **Las alturas sin medir se estiman** (`features/board/heights.ts`) para que la primera medición apenas mueva nada.
- **Capas**: la altura de cada superficie sale de la escala `--z-*` de `styles/tokens.css`. No hay `z-index` sueltos.

Para comprobarlo con una biblioteca grande (Chrome real, CPU ralentizada como un móvil medio):

```bash
npm run build && npx vite preview --port 4173 &
NODE_PATH=<ruta a playwright-core> NOTES=3000 THROTTLE=4 npm run perf
PROFILE=type npm run perf   # dónde gasta el hilo principal un escenario (scroll, search, open, type, close)
```

Imprime fotogramas lentos y milisegundos de hilo bloqueado por escenario (scroll, búsqueda, abrir, escribir, cerrar). Con 3.000 notas y la CPU a 4x, la versión 1.10 bloqueaba el hilo 3.300 ms al escribir y la 1.11 unos 100 ms.

## Despliegue

Cada versión se publica como release de GitHub con la web ya compilada (`cookyecatnotes-dist.tar.gz`). Para publicar una nueva, sube la versión en `package.json` y haz push a `main`: el workflow compila, prueba y crea la release `vX.Y.Z` automáticamente.

### Automático (recomendado)

Con la actualización automática activada, el VPS instala solo cada release nueva sin cron, sin sondeos y sin nada que configurar en GitHub. Al abrir la app (con la sesión de la contraseña), esta pide al servidor de sincronización `POST /notas-api/update`. Ese servicio no tiene permisos: solo toca `/var/lib/cookyecat-push/update-request`. Una unidad `.path` de systemd, dormida hasta que ese archivo cambia, ejecuta entonces una vez `/usr/local/sbin/cookyecat-update --auto`, que mira cuál es la última release y, solo si es nueva, actualiza primero el servidor de sincronización (solo si cambió `server/`, y vuelve atrás si no arranca) y después la web. La petición no lleva datos: lo máximo que se puede provocar es instalar la última versión oficial, y el servidor la acepta como mucho cada 10 minutos. Si una versión falla 3 veces deja de intentarlo hasta que lo lances a mano. Los navegadores con la app abierta cargan la web nueva solos al volver a la app.

Activarlo, una sola vez, en el VPS (necesita el servidor de sincronización ya instalado):

```bash
curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/install-autoupdate.sh | sudo bash
```

- Registro: `sudo tail -n 40 /var/log/cookyecat-update.log`
- Forzar ahora: `sudo cookyecat-update` (o `sudo cookyecat-update v1.6.2` para una versión concreta)
- Desactivar: `sudo systemctl disable --now cookyecat-update.path`

Las 5 copias más recientes de la web anterior quedan en `/var/backups/cookyecatnotes/`.

### Vigilante del VPS

Cada actualización instala `/usr/local/sbin/cookyecat-health` y un temporizador de systemd que lo ejecuta cada 15 minutos (tarda menos de un segundo y no deja nada en marcha). Comprueba que el servidor de sincronización responde, que la copia diaria se sigue haciendo, que queda disco y que la web está instalada. Avisa solo al fallar, cada 6 h mientras siga fallando y cuando se arregla.

Para recibir los avisos en el móvil, instala la app [ntfy](https://ntfy.sh), suscríbete a un tema con un nombre largo y difícil de adivinar y añádelo a `/etc/cookyecatnotes.conf`:

```bash
HEALTH_NOTIFY=https://ntfy.sh/un-tema-largo-y-dificil-de-adivinar
HEALTH_URL=https://tu-dominio/notas/     # opcional: comprueba también la web desde fuera y el certificado
```

Los avisos no llevan notas, ids ni rutas, solo qué falla. Sin `HEALTH_NOTIFY` el resultado queda en `journalctl -u cookyecat-health`.

- Comprobar ahora: `sudo cookyecat-health`
- Aviso de prueba: `sudo cookyecat-health --test`
- Desactivar: `sudo systemctl disable --now cookyecat-health.timer`

### A mano

En el servidor, para instalar o actualizar a la última versión :

```bash
curl -fSL -o /tmp/deploy.sh https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/deploy.sh && sudo bash /tmp/deploy.sh
```

Desde la 1.7.5 hace lo mismo que la actualización automática: actualiza primero el servidor de sincronización (si está instalado; vuelve atrás si no arranca) y después la web en la carpeta de destino. Las copias de la web anterior se guardan en `/var/backups/cookyecatnotes/` (las de versiones antiguas, `notas.backup-FECHA`, estaban dentro de la carpeta pública y se mueven allí). Admite `VERSION=v1.0.0` para fijar una versión y `TARGET=` para otra ruta. La ruta de la web no está en el repositorio: el VPS la guarda una vez en `/etc/cookyecatnotes.conf` con la línea `WEB_DIR=/ruta/de/la/web`, y la usan también la actualización automática y este script. Sin `git` en el VPS solo actualiza la web.

Servidor:

- Apache: `dist/.htaccess` ya define las cabeceras de caché.
- nginx:

  ```nginx
  location /notas/ {
    try_files $uri $uri/ /notas/index.html;
    location ~* (sw\.js|index\.html|manifest\.webmanifest)$ { add_header Cache-Control "no-cache"; }
    location /notas/assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
  }
  ```

- Hace falta HTTPS para el service worker y las notificaciones. Añade también `add_header Strict-Transport-Security "max-age=31536000" always;` para que el navegador no vuelva a abrirla nunca por HTTP.
- Seguridad: la página lleva su propia Content-Security-Policy en `index.html`, pero una `<meta>` no se aplica a los workers ni puede impedir que la app se meta en un iframe. La actualización deja en el VPS `/etc/nginx/snippets/cookyecat-notas-web.conf` con la CSP como cabecera, HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`. Para usarlo, añade `include snippets/cookyecat-notas-web.conf;` dentro de `location /notas/` y de cada `location` anidado que tenga su propio `add_header` (en nginx, un `add_header` de un `location` anula los del nivel superior), y luego `sudo nginx -t && sudo systemctl reload nginx`.
- Recomendado: un subdominio solo para la app (por ejemplo `notas.djl.com.es`, compilando con `APP_BASE=/`). El navegador separa los datos por dominio, no por carpeta: con la app en `/notas/`, cualquier otra web de `djl.com.es` comparte su `localStorage` (la sesión) y su IndexedDB (las notas), así que un fallo en otra app del dominio llega a las notas. Para mudarse, comprueba que todos los dispositivos están sincronizados, abre el subdominio e inicia sesión con la contraseña: el código de sincronización viene con ella y las notas bajan solas.
- Procedencia de la web (opcional): cada release publica una atestación firmada del paquete. Con `gh` instalado y con sesión en el VPS, añade `VERIFY_ATTESTATION=1` a `/etc/cookyecatnotes.conf` y la actualización se negará a instalar un paquete que no haya construido el CI de este repositorio.
- En GitHub conviene: autenticación en dos pasos con llave física y una regla (Settings → Rules → Rulesets) que solo te deje a ti crear etiquetas `v*` y que impida moverlas o borrarlas, porque el VPS instala como root lo que diga la última etiqueta.

## Recordatorios con la app cerrada (Web Push)

Mientras la app está abierta o en segundo plano, los avisos saltan a su hora exacta, y al volver a abrirla se ponen al día. Para recibirlos con la app totalmente cerrada (obligatorio en iPhone, donde además hay que instalarla en la pantalla de inicio), está el servidor de `server/`: un servicio Node que se instala con un solo comando y escucha en `/notas-api`. Las instrucciones están en [server/README.md](server/README.md).

La build de producción (CI) se compila con `VITE_PUSH_API=/notas-api`. Si el servidor aún no está instalado, la app sigue funcionando con los avisos locales.
