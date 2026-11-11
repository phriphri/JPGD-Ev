# Mise en ligne sur Oracle Cloud (offre « Always Free »)

Résultat : un serveur gratuit, allumé 24 h/24, avec un lien HTTPS fixe pour les jeunes et l'équipe,
et une sauvegarde automatique quotidienne de la base.

Durée : environ 30 minutes la première fois.

---

## Étape 1 — Créer le compte Oracle Cloud

1. Aller sur **https://www.oracle.com/cloud/free/** → *Start for free*.
2. **Région d'origine (Home Region)** : choisir la plus proche de vos utilisateurs.
   ⚠️ Elle ne peut **plus être changée** ensuite, et les ressources gratuites n'existent que dans celle-ci.
3. Une carte bancaire est demandée pour vérifier l'identité : rien n'est débité tant qu'on reste dans l'offre gratuite.

## Étape 2 — Créer le serveur (« instance »)

Menu ☰ → **Compute → Instances → Create instance**.

| Réglage | Valeur |
|---|---|
| Name | `jpgd` |
| Image | **Canonical Ubuntu 22.04** (ou 24.04) |
| Shape | **VM.Standard.A1.Flex** (Ampere, 1 OCPU, 6 Go) — badge *Always Free eligible*. S'il est indisponible (« Out of capacity »), prendre **VM.Standard.E2.1.Micro** : largement suffisant pour cette application. |
| Networking | laisser par défaut, **Assign a public IPv4 address** coché |
| Add SSH keys | **Generate a key pair for me** → **Save private key** (fichier `.key`, à garder précieusement : c'est la clé du serveur) |

Cliquer **Create**, attendre l'état **Running**, puis noter l'**adresse IP publique** (ex. `141.145.12.34`).

## Étape 3 — Ouvrir les ports web (80 et 443) côté Oracle

Sur la page de l'instance : **Subnet** → **Security Lists** → *Default Security List* → **Add Ingress Rules** :

| Source CIDR | Protocole | Port de destination |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

(Le pare-feu interne du serveur est ouvert automatiquement par le script de l'étape 5.)

## Étape 4 — Se connecter au serveur depuis Windows

Dans PowerShell (remplacer le chemin de la clé et l'IP) :

```powershell
# La clé ne doit être lisible que par vous, sinon SSH la refuse
icacls "C:\chemin\ssh-key.key" /inheritance:r /grant:r "$($env:USERNAME):(R)"
ssh -i "C:\chemin\ssh-key.key" ubuntu@141.145.12.34
```

Répondre `yes` à la première connexion. Vous êtes maintenant **sur le serveur** (l'invite devient `ubuntu@jpgd:~$`).

## Étape 5 — Récupérer le code (dépôt privé) et installer

Sur le serveur :

```bash
# 1. Créer une clé « de déploiement » (lecture seule) pour GitHub
ssh-keygen -t ed25519 -f ~/.ssh/jpgd_deploy -N "" -C "serveur-jpgd"
printf 'Host github.com\n  IdentityFile ~/.ssh/jpgd_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
cat ~/.ssh/jpgd_deploy.pub
```

Copier la ligne affichée, puis sur GitHub : dépôt **JPGD-Ev → Settings → Deploy keys → Add deploy key**,
coller, titre `serveur-jpgd`, **ne pas cocher** *Allow write access* → *Add key*.

```bash
# 2. Cloner le projet
sudo mkdir -p /opt/jpgd && sudo chown ubuntu: /opt/jpgd
git clone git@github.com:phriphri/JPGD-Ev.git /opt/jpgd/app

# 3. Installer (remplacer par VOTRE IP, suivie de .sslip.io)
sudo bash /opt/jpgd/app/deploy/setup.sh 141.145.12.34.sslip.io
```

`<IP>.sslip.io` est un nom de domaine gratuit qui pointe automatiquement vers votre IP :
il permet d'avoir le **HTTPS** (cadenas) sans acheter de domaine.

## Étape 6 — Configurer tout de suite

Ouvrir **https://141.145.12.34.sslip.io/admin** et faire la configuration
(JPGD, indicatif, votre prénom, mot de passe commun).
⚠️ À faire immédiatement : tant que ce n'est pas fait, n'importe qui ouvrant ce lien pourrait choisir le mot de passe.

---

## Au quotidien

| Besoin | Commande (sur le serveur) |
|---|---|
| Mettre à jour après un `git push` | `sudo bash /opt/jpgd/app/deploy/update.sh` |
| Voir si l'application tourne | `systemctl status jpgd` |
| Lire les journaux | `sudo journalctl -u jpgd -f` |
| Redémarrer | `sudo systemctl restart jpgd` |
| Sauvegardes (1 par jour, 14 jours) | `ls /var/lib/jpgd/sauvegardes` |

**Récupérer une sauvegarde sur votre PC** (depuis PowerShell) :

```powershell
scp -i "C:\chemin\ssh-key.key" ubuntu@141.145.12.34:/var/lib/jpgd/sauvegardes/jpgd-2026-11-20.db .
```

Le fichier s'ouvre ensuite dans VS Code avec l'extension SQLite Viewer.

## Où sont les choses sur le serveur

| Élément | Emplacement |
|---|---|
| Code (copie du dépôt GitHub) | `/opt/jpgd/app` |
| Base de données | `/var/lib/jpgd/evangelisation.db` |
| Photos des activités | `/var/lib/jpgd/photos` |
| Sauvegardes quotidiennes | `/var/lib/jpgd/sauvegardes` |

Les données sont **hors du dossier du code** : une mise à jour ne peut jamais les effacer.
