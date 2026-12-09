#!/usr/bin/env bash
# Instala o actualiza el servidor de avisos (Web Push) de CookyeCat Notes como servicio systemd.
# Uso (en el VPS):
#   curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/server/install.sh | sudo bash
# Variables opcionales: PORT=8787 VAPID_SUBJECT=mailto:tu@correo BRANCH=main
set -euo pipefail

REPO_URL="https://github.com/DavidJLlanes/CookyeCatNotes.git"
BRANCH="${BRANCH:-main}"
APP_DIR="/opt/cookyecatnotes"
DATA_DIR="/var/lib/cookyecat-push"
SERVICE="cookyecat-push"
PORT="${PORT:-8787}"
VAPID_SUBJECT="${VAPID_SUBJECT:-mailto:admin@djl.com.es}"

command -v node >/dev/null || { echo "✗ Node.js no está instalado" >&2; exit 1; }
command -v git >/dev/null || { echo "✗ git no está instalado" >&2; exit 1; }
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || { echo "✗ Hace falta Node 18 o superior (tienes $(node -v))" >&2; exit 1; }

if [ -d "$APP_DIR/.git" ]; then
  echo "→ Actualizando $APP_DIR"
  git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$APP_DIR" reset --hard "origin/$BRANCH"
else
  echo "→ Descargando en $APP_DIR"
  git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi

echo "→ Instalando dependencias"
(cd "$APP_DIR/server" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

id -u cookyecat >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin cookyecat
mkdir -p "$DATA_DIR"
chown cookyecat:cookyecat "$DATA_DIR"
chmod 700 "$DATA_DIR"
# Copias diarias automáticas (las hace el propio servicio, sin cron).
mkdir -p /var/backups/cookyecat-push
chown cookyecat:cookyecat /var/backups/cookyecat-push
chmod 700 /var/backups/cookyecat-push

NODE_BIN="$(command -v node)"
cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=CookyeCat Notes - Web Push reminders
After=network-online.target
Wants=network-online.target

[Service]
User=cookyecat
WorkingDirectory=$APP_DIR/server
ExecStart=$NODE_BIN src/index.js
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=HOST=127.0.0.1
Environment=BASE_PATH=/notas-api
Environment=DATA_DIR=$DATA_DIR
Environment=BACKUP_DIR=/var/backups/cookyecat-push
Environment=VAPID_SUBJECT=$VAPID_SUBJECT
Environment=TZ=Europe/Madrid
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA_DIR /var/backups/cookyecat-push
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

# Aislamiento extra (solo escribe en $DATA_DIR, sin privilegios ni dispositivos).
mkdir -p "/etc/systemd/system/$SERVICE.service.d"
install -m 644 "$APP_DIR/scripts/vps/cookyecat-push-hardening.conf" "/etc/systemd/system/$SERVICE.service.d/hardening.conf"

systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
sleep 1

if curl -fsS "http://127.0.0.1:$PORT/notas-api/health" >/dev/null; then
  echo "✓ Servicio $SERVICE activo en 127.0.0.1:$PORT"
else
  echo "✗ El servicio no responde. Revisa: journalctl -u $SERVICE -n 50" >&2
  exit 1
fi
# Sin la ruta /notas-api en el servidor web la app nunca llega a este servicio.
if command -v nginx >/dev/null; then
  echo "→ Enrutando https://djl.com.es/notas-api/ en nginx"
  PORT="$PORT" bash "$APP_DIR/scripts/vps/nginx-route.sh" || echo "! No pude configurar nginx solo: mira server/README.md" >&2
else
  echo "Recuerda enrutar https://djl.com.es/notas-api/ a 127.0.0.1:$PORT en tu servidor web (ver server/README.md)."
fi
