#!/usr/bin/env bash
# Met à jour l'application avec la dernière version poussée sur GitHub.
# Usage : sudo bash /opt/jpgd/app/deploy/update.sh
# Les données (/var/lib/jpgd) ne sont jamais touchées.
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OWNER="$(stat -c '%U' "$APP_DIR")"

echo "==> Récupération de la dernière version"
sudo -u "$OWNER" git -C "$APP_DIR" pull --ff-only

echo "==> Redémarrage de l'application"
systemctl restart jpgd
sleep 2
if curl -fsS http://127.0.0.1:3000/api/config >/dev/null; then
  echo "Mise à jour terminée : l'application répond."
else
  echo "L'application ne répond pas. Voir : sudo journalctl -u jpgd -n 50" >&2
  exit 1
fi
