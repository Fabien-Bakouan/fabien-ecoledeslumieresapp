/* « Application et notifications » : installer le site comme une application et activer les notifications. */
import { h, icon, toast, busy } from '../util.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { device, isStandalone, pushSupported, permission, canPromptInstall, promptInstall, onInstallChange, enablePush, disablePush, currentSub } from '../push.js';

const step = (n, ...content) => h('li', { class: 'ins-step' }, h('span', { class: 'ins-n' }, String(n)), h('div', { class: 'grow' }, ...content));
const kbd = (t) => h('b', { class: 'ins-key' }, t);

export function inAppWarn() {
  if (!device.inApp) return null;
  return h('div', { class: 'ins-warn strong' }, icon('info'), h('div', null, h('strong', null, 'Tu as ouvert le site depuis une autre application (WhatsApp, Facebook…). '), device.ios ? 'Copie le lien puis ouvre-le dans Safari pour pouvoir l\'installer.' : 'Touche ⋮ puis « Ouvrir dans Chrome », ou copie le lien et ouvre-le dans Chrome.',
    h('div', null, h('button', { class: 'btn sm', type: 'button', onclick: () => navigator.clipboard.writeText(location.origin + location.pathname).then(() => toast('Lien copié'), () => toast('Copie impossible ici', true)) }, icon('copy'), 'Copier le lien'))));
}

export function iphoneGuide() {
  const warn = [inAppWarn()].filter(Boolean);
  if (device.ios && device.iosOtherBrowser) {
    warn.push(h('div', { class: 'ins-warn' }, icon('info'), h('div', null, h('strong', null, 'Tu n\'es pas dans Safari. '), 'Copie le lien, ouvre Safari, colle-le dans la barre d\'adresse, puis suis les étapes.',
      h('div', null, h('button', { class: 'btn sm', type: 'button', onclick: () => navigator.clipboard.writeText(location.origin + location.pathname).then(() => toast('Lien copié'), () => toast('Copie impossible ici', true)) }, icon('copy'), 'Copier le lien')))));
  }
  if (device.ios && device.iosVersion && device.iosVersion < 16.4) {
    warn.push(h('div', { class: 'ins-warn' }, icon('info'), h('div', null, 'Ton iPhone doit être à jour (iOS 16.4 ou plus récent) pour recevoir les notifications. Va dans Réglages → Général → Mise à jour logicielle.')));
  }
  return h('div', { class: 'stack' }, ...warn, h('ol', { class: 'ins-steps' },
    step(1, 'Ouvre ce site dans ', kbd('Safari'), '.'),
    step(2, 'Touche le bouton ', kbd('Partager'), ' ', h('span', { class: 'ins-ico' }, icon('share')), ' (en bas de l\'écran, ou en haut sur iPad).'),
    step(3, 'Fais défiler et touche ', kbd('Sur l\'écran d\'accueil'), '. Tu ne le vois pas ? Touche d\'abord ', kbd('Modifier les actions'), ', ou ouvre le site dans Safari (icône boussole).'),
    step(4, 'Touche ', kbd('Ajouter'), ' en haut à droite.'),
    step(5, 'Ferme Safari et ouvre ', kbd('Lumières'), ' depuis la nouvelle icône. Reviens ensuite ici (Menu → Application et notifications) pour activer les notifications.')));
}

export function androidGuide() {
  return h('div', { class: 'stack' }, inAppWarn(), installButton(),
    h('h4', null, 'Avec Chrome'),
    h('ol', { class: 'ins-steps' },
      step(1, 'Ouvre ce site dans ', kbd('Chrome'), '.'),
      step(2, 'Touche ', kbd('⋮'), ' en haut à droite.'),
      step(3, 'Touche ', kbd('Installer l\'application'), ' ou ', kbd('Ajouter à l\'écran d\'accueil'), '.'),
      step(4, 'Confirme avec ', kbd('Installer'), '. L\'icône Lumières apparaît sur ton écran d\'accueil.')),
    h('h4', null, 'Avec Samsung Internet'),
    h('ol', { class: 'ins-steps' },
      step(1, 'Touche ', kbd('≡'), ' en bas à droite.'),
      step(2, 'Touche ', kbd('Ajouter la page à'), ' puis ', kbd('Écran d\'accueil'), '.')));
}

