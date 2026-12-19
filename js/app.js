import { configured, sb, getProfile, updateProfile, loadSettings, listCommissions, myMemberships, signedUrl, frError } from './api.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, LOGO } from './config.js';
import { h, icon, clear, loading, errorBox, toast, safeUrl, fullName, busy, hardRefresh, confirmBox, scrollToTop } from './util.js';
import { state, can } from './state.js';
import { avatar, joinContactCard } from './ui.js';
import { homeView, meetingsView, announcementsView } from './views/home.js';
import { prayerView } from './views/prayer.js';
import { commissionsView } from './views/commissions.js';
import { directoryView } from './views/directory.js';
import { profileView } from './views/profile.js';
import { adminView } from './views/admin.js';
import { aboutView } from './views/about.js';
import { libraryView } from './views/library.js';
import { donateView } from './views/donate.js';
import { networkView } from './views/network.js';
import { supportView } from './views/support.js';
import { counters, myMarks, markDmReceived } from './api.js';
import { startLiveMeetingWatch, stopLiveMeetingWatch } from './live-meeting.js';
import { guideView, privacyGate, openPolicy } from './views/guide.js';
import { favoritesView } from './views/favorites.js';
import { postsView } from './views/posts.js';
import { whatsappView } from './views/whatsapp.js';
import { meditationDayView, setVersePicker } from './views/daily.js';
import { bibleView } from './views/bible.js';
import { teachingsView } from './views/teachings.js';
import { podcastsView } from './views/podcasts.js';
import { worshipView } from './views/worship.js';
import { groupsView } from './views/groups.js';
import { meditationsView } from './views/meditations.js';
import { bibleVersePicker } from './bible.js';
import { LANG, setLang, startI18n } from './i18n.js';
setVersePicker(bibleVersePicker);
import { noticesView } from './views/notices.js';
import { installView } from './views/install.js';
import { startUpdates, whatsNew } from './updates.js';
import { themeSwitch, themeToggle } from './theme.js';
import { registerSW, syncPush, forgetPushOnSignOut, enablePush, permission as pushPermission } from './push.js';

const root = document.getElementById('root');
const ROUTES = [
  { id: 'accueil', label: 'Accueil', icon: 'home', view: homeView, group: 'École' },
  { id: 'reunions', label: 'Réunions', icon: 'calendar', view: meetingsView, group: 'École' },
  { id: 'annonces', label: 'Annonces', icon: 'megaphone', view: announcementsView, group: 'École' },
  { id: 'posts', label: 'Posts', icon: 'image', view: postsView, group: 'École' },
  { id: 'priere', label: 'Sujets de prière', icon: 'heart', view: prayerView, group: 'École' },
  { id: 'bible', label: 'La Bible', icon: 'book', view: bibleView, group: 'Parole' },
  { id: 'meditations', label: 'Mes méditations', icon: 'feather', view: meditationsView, group: 'Parole' },
  { id: 'meditation-du-jour', label: 'Méditation du jour', icon: 'sun', view: meditationDayView, group: 'Parole' },
  { id: 'enseignements', label: 'Enseignements', icon: 'video', view: teachingsView, group: 'Parole' },
  { id: 'podcasts', label: 'Podcasts', icon: 'headphones', view: podcastsView, group: 'Parole' },
  { id: 'louange', label: 'Louange et adoration', icon: 'mic', view: worshipView, group: 'Parole' },
  { id: 'notifications', label: 'Notifications', icon: 'bell', view: noticesView, group: 'Échanger', badge: (c) => (c.broadcasts || 0) + (c.activity || 0) },
  { id: 'reseau', label: 'Discussions', icon: 'chat', view: networkView, group: 'Échanger', badge: (c) => (c.invites || 0) + (c.dm_unread || 0) },
  { id: 'groupes', label: 'Mes groupes', icon: 'users', view: groupsView, group: 'Échanger', badge: (c) => (c.mgroup_invites || 0) + (c.mgroup_unread || 0) },
  { id: 'commissions', label: 'Commissions', icon: 'layers', view: commissionsView, group: 'Échanger' },
  { id: 'membres', label: 'Mes frères et sœurs en Christ', icon: 'heart', view: directoryView, group: 'Échanger' },
  { id: 'whatsapp', label: 'Groupe WhatsApp', icon: 'whatsapp', view: whatsappView, group: 'Échanger' },
  { id: 'assistance', label: 'Assistance', icon: 'lifebuoy', view: supportView, group: 'Échanger', badge: (c) => c.support_unread || 0 },
  { id: 'documents', label: 'Documents', icon: 'file', view: libraryView, group: 'Ressources' },
  { id: 'favoris', label: 'Favoris', icon: 'star', view: favoritesView, group: 'Ressources' },
  { id: 'ecole', label: 'L\'École', icon: 'info', view: aboutView, group: 'Ressources' },
  { id: 'guide', label: 'Découvrir la plateforme', icon: 'sun', view: guideView, group: 'Ressources' },
  { id: 'dons', label: 'Soutenir l\'œuvre', icon: 'gift', view: donateView, group: 'Ressources', badge: (c) => c.gifts_new || 0 },
  { id: 'profil', label: 'Mon profil', icon: 'user', view: profileView, group: 'Moi' },
  { id: 'installer', label: 'Application et notifications', icon: 'download', view: installView, group: 'Moi' },
  { id: 'admin', label: 'Administration', icon: 'shield', view: adminView, admin: true, group: 'Moi' },
];
/* Barre du bas sur téléphone, comme dans les applications de messagerie. */
const TABS = [['accueil', 'Accueil', 'home'], ['reseau', 'Discussions', 'chat'], ['groupes', 'Groupes', 'users'], ['posts', 'Posts', 'image']];
const SHELL = { viewEl: null, navEl: null, titleEl: null, token: 0 };

