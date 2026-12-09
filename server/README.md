# Servidor de avisos (Web Push)

Pequeño servicio Node que guarda los recordatorios de cada dispositivo y envía una notificación push a su hora, aunque la app esté cerrada. Es necesario en iPhone, donde además hay que instalar la app en la pantalla de inicio.

- Sin base de datos: guarda un archivo JSON en `DATA_DIR` y genera las claves VAPID la primera vez (`vapid.json`).
- Solo necesita la dependencia `web-push`. Requiere Node 18 o superior.

## Instalar en el VPS

```bash
curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/server/install.sh | sudo bash
```

El script clona el repo en `/opt/cookyecatnotes`, crea el usuario de sistema `cookyecat`, guarda los datos en `/var/lib/cookyecat-push` y deja el servicio `cookyecat-push` escuchando en `127.0.0.1:8787`. Para actualizar, vuelve a ejecutarlo. Con el despliegue automático configurado (ver el README principal) se actualiza solo en cada versión nueva.

### Sincronización cifrada

El mismo servicio guarda la sincronización entre dispositivos en `/var/lib/cookyecat-push/sync/`. Cada nota llega cifrada (AES-256-GCM) con una clave derivada del código secreto, que nunca sale de tus dispositivos: el servidor solo ve datos ilegibles. Las peticiones de subida se mantienen por debajo de 1 MB, el límite por defecto de nginx (`client_max_body_size`).

Después hay que enrutar `/notas-api/` desde el servidor web:

**nginx**: `install.sh` lo hace solo. A mano (idempotente, con copia y vuelta atrás si `nginx -t` falla):

```bash
curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/nginx-route.sh | sudo bash
```

Deja este bloque en `/etc/nginx/snippets/cookyecat-notas-api.conf` y lo incluye en el `server { }` de djl.com.es:

```nginx
location /notas-api/ {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 25m;
  proxy_read_timeout 120s;
  proxy_request_buffering off;
}
```

**Apache** (con `mod_proxy` y `mod_proxy_http`):

```apache
ProxyPass        /notas-api http://127.0.0.1:8787/notas-api
ProxyPassReverse /notas-api http://127.0.0.1:8787/notas-api
```

Comprobación: `curl https://djl.com.es/notas-api/health` debe responder `ok`.

## API

- `GET /notas-api/vapid-public-key`: clave pública VAPID (texto).
- `PUT /notas-api/reminders` con `{ subscription, reminders: [{ id, at, repeat, title, body }] }`: sustituye los recordatorios pendientes de ese dispositivo.
- `GET /notas-api/health`: `ok`.

Cada aviso se envía una sola vez por ocurrencia. Los repetitivos avanzan solos y los que llevan más de 12 horas vencidos se descartan sin avisar. Si un dispositivo se da de baja (404/410), se borra.

## Variables

| Variable | Por defecto |
| --- | --- |
| `PORT` | `8787` |
| `HOST` | `127.0.0.1` |
| `BASE_PATH` | `/notas-api` |
| `DATA_DIR` | `./data` |
| `VAPID_SUBJECT` | `mailto:admin@djl.com.es` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | se generan solas |
| `ALLOW_ORIGIN` | `https://djl.com.es` (solo si la API está en otro dominio) |

## Desarrollo

```bash
npm install
npm test
DATA_DIR=./data npm start
```

### Contraseña de la app

La contraseña única de la app vive en `/var/lib/cookyecat-push/auth.json`. El navegador nunca envía la contraseña: envía una clave derivada (PBKDF2), que aquí se guarda como hash scrypt. Tras 5 fallos seguidos hay que esperar 30 s, y la espera se dobla hasta un máximo de 15 min.

Si olvidas la contraseña, bórrala en el servidor y crea una nueva desde la app:

```
sudo rm /var/lib/cookyecat-push/auth.json && sudo systemctl restart cookyecat-push
```
