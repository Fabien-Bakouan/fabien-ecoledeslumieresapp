/* Langue de l'interface : français (par défaut) ou anglais.
   Le texte français reste la référence dans le code ; en anglais, un observateur traduit
   à la volée les textes et les libellés (placeholder, aria-label, title, alt) qui ont une traduction. */
const KEY = 'edl-lang';
export const LANG = (() => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'fr'; } catch { return 'fr'; } })();
export const LOCALE = LANG === 'en' ? 'en-GB' : 'fr-FR';
export const setLang = (l) => { try { localStorage.setItem(KEY, l); } catch { /* */ } location.reload(); };

let EN = null;
const UNIT = { Ko: 'KB', Mo: 'MB', Go: 'GB' };
const plural = (n, one, many) => (+n > 1 ? many : one);
/* Phrases construites avec des valeurs (nombres, noms, dates). */
const PATTERNS = [
  [/^(.+) · verset de la semaine$/, (m) => `${m[1]} · verse of the week`],
  [/^(Photo|Vidéo|Fichier) (\d+) sur (\d+)(.*)$/, (m) => `${({ Photo: 'Photo', Vidéo: 'Video', Fichier: 'File' })[m[1]]} ${m[2]} of ${m[3]}${m[4].replace(' · sans le son', ' · no sound')}`],
  [/^De (\d+:\d\d) à (\d+:\d\d)$/, (m) => `From ${m[1]} to ${m[2]}`],
  [/^Vidéo de (\d+:\d\d) : choisis le passage à envoyer \((\d+:\d\d) au maximum\)\.$/, (m) => `${m[1]} video: choose the part to send (${m[2]} max).`],
  [/^Préparation de la vidéo (\d+) : (\d+) %$/, (m) => `Preparing video ${m[1]}: ${m[2]}%`],
  [/^Préparation de la vidéo (\d+) \((.+)\)…$/, (m) => `Preparing video ${m[1]} (${m[2]})…`],
  [/^Préparation de la photo (\d+)…$/, (m) => `Preparing photo ${m[1]}…`],
  [/^Album de (\d+) photos et vidéos$/, (m) => `Album of ${m[1]} photos and videos`],
  [/^Supprimer le podcast « (.+) » \?$/, (m) => `Delete the podcast "${m[1]}"?`],
  [/^(Enregistrer les modifications de cette réunion|Programmer cette réunion) \? (Tous les membres la verront\.|Seules les personnes choisies la verront\.)$/, (m) => `${m[1].startsWith('Enregistrer') ? 'Save the changes to this meeting' : 'Schedule this meeting'}? ${m[2].startsWith('Tous') ? 'All members will see it.' : 'Only the chosen people will see it.'}`],
  [/^(.+) · (\d+) membres?$/, (m) => `${m[1]} · ${m[2]} ${plural(m[2], 'member', 'members')}`],
  [/^Envoyer cette notification à (\d+) personnes? \?$/, (m) => `Send this notification to ${m[1]} ${plural(m[1], 'person', 'people')}?`],
  [/^Partager cette méditation avec (\d+) personnes? \?$/, (m) => `Share this meditation with ${m[1]} ${plural(m[1], 'person', 'people')}?`],
  [/^Intégré\(e\) le (.+)$/, (m) => `Joined on ${m[1]}`],
  [/^(Membres|Publications|Vie de l'École|Sécurité et assistance|Dons et réglages) · (\d+)$/, (m) => `${{ 'Membres': 'Members', 'Publications': 'Publications', "Vie de l'École": 'School life', 'Sécurité et assistance': 'Safety and support', 'Dons et réglages': 'Donations and settings' }[m[1]]} · ${m[2]}`],
  [/^Révoquer les droits d'administrateur de (.+) \? Il restera membre du groupe\.$/, (m) => `Revoke ${m[1]}'s administrator rights? They will remain a member of the group.`],
  [/^Nommer (.+) administrateur du groupe \? Il pourra inviter et retirer des membres, mais pas le créateur ni les autres administrateurs\.$/, (m) => `Make ${m[1]} a group administrator? They will be able to invite and remove members, but not the creator or other administrators.`],
  [/^Révoquer (.+) comme sous-responsable \? Il restera membre de la commission\.$/, (m) => `Revoke ${m[1]} as deputy leader? They will remain a member of the commission.`],
  [/^Nommer (.+) sous-responsable \? Il pourra gérer la commission avec le responsable, sans pouvoir retirer le responsable ni les autres sous-responsables\.$/, (m) => `Make ${m[1]} a deputy leader? They will be able to manage the commission with the leader, without being able to remove the leader or other deputy leaders.`],
  [/^Favoris \((\d+)\)$/, (m) => `Favourites (${m[1]})`],
  [/^Médias \((\d+)\)$/, (m) => `Media (${m[1]})`],
  [/^Fichiers \((\d+)\)$/, (m) => `Files (${m[1]})`],
  [/^Liens \((\d+)\)$/, (m) => `Links (${m[1]})`],
  [/^(\d+) choisis?$/, (m) => `${m[1]} selected`],
  [/^Transférer (\d+) messages$/, (m) => `Forward ${m[1]} messages`],
  [/^(\d+) messages transférés$/, (m) => `${m[1]} messages forwarded`],
  [/^Supprimer (\d+) messages? \?$/, (m) => `Delete ${m[1]} message${m[1] === '1' ? '' : 's'}?`],
  [/^Alerte activée à (\d+) %$/, (m) => `Alert set at ${m[1]}%`],
  [/^(\d+) nouveaux? messages? : aller en bas$/, (m) => `${m[1]} new message${m[1] === '1' ? '' : 's'}: go to the bottom`],
  [/^(\d+) min de lecture$/, (m) => `${m[1]} min read`],
  [/^Réactions \((\d+)\)$/, (m) => `Reactions (${m[1]})`],
  [/^il y a (\d+) min$/, (m) => `${m[1]} min ago`],
  [/^il y a (\d+) h$/, (m) => `${m[1]} h ago`],
  [/^il y a (\d+) j$/, (m) => `${m[1]} d ago`],
  [/^(\d+) commentaires?$/, (m) => `${m[1]} comment${m[1] === '1' ? '' : 's'}`],
  [/^Répondre à (.+)…$/, (m) => `Reply to ${m[1]}…`],
  [/^Merci (.*) ! Ton inscription est bien reçue\. Un administrateur de l'École va valider ton compte\. Dès que c'est fait, tu entres directement dans le site\.$/, (m) => `Thank you ${m[1]}! Your registration has been received. A School administrator will approve your account. As soon as it's done, you'll go straight into the site.`],
  [/^Vérifié à (\d\d:\d\d) : ton compte n'est pas encore validé\. Cette page revérifie toute seule\.$/, (m) => `Checked at ${m[1]}: your account is not approved yet. This page checks again by itself.`],
  [/^Merci (.*) ! Un administrateur de l'École doit valider ton compte\. Reviens un peu plus tard\.$/, (m) => `Thank you ${m[1]}! A School administrator must approve your account. Please come back a little later.`],
  [/^(.+) · École des Lumières$/, (m) => `${tr(m[1])} · École des Lumières`],
  [/^Note vocale · (\S+)$/, (m) => `Voice note · ${m[1]}`],
  [/^Note vocale$/, () => 'Voice note'],
  [/^(\d+) fichiers au maximum par message\.$/, (m) => `${m[1]} files maximum per message.`],
  [/^« (.+) » dépasse 50 Mo\.$/, (m) => `"${m[1]}" is larger than 50 MB.`],
  [/^« (.+) » dépasse 50 Mo\. Mets la vidéo sur YouTube \(en « non répertorié »\) et partage le lien\.$/, (m) => `"${m[1]}" is larger than 50 MB. Put the video on YouTube (as "unlisted") and share the link.`],
  [/^([\d.,]+) (Ko|Mo|Go) sur ([\d.,]+) (Ko|Mo|Go)$/, (m) => `${m[1]} ${UNIT[m[2]]} of ${m[3]} ${UNIT[m[4]]}`],
  [/^([\d.,]+) % utilisé(.*)$/, (m) => `${m[1]}% used${tr(m[2])}`],
  [/^(\d+) messages épinglés$/, (m) => `${m[1]} pinned messages`],
  [/^Mis à jour le (.+)$/, (m) => `Updated on ${m[1]}`],
  [/^(.+) est approuvé\(e\)$/, (m) => `${m[1]} is approved`],
  [/^(.*) · inscrit le (.+)$/, (m) => `${m[1]} · registered on ${m[2]}`],
  [/^Nommer (.+) administrateur \? Il n'aura aucun pouvoir tant que tu ne coches pas ses droits\.$/, (m) => `Appoint ${m[1]} as administrator? They will have no power until you tick their rights.`],
  [/^Surligner en (.+)$/, (m) => `Highlight in ${tr(m[1]).toLowerCase()}`],
  [/^Recherche en cours… (\d+) %$/, (m) => `Searching… ${m[1]}%`],
  [/^100 premiers résultats pour « (.+) »$/, (m) => `First 100 results for "${m[1]}"`],
  [/^(\d+) résultats? pour « (.+) »$/, (m) => `${m[1]} result${plural(m[1], '', 's')} for "${m[2]}"`],
  [/^Aucun résultat pour « (.+) »$/, (m) => `No results for "${m[1]}"`],
  [/^Demandes à examiner \((\d+)\)$/, (m) => `Requests to review (${m[1]})`],
  [/^Demandes \((\d+)\)$/, (m) => `Requests (${m[1]})`],
  [/^Publiée? le (.+)$/, (m) => `Published on ${m[1]}`],
  [/^publiée? le (.+)$/, (m) => `published on ${m[1]}`],
  [/^Prêché le (.+)$/, (m) => `Preached on ${m[1]}`],
  [/^prêché le (.+)$/, (m) => `preached on ${m[1]}`],
  [/^le (\d.+)$/, (m) => `on ${m[1]}`],
  [/^(.+) fait désormais partie de ton réseau$/, (m) => `${m[1]} is now part of your network`],
  [/^(\d+) membres? sélectionnés? sur (\d+)$/, (m) => `${m[1]} member${plural(m[1], '', 's')} selected out of ${m[2]}`],
  [/^(\d+) membre\(s\)$/, (m) => `${m[1]} member(s)`],
  [/^(\d+) pièces? jointes?$/, (m) => `${m[1]} attachment${plural(m[1], '', 's')}`],
  [/^Invité par (.+)$/, (m) => `Invited by ${m[1]}`],
  [/^(\d+) membres? · aucun message$/, (m) => `${m[1]} member${plural(m[1], '', 's')} · no messages`],
  [/^(\d+) membres? · touche ⚙ pour les voir$/, (m) => `${m[1]} member${plural(m[1], '', 's')} · tap ⚙ to see them`],
  [/^(\d+) membres?$/, (m) => `${m[1]} member${plural(m[1], '', 's')}`],
  [/^\(chez toi : (.+)\)$/, (m) => `(your time: ${m[1]})`],
  [/^Heures affichées : (.+)$/, (m) => `Times shown: ${tr(m[1])}`],
  [/^Heure à saisir : (.+)\.$/, (m) => `Time to enter: ${tr(m[1])}.`],
  [/^Se rassembler pour prier, apprendre et louer\. Heures : (.+)\.$/, (m) => `Gathering to pray, learn and worship. Times: ${tr(m[1])}.`],
  [/^Voir les réunions passées \((\d+)\)$/, (m) => `See past meetings (${m[1]})`],
  [/^Supprimer « (.+) » pour tous les membres \?$/, (m) => `Delete "${m[1]}" for all members?`],
  [/^Supprimer « (.+) » \?$/, (m) => `Delete "${m[1]}"?`],
  [/^Renommer le dossier « (.+) » \?$/, (m) => `Rename the folder "${m[1]}"?`],
  [/^Supprimer le dossier « (.+) » et ses (\d+) document\(s\) pour tous les membres \? Cette action est définitive\.$/, (m) => `Delete the folder "${m[1]}" and its ${m[2]} document(s) for all members? This cannot be undone.`],
  [/^(.+) : trop lourd \(50 Mo maximum\)$/, (m) => `${m[1]}: too large (50 MB maximum)`],
  [/^Partagée par (.+)$/, (m) => `Shared by ${m[1]}`],
  [/^Partagées avec moi \((\d+)\)$/, (m) => `Shared with me (${m[1]})`],
  [/^Mes méditations \((\d+)\)$/, (m) => `My meditations (${m[1]})`],
  [/^Méditation de (.+)$/, (m) => `Meditation by ${m[1] === 'un membre' ? 'a member' : m[1]}`],
  [/^Partagée : (\d+) personnes? prévenues? 🙏$/, (m) => `Shared: ${m[1]} ${plural(m[1], 'person', 'people')} notified 🙏`],
  [/^(\d+) nouveaux messages$/, (m) => `${m[1]} new messages`],
  [/^(\d+) non lus?$/, (m) => `${m[1]} unread`],
  [/^(\d+) messages? non lus?$/, (m) => `${m[1]} unread message${plural(m[1], '', 's')}`],
  [/^Invitations reçues \((\d+)\)$/, (m) => `Invitations received (${m[1]})`],
  [/^Invitations \((\d+)\)$/, (m) => `Invitations (${m[1]})`],
  [/^Retirer (.+) de ton réseau \? .+$/, (m) => `Remove ${m[1]} from your network? They will not be notified, but you will no longer be able to chat until you add them again.`],
  [/^Avant d'être dans ton réseau, vous pouvez échanger 10 messages chacun\. Il t'en reste (\d+)\.$/, (m) => `Before being in your network, you can each exchange 10 messages. You have ${m[1]} left.`],
  [/^Notification envoyée à (\d+) personnes?$/, (m) => `Notification sent to ${m[1]} ${plural(m[1], 'person', 'people')}`],
  [/^(.+) : (visible|masqué) pour les autres membres\. Cliquer pour changer\.$/, (m) => `${tr(m[1])}: ${m[2] === 'visible' ? 'visible' : 'hidden'} to other members. Click to change.`],
  [/^Indicatif du contact (\d)$/, (m) => `Country code for contact ${m[1]}`],
  [/^Contact (\d) : choisis l'indicatif du pays\.$/, (m) => `Contact ${m[1]}: choose the country code.`],
  [/^Contact (\d) : numéro invalide \(chiffres uniquement, 6 à 14\)\.$/, (m) => `Contact ${m[1]}: invalid number (digits only, 6 to 14).`],
  [/^Écrit par (.+)$/, (m) => `Written by ${m[1] === 'Membre inconnu' ? 'unknown member' : m[1]}`],
  [/^(.+) · signalé par (.+)$/, (m) => `${m[1]} · reported by ${m[2]}`],
  [/^(.+) · repéré automatiquement$/, (m) => `${m[1]} · detected automatically`],
  [/^Message envoyé à (\d+) personne\(s\)$/, (m) => `Message sent to ${m[1]} person(s)`],
  [/^Nous sommes là pour toi(?:, (.+))?$/, (m) => `We are here for you${m[1] ? ', ' + m[1] : ''}`],
  [/^(\d+) choisis?$/, (m) => `${m[1]} selected`],
  [/^(\d+) choisi\(s\)$/, (m) => `${m[1]} selected`],
  [/^Partager \((\d+)\)$/, (m) => `Share (${m[1]})`],
  [/^Signalements \((\d+)\)$/, (m) => `Reports (${m[1]})`],
  [/^Membres \((\d+)\)$/, (m) => `Members (${m[1]})`],
  [/^Responsable : (.+)$/, (m) => `Leader: ${m[1]}`],
  [/^Aujourd'hui, (.+)$/, (m) => `Today, ${m[1]}`],
  [/^Paramètres · (.+)$/, (m) => `Settings · ${m[1]}`],
  [/^Membres · (.+)$/, (m) => `Members · ${m[1]}`],
  [/^Commission : (.+)$/, (m) => `Commission: ${m[1]}`],
  [/^Groupe de membres : (.+)$/, (m) => `Member group: ${m[1]}`],
  [/^(\d+) destinataires?$/, (m) => `${m[1]} recipient${plural(m[1], '', 's')}`],
  [/^Pris en charge par (.+)$/, (m) => `Taken on by ${m[1]}`],
  [/^(Bonne nuit|Bonjour|Bon après-midi|Bonsoir) (.+)$/, (m) => `${EN[m[1]]} ${tr(m[2])}`],
  [/^(\d+) prévues?$/, (m) => `${m[1]} scheduled`],
  [/^(\d+) à voir$/, (m) => `${m[1]} to see`],
  [/^(\d+) publications?$/, (m) => `${m[1]} post${plural(m[1], '', 's')}`],
  [/^(.+) à (\d{1,2}:\d{2})$/, (m) => `${tr(m[1])} at ${m[2]}`],
  [/^(.+) \((\+\d+)\)$/, (m) => `${tr(m[1])} (${m[2]})`],
  [/^(.+) \(administration\)$/, (m) => `${m[1]} (administration)`],
  [/^Modifier (.+)$/, (m) => `Edit ${m[1]}`],
  [/^Supprimer (.+)$/, (m) => `Delete ${m[1]}`],
  [/^Dons signalés par les membres \((\d+) à vérifier\)$/, (m) => `Gifts reported by members (${m[1]} to check)`],
  [/^Remerciement envoyé à (.+)$/, (m) => `Thank-you sent to ${m[1]}`],
  [/^(.+) recevra ce message dans ses notifications \(et sur son téléphone si elle ou il les a activées\)\.$/, (m) => `${m[1]} will receive this message in their notifications (and on their phone if they turned them on).`],
  [/^(.+) a signalé un don(.*)$/, (m) => `${m[1]} reported a gift${m[2]}`],
  [/^Nouveau post : (.+)$/, (m) => `New post: ${m[1]}`],
  [/^Nouvelle annonce : (.+)$/, (m) => `New announcement: ${m[1]}`],
  [/^Réunion programmée : (.+)$/, (m) => `Meeting scheduled: ${m[1] === 'Réunion' ? 'Meeting' : m[1]}`],
  [/^Nouvel enseignement : (.+)$/, (m) => `New teaching: ${m[1]}`],
  [/^Louange et adoration : (.+)$/, (m) => `Praise and worship: ${m[1]}`],
  [/^Méditation du jour : (.+)$/, (m) => `Meditation of the day: ${m[1] === 'nouvelle méditation' ? 'new meditation' : m[1]}`],
  [/^(\d{2}\/\d{2}\/\d{4}) à (\d{2})h(\d{2}) \(GMT\)(.*)$/, (m) => `${m[1]} at ${m[2]}:${m[3]} (GMT)${m[4]}`],
  [/^· (.+)$/, (m) => `· ${tr(m[1])}`],
  [/^(.+) :$/, (m) => `${tr(m[1])}:`],
];
export function tr(s) {
  if (LANG !== 'en' || typeof s !== 'string') return s;
  const t = s.trim();
  if (!t) return s;
  let out = EN[t];
  if (out === undefined) {
    for (const [re, fn] of PATTERNS) { const m = re.exec(t); if (m) { out = fn(m); break; } }
  }
  /* Repli : « Auteur · publié le … · Vidéo » se traduit morceau par morceau. */
  if (out === undefined && t.includes(' · ')) out = t.split(' · ').map((x) => tr(x)).join(' · ');
  if (out === undefined || out === t) return s;
  const lead = s.slice(0, s.indexOf(t)), trail = s.slice(s.indexOf(t) + t.length);
  return lead + out + trail;
}

const SKIP = '.msg-text, .rich, .bible-text, .lyrics, .bv, .bible-hit, .notr, [contenteditable], textarea, script, style';
/* Dans ces zones de saisie, on ne touche pas au texte, mais on traduit l'indication (placeholder…). */
const INPUT_ZONE = '[contenteditable], textarea';
const trAttrs = (e) => { for (const a of ATTRS) { const v = e.getAttribute(a); if (v) { const t = tr(v); if (t !== v) e.setAttribute(a, t); } } };
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'data-ph'];
function translateNode(n) {
  if (n.nodeType === 3) {
    const p = n.parentElement; if (!p || p.closest(SKIP)) return;
    const v = tr(n.data); if (v !== n.data) n.data = v;
    return;
  }
  if (n.nodeType !== 1) return;
  if (n.closest(SKIP)) { if (n.matches(INPUT_ZONE) && !n.parentElement?.closest(SKIP)) trAttrs(n); return; }
  trAttrs(n);
  const w = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (x) => (x.nodeType === 1 && x.matches(SKIP) ? (x.matches(INPUT_ZONE) && trAttrs(x), NodeFilter.FILTER_REJECT) : NodeFilter.FILTER_ACCEPT) });
  let x = w.nextNode();
  while (x) {
    if (x.nodeType === 3) { const v = tr(x.data); if (v !== x.data) x.data = v; }
    else trAttrs(x);
    x = w.nextNode();
  }
}

/** À appeler au démarrage : charge l'anglais et traduit l'écran au fil des changements. */
export async function startI18n() {
  document.documentElement.lang = LANG;
  if (LANG !== 'en') return;
  EN = (await import('./i18n-en.js')).default;
  translateNode(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else if (m.type === 'attributes') translateNode(m.target.nodeType === 1 ? m.target : m.target.parentElement);
      else m.addedNodes.forEach(translateNode);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const tt = new MutationObserver(() => { const v = tr(document.title); if (v !== document.title) document.title = v; });
  tt.observe(document.querySelector('title'), { childList: true });
}