const langSwitch = () => h('div', { class: 'lang-switch', role: 'group', 'aria-label': 'Langue' },
  [['fr', 'Français'], ['en', 'English']].map(([k, l]) => h('button', { type: 'button', class: 'notr', 'aria-pressed': String(LANG === k), onclick: () => { if (LANG !== k) setLang(k); } }, l)));

/* ------------------------------ écrans d'accès ------------------------------ */
function gate(...content) {
  document.body.classList.remove('nav-open');
  const reload = h('button', { class: 'gate-reload', type: 'button', 'aria-label': 'Actualiser la page', onclick: () => hardRefresh(reload) }, icon('refresh'), h('span', null, 'Actualiser'));
  document.documentElement.classList.remove('shell');
  clear(root).append(h('div', { class: 'gate' }, reload, h('div', { class: 'gate-card' },
    h('img', { class: 'gate-logo', src: LOGO, alt: 'Logo de l\'École des Lumières' }),
    h('h1', null, 'École des Lumières'), ...content, h('div', { class: 'gate-prefs' }, langSwitch(), themeSwitch()))));
}

function renderSetup() {
  gate(h('div', { class: 'panel stack setup' }, h('h2', null, 'Configuration à terminer'),
    h('p', null, 'Ouvre le fichier ', h('code', null, 'js/config.js'), ' et remplace les deux valeurs par celles de ton projet Supabase (adresse du projet et clé publique « anon »).')));
}

/* Le bouton Google n'apparaît que lorsque la connexion Google est activée dans Supabase. */
let googleState = null;
function googleEnabled() {
  // On ne garde en mémoire que le « oui » : si Google vient d'être activé, on le voit sans recharger.
  if (googleState) return Promise.resolve(true);
  return fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY }, cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {})).then((j) => { googleState = !!(j.external && j.external.google); if (!googleState) console.warn('Connexion Google non activée dans Supabase', j.external || j); return googleState; })
    .catch((e) => { console.warn('Réglages de connexion illisibles', e); return false; });
}
function googleLogo() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('width', '18'); svg.setAttribute('height', '18'); svg.setAttribute('aria-hidden', 'true');
  [['#EA4335', 'M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z'],
   ['#4285F4', 'M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.2 5.6c4.2-3.9 7.1-9.7 7.1-17.1z'],
   ['#FBBC05', 'M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z'],
   ['#34A853', 'M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.7 2.3-8.7 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z']]
    .forEach(([c, d]) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('fill', c); p.setAttribute('d', d); svg.append(p); });
  return svg;
}

