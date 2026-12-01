/* The sounds of the map. They are recordings generated for it (see art/sons),
   played in layers that follow what is on screen, the light and the scene.
   No sound file is fetched before the visitor switches the sound on. */
window.installRennesSound = function ({camera, view, life, scenes, places}) {
  const Context = window.AudioContext || window.webkitAudioContext;
  const panel = document.getElementById('lifePanel');
  const play = panel.querySelector('[data-play]');
  const storeKey = 'rennes-atlas-sound-v1';
  if (!Context) return () => {};

  const folder = 'sons/';
  // Every loop file repeats a quarter second of its loop before and after it,
  // so that the padding MP3 adds at both ends never falls inside the loop.
  const guard = .25;
  // Ambiences: seconds in the loop, loudness when fully present, and `wide` for a
  // texture played twice, half a loop apart, one copy towards each ear.
  const beds = {
    vent: {loop: 16, level: .6, wide: true},
    ville: {loop: 20.5, level: .5, wide: true},
    eau: {loop: 18, level: .24, wide: true},
    oiseaux: {loop: 20.5, level: .6, wide: true},
    nuit: {loop: 14, level: .45, wide: true},
    marche: {loop: 20.5, level: .75, wide: true},
    stade: {loop: 18.73, level: .8},
    cortege: {loop: 15.185, level: .6},
    tambours: {loop: 16.27, level: .55},
    metro: {loop: 16, level: .9, wide: true},
    avion: {loop: 10, level: .42}
  };
  // Sounds played once, with their loudness.
  const shots = {'cloche-cathedrale': .5, 'cloche-mairie': .42, 'voiture-1': .2, 'voiture-2': .2, sifflet: .3, but: .6, carillon: .45};
  const bells = new Map([['Cathédrale Saint-Pierre', 'cloche-cathedrale'], ['Mairie de Rennes', 'cloche-mairie']]);
  const parks = new Set(['Parc du Thabor', 'Parc des Gayeulles']);
  // One point in eight of the boat tracks is enough to tell how close water is.
  const waterPoints = (window.rennesTrajets || []).filter(track => track.kind === 'boat')
    .flatMap(track => track.points.filter((point, i) => i % 8 === 0));
  // The slider at its top gives a little more than the plain mix, for small speakers.
  const boost = 1.4;

  let audio = null, on = false, volume = .9, lastUpdate = 0, ticker = 0, loading = 0;
  let mood = {cars: 0, scene: '', moving: true};
  let heardScene = '', nextWhistle = 0, nextGoal = 0, lastChime = -9;
  const rung = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) || 'null');
    if (saved && Number.isFinite(saved.volume)) volume = Math.max(0, Math.min(1, saved.volume));
    // Browsers only let sound start from a gesture: wait for the first one.
    if (saved && saved.on) {
      const gestures = ['click', 'keydown'];
      const wake = event => {
        for (const gesture of gestures) removeEventListener(gesture, wake);
        // The switch answers its own click.
        if (!on && !event.target.closest?.('.sound-toggle, .sound-invite')) setOn(true);
      };
      for (const gesture of gestures) addEventListener(gesture, wake);
    }
  } catch { /* Private browsing. */ }

  const clamp = value => Math.max(0, Math.min(1, value));

  // Build the mixer on a fresh audio context. Files are fetched when first needed.
  function build() {
    const context = new Context();
    const out = context.createGain();
    out.gain.value = 0;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    limiter.attack.value = .005;
    limiter.release.value = .2;
    out.connect(limiter);
    limiter.connect(context.destination);

    const chain = (...nodes) => nodes.reduce((from, to) => (from.connect(to), to));
    function gain(value) {
      const node = context.createGain();
      node.gain.value = value;
      return node;
    }
    function pannerFor(value) {
      if (!context.createStereoPanner) return null;
      const node = context.createStereoPanner();
      node.pan.value = value;
      return node;
    }

    // name → promise of its decoded sound. A failed download may be tried again later.
    const sounds = new Map();
    function load(name) {
      if (!sounds.has(name)) {
        busy(1);
        const decoded = fetch(folder + name + '.mp3')
          .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.status)))
          .then(bytes => new Promise((resolve, reject) => {
            // Older Safari only knows the callback form; newer browsers also return a promise.
            context.decodeAudioData(bytes, resolve, reject)?.catch?.(() => {});
          }));
        decoded.then(() => busy(-1), () => {
          busy(-1);
          setTimeout(() => sounds.delete(name), 15000);
        });
        sounds.set(name, decoded);
      }
      return sounds.get(name);
    }

    // One gain per ambience, moved by update(). The plane also moves from ear to ear.
    const layer = {}, started = new Set(), planeSide = pannerFor(0);
    for (const name in beds) {
      layer[name] = gain(0);
      layer[name].connect(name === 'avion' && planeSide ? planeSide : out);
    }
    if (planeSide) planeSide.connect(out);
    function start(name) {
      if (started.has(name)) return;
      started.add(name);
      load(name).then(buffer => {
        const {loop, wide} = beds[name], arrival = gain(0);
        arrival.gain.setTargetAtTime(1, context.currentTime, .4);
        arrival.connect(layer[name]);
        for (const [offset, side] of wide ? [[0, -.8], [loop / 2, .8]] : [[0, 0]]) {
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.loopStart = guard;
          source.loopEnd = guard + loop;
          const placed = side ? pannerFor(side) : null;
          chain(source, gain(wide ? .7 : 1), ...(placed ? [placed] : []), arrival);
          source.start(0, guard + offset);
        }
      }, () => setTimeout(() => started.delete(name), 15000));
    }

    // Play a sound once. `pan` to `panTo` carries it across while it lasts.
    let voices = 0;
    function once(name, {level = 1, pan = 0, panTo = pan, rate = 1} = {}) {
      load(name).then(buffer => {
        if (voices >= 8 || context.state !== 'running') return;
        const source = context.createBufferSource(), loud = gain(shots[name] * level), placed = pannerFor(pan);
        source.buffer = buffer;
        source.playbackRate.value = rate;
        if (placed) {
          placed.pan.setValueAtTime(pan, context.currentTime);
          placed.pan.linearRampToValueAtTime(panTo, context.currentTime + buffer.duration / rate);
          chain(source, loud, placed, out);
        } else chain(source, loud, out);
        voices++;
        source.onended = () => { voices--; loud.disconnect(); };
        source.start();
      }, () => {});
    }
    return {context, out, layer, planeSide, load, start, once};
  }

  const running = () => audio && on && audio.context.state === 'running';
  function want(name, value) {
    if (value > .01) audio.start(name);
    audio.layer[name].gain.setTargetAtTime(value * beds[name].level, audio.context.currentTime, .45);
  }
  // Follow the map: called on every frame, acts eight times a second.
  function update(time) {
    if (!running() || time - lastUpdate < 120) return;
    lastUpdate = time;
    const {width, height} = view(), z = camera.z, reach = Math.max(width, height);
    const scene = scenes.scene(), outdoors = scene === 'metro' ? 0 : 1;
    // 0 from high above, 1 once the streets can be read.
    const near = clamp((z - .08) / .34);
    const light = window.RennesLight?.getMode() || 'day';
    const day = {day: 1, golden: .8, blue: .25, night: 0}[light] ?? 1;
    const dark = {day: 0, golden: 0, blue: .4, night: 1}[light] ?? 0;
    const moving = play.getAttribute('aria-pressed') !== 'false';
    // A paused picture keeps its scene, heard from further away.
    const alive = moving ? 1 : .4;
    const heard = life.heard();
    // 1 at the centre of the screen, 0 beyond `range` screens away.
    const close = (x, y, range) => clamp(1 - Math.hypot((x - camera.x) * z, (y - camera.y) * z) / (range * reach));
    let waterside = 0, green = 0;
    for (const [x, y] of waterPoints) waterside = Math.max(waterside, close(x, y, .55));
    for (const place of places()) if (parks.has(place.name)) green = Math.max(green, close(place.x, place.y, .9));
    const cars = outdoors && moving ? Math.min(6, heard.cars) : 0;

    want('vent', outdoors * (1 - .8 * near));
    want('ville', outdoors * near * (1 - .6 * dark) * (scene ? .6 : 1));
    want('eau', outdoors * near * waterside);
    want('oiseaux', outdoors * near * day * (.3 + .7 * green) * (scene ? .4 : 1));
    want('nuit', outdoors * near * dark * (scene ? .3 : .6 + .4 * green));
    // The plane crosses from one ear to the other and is loudest overhead.
    const across = heard.plane ? Math.max(-1, Math.min(1, heard.plane.x / width * 2 - 1)) : 0;
    want('avion', outdoors * (moving && heard.plane ? 1 - .7 * Math.abs(across) : 0));
    if (heard.plane && audio.planeSide) audio.planeSide.pan.setTargetAtTime(across, audio.context.currentTime, .2);
    want('metro', 1 - outdoors);
    want('marche', scene === 'market' ? alive : 0);
    want('stade', scene === 'stadium' ? alive : 0);
    want('cortege', scene === 'march' ? alive : 0);
    // The drums stop with the marchers.
    want('tambours', scene === 'march' && moving ? 1 : 0);
    mood = {cars: near * cars * (1 - .5 * dark), scene, moving};

    // Fetch ahead what may be played at short notice.
    if (near > .5) for (const name of ['voiture-1', 'voiture-2']) audio.load(name);
    if (scene === 'stadium') for (const name of ['sifflet', 'but']) audio.load(name);
    if (scene === 'metro') audio.load('carillon');

    // A bell rings when its tower comes to the middle of the screen.
    if (outdoors && z >= .25) {
      const now = audio.context.currentTime;
      for (const place of places()) {
        const bell = bells.get(place.name), closeness = bell ? close(place.x, place.y, .3) : 0;
        if (!closeness || now < (rung.get(place.name) || 0)) continue;
        rung.set(place.name, now + 70);
        audio.once(bell, {level: .5 + .5 * closeness});
      }
    }
  }
  // Passing cars and the events of the match come by chance, four times a second.
  function tick() {
    if (!running()) return;
    const now = audio.context.currentTime, {scene, moving, cars} = mood;
    if (scene !== heardScene) {
      heardScene = scene;
      nextWhistle = now + 2;
      nextGoal = now + 14 + Math.random() * 10;
    }
    if (Math.random() < .007 * cars) {
      const from = Math.random() < .5 ? -.9 : .9;
      audio.once(Math.random() < .5 ? 'voiture-1' : 'voiture-2', {level: .7 + Math.random() * .5, pan: from, panTo: -from, rate: .9 + Math.random() * .22});
    }
    if (scene === 'stadium' && moving) {
      if (now > nextWhistle) {
        audio.once('sifflet', {pan: -.2});
        nextWhistle = now + 30 + Math.random() * 30;
      }
      if (now > nextGoal) {
        audio.once('but');
        nextGoal = now + 35 + Math.random() * 25;
        nextWhistle = Math.max(nextWhistle, now + 10);
      }
    }
  }
  window.addEventListener('rennes:metro-stop', () => {
    // Two trains often pull in together: one chime is enough.
    if (!running() || audio.context.currentTime - lastChime < 2.5) return;
    lastChime = audio.context.currentTime;
    audio.once('carillon');
  });

  // The switch and its volume, at the top of the "Vie de la carte" panel.
  const row = document.createElement('div');
  row.className = 'sound-row';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sound-toggle';
  toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4Z"/><path class="sound-waves" d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.5 7.5 0 0 1 0 10.4"/></svg><span></span>';
  const label = toggle.querySelector('span');
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'sound-volume';
  slider.min = '0';
  slider.max = '100';
  slider.value = String(Math.round(volume * 100));
  slider.setAttribute('aria-label', 'Volume des sons');
  row.append(toggle, slider);
  // The light selector and the scenes are inserted after the heading too: wait for them, to sit above.
  const place = () => {
    const heading = panel.querySelector('.life-heading');
    if (heading) heading.after(row); else panel.prepend(row);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place, {once: true});
  else place();
  // Scenes are where there is most to hear: offer the sound on their card too.
  const invite = document.createElement('button');
  invite.type = 'button';
  invite.className = 'sound-invite';
  invite.textContent = 'Écouter la scène';
  document.getElementById('sceneCard')?.append(invite);

  function remember() {
    try { localStorage.setItem(storeKey, JSON.stringify({on, volume})); } catch { /* Private browsing. */ }
  }
  function show() {
    toggle.setAttribute('aria-pressed', String(on));
    label.textContent = !on ? 'Activer le son' : loading ? 'Chargement du son…' : 'Couper le son';
    slider.hidden = !on;
    invite.hidden = on;
  }
  // Downloads in progress, shown on the switch.
  function busy(change) {
    loading += change;
    show();
  }
  // Must be called from a click or a key press when switching on.
  function setOn(value) {
    on = value;
    try {
      // On an iPhone the silent switch would mute the map: ask for the sound to play as media.
      if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto';
      if (on) {
        if (!audio) audio = build();
        audio.context.resume?.();
        audio.out.gain.setTargetAtTime(volume * boost, audio.context.currentTime, .3);
        if (!ticker) ticker = setInterval(tick, 250);
      } else if (audio) {
        audio.out.gain.setTargetAtTime(0, audio.context.currentTime, .08);
        clearInterval(ticker);
        ticker = 0;
        setTimeout(() => { if (!on) audio.context.suspend?.(); }, 400);
      }
    } catch {
      // The browser refused to start audio.
      on = false;
    }
    remember();
    show();
  }
  toggle.addEventListener('click', () => setOn(!on));
  invite.addEventListener('click', () => setOn(true));
  slider.addEventListener('input', () => {
    volume = Number(slider.value) / 100;
    if (audio && on) audio.out.gain.setTargetAtTime(volume * boost, audio.context.currentTime, .05);
    remember();
  });
  // A phone call or a refused start leaves the context asleep: the next tap wakes it.
  addEventListener('click', () => {
    if (on && audio && audio.context.state !== 'running' && !document.hidden) audio.context.resume?.();
  });
  document.addEventListener('visibilitychange', () => {
    if (!audio || !on) return;
    if (document.hidden) audio.context.suspend?.(); else audio.context.resume?.();
  });
  show();
  window.RennesSound = Object.freeze({isOn: () => on, setOn});
  return update;
};
