export const COUNTRIES = [
  ['Afrique du Sud','+27'],['Albanie','+355'],['Algérie','+213'],['Allemagne','+49'],['Angola','+244'],
  ['Arabie saoudite','+966'],['Argentine','+54'],['Australie','+61'],['Autriche','+43'],['Bangladesh','+880'],
  ['Belgique','+32'],['Bénin','+229'],['Bolivie','+591'],['Botswana','+267'],['Brésil','+55'],['Bulgarie','+359'],
  ['Burkina Faso','+226'],['Burundi','+257'],['Cameroun','+237'],['Canada','+1'],['Cap-Vert','+238'],
  ['Centrafrique','+236'],['Chili','+56'],['Chine','+86'],['Colombie','+57'],['Comores','+269'],
  ['Congo (Brazzaville)','+242'],['Congo (RDC)','+243'],['Corée du Sud','+82'],['Côte d\'Ivoire','+225'],
  ['Croatie','+385'],['Cuba','+53'],['Danemark','+45'],['Djibouti','+253'],['Égypte','+20'],
  ['Émirats arabes unis','+971'],['Équateur','+593'],['Érythrée','+291'],['Espagne','+34'],['États-Unis','+1'],
  ['Éthiopie','+251'],['Finlande','+358'],['France','+33'],['Gabon','+241'],['Gambie','+220'],['Ghana','+233'],
  ['Grèce','+30'],['Guinée','+224'],['Guinée équatoriale','+240'],['Guinée-Bissau','+245'],['Haïti','+509'],
  ['Hongrie','+36'],['Inde','+91'],['Indonésie','+62'],['Irak','+964'],['Iran','+98'],['Irlande','+353'],
  ['Israël','+972'],['Italie','+39'],['Jamaïque','+1'],['Japon','+81'],['Jordanie','+962'],['Kenya','+254'],
  ['Koweït','+965'],['Liban','+961'],['Liberia','+231'],['Libye','+218'],['Luxembourg','+352'],
  ['Madagascar','+261'],['Malaisie','+60'],['Malawi','+265'],['Mali','+223'],['Maroc','+212'],['Maurice','+230'],
  ['Mauritanie','+222'],['Mexique','+52'],['Mozambique','+258'],['Namibie','+264'],['Népal','+977'],
  ['Niger','+227'],['Nigeria','+234'],['Norvège','+47'],['Nouvelle-Zélande','+64'],['Ouganda','+256'],
  ['Pakistan','+92'],['Paraguay','+595'],['Pays-Bas','+31'],['Pérou','+51'],['Philippines','+63'],
  ['Pologne','+48'],['Portugal','+351'],['Qatar','+974'],['République dominicaine','+1'],['République tchèque','+420'],
  ['Roumanie','+40'],['Royaume-Uni','+44'],['Russie','+7'],['Rwanda','+250'],['Sao Tomé-et-Principe','+239'],
  ['Sénégal','+221'],['Serbie','+381'],['Seychelles','+248'],['Sierra Leone','+232'],['Singapour','+65'],
  ['Somalie','+252'],['Soudan','+249'],['Sri Lanka','+94'],['Suède','+46'],['Suisse','+41'],['Syrie','+963'],
  ['Tanzanie','+255'],['Tchad','+235'],['Thaïlande','+66'],['Togo','+228'],['Tunisie','+216'],['Turquie','+90'],
  ['Ukraine','+380'],['Uruguay','+598'],['Venezuela','+58'],['Vietnam','+84'],['Zambie','+260'],['Zimbabwe','+263'],
].map(([name, dial]) => ({ name, dial })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));

export const NATIONALITIES = ['Algérien(ne)','Américain(e)','Angolais(e)','Belge','Béninois(e)','Burkinabè','Burundais(e)',
  'Camerounais(e)','Canadien(ne)','Centrafricain(e)','Comorien(ne)','Congolais(e)','Égyptien(ne)','Éthiopien(ne)',
  'Français(e)','Gabonais(e)','Ghanéen(ne)','Guinéen(ne)','Haïtien(ne)','Ivoirien(ne)','Kényan(e)','Libanais(e)',
  'Malgache','Malien(ne)','Marocain(e)','Mauricien(ne)','Mauritanien(ne)','Nigérian(e)','Nigérien(ne)','Ougandais(e)',
  'Rwandais(e)','Sénégalais(e)','Sud-Africain(e)','Suisse','Tchadien(ne)','Togolais(e)','Tunisien(ne)','Zambien(ne)','Zimbabwéen(ne)'];

export const JOBS = ['Agriculteur / agricultrice','Architecte','Artisan(e)','Avocat(e)','Banquier / banquière','Chauffeur',
  'Chef d\'entreprise','Commerçant(e)','Comptable','Couturier / couturière','Designer','Développeur / développeuse',
  'Électricien(ne)','Employé(e) de bureau','Enseignant(e)','Entrepreneur(e)','Fonctionnaire','Infirmier / infirmière',
  'Informaticien(ne)','Ingénieur(e)','Journaliste','Juriste','Mécanicien(ne)','Médecin','Musicien(ne)','Pharmacien(ne)',
  'Photographe','Professeur(e)','Sage-femme','Secrétaire','Technicien(ne)','Traducteur / traductrice'];

export const MEETING_TYPES = [
  ['enseignement', 'Enseignement'], ['exhortation', 'Exhortation'], ['exercices', 'Exercices'],
  ['priere', 'Prière'], ['adoration', 'Moments d\'adoration'],
];
export const TYPE_LABEL = Object.fromEntries(MEETING_TYPES);

