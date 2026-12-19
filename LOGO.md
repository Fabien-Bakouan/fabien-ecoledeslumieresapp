# Changer le logo de l'École des Lumières

Le logo est utilisé partout (écran de connexion, menu, icône de l'application, notifications, images de verset).

## Le plus simple
Remplace ces 3 fichiers dans le dossier `assets/` sur GitHub, **en gardant exactement le même nom** :

| Fichier | Taille | Sert à |
|---|---|---|
| `assets/logo.png` | 512 × 512 px | logo affiché sur le site, icône de l'application |
| `assets/logo-192.png` | 192 × 192 px | icône sur l'écran d'accueil, notifications, posts |
| `assets/favicon-64.png` | 64 × 64 px | petite icône de l'onglet du navigateur |

Sur GitHub : ouvre le dossier `assets`, clique sur le fichier → icône crayon / « … » → *Upload files* et dépose la nouvelle image avec le même nom → *Commit changes*. Le site se met à jour en 1 à 2 minutes.

Une image carrée en PNG, avec le logo bien centré, donne le meilleur résultat.

## Ou demander à Claude
Envoie le nouveau logo dans le projet : Claude prépare les 3 tailles et les met en ligne.

## Pour un développeur
Les chemins sont réglés dans `js/config.js` (`LOGO`, `LOGO_SMALL`), dans `manifest.webmanifest` (icônes de l'application), `index.html` (favicon) et `sw.js` (icône des notifications).
