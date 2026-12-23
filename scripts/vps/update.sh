#!/usr/bin/env bash
# Actualiza el servidor de sincronización y la web a la versión indicada.
# Lo ejecuta /usr/local/sbin/cookyecat-update (como root) con la etiqueta ya
# descargada en /opt/cookyecatnotes. No lo lances a mano.
set -euo pipefail
# Si algo se para, que se sepa dónde (antes un fallo podía salir sin decir nada).
trap 'echo "✗ update.sh se paró en la línea $LINENO: $BASH_COMMAND" >&2' ERR

TAG="$1"
REPO="DavidJLlanes/CookyeCatNotes"
APP_DIR="/opt/cookyecatnotes"
# La ruta de la web la define el VPS en /etc/cookyecatnotes.conf (WEB_DIR=...), no el repositorio.
CONF=/etc/cookyecatnotes.conf
if [ -z "${WEB_DIR:-}" ] && [ -f "$CONF" ]; then . "$CONF"; fi
if [ -z "${VERIFY_ATTESTATION:-}" ] && [ -f "$CONF" ]; then VERIFY_ATTESTATION="$(. "$CONF"; echo "${VERIFY_ATTESTATION:-0}")"; fi
WEB_DIR="${WEB_DIR:?Falta la ruta de la web: crea $CONF con la línea WEB_DIR=/ruta/de/la/web}"
BACKUP_DIR="/var/backups/cookyecatnotes"
SERVICE="cookyecat-push"
ASSET="cookyecatnotes-dist.tar.gz"

git_() { git -C "$APP_DIR" "$@"; }

OLD="$(git_ rev-parse HEAD)"
NEW="$(git_ rev-parse "$TAG^{commit}")"