// Champs dont la visibilité est réglable : clé => libellé
export const VIS_KEYS = {
  photo: 'Photo', birth_date: 'Date de naissance', nationality: 'Nationalité', residence: 'Pays de résidence',
  contacts: 'Contacts', profession: 'Profession', etudes: 'Études', born_again: 'Né(e) de nouveau',
  ministere: 'Ministère', service_eglise: 'Service à l\'église', service_societe: 'Service dans la société', about: 'Un mot sur moi',
};

export const COMMISSIONS_FALLBACK_ORDER = ['adorateurs', 'predicateurs', 'intercesseurs', 'benevoles'];

// Droits que le fondateur peut donner, un par un, aux autres administrateurs.
export const PERMS = [
  ['members_approve', 'Valider ou refuser les inscriptions'],
  ['members_edit', 'Voir et modifier toutes les informations des membres'],
  ['meetings', 'Programmer et modifier les réunions'],
  ['announcements', 'Publier et modifier les annonces'],
  ['commissions', 'Examiner les demandes pour rejoindre une commission'],
  ['prayers', 'Voir tous les sujets de prière et les supprimer'],
  ['settings', 'Modifier les liens WhatsApp et Meet'],
  ['texts', 'Modifier les textes de présentation des pages'],
  ['export', 'Exporter la liste des membres (PDF, Excel, Word)'],
  ['documents', 'Déposer et supprimer des documents, vidéos, liens'],
  ['messages', 'Envoyer des messages privés à des membres de l\'École'],
  ['donations', 'Modifier la section « Soutenir l\'œuvre »'],
  ['about', 'Modifier la présentation de l\'École'],
  ['assistance', 'Traiter les demandes d\'assistance des membres'],
  ['assistance_manage', 'Décider quels administrateurs ont accès à l\'assistance'],
];
PERMS.push(
  ['daily', 'Publier le verset de la semaine et la méditation du jour'],
  ['broadcast', 'Envoyer des notifications aux membres (texte, audio, vidéo, document…)'],
  ['moderation', 'Recevoir et traiter les signalements de contenus inappropriés'],
  ['teachings', 'Publier les enseignements et prédications'],
  ['gifts', 'Voir les dons signalés par les membres et les remercier'],
  ['groups', 'Valider les demandes de création de groupe'],
  ['worship', 'Publier les chants de louange et d\'adoration'],
  ['podcasts', 'Publier les podcasts (audio et vidéo)'],
);

// Autorisations rangées par catégorie (Administration › Administrateurs)
export const PERM_GROUPS = [
  ['Membres', ['members_approve', 'members_edit', 'export', 'messages']],
  ['Publications', ['announcements', 'daily', 'teachings', 'podcasts', 'worship', 'documents', 'broadcast']],
  ['Vie de l\'École', ['meetings', 'prayers', 'commissions', 'groups']],
  ['Sécurité et assistance', ['moderation', 'assistance', 'assistance_manage']],
  ['Dons et réglages', ['gifts', 'donations', 'about', 'settings', 'texts']],
];

// Tri des listes de membres (annuaire et Administration › Membres)
export const MEMBER_SORTS = [
  ['nom', 'Nom (A → Z)'], ['nom-desc', 'Nom (Z → A)'],
  ['prenoms', 'Prénom (A → Z)'], ['prenoms-desc', 'Prénom (Z → A)'],
  ['recent', 'Intégration : plus récent d\'abord'], ['ancien', 'Intégration : plus ancien d\'abord'],
];
// Les valeurs vides passent à la fin, quel que soit le sens du tri.
const cmpTxt = (f) => (x, y) => { const a = String(f(x) || '').trim(), b = String(f(y) || '').trim(); if (!a || !b) return (!a) - (!b); return a.localeCompare(b, 'fr', { sensitivity: 'base' }); };
const emptyLast = (f, cmp) => (x, y) => { const a = !String(f(x) || '').trim(), b = !String(f(y) || '').trim(); return a !== b ? a - b : cmp(x, y); };
const byNom = (x, y) => cmpTxt((m) => m.nom)(x, y) || cmpTxt((m) => m.prenoms)(x, y);
const byPrenom = (x, y) => cmpTxt((m) => m.prenoms)(x, y) || cmpTxt((m) => m.nom)(x, y);
const byDate = (x, y) => (new Date(x.created_at || 0) - new Date(y.created_at || 0)) || byNom(x, y);
export const memberSorter = {
  nom: byNom, 'nom-desc': emptyLast((m) => m.nom, (x, y) => -byNom(x, y)), prenoms: byPrenom, 'prenoms-desc': emptyLast((m) => m.prenoms, (x, y) => -byPrenom(x, y)),
  recent: (x, y) => -byDate(x, y), ancien: byDate,
  pays: (x, y) => cmpTxt((m) => m.residence_country || '\uffff')(x, y) || byNom(x, y),
};
// Date d'intégration lisible (jour mois année)
export const joinedLabel = (iso, locale) => iso ? `Intégré(e) le ${new Date(iso).toLocaleDateString(locale || 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : '';

// Nom affiché dans une liste triée : « NOM Prénom » quand on trie par nom, pour que l'ordre se voie.
export const listName = (m, sort) => (String(sort || '').startsWith('nom') && String(m.nom || '').trim()
  ? `${m.nom.toUpperCase()} ${m.prenoms || ''}`.trim() : `${m.prenoms || ''} ${(m.nom || '').toUpperCase()}`.trim());