function renderAuth(message, startTab = 'in') {
  let tab = startTab;
  const msg = h('p', { class: 'err', role: 'alert' }, message || '');
  const info = h('p', { class: 'muted small', role: 'status' });
  const body = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const setTab = (t) => { tab = t; msg.textContent = ''; info.textContent = ''; tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.t === t))); body.replaceChildren(t === 'in' ? loginForm() : signupForm()); };
  [['in', 'Connexion'], ['up', 'Créer un compte']].forEach(([k, l]) => tabs.append(h('button', { type: 'button', role: 'tab', dataset: { t: k }, onclick: () => setTab(k) }, l)));

  function loginForm() {
    const email = h('input', { type: 'email', id: 'li-email', autocomplete: 'email', required: true });
    const pass = h('input', { type: 'password', id: 'li-pass', autocomplete: 'current-password', required: true });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Se connecter');
    const f = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'field' }, h('label', { for: 'li-email' }, 'Adresse e-mail'), email),
      h('div', { class: 'field' }, h('label', { for: 'li-pass' }, 'Mot de passe'), pass),
      go, h('button', { class: 'btn ghost sm', type: 'button', onclick: async (ev) => {
        msg.textContent = ''; if (!email.value.trim()) { msg.textContent = 'Saisis d\'abord ton e-mail.'; return; }
        await busy(ev.currentTarget, async () => {
          const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
          if (error) msg.textContent = frError(error); else info.textContent = 'Si un compte existe, un e-mail de réinitialisation vient d\'être envoyé.';
        });
      } }, 'Mot de passe oublié ?'));
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault(); msg.textContent = '';
      if (!email.value.trim() || !pass.value) { msg.textContent = 'Saisis ton e-mail et ton mot de passe.'; return; }
      await busy(go, async () => { const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }); if (error) msg.textContent = frError(error); });
    });
    return f;
  }
  function signupForm() {
    const nom = h('input', { type: 'text', id: 'su-nom', autocomplete: 'family-name', maxlength: 80, required: true });
    const pre = h('input', { type: 'text', id: 'su-pre', autocomplete: 'given-name', maxlength: 120, required: true });
    const email = h('input', { type: 'email', id: 'su-email', autocomplete: 'email', required: true });
    const pass = h('input', { type: 'password', id: 'su-pass', autocomplete: 'new-password', minlength: 8, required: true });
    const pass2 = h('input', { type: 'password', id: 'su-pass2', autocomplete: 'new-password', required: true });
    const ok = h('input', { type: 'checkbox', id: 'su-ok' });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Demander mon accès');
    const f = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'su-nom' }, 'Nom'), nom), h('div', { class: 'field' }, h('label', { for: 'su-pre' }, 'Prénom(s)'), pre)),
      h('div', { class: 'field' }, h('label', { for: 'su-email' }, 'Adresse e-mail'), email),
      h('div', { class: 'field' }, h('label', { for: 'su-pass' }, 'Mot de passe (8 caractères minimum)'), pass),
      h('div', { class: 'field' }, h('label', { for: 'su-pass2' }, 'Confirmer le mot de passe'), pass2),
      h('label', { class: 'check' }, ok, h('span', null, 'J\'ai lu la ', h('button', { type: 'button', class: 'linklike', onclick: openPolicy }, 'politique de confidentialité et le règlement'), ' et je les accepte.')),
      h('p', { class: 'hint' }, 'Ton compte sera activé après validation par un administrateur de l\'École.'), go);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault(); msg.textContent = '';
      if (!nom.value.trim()) { msg.textContent = 'Le nom est obligatoire : écris ton nom de famille dans la case « Nom ».'; nom.focus(); return; }
      if (!pre.value.trim()) { msg.textContent = 'Le prénom est obligatoire.'; pre.focus(); return; }
      if (nom.value.trim().toLowerCase() === pre.value.trim().toLowerCase() && !(await confirmBox('Ton nom et ton prénom sont identiques. Est-ce bien correct ? (Mets ton nom de famille dans « Nom » et ton prénom dans « Prénom(s) ».)', 'Oui, c\'est correct'))) return;
      if (!email.value.trim()) { msg.textContent = 'Remplis ton e-mail.'; email.focus(); return; }
      if (pass.value.length < 8) { msg.textContent = 'Le mot de passe doit faire au moins 8 caractères.'; return; }
      if (!ok.checked) { msg.textContent = 'Coche la case pour accepter la politique de confidentialité et le règlement.'; return; }
      if (pass.value !== pass2.value) { msg.textContent = 'Les deux mots de passe sont différents.'; return; }
      await busy(go, async () => {
        const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { emailRedirectTo: location.origin + location.pathname, data: { nom: nom.value.trim(), prenoms: pre.value.trim() } } });
        if (error) { msg.textContent = frError(error); return; }
        if (!data.session) renderCheckMail(email.value.trim());
      });
    });
    return f;
  }
  const google = h('div', { class: 'google-box', hidden: true });
  googleEnabled().then((on) => { if (!on) return; google.hidden = false; google.replaceChildren(
    h('button', { class: 'btn google-btn', type: 'button', onclick: async () => { msg.textContent = ''; const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); if (error) msg.textContent = frError(error); } }, googleLogo(), 'Continuer avec Google'),
    h('div', { class: 'or-sep' }, h('span', null, 'ou avec ton e-mail'))); });
  gate(h('div', { class: 'panel stack' }, google, tabs, body, msg, info), joinContactCard(), h('p', { class: 'verse' }, '« Que votre lumière brille ainsi devant les hommes… » Matthieu 5:16'));
  setTab(tab);
}

