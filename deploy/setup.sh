#!/usr/bin/env bash
# =============================================================================
#  Installation de l'application JPGD sur un serveur Ubuntu (Oracle Cloud Always Free)
#
#  Usage (depuis le dossier du projet cloné dans /opt/jpgd/app) :
#      sudo bash deploy/setup.sh 141.145.12.34.sslip.io
#
#  Le domaine peut être :
#   - <IP-publique>.sslip.io  → gratuit, aucun achat, HTTPS automatique
#   - votre propre domaine (ex. evangelisation.jpgd.org) pointant vers l'IP du serveur
#
#  Le script peut être relancé sans risque (il ne touche jamais aux données).
# =============================================================================
set -euo pipefail

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  echo "Indiquez le domaine. Exemple : sudo bash deploy/setup.sh 141.145.12.34.sslip.io" >&2
  exit 1
fi
if [[ $EUID -ne 0 ]]; then
  echo "Lancez ce script avec sudo." >&2
  exit 1
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR=/var/lib/jpgd
BACKUP_DIR="$DATA_DIR/sauvegardes"
APP_PORT=3000

etape() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

etape "Mise à jour du système"
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y

etape "Node.js 22 (base SQLite intégrée)"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node --version

etape "Utilisateur système et dossier des données ($DATA_DIR)"
id jpgd >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin jpgd
mkdir -p "$DATA_DIR/photos" "$BACKUP_DIR"
chown -R jpgd:jpgd "$DATA_DIR"
chmod 750 "$DATA_DIR"

etape "Service systemd (démarrage automatique, redémarrage en cas d'erreur)"
cat > /etc/systemd/system/jpgd.service <<EOF
[Unit]
Description=JPGD - Suivi evangelisation
After=network.target

[Service]
Type=simple
User=jpgd
Group=jpgd
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node --no-warnings server.js
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=$APP_PORT
Environment=DB_PATH=$DATA_DIR/evangelisation.db
Environment=UPLOAD_DIR=$DATA_DIR/photos
Restart=always
RestartSec=3
# Durcissement : l'application ne peut écrire que dans son dossier de données
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DATA_DIR
ProtectHome=read-only
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now jpgd
systemctl restart jpgd

etape "Caddy (HTTPS automatique avec Let's Encrypt)"
if ! command -v caddy >/dev/null; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:$APP_PORT
}
EOF
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

etape "Pare-feu du serveur : ouverture des ports 80 et 443"
# Les images Ubuntu d'Oracle bloquent tout sauf SSH via iptables.
apt-get install -y iptables-persistent >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent
for port in 80 443; do
  iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 6 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
done
netfilter-persistent save

etape "Sauvegarde automatique quotidienne de la base (14 jours conservés)"
cat > /etc/cron.daily/jpgd-sauvegarde <<EOF
#!/bin/sh
# Copie cohérente de la base, même pendant que l'application tourne
[ -f $DATA_DIR/evangelisation.db ] || exit 0
F=$BACKUP_DIR/jpgd-\$(date +%F).db
rm -f "\$F"
/usr/bin/node --no-warnings -e "new (require('node:sqlite').DatabaseSync)('$DATA_DIR/evangelisation.db').exec(\"VACUUM INTO '\$F'\")"
chown jpgd:jpgd "\$F"
find $BACKUP_DIR -name 'jpgd-*.db' -mtime +14 -delete
EOF
chmod +x /etc/cron.daily/jpgd-sauvegarde

etape "Vérification"
sleep 2
if curl -fsS "http://127.0.0.1:$APP_PORT/api/config" >/dev/null; then
  echo "Application : OK"
else
  echo "L'application ne répond pas. Voir : sudo journalctl -u jpgd -n 50" >&2
fi

cat <<EOF

=============================================================================
  Installation terminée.

  Ouvrez MAINTENANT :  https://$DOMAIN/admin
  et faites la configuration (nom, indicatif, votre prénom, mot de passe commun).
  Tant que ce n'est pas fait, le premier visiteur pourrait le faire à votre place.

  Lien pour les jeunes :     https://$DOMAIN/
  Lien pour l'équipe :       https://$DOMAIN/admin

  Mettre à jour après un git push :   sudo bash $APP_DIR/deploy/update.sh
  Voir les journaux :                 sudo journalctl -u jpgd -f
  Sauvegardes quotidiennes :          $BACKUP_DIR
=============================================================================
EOF
