/* Scenes painted over the map: the metro plan and three illustrated moments.
   Positions use the viewer's oblique IGN grid: five pixels per horizontal metre. */
window.installRennesScenes = function ({camera, view, go}) {
  const stations = window.rennesMetroStations;
  const lines = {
    a: {color: '#ff9883', stops: 'JFK VU PON ANF STA REP CDG GAR JCA GCL HFR ITA TRI BLO POT'.split(' ')},
    b: {color: '#8ae5ae', stops: 'SJG LCO CLE MAB COL GAR SGE STA JFE GCH LGA IJC BUN ATA CVI'.split(' ')}
  };
    const scenes = {
    metro: {slug: 'metro', title: 'Métro souterrain', note: 'Plan des lignes · circulation illustrée'},
    market: {slug: 'marche', title: 'Marché des Lices', note: 'Samedi matin · scène illustrée', at: [24520, 22250]},
    stadium: {slug: 'match', title: 'Soir de match', note: 'Roazhon Park · scène illustrée', at: [15150, 27190], light: 'night'},
    march: {slug: 'cortege', title: 'Le cortège', note: 'République · manifestation imaginaire', at: [26495, 22950]}
  };
  const sceneZoom = .62, secondsPerStop = 7, trainsPerLine = 4;
  const starUrl = 'https://data.explore.star.fr/api/explore/v2.1/catalog/datasets/tco-metro-circulation-passages-tr/records?';

  // Places measured on the painting.
  const marketRows = [
    {from: [24485, 22162], to: [24605, 22210], stalls: 4},
    {from: [24463, 22198], to: [24583, 22246], stalls: 4},
    {from: [24441, 22234], to: [24561, 22282], stalls: 4}
  ];
  const stands = [
    {from: [15025, 27182], to: [15394, 26951], fans: 96},
    {from: [15462, 26965], to: [15606, 27074], fans: 38}
  ];
  // The pitch as painted: one corner and its two touchlines.
  const pitch = {corner: [15028, 27233], length: [385, -242], width: [185, 152]};
  // 4-4-2, as [along the pitch, across it] for the side defending the near goal.
  const formation = [[.04, .5], [.2, .15], [.18, .38], [.18, .62], [.2, .85], [.36, .12], [.33, .4], [.33, .6], [.36, .88], [.47, .38], [.47, .62]];
  const forecourt = {from: [14700, 27330], to: [14905, 27500], walkers: 22, width: 16};
  const marchRoute = {from: [26150, 23024], to: [26840, 22838], walkers: 78, width: 9};

  const panel = document.getElementById('lifePanel');
  const life = document.getElementById('lifeCanvas');
  const lifeButton = document.getElementById('lifeBtn');
  const play = panel.querySelector('[data-play]');
  const layer = document.createElement('canvas');
  layer.id = 'sceneLayer';
  layer.hidden = true;
  layer.setAttribute('aria-hidden', 'true');
  life.after(layer);
  const g = layer.getContext('2d');

  const menu = document.createElement('div');
  menu.className = 'scene-menu';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-labelledby', 'scene-menu-title');
  const menuTitle = document.createElement('p');
  menuTitle.id = 'scene-menu-title';
  menuTitle.className = 'scene-menu-title';
  menuTitle.textContent = 'Scènes';
  const menuButtons = document.createElement('div');
  menuButtons.className = 'scene-menu-buttons';
  menu.append(menuTitle, menuButtons);
  // The light selector is inserted after the heading later, so it ends up above the scenes.
  const heading = panel.querySelector('.life-heading');
  if (heading) heading.after(menu); else panel.prepend(menu);

  const card = document.createElement('section');
  card.id = 'sceneCard';
  card.hidden = true;
  card.setAttribute('aria-label', 'Scène en cours');
  const leaveButton = document.createElement('button');
  leaveButton.type = 'button';
  leaveButton.className = 'leave';
  leaveButton.textContent = '×';
  leaveButton.setAttribute('aria-label', 'Quitter la scène');
  const cardNote = document.createElement('small');
  const cardTitle = document.createElement('strong');
  const stationRow = document.createElement('div');
  stationRow.className = 'station';
  const stationLabel = document.createElement('label');
  stationLabel.textContent = 'Station ';
  const station = document.createElement('select');
  stationLabel.append(station);
  const fitButton = document.createElement('button');
  fitButton.type = 'button';
  fitButton.className = 'fit';
  fitButton.textContent = 'Voir tout le réseau';
  const output = document.createElement('output');
  output.setAttribute('aria-live', 'polite');
  const departures = document.createElement('ul');
  departures.className = 'departures';
  stationRow.append(stationLabel, fitButton, output, departures);
  card.append(leaveButton, cardNote, cardTitle, stationRow);
  document.body.append(card);

  const byName = Object.entries(stations).sort((a, b) => a[1][0].localeCompare(b[1][0], 'fr'));
  for (const [code, [name]] of byName) station.add(new Option(name, code));
  station.value = 'STA';

  let active = '', timer = 0, request = null, clock = 0, last = 0, predictions = [];
  let borrowedLight = null;
  // Trains standing at the selected station, so that each arrival is announced once.
  const docked = new Set();
  const buttons = new Map();

  function restoreLight() {
    // Give the light back only if the visitor kept the one the scene chose.
    if (borrowedLight && window.RennesLight?.getMode() === borrowedLight.scene) {
      window.RennesLight.setMode(borrowedLight.previous, {persist: false});
    }
    borrowedLight = null;
  }
  function stopMetro() {
    departures.replaceChildren();
    clearInterval(timer);
    request?.abort();
    request = null;
    predictions = [];
  }
  function mark(id) {
    active = id;
    document.body.classList.toggle('rx-scene', Boolean(id));
    document.body.classList.toggle('rx-metro', id === 'metro');
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === id));
  }
  function leave() {
    if (!active) return;
    stopMetro();
    restoreLight();
    mark('');
    card.hidden = true;
    layer.hidden = true;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, layer.width, layer.height);
    lifeButton.focus();
  }
  function enter(id) {
    const scene = scenes[id];
    stopMetro();
    restoreLight();
    mark(id);
    clock = last = 0;
    layer.hidden = false;
    card.hidden = false;
    cardNote.textContent = scene.note;
    cardTitle.textContent = scene.title;
    stationRow.hidden = id !== 'metro';
    if (scene.light && window.RennesLight && window.RennesLight.getMode() !== scene.light) {
      borrowedLight = {previous: window.RennesLight.getMode(), scene: scene.light};
      window.RennesLight.setMode(scene.light, {persist: false});
    }
    if (id === 'metro') {
      fitNetwork();
      passages();
      timer = setInterval(() => { if (!document.hidden) passages(); }, 30000);
    } else {
      go(...scene.at, sceneZoom);
    }
    leaveButton.focus();
  }

  // Frame the 28 stations in the space left free by the header and the card.
  function fitNetwork() {
    const {width, height} = view();
    const points = Object.values(stations);
    const xs = points.map(p => p[1]), ys = points.map(p => p[2]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    // On a phone the card spans the screen, so the plan goes above it; otherwise beside it.
    const box = card.getBoundingClientRect();
    const cardSpansScreen = box.width > width * .55;
    const top = 84, right = 30;
    const left = cardSpansScreen ? 30 : box.right + 24;
    const bottom = cardSpansScreen ? height - box.top + 14 : 56;
    const z = Math.min((width - left - right) / (maxX - minX), (height - top - bottom) / (maxY - minY));
    go((minX + maxX) / 2 + (right - left) / 2 / z, (minY + maxY) / 2 + (bottom - top) / 2 / z, z);
  }

  async function passages() {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    predictions = [];
    departures.replaceChildren();
    output.textContent = 'Consultation de STAR…';
    const now = new Date();
    const name = stations[station.value][0].replaceAll("'", "''");
    const params = new URLSearchParams({
      where: "nomarret='" + name + "' AND depart >= date'" + now.toISOString() + "'",
      order_by: 'depart',
      limit: '12'
    });
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(starUrl + params, {signal: controller.signal});
      if (!response.ok) throw new Error('STAR ' + response.status);
      const {results = []} = await response.json();
      if (request !== controller) return;
      const seen = new Set(), rows = [];
      for (const r of results) {
        const line = String(r.nomcourtligne ?? '').toLowerCase();
        const seconds = (Date.parse(r.depart) - Date.now()) / 1000;
        const measured = Boolean(r.precision?.includes('Temps réel'));
        if (!Number.isFinite(seconds) || seconds < 0) continue;
        if (measured) predictions.push({line, depart: Date.parse(r.depart)});
        const key = line + '→' + r.destination;
        if (seen.has(key)) continue;
        seen.add(key);
        // Round down so that "imminent" and the halo on the plan agree.
        const minutes = Math.floor(seconds / 60);
        const row = document.createElement('li');
        const badge = document.createElement('b');
        badge.textContent = line.toUpperCase();
        badge.style.background = lines[line]?.color || '#d8cfb9';
        const destination = document.createElement('span');
        destination.textContent = r.destination;
        const wait = document.createElement('span');
        wait.className = 'wait';
        wait.textContent = minutes ? minutes + ' min' : 'imminent';
        // Timetable times, as opposed to measured ones, are marked as such.
        if (!measured) { wait.textContent += ' · prévu'; row.className = 'planned'; }
        row.append(badge, destination, wait);
        rows.push(row);
      }
      const time = now.toLocaleTimeString('fr-FR', {timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit'});
      departures.replaceChildren(...rows);
      output.textContent = rows.length ? 'Passages STAR · ' + time : 'STAR · Aucun départ annoncé';
    } catch {
      if (request === controller) output.textContent = 'Horaires STAR indisponibles · plan accessible';
    } finally {
      clearTimeout(timeout);
    }
  }

  // Station under a screen point while the plan is open.
  function stationAt(sx, sy, reach = 18) {
    if (active !== 'metro') return null;
    const {width, height} = view(), z = camera.z;
    let best = null, bestDistance = reach;
    for (const [code, [, x, y]] of Object.entries(stations)) {
      const distance = Math.hypot((x - camera.x) * z + width / 2 - sx, (y - camera.y) * z + height / 2 - sy);
      if (distance < bestDistance) { best = code; bestDistance = distance; }
    }
    return best;
  }
  function pick(sx, sy, pointerType) {
    const code = stationAt(sx, sy, pointerType === 'touch' ? 26 : 18);
    if (!code) return false;
    if (code !== station.value) { station.value = code; passages(); }
    return true;
  }
  function open(slug) {
    const id = Object.keys(scenes).find(key => scenes[key].slug === slug);
    if (id) enter(id);
    return Boolean(id);
  }

  station.addEventListener('change', passages);
  fitButton.addEventListener('click', fitNetwork);
  leaveButton.addEventListener('click', leave);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && active) leave(); });
  for (const [id, scene] of Object.entries(scenes)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = scene.title;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => enter(id));
    menuButtons.append(button);
    buttons.set(id, button);
  }

  // Stable pseudo-random value in [0, 1) for item i and channel k.
  function noise(i, k) {
    const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return v - Math.floor(v);
  }
  function dot(x, y, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  function rect(x, y, w, h, color) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  function person(x, y, color) {
    dot(x + 3.5, y + 1.5, 4.6, '#3a323166');
    rect(x - 3, y - 9, 6, 9, color);
    dot(x, y - 11.5, 3.2, '#c68c65');
  }
  function flag(x, y, width, color, sway) {
    rect(x, y - 36, 1.8, 28, '#5a4538');
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x + 1.8, y - 36);
    g.lineTo(x + 1.8 + width, y - 35 + sway);
    g.lineTo(x + 1.8 + width, y - 24 + sway);
    g.lineTo(x + 1.8, y - 25);
    g.fill();
  }
  function along({from, to}, t, offset = 0) {
    const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy);
    return [from[0] + dx * t - dy / length * offset, from[1] + dy * t + dx / length * offset];
  }
  // Painter's order: what stands lower on the screen is drawn last.
  function drawSorted(items) {
    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();
  }

  function drawMetro(width, height, z) {
    const toScreen = ([, x, y]) => [(x - camera.x) * z + width / 2, (y - camera.y) * z + height / 2];
    rect(0, 0, width, height, 'rgba(13,26,39,.84)');
    const allNames = z >= .045;
    const selected = station.value;
    const labels = [];
    for (const [id, {color, stops}] of Object.entries(lines)) {
      const points = stops.map(code => toScreen(stations[code])), span = stops.length - 1;
      g.strokeStyle = color;
      g.lineWidth = Math.max(2.5, Math.min(4, z * 110));
      g.lineJoin = g.lineCap = 'round';
      g.beginPath();
      points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.stroke();
      const radius = Math.max(2.6, Math.min(4, z * 110));
      stops.forEach((code, i) => {
        const [x, y] = points[i];
        dot(x, y, radius, color);
        dot(x, y, radius / 2, '#162c39');
        // A terminus name goes on the side away from its line.
        const neighbour = i === 0 ? points[1] : i === span ? points[span - 1] : null;
        if (code === selected || allNames || neighbour) labels.push({code, x, y, left: Boolean(neighbour) && neighbour[0] > x});
      });
      // A halo marks a measured passage due within a minute at the selected station.
      const due = predictions.some(p => p.line === id && p.depart - Date.now() >= 0 && p.depart - Date.now() < 60000);
      if (due && stops.includes(selected)) {
        const [x, y] = toScreen(stations[selected]);
        g.strokeStyle = color;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 11 + 2 * Math.sin(clock * 2), 0, Math.PI * 2);
        g.stroke();
      }
      // Trains shuttle between the two termini and slow down at each station.
      const loop = span * 2;
      const length = Math.max(9, Math.min(20, z * 560));
      for (let k = 0; k < trainsPerLine; k++) {
        const p = (clock / secondsPerStop + k * loop / trainsPerLine) % loop;
        const outbound = p < span, position = outbound ? p : loop - p;
        const i = Math.min(span - 1, Math.floor(position)), f = position - i;
        // Tell the sound when a train pulls in at the selected station.
        const stop = Math.round(position), key = id + k;
        if (Math.abs(position - stop) < .05 && stops[stop] === selected) {
          if (!docked.has(key)) window.dispatchEvent(new CustomEvent('rennes:metro-stop', {detail: {line: id, station: selected}}));
          docked.add(key);
        } else docked.delete(key);
        const eased = f * f * (3 - 2 * f);
        const [x, y] = points[i], [u, v] = points[i + 1];
        g.save();
        g.translate(x + (u - x) * eased, y + (v - y) * eased);
        g.rotate(Math.atan2(v - y, u - x) + (outbound ? 0 : Math.PI));
        g.scale(length / 20, length / 20);
        rect(-10, -4, 20, 8, '#f9edcf');
        rect(-8, -2, 5, 3, '#345562');
        rect(-1, -2, 5, 3, '#345562');
        rect(6, -3, 3, 6, color);
        g.restore();
      }
    }
    g.textBaseline = 'alphabetic';
    g.lineWidth = 3;
    g.strokeStyle = '#0d1a27';
    for (const {code, x, y, left} of labels) {
      const chosen = code === selected;
      if (chosen) dot(x, y, 7, '#fff4d5');
      g.font = chosen ? 'bold 14px system-ui' : '12px system-ui';
      g.fillStyle = chosen ? '#fff4d5' : '#d9e2e4';
      const name = stations[code][0], textWidth = g.measureText(name).width;
      // Keep names on screen near either edge.
      const fitsLeft = x - 11 - textWidth > 6, fitsRight = x + 11 + textWidth < width - 6;
      const tx = (left && !chosen && fitsLeft) || !fitsRight ? x - 11 - textWidth : x + 11;
      g.strokeText(name, tx, y - 8);
      g.fillText(name, tx, y - 8);
    }
  }

  function drawMarket() {
    const items = [];
    let n = 0;
    for (const row of marketRows) {
      for (let s = 0; s < row.stalls; s++, n++) {
        const [x, y] = along(row, s / (row.stalls - 1));
        const awning = ['#bd5a4a', '#52846b', '#d2a13c'][n % 3];
        items.push({y, draw() {
          rect(x - 17, y - 2, 3, 15, '#76513c');
          rect(x + 14, y - 2, 3, 15, '#76513c');
          rect(x - 19, y - 3, 38, 10, '#c78c54');
          for (let j = 0; j < 6; j++) rect(x - 21 + j * 7, y - 17, 7, 14, j % 2 ? '#f9e7bb' : awning);
          for (let j = 0; j < 5; j++) dot(x - 13 + j * 6.5, y + 2, 2.7, j % 2 ? '#759049' : '#dd9a34');
        }});
        // Shoppers stroll in front of each stall.
        for (let k = 0; k < 2; k++) {
          const px = x + Math.sin(clock * (.35 + .1 * k) + n * 2.1 + k * 3) * 15 + (k ? 9 : -9);
          const py = y + 22 + k * 5 + Math.sin(clock * .5 + n + k) * 2;
          const coat = ['#415a65', '#8a5a44', '#6d6a8c', '#a7493c'][(n + k) % 4];
          items.push({y: py, draw: () => person(px, py, coat)});
        }
      }
    }
    drawSorted(items);
  }

  function drawStadium() {
    const items = [];
    let n = 0;
    for (const stand of stands) {
      for (let i = 0; i < stand.fans; i++, n++) {
        const t = (i + noise(n, 1) * .8) / stand.fans;
        // The wave travels along the stand; fans jump as it passes.
        const jump = Math.max(0, Math.sin(clock * 2.2 - t * 9 + n % 2)) ** 3 * 5;
        const [x, y] = along(stand, t, (noise(n, 2) - .5) * 30);
        const shirt = n % 3 ? '#b62f37' : '#282535';
        const i0 = n;
        items.push({y, draw() {
          person(x, y - jump, shirt);
          if (i0 % 12 === 5) flag(x, y - jump, 17, i0 % 24 === 5 ? '#d6313e' : '#f3ece0', Math.sin(clock * 4 + i0) * 3);
        }});
      }
    }
    // Two elevens follow the ball around the painted pitch.
    const onPitch = (a, b) => [
      pitch.corner[0] + pitch.length[0] * a + pitch.width[0] * b,
      pitch.corner[1] + pitch.length[1] * a + pitch.width[1] * b
    ];
    const ball = [.5 + .4 * Math.sin(clock * .21), .5 + .34 * Math.sin(clock * .33 + 1.3)];
    for (let side = 0; side < 2; side++) {
      formation.forEach(([a, b], i) => {
        const home = side ? [1 - a, 1 - b] : [a, b];
        const pull = i ? .22 : .04;
        const pa = home[0] + (ball[0] - home[0]) * pull + Math.sin(clock * .7 + i * 2.3 + side) * .012;
        const pb = home[1] + (ball[1] - home[1]) * pull + Math.cos(clock * .6 + i * 1.7 + side) * .02;
        const [x, y] = onPitch(pa, pb);
        const shirt = i ? (side ? '#f3ece0' : '#b62f37') : (side ? '#3f8f5b' : '#e3b23c');
        items.push({y, draw: () => person(x, y, shirt)});
      });
    }
    const [bx, by] = onPitch(...ball);
    items.push({y: by, draw() { dot(bx + 1.5, by + 1, 2.4, '#1f2a1f55'); dot(bx, by - 1.5, 2.2, '#ffffff'); }});
    // Late supporters cross the forecourt towards the gates.
    for (let i = 0; i < forecourt.walkers; i++) {
      const t = (noise(i, 3) + clock * .018) % 1;
      const [x, y] = along(forecourt, t, (noise(i, 4) - .5) * 2 * forecourt.width);
      const bob = Math.sin(clock * 6 + i) * .8;
      items.push({y, draw: () => person(x, y + bob, i % 2 ? '#b62f37' : '#282535')});
    }
    drawSorted(items);
  }

  function drawMarch() {
    const items = [];
    for (let i = 0; i < marchRoute.walkers; i++) {
      const t = (i / marchRoute.walkers + noise(i, 5) * .01 + clock * .012) % 1;
      const [x, y] = along(marchRoute, t, (noise(i, 6) - .5) * 2 * marchRoute.width);
      const bob = Math.sin(clock * 5 + i) * .9;
      const coat = ['#395f62', '#bb704d', '#86708e', '#3d4a6b'][i % 4];
      // Walkers fade in and out at both ends of the route.
      const alpha = Math.min(1, t * 12, (1 - t) * 12);
      items.push({y, draw() {
        g.globalAlpha = alpha;
        person(x, y + bob, coat);
        if (i % 9 === 0) flag(x, y + bob, 24, i % 18 ? '#f6d480' : '#e9e4d8', Math.sin(clock * 3 + i) * 3);
        g.globalAlpha = 1;
      }});
    }
    drawSorted(items);
  }

  function render(time) {
    if (!active) return;
    const {width, height, dpr} = view(), z = camera.z;
    if (last && play.getAttribute('aria-pressed') === 'true') clock += Math.min(time - last, 80) / 1000;
    last = time;
    const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
    if (layer.width !== pixelWidth || layer.height !== pixelHeight) {
      layer.width = pixelWidth;
      layer.height = pixelHeight;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    if (active === 'metro') { drawMetro(width, height, z); return; }
    // Street scenes are drawn in map pixels so that they stay pinned to the painting.
    g.translate(width / 2 - camera.x * z, height / 2 - camera.y * z);
    g.scale(z, z);
    if (active === 'market') drawMarket();
    else if (active === 'stadium') drawStadium();
    else drawMarch();
  }
  render.canvas = layer;
  render.pick = pick;
  render.hit = (sx, sy) => Boolean(stationAt(sx, sy));
  render.open = open;
  render.title = () => active && active !== 'metro' ? scenes[active].title : '';
  render.scene = () => active;
  return render;
};
