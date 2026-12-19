import { LOGO } from '../config.js';
import { h, icon, toast, busy, fmtShort, confirmBox } from '../util.js';
import { state, can } from '../state.js';
import * as api from '../api.js';
import { pageHead } from '../ui.js';
import { linkify } from '../util.js';

export async function aboutView(ctx) {
  const page = await api.getAbout();
  const body = h('div', { class: 'about-text' });
  const paint = (t) => body.replaceChildren(...linkify(t || ''));
  paint(page && page.body);
  const edit = can('about') ? h('button', { class: 'btn', type: 'button', onclick: () => {
    const ta = h('textarea', { id: 'about-ta', rows: 14, maxlength: 20000 }, page ? page.body : '');
    const save = h('button', { class: 'btn primary', type: 'button', onclick: () => busy(save, async () => {
      if (!(await confirmBox('Publier cette présentation de l\'École ? Tous les membres la verront.', 'Publier'))) return;
      try { await api.saveAbout(ta.value, state.userId); page.body = ta.value; paint(ta.value); toast('Présentation enregistrée'); ctx.rerender(); } catch (e) { toast(e.message, true); }
    }) }, 'Enregistrer');
    body.replaceWith(h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'about-ta' }, 'Texte de présentation'), ta,
      h('span', { class: 'hint' }, 'Les liens commençant par https:// deviennent cliquables. Saute une ligne pour séparer les paragraphes.')),
      h('div', { class: 'row end' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.rerender() }, 'Annuler'), save)));
  } }, icon('edit'), 'Modifier le texte') : null;
  return h('div', { class: 'stack lg' }, pageHead('L\'École des Lumières', 'Qui nous sommes, et pourquoi nous marchons ensemble.', edit),
    h('div', { class: 'card stack' }, h('img', { src: LOGO, alt: '', width: 96, height: 96, class: 'about-logo' }), body,
      page && page.updated_at ? h('p', { class: 'hint' }, `Mis à jour le ${fmtShort(page.updated_at)}`) : null));
}
