import { configured, sb, getProfile, loadSettings, listCommissions, myMemberships, signedUrl, frError } from './api.js';
import { h, icon, clear, loading, errorBox, toast, safeUrl, fullName, busy } from './util.js';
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
import { counters, myMarks } from './api.js';
import { guideView, privacyGate, openPolicy } from './views/guide.js';
import { favoritesView } from './views/favorites.js';

const root = document.getElementById('root');
const LOGO = 'assets/logo.png';
const ROUTES = [
  { id: 'accueil', label: 'Accueil', icon: 'home', view: homeView },
  { id: 'reunions', label: 'Réunions', icon: 'calendar', view: meetingsView },
  { id: 'annonces', label: 'Annonces', icon: 'megaphone', view: announcementsView },
  { id: 'priere', label: 'Sujets de prière', icon: 'heart', view: prayerView },
  { id: 'commissions', label: 'Commissions', icon: 'layers', view: commissionsView },
  { id: 'membres', label: 'Membres', icon: 'users', view: directoryView },
  { id: 'reseau', label: 'Mon réseau', icon: 'chat', view: networkView, badge: (c) => (c.invites || 0) + (c.dm_unread || 0) + (c.notifs || 0) },
  { id: 'documents', label: 'Documents', icon: 'book', view: libraryView },
  { id: 'assistance', label: 'Assistance', icon: 'lifebuoy', view: supportView, badge: (c) => c.support_unread || 0 },
  { id: 'favoris', label: 'Favoris', icon: 'star', view: favoritesView },
  { id: 'ecole', label: 'L\'École', icon: 'info', view: aboutView },
  { id: 'guide', label: 'Découvrir la plateforme', icon: 'book', view: guideView },
  { id: 'dons', label: 'Soutenir l\'œuvre', icon: 'gift', view: donateView },
  { id: 'profil', label: 'Mon profil', icon: 'user', view: profileView },
  { id: 'admin', label: 'Administration', icon: 'shield', view: adminView, admin: true },
];
const SHELL = { viewEl: null, navEl: null, titleEl: null, token: 0 };

/* ------------------------------ écrans d'accès ------------------------------ */
function gate(...content) {
  document.body.classList.remove('nav-open');
  clear(root).append(h('div', { class: 'gate' }, h('div', { class: 'gate-card' },
    h('img', { class: 'gate-logo', src: LOGO, alt: 'Logo de l\'École des Lumières' }),
    h('h1', null, 'École des Lumières'), ...content)));
}

function renderSetup() {
  gate(h('div', { class: 'panel stack setup' }, h('h2', null, 'Configuration à terminer'),
    h('p', null, 'Ouvre le fichier ', h('code', null, 'js/config.js'), ' et remplace les deux valeurs par celles de ton projet Supabase (adresse du projet et clé publique « anon »).')));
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
      go, h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
        msg.textContent = ''; if (!email.value.trim()) { msg.textContent = 'Saisis d\'abord ton e-mail.'; return; }
        const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
        if (error) msg.textContent = frError(error); else info.textContent = 'Si un compte existe, un e-mail de réinitialisation vient d\'être envoyé.';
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
      if (!nom.value.trim() || !pre.value.trim() || !email.value.trim()) { msg.textContent = 'Remplis ton nom, ton prénom et ton e-mail.'; return; }
      if (pass.value.length < 8) { msg.textContent = 'Le mot de passe doit faire au moins 8 caractères.'; return; }
      if (!ok.checked) { msg.textContent = 'Coche la case pour accepter la politique de confidentialité et le règlement.'; return; }
      if (pass.value !== pass2.value) { msg.textContent = 'Les deux mots de passe sont différents.'; return; }
      await busy(go, async () => {
        const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { data: { nom: nom.value.trim(), prenoms: pre.value.trim() } } });
        if (error) { msg.textContent = frError(error); return; }
        if (!data.session) { info.textContent = 'Compte créé. Confirme ton adresse e-mail grâce au lien reçu, puis connecte-toi.'; setTab('in'); info.textContent = 'Compte créé. Confirme ton adresse e-mail grâce au lien reçu, puis connecte-toi.'; }
      });
    });
    return f;
  }
  gate(h('div', { class: 'panel stack' }, tabs, body, msg, info), joinContactCard(), h('p', { class: 'verse' }, '« Que votre lumière brille ainsi devant les hommes… » Matthieu 5:16'));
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

function renderWaiting(me) {
  const rejected = me.status === 'rejected';
  gate(h('div', { class: 'panel stack' },
    h('h2', null, rejected ? 'Accès non accordé' : 'Inscription reçue'),
    h('p', null, rejected ? 'Ta demande n\'a pas été acceptée. Contacte un administrateur de l\'École si tu penses qu\'il s\'agit d\'une erreur.'
      : `Merci ${me.prenoms || ''} ! Un administrateur de l'École doit valider ton compte. Reviens un peu plus tard.`),
    h('div', { class: 'row' },
      rejected ? null : h('button', { class: 'btn primary', type: 'button', onclick: () => loadFor(state.session) }, 'Vérifier maintenant'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => sb.auth.signOut() }, icon('logout'), 'Se déconnecter'))), rejected ? null : joinContactCard());
}

