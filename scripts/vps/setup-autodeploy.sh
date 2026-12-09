#!/usr/bin/env bash
# Configura UNA SOLA VEZ el despliegue automático desde GitHub Actions.
# No instala ningún servicio: solo un usuario sin contraseña cuya clave SSH
# únicamente puede ejecutar /usr/local/sbin/cookyecat-update.
#
# Uso (en el VPS):
#   curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/setup-autodeploy.sh | sudo bash
#
# Volver a ejecutarlo genera una clave nueva (la anterior deja de valer).
# Para quitarlo todo:
#   sudo userdel -r cookyecat-deploy; sudo rm /etc/sudoers.d/cookyecat-deploy /usr/local/sbin/cookyecat-update
set -euo pipefail

REPO="DavidJLlanes/CookyeCatNotes"
BRANCH="${BRANCH:-main}"
USER_NAME="cookyecat-deploy"
HOME_DIR="/var/lib/$USER_NAME"
ENTRY="/usr/local/sbin/cookyecat-update"

[ "$(id -u)" -eq 0 ] || { echo "✗ Ejecútalo con sudo" >&2; exit 1; }
for cmd in git curl flock sudo ssh-keygen node npm; do
  command -v "$cmd" >/dev/null || { echo "✗ Falta '$cmd' en el servidor" >&2; exit 1; }
done

echo "→ Instalando $ENTRY"
curl -fsSL "https://raw.githubusercontent.com/$REPO/$BRANCH/scripts/vps/cookyecat-update" -o "$ENTRY.tmp"
install -o root -g root -m 755 "$ENTRY.tmp" "$ENTRY"
rm -f "$ENTRY.tmp"

echo "→ Creando el usuario $USER_NAME (sin contraseña, solo para desplegar)"
if ! id -u "$USER_NAME" >/dev/null 2>&1; then
  useradd --system --home-dir "$HOME_DIR" --create-home --shell /bin/sh "$USER_NAME"
fi
# '*' = sin contraseña pero no "bloqueada" (sshd rechaza cuentas bloqueadas).
usermod -p '*' "$USER_NAME"

SUDOERS="/etc/sudoers.d/cookyecat-deploy"
cat > "$SUDOERS.tmp" <<SUDO
# Despliegue automático de CookyeCat Notes: solo este comando, nada más.
Defaults:$USER_NAME !requiretty
$USER_NAME ALL=(root) NOPASSWD: $ENTRY
SUDO
visudo -cf "$SUDOERS.tmp" >/dev/null
install -o root -g root -m 440 "$SUDOERS.tmp" "$SUDOERS"
rm -f "$SUDOERS.tmp"

echo "→ Generando la clave de despliegue"
KEYDIR="$(mktemp -d)"
trap 'rm -rf "$KEYDIR"' EXIT
ssh-keygen -q -t ed25519 -N '' -C "github-actions@cookyecatnotes" -f "$KEYDIR/key"
install -d -o "$USER_NAME" -g "$USER_NAME" -m 700 "$HOME_DIR/.ssh"
# restrict: sin terminal, sin reenvíos. command: ignore lo que pida el cliente
# y ejecute solo el despliegue (la versión llega como argumento y se valida).
printf 'restrict,command="sudo -n %s \\"$SSH_ORIGINAL_COMMAND\\"" %s\n' "$ENTRY" "$(cat "$KEYDIR/key.pub")" \
  > "$HOME_DIR/.ssh/authorized_keys"
chown "$USER_NAME:$USER_NAME" "$HOME_DIR/.ssh/authorized_keys"
chmod 600 "$HOME_DIR/.ssh/authorized_keys"

sudo -u "$USER_NAME" sudo -n -l "$ENTRY" >/dev/null || { echo "✗ sudo no permite el comando de despliegue" >&2; exit 1; }

PORT="$(sshd -T 2>/dev/null | awk '$1=="port"{print $2; exit}')"
PORT="${PORT:-22}"
HOSTKEY="$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub 2>/dev/null || true)"
GUESS_HOST="$(hostname -f 2>/dev/null || hostname)"

if sshd -T 2>/dev/null | grep -Eiq '^(allowusers|allowgroups) '; then
  echo
  echo "! Tu sshd tiene AllowUsers/AllowGroups: añade $USER_NAME en /etc/ssh/sshd_config y reinicia ssh."
fi

cat <<OUT

✓ Listo en el servidor. Ahora, UNA VEZ, en GitHub:
  https://github.com/$REPO/settings/secrets/actions  →  "New repository secret"

  Nombre: DEPLOY_HOST
  Valor:  $GUESS_HOST
          (la IP o el dominio con el que entras por SSH a este servidor)

  Nombre: DEPLOY_USER
  Valor:  $USER_NAME

  Nombre: DEPLOY_PORT
  Valor:  $PORT

  Nombre: DEPLOY_HOST_KEY
  Valor:  * $HOSTKEY

  Nombre: DEPLOY_SSH_KEY
  Valor:  (todo el bloque siguiente, incluidas las líneas BEGIN y END)

$(cat "$KEYDIR/key")

La clave privada no se guarda en el servidor: si la pierdes, vuelve a ejecutar este script.
Para probarlo: GitHub → Actions → "CI & deploy" → "Run workflow".
OUT
