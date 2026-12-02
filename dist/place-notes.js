(() => {
  'use strict';

  const notes = new Map([
    ['Mairie de Rennes', ['mairie', 'Hôtel de ville', 'Le beffroi donne sur une grande place dont les lignes claires se détachent du pavé.']],
    ['Ancien Parlement de Bretagne', ['parlement', 'Palais', 'Quatre ailes aux toits d’ardoise entourent une cour carrée, juste derrière les arcades de la façade.']],
    ['Canal d’Ille-et-Rance', ['canal', 'Canal', 'Le ruban d’eau tourne entre les berges plantées. Une promenade claire en épouse la courbe.']],
    ['Cathédrale Saint-Pierre', ['cathedrale', 'Cathédrale', 'Les deux tours carrées émergent des toits. Derrière elles, la longue nef traverse l’îlot.']],
    ['Collège les Gayeulles', ['college', 'Collège', 'De longs bâtiments bas bordent la cour, séparée de la rue par un rideau d’arbres.']],
    ['La Vilaine', ['vilaine', 'Rivière', 'Le long des quais, les façades forment deux rangées serrées de part et d’autre de l’eau.']],
    ['L’Ille', ['ille', 'Rivière', 'Au creux de la verdure, de petits bras d’eau se dessinent entre les arbres.']],
    ['Manoir de Baud', ['baud', 'Manoir', 'La maison au toit d’ardoise forme un îlot de verdure entre la chaussée et les grands toits voisins.']],
    ['Manoir de la Haute-Chalais', ['haute-chalais', 'Manoir', 'Une rue bordée de maisons croise une large avenue. À côté, les bâtiments se cachent sous les feuillages.']],
    ['Parc des Gayeulles', ['gayeulles', 'Parc', 'Observez le passage du sous-bois aux pelouses ouvertes. Un terrain de sport apparaît en lisière.']],
    ['Parc du Thabor', ['thabor', 'Jardin', 'Les pelouses s’ouvrent entre les massifs. De petites allées claires guident le regard à travers les arbres.']],
    ['Roazhon Park', ['roazhon', 'Stade', 'Le rectangle vert s’ouvre au creux des tribunes rouges. Sur un côté, les arbres séparent le stade de la Vilaine.']],
    ['Chez Marco', ['chez-marco', 'Bar-restaurant', 'La maison de pierre et de brique tient l’angle, store rouge déplié face à la tribune. Les soirs de match, tout commence ici.']],
    ['Roazhon Pub', ['roazhon-pub', 'Bar-restaurant', 'Bar, restaurant et guinguette : la longue façade claire regarde le parvis du stade, de l’autre côté de la rue de Lorient.']]
  ]);

  const panel = document.createElement('aside');
  panel.className = 'place-note';
  panel.id = 'place-note';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'place-note-title');
  panel.innerHTML = `
    <div class="place-note-media"><img alt="" decoding="async" width="400" height="288"></div>
    <div class="place-note-copy">
      <button class="place-note-toggle" type="button" aria-controls="place-note-observation" aria-expanded="true">
        <span class="place-note-kind"></span>
        <span class="place-note-heading"><strong id="place-note-title"></strong>
          <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg>
        </span>
      </button>
      <p id="place-note-observation"></p>
    </div>
    <button type="button" class="place-note-close" aria-label="Fermer la fiche" title="Fermer la fiche">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17"/></svg>
    </button>`;
  document.body.append(panel);
  const toggle = panel.querySelector('.place-note-toggle');
  const image = panel.querySelector('img');
  const observation = panel.querySelector('p');
  const title = panel.querySelector('strong');
  const kind = panel.querySelector('.place-note-kind');
  const compact = matchMedia('(max-height:510px), (max-width:360px)');
  let expandedByUser;

  function expand(on) {
    panel.classList.toggle('place-note-folded', !on);
    observation.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
    toggle.title = on ? 'Replier la fiche' : 'Déplier la fiche';
  }
  function show(place) {
    const details = notes.get(place?.name);
    if (!details) { hide(); return; }

    const [file, category, text] = details;
    const path = 'lieux/' + file + '.webp';
    if (image.getAttribute('src') !== path) image.setAttribute('src', path);
    title.textContent = place.name;
    kind.textContent = category;
    observation.textContent = text;
    expand(expandedByUser ?? !compact.matches);
    panel.hidden = false;
  }
  function hide() { panel.hidden = true; }
  function dismiss() {
    const active = document.activeElement;
    hide();
    window.dispatchEvent(new Event('rennes:place-dismiss'));
    if (panel.contains(active)) document.getElementById('map')?.focus({preventScroll:true});
  }
  toggle.addEventListener('click', () => {
    expandedByUser = observation.hidden;
    expand(expandedByUser);
  });
  panel.querySelector('.place-note-close').addEventListener('click', dismiss);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || panel.hidden || !panel.getClientRects().length) return;
    const active = document.activeElement;
    if (active !== document.body && active !== document.getElementById('map') && !panel.contains(active)) return;
    event.preventDefault();
    dismiss();
  });
  window.RennesPlaces = {show, hide};
})();
