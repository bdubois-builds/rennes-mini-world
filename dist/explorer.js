(() => {
  'use strict';

  const themes = {
    all: 'Tout', heritage: 'Patrimoine', water: 'Eau', gardens: 'Parcs',
    sport: 'Sport', bars: 'Bistrots', schools: 'Écoles', districts: 'Quartiers', hamlets: 'Lieux-dits'
  };
  const walks = [
    {title: 'Le cœur de Rennes', image: 'balade-centre.webp', stops: [
      'Mairie de Rennes', 'Ancien Parlement de Bretagne', 'Cathédrale Saint-Pierre', 'Parc du Thabor'
    ]},
    {title: 'Au fil de l’eau', image: 'balade-eau.webp', stops: [
      'La Vilaine', 'Canal d’Ille-et-Rance', 'L’Ille'
    ]}
  ];
  const paths = {
    search: 'M20.5 20.5l-4.8-4.8M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    close: 'm6 6 12 12M18 6 6 18',
    heritage: 'm3 8 9-5 9 5H3ZM5 18V11m5 7V11m4 7V11m5 7V11M3 21h18',
    water: 'M2 8q2 3 5 0t5 0 5 0 5 0M2 13q2 3 5 0t5 0 5 0 5 0M2 18q2 3 5 0t5 0 5 0 5 0',
    gardens: 'M12 20v-8m0 4 4-5M5 15q-2-6 4-9 4-2 11-3 1 9-3 13-5 5-12-1Z',
    sport: 'M3 6h18v12H3Zm9 0v12M3 9h3v6H3m18-6h-3v6h3',
    bars: 'M6 5h10v12a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3ZM16 8h2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H16M6 9h10',
    schools: 'm2 9 10-5 10 5-10 5L2 9Zm4 2v5q6 4 12 0v-5M22 9v7',
    districts: 'M3 20V8h7v12m0-16h8v16m0-9h3v9M2 20h20M6 12h1m-1 4h1m6-8h2m-2 4h2m-2 4h2',
    hamlets: 'm3 11 7-6 7 6m-12-1v9h10v-9m0-5 6 5v7m-12 2v-5h3v5',
    pin: 'M19 9c0 6-7 12-7 12S5 15 5 9a7 7 0 1 1 14 0Zm-5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    previous: 'm14 5-7 7 7 7',
    next: 'm10 5 7 7-7 7',
    finish: 'm4 12 5 5L20 6'
  };
  const normalize = value => String(value || '').toLocaleLowerCase('fr')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ').trim();

  function group(p) {
    const type = normalize(p.desc);
    const name = normalize(p.name);
    if (/^parc\b/.test(name) || type === 'parc') return 'gardens';
    if (/cours d eau|riviere|plan d eau/.test(type)) return 'water';
    if (/stade|sport/.test(type)) return 'sport';
    if (/\b(bar|cafe|bistrot|pub)\b/.test(type)) return 'bars';
    if (/ecole|college|lycee/.test(type)) return 'schools';
    if (type === 'quartier') return 'districts';
    if (type.includes('lieu dit')) return 'hamlets';
    return 'heritage';
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function icon(key) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[key] || paths.pin);
    svg.append(path);
    return svg;
  }
  function button(className, label, callback) {
    const node = element('button', className);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.onclick = callback;
    return node;
  }

  window.installRennesExplorer = ({meta, panel, go, close}) => {
    const official = meta.pois || [];
    const names = new Map(official.map(p => [p.name, p]));
    const seen = new Set();
    const alternateTerms = {
      'Mairie de Rennes': 'hôtel de ville',
      'Roazhon Park': 'stade rennais football',
      'Ancien Parlement de Bretagne': 'parlement',
      'Chez Marco': 'bistrot café brasserie supporters stade rennais route de lorient',
      'Roazhon Pub': 'bistrot café guinguette supporters stade rennais route de lorient'
    };
    const places = [...official, ...(meta.labels || [])].filter(p => {
      if (!p.name || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
      const key = [normalize(p.name).replace(/ /g, ''), p.x, p.y].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((p, index) => {
      const category = group(p);
      const term = normalize(p.name);
      return {p, index, term, category, text: [term, normalize(p.desc), normalize(themes[category]), normalize(alternateTerms[p.name])].join(' ')};
    });
    const officialSet = new Set(official);
    const publishedWalks = walks.map(w => ({...w, stops: w.stops.map(name => names.get(name)).filter(Boolean)}))
      .filter(w => w.stops.length > 1);

    panel.replaceChildren();
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-labelledby', 'rx-heading');
    const head = element('div', 'rx-head');
    const title = element('h2', null, 'Explorer');
    title.id = 'rx-heading';
    title.tabIndex = -1;
    const dismiss = button('rx-icon-button', 'Fermer Explorer', () => {
      close();
      document.getElementById('exploreBtn')?.focus();
    });
    dismiss.append(icon('close'));
    head.append(title, dismiss);
    const search = element('label', 'rx-search');
    search.append(icon('search'));
    const input = element('input');
    input.type = 'search';
    input.placeholder = 'Un lieu, un quartier…';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Rechercher un lieu ou un quartier');
    input.setAttribute('aria-controls', 'rx-results');
    search.append(input);
    const filters = element('div', 'rx-filters');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', 'Catégories de lieux');
    const body = element('div', 'rx-body');
    const featured = element('section', 'rx-featured');
    featured.append(element('h3', null, 'Balades'));
    const deck = element('div', 'rx-deck');
    featured.append(deck);
    const resultHeading = element('div', 'rx-list-heading');
    const placeTitle = element('h3', null, 'Lieux à explorer');
    const count = element('span', 'rx-count');
    count.setAttribute('role', 'status');
    resultHeading.append(placeTitle, count);
    const list = element('div', 'rx-results');
    list.id = 'rx-results';
    body.append(featured, resultHeading, list);
    panel.append(head, search, filters, body);

    let category = 'all';
    let currentWalk = null;
    let position = 0;
    const bar = element('nav', 'rx-walk-bar');
    bar.hidden = true;
    bar.setAttribute('aria-label', 'Étapes de la balade');
    const details = element('div', 'rx-walk-details');
    details.setAttribute('role', 'status');
    const stepInfo = element('div', 'rx-step-info');
    const currentName = element('strong', 'rx-step-name');
    const progress = element('div', 'rx-track');
    progress.setAttribute('aria-hidden', 'true');
    details.append(stepInfo, currentName, progress);
    const prev = button('rx-step-button', 'Étape précédente', () => visit(position - 1));
    prev.append(icon('previous'));
    const next = button('rx-step-button rx-forward', 'Étape suivante', () => {
      if (position === currentWalk.stops.length - 1) leaveWalk();
      else visit(position + 1);
    });
    const quit = button('rx-icon-button rx-leave', 'Quitter la balade', leaveWalk);
    quit.title = 'Quitter la balade';
    quit.append(icon('close'));
    bar.append(details, prev, next, quit);
    document.body.append(bar);

    function stop() {
      currentWalk = null;
      bar.hidden = true;
      document.body.classList.remove('rx-walking');
    }
    function leaveWalk() {
      stop();
      document.getElementById('exploreBtn')?.focus();
    }
    function visit(index) {
      if (!currentWalk || index < 0 || index >= currentWalk.stops.length) return;
      position = index;
      const p = currentWalk.stops[index];
      const last = index === currentWalk.stops.length - 1;
      stepInfo.textContent = currentWalk.title + ' · ' + (index + 1) + ' / ' + currentWalk.stops.length;
      currentName.textContent = p.name;
      prev.disabled = index === 0;
      prev.title = 'Étape précédente';
      next.setAttribute('aria-label', last ? 'Terminer la balade' : 'Étape suivante');
      next.title = next.getAttribute('aria-label');
      next.replaceChildren(icon(last ? 'finish' : 'next'));
      progress.replaceChildren(...currentWalk.stops.map((_, i) => element('i', i <= index ? 'rx-reached' : '')));
      go(p);
    }
    for (const w of publishedWalks) {
      const b = button('rx-walk', 'Commencer la balade « ' + w.title + ' »', () => {
        currentWalk = w;
        close();
        document.body.classList.add('rx-walking');
        bar.hidden = false;
        visit(0);
        next.focus({preventScroll:true});
      });
      const thumb = element('img');
      thumb.src = w.image;
      thumb.loading = 'lazy';
      thumb.decoding = 'async';
      thumb.alt = '';
      thumb.width = 480; thumb.height = 210;
      const caption = element('div', 'rx-walk-caption');
      caption.append(element('b', null, w.title), element('span', null, w.stops.length + ' étapes'));
      b.append(thumb, caption);
      deck.append(b);
    }

    const chips = new Map();
    for (const [key, label] of Object.entries(themes)) {
      if (key !== 'all' && !places.some(p => p.category === key)) continue;
      const chip = button('rx-chip', label, () => { category = key; render(); });
      chip.textContent = label;
      chips.set(key, chip);
      filters.append(chip);
    }
    function render() {
      const query = normalize(input.value);
      const words = query.split(' ').filter(Boolean);
      const featuredList = !query && category === 'all';
      for (const [key, chip] of chips) chip.setAttribute('aria-pressed', String(key === category));
      featured.hidden = !featuredList || !publishedWalks.length;
      const hits = places.filter(row => (category === 'all' || row.category === category)
        && (!featuredList || officialSet.has(row.p))
        && words.every(w => row.text.includes(w)));
      if (query) {
        const rank = row => row.term === query ? 0 : row.term.startsWith(query) ? 1 : row.term.includes(query) ? 2 : 3;
        hits.sort((a,b) => rank(a) - rank(b) || a.index - b.index);
      } else if (!featuredList) hits.sort((a,b) => a.p.name.localeCompare(b.p.name, 'fr'));
      placeTitle.textContent = query ? 'Résultats' : featuredList ? 'Lieux à explorer' : themes[category];
      count.textContent = hits.length + (hits.length === 1 ? ' lieu' : ' lieux');
      list.replaceChildren();
      body.scrollTop = 0;
      if (!hits.length) {
        list.append(element('p', 'rx-empty', 'Aucun lieu trouvé. Essayez un autre nom ou une autre catégorie.'));
        return;
      }
      const rows = document.createDocumentFragment();
      for (const row of hits) {
        const p = row.p;
        const b = button('rx-place', p.name + ' · ' + p.desc, () => {
          stop(); close(); go(p);
        });
        const glyph = element('span', 'rx-place-icon');
        glyph.append(icon(row.category));
        const copy = element('span', 'rx-place-copy');
        copy.append(element('b', null, p.name), element('small', null, p.desc));
        b.append(glyph, copy);
        rows.append(b);
      }
      list.append(rows);
    }
    input.addEventListener('input', render);
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        list.querySelector('button')?.focus();
      }
      if (e.key === 'Enter' && list.childElementCount === 1) list.querySelector('button')?.click();
    });
    panel.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismiss.click();
      }
    });
    bar.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        leaveWalk();
      }
    });
    render();
    return {
      opened() {
        if (matchMedia('(pointer: fine)').matches) input.focus({preventScroll:true});
        else title.focus({preventScroll:true});
      },
      stop
    };
  };
})();
