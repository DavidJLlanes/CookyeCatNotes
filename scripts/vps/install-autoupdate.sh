#!/usr/bin/env bash
# Activa, UNA SOLA VEZ, la actualización automática de CookyeCat Notes.
# No instala ningún servicio: añade una línea al cron del sistema que cada
# 5 minutos mira si hay una versión nueva en GitHub y, solo entonces, la
# instala (servidor de sincronización + web), con copia y vuelta atrás.
#
# Uso (en el VPS):
#   curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/install-autoupdate.sh | sudo bash
#
# Para desactivarlo:  sudo rm /etc/cron.d/cookyecatnotes
set -euo pipefail

REPO="DavidJLlanes/CookyeCatNotes"
BRANCH="${BRANCH:-main}"
ENTRY="/usr/local/sbin/cookyecat-update"
CRON="/etc/cron.d/cookyecatnotes"

[ "$(id -u)" -eq 0 ] || { echo "✗ Ejecútalo con sudo" >&2; exit 1; }
for cmd in git curl flock node npm; do
  command -v "$cmd" >/dev/null || { echo "✗ Falta '$cmd' en el servidor" >&2; exit 1; }
done
[ -d /etc/cron.d ] && { pgrep -x cron >/dev/null || pgrep -x crond >/dev/null; } || {
  echo "✗ cron no está activo en este servidor (en Debian/Ubuntu: sudo apt install cron)" >&2; exit 1; }

echo "→ Instalando $ENTRY"
curl -fsSL "https://raw.githubusercontent.com/$REPO/$BRANCH/scripts/vps/cookyecat-update" -o "$ENTRY.tmp"
install -o root -g root -m 755 "$ENTRY.tmp" "$ENTRY"
rm -f "$ENTRY.tmp"

echo "→ Programando la comprobación cada 5 minutos"
cat > "$CRON" <<CRONTAB
# CookyeCat Notes: instala sola cada versión nueva (ver $ENTRY).
# Registro: /var/log/cookyecat-update.log · Desactivar: borra este archivo.
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/5 * * * * root $ENTRY --auto
CRONTAB
chmod 644 "$CRON"

echo "→ Instalando ya la última versión"
"$ENTRY"

cat <<OUT

✓ Listo. A partir de ahora cada versión nueva se instala sola en 5 minutos como mucho.
  Ver qué ha hecho:      sudo tail -n 40 /var/log/cookyecat-update.log
  Forzar ahora:          sudo cookyecat-update
  Desactivar:            sudo rm /etc/cron.d/cookyecatnotes
OUT
