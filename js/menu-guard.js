/* Garde des menus ouverts par appui long.
   Quand on lève le doigt après l'appui long, le navigateur envoie un « clic » à l'endroit du doigt,
   c'est-à-dire souvent sur une option ou un emoji qui vient d'apparaître. Ici, une option du menu
   n'est prise en compte que si le doigt (ou la souris) s'est posé DANS le menu après son ouverture.
   Le clavier (Entrée / Espace) reste toujours accepté. */
export function guardMenu(pop) {
  let armed = false;
  pop.addEventListener('pointerdown', () => { armed = true; }, true);
  pop.addEventListener('click', (e) => {
    if (armed || e.detail === 0) return; // e.detail === 0 : activé au clavier
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  }, true);
  return pop;
}
