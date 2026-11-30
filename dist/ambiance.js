(() => {
  'use strict';

  // Each plate is a transparent wash in the coordinates of the image frame.
  // Reuse the same plates in the viewer, the thumbnail proofs and the postcard.
  const modes = {
    day: {label: 'Jour'},
    golden: {
      label: 'Heure dorée',
      shade: [
        [0.00, 'rgba(255,230,181,.21)'],
        [0.45, 'rgba(243,182,119,.23)'],
        [1.00, 'rgba(127,115,148,.39)']
      ],
      glow: [
        [0.00, 'rgba(255,212,134,.31)'],
        [0.42, 'rgba(244,156,80,.14)'],
        [1.00, 'rgba(217,160,125,0)']
      ]
    },
    blue: {
      label: 'Heure bleue',
      shade: [
        [0.00, 'rgba(177,165,192,.45)'],
        [0.42, 'rgba(115,141,184,.53)'],
        [1.00, 'rgba(74,107,163,.67)']
      ],
      glow: [
        [0.00, 'rgba(255,189,153,.16)'],
        [0.35, 'rgba(175,164,207,.07)'],
        [1.00, 'rgba(99,165,204,.05)']
      ],
      lights: .4
    },
    night: {
      label: 'Nuit',
      shade: [
        [0.00, 'rgba(52,62,118,.88)'],
        [0.50, 'rgba(40,55,115,.90)'],
        [1.00, 'rgba(30,44,104,.93)']
      ],
      glow: [
        [0.00, 'rgba(150,170,230,.07)'],
        [0.50, 'rgba(110,130,200,.04)'],
        [1.00, 'rgba(90,110,180,0)']
      ],
      lights: 1
    }
  };
  // The order of a day, for the dusk and dawn time-lapses.
  const day = ['day', 'golden', 'blue', 'night'];
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const storeKey = 'rennes-atlas-light-v1';
  const map = document.getElementById('lifeCanvas');
  const panel = document.getElementById('lifePanel');
  if (!map || !panel) return;

  const plates = new Map();
  function makePlate(stops, glow) {
    const image = document.createElement('canvas');
    image.width = image.height = 256;
    const ctx = image.getContext('2d');
    ctx.scale(256, 256);
    const gradient = glow
      ? ctx.createRadialGradient(.05, .24, 0, .05, .24, 1.16)
      : ctx.createLinearGradient(.04, .08, .96, .92);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1, 1);
    image.className = glow ? 'glow' : 'shade';
    return image;
  }
  for (const [key, definition] of Object.entries(modes)) {
    if (definition.shade) {
      plates.set(key, [makePlate(definition.shade, false), makePlate(definition.glow, true)]);
    }
  }

  let mode = 'day';
  const layer = document.createElement('div');
  layer.className = 'atlas-light-layer';
  layer.setAttribute('aria-hidden', 'true');
  // Scenes sit under the light plates so that they take the same tint as the map.
  (document.getElementById('sceneLayer') || map).after(layer);

  const options = new Map();
  const duskButton = document.createElement('button');
  let fadeToken = 0, lapse = [];
  function applyMode(key, {persist = true, duration = 900} = {}) {
    if (!Object.hasOwn(modes, key)) return false;
    mode = key;
    const pair = plates.get(mode) || [];
    const fade = reduceMotion ? 0 : duration;
    // Cross-fade: the outgoing plates dissolve while the new ones appear.
    const token = ++fadeToken;
    layer.hidden = false;
    for (const plate of layer.children) {
      if (pair.includes(plate)) continue;
      plate.style.transitionDuration = fade + 'ms';
      plate.style.opacity = '0';
    }
    for (const plate of pair) {
      if (plate.parentNode !== layer) {
        plate.style.transitionDuration = '0ms';
        plate.style.opacity = '0';
        layer.append(plate);
        void plate.offsetWidth;
      }
      plate.style.transitionDuration = fade + 'ms';
      plate.style.opacity = '1';
    }
    setTimeout(() => {
      if (token !== fadeToken) return;
      layer.replaceChildren(...pair);
      layer.hidden = !pair.length;
    }, fade + 60);
    for (const [id, button] of options) {
      button.setAttribute('aria-pressed', String(id === mode));
    }
    duskButton.textContent = mode === 'night' ? 'Faire lever le jour' : 'Faire tomber la nuit';
    if (persist) {
      try { localStorage.setItem(storeKey, key); } catch { /* Private browsing. */ }
    }
    // The night lights follow the same fade.
    window.dispatchEvent(new CustomEvent('rennes:light', {detail: {mode, lights: modes[mode].lights || 0, duration: fade}}));
    return true;
  }
  function stopLapse() {
    lapse.forEach(clearTimeout);
    lapse = [];
  }
  // Any light chosen by hand, by a scene or by a shared link ends a time-lapse.
  function setMode(key, options) {
    stopLapse();
    return applyMode(key, options);
  }
  // Play the day through to nightfall, or the night back to daylight.
  function playLapse() {
    stopLapse();
    const steps = mode === 'night' ? [...day].reverse() : day;
    if (reduceMotion) { applyMode(steps.at(-1), {persist: false}); return; }
    applyMode(steps[0], {persist: false, duration: 500});
    steps.slice(1).forEach((key, i) => {
      lapse.push(setTimeout(() => applyMode(key, {persist: false, duration: 2600}), 700 + i * 2800));
    });
  }
  function paint(ctx, width, height, key = mode) {
    const pair = plates.get(key);
    if (!pair || width <= 0 || height <= 0) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(pair[0], 0, 0, width, height);
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(pair[1], 0, 0, width, height);
    ctx.restore();
  }

  const selector = document.createElement('fieldset');
  selector.className = 'atlas-light-choice';
  const legend = document.createElement('legend');
  legend.textContent = 'Lumière';
  const choices = document.createElement('div');
  choices.className = 'atlas-light-options';
  const proofs = new Map();
  for (const [id, definition] of Object.entries(modes)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = definition.label;
    button.className = 'atlas-light-option';
    button.addEventListener('click', () => setMode(id));
    const thumb = document.createElement('canvas');
    thumb.width = 216;
    thumb.height = 86;
    thumb.setAttribute('aria-hidden', 'true');
    proofs.set(id, thumb);
    const name = document.createElement('span');
    name.textContent = definition.label;
    button.append(thumb, name);
    choices.append(button);
    options.set(id, button);
  }
  duskButton.type = 'button';
  duskButton.className = 'atlas-light-lapse';
  duskButton.addEventListener('click', playLapse);
  selector.append(legend, choices, duskButton);
  const heading = panel.querySelector('.life-heading');
  if (heading) heading.after(selector);
  else panel.prepend(selector);

  const landscape = new Image();
  landscape.onload = () => {
    for (const [id, canvas] of proofs) {
      const ctx = canvas.getContext('2d');
      const scale = Math.max(canvas.width / landscape.width, canvas.height / landscape.height);
      const w = landscape.width * scale, h = landscape.height * scale;
      ctx.drawImage(landscape, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      paint(ctx, canvas.width, canvas.height, id);
      // A few lit windows on the proofs of the darker lights.
      const lights = modes[id].lights || 0;
      ctx.fillStyle = 'rgba(255,205,120,' + lights + ')';
      for (let i = 0; lights && i < 46; i++) {
        const a = Math.sin(i * 127.1) * 43758.5453, b = Math.sin(i * 311.7) * 43758.5453;
        ctx.fillRect((a - Math.floor(a)) * canvas.width, (b - Math.floor(b)) * canvas.height, 3, 4);
      }
    }
  };
  landscape.src = 'balade-eau.webp';
  let initial;
  try { initial = localStorage.getItem(storeKey); } catch { /* Private browsing. */ }
  setMode(Object.hasOwn(modes, initial) ? initial : 'day', {persist: false, duration: 0});

  window.RennesLight = Object.freeze({
    getMode: () => mode,
    getLights: () => modes[mode].lights || 0,
    setMode,
    getFilter: () => 'none',
    paint
  });
})();