export function computerGuide() {
  return h('div', { class: 'stack' }, installButton(),
    h('h4', null, 'Chrome'),
    h('ol', { class: 'ins-steps' },
      step(1, 'Clique sur l\'icône d\'installation ', h('span', { class: 'ins-ico' }, icon('download')), ' à droite de la barre d\'adresse.'),
      step(2, 'Ou ouvre le menu ', kbd('⋮'), ' → ', kbd('Caster, enregistrer et partager'), ' → ', kbd('Installer la page en tant qu\'application'), '.')),
    h('h4', null, 'Microsoft Edge'),
    h('ol', { class: 'ins-steps' }, step(1, 'Menu ', kbd('⋯'), ' → ', kbd('Applications'), ' → ', kbd('Installer ce site en tant qu\'application'), '.')),
    h('h4', null, 'Safari sur Mac'),
    h('ol', { class: 'ins-steps' }, step(1, 'Menu ', kbd('Fichier'), ' → ', kbd('Ajouter au Dock'), '.')),
    h('p', { class: 'muted small' }, 'Firefox ne permet pas d\'installer le site, mais les notifications fonctionnent quand même dans le navigateur.'));
}

function installButton() {
  const wrap = h('div');
  const paint = () => wrap.replaceChildren(canPromptInstall() ? h('button', { class: 'btn primary', type: 'button', onclick: async () => { const r = await promptInstall(); if (r === true) toast('Application installée 🙏'); else if (!r) toast('Utilise les étapes ci-dessous : le navigateur n\'a pas ouvert sa fenêtre d\'installation.', true); paint(); } }, icon('download'), 'Installer l\'application') : '');
  paint(); onInstallChange(paint);
  return wrap;
}

function installCard() {
  if (isStandalone()) {
    return h('section', { class: 'card ins-card done' }, h('span', { class: 'act-ico t-green' }, icon('check')),
      h('div', { class: 'grow' }, h('strong', null, 'L\'application est installée'), h('p', { class: 'muted small' }, 'Tu utilises l\'École des Lumières depuis son icône. 🙏')));
  }
  const guides = { iphone: ['iPhone / iPad', iphoneGuide], android: ['Android', androidGuide], computer: ['Ordinateur', computerGuide] };
  let cur = device.kind;
  const body = h('div');
  const tabs = h('div', { class: 'tabs wrap', role: 'tablist' });
  const paint = () => {
    tabs.replaceChildren(...Object.entries(guides).map(([k, [label]]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === cur), class: k === cur ? 'on' : '', onclick: () => { cur = k; paint(); } }, label)));
    body.replaceChildren(guides[cur][1]());
  };
  paint();
  return h('section', { class: 'card stack ins-card' },
    h('div', { class: 'row' }, h('span', { class: 'act-ico t-blue' }, icon('download')),
      h('div', { class: 'grow' }, h('h3', null, '1. Ajouter l\'application à l\'écran d\'accueil'),
        h('p', { class: 'muted small' }, 'Elle s\'ouvrira comme une vraie application, avec son icône, sans passer par le navigateur.'))),
    tabs, body);
}

