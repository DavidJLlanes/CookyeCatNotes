#!/usr/bin/env bash
# Activa, UNA SOLA VEZ, la actualización automática de CookyeCat Notes.
# Sin cron, sin sondeos y sin ningún proceso nuevo en marcha: la app, al
# abrirla (como mucho cada 10 min), pide al servidor de sincronización que
# compruebe si hay versión nueva. Ese servicio no tiene permisos, así que solo
# toca un archivo; systemd (que ya está ahí, dormido) lo ve y ejecuta una vez
# cookyecat-update, que instala la release nueva si la hay (servidor + web,
# con copia y vuelta atrás) y termina.
#
# Uso (en el VPS):
#   curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/install-autoupdate.sh | sudo bash
#
# Para desactivarlo:  sudo systemctl disable --now cookyecat-update.path
set -euo pipefail

REPO="DavidJLlanes/CookyeCatNotes"
BRANCH="${BRANCH:-main}"
ENTRY="/usr/local/sbin/cookyecat-update"

[ "$(id -u)" -eq 0 ] || { echo "✗ Ejecútalo con sudo" >&2; exit 1; }
for cmd in git curl flock node npm systemctl; do
  command -v "$cmd" >/dev/null || { echo "✗ Falta '$cmd' en el servidor" >&2; exit 1; }
done
systemctl cat cookyecat-push >/dev/null 2>&1 || {
  echo "✗ Primero instala el servidor de sincronización (server/install.sh)" >&2; exit 1; }
DATA_DIR="$(systemctl show -p Environment cookyecat-push | grep -o 'DATA_DIR=[^ ]*' | cut -d= -f2 || true)"
DATA_DIR="${DATA_DIR:-/var/lib/cookyecat-push}"

echo "→ Instalando $ENTRY"
curl -fsSL "https://raw.githubusercontent.com/$REPO/$BRANCH/scripts/vps/cookyecat-update" -o "$ENTRY.tmp"
install -o root -g root -m 755 "$ENTRY.tmp" "$ENTRY"
rm -f "$ENTRY.tmp"

# Versión anterior de este script: sin cron.
rm -f /etc/cron.d/cookyecatnotes

echo "→ Enlazando la app con el actualizador (systemd, sin procesos nuevos)"
cat > /etc/systemd/system/cookyecat-update.service <<UNIT
[Unit]
Description=CookyeCat Notes - instalar la versión nueva (una vez, cuando la app lo pide)

[Service]
Type=oneshot
ExecStart=$ENTRY --auto
UNIT
cat > /etc/systemd/system/cookyecat-update.path <<UNIT
[Unit]
Description=CookyeCat Notes - esperar a que la app pida actualizar

[Path]
PathModified=$DATA_DIR/update-request

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now cookyecat-update.path >/dev/null

echo "→ Instalando ya la última versión"
"$ENTRY"

cat <<OUT

✓ Listo. Cuando abras la app (como mucho cada 10 min), el VPS instalará la versión
  nueva si la hay. Mientras tanto no se ejecuta nada.
  Ver qué ha hecho:      sudo tail -n 40 /var/log/cookyecat-update.log
  Forzar ahora:          sudo cookyecat-update
  Desactivar:            sudo systemctl disable --now cookyecat-update.path
OUT