/* ------------------------------ coque de l'application ------------------------------ */
function renderShell() {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navigation principale' });
  const title = h('span', { class: 'ttl' }, 'École des Lumières');
  const me = h('div', { class: 'me-card' });
  const paintMe = () => me.replaceChildren(avatar(state.me), h('div', { class: 'grow' }, h('div', { class: 'nm' }, fullName(state.me)), state.me.is_super ? h('div', { class: 'hint' }, 'Fondateur') : state.me.role === 'admin' ? h('div', { class: 'hint' }, 'Administrateur') : null));
  const toggle = (open) => document.body.classList.toggle('nav-open', open);
  const side = h('aside', { class: 'sidebar', id: 'sidebar' },
    h('a', { class: 'brand', href: '#/accueil' }, h('img', { src: LOGO, alt: '' }), h('b', null, 'École des', h('br'), 'Lumières')),
    nav,
    h('div', { class: 'side-foot' }, me, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => sb.auth.signOut() }, icon('logout'), 'Se déconnecter')));
  const view = h('main', { id: 'main', tabindex: '-1' });
  clear(root).append(h('div', { class: 'app' }, side,
    h('div', { class: 'main-col' },
      h('header', { class: 'topbar' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Ouvrir le menu', 'aria-controls': 'sidebar', onclick: () => toggle(true) }, icon('menu')), h('img', { src: LOGO, alt: '', width: 32, height: 32 }), title), view),
    h('div', { class: 'scrim', onclick: () => toggle(false), hidden: true })));
  const scrim = root.querySelector('.scrim');
  new MutationObserver(() => { scrim.hidden = !document.body.classList.contains('nav-open'); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  SHELL.viewEl = view; SHELL.navEl = nav; SHELL.titleEl = title; SHELL.paintMe = paintMe;
  paintMe(); paintNav();
}
function paintNav() {
  const cur = currentRoute().id;
  clear(SHELL.navEl).append(...ROUTES.filter((r) => !r.admin || state.me.role === 'admin').map((r) => h('a', { href: '#/' + r.id, 'aria-current': r.id === cur ? 'page' : null },
    icon(r.icon), r.label, badgeFor(r) ? h('span', { class: 'count', 'aria-label': `${badgeFor(r)} à voir` }, badgeFor(r)) : null)));
}
function badgeFor(r) {
  if (r.id === 'admin') return ((can('members_approve') ? state.pendingCount || 0 : 0) + (state.counters.staff_waiting || 0)) || 0;
  return r.badge ? r.badge(state.counters) : 0;
}
const parseHash = () => { const [id, ...rest] = location.hash.replace(/^#\//, '').split('/'); return { id, param: rest.join('/') || null }; };
const currentRoute = () => ROUTES.find((r) => r.id === parseHash().id) || ROUTES[0];
async function refreshCounters() {
  try { state.counters = await counters(); if (SHELL.navEl) paintNav(); } catch (e) { /* silencieux */ }
}
setInterval(() => { if (state.me && state.me.status === 'approved' && !document.hidden) refreshCounters(); }, 30000);

async function route() {
  if (!SHELL.viewEl || !state.me || state.me.status !== 'approved') return;
  document.body.classList.remove('nav-open');
  let r = currentRoute();
  if (r.admin && state.me.role !== 'admin') r = ROUTES[0];
  paintNav(); SHELL.titleEl.textContent = r.label;
  document.title = `${r.label} · École des Lumières`;
  const token = ++SHELL.token;
  const ctx = { rerender: () => route(), refreshShell: () => { SHELL.paintMe(); }, param: parseHash().param, refreshCounters };
  SHELL.viewEl.replaceChildren(loading());
  try {
    const node = (!state.me.privacy_accepted_at && r.id !== 'guide') ? privacyGate(() => route()) : await r.view(ctx);
    if (token !== SHELL.token) return;
    SHELL.viewEl.replaceChildren(node); window.scrollTo(0, 0);
  } catch (e) { if (token === SHELL.token) SHELL.viewEl.replaceChildren(errorBox(e)); console.error(e); }
}
window.addEventListener('hashchange', route);

/* ------------------------------ session ------------------------------ */
async function loadFor(session) {
  if (!session) { state.userId = null; state.me = null; state.session = null; SHELL.viewEl = null; renderAuth(); return; }
  state.session = session; state.userId = session.user.id;
  let me = null;
  try { for (let i = 0; i < 4 && !me; i++) { me = await getProfile(state.userId); if (!me) await new Promise((r) => setTimeout(r, 500)); } }
  catch (e) { gate(h('div', { class: 'panel stack' }, h('p', { class: 'err' }, frError(e)), h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, 'Réessayer'))); return; }
  if (!me) { gate(h('div', { class: 'panel stack' }, h('p', null, 'Profil introuvable. Déconnecte-toi puis réessaie.'), h('button', { class: 'btn', type: 'button', onclick: () => sb.auth.signOut() }, 'Se déconnecter'))); return; }
  state.me = me;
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
  renderShell(); route(); refreshCounters();
}

async function boot() {
  if (!configured) { renderSetup(); return; }
  clear(root).append(loading());
  sb.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { state.session = session; state.recovery = true; renderRecovery(); return; }
      if (state.recovery) return;
      const id = session ? session.user.id : null;
      if (event === 'SIGNED_OUT' || id !== state.userId) loadFor(session);
    }, 0);
  });
}
boot();
