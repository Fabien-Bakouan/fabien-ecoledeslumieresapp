import { h, icon } from '../util.js';
import { pageHead } from '../ui.js';
import { whatsappCard } from './home.js';

export async function whatsappView(ctx) {
  return h('div', { class: 'stack lg' },
    pageHead('Groupe WhatsApp', 'Le lien du groupe de l\'École, toujours au même endroit.'),
    whatsappCard({ big: true, onChange: ctx.rerender }),
    h('div', { class: 'card stack sm' }, h('strong', null, 'Bon à savoir'),
      h('ul', { class: 'plain-list' },
        h('li', null, icon('check'), 'Le lien n\'est visible que par les membres validés.'),
        h('li', null, icon('check'), 'Tu le retrouves aussi sur l\'Accueil, en bas de page.'),
        h('li', null, icon('check'), 'Pour les échanges privés, utilise plutôt « Discussions » ici même.'))));
}
