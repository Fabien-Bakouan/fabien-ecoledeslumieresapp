# École des Lumières : application web

Cette app web est dédiée uniquement aux appelés de Dieu de l'École des Lumières. Connaître Christ et le faire connaître, c'est là notre mission !

Ce document s'adresse à un développeur qui reprend le code sans l'avoir écrit. Il explique où se trouve chaque partie, comment la base fonctionne et comment mettre en ligne.

---

## 1. Vue d'ensemble

| Élément | Technologie | Où |
|---|---|---|
| Site (interface) | HTML, CSS et JavaScript « vanilla » (modules ES), **sans build** ni framework | ce dépôt, servi par **GitHub Pages** |
| Base de données, comptes, fichiers | **Supabase** (PostgreSQL + Auth + Storage), projet `goccsmugyxyygcpqhfhq` | tableau de bord Supabase |
| Notifications téléphone | Web Push (service worker `sw.js`) + fonction Edge `send-push` | `js/push.js`, `supabase/functions/` |
| E-mails (confirmation d'inscription) | SMTP **Brevo**, réglé dans Supabase › Authentication › SMTP | tableau de bord Supabase |
| Connexion Google | Google Cloud (client OAuth Web) + Supabase › Sign In / Providers › Google | consoles Google et Supabase |

Adresse du site : https://fabien-bakouan.github.io/fabien-ecoledeslumieresapp/

Principe de sécurité : **le navigateur n'est pas fiable**. Toute règle (qui peut lire, écrire, administrer) est appliquée **dans la base** par les politiques RLS et par des fonctions SQL `SECURITY DEFINER`. Le code JavaScript ne fait qu'afficher. La clé « anon » de `js/config.js` est publique par conception.

---

## 2. Arborescence

```
index.html            page unique de l'application (CSP stricte dans la balise <meta>)
404.html              page « introuvable » (renvoie à l'accueil)
confidentialite.html  politique de confidentialité publique (exigée par Google)
manifest.webmanifest  appli installable (PWA) : nom, icônes, couleurs
sw.js                 service worker : notifications push (pas de cache hors ligne)
version.json          numéro de version, à changer à chaque mise en ligne (voir §6)
changelog.json        nouveautés montrées aux membres après une mise à jour (voir §6)
LOGO.md               comment changer le logo
assets/               logo (512 px), logo-192, favicon
css/
  style.css           styles de base, composants, discussions, administration…
  theme.css           couleurs riches, mode nuit, animations, Bible
  legal.css           pages confidentialite.html et 404.html
data/bible/{lsg,kjv}/N.json   texte biblique (Louis Segond 1910, Darby 1885, Martin 1744, King James), domaine public, un fichier par livre (1 à 66)
js/                   code de l'application (voir §3)
supabase/             référence de la base (voir §4)
schema.sql, upgrade-v*.sql    anciens scripts SQL, gardés pour l'historique
```

---

## 3. Le code JavaScript (`js/`)

Aucun outil de compilation : chaque fichier est un module chargé tel quel par le navigateur. Pour tester en local, servez le dossier avec n'importe quel serveur statique, par exemple `npx serve .` ou `python3 -m http.server`, puis ouvrez `http://localhost:…/`.

### Fichiers communs

| Fichier | Rôle |
|---|---|
| `config.js` | **Seul fichier de réglages** : URL et clé publique Supabase, fuseau horaire des réunions, clé VAPID publique, chemins du logo. |
| `app.js` | Point d'entrée : connexion / inscription, liste des pages (`ROUTES`), menu, barre du bas, routeur par `#/page`, compteurs (pastilles), garde de la page Administration. |
| `api.js` | **Tous les appels à Supabase** (tables et fonctions RPC). Pour savoir quelle fonction SQL une page utilise, cherchez ici. |
| `state.js` | État global (`state.me` = profil connecté) et `can(droit)` pour les droits d'admin. |
| `util.js` | `h()` (création d'éléments HTML), icônes SVG (`ICONS`), fenêtres (`openModal`), toasts, dates. |
| `ui.js` | Composants réutilisés : avatar, en-tête de page, écran de discussion. |
| `chat.js` | Fil de messages commun aux discussions privées, groupes et commissions (envoi, vocal, épingles, coches de lecture). |
| `attach.js` | Pièces jointes : choix, envoi vers Storage, lecteur de note vocale, aperçus. |
| `image.js` | Réduit les photos avant l'envoi. |
| `post-social.js` | Réactions emoji et commentaires sous les posts. |
| `push.js` | Abonnement aux notifications, détection iPhone/Android/navigateur intégré, installation. |
| `updates.js` | Compare `version.json` et propose « Mettre à jour » ; « tirer vers le bas » pour actualiser. |
| `theme.js` | Mode clair / nuit / auto (stocké dans le navigateur). |
| `i18n.js`, `i18n-en.js` | Version anglaise (voir §7). |
| `data.js` | Listes fixes : droits d'administration (`PERMS`), types de réunion, pays… |
| `bible.js` | Chargement des livres bibliques et noms des livres. |
| `rich.js`, `export-doc.js` | Texte mis en forme (méditations, enseignements) et export Word / PDF. |
| `verse-image.js` | Image du verset à partager (canvas). |
| `guide-content.js` | Textes du guide, de la confidentialité et du règlement. |

### Une page = un fichier dans `js/views/`

| Page (adresse) | Fichier |
|---|---|
| Accueil, Réunions, Annonces (`#/accueil`, `#/reunions`, `#/annonces`) | `home.js` |
| Posts (`#/posts`) | `posts.js` (+ `post-social.js`) |
| Sujets de prière | `prayer.js` |
| La Bible | `bible.js` |
| Mes méditations, Méditation du jour | `meditations.js`, `daily.js` |
| Enseignements, Louange | `teachings.js`, `worship.js` |
| Notifications | `notices.js` |
| Discussions privées (`#/reseau`) | `network.js` |
| Mes groupes (et demandes de création) | `groups.js` |
| Commissions | `commissions.js` |
| Annuaire des membres | `directory.js` |
| Assistance | `support.js` |
| Documents, Favoris | `library.js`, `favorites.js` |
| L'École, Guide, WhatsApp | `about.js`, `guide.js`, `whatsapp.js` |
| Soutenir l'œuvre (dons) | `donate.js` |
| Mon profil | `profile.js` |
| Application et notifications | `install.js` |
| Administration (onglets) | `admin.js` (+ `reports.js`, `staff.js`, `export.js`) |

Règles de style du code :
- La CSP interdit les scripts et styles « inline » : pas d'attribut `style="…"` ni de `onclick="…"` dans le HTML. On passe par des classes CSS, ou `element.style.setProperty()` en JavaScript.
- Avant de publier, vérifiez la syntaxe d'un fichier avec `node --input-type=module --check < js/fichier.js`.

---

## 4. La base Supabase

### Rôles et droits
- Table `profiles` : un profil par compte. `status` = `pending` (en attente de validation), `approved` ou `rejected`. `role` = `member` ou `admin`.
- `is_super = true` : le **Fondateur**, qui a tous les droits.
- Un autre admin n'a que les droits cochés dans `permissions` (JSON), par exemple `members_approve`, `moderation`, `documents`, `groups`, `gifts`. La liste est dans `js/data.js` (`PERMS`).
- Fonctions SQL d'aide : `is_approved()`, `is_super()`, `has_perm('droit')`.

### Tables principales (schéma `public`)

| Sujet | Tables |
|---|---|
| Comptes | `profiles`, `settings` (réglages du site), `site_pages` |
| Discussions privées | `dm_messages` (avec `read_at`, `received_at`, `played_at` pour les coches), `network_pairs`, `user_marks` (épingles et favoris personnels) |
| Groupes | `mgroups`, `mgroup_members`, `mgroup_messages`, `mgroup_requests` (demandes validées par un admin) |
| Commissions | `commissions`, `commission_members`, `commission_messages` |
| Contenus | `announcements`, `library_items` (posts et documents), `post_reactions`, `post_comments`, `comment_likes`, `meetings`, `teachings`, `songs`, `daily_items`, `meditations`, `meditation_shares`, `bible_highlights`, `prayer_requests` |
| Notifications | `notifications` (messages système à un membre), `broadcasts` + `broadcast_reads` (envois des admins), `activity` + `activity_seen` (fil « Nouveautés ») |
| Téléphone | `push_subscriptions`, `push_prefs` |
| Assistance, modération | `support_tickets`, `support_messages`, `reports` |
| Dons | `donation_info`, `donation_audit`, `gift_reports` |
| Export | `export_audit` |

Schéma `private` (invisible depuis le navigateur) : `push_config` (**clés secrètes** des notifications), `push_reminders`, `file_trash` (fichiers à effacer), `storage_history` et `storage_alert` (suivi de l'espace utilisé).

### Fonctions SQL
Presque toutes les actions passent par des fonctions RPC (`send_dm`, `get_network`, `create_mgroup`, `decide_mgroup_request`, `add_post_comment`, `get_counters`…). Leur code complet, tel qu'il est en ligne, est dans **`supabase/functions-snapshot.sql`**. La base en ligne fait foi : régénérez ce fichier après des changements importants (requête sur `pg_get_functiondef`).

### Fichiers (Storage)
Buckets : `avatars` (photos de profil), `chat` (discussions, assistance, dons), `content` (annonces, enseignements, louange), `library` (posts et documents), `site` (affiche des dons). Quand un message ou un contenu est supprimé « pour tous », un déclencheur met ses fichiers dans `private.file_trash`, puis la fonction Edge `cleanup-files` les efface.

### Fonctions Edge (`supabase/functions/`)
- `send-push` : envoie les notifications Web Push. Appelée uniquement par la base (`private.push_send`, via `pg_net`), protégée par l'en-tête `x-push-secret`.
- `cleanup-files` : vide la corbeille de fichiers chaque heure.

Les deux ont `verify_jwt` désactivé et vérifient elles-mêmes le secret. Déploiement : `supabase functions deploy <nom>` (CLI Supabase) ou depuis le tableau de bord.

### Tâches planifiées (`pg_cron`)
| Nom | Fréquence | Rôle |
|---|---|---|
| `edl-reminders` | toutes les 5 min | rappels de réunion (1 h avant et au début) |
| `edl-file-cleanup` | chaque heure | appelle `cleanup-files` |
| `edl-storage` | chaque heure | relevé de l'espace utilisé + alerte au Fondateur |

### Notifications : le chemin complet
1. Une action insère une ligne dans `notifications` ou `activity` (déclencheurs SQL).
2. Les déclencheurs `private.trg_push` / `private.trg_activity` appellent `private.push_send(…)`.
3. `push_send` appelle la fonction Edge `send-push`, qui envoie aux téléphones abonnés (`push_subscriptions`) selon les préférences (`push_prefs`).
4. Sur le téléphone, `sw.js` affiche la notification et ouvre la bonne page au toucher.

### Modifier la base
- Écrivez le changement en SQL dans `supabase/migrations/vNN_nom.sql`, puis exécutez-le dans Supabase › SQL Editor (ou avec la CLI).
- Toujours : `alter table … enable row level security`, et des fonctions `security definer set search_path = public` qui **vérifient les droits au début** (`is_approved()`, `has_perm()`…).
- Retirez l'exécution aux anonymes : `revoke all on function … from public, anon; grant execute … to authenticated;`.

---

## 5. Secrets : où ils sont (jamais dans ce dépôt)

Le dépôt est **public**. N'y mettez jamais de mot de passe ni de clé secrète.

| Secret | Où il est rangé |
|---|---|
| Clé VAPID privée et secret des notifications | table `private.push_config` dans Supabase |
| Clé SMTP Brevo | Supabase › Authentication › SMTP Settings |
| Secret du client Google | Supabase › Authentication › Sign In / Providers › Google |
| Clé `service_role` Supabase | Supabase › Project Settings › API (utilisée seulement par les fonctions Edge, fournie automatiquement) |

La clé `anon` et la clé VAPID **publique** de `js/config.js` sont publiques par nature.

Pour donner accès à quelqu'un : invitez-le avec son propre compte (GitHub › Settings › Collaborators ; Supabase › Organization › Team). Ne partagez jamais vos mots de passe.

---

## 6. Mettre en ligne

GitHub Pages publie automatiquement la branche **`main`** (une à deux minutes après chaque envoi).

1. Faites vos changements et vérifiez-les en local.
2. **Changez `version.json`** (par exemple `{"v":"20261219143000"}`, date et heure). Sans cela, l'appli installée sur les téléphones ne propose pas la mise à jour.
3. **Ajoutez les nouveautés** en tête de `changelog.json`, avec le **même `v`** que `version.json` : `{ "v": "…", "date": "AAAA-MM-JJ", "title": "…", "items": [["icône", "texte"], …] }`. Les icônes sont les noms de `ICONS` dans `js/util.js`. Les membres voient ces nouveautés dans le bandeau « Mettre à jour », puis une fois dans « Quoi de neuf ? » après la mise à jour. Une mise à jour sans entrée dans `changelog.json` n'affiche rien.
4. `git commit` puis `git push origin main`.
5. Vérifiez dans l'onglet **Actions** du dépôt que le déploiement « pages build and deployment » est vert.

Pour revenir en arrière : `git revert <commit>` puis `git push`.

**Vitesse de chargement.** `index.html` précharge tous les modules (`<link rel="modulepreload">`) pour que le navigateur les télécharge en même temps. Si vous **ajoutez ou renommez un fichier dans `js/`**, ajoutez sa ligne `modulepreload` dans `index.html` (sans elle, le site marche quand même, juste un peu plus lentement). La bibliothèque Supabase est copiée dans `js/vendor/supabase.js` (version 2.45.4) au lieu d'être chargée depuis un CDN. Le service worker (`sw.js`) garde sur l'appareil les photos venant du stockage Supabase (leurs noms de fichiers sont uniques) ; ce cache est effacé à la déconnexion.

Si un changement touche aussi la base, appliquez d'abord la migration SQL, puis publiez le code.

---

## 7. Version anglaise

`js/i18n.js` traduit l'écran à la volée : il observe la page et remplace chaque texte français par sa traduction trouvée dans `js/i18n-en.js` (un dictionnaire dont la **clé est le texte français exact**). Les textes avec un nombre (« 3 commentaires ») passent par les expressions régulières `PATTERNS` de `i18n.js`.

Tout nouveau texte d'interface doit être ajouté dans `i18n-en.js`. Sinon il reste en français dans la version anglaise. Les contenus écrits par les membres ne sont pas traduits.

---

## 8. Changer le logo, les couleurs, les textes

- Logo : voir `LOGO.md` (remplacer les 3 fichiers de `assets/`).
- Couleurs et mode nuit : variables CSS au début de `css/theme.css`.
- Textes du guide et du règlement : `js/guide-content.js`.
- Réglages modifiables sans code (lien Meet, WhatsApp, etc.) : page Administration › Réglages du site.
