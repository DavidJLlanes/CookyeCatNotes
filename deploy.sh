#!/usr/bin/env bash
# Instala o actualiza CookyeCat Notes en el servidor: la web y, si está
# instalado, el servidor de sincronización (con copia y vuelta atrás).
# Uso (en el servidor):
#   curl -fSL -o /tmp/deploy.sh https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/deploy.sh && sudo bash /tmp/deploy.sh
# Opcional: VERSION=v1.0.0 para una versión concreta, TARGET=/otra/ruta.
set -euo pipefail

REPO="DavidJLlanes/CookyeCatNotes"
# La ruta de la web no va en el repositorio: se pasa con TARGET= o se guarda en
# el VPS en /etc/cookyecatnotes.conf (WEB_DIR=...), igual que usa la actualización automática.
CONF=/etc/cookyecatnotes.conf
if [ -z "${TARGET:-}" ] && [ -f "$CONF" ]; then . "$CONF"; TARGET="${WEB_DIR:-}"; fi
TARGET="${TARGET:?Indica TARGET=/ruta/de/la/web o crea $CONF con la línea WEB_DIR=/ruta/de/la/web}"
VERSION="${VERSION:-latest}"
ASSET="cookyecatnotes-dist.tar.gz"
BACKUP_DIR="/var/backups/cookyecatnotes"

[ "$(id -u)" -eq 0 ] || { echo "✗ Ejecútalo con sudo" >&2; exit 1; }
[ "$VERSION" = "latest" ] || [[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "✗ VERSION no válida: $VERSION" >&2; exit 2; }

# Sin copias de la web: la única copia es la de las notas (la hace el servicio
# cada día). Se borran las que dejaban versiones anteriores de este script:
# carpetas notas.backup-FECHA junto a la web (solo ese nombre exacto) y los
# archivos de $BACKUP_DIR (datos-*, notas-*, nginx-*, web-antiguas).
PARENT="$(dirname "${TARGET%/}")"
NAME="$(basename "${TARGET%/}")"
for old in "$PARENT/$NAME".backup-*; do
  [ -d "$old" ] && [[ "$(basename "$old")" =~ ^$NAME\.backup-[0-9]{8}-[0-9]{6}$ ]] || continue
  rm -rf "$old" && echo "→ Copia antigua $old borrada"
done
if [ -d "$BACKUP_DIR" ]; then
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 \( -name 'datos-*.tar.gz' -o -name 'notas-*.tar.gz' -o -name 'nginx-*' -o -name 'web-antiguas' \) -exec rm -rf {} +
  rmdir "$BACKUP_DIR" 2>/dev/null || true
fi

# Con git en el VPS, el mismo camino que la actualización automática:
# servidor primero (vuelve atrás si no arranca) y después la web.
if command -v git >/dev/null; then
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  curl -fsSL "https://raw.githubusercontent.com/$REPO/main/scripts/vps/cookyecat-update" -o "$TMP/cookyecat-update"
  # Si la actualización automática ya está instalada, se renueva también.
  if [ -x /usr/local/sbin/cookyecat-update ]; then
    install -o root -g root -m 755 "$TMP/cookyecat-update" /usr/local/sbin/cookyecat-update
  fi
  ARG=""; [ "$VERSION" = "latest" ] || ARG="$VERSION"
  WEB_DIR="$TARGET" bash "$TMP/cookyecat-update" $ARG
  exit $?
fi

# --- Sin git: solo la web -------------------------------------------------
if [ "$VERSION" = "latest" ]; then
  URL="https://github.com/$REPO/releases/latest/download/$ASSET"
else
  URL="https://github.com/$REPO/releases/download/$VERSION/$ASSET"
fi
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "→ Descargando $URL"
curl -fsSL "$URL" -o "$TMP/$ASSET"
mkdir -p "$TMP/dist"
tar -xzf "$TMP/$ASSET" -C "$TMP/dist" --no-same-owner --no-same-permissions
if [ -n "$(find "$TMP/dist" ! -type f ! -type d -print -quit)" ]; then
  echo "✗ El paquete trae enlaces o archivos especiales; no lo instalo." >&2; exit 1
fi
[ -f "$TMP/dist/index.html" ] || { echo "✗ El paquete no contiene index.html" >&2; exit 1; }

mkdir -p "$TARGET"

echo "→ Instalando en $TARGET"
find "$TARGET" -mindepth 1 -maxdepth 1 ! -name '.well-known' -exec rm -rf {} +
cp -a "$TMP/dist/." "$TARGET/"

# De root y solo lectura para los demás (el servidor web no puede cambiar el JavaScript).
OWNER="${OWNER:-root:root}"
chown -R "$OWNER" "$TARGET" 2>/dev/null || true
find "$TARGET" -type d -exec chmod 755 {} +
find "$TARGET" -type f -exec chmod 644 {} +

echo "✓ CookyeCat Notes instalada en $TARGET (solo la web: instala git para actualizar también el servidor)"
