// Positions use the viewer's oblique IGN grid: five pixels per horizontal metre.
window.installRennesLife = function ({canvas, camera, view, fly, follow, reducedMotion}) {
  const ctx = canvas.getContext('2d');
  const menu = document.getElementById('lifeBtn');
  const panel = document.getElementById('lifePanel');
  const inputs = [...panel.querySelectorAll('input')];
  const checks = Object.fromEntries(inputs.map(input => [input.value, input]));
  const play = panel.querySelector('[data-play]');
  const stop = document.createElement('button');
  stop.type = 'button';
  stop.className = 'find life-stop';
  stop.hidden = true;
  stop.textContent = 'Quitter le suivi';
  const status = document.createElement('p');
  status.className = 'life-location';
  status.setAttribute('role', 'status');
  status.hidden = true;
  const header = document.createElement('header');
  header.className = 'life-heading';
  const heading = document.createElement('h2');
  heading.textContent = 'Vie de la carte';
  const dismiss = document.createElement('button');
  dismiss.type = 'button'; dismiss.className = 'life-dismiss'; dismiss.textContent = '×';
  dismiss.setAttribute('aria-label', 'Fermer les animations');
  dismiss.onclick = () => {close(); menu.focus();};
  header.append(heading, dismiss);
  panel.prepend(header, status, stop);
  const boatButton = panel.querySelector('[data-find="boat"]');
  const carButton = panel.querySelector('[data-find="car"]');
  if (follow) {
    boatButton.textContent = 'Suivre un bateau';
    carButton.textContent = 'Suivre une voiture';
  }

  for (const input of inputs) {
    const label = input.closest('label');
    const row = document.createElement('div');
    row.className = 'life-row';
    const swatch = document.createElement('span');
    swatch.className = 'life-model life-' + input.value;
    swatch.setAttribute('aria-hidden', 'true');
    const actions = document.createElement('div');
    const find = panel.querySelector('[data-find="' + input.value + '"]');
    row.append(swatch, actions);
    panel.insertBefore(row, play);
    actions.append(label, find);
  }
  const unit = 5;
  const tilt = Math.SQRT1_2;
  const tau = 2 * Math.PI;
  const kinds = {boat: [], car: [], plane: []};
  let running = !reducedMotion;
  let seconds = 0, last = null, lastPaint = -Infinity;
  let tracking = null, lastChosen = null;
  let flight = null, nextFlight = 2.2, flightNumber = 0;
  let previous = null;

  function invalidate() { previous = null; }
  function bracket(values, distance) {
    let lo = 1, hi = values.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[mid] < distance) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function point(track, distance) {
    const d = Math.max(0, Math.min(track.length, distance));
    const i = bracket(track.distances, d);
    const a = track.points[i - 1], b = track.points[i];
    const f = (d - track.distances[i - 1]) / (track.distances[i] - track.distances[i - 1]);
    return {x: a[0] + f * (b[0] - a[0]), y: a[1] + f * (b[1] - a[1])};
  }
  function direction(track, d, halfBase) {
    const a = point(track, d - halfBase), b = point(track, d + halfBase);
    return Math.atan2((b.y - a.y) / tilt, b.x - a.x);
  }
  // The geometry already includes the IGN circulation direction and right-lane
  // offset. Distances and speeds are measured in the ground plane.
  const tracks = window.rennesTrajets.map((source, i) => {
    const points = source.points.filter((p, j, arr) => !j || p[0] !== arr[j-1][0] || p[1] !== arr[j-1][1]);
    if (points.length < 2) return null;
    const t = {...source, points, i, distances: [0], times: [0], speeds: []};
    const bounds = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
    points.forEach(([x, y], j) => {
      bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x);
      bounds.top = Math.min(bounds.top, y); bounds.bottom = Math.max(bounds.bottom, y);
      if (j) t.distances.push(t.distances[j-1] + Math.hypot(x - points[j-1][0], (y - points[j-1][1]) / tilt) / unit);
    });
    t.bounds = bounds;
    t.length = t.distances.at(-1);
    t.cruise = t.kind === 'boat' ? 1.65 + (i % 4) * .20 : 6 + (i % 8) * .35;
    for (let j = 1; j < points.length; j++) {
      const d = (t.distances[j] + t.distances[j-1]) / 2;
      const before = direction(t, d - 3, 2.5), after = direction(t, d + 3, 2.5);
      const bend = Math.acos(Math.min(1, Math.max(-1, Math.cos(after - before))));
      const speed = t.cruise / (1 + bend * (t.kind === 'car' ? .85 : .28));
      t.speeds.push(speed);
      t.times.push(t.times[j-1] + (t.distances[j] - t.distances[j-1]) / speed);
    }
    t.duration = t.times.at(-1);
    t.cycle = t.duration + (t.kind === 'boat' ? 9 : 6);
    t.offset = ((i + 1) * .61803398875 % 1) * t.cycle;
    return t;
  }).filter(Boolean);

  function position(t) {
    const age = (seconds + t.offset) % t.cycle;
    if (age >= t.duration) return null;
    const j = bracket(t.times, age);
    const speed = t.speeds[j - 1];
    const distance = t.distances[j - 1] + speed * (age - t.times[j - 1]);
    return {...point(t, distance), distance, speed, age,
      yaw: direction(t, distance, t.kind === 'boat' ? 3.8 : 2.1),
      alpha: Math.min(1, age / .85, (t.duration - age) / .85)};
  }

  for (const descriptor of window.rennesModeles) {
    kinds[descriptor.kind].push({...descriptor, image: null, ready: false, shadows: new Map()});
  }
  function load(model) {
    if (!model.image) {
      model.image = new Image();
      model.image.decoding = 'async';
      model.image.onload = () => { model.ready = true; invalidate(); };
      model.image.src = 'vehicules/' + model.name + '.webp';
    }
    return model.ready;
  }
  // Only the headings actually flown need a shadow, not a second full atlas.
  function aircraftShadow(model, index) {
    if (!model.shadows.has(index)) {
      const mask = document.createElement('canvas');
      mask.width = mask.height = 64;
      const brush = mask.getContext('2d');
      brush.drawImage(model.image, index % 8 * 160, Math.floor(index / 8) * 160, 160, 160, 1, 1, 62, 62);
      brush.globalCompositeOperation = 'source-in';
      brush.fillStyle = '#354237'; brush.fillRect(0, 0, 64, 64);
      model.shadows.set(index, mask);
    }
    return model.shadows.get(index);
  }
  function sprite(model, yaw, scale, shadow) {
    const index = (Math.round(yaw * 48 / tau) + 48) % 48;
    const snapped = index * tau / 48;
    const angle = a => Math.atan2(Math.sin(a) * tilt, Math.cos(a));
    const side = model.span * scale;
    ctx.save(); ctx.rotate(angle(yaw) - angle(snapped));
    if (shadow) ctx.drawImage(aircraftShadow(model, index), -side * .50, -side * .54, side, side);
    else ctx.drawImage(model.image, index % 8 * 160, Math.floor(index / 8) * 160, 160, 160,
      -side * .50, -side * .54, side, side);
    ctx.restore();
  }

  // Reconstruct the recent stern path so the foam trails the actual turn.
  function drawWake(t, p, model) {
    const stern = model.name === 'peniche' ? 6.1 : model.name === 'canot' ? 3.1 : 4;
    const tail = Math.min(15, 5.4 * p.speed);
    if (p.distance <= stern || camera.z < .23) return;
    const span = Math.min(tail, p.distance - stern);
    const phase = (seconds * .48 + t.i / 3) % 1;
    function sample(trailing, side, spread) {
      const d = p.distance - stern - trailing;
      const q = point(t, d), a = direction(t, d, 2.3);
      const offset = side * spread * unit;
      return [q.x - Math.sin(a) * offset - p.x, q.y + Math.cos(a) * offset * tilt - p.y];
    }
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const inner = model.name === 'peniche' ? .98 : .68;
      let a = sample(0, side, inner);
      for (let j = 1; j <= 6; j++) {
        const d = span * j / 6, b = sample(d, side, inner + d * .26);
        ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b);
        ctx.strokeStyle = 'rgba(219,239,211,' + (.37 * (1 - d / (tail + 1))) + ')';
        ctx.lineWidth = 1.45 - .65 * d / tail; ctx.stroke();
        a = b;
      }
      for (let j = 0; j < 4; j++) {
        const d = (j + phase) * tail / 4;
        if (d + .7 >= span) break;
        const start = sample(d, side, inner + d * .16);
        const end = sample(d + .65, side, inner + d * .24);
        ctx.beginPath(); ctx.moveTo(...start); ctx.lineTo(...end);
        ctx.strokeStyle = 'rgba(244,246,216,' + .39 * (1 - d / tail) + ')';
        ctx.lineWidth = 1.25; ctx.stroke();
      }
    }
  }

  function projected(x, y, z, yaw, scale) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return [scale * (x * c - y * s), scale * tilt * (x * s + y * c - z)];
  }
  function bowRipple(t, p, model) {
    if (camera.z < .36) return;
    const length = model.name === 'peniche' ? 13 : model.name === 'canot' ? 6.7 : 8.6;
    if (p.distance + length / 2 >= t.length) return;
    const beam = model.name === 'peniche' ? 1.53 : 1.3;
    const pt = (x, y) => projected(x, y, 0, p.yaw, unit);
    ctx.lineWidth = .8; ctx.strokeStyle = 'rgba(223,239,217,.55)';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(...pt(length * .51 + .20, side * .07));
      ctx.quadraticCurveTo(...pt(length * .47, side * beam), ...pt(length * .18, side * (beam + .42)));
      ctx.stroke();
    }
  }
  function glass(model, yaw) {
    if (camera.z < .75 || Math.sin(yaw) < -.55) return;
    const crown = model.name === 'fourgon' ? 2.03 : ['break','citadine'].includes(model.name) ? 1.55 : 1.43;
    const glassPt = (x, y) => projected(x, y, crown + (1.03 - crown) * (x - .50) / .49 + .016, yaw, unit);
    ctx.beginPath(); ctx.moveTo(...glassPt(.55, -.61)); ctx.lineTo(...glassPt(.55, -.20));
    ctx.lineTo(...glassPt(.91, .18)); ctx.lineTo(...glassPt(.94, -.10)); ctx.closePath();
    ctx.fillStyle = 'rgba(197,223,218,' + (.22 + .13 * Math.cos(yaw + .6)) + ')'; ctx.fill();
  }
  function drawSurface(t, p) {
    const model = kinds[t.kind][t.i % kinds[t.kind].length];
    if (!load(model)) return;
    const isBoat = t.kind === 'boat';
    ctx.save();
    ctx.translate(isBoat ? 1.4 : 2.5, isBoat ? 1.4 : 2.1);
    ctx.scale(1, tilt); ctx.rotate(p.yaw);
    ctx.fillStyle = isBoat ? 'rgba(20,49,47,.24)' : 'rgba(41,37,30,.34)';
    ctx.beginPath(); ctx.ellipse(0, 0, model.span * unit * .35, model.span * unit * .13, 0, 0, tau);
    ctx.fill(); ctx.restore();
    if (isBoat) {drawWake(t, p, model); bowRipple(t, p, model);}
    sprite(model, p.yaw, unit, false);
    if (!isBoat) glass(model, p.yaw);
    // The tail lights brighten through tight bends; their projection matches the atlas.
    if (!isBoat && p.speed < t.cruise * .84 && camera.z > .65 && Math.sin(p.yaw) < .25) {
      const rear = {citadine: -1.79, break: -2.25, fourgon: -2.42}[model.name] ?? -2.11;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      ctx.fillStyle = 'rgba(233,90,50,.86)';
      for (const side of [-.64, .64]) {
        const x = unit * (rear * c - side * s);
        const y = unit * tilt * (rear * s + side * c - .73);
        ctx.beginPath(); ctx.ellipse(x, y, .8, .6, 0, 0, tau); ctx.fill();
      }
    }
  }

  function startFlight(v, requested = false) {
    const z = requested ? Math.max(camera.z, .42) : camera.z;
    if (requested && z !== camera.z) fly(camera.x, camera.y, z, 600);
    const width = v.width / z, height = v.height / z;
    const flip = flightNumber % 2 ? -1 : 1;
    const variant = flightNumber++ % kinds.plane.length;
    const dx = flip * (width + 220), dy = Math.min(width * .30, height * .44);
    const speed = variant === 0 ? 30 : 44;
    const duration = Math.hypot(dx, dy / tilt) / (speed * unit);
    flight = {x: camera.x - dx * .5, y: camera.y - dy * .5, dx, dy, duration,
      start: seconds - (requested ? duration * .28 : 0), variant,
      yaw: Math.atan2(dy / tilt, dx)};
    nextFlight = flight.start + duration + 38;
    invalidate();
  }
  function drawPlane(v) {
    if (!flight && seconds >= nextFlight && camera.z >= .16) startFlight(v);
    if (!flight) return;
    const t = (seconds - flight.start) / flight.duration;
    if (t > 1) {flight = null; return;}
    const x = (flight.x + t * flight.dx - camera.x) * camera.z + v.width / 2;
    const y = (flight.y + t * flight.dy - camera.y) * camera.z + v.height / 2;
    const model = kinds.plane[flight.variant];
    const scale = unit * camera.z;
    if (x < -200 * scale || x > v.width + 200 * scale || y < -200 * scale || y > v.height + 200 * scale || !load(model)) return;
    // The afternoon shadow is anchored to the ground and recedes with the map.
    ctx.save(); ctx.translate(x + scale * 9.5, y + scale * 12.5);
    ctx.globalAlpha = .19; sprite(model, flight.yaw, scale, true); ctx.restore();
    ctx.save(); ctx.translate(x, y); sprite(model, flight.yaw, scale, false);
    if (camera.z >= .45) {
      const twin = model.name === 'bimoteur', radius = twin ? 1.18 : .92;
      for (const side of twin ? [-3.05, 3.05] : [0]) {
        ctx.save();
        ctx.translate(...projected(twin ? 2.02 : 4.815, side, twin ? .93 : .6975, flight.yaw, scale));
        // The rotor disc lies across the fuselage, vertical in the model.
        ctx.transform(-Math.sin(flight.yaw) * scale, Math.cos(flight.yaw) * tilt * scale, 0, -tilt * scale, 0, 0);
        ctx.beginPath(); ctx.arc(0, 0, radius, 0, tau); ctx.fillStyle = 'rgba(225,217,183,.23)'; ctx.fill();
        for (let blade = 0; blade < 3; blade++) {
          const angle = seconds * 17 + blade * tau / 3;
          ctx.beginPath(); ctx.arc(0, 0, radius * .92, angle, angle + .66);
          ctx.lineWidth = .11; ctx.strokeStyle = 'rgba(236,215,163,.64)'; ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }
  function release() {
    if (!tracking) return;
    tracking = null;
    stop.hidden = true; status.hidden = true;
    menu.removeAttribute('data-tracking');
  }
  function advance(time) {
    if (document.hidden) {last = null; return;}
    if (last === time) return;
    if (last !== null && running) seconds += Math.max(0, Math.min(.25, (time - last) / 1000));
    last = time;
    if (tracking) {
      const current = position(tracking);
      if (!current || !checks[tracking.kind].checked) release();
      else if (follow && (camera.x !== current.x || camera.y !== current.y)) follow(current.x, current.y);
    }
  }
  function render(time) {
    const v = view();
    if (document.hidden || !v.width || !v.height || !camera.z) {last = null; return;}
    advance(time);
    const changed = !previous || previous.x !== camera.x || previous.y !== camera.y || previous.z !== camera.z ||
      previous.w !== v.width || previous.h !== v.height || previous.dpr !== v.dpr;
    if (!changed && (!running || time - lastPaint < 1000 / 30)) return;
    previous = {x: camera.x, y: camera.y, z: camera.z, w: v.width, h: v.height, dpr: v.dpr};
    lastPaint = time;
    const width = Math.round(v.width * v.dpr), height = Math.round(v.height * v.dpr);
    if (canvas.width !== width || canvas.height !== height) {canvas.width = width; canvas.height = height;}
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); ctx.clearRect(0, 0, v.width, v.height);
    const halfWidth = (v.width / 2 + 80) / camera.z, halfHeight = (v.height / 2 + 80) / camera.z;
    const visible = [];
    if (camera.z > .07) for (const t of tracks) {
      if (!checks[t.kind].checked || t.bounds.left > camera.x + halfWidth || t.bounds.right < camera.x - halfWidth ||
          t.bounds.top > camera.y + halfHeight || t.bounds.bottom < camera.y - halfHeight) continue;
      const p = position(t);
      if (!p || Math.abs(p.x - camera.x) > halfWidth || Math.abs(p.y - camera.y) > halfHeight) continue;
      visible.push({t, p});
    }
    visible.sort((a, b) => a.p.y - b.p.y);
    for (const {t, p} of visible) {
      ctx.save(); ctx.translate((p.x - camera.x) * camera.z + v.width / 2, (p.y - camera.y) * camera.z + v.height / 2);
      ctx.scale(camera.z, camera.z); ctx.globalAlpha = p.alpha * Math.min(1, (camera.z - .07) * 10);
      drawSurface(t, p); ctx.restore();
    }
    if (checks.plane.checked) drawPlane(v);
  }
  function setRunning(on) {
    running = on; last = null; invalidate();
    play.textContent = on ? 'Mettre en pause' : 'Reprendre les animations';
    play.setAttribute('aria-pressed', String(on));
  }
  function close() {panel.hidden = true; menu.setAttribute('aria-expanded', 'false');}
  function choose(kind) {
    checks[kind].checked = true;
    release(); setRunning(true); close(); menu.focus({preventScroll: true});
    if (kind === 'plane') {startFlight(view(), true); return;}
    const candidates = tracks.filter(t => t.kind === kind);
    // Prefer active vehicles with enough track ahead. Do not restart them on selection.
    const active = [];
    for (const t of candidates) {
      const p = position(t);
      if (p && t.duration - p.age > 3) active.push({t, p, distance: Math.hypot(p.x - camera.x, p.y - camera.y)});
    }
    active.sort((a, b) => a.distance - b.distance);
    let target = active.find(item => item.t.i !== lastChosen) || active[0];
    if (!target) {
      const t = candidates.find(item => item.i !== lastChosen) || candidates[0];
      if (!t) return;
      t.offset = (t.cycle - (seconds % t.cycle) + .5) % t.cycle;
      target = {t, p: position(t)};
    }
    const {t, p} = target;
    lastChosen = t.i;
    fly(p.x, p.y, kind === 'car' ? 2.25 : 1.85, 750);
    if (follow) {
      tracking = t; stop.hidden = false; status.hidden = false;
      status.textContent = (kind === 'car' ? 'Voiture · ' : 'Bateau · ') + t.name;
      menu.setAttribute('data-tracking', kind === 'car' ? 'Voiture' : 'Bateau');
    }
  }
  menu.onclick = () => {
    panel.hidden = !panel.hidden;
    menu.setAttribute('aria-expanded', String(!panel.hidden));
  };
  stop.onclick = () => {release(); play.focus();};
  for (const button of panel.querySelectorAll('[data-find]')) button.onclick = () => choose(button.dataset.find);
  play.onclick = () => setRunning(!running);
  for (const input of inputs) input.onchange = () => {
    if (!input.checked && tracking?.kind === input.value) release();
    invalidate();
  };
  document.addEventListener('visibilitychange', () => {last = null; invalidate();});
  document.addEventListener('pointerdown', e => {
    if (!panel.contains(e.target) && !menu.contains(e.target)) close();
    if (e.target.id === 'map') release();
  });
  document.getElementById('map').addEventListener('wheel', release, {passive: true});
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {release(); if (!panel.hidden) {close(); menu.focus();}}
    if (e.key.startsWith('Arrow') && !panel.contains(e.target)) release();
  });
  const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  preference?.addEventListener?.('change', event => {if (event.matches) setRunning(false);});
  setRunning(running);
  render.release = release;
  render.advance = advance;
  return render;
};
