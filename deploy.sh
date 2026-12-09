#!/usr/bin/env bash
# Instala o actualiza CookyeCat Notes en el servidor: la web y, si está
# instalado, el servidor de sincronización (con copia y vuelta atrás).
# Uso (en el servidor):
#   curl -fSL -o /tmp/deploy.sh https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/deploy.sh && sudo bash /tmp/deploy.sh
# Opcional: VERSION=v1.0.0 para una versión concreta, TARGET=/otra/ruta.
set -euo pipefail

REPO="DavidJLlanes/CookyeCatNotes"
TARGET="${TARGET:-/var/www/djl.com.es/notas}"
VERSION="${VERSION:-latest}"
ASSET="cookyecatnotes-dist.tar.gz"
BACKUP_DIR="/var/backups/cookyecatnotes"

[ "$(id -u)" -eq 0 ] || { echo "✗ Ejecútalo con sudo" >&2; exit 1; }
[ "$VERSION" = "latest" ] || [[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "✗ VERSION no válida: $VERSION" >&2; exit 2; }

# Las versiones anteriores de este script dejaban copias completas junto a la
# web (/var/www/…/notas.backup-FECHA), visibles desde internet. Se guardan
# fuera de la carpeta pública. Solo se tocan carpetas con ese nombre exacto.
PARENT="$(dirname "${TARGET%/}")"
NAME="$(basename "${TARGET%/}")"
for old in "$PARENT/$NAME".backup-*; do
  [ -d "$old" ] && [[ "$(basename "$old")" =~ ^$NAME\.backup-[0-9]{8}-[0-9]{6}$ ]] || continue
  mkdir -p "$BACKUP_DIR/web-antiguas" && chmod 700 "$BACKUP_DIR"
  mv "$old" "$BACKUP_DIR/web-antiguas/" && echo "→ Copia antigua $old movida a $BACKUP_DIR/web-antiguas/"
done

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
if [ -n "$(ls -A "$TARGET" 2>/dev/null)" ]; then
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  echo "→ Copia de seguridad de la versión actual en $BACKUP_DIR"
  tar -czf "$BACKUP_DIR/notas-$(date +%Y%m%d-%H%M%S).tar.gz" -C "$TARGET" .
  ls -1t "$BACKUP_DIR"/notas-*.tar.gz | tail -n +6 | xargs -r rm -f
fi

echo "→ Instalando en $TARGET"
find "$TARGET" -mindepth 1 -maxdepth 1 ! -name '.well-known' -exec rm -rf {} +
cp -a "$TMP/dist/." "$TARGET/"

OWNER="${OWNER:-$(stat -c '%U:%G' "$(dirname "$TARGET")")}"
chown -R "$OWNER" "$TARGET" 2>/dev/null || true
find "$TARGET" -type d -exec chmod 755 {} +
find "$TARGET" -type f -exec chmod 644 {} +

echo "✓ CookyeCat Notes instalada en $TARGET (solo la web: instala git para actualizar también el servidor)"