function renderRecovery() {
  const pass = h('input', { type: 'password', id: 'rc-pass', autocomplete: 'new-password', minlength: 8, required: true });
  const msg = h('p', { class: 'err', role: 'alert' });
  const go = h('button', { class: 'btn primary', type: 'submit' }, 'Enregistrer');
  const f = h('form', { class: 'form', novalidate: true }, h('div', { class: 'field' }, h('label', { for: 'rc-pass' }, 'Nouveau mot de passe (8 caractères minimum)'), pass), msg, go);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); msg.textContent = '';
    if (pass.value.length < 8) { msg.textContent = 'Le mot de passe doit faire au moins 8 caractères.'; return; }
    await busy(go, async () => { const { error } = await sb.auth.updateUser({ password: pass.value }); if (error) { msg.textContent = frError(error); return; } state.recovery = false; toast('Mot de passe modifié'); await loadFor(state.session); });
  });
  gate(h('div', { class: 'panel stack' }, h('h2', null, 'Nouveau mot de passe'), f));
}

/* Juste après l'inscription : on demande d'abord d'aller confirmer l'adresse e-mail. */
function renderCheckMail(addr) {
  const msg = h('p', { class: 'muted small', role: 'status' });
  const resend = h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
    await busy(resend, async () => {
      const { error } = await sb.auth.resend({ type: 'signup', email: addr, options: { emailRedirectTo: location.origin + location.pathname } });
      msg.textContent = error ? frError(error) : 'Nouvel e-mail envoyé. Regarde aussi dans les Spams.';
    });
  } }, icon('send'), 'Renvoyer l\'e-mail');
  gate(h('div', { class: 'panel stack wait-card' },
    h('div', { class: 'wait-ico' }, icon('mail')),
    h('h2', null, 'Vérifie ta boîte mail'),
    h('p', null, 'Ton compte est créé. Nous venons d\'envoyer un lien de confirmation à ', h('b', null, addr), '.'),
    h('ol', { class: 'wait-steps' },
      h('li', null, 'Ouvre cet e-mail (regarde aussi dans les Spams ou Courrier indésirable).'),
      h('li', null, 'Appuie sur le lien pour confirmer ton adresse.'),
      h('li', null, 'Un administrateur de l\'École validera ensuite ton compte.')),
    h('button', { class: 'btn primary', type: 'button', onclick: () => renderAuth('', 'in') }, 'J\'ai confirmé, me connecter'),
    resend, msg));
}

