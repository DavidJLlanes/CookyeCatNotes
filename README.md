# CookyeCat Notes 🍪🐱

Notas, listas y recordatorios con un diseño cuidado al detalle: animaciones con física a 60 fps, sonidos de toque, vibración, modo claro y oscuro, colores, texto enriquecido y avisos por notificación. Funciona sin conexión y se instala como app en PC, Android e iPhone.

Producción: `https://djl.com.es/notas/` (carpeta del servidor `/var/www/djl.com.es/notas`).

## Funciones

- **Vistas**: Mosaico (estilo Keep, por defecto), Cuadrícula, Lista y Cronología (Hoy, Ayer, Esta semana, Anteriores).
- **Reordenar arrastrando**: con el ratón se arrastra sin más; en el móvil, mantén pulsada la nota. La tarjeta se inclina según la velocidad y las demás se recolocan con muelles.
- **Editor** que crece desde la tarjeta (animación FLIP). Título, texto enriquecido, casillas, listas, citas, código, resaltado, deshacer y rehacer.
- **Formato sin conflictos con la selección del móvil**: la barra de formato va fija sobre el teclado y nunca flota encima del texto. Sin selección, el estilo se activa para lo que escribas a continuación; con selección, se aplica a lo seleccionado. Los botones no quitan el foco, así que el teclado no se cierra.
- **12 colores** de nota con su versión clara y oscura.
- **Recordatorios** por fecha y hora, con repetición (diaria, semanal, mensual, anual), atajos rápidos, notificación del sistema con «Posponer 10 min» y «Hecho».
- **Etiquetas**, fijar, archivar, papelera (se vacía sola tras 7 días) y deshacer en cada acción.
- **Búsqueda** instantánea sin tener en cuenta acentos ni mayúsculas.
- **Copia de seguridad**: exportar e importar en JSON desde Ajustes.
- **Atajos**: `c` o `n` crea una nota, `/` busca y `Esc` cierra.

## Arquitectura

```
src/
  core/        Modelo de dominio puro (tipos, reglas de recordatorios). Sin React ni navegador.
  data/        Persistencia (IndexedDB con Dexie) tras la interfaz NotesRepository.
  i18n/        Todos los textos de la interfaz y el formato de fechas.
  ui/          Sistema de diseño: iconos y glifos, Icon3D, botones, Sheet, Toaster, muelles.
  features/
    board/     Motor de maquetación puro (masonry/grid/list) y celdas con arrastre.
    notes/     Store, selectores, tarjeta, vista y acciones con deshacer.
    editor/    Editor TipTap, barra de formato, selector de color.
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

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173/notas/
npm test           # pruebas unitarias (Vitest)
npm run build      # comprobación de tipos + build de producción en dist/
npm run icons      # regenera los iconos PNG desde src/ui/brand/cookie-cat.svg
```

## Despliegue

Cada versión se publica como release de GitHub con la web ya compilada (`cookyecatnotes-dist.tar.gz`). Para crear una nueva, sube la versión en `package.json` y crea la etiqueta: `git tag v1.0.1 && git push --tags`. El workflow compila, prueba y publica la release.

En el servidor, para instalar o actualizar a la última versión:

```bash
curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/deploy.sh | sudo bash
```

El script descarga la release, guarda una copia de la versión anterior junto a la carpeta (`notas.backup-FECHA`) e instala en `/var/www/djl.com.es/notas`. Admite `VERSION=v1.0.0` para fijar una versión, `TARGET=` para otra ruta y `OWNER=www-data:www-data` para el propietario.

Opcional: si en el futuro quieres despliegue automático, añade los secretos `DEPLOY_HOST`, `DEPLOY_USER` y `DEPLOY_SSH_KEY` y el workflow subirá `dist/` por rsync en cada push a `main`.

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

- Hace falta HTTPS para el service worker y las notificaciones.

## Recordatorios con la app cerrada (Web Push)

Mientras la app está abierta o en segundo plano, los avisos saltan a su hora exacta, y al volver a abrirla se ponen al día. Para recibirlos con la app totalmente cerrada (obligatorio en iPhone, donde además hay que instalarla en la pantalla de inicio), se activa un backend de push con `VITE_PUSH_API` en el build. El backend debe ofrecer:

- `GET {api}/vapid-public-key`: devuelve la clave pública VAPID en texto plano.
- `PUT {api}/reminders` con `{ subscription, reminders: [{ id, at, repeat, title, body }] }`: guarda los recordatorios del dispositivo y envía un push `{ id, title, body }` cuando llega cada `at`.

El cliente (`features/reminders/pushSync.ts`) y el service worker ya están preparados.
