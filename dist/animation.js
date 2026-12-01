// Positions use the viewer's oblique IGN grid: five pixels per horizontal metre.
window.installRennesLife = function ({canvas, camera, view, fly, follow, reducedMotion}) {
  const ctx = canvas.getContext('2d');
  const menu = document.getElementById('lifeBtn');
  const panel = document.getElementById('lifePanel');
  const inputs = [...panel.querySelectorAll('input[type=checkbox]')];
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
  const tip = document.createElement('p');
  tip.className = 'life-pick-tip';
  tip.textContent = 'Touchez un véhicule sur la carte pour le suivre.';
  panel.insertBefore(tip, panel.querySelector('.life-row'));
  const unit = 5;
  const tilt = Math.SQRT1_2;
  const tau = 2 * Math.PI;
  const kinds = {boat: [], car: [], plane: []};
  let running = !reducedMotion;
  let seconds = 0, last = null, lastPaint = -Infinity;
  let tracking = null, lastChosen = null;
  let flight = null, nextFlight = 2.2, flightNumber = 0;
  let previous = null;
  let painted = [], renderMode = 'day';
  const reticle = document.createElement('div');
  reticle.className = 'life-reticle';
  reticle.hidden = true;
  reticle.setAttribute('aria-hidden', 'true');
  document.body.append(reticle);
  const menuLabel = menu.querySelector('span');
  const idleLabel = menuLabel.textContent;
  const names = {car: 'Voiture', boat: 'Bateau', plane: 'Avion'};
  const aerialNames = {'monomoteur': 'Monomoteur', 'bimoteur': 'Bimoteur'};
  const maskSize = 40;
  let maskBrush = null;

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
    kinds[descriptor.kind].push({...descriptor, image: null, ready: false, shadows: new Map(), masks: new Map()});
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
  const headingIndex = yaw => (Math.round(yaw * 48 / tau) + 48) % 48;
  const viewAngle = yaw => Math.atan2(Math.sin(yaw) * tilt, Math.cos(yaw));
  function sprite(model, yaw, scale, shadow) {
    const index = headingIndex(yaw);
    const snapped = index * tau / 48;
    const side = model.span * scale;
    ctx.save(); ctx.rotate(viewAngle(yaw) - viewAngle(snapped));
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
  // At dusk, the dipped beams stay on the road plane and spread ahead of the bumper.
  const carLengths = {citadine: 1.79, break: 2.26, fourgon: 2.42};
  const afterDusk = new Set(['blue', 'night']);
  function headlights(model, yaw, target, always) {
    if (!always && (!afterDusk.has(renderMode) || camera.z < .35)) return;
    const ctx = target || canvas.getContext('2d');
    const front = carLengths[model.name] || 2.11;
    const length = always ? 7.5 : 5.3;
    ctx.save(); ctx.scale(unit, unit * tilt); ctx.rotate(yaw);
    const light = ctx.createLinearGradient(front, 0, front + length, 0);
    light.addColorStop(0, 'rgba(255,226,166,.57)');
    light.addColorStop(.45, 'rgba(254,223,150,.28)');
    light.addColorStop(1, 'rgba(250,216,144,0)');
    ctx.fillStyle = light;
    for (const side of [-.54, .54]) {
      ctx.beginPath(); ctx.moveTo(front, side - .13);
      ctx.lineTo(front + length, side - 1.18); ctx.lineTo(front + length, side + 1.18);
      ctx.lineTo(front, side + .13); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function drawSurface(t, p) {
    const model = kinds[t.kind][t.i % kinds[t.kind].length];
    if (!load(model)) return null;
    const isBoat = t.kind === 'boat';
    ctx.save();
    ctx.translate(isBoat ? 1.4 : 2.5, isBoat ? 1.4 : 2.1);
    ctx.scale(1, tilt); ctx.rotate(p.yaw);
    ctx.fillStyle = isBoat ? 'rgba(20,49,47,.24)' : 'rgba(41,37,30,.34)';
    ctx.beginPath(); ctx.ellipse(0, 0, model.span * unit * .35, model.span * unit * .13, 0, 0, tau);
    ctx.fill(); ctx.restore();
    if (isBoat) {drawWake(t, p, model); bowRipple(t, p, model);}
    if (!isBoat) headlights(model, p.yaw);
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
    return model;
  }

  function flightPosition(f) {
    const t = (seconds - f.start) / f.duration;
    return t >= 0 && t <= 1 ? {x: f.x + t * f.dx, y: f.y + t * f.dy, yaw: f.yaw} : null;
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
    flight = {kind: 'plane', x: camera.x - dx * .5, y: camera.y - dy * .5, dx, dy, duration,
      start: seconds - (requested ? duration * .28 : 0), variant,
      yaw: Math.atan2(dy / tilt, dx)};
    nextFlight = flight.start + duration + 38;
    invalidate();
  }
  function drawPlane(v) {
    if (!flight && seconds >= nextFlight && camera.z >= .16) startFlight(v);
    if (!flight) return;
    const p = flightPosition(flight);
    if (!p) {flight = null; return;}
    const x = (p.x - camera.x) * camera.z + v.width / 2;
    const y = (p.y - camera.y) * camera.z + v.height / 2;
    const model = kinds.plane[flight.variant];
    const scale = unit * camera.z;
    if (x < -200 * scale || x > v.width + 200 * scale || y < -200 * scale || y > v.height + 200 * scale || !load(model)) return;
    // The afternoon shadow is anchored to the ground and recedes with the map.
    ctx.save(); ctx.translate(x + scale * 9.5, y + scale * 12.5);
    ctx.globalAlpha = .19; sprite(model, flight.yaw, scale, true); ctx.restore();
    ctx.save(); ctx.translate(x, y); sprite(model, flight.yaw, scale, false);
    if (afterDusk.has(renderMode)) {
      const twin = model.name === 'bimoteur';
      const halfSpan = twin ? 9 : 5.2;
      for (const side of [-1, 1]) {
        const [lx, ly] = projected(twin ? -.45 : -.30, halfSpan * side, twin ? 1.63 : 1.28, flight.yaw, scale);
        ctx.fillStyle = side < 0 ? '#fe8270' : '#a2dfae';
        ctx.beginPath(); ctx.arc(lx, ly, Math.max(.52, scale * .12), 0, tau); ctx.fill();
      }
    }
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
    painted.push({subject: flight, model, yaw: p.yaw, x, y, side: model.span * scale});
  }

  // Only inspect the alpha mask of a sprite intersecting the tap. Cache masks
  // once per heading, keeping drawing and ordinary pointer movement inexpensive.
  function maskFor(model, index) {
    if (model.masks.has(index)) return model.masks.get(index);
    if (!maskBrush) {
      const temp = document.createElement('canvas');
      temp.width = temp.height = maskSize;
      maskBrush = temp.getContext('2d', {willReadFrequently: true});
    }
    maskBrush.clearRect(0, 0, maskSize, maskSize);
    maskBrush.drawImage(model.image, index % 8 * 160, Math.floor(index / 8) * 160, 160, 160, 0, 0, maskSize, maskSize);
    const rgba = maskBrush.getImageData(0, 0, maskSize, maskSize).data;
    const alpha = new Uint8Array(maskSize * maskSize);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    model.masks.set(index, alpha);
    return alpha;
  }
  function paintedAt(x, y, pointerType) {
    const tolerance = pointerType === 'touch' ? 9 : 4;
    let best = null, nearest = tolerance;
    for (let i = painted.length - 1; i >= 0; i--) {
      const item = painted[i];
      const {model, side, yaw} = item;
      if (!checks[item.subject.kind].checked) continue;
      const dx = x - item.x, dy = y - item.y;
      if (Math.abs(dx) > side * .61 + tolerance || Math.abs(dy) > side * .61 + tolerance) continue;
      const index = headingIndex(yaw), delta = viewAngle(yaw) - viewAngle(index * tau / 48);
      // Undo the same correction between atlas headings that sprite() applies.
      const c = Math.cos(delta), s = Math.sin(delta), pixel = side / maskSize;
      const u = (dx * c + dy * s) / pixel + maskSize * .50;
      const v = (dy * c - dx * s) / pixel + maskSize * .54;
      const alpha = maskFor(model, index);
      const ux = Math.floor(u), vy = Math.floor(v);
      if (ux >= 0 && ux < maskSize && vy >= 0 && vy < maskSize && alpha[vy * maskSize + ux] >= 75) return item;
      const radius = nearest / pixel + 1;
      for (let row = Math.max(0, Math.floor(v - radius)); row <= Math.min(maskSize-1, Math.ceil(v + radius)); row++) {
        for (let col = Math.max(0, Math.floor(u - radius)); col <= Math.min(maskSize-1, Math.ceil(u + radius)); col++) {
          if (alpha[row * maskSize + col] < 75) continue;
          const distance = Math.hypot(col + .5 - u, row + .5 - v) * pixel;
          if (distance < nearest) {best = item; nearest = distance;}
        }
      }
    }
    return best;
  }
  function markTracked() {
    const item = tracking && painted.find(p => p.subject === tracking);
    reticle.hidden = !item;
    if (!item) return;
    const radius = Math.max(12, item.side * .46 + 4);
    reticle.style.width = reticle.style.height = (radius * 2) + 'px';
    reticle.style.transform = 'translate(' + (item.x - radius) + 'px,' + (item.y - item.side * .04 - radius) + 'px)';
  }
  function release() {
    if (!tracking) return;
    tracking = null;
    stop.hidden = true; status.hidden = true;
    menu.removeAttribute('data-tracking');
    menu.removeAttribute('aria-label');
    menuLabel.textContent = idleLabel;
    reticle.hidden = true;
    invalidate();
  }
  function advance(time) {
    if (document.hidden) {last = null; return;}
    if (last === time) return;
    if (last !== null && running) seconds += Math.max(0, Math.min(.25, (time - last) / 1000));
    last = time;
    if (tracking) {
      const current = tracking.kind === 'plane' ? (tracking === flight && flightPosition(flight)) : position(tracking);
      if (!current || !checks[tracking.kind].checked) release();
      else if (follow && (camera.x !== current.x || camera.y !== current.y)) follow(current.x, current.y);
    }
  }
  function render(time) {
    const v = view();
    if (document.hidden || !v.width || !v.height || !camera.z) {last = null; return;}
    advance(time);
    const mode = window.RennesLight?.getMode() || 'day';
    const changed = mode !== renderMode || !previous || previous.x !== camera.x || previous.y !== camera.y || previous.z !== camera.z ||
      previous.w !== v.width || previous.h !== v.height || previous.dpr !== v.dpr;
    if (!changed && (!running || time - lastPaint < 1000 / 30)) return;
    renderMode = mode;
    painted = [];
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
      const x = (p.x - camera.x) * camera.z + v.width / 2;
      const y = (p.y - camera.y) * camera.z + v.height / 2;
      const opacity = p.alpha * Math.min(1, (camera.z - .07) * 10);
      ctx.save(); ctx.translate(x, y);
      ctx.scale(camera.z, camera.z); ctx.globalAlpha = opacity;
      const model = drawSurface(t, p); ctx.restore();
      if (model && opacity >= .35) painted.push({subject: t, model, yaw: p.yaw, x, y, side: model.span * unit * camera.z});
    }
    if (checks.plane.checked) drawPlane(v);
    markTracked();
  }
  function setRunning(on) {
    running = on; last = null; invalidate();
    play.textContent = on ? 'Mettre en pause' : 'Reprendre les animations';
    play.setAttribute('aria-pressed', String(on));
  }
  function close() {panel.hidden = true; menu.setAttribute('aria-expanded', 'false');}
  function trackSubject(subject, p, zoom) {
    const {kind} = subject;
    if (kind !== 'plane') lastChosen = subject.i;
    fly(p.x, p.y, zoom, 680);
    if (!follow) return;
    tracking = subject;
    stop.hidden = false; status.hidden = false;
    const title = kind === 'plane' ? aerialNames[kinds.plane[subject.variant].name] : subject.name;
    status.textContent = names[kind] + ' · ' + title;
    menu.setAttribute('data-tracking', names[kind]);
    menuLabel.textContent = 'Suivi · ' + names[kind].toLocaleLowerCase('fr');
    menu.setAttribute('aria-label', 'Vie de la carte, ' + menuLabel.textContent.toLocaleLowerCase('fr'));
    invalidate();
  }
  function pick(x, y, pointerType) {
    const item = paintedAt(x, y, pointerType);
    if (!item) return false;
    const subject = item.subject;
    const p = subject.kind === 'plane' ? (subject === flight && flightPosition(subject)) : position(subject);
    if (!p) return false;
    close();
    const detail = {car: 1.7, boat: 1.25, plane: .95};
    trackSubject(subject, p, Math.max(camera.z, detail[subject.kind]));
    return true;
  }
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
    trackSubject(t, p, kind === 'car' ? 2.25 : 1.85);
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
  // Beams and tail lights of the cars on screen, for the night lights canvas.
  render.paintLights = target => {
    if (camera.z < .2) return;
    for (const {subject, model, yaw, x, y} of painted) {
      if (subject.kind === 'boat') {
        // A cabin lamp and its reflection on the water.
        const radius = 26 * camera.z, lamp = target.createRadialGradient(x, y, 0, x, y, radius);
        lamp.addColorStop(0, 'rgba(255,214,150,.75)');
        lamp.addColorStop(.25, 'rgba(255,190,110,.28)');
        lamp.addColorStop(1, 'rgba(255,170,90,0)');
        target.fillStyle = lamp;
        target.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        continue;
      }
      if (subject.kind !== 'car') continue;
      target.save(); target.translate(x, y); target.scale(camera.z, camera.z);
      headlights(model, yaw, target, true);
      const rear = {citadine: -1.79, break: -2.25, fourgon: -2.42}[model.name] ?? -2.11;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      target.fillStyle = 'rgba(255,64,36,.9)';
      for (const side of [-.64, .64]) {
        target.beginPath();
        target.ellipse(unit * (rear * c - side * s), unit * tilt * (rear * s + side * c - .73), 1.2, .9, 0, 0, tau);
        target.fill();
      }
      target.restore();
    }
  };
  // What can be heard: how many cars are on screen, and the plane with its place across the screen.
  render.heard = () => {
    const heard = {cars: 0, plane: null};
    for (const {subject, x} of painted) {
      if (subject.kind === 'car') heard.cars++;
      else if (subject.kind === 'plane') heard.plane = {x};
    }
    return heard;
  };
  render.pick = pick;
  render.hit = (x, y, pointerType) => Boolean(paintedAt(x, y, pointerType));
  render.release = release;
  render.advance = advance;
  return render;
};