let waitTimer = null;
function renderWaiting(me) {
  const rejected = me.status === 'rejected';
  clearInterval(waitTimer);
  const status = h('p', { class: 'muted small', role: 'status' });
  const check = async (btn) => {
    const run = async () => {
      const fresh = await getProfile(state.userId).catch(() => null);
      if (fresh && fresh.status === 'approved') { clearInterval(waitTimer); toast('Ton compte est validé. Bienvenue !'); await loadFor(state.session); return; }
      const d = new Date(), t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      status.textContent = `Vérifié à ${t} : ton compte n'est pas encore validé. Cette page revérifie toute seule.`;
    };
    if (btn) await busy(btn, run); else await run();
  };
  const checkBtn = h('button', { class: 'btn primary', type: 'button', onclick: (e) => check(e.currentTarget) }, icon('refresh'), 'Vérifier si mon compte est accepté');
  const pushBox = h('div');
  const paintPush = () => {
    if (rejected || pushPermission() === 'granted') { pushBox.replaceChildren(rejected ? '' : h('p', { class: 'hint' }, icon('check'), ' Tu recevras une notification dès que ton compte sera validé.')); return; }
    const b = h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
      try { await busy(b, enablePush); toast('Notifications activées'); paintPush(); } catch (e) { toast(e.message, true); }
    } }, icon('bell'), 'Me prévenir par notification');
    pushBox.replaceChildren(b);
  };
  paintPush();
  gate(h('div', { class: 'panel stack wait-card' },
    rejected ? null : h('div', { class: 'wait-ico ok' }, icon('check')),
    h('h2', null, rejected ? 'Accès non accordé' : 'Adresse e-mail confirmée'),
    h('p', null, rejected ? 'Ta demande n\'a pas été acceptée. Contacte un administrateur de l\'École si tu penses qu\'il s\'agit d\'une erreur.'
      : `Merci ${me.prenoms || ''} ! Ton inscription est bien reçue. Un administrateur de l'École va valider ton compte. Dès que c'est fait, tu entres directement dans le site.`),
    rejected ? null : checkBtn, rejected ? null : status, pushBox,
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { clearInterval(waitTimer); signOutHere(); } }, icon('logout'), 'Se déconnecter')), rejected ? null : joinContactCard());
  if (!rejected) {
    syncPush();
    waitTimer = setInterval(() => { if (!document.hidden && state.me && state.me.status !== 'approved' && document.querySelector('.wait-card')) check(); else if (!document.querySelector('.wait-card')) clearInterval(waitTimer); }, 20000);
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me && state.me.status === 'pending' && document.querySelector('.wait-card')) loadFor(state.session); });

