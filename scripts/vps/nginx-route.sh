#!/usr/bin/env bash
# Enruta https://djl.com.es/notas-api/ al servicio de CookyeCat Notes (nginx).
# Sin esto, la contraseña única, la sincronización y los avisos no funcionan:
# nginx responde 404 y la app nunca llega al servicio.
#
# Uso (en el VPS):
#   curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/nginx-route.sh | sudo bash
# Variables opcionales: DOMAIN=djl.com.es PORT=8787
# Deshacer:  curl -fsSL …/nginx-route.sh | sudo bash -s -- --undo
#
# Solo añade la ruta /notas-api/ (una línea include en el server { } HTTPS de
# djl.com.es). No cambia /notas ni ninguna otra carpeta o app del dominio.
#
# Se puede ejecutar las veces que haga falta: si ya está, no cambia nada.
# Hace copia de cada archivo que toca y, si `nginx -t` falla, lo deja como estaba.
set -euo pipefail

DOMAIN="${DOMAIN:-djl.com.es}"
PORT="${PORT:-8787}"
NGINX_DIR="${NGINX_DIR:-/etc/nginx}"
SNIPPET="$NGINX_DIR/snippets/cookyecat-notas-api.conf"
STAMP="$(date +%Y%m%d-%H%M%S)"
# Copia temporal (para deshacer si `nginx -t` falla), fuera de sites-enabled/conf.d
# porque nginx cargaría cualquier archivo que quede allí. Se borra al terminar.
BACKUP_DIR="$(mktemp -d /tmp/cookyecat-nginx-XXXXXX)"
trap 'rm -rf "$BACKUP_DIR"' EXIT

[ "$(id -u)" -eq 0 ] || { echo "✗ Ejecútalo con sudo" >&2; exit 1; }

if [ "${1:-}" = "--undo" ]; then
  # Quita solo lo que añadió este script.
  mapfile -t FILES < <(grep -Rl "cookyecat-notas-api.conf" "$NGINX_DIR/sites-enabled" "$NGINX_DIR/conf.d" 2>/dev/null | xargs -r -n1 readlink -f | sort -u)
  for f in "${FILES[@]}"; do sed -i '/cookyecat-notas-api\.conf/d' "$f"; echo "→ Quitado de $f"; done
  rm -f "$SNIPPET"
  nginx -t && { systemctl reload nginx 2>/dev/null || nginx -s reload; }
  echo "✓ Deshecho"
  exit 0
fi
command -v nginx >/dev/null || { echo "✗ nginx no está instalado (con Apache, mira server/README.md)" >&2; exit 1; }

mkdir -p "$(dirname "$SNIPPET")"
cat > "$SNIPPET" <<CONF
# CookyeCat Notes: contraseña, sincronización y avisos (generado por nginx-route.sh)
location /notas-api/ {
  proxy_pass http://127.0.0.1:$PORT;
  proxy_http_version 1.1;
  proxy_set_header Host \$host;
  proxy_set_header X-Real-IP \$remote_addr;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto \$scheme;
  # Notas con fotos y audios (la app trocea por debajo de 1 MB, esto da margen).
  client_max_body_size 25m;
  proxy_read_timeout 120s;
  proxy_request_buffering off;
  add_header Cache-Control "no-store" always;
  # Sin registro: cada URL lleva el id del espacio de sincronización.
  access_log off;
}
CONF
echo "✓ Bloque escrito en $SNIPPET"

# Archivos con un server { } de este dominio.
DOMAIN_RE="${DOMAIN//./\\.}"
mapfile -t FILES < <(grep -RlE "^[[:space:]]*server_name[^;]*(^|[[:space:].])$DOMAIN_RE([[:space:];]|$)" \
  "$NGINX_DIR/sites-enabled" "$NGINX_DIR/conf.d" 2>/dev/null | xargs -r -n1 readlink -f | sort -u)
