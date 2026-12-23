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
  # Imprescindible: sin la IP real, todos los visitantes parecen 127.0.0.1 y
  # cinco contraseñas erróneas de cualquiera bloquean a todos tus dispositivos.
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 25m;
  proxy_read_timeout 120s;
  proxy_request_buffering off;
  add_header Cache-Control "no-store" always;
  # Sin registro: cada URL lleva el id del espacio de sincronización.
  access_log off;
}
```

**Apache** (con `mod_proxy` y `mod_proxy_http`):

```apache
ProxyPass        /notas-api http://127.0.0.1:8787/notas-api
ProxyPassReverse /notas-api http://127.0.0.1:8787/notas-api
# IP real del visitante (necesita mod_headers); sin ella el límite de intentos de contraseña es común a todos.
RequestHeader set X-Real-IP "%{REMOTE_ADDR}s"
```

Comprobación: `curl https://djl.com.es/notas-api/health` debe responder `ok`.

## API

- `GET /notas-api/vapid-public-key`: clave pública VAPID (texto).
- `PUT /notas-api/reminders` con `{ subscription, reminders: [{ id, at, repeat }], authKey? }`: sustituye los recordatorios pendientes de ese dispositivo. El servidor no guarda el texto de las notas: el service worker lo lee del propio dispositivo al llegar el aviso. Dar de alta un dispositivo nuevo pide la contraseña (si hay).
- `POST /notas-api/sync/:space` con `{ items, token, authKey? }`: sube cambios cifrados. Desde 1.21 cada espacio tiene un token de escritura derivado del código de sincronización; sin él no se puede escribir (ni borrar) aunque se conozca el id. Responde `{ seq, rejected, invalid }`: las claves de `rejected` ya tenían una versión más nueva y el cliente las vuelve a fusionar y subir.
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

La contraseña única de la app vive en `/var/lib/cookyecat-push/auth.json`. El navegador nunca envía la contraseña: envía una clave derivada (PBKDF2), que aquí se guarda como hash scrypt. Tras 5 fallos desde la misma IP, esa IP espera 30 s, y la espera se dobla hasta un máximo de 15 min (las demás IPs, como tus dispositivos, siguen entrando). Si se acumulan 50 fallos entre todas las IPs, se aplica la misma espera a todo el mundo.

### Límites de seguridad

- Avisos: solo se aceptan suscripciones de los servicios push de los navegadores (Google FCM, Mozilla, Apple, Windows), así nadie puede usar el VPS para hacer peticiones a otras direcciones. Como mucho 200 dispositivos.
- Sincronización: como mucho 10 espacios, 300 M caracteres por espacio y 500 M en total (lo que cabe en memoria y en un archivo).
- El servicio corre como `cookyecat`, sin privilegios, y solo puede escribir en `/var/lib/cookyecat-push` (`scripts/vps/cookyecat-push-hardening.conf`).

Si olvidas la contraseña, bórrala en el servidor y crea una nueva desde la app:

```
sudo rm /var/lib/cookyecat-push/auth.json && sudo systemctl restart cookyecat-push
```

## Copias de seguridad

- **Una sola copia, que se renueva cada día**: el propio servicio (sin cron) copia `auth.json`, `devices.json`, `vapid.json` y `sync/*.json`, comprimidos (`.gz`), a `/var/backups/cookyecat-push/AAAA-MM-DD/` al arrancar y antes del primer cambio de cada día, y borra la del día anterior. Si ningún archivo cambió, la copia nueva no ocupa espacio extra (enlaces duros). Si esa carpeta no se puede escribir, usa `/var/lib/cookyecat-push/backups/`. No hay más copias: ni de la web, ni de nginx, ni antes de actualizar.
- **Recuperar notas borradas**: desde la app, Ajustes › Datos › «Recuperar notas borradas» (solo las borradas desde la última copia; añade lo que falta, no borra nada).
- **Recuperar el servidor entero** (p. ej. si se borró `/var/lib/cookyecat-push`):
  ```bash
  sudo systemctl stop cookyecat-push
  D=/var/backups/cookyecat-push/$(ls /var/backups/cookyecat-push | tail -1)
  sudo mkdir -p /var/lib/cookyecat-push/sync
  for f in $(cd "$D" && find . -name '*.gz'); do sudo sh -c "gunzip -c '$D/$f' > '/var/lib/cookyecat-push/${f%.gz}'"; done
  sudo chown -R cookyecat:cookyecat /var/lib/cookyecat-push && sudo systemctl start cookyecat-push
  ```
  La copia está cifrada de extremo a extremo igual que los datos: el servidor no puede leer las notas.
