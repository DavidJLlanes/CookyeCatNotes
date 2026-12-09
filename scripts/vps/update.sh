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

install_deps() { (cd "$APP_DIR/server" && npm ci --omit=dev --no-audit --no-fund --loglevel=error); }

git_ reset -q --hard "$NEW"

if ! systemctl cat "$SERVICE" >/dev/null 2>&1; then
  echo "! El servicio $SERVICE no está instalado; solo se actualiza la web."
  echo "  Para instalarlo: curl -fsSL https://raw.githubusercontent.com/$REPO/main/server/install.sh | sudo bash"
elif [ "$(git_ rev-parse "$OLD:server")" = "$(git_ rev-parse "$NEW:server")" ] && [ -d "$APP_DIR/server/node_modules" ]; then
  echo "✓ Servidor sin cambios"
else
  echo "→ Actualizando el servidor ($(git_ rev-parse --short "$OLD") → $(git_ rev-parse --short "$NEW"))"
  install_deps
  systemctl restart "$SERVICE"
  if health; then
    echo "✓ Servidor actualizado y respondiendo"
  else
    echo "✗ El servidor nuevo no responde; vuelvo a la versión anterior y no toco la web." >&2
    journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true
    git_ reset -q --hard "$OLD"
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
tar -xzf "$TMP/$ASSET" -C "$TMP/dist"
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
