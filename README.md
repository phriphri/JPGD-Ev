# Suivi Évangélisation

Application web (mobile d'abord) pour enregistrer les personnes évangélisées et assurer leur suivi.

## Démarrer

Prérequis : **Node.js 22.13 ou plus récent** (aucune autre installation, pas de `npm install`).

```bash
npm start
```

- Version publique (évangélistes) : http://localhost:3000/
- Espace gestionnaire : http://localhost:3000/admin

Au premier lancement, ouvrez `/admin` pour créer le compte administrateur. Vous y indiquerez le nom de l'église et l'indicatif du pays (par exemple 243 ou 225), qui sert à transformer « 0812… » en numéro WhatsApp international.

## Fonctionnement

**Version publique** : l'évangéliste choisit une activité publiée, remplit la fiche de la personne et enchaîne sur la suivante. Son nom est mémorisé sur son téléphone. Si un numéro est déjà connu, la fiche existante est complétée au lieu de créer un doublon.

**Espace gestionnaire** :
- **Accueil** : statistiques (total, décisions, personnes à contacter, activité des 30 derniers jours, répartition par activité et par évangéliste).
- **Âmes** : recherche (nom, téléphone, quartier, notes), filtres (activité, situation, statut, sexe, âge, quartier, évangéliste, dates). Pour chaque personne : un bouton d'appel direct, un bouton WhatsApp et un journal de suivi (appels, visites, notes, statut).
- **Exports** : Excel (CSV), contacts téléphone (vCard) à importer puis à utiliser dans une liste de diffusion WhatsApp, et copie des numéros.
- **Activités** : créer, publier ou masquer une activité, avec le lien public à partager.
- **Rappels** : message WhatsApp personnalisé ({prenom}, {activite}, {date}, {heure}, {lieu}…) et bouton « Envoyer au suivant ». La progression est suivie.
- **Répartition** : les responsables confient les âmes par plages de numéros (N° 1 à 12 → Jean…), avec un récapitulatif prêt à envoyer dans le groupe WhatsApp.
- **Plus** : équipe (prénoms, responsables), mot de passe commun, paramètres, sauvegarde de la base.

## Accès

- **Toute l'église** enregistre les personnes rencontrées depuis la version publique (`/`), sans compte.
- **L'équipe d'évangélisation** se connecte sur `/admin` avec **son prénom** (tel qu'inscrit dans l'équipe) et le **mot de passe commun**. Tout le monde voit toutes les âmes, fait le suivi (appel, WhatsApp), exporte.
- **Les responsables** (en plus) : rédigent les activités et le message de rappel, gèrent l'équipe et le mot de passe commun, et **répartissent les âmes par numéro** (ex. N° 1 à 12 → Jean, N° 13 → Grâce).
- Chaque âme a un **numéro** (N°). Chacun retrouve les siennes avec le filtre « Mes âmes ».
- Changer le mot de passe commun déconnecte tout le monde sauf la personne qui l'a changé.

## Données

Tout est stocké dans le dossier `data/` :
- `data/evangelisation.db` : la base SQLite (âmes, activités, suivis, comptes) ;
- `data/photos/` : les photos et affiches des activités.

Pour une sauvegarde complète, copiez tout le dossier `data/`. Le bouton *Plus → Télécharger la sauvegarde* ne récupère que la base, sans les photos.

Variables d'environnement : `PORT` (3000 par défaut), `DB_PATH` et `UPLOAD_DIR` (photos).

## Mise en ligne

Pour que les évangélistes y accèdent depuis leur téléphone, hébergez l'application sur un serveur avec **disque persistant** (VPS, Railway avec volume, Render avec disque, etc.) et servez-la en **HTTPS**.