[ "${#FILES[@]}" -gt 0 ] || { echo "✗ No encuentro el server { } de $DOMAIN en $NGINX_DIR/sites-enabled ni conf.d" >&2; exit 1; }

CHANGED=()
for f in "${FILES[@]}"; do
  if grep -q "cookyecat-notas-api.conf" "$f"; then
    echo "✓ $f ya lo incluye"
    continue
  fi
  mkdir -p "$BACKUP_DIR"
  BAK="$BACKUP_DIR/$(echo "$f" | tr / _)"
  cp -a "$f" "$BAK"
  echo "  copia de $f en $BAK"
  # Solo se toca el server { } HTTPS de este dominio: se añade UNA línea
  # (include del bloque de /notas-api/) y, si existía, se quita un location
  # /notas-api antiguo. El resto del archivo (otras apps, /notas, etc.) queda igual.
  awk -v dom="$DOMAIN_RE" -v inc="    include $SNIPPET;" '
    function count(str, ch,   n) { n = gsub(ch, "", str); return n }
    function flush(   i, target, skip, d, line) {
      target = 0
      for (i = 1; i <= n; i++) if (buf[i] ~ "^[[:space:]]*server_name[^;]*(^|[[:space:].])" dom "([[:space:];]|$)") target++
      ssl = 0
      for (i = 1; i <= n; i++) if (buf[i] ~ /^[[:space:]]*listen[^;]*(443|ssl)/) ssl = 1
      if (!(target && ssl)) { for (i = 1; i <= n; i++) print buf[i]; n = 0; return }
      skip = 0
      for (i = 1; i <= n; i++) {
        line = buf[i]
        if (skip) { d += count(line, "{") - count(line, "}"); if (d <= 0) skip = 0; continue }
        if (line ~ /^[[:space:]]*location[[:space:]]+[~^=[:space:]]*\/notas-api/) {
          d = count(line, "{") - count(line, "}"); skip = (d > 0); continue
        }
        print line
        if (line ~ "^[[:space:]]*server_name[^;]*(^|[[:space:].])" dom "([[:space:];]|$)") print inc
      }
      n = 0
    }
    {
      if (!inside && $0 ~ /^[[:space:]]*server[[:space:]]*\{/) { inside = 1; depth = 0; n = 0 }
      if (!inside) { print; next }
      buf[++n] = $0
      depth += count($0, "{") - count($0, "}")
      if (depth <= 0) { inside = 0; flush() }
    }
    END { if (inside) flush() }
  ' "$BAK" > "$f.cookyecat-tmp" || { rm -f "$f.cookyecat-tmp"; echo "✗ No pude editar $f; no lo he tocado." >&2; exit 1; }
  cat "$f.cookyecat-tmp" > "$f" && rm -f "$f.cookyecat-tmp"  # conserva dueño y permisos
  CHANGED+=("$f")
  echo "→ Añadido en $f"
done

if ! nginx -t 2>/tmp/cookyecat-nginx-test.log; then
  cat /tmp/cookyecat-nginx-test.log >&2
  for f in "${CHANGED[@]}"; do cp -a "$BACKUP_DIR/$(echo "$f" | tr / _)" "$f"; done
  echo "✗ nginx no acepta la configuración; lo he dejado como estaba." >&2
  exit 1
fi
systemctl reload nginx 2>/dev/null || nginx -s reload
echo "✓ nginx recargado"

sleep 1
OUT="$(curl -fsSk --noproxy '*' --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/notas-api/auth" 2>&1 || true)"
case "$OUT" in
  *configured*) echo "✓ https://$DOMAIN/notas-api/auth responde: $OUT"
     echo "  Para deshacerlo: curl -fsSL https://raw.githubusercontent.com/DavidJLlanes/CookyeCatNotes/main/scripts/vps/nginx-route.sh | sudo bash -s -- --undo" ;;
  *) echo "! Comprobación: $OUT"
     echo "  ¿Está el servicio en marcha?  systemctl status cookyecat-push --no-pager" ;;
esac
