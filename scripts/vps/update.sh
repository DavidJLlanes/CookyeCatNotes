#!/usr/bin/env bash
# Actualiza el servidor de sincronización y la web a la versión indicada.
# Lo ejecuta /usr/local/sbin/cookyecat-update (como root) con la etiqueta ya
# descargada en /opt/cookyecatnotes. No lo lances a mano.
set -euo pipefail

TAG="$1"
REPO="DavidJLlanes/CookyeCatNotes"
APP_DIR="/opt/cookyecatnotes"
WEB_DIR="${WEB_DIR:-/var/www/djl.com.es/notas}"
BACKUP_DIR="/var/backups/cookyecatnotes"
SERVICE="cookyecat-push"
ASSET="cookyecatnotes-dist.tar.gz"

git_() { git -C "$APP_DIR" "$@"; }

OLD="$(git_ rev-parse HEAD)"
NEW="$(git_ rev-parse "$TAG^{commit}")"

# --- 1. Servidor de sincronización (antes que la web: la web nueva puede
#        necesitar el servidor nuevo) ----------------------------------------
health() {
  local port
  port="$(systemctl show -p Environment "$SERVICE" | grep -o 'PORT=[0-9]*' | head -1 | cut -d= -f2 || true)"
  for _ in $(seq 1 15); do
    curl -fsS "http://127.0.0.1:${port:-8787}/notas-api/health" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

# --ignore-scripts: esto corre como root y el servidor no necesita scripts de instalación.
install_deps() { (cd "$APP_DIR/server" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error); }

git_ reset -q --hard "$NEW"

DROPIN="/etc/systemd/system/$SERVICE.service.d/hardening.conf"
HARDEN="$APP_DIR/scripts/vps/cookyecat-push-hardening.conf"
# Aislamiento del servicio (llega con las actualizaciones; se quita si el servidor no arranca).
harden() {
  [ -f "$HARDEN" ] || return 0
  cmp -s "$HARDEN" "$DROPIN" 2>/dev/null && return 0
  mkdir -p "$(dirname "$DROPIN")" && install -m 644 "$HARDEN" "$DROPIN" && systemctl daemon-reload && echo "changed"
}

DATA_DIR="/var/lib/cookyecat-push"
# Copia de los datos (contraseña y notas cifradas) antes de tocar el servidor.
# Las 5 últimas en $BACKUP_DIR/datos-*.tar.gz. Nunca se borra $DATA_DIR.
backup_data() {
  [ -d "$DATA_DIR" ] || return 0
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  tar -czf "$BACKUP_DIR/datos-$(date +%Y%m%d-%H%M%S).tar.gz" -C "$DATA_DIR" --exclude=./backups . \
    && echo "✓ Copia de los datos en $BACKUP_DIR" || echo "! No pude copiar $DATA_DIR (sigo)"
  ls -1t "$BACKUP_DIR"/datos-*.tar.gz 2>/dev/null | tail -n +6 | xargs -r rm -f
  # Carpeta de las copias diarias que hace el propio servicio.
  if id -u cookyecat >/dev/null 2>&1; then
    mkdir -p /var/backups/cookyecat-push && chown cookyecat:cookyecat /var/backups/cookyecat-push && chmod 700 /var/backups/cookyecat-push
  fi
}

if ! systemctl cat "$SERVICE" >/dev/null 2>&1; then
  echo "! El servicio $SERVICE no está instalado; solo se actualiza la web."
  echo "  Para instalarlo: curl -fsSL https://raw.githubusercontent.com/$REPO/main/server/install.sh | sudo bash"
elif [ "$(git_ rev-parse "$OLD:server")" = "$(git_ rev-parse "$NEW:server")" ] && [ -d "$APP_DIR/server/node_modules" ]; then
  echo "✓ Servidor sin cambios"
else
  echo "→ Actualizando el servidor ($(git_ rev-parse --short "$OLD") → $(git_ rev-parse --short "$NEW"))"
  backup_data
  install_deps
  harden >/dev/null || echo "! No pude aplicar el aislamiento del servicio; sigo sin él."
  systemctl restart "$SERVICE"
  if health; then
    echo "✓ Servidor actualizado y respondiendo"
  else
    echo "✗ El servidor nuevo no responde; vuelvo a la versión anterior y no toco la web." >&2
    journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true
    git_ reset -q --hard "$OLD"
    rm -f "$DROPIN" && systemctl daemon-reload
    install_deps
    systemctl restart "$SERVICE"
    exit 1
  fi
fi

# --- 2. Web ---------------------------------------------------------------
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
URL="https://github.com/$REPO/releases/download/$TAG/$ASSET"
echo "→ Descargando la web $TAG"
curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors "$URL" -o "$TMP/$ASSET"
mkdir -p "$TMP/dist"
# Como root: sin dueños ni permisos del paquete, y solo archivos y carpetas
# normales (un enlace simbólico podría servir por la web archivos del VPS).
tar -xzf "$TMP/$ASSET" -C "$TMP/dist" --no-same-owner --no-same-permissions
if [ -n "$(find "$TMP/dist" ! -type f ! -type d -print -quit)" ]; then
  echo "✗ El paquete trae enlaces o archivos especiales; no lo instalo." >&2; exit 1
fi
[ -f "$TMP/dist/index.html" ] || { echo "✗ El paquete no contiene index.html" >&2; exit 1; }

mkdir -p "$WEB_DIR"
if [ -n "$(ls -A "$WEB_DIR" 2>/dev/null)" ]; then
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  tar -czf "$BACKUP_DIR/notas-$(date +%Y%m%d-%H%M%S).tar.gz" -C "$WEB_DIR" .
  # Solo las 5 copias más recientes.
  ls -1t "$BACKUP_DIR"/notas-*.tar.gz | tail -n +6 | xargs -r rm -f
fi

OWNER="$(stat -c '%U:%G' "$(dirname "$WEB_DIR")")"
chown -R "$OWNER" "$TMP/dist"
find "$TMP/dist" -type d -exec chmod 755 {} +
find "$TMP/dist" -type f -exec chmod 644 {} +

echo "→ Instalando en $WEB_DIR"
if command -v rsync >/dev/null; then
  # Primero los archivos nuevos y al final index.html y sw.js, para que nadie
  # reciba una página que apunte a archivos que aún no están.
  rsync -a --exclude '.well-known' --exclude 'index.html' --exclude 'sw.js' "$TMP/dist/" "$WEB_DIR/"
  rsync -a --delete --exclude '.well-known' "$TMP/dist/" "$WEB_DIR/"
else
  find "$WEB_DIR" -mindepth 1 -maxdepth 1 ! -name '.well-known' -exec rm -rf {} +
  cp -a "$TMP/dist/." "$WEB_DIR/"
fi

echo "✓ CookyeCat Notes ${TAG#v} instalada (web y servidor)"
