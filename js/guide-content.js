/* Contenu du guide, de la politique de confidentialité et du règlement.
   Modifie les textes ici ; ils s'affichent dans « Découvrir la plateforme ». */
const p = (text) => ({ t: 'p', text });
const ul = (...items) => ({ t: 'ul', items });
const h3 = (text) => ({ t: 'h3', text });
const more = (summary, ...items) => ({ t: 'details', summary, items });

export const GUIDE = [
  { id: 'bienvenue', title: 'Bienvenue', blocks: [
    p('Cette plateforme est la maison numérique de l\'École des Lumières : un espace privé, réservé aux membres, pour suivre la vie de l\'École, prier, échanger et se soutenir. Elle est gratuite.'),
    h3('Comment on arrive ici'),
    ul('Tu crées ton compte (nom, prénoms, e-mail, mot de passe).', 'Un administrateur de l\'École valide ton inscription. Tu peux aussi nous prévenir par WhatsApp ou par e-mail pour aller plus vite.', 'Une fois validé(e), tu accèdes à tout. Seuls ton nom, tes prénoms et le fait d\'être né(e) de nouveau ou non sont obligatoires dans ton profil.'),
    h3('Le menu en un coup d\'œil'),
    ul('Accueil : la réunion du samedi, les prochaines réunions, les dernières annonces.', 'Réunions, Annonces, Sujets de prière : la vie de l\'École.', 'Commissions : de petits groupes d\'échange (Adorateurs, Prédicateurs et Enseignants, Intercesseurs, Bénévoles).', 'Mes frères et sœurs en Christ : l\'annuaire de la famille.', 'Mon réseau : tes frères et sœurs proches et vos messages privés.', 'Documents : livres, fichiers, vidéos et liens partagés.', 'Assistance : écrire en privé à l\'équipe.', 'L\'École et Soutenir l\'œuvre : présentation et dons.', 'Favoris : tout ce que tu as épinglé ou mis en favori.'),
    p('Astuce : sur téléphone, ouvre le menu avec le bouton en haut à gauche.'),
  ] },
  { id: 'profil', title: 'Mon profil et ma photo', blocks: [
    p('Dans « Mon profil », tu renseignes ce que tu veux partager. Seuls trois éléments sont obligatoires : ton nom, tes prénoms et si tu es né(e) de nouveau. Tout le reste est facultatif.'),
    ul('Photo de profil : facultative. Elle apparaît sur ton profil, dans l\'annuaire, dans les discussions et dans les commissions. Sans photo, tes initiales s\'affichent à la place.', 'À côté de chaque information, un bouton « Visible / Masqué » te laisse choisir si les autres membres la voient. Ton nom et tes prénoms restent toujours visibles.', 'Si tu masques ta photo, les autres membres voient tes initiales.', 'Tu peux modifier ton profil à tout moment.'),
    more('Que voient les administrateurs ?', 'Les administrateurs qui ont le droit « modifier les membres » voient et peuvent corriger toutes les informations de ton profil, même masquées, pour aider à la gestion de l\'École. Les autres administrateurs voient les mêmes choses que les membres.'),
  ] },
  { id: 'roles', title: 'Qui peut quoi', blocks: [
    h3('Le Fondateur'),
    p('Il a tous les droits. Il est le seul à décider ce que chaque administrateur peut faire. Il ne peut pas être retiré ni modifié depuis la plateforme. Il peut consulter les demandes d\'assistance (voir « Assistance »).'),
    h3('Les administrateurs'),
    p('Un administrateur n\'a aucun pouvoir par défaut. Le Fondateur lui coche, un par un, les droits qu\'il lui confie : valider les inscriptions, modifier les membres, programmer les réunions, publier des annonces, gérer les commissions, suivre les sujets de prière, modifier les réglages, exporter la liste des membres, gérer les documents, envoyer des messages privés, modifier les dons, modifier la présentation de l\'École, traiter l\'assistance. Le badge « Administrateur » est visible de tous.'),
    h3('Le responsable d\'une commission'),
    p('Chaque commission peut avoir un responsable. Il accepte ou refuse les demandes d\'adhésion, retire des personnes, épingle des messages pour tous, passe le groupe en « mode annonces » et supprime des messages du groupe. Le Fondateur et les administrateurs ayant le droit « commissions » ont les mêmes pouvoirs.'),
    p('Le responsable peut nommer un ou plusieurs sous-responsables, qui gèrent la commission avec lui. Un sous-responsable ne peut ni retirer le responsable ni retirer un autre sous-responsable. Le Fondateur a le dernier mot sur le responsable et les sous-responsables.'),
    p('Dans un groupe, le créateur peut nommer d\'autres administrateurs. Seul le créateur peut révoquer ou retirer un administrateur, et supprimer le groupe.'),
    h3('Les membres'),
    p('Chaque membre gère son profil, ses échanges, son réseau, ses épingles et ses favoris, et peut poster des sujets de prière.'),
  ] },
  { id: 'vie', title: 'Réunions, annonces et prière', blocks: [
    ul('Réunion hebdomadaire : chaque samedi de 21 h à 23 h sur Google Meet (heure de Ouagadougou). Ton heure locale est indiquée.', 'Réunions spéciales : programmées par l\'administration, avec date, heure, durée prévue « à la conduite du Saint-Esprit », type, intervenant et lien.', 'Annonces : publiées par l\'administration. Une annonce épinglée par l\'administration reste en haut pour tous.', 'Épingler pour soi : sur une annonce, un document ou une réunion, le bouton d\'épingle la place en haut de ta propre liste. Les autres ne le voient pas.'),
    h3('Sujets de prière'),
    ul('Tu peux déposer un sujet en le gardant anonyme : personne ne voit ton nom, administrateurs et Fondateur compris.', 'Si tu autorises l\'affichage de ton nom, il est vu par ceux qui ont accès aux sujets (les Intercesseurs et les administrateurs ayant le droit « prières »).', 'Tu peux supprimer tes propres sujets.'),
  ] },
  { id: 'commissions', title: 'Commissions (groupes)', blocks: [
    p('Une commission est un petit groupe d\'échange : tu y demandes ton adhésion, le responsable (ou l\'administration) l\'accepte, puis tu peux écrire, envoyer des fichiers, des images, des vidéos, des notes vocales et des liens.'),
    ul('Qui lit le groupe ? Les membres acceptés, le responsable, le Fondateur et les administrateurs ayant le droit « commissions ».', 'Mode annonces : le responsable peut empêcher les autres d\'écrire jusqu\'à nouvel ordre ; les membres lisent seulement.', 'Le responsable peut épingler un message pour tous, retirer un membre et supprimer un message du groupe.', 'Tu peux quitter une commission à tout moment.'),
  ] },
  { id: 'reseau', title: 'Mon réseau et messages privés', blocks: [
    p('Ton réseau, ce sont tes frères et sœurs proches. Pour ajouter quelqu\'un, ouvre sa fiche dans « Mes frères et sœurs en Christ » puis « Ajouter à mon réseau ». La personne reçoit une invitation.'),
    ul('Si elle accepte, tu es prévenu(e) : elle fait désormais partie de ton réseau et vous pouvez échanger sans limite.', 'Si elle refuse, tu n\'en es pas informé(e). L\'invitation reste simplement sans réponse.', 'Avant d\'être dans le réseau l\'un de l\'autre, vous pouvez vous écrire 10 messages chacun au maximum.', 'Tu peux retirer quelqu\'un de ton réseau en silence : l\'autre personne ne voit aucun changement, mais plus aucun message ne lui parvient. Si tu la réajoutes et qu\'elle t\'avait déjà accepté(e), le lien est rétabli aussitôt ; si vous vous êtes retirés mutuellement, il faut accepter de nouveau.', 'Les administrateurs, Fondateur compris, peuvent être ajoutés à un réseau comme n\'importe qui, et peuvent aussi refuser.'),
    more('Qui peut lire mes messages privés ?', 'Dans la plateforme, personne d\'autre que toi et ton correspondant : aucun administrateur, pas même le Fondateur, n\'a d\'écran ou de fonction pour les lire. Voir la politique de confidentialité pour la limite technique.'),
  ] },
  { id: 'messages', title: 'Écrire, modifier, supprimer, épingler', blocks: [
    p('Toutes les discussions (messages privés, assistance, commissions) fonctionnent de la même manière.'),
    ul('Écrire : texte, emojis, fichiers, images, vidéos (25 Mo maximum par fichier, 3 par message) et notes vocales (bouton micro, 5 minutes maximum).', 'Options d\'un message : le bouton « ⋯ » (ou survol) ouvre le menu.', 'Modifier : seulement tes propres messages texte. Une confirmation est demandée et la mention « modifié » apparaît.', 'Supprimer : « pour moi » (il disparaît seulement chez toi) ou « pour tous » (pour tes propres messages : il est remplacé par « Ce message a été supprimé »). Une confirmation est toujours demandée.', 'Épingler : pour toi seul, ou « pour nous deux » dans une discussion privée. Dans un groupe ou une commission, le responsable (et l\'administration) peut épingler pour tous et supprimer n\'importe quel message pour tous.', 'Favoris : l\'étoile garde un message à portée de main. Retrouve tes épingles et favoris dans « Favoris ».'),
  ] },
  { id: 'assistance', title: 'Assistance', blocks: [
    p('Besoin d\'aide, d\'une prière, d\'un renseignement ? Écris à l\'équipe depuis « Assistance ». Tu verras toujours « L\'équipe de l\'École » : tu ne sais pas quel administrateur te répond.'),
    ul('Ta demande est visible par les administrateurs à qui le Fondateur a donné l\'accès à l\'assistance.', 'Dès que l\'un d\'eux la prend en charge, les autres ne la voient plus.', 'Le Fondateur peut consulter toutes les demandes et les réponses données, à tout moment, sans que cela se voie. Ceci est volontaire : l\'assistance est un échange avec l\'équipe, pas un message privé entre deux personnes.', 'L\'équipe peut aussi t\'envoyer un message privé ou un document : tu le retrouves dans « Assistance » et tu peux répondre.'),
  ] },
  { id: 'documents', title: 'Documents et soutien à l\'œuvre', blocks: [
    ul('Documents : livres, PDF, Word, PowerPoint, Excel, vidéos, images ou liens, parfois classés par dossier. Tous les membres peuvent les ouvrir ; seuls l\'administration (avec le droit « documents ») peut les ajouter, modifier ou supprimer.', 'Soutenir l\'œuvre : le texte d\'encouragement, les numéros et l\'affiche de don. Seuls le Fondateur et les administrateurs ayant le droit « dons » peuvent les modifier, et chaque modification est enregistrée avec son auteur. Vérifie toujours un numéro ici même avant de donner : personne ne te le demandera par message privé.'),
  ] },
  { id: 'confidentialite', title: 'Politique de confidentialité', blocks: [
    p('Cette politique explique quelles données sont collectées, qui les voit, comment elles sont protégées et comment tu gardes la main. En créant ton compte, tu déclares l\'avoir lue.'),
    h3('Les données que nous conservons'),
    ul('Obligatoires : nom, prénoms, adresse e-mail (pour la connexion), mot de passe (stocké chiffré, jamais lisible), et le fait d\'être né(e) de nouveau ou non.', 'Facultatives : photo, date de naissance, nationalité, pays de résidence, contacts (avec indicatif), profession, études, ministère, services, « un mot sur moi ».', 'Ce que tu publies : sujets de prière, messages, fichiers, notes vocales, demandes d\'adhésion aux commissions, demandes d\'assistance.', 'Tes réglages de visibilité, tes épingles et favoris (visibles de toi seul), la date à laquelle tu as accepté cette politique.'),
    h3('Qui voit quoi'),
    ul('Les autres membres voient ton nom, tes prénoms et uniquement les informations que tu as choisi de rendre visibles.', 'Les administrateurs ayant le droit « modifier les membres » et le Fondateur voient toutes les informations de ton profil.', 'Tes messages privés (réseau) : seules les deux personnes concernées.', 'L\'assistance : les administrateurs autorisés et le Fondateur.', 'Les groupes de commission : les membres du groupe, son responsable, le Fondateur et les administrateurs ayant le droit « commissions ».', 'Les sujets de prière anonymes : l\'auteur est caché à tous, administrateurs compris.', 'Les exports de la liste des membres (PDF, Word, Excel) ne sont possibles que pour le Fondateur et les administrateurs ayant le droit « exporter ». Chaque export est enregistré et consultable par le Fondateur.'),
    h3('Hébergement et sécurité'),
    ul('Le site est publié sur GitHub Pages ; les données sont hébergées chez Supabase, sur des serveurs en Europe (Irlande).', 'Les échanges sont chiffrés en transit (HTTPS). Les règles d\'accès sont appliquées par la base de données elle-même, pas seulement par l\'écran.', 'Limite à connaître : les messages privés ne sont pas chiffrés de bout en bout. Techniquement, la personne qui administre l\'hébergement de la plateforme (le Fondateur) a accès à la base de données brute. Il s\'engage à ne pas consulter les messages privés des membres et à ne s\'en servir en aucun cas.', 'Garde ton mot de passe pour toi et déconnecte-toi sur un appareil partagé.'),
    h3('Connexion avec Google'),
    p('Si tu choisis « Continuer avec Google », Google nous transmet seulement ton nom et ton adresse e-mail, pour créer ton compte et te connecter. Nous n\'avons pas accès à ton mot de passe Google ni à tes autres données Google, et nous ne les partageons avec personne.'),
    h3('Tes droits'),
    ul('Corriger ou compléter tes informations à tout moment dans « Mon profil ».', 'Choisir ce qui est visible, ou retirer ta photo.', 'Supprimer tes messages (pour toi ou pour tous) et tes sujets de prière.', 'Demander la suppression de ton compte et de tes données en contactant le Fondateur (WhatsApp ou e-mail indiqués sur l\'écran de connexion).'),
    more('Que devient un message supprimé « pour tous » ?', 'Son texte est effacé de la base de données et remplacé par « Ce message a été supprimé ». Les fichiers qui y étaient joints ne sont plus accessibles depuis la plateforme ; ils peuvent subsister techniquement sur le stockage jusqu\'à leur purge par le Fondateur.'),
    h3('Utilisation des données'),
    p('Tes données servent uniquement à la vie de l\'École des Lumières. Elles ne sont ni vendues, ni cédées à des tiers à des fins commerciales, et ne servent à aucune publicité.'),
  ] },
  { id: 'reglement', title: 'Règlement', blocks: [
    p('Ce règlement protège la communauté. En utilisant la plateforme, chaque membre s\'y engage.'),
    ul('Respect : on s\'exprime avec amour, respect et dans l\'esprit de l\'École. Pas d\'insulte, de moquerie, de harcèlement ni de menace.', 'Confidentialité : ce que les autres te confient (sujets de prière, informations de profil, messages) reste entre frères et sœurs. Ne le partage pas en dehors de la plateforme sans l\'accord de la personne.', 'Contacts : les numéros et e-mails visibles servent à la vie de l\'École, pas à la publicité, à la vente ou à la sollicitation.', 'Contenus : pas de contenu illégal, indécent, violent ou contraire à la foi chrétienne que l\'École défend, ni de publicité ou de spam.', 'Argent : seules les coordonnées publiées dans « Soutenir l\'œuvre » sont officielles. Méfie-toi de toute autre demande d\'argent et signale-la.', 'Honnêteté : une seule personne par compte ; ne te fais pas passer pour quelqu\'un d\'autre.', 'Signalement : tout abus se signale à l\'équipe via « Assistance ».'),
    h3('Modération'),
    ul('Le responsable d\'une commission, le Fondateur et les administrateurs concernés peuvent supprimer un message contraire au règlement dans les espaces qu\'ils gèrent.', 'En cas de manquement grave ou répété, l\'accès d\'un membre peut être suspendu ou retiré par l\'administration, après avertissement lorsque c\'est possible.'),
    p('Le Fondateur et l\'administration s\'engagent, de leur côté, à n\'utiliser leurs droits que pour le bon fonctionnement de l\'École et le bien des membres.'),
  ] },
];