/* ------------------------------ coque de l'application ------------------------------ */
function renderShell() {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigation principale' });
  const title = h('span', { class: 'ttl' }, 'École des Lumières');
  const me = h('a', { class: 'me-card', href: '#/profil' });
  const tabs = h('nav', { class: 'tabbar', 'aria-label': 'Raccourcis' });
  const topMe = h('a', { class: 'top-me', href: '#/profil', 'aria-label': 'Mon profil' });
  const reload = h('button', { class: 'icon-btn top-reload', type: 'button', 'aria-label': 'Actualiser', title: 'Actualiser', onclick: () => hardRefresh(reload) }, icon('refresh'));
  const bell = h('a', { class: 'icon-btn top-bell', href: '#/notifications', 'aria-label': 'Notifications' }, icon('bell'), h('span', { class: 'tab-count', hidden: true }));
  const paintMe = () => {
    me.replaceChildren(avatar(state.me, 'sm'), h('div', { class: 'grow' }, h('div', { class: 'nm' }, fullName(state.me)), h('div', { class: 'hint' }, state.me.is_super ? 'Fondateur' : state.me.role === 'admin' ? 'Administrateur' : 'Membre')));
    topMe.replaceChildren(avatar(state.me, 'xs'));
  };
  const toggle = (open) => document.body.classList.toggle('nav-open', open);
  const side = h('aside', { class: 'sidebar', id: 'sidebar' },
    h('div', { class: 'side-top' }, h('a', { class: 'brand', href: '#/accueil' }, h('img', { src: LOGO, alt: '' }), h('b', null, 'École des', h('br'), 'Lumières')),
      h('button', { class: 'icon-btn side-close', type: 'button', 'aria-label': 'Fermer le menu', onclick: () => toggle(false) }, icon('x'))),
    nav,
    h('div', { class: 'side-foot' }, me, langSwitch(), themeSwitch(), h('button', { class: 'btn ghost sm', type: 'button', onclick: (e) => hardRefresh(e.currentTarget) }, icon('refresh'), 'Actualiser l\'application'), h('button', { class: 'btn ghost sm', type: 'button', onclick: signOutHere }, icon('logout'), 'Se déconnecter')));
  const view = h('main', { id: 'main', tabindex: '-1' });
  document.documentElement.classList.add('shell');
  clear(root).append(h('div', { class: 'app' }, side,
    h('div', { class: 'main-col' },
      h('header', { class: 'topbar' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Ouvrir le menu', 'aria-controls': 'sidebar', onclick: () => toggle(true) }, icon('menu'), h('span', { class: 'dot', hidden: true })), h('img', { src: LOGO, alt: '', width: 30, height: 30, class: 'top-logo' }), title, themeToggle(), reload, bell, topMe), view),
    tabs,
    h('div', { class: 'scrim', onclick: () => toggle(false), hidden: true })));
  const scrim = root.querySelector('.scrim');
  if (SHELL.mo) SHELL.mo.disconnect();
  SHELL.mo = new MutationObserver(() => { scrim.hidden = !document.body.classList.contains('nav-open'); });
  SHELL.mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  SHELL.viewEl = view; SHELL.navEl = nav; SHELL.titleEl = title; SHELL.paintMe = paintMe; SHELL.tabsEl = tabs; SHELL.menuDot = root.querySelector('.topbar .dot'); SHELL.bellCount = bell.querySelector('.tab-count');
  paintMe(); paintNav();
}
function paintNav() {
  const cur = currentRoute().id;
  const routes = ROUTES.filter((r) => !r.admin || state.me.role === 'admin');
  const groups = [...new Set(routes.map((r) => r.group))];
  clear(SHELL.navEl).append(...groups.map((g) => h('div', { class: 'nav-group' }, h('div', { class: 'nav-label' }, g),
    routes.filter((r) => r.group === g).map((r) => h('a', { href: '#/' + r.id, 'aria-current': r.id === cur ? 'page' : null, class: 'nav-' + r.id },
      h('span', { class: 'nav-ico' }, icon(r.icon)), h('span', { class: 'grow' }, r.label), badgeFor(r) ? h('span', { class: 'count', 'aria-label': `${badgeFor(r)} à voir` }, badgeFor(r)) : null)))));
  const nb = badgeFor(ROUTES.find((x) => x.id === 'notifications'));
  if (SHELL.bellCount) { SHELL.bellCount.hidden = !nb; SHELL.bellCount.textContent = nb > 99 ? '99+' : String(nb || ''); }
  const tabBadge = (id) => { const r = ROUTES.find((x) => x.id === id); return r ? badgeFor(r) : 0; };
  clear(SHELL.tabsEl).append(...TABS.map(([id, label, ic]) => h('a', { href: '#/' + id, class: 'tab', 'aria-current': id === cur ? 'page' : null },
    h('span', { class: 'tab-ico' }, icon(ic), tabBadge(id) ? h('span', { class: 'tab-count' }, tabBadge(id)) : null), h('span', null, label))),
    h('button', { type: 'button', class: 'tab', onclick: () => document.body.classList.add('nav-open') }, h('span', { class: 'tab-ico' }, icon('menu'), otherBadges() ? h('span', { class: 'tab-count dot' }) : null), h('span', null, 'Menu')));
}
const otherBadges = () => ROUTES.filter((r) => !TABS.some(([id]) => id === r.id) && (!r.admin || state.me.role === 'admin')).reduce((s, r) => s + (badgeFor(r) || 0), 0);
function badgeFor(r) {
  if (r.id === 'admin') return ((can('members_approve') ? (state.counters.pending_signups ?? state.pendingCount ?? 0) : 0) + (state.counters.staff_waiting || 0) + (can('moderation') ? state.counters.reports || 0 : 0) + (can('groups') ? state.counters.group_requests || 0 : 0)) || 0;
  if (r.id === 'notifications') return (state.counters.broadcasts || 0) + (state.counters.notifs || 0) + (state.counters.activity || 0);
  return r.badge ? r.badge(state.counters) : 0;
}
const parseHash = () => { const [id, ...rest] = location.hash.replace(/^#\//, '').split('/'); return { id, param: rest.join('/') || null }; };
const currentRoute = () => ROUTES.find((r) => r.id === parseHash().id) || ROUTES[0];
async function refreshCounters() {
  markDmReceived().catch(() => {});
  try { state.counters = await counters(); if (SHELL.navEl) { paintNav(); SHELL.menuDot.hidden = !otherBadges(); } } catch (e) { /* silencieux */ }
}
setInterval(() => { if (state.me && state.me.status === 'approved' && !document.hidden) refreshCounters(); }, 30000);

let lastHash = location.hash;
window.addEventListener('hashchange', () => {
  // Petit historique interne : la flèche « Retour » ramène là où l'on était (ex. Favoris).
  const st = state.navStack;
  if (st.length && st[st.length - 1] === location.hash) st.pop(); else if (lastHash) st.push(lastHash);
  if (st.length > 40) st.shift();
  lastHash = location.hash;
});

async function route() {
  if (!SHELL.viewEl || !state.me || state.me.status !== 'approved') return;
  document.body.classList.remove('nav-open');
  let r = currentRoute();
  // Administration : réservée aux administrateurs validés. Un lien direct ne suffit pas (et la base refuse de toute façon).
  if (r.admin && !(state.me.role === 'admin' && state.me.status === 'approved')) { toast('Cette page est réservée aux administrateurs.', true); history.replaceState(null, '', '#/accueil'); r = ROUTES[0]; }
  paintNav(); SHELL.titleEl.textContent = r.label;
  document.title = `${r.label} · École des Lumières`;
  const token = ++SHELL.token;
  const ctx = { rerender: () => route(), refreshShell: () => { SHELL.paintMe(); }, param: parseHash().param, refreshCounters };
  const keep = SHELL.viewEl.firstElementChild;
  if (keep) keep.classList.add('view-leave');
  const spin = setTimeout(() => { if (token === SHELL.token) SHELL.viewEl.replaceChildren(loading()); }, 220);
  try {
    const node = (!state.me.privacy_accepted_at && r.id !== 'guide') ? privacyGate(() => route()) : await r.view(ctx);
    clearTimeout(spin);
    if (token !== SHELL.token) return;
    const isChat = node.classList && node.classList.contains('chat-screen');
    document.body.classList.toggle('chat-mode', !!isChat);
    node.classList.add(isChat ? 'view-enter-side' : 'view-enter');
    SHELL.viewEl.replaceChildren(node); if (!isChat) scrollToTop();
  } catch (e) { clearTimeout(spin); document.body.classList.remove('chat-mode'); if (token === SHELL.token) SHELL.viewEl.replaceChildren(errorBox(e)); console.error(e); }
}
window.addEventListener('hashchange', route);
window.addEventListener('hashchange', () => { if (state.me && state.me.status === 'approved') refreshCounters(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me && state.me.status === 'approved') refreshCounters(); });

/* Nom, prénom(s) et « né de nouveau » sont obligatoires : tant qu'ils manquent, on ne va pas plus loin. */
const needsIdentity = (me) => !String(me.nom || '').trim() || !String(me.prenoms || '').trim() || !me.born_again;
function identityGate(me, session) {
  const nom = h('input', { id: 'ig-nom', autocomplete: 'family-name', maxlength: 80, value: me.nom || '' });
  const pre = h('input', { id: 'ig-pre', autocomplete: 'given-name', maxlength: 120, value: me.prenoms || '' });
  const ba = [['oui', 'Oui'], ['non', 'Pas encore']].map(([v, l]) => h('label', { class: 'check ig-choice' }, h('input', { type: 'radio', name: 'ig-ba', value: v, checked: me.born_again === v }), l));
  const msg = h('p', { class: 'err', role: 'alert' });
  const save = h('button', { class: 'btn primary block', type: 'submit' }, 'Valider et continuer');
  const form = h('form', { class: 'stack', novalidate: true },
    h('p', null, 'Avant de continuer, complète ces informations. Elles sont obligatoires pour tous les membres.'),
    h('div', { class: 'field' }, h('label', { for: 'ig-nom' }, 'Nom (nom de famille) *'), nom),
    h('div', { class: 'field' }, h('label', { for: 'ig-pre' }, 'Prénom(s) *'), pre),
    h('p', { class: 'muted small' }, 'Mets ton nom de famille dans « Nom », et seulement ton ou tes prénoms dans « Prénom(s) ».'),
    h('fieldset', { class: 'ig-ba' }, h('legend', null, 'Es-tu né(e) de nouveau ? *'), h('div', { class: 'row wrap' }, ba),
      h('p', { class: 'ig-witness' }, 'Le Saint-Esprit en est témoin.')),
    msg, save,
    h('button', { class: 'btn ghost block', type: 'button', onclick: () => signOutHere() }, 'Se déconnecter'));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); msg.textContent = '';
    const n = nom.value.trim(), p = pre.value.trim();
    const sel = ba.map((l) => l.firstChild).find((i) => i.checked);
    if (!n) { msg.textContent = 'Le nom est obligatoire : écris ton nom de famille dans la case « Nom ».'; nom.focus(); return; }
    if (!p) { msg.textContent = 'Le prénom est obligatoire.'; pre.focus(); return; }
    if (n.toLowerCase() === p.toLowerCase() && !(await confirmBox('Ton nom et ton prénom sont identiques. Est-ce bien correct ? (Mets ton nom de famille dans « Nom » et ton prénom dans « Prénom(s) ».)', 'Oui, c\'est correct'))) return;
    if (!sel) { msg.textContent = 'Indique si tu es né(e) de nouveau : cette réponse est obligatoire.'; return; }
    try {
      await busy(save, () => updateProfile(me.id, { nom: n, prenoms: p, born_again: sel.value }));
      loadFor(session);
    } catch (e) { msg.textContent = frError(e); }
  });
  gate(h('h2', { class: 'ig-title' }, 'Encore une étape'), form);
}

/* ------------------------------ session ------------------------------ */
async function loadFor(session) {
  if (!session) { stopLiveMeetingWatch(); state.userId = null; state.me = null; state.session = null; SHELL.viewEl = null; renderAuth(); return; }
  state.session = session; state.userId = session.user.id;
  let me = null;
  try { for (let i = 0; i < 4 && !me; i++) { me = await getProfile(state.userId); if (!me) await new Promise((r) => setTimeout(r, 500)); } }
  catch (e) { gate(h('div', { class: 'panel stack' }, h('p', { class: 'err' }, frError(e)), h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, 'Réessayer'))); return; }
  if (!me) { gate(h('div', { class: 'panel stack' }, h('p', null, 'Profil introuvable. Déconnecte-toi puis réessaie.'), h('button', { class: 'btn', type: 'button', onclick: () => sb.auth.signOut() }, 'Se déconnecter'))); return; }
  state.me = me;
  if (needsIdentity(me)) { SHELL.viewEl = null; identityGate(me, session); return; }
  if (me.status !== 'approved') { SHELL.viewEl = null; renderWaiting(me); return; }
  try {
    const [settings, coms, mine] = await Promise.all([loadSettings(), listCommissions(), myMemberships(state.userId)]);
    state.settings = settings; state.commissions = coms; state.myCommissions = mine;
    if (can('members_approve')) {
      const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending');
      state.pendingCount = count || 0;
    }
  } catch (e) { console.error(e); }
  state.counters = {};
  try { state.marks = Object.fromEntries((await myMarks()).map((m) => [`${m.kind}:${m.ref_id}`, { pinned: m.pinned, starred: m.starred }])); } catch (e) { state.marks = {}; }
  renderShell(); route(); refreshCounters(); syncPush(); startLiveMeetingWatch();
  setTimeout(() => whatsNew().catch(() => {}), 1500);
}

/* Déconnexion : cet appareil cesse d'abord de recevoir les notifications de ce compte. */
async function signOutHere() { await forgetPushOnSignOut(); sb.auth.signOut(); }

async function boot() {
  // Anti « clickjacking » : le site refuse d'être affiché caché dans la page d'un autre site.
  if (window.top !== window.self) { document.body.textContent = ''; try { window.top.location = location.href; } catch { /* navigation bloquée : la page reste vide */ } return; }
  registerSW();
  startUpdates();
  await startI18n().catch(() => {});
  if (!configured) { renderSetup(); return; }
  document.documentElement.classList.remove('shell');
  clear(root).append(loading());
  sb.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { state.session = session; state.recovery = true; renderRecovery(); return; }
      if (state.recovery) return;
      const id = session ? session.user.id : null;
      if (event === 'SIGNED_OUT' || id !== state.userId) { if (self.caches) caches.delete('edl-photos-v1').catch(() => {}); loadFor(session); }
    }, 0);
  });
}
boot();
