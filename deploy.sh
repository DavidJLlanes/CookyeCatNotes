#!/usr/bin/env bash
# Instala o actualiza CookyeCat Notes en el servidor.
# Uso (en el servidor):
#   curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/deploy.sh | sudo bash
# Opcional: VERSION=v1.0.0 para una versión concreta, TARGET=/otra/ruta, OWNER=www-data.
set -euo pipefail

REPO="DavidJLlanes/CookyeCatNotes"
TARGET="${TARGET:-/var/www/djl.com.es/notas}"
VERSION="${VERSION:-latest}"
ASSET="cookyecatnotes-dist.tar.gz"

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
tar -xzf "$TMP/$ASSET" -C "$TMP/dist"
[ -f "$TMP/dist/index.html" ] || { echo "✗ El paquete no contiene index.html" >&2; exit 1; }

mkdir -p "$TARGET"
if [ -n "$(ls -A "$TARGET" 2>/dev/null)" ]; then
  BACKUP="${TARGET%/}.backup-$(date +%Y%m%d-%H%M%S)"
  echo "→ Copia de seguridad de la versión actual en $BACKUP"
  cp -a "$TARGET" "$BACKUP"
fi

echo "→ Instalando en $TARGET"
find "$TARGET" -mindepth 1 -maxdepth 1 ! -name '.well-known' -exec rm -rf {} +
cp -a "$TMP/dist/." "$TARGET/"

OWNER="${OWNER:-$(stat -c '%U:%G' "$(dirname "$TARGET")")}"
chown -R "$OWNER" "$TARGET" 2>/dev/null || true
find "$TARGET" -type d -exec chmod 755 {} +
find "$TARGET" -type f -exec chmod 644 {} +

echo "✓ CookyeCat Notes instalada en $TARGET"