async function notifCard() {
  const box = h('section', { class: 'card stack ins-card' });
  const head = h('div', { class: 'row' }, h('span', { class: 'act-ico t-coral' }, icon('bell')),
    h('div', { class: 'grow' }, h('h3', null, '2. Activer les notifications'),
      h('p', { class: 'muted small' }, 'Reçois un message sur ton téléphone quand on t\'écrit, quand une réunion est programmée ou va commencer, et pour les nouveautés de l\'École.')));
  const paint = async () => {
    const parts = [head];
    const perm = permission();
    const sub = perm === 'granted' ? await currentSub().catch(() => null) : null;
    if (!pushSupported()) {
      parts.push(h('div', { class: 'ins-warn' }, icon('info'), h('div', null, device.ios && !isStandalone()
        ? 'Sur iPhone, les notifications ne marchent que depuis l\'icône de l\'application. Fais d\'abord l\'étape 1, puis ouvre Lumières depuis ton écran d\'accueil.'
        : 'Ce navigateur ne permet pas les notifications. Essaie avec Chrome, Edge, Safari ou Samsung Internet.')));
    } else if (perm === 'denied') {
      parts.push(h('div', { class: 'ins-warn' }, icon('info'), h('div', null, 'Les notifications sont bloquées pour ce site. ',
        device.ios ? 'Va dans Réglages → Notifications → Lumières, et active « Autoriser les notifications ».' : 'Touche le cadenas à côté de l\'adresse du site (ou les réglages de l\'application), puis autorise les notifications.')));
    } else if (perm === 'granted' && sub) {
      const test = h('button', { class: 'btn sm', type: 'button', onclick: () => busy(test, async () => { try { await api.sendTestPush(); toast('Notification de test envoyée : elle arrive dans quelques secondes'); } catch (e) { toast(e.message, true); } }) }, icon('send'), 'Envoyer un test');
      const off = h('button', { class: 'btn sm ghost', type: 'button', onclick: () => busy(off, async () => { await disablePush(); toast('Notifications coupées sur cet appareil'); paint(); }) }, 'Couper sur cet appareil');
      parts.push(h('div', { class: 'ins-ok' }, icon('check'), h('strong', null, 'Notifications activées sur cet appareil')), h('div', { class: 'row wrap' }, test, off), await prefsBox());
    } else {
      const on = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(on, async () => {
        try { await enablePush(); toast('Notifications activées 🙏'); paint(); } catch (e) { toast(e.message, true); paint(); }
      }) }, icon('bell'), 'Activer les notifications');
      parts.push(on);
    }
    box.replaceChildren(...parts);
  };
  await paint();
  return box;
}

async function prefsBox() {
  const p = await api.getPushPrefs().catch(() => ({}));
  const items = [['dm', 'Messages privés, invitations et assistance'], ['groups', 'Commissions et groupes'], ['meetings', 'Réunions programmées et rappels avant la réunion'], ['news', 'Annonces, posts, notifications de l\'École, verset et méditation']];
  const state = { dm: p.dm !== false, groups: p.groups !== false, meetings: p.meetings !== false, news: p.news !== false,
    rem_30: p.rem_30 !== false, rem_15: p.rem_15 !== false, rem_5: p.rem_5 !== false, rem_start: p.rem_start !== false };
  const box = (k, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: state[k], onchange: async (e) => {
    state[k] = e.target.checked; if (k === 'meetings') rems.hidden = !state.meetings;
    try { await api.setPushPrefs(state); toast('Préférence enregistrée'); } catch (x) { toast(x.message, true); e.target.checked = !e.target.checked; state[k] = e.target.checked; }
  } }), label);
  const rems = h('div', { class: 'stack sm ins-rems', hidden: !state.meetings }, h('span', { class: 'muted small' }, 'Rappels avant chaque réunion :'),
    box('rem_30', '30 minutes avant'), box('rem_15', '15 minutes avant'), box('rem_5', '5 minutes avant'), box('rem_start', 'Au début de la réunion'));
  return h('fieldset', { class: 'stack sm ins-prefs' }, h('legend', { class: 'lbl' }, 'Je veux être prévenu(e) pour :'),
    ...items.map(([k, label]) => k === 'meetings' ? [box(k, label), rems] : box(k, label)));
}

export async function installView() {
  return h('div', { class: 'stack lg' },
    pageHead('Application et notifications', 'Installe l\'École des Lumières sur ton téléphone et reçois les nouvelles importantes.'),
    installCard(), await notifCard(),
    h('p', { class: 'muted small' }, 'Les notifications de messages privés indiquent seulement qui t\'a écrit, jamais le contenu du message.'));
}