# --- 1. Servidor de sincronización (antes que la web: la web nueva puede
#        necesitar el servidor nuevo) ----------------------------------------
health() {
  local port base
  port="$(systemctl show -p Environment "$SERVICE" | grep -o 'PORT=[0-9]*' | head -1 | cut -d= -f2 || true)"
  # Con una BASE_PATH propia, /notas-api/health daba 404 y cada actualización se deshacía.
  base="$(systemctl show -p Environment "$SERVICE" | grep -o 'BASE_PATH=[^ ]*' | head -1 | cut -d= -f2 || true)"
  for _ in $(seq 1 15); do
    curl -fsS --noproxy '*' --max-time 5 "http://127.0.0.1:${port:-8787}${base:-/notas-api}/health" >/dev/null 2>&1 && return 0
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

# Sin copias aquí: la única copia de las notas la hace el propio servicio cada
# día (una sola, que se sobrescribe). Esto borra lo que dejaban versiones
# anteriores (datos-*, notas-*, nginx-*, web-antiguas) para no llenar el disco.
clean_old_backups() {
  [ -d "$BACKUP_DIR" ] || return 0
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 \( -name 'datos-*.tar.gz' -o -name 'notas-*.tar.gz' -o -name 'nginx-*' -o -name 'web-antiguas' \) -exec rm -rf {} +
  rmdir "$BACKUP_DIR" 2>/dev/null || true
}
clean_old_backups
# Carpeta de la copia diaria que hace el propio servicio.
if id -u cookyecat >/dev/null 2>&1; then
  mkdir -p /var/backups/cookyecat-push && chown cookyecat:cookyecat /var/backups/cookyecat-push && chmod 700 /var/backups/cookyecat-push
fi

if ! systemctl cat "$SERVICE" >/dev/null 2>&1; then
  echo "! El servicio $SERVICE no está instalado; solo se actualiza la web."
  echo "  Para instalarlo: curl -fsSL https://raw.githubusercontent.com/$REPO/main/server/install.sh | sudo bash"
elif [ "$(git_ rev-parse "$OLD:server")" = "$(git_ rev-parse "$NEW:server")" ] && [ -d "$APP_DIR/server/node_modules" ]; then
  echo "✓ Servidor sin cambios"
else
  echo "→ Actualizando el servidor ($(git_ rev-parse --short "$OLD") → $(git_ rev-parse --short "$NEW"))"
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

# Las URLs de /notas-api/ llevan el id del espacio de sincronización: que nginx
# no las guarde en sus registros (instalaciones hechas antes de 1.21).
SNIPPET="/etc/nginx/snippets/cookyecat-notas-api.conf"
if [ -f "$SNIPPET" ] && ! grep -q 'access_log off' "$SNIPPET" && command -v nginx >/dev/null; then
  cp -a "$SNIPPET" "$SNIPPET.bak-cookyecat"
  sed -i 's|^\(\s*\)add_header Cache-Control "no-store" always;|&\n\1access_log off;|' "$SNIPPET"
  if nginx -t >/dev/null 2>&1; then
    { systemctl reload nginx 2>/dev/null || nginx -s reload; } && echo "✓ nginx ya no registra las URLs de /notas-api/"
    rm -f "$SNIPPET.bak-cookyecat"
  else
    mv "$SNIPPET.bak-cookyecat" "$SNIPPET"
    echo "! No pude quitar el registro de /notas-api/ en nginx; lo dejo como estaba."
  fi
fi

# Sin X-Real-IP el servicio ve a todos los visitantes como 127.0.0.1 y el
# límite de intentos de contraseña es común a todos (un extraño bloquea tus
# dispositivos). Un bloque escrito a mano puede no tenerlo: se añade.
if [ -f "$SNIPPET" ] && ! grep -qi 'X-Real-IP' "$SNIPPET" && command -v nginx >/dev/null; then
  cp -a "$SNIPPET" "$SNIPPET.bak-cookyecat"
  sed -i 's|^\(\s*\)proxy_set_header Host \$host;|&\n\1proxy_set_header X-Real-IP $remote_addr;|' "$SNIPPET"
  if grep -qi 'X-Real-IP' "$SNIPPET" && nginx -t >/dev/null 2>&1; then
    { systemctl reload nginx 2>/dev/null || nginx -s reload; } && echo "✓ nginx pasa la IP real de cada visitante"
    rm -f "$SNIPPET.bak-cookyecat"
  else
    mv "$SNIPPET.bak-cookyecat" "$SNIPPET"
    echo "! No pude añadir X-Real-IP en $SNIPPET; añádelo a mano (ver server/README.md)."
  fi
fi

# Hasta 1.21 nginx guardaba en sus registros las URLs de /notas-api/, que
# llevan el id del espacio de sincronización. Se borran esas líneas (una vez).
SCRUBBED="/var/lib/cookyecatnotes/nginx-logs-scrubbed"
if [ ! -f "$SCRUBBED" ] && [ -d /var/log/nginx ]; then
  for f in /var/log/nginx/*.log /var/log/nginx/*.log.[0-9]; do
    [ -f "$f" ] && grep -q '/notas-api/sync/' "$f" && sed -i '\#/notas-api/sync/#d' "$f"
  done
  for f in /var/log/nginx/*.gz; do
    [ -f "$f" ] && zgrep -q '/notas-api/sync/' "$f" || continue
    zcat "$f" | grep -v '/notas-api/sync/' | gzip > "$f.tmp" && cat "$f.tmp" > "$f" && rm -f "$f.tmp"
  done
  mkdir -p "$(dirname "$SCRUBBED")" && date -Is > "$SCRUBBED"
  echo "✓ Registros antiguos de nginx sin ids de sincronización"
fi

# Cabeceras de seguridad de la web, listas para `include` (ver README).
if [ -d /etc/nginx/snippets ] && [ -f "$APP_DIR/scripts/vps/cookyecat-notas-web.conf" ]; then
  install -m 644 "$APP_DIR/scripts/vps/cookyecat-notas-web.conf" /etc/nginx/snippets/cookyecat-notas-web.conf
  if grep -Rqs "cookyecat-notas-web.conf" /etc/nginx/sites-enabled /etc/nginx/conf.d; then
    nginx -t >/dev/null 2>&1 && { systemctl reload nginx 2>/dev/null || nginx -s reload; } || echo "! nginx no acepta las cabeceras nuevas; revisa: nginx -t"
  fi
fi

# Vigilante (cada 15 min, termina enseguida): avisa si el servidor no responde,
# si la copia diaria deja de hacerse, si falta disco o si la web no carga.
# Los avisos van a HEALTH_NOTIFY de $CONF (p. ej. un tema de ntfy); sin él solo
# deja constancia en el diario (journalctl -u cookyecat-health).
install_health() {
  [ -f "$APP_DIR/scripts/vps/cookyecat-health" ] && command -v systemctl >/dev/null || return 0
  local units=(/etc/systemd/system/cookyecat-health.service /etc/systemd/system/cookyecat-health.timer)
  # La primera vez las unidades no existen: `cat` falla y, con pipefail, eso
  # no puede tumbar el despliegue (1.24.0 se paraba aquí sin decir nada).
  local before after
  before="$( { cat "${units[@]}" 2>/dev/null || true; } | sha256sum)"
  install -o root -g root -m 755 "$APP_DIR/scripts/vps/cookyecat-health" /usr/local/sbin/cookyecat-health || return 1
  cat > "${units[0]}" <<'UNIT'
[Unit]
Description=CookyeCat Notes - comprobar que todo funciona (y avisar si no)
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/cookyecat-health
Nice=10
UNIT
  cat > "${units[1]}" <<'UNIT'
[Unit]
Description=CookyeCat Notes - vigilante cada 15 minutos

[Timer]
OnBootSec=5min
OnUnitActiveSec=15min
RandomizedDelaySec=60

[Install]
WantedBy=timers.target
UNIT
  after="$(cat "${units[@]}" | sha256sum)"
  [ "$before" = "$after" ] || systemctl daemon-reload
  systemctl enable --now cookyecat-health.timer >/dev/null 2>&1 || return 1
  echo "✓ Vigilante activo (cada 15 min)"
  if [ -f "$CONF" ] && ! grep -q '^HEALTH_NOTIFY=' "$CONF"; then
    echo "  Para recibir avisos en el móvil añade HEALTH_NOTIFY=https://ntfy.sh/<tema> a $CONF"
  fi
}
# Un fallo del vigilante nunca debe impedir instalar la web.
install_health || echo "! No pude activar el vigilante; sigo con la web."

# --- 2. Web ---------------------------------------------------------------
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
URL="https://github.com/$REPO/releases/download/$TAG/$ASSET"
echo "→ Descargando la web $TAG"
curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors "$URL" -o "$TMP/$ASSET"
# Procedencia (opcional, VERIFY_ATTESTATION=1 en $CONF; necesita `gh` con sesión):
# comprueba que el paquete lo construyó el CI de este repositorio a partir de
# la etiqueta, y no se sustituyó a mano en la release.
if [ "${VERIFY_ATTESTATION:-0}" = "1" ]; then
  gh attestation verify "$TMP/$ASSET" --repo "$REPO" >/dev/null || {
    echo "✗ El paquete de la web no tiene una procedencia válida de $REPO; no lo instalo." >&2; exit 1; }
  echo "✓ Procedencia del paquete comprobada"
fi
mkdir -p "$TMP/dist"
# Como root: sin dueños ni permisos del paquete, y solo archivos y carpetas
# normales (un enlace simbólico podría servir por la web archivos del VPS).
tar -xzf "$TMP/$ASSET" -C "$TMP/dist" --no-same-owner --no-same-permissions
if [ -n "$(find "$TMP/dist" ! -type f ! -type d -print -quit)" ]; then
  echo "✗ El paquete trae enlaces o archivos especiales; no lo instalo." >&2; exit 1
fi
[ -f "$TMP/dist/index.html" ] || { echo "✗ El paquete no contiene index.html" >&2; exit 1; }

mkdir -p "$WEB_DIR"

# De root y solo lectura para los demás: el servidor web (y cualquier otra app
# que corra como su usuario) puede leer la web, pero no cambiar su JavaScript.
chown -R root:root "$TMP/dist"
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
