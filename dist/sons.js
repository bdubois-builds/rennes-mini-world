/* The sounds of the map. Everything is synthesised in the browser: no audio
   file is loaded. Each layer follows what is on screen, the light and the scene. */
window.installRennesSound = function ({camera, view, life, scenes, places}) {
  const Context = window.AudioContext || window.webkitAudioContext;
  const panel = document.getElementById('lifePanel');
  const play = panel.querySelector('[data-play]');
  const storeKey = 'rennes-atlas-sound-v1';
  if (!Context) return () => {};

  // Strike note of each bell, in hertz, and the parks where birds gather.
  const bells = new Map([['Cathédrale Saint-Pierre', 294], ['Mairie de Rennes', 392]]);
  const parks = new Set(['Parc du Thabor', 'Parc des Gayeulles']);
  // One point in eight of the boat tracks is enough to tell how close water is.
  const waterPoints = (window.rennesTrajets || []).filter(track => track.kind === 'boat')
    .flatMap(track => track.points.filter((point, i) => i % 8 === 0));
  // Loudness of each continuous layer when fully present. They stay well under
  // the short sounds, which are what the ear picks out.
  const full = {wind: .4, city: .26, traffic: .16, water: .15, crickets: .05, plane: .1, rumble: .3, murmur: .17, roar: .26};
  // The slider at its top gives a little more than the plain mix, for small speakers.
  const boost = 1.4;
  const eighth = 60 / 104 / 2;

  let audio = null, on = false, volume = .9, lastUpdate = 0, ticker = 0;
  let mood = {birds: 0, cars: 0, scene: '', moving: true};
  let heardScene = '', nextChant = 0, nextWhistle = 0, nextSwell = 0, nextBeat = 0, beat = 0, lastChime = -9;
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

  // Build the layers and the instruments on a fresh audio context.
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
    function filter(type, frequency, q = .7) {
      const node = context.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.Q.value = q;
      return node;
    }
    // Noise is the raw material of wind, water, traffic and crowds.
    function noise(colour, seconds) {
      const frames = Math.round(context.sampleRate * seconds);
      const buffer = context.createBuffer(1, frames, context.sampleRate), data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, drift = 0;
      for (let i = 0; i < frames; i++) {
        const white = Math.random() * 2 - 1;
        if (colour === 'white') data[i] = white;
        else if (colour === 'brown') { drift = (drift + .02 * white) / 1.02; data[i] = drift * 3.5; }
        else {
          b0 = .99765 * b0 + white * .099046;
          b1 = .963 * b1 + white * .2965164;
          b2 = .57 * b2 + white * 1.0526913;
          data[i] = (b0 + b1 + b2 + white * .1848) * .25;
        }
      }
      // Remove the step between the last and first samples so that the loop does not click.
      const step = data[frames - 1] - data[0];
      for (let i = 0; i < frames; i++) data[i] -= step * i / frames;
      return buffer;
    }
    const white = noise('white', 2), pink = noise('pink', 5), brown = noise('brown', 6);
    function loop(buffer, rate = 1) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      source.start();
      return source;
    }
    // Slow rise and fall of a level or a pitch, as gusts or waves.
    function sway(param, rate, depth) {
      const cycle = context.createOscillator(), amount = gain(depth);
      cycle.frequency.value = rate;
      chain(cycle, amount);
      amount.connect(param);
      cycle.start();
    }
    function pannerFor(value) {
      if (!context.createStereoPanner) return null;
      const node = context.createStereoPanner();
      node.pan.value = value;
      return node;
    }
    // A short echo gives bells, whistles and chimes some air.
    const echo = gain(1), delay = context.createDelay(1), damp = filter('lowpass', 2200), again = gain(.3);
    delay.delayTime.value = .21;
    chain(echo, delay, damp, again, delay);
    damp.connect(out);

    // Continuous layers. Each ends in a gain that update() moves.
    const layer = {};
    function bed(name, ...nodes) {
      if (!layer[name]) {
        layer[name] = gain(0);
        layer[name].connect(out);
      }
      chain(...nodes, layer[name]);
    }
    const whistling = filter('bandpass', 520, 1.6), gust = gain(.6), ripple = gain(.7), surge = gain(1), flutter = gain(.8);
    // The wind changes pitch as it changes strength.
    sway(whistling.frequency, .07, 190);
    sway(whistling.frequency, .19, 70);
    sway(gust.gain, .09, .3);
    sway(gust.gain, .31, .1);
    sway(ripple.gain, .23, .2);
    sway(ripple.gain, .61, .1);
    sway(surge.gain, .13, .2);
    sway(flutter.gain, 23, .18);
    bed('wind', loop(pink, .6), whistling, gust);
    bed('city', loop(brown, 1.3), filter('bandpass', 330, .6));
    bed('traffic', loop(brown, 1.4), filter('bandpass', 420, .7));
    bed('water', loop(pink, 1.15), filter('highpass', 700), filter('lowpass', 2600), ripple);
    // The tunnel: a low roll, and the air above it that small speakers can play.
    bed('rumble', loop(brown, .9), filter('lowpass', 320));
    bed('rumble', loop(pink, .7), filter('bandpass', 430, .8), gain(.3));
    bed('murmur', loop(pink), filter('bandpass', 560, 1.1));
    bed('roar', loop(pink, .9), filter('bandpass', 820, .7), surge);
    // Two crickets a little apart, each with its own rhythm.
    for (const [pitch, trill, pace, side] of [[4300, 31, 1.1, -.5], [3760, 27, .8, .6]]) {
      const insect = context.createOscillator(), chirr = gain(.5), pulse = gain(.5);
      insect.frequency.value = pitch;
      sway(chirr.gain, trill, .5);
      sway(pulse.gain, pace, .5);
      const placed = pannerFor(side);
      if (placed) bed('crickets', insect, chirr, pulse, placed); else bed('crickets', insect, chirr, pulse);
      insect.start();
    }
    // The propeller plane: two saw waves an octave apart.
    layer.plane = gain(0);
    const drone = filter('lowpass', 620), planeSide = pannerFor(0);
    for (const pitch of [172, 345.5]) {
      const blade = context.createOscillator();
      blade.type = 'sawtooth';
      blade.frequency.value = pitch;
      blade.connect(drone);
      blade.start();
    }
    chain(drone, flutter, layer.plane);
    if (planeSide) chain(layer.plane, planeSide, out); else layer.plane.connect(out);

    // Short sounds. `at` is a delay in seconds from now.
    let voices = 0;
    function shape(level, at, peak, attack, length, hold = 0) {
      const start = context.currentTime + at;
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(peak, start + attack);
      if (hold) level.gain.setValueAtTime(peak, start + attack + hold);
      level.gain.exponentialRampToValueAtTime(Math.max(peak * .001, 1e-5), start + length);
      return start;
    }
    function send(level, pan, into) {
      const side = pan ? pannerFor(pan) : null;
      if (side) level.connect(side);
      for (const target of into) (side || level).connect(target);
      return side;
    }
    function tone({type = 'sine', from, to = from, at = 0, length, hold = 0, peak, attack = .008, pan = 0, through, into = [out]}) {
      if (voices > 90) return;
      const voice = context.createOscillator(), level = gain(0);
      voice.type = type;
      const start = shape(level, at, peak, attack, length, hold);
      voice.frequency.setValueAtTime(from, start);
      if (to !== from) voice.frequency.exponentialRampToValueAtTime(to, start + length);
      if (through) chain(voice, filter(...through), level); else voice.connect(level);
      send(level, pan, into);
      voices++;
      voice.onended = () => { voices--; level.disconnect(); };
      voice.start(start);
      voice.stop(start + length + .05);
    }
    function burst({at = 0, length, peak, attack = .003, pan = 0, through = ['bandpass', 1800, 1], into = [out]}) {
      if (voices > 90) return;
      const source = context.createBufferSource(), level = gain(0);
      source.buffer = white;
      source.loop = true;
      const start = shape(level, at, peak, attack, length);
      chain(source, filter(...through), level);
      send(level, pan, into);
      voices++;
      source.onended = () => { voices--; level.disconnect(); };
      source.start(start, Math.random() * 1.5, length + .05);
    }
    const anywhere = () => Math.random() * 1.6 - .8;

    // Two soft notes say that the sound is on.
    function hello() {
      tone({type: 'triangle', from: 587, length: .9, peak: .1, into: [out, echo]});
      tone({type: 'triangle', from: 880, at: .16, length: 1.2, peak: .1, into: [out, echo]});
    }
    function bird(strength) {
      const base = 2300 + Math.random() * 2600, notes = 2 + Math.floor(Math.random() * 4), pan = anywhere();
      for (let n = 0; n < notes; n++) {
        const from = base * (.9 + Math.random() * .3);
        tone({from, to: from * (Math.random() < .5 ? 1.25 : .8), at: n * (.09 + Math.random() * .05),
          length: .07 + Math.random() * .05, peak: .17 * (.45 + .55 * strength), pan});
      }
    }
    // A car going by: a breath of noise that swells, drops in pitch and crosses the street.
    function passby() {
      if (voices > 90) return;
      const source = context.createBufferSource(), band = filter('bandpass', 1000, .9), level = gain(0);
      const start = context.currentTime, length = 2.2 + Math.random() * .8, from = Math.random() < .5 ? -.8 : .8;
      source.buffer = pink;
      source.loop = true;
      band.frequency.setValueAtTime(900 + Math.random() * 300, start);
      band.frequency.exponentialRampToValueAtTime(480, start + length);
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(.3 + Math.random() * .12, start + length * .42);
      level.gain.linearRampToValueAtTime(0, start + length);
      chain(source, band, filter('lowpass', 2200), level);
      const side = send(level, from, [out]);
      if (side) side.pan.linearRampToValueAtTime(-from, start + length);
      voices++;
      source.onended = () => { voices--; level.disconnect(); };
      source.start(start, Math.random() * 3, length + .05);
    }
    // A bell is a strike note with its hum below and overtones above, each ringing for its own time.
    const partials = [[.5, .3, 9], [1, 1, 7], [1.19, .55, 5], [1.5, .35, 4], [2, .4, 3.2], [2.51, .2, 2.4], [3.01, .12, 1.8]];
    function toll(note, strength, at) {
      for (const [ratio, level, ring] of partials) {
        tone({from: note * ratio, at, length: ring, peak: .1 * level * strength, attack: .004, into: [out, echo]});
      }
    }
    // Two close pitches beat against each other like the pea of a whistle.
    function whistle(at = 0, length = .5) {
      for (const pitch of [2850, 2890]) tone({from: pitch, at, length, hold: length * .5, peak: .07, attack: .02, into: [out, echo]});
    }
    function clap(at, strength = 1) {
      for (let n = 0; n < 4; n++) {
        burst({at: at + Math.random() * .03, length: .07, peak: .5 * strength, pan: anywhere(), through: ['bandpass', 1500 + Math.random() * 700, 1.4]});
      }
    }
    function drum(at) {
      tone({from: 210, to: 70, at, length: .2, peak: .26, attack: .003});
      burst({at, length: .1, peak: .3, through: ['lowpass', 1400, .7]});
    }
    // A voice far away: a buzz shaped by the two resonances of a vowel, or by the horn of a megaphone.
    function syllable(strength, {megaphone = false, at = 0, pan = anywhere()} = {}) {
      const from = megaphone ? 185 + Math.random() * 40 : 105 + Math.random() * 150, to = from * (.85 + Math.random() * .3);
      const length = megaphone ? .2 : .1 + Math.random() * .16;
      const vowel = megaphone ? [[1500, 2.5, .7]] : [[320 + Math.random() * 480, 4, .5], [900 + Math.random() * 1400, 5, .4]];
      for (const [frequency, q, level] of vowel) {
        tone({type: 'sawtooth', from, to, at, length, hold: length * .45, peak: level * strength, attack: .025, pan, through: ['bandpass', frequency, q]});
      }
    }
    function cheer(at, strength) {
      for (let n = 0; n < 6; n++) syllable(strength, {at: at + Math.random() * .08});
    }
    function clink() {
      const pan = anywhere();
      for (const pitch of [3600, 5300]) tone({from: pitch, length: .16, peak: .06, attack: .002, pan});
    }
    // Clap, clap, clap-clap-clap, twice, then a shout.
    function chant() {
      for (const start of [0, 2.4]) for (const at of [0, .5, 1, 1.25, 1.5]) clap(start + at);
      cheer(4.5, .45);
      swell(4.2);
    }
    function swell(at = 0) {
      const start = context.currentTime + at;
      surge.gain.setTargetAtTime(2.3, start, .5);
      surge.gain.setTargetAtTime(1, start + 2.2, 1.1);
    }
    // Two bars: the megaphone leads on the drum, then the street answers.
    function marchBeat(step, at) {
      const position = step % 16, bar = position >> 3;
      if (![0, 2, 4, 5, 6].includes(position & 7)) return;
      drum(at);
      if (bar === 0) syllable(1, {megaphone: true, at, pan: -.2});
      else cheer(at, .3);
    }
    // Doors closing: two falling notes, then a hiss of air.
    function chime() {
      tone({type: 'triangle', from: 880, length: .5, hold: .15, peak: .15, into: [out, echo]});
      tone({type: 'triangle', from: 698, at: .42, length: .7, hold: .2, peak: .15, into: [out, echo]});
      burst({at: 1.2, length: .6, peak: .05, attack: .08, through: ['bandpass', 2400, .5]});
    }
    return {context, out, layer, planeSide, hello, bird, passby, toll, whistle, syllable, clink, chant, swell, marchBeat, chime};
  }

  function set(name, value) {
    audio.layer[name].gain.setTargetAtTime(value * full[name], audio.context.currentTime, .35);
  }
  // Follow the map: called on every frame, acts eight times a second.
  function update(time) {
    if (!audio || !on || audio.context.state !== 'running' || time - lastUpdate < 120) return;
    lastUpdate = time;
    const {width, height} = view(), z = camera.z, reach = Math.max(width, height);
    const scene = scenes.scene(), outdoors = scene === 'metro' ? 0 : 1;
    // 0 from high above, 1 once the streets can be read.
    const near = clamp((z - .08) / .34);
    const light = window.RennesLight?.getMode() || 'day';
    const day = {day: 1, golden: .8, blue: .25, night: 0}[light] ?? 1;
    const dark = {day: 0, golden: 0, blue: .4, night: 1}[light] ?? 0;
    const moving = play.getAttribute('aria-pressed') !== 'false';
    const heard = life.heard();
    // 1 at the centre of the screen, 0 beyond `range` screens away.
    const close = (x, y, range) => clamp(1 - Math.hypot((x - camera.x) * z, (y - camera.y) * z) / (range * reach));
    let waterside = 0, green = 0;
    for (const [x, y] of waterPoints) waterside = Math.max(waterside, close(x, y, .55));
    for (const place of places()) if (parks.has(place.name)) green = Math.max(green, close(place.x, place.y, .9));
    const cars = outdoors && moving ? Math.min(6, heard.cars) : 0;

    set('wind', outdoors * (1 - .8 * near));
    set('city', outdoors * near * (1 - .5 * dark));
    set('water', outdoors * near * waterside);
    set('traffic', near * cars / 6 * (1 - .3 * dark));
    set('crickets', outdoors * near * dark * (scene ? .3 : .5 + .5 * green));
    // The plane crosses from one ear to the other and is loudest overhead.
    const across = heard.plane ? Math.max(-1, Math.min(1, heard.plane.x / width * 2 - 1)) : 0;
    set('plane', outdoors * (moving && heard.plane ? 1 - .7 * Math.abs(across) : 0));
    if (heard.plane && audio.planeSide) audio.planeSide.pan.setTargetAtTime(across, audio.context.currentTime, .2);
    set('rumble', 1 - outdoors);
    set('murmur', scene === 'market' ? 1 : scene === 'march' ? .8 : 0);
    set('roar', scene === 'stadium' ? 1 : 0);
    mood = {birds: outdoors * near * day * (.3 + .7 * green), cars: near * cars * (1 - .6 * dark), scene, moving};

    // A bell rings when its tower comes to the middle of the screen.
    if (outdoors && z >= .25) {
      const now = audio.context.currentTime;
      for (const place of places()) {
        const note = bells.get(place.name), closeness = note ? close(place.x, place.y, .3) : 0;
        if (!closeness || now < (rung.get(place.name) || 0)) continue;
        rung.set(place.name, now + 70);
        for (let strike = 0; strike < 3; strike++) audio.toll(note, .5 + .5 * closeness, strike * 2.3);
      }
    }
  }
  // Short sounds are thrown in ten times a second, by chance and by rhythm.
  function tick() {
    if (!audio || !on || audio.context.state !== 'running') return;
    const now = audio.context.currentTime, {scene, moving, birds, cars} = mood;
    if (scene !== heardScene) {
      heardScene = scene;
      nextWhistle = now + 1.5;
      nextChant = now + 5;
      nextSwell = now + 10;
      nextBeat = now + .2;
      beat = 0;
    }
    if (Math.random() < .14 * birds) audio.bird(birds);
    if (Math.random() < .008 * cars) audio.passby();
    if (scene === 'market') {
      for (let n = 0; n < 2; n++) if (Math.random() < .6) audio.syllable(.8);
      if (Math.random() < .015) audio.clink();
    } else if (scene === 'stadium' && moving) {
      if (Math.random() < .3) audio.syllable(.5);
      if (now > nextWhistle) { audio.whistle(); nextWhistle = now + 28 + Math.random() * 25; }
      if (now > nextChant) { audio.chant(); nextChant = now + 11 + Math.random() * 7; nextSwell = Math.max(nextSwell, now + 9); }
      if (now > nextSwell) { audio.swell(); nextSwell = now + 13 + Math.random() * 10; }
    } else if (scene === 'march' && moving) {
      while (nextBeat < now + .25) { audio.marchBeat(beat++, Math.max(0, nextBeat - now)); nextBeat += eighth; }
      if (Math.random() < .2) audio.syllable(.5);
      if (Math.random() < .004) audio.whistle(0, .3);
    } else {
      nextBeat = now + .2;
    }
  }
  window.addEventListener('rennes:metro-stop', () => {
    // Two trains often pull in together: one chime is enough.
    if (!audio || !on || audio.context.state !== 'running' || audio.context.currentTime - lastChime < 2.5) return;
    lastChime = audio.context.currentTime;
    audio.chime();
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
    label.textContent = on ? 'Couper le son' : 'Activer le son';
    slider.hidden = !on;
    invite.hidden = on;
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
        audio.hello();
        if (!ticker) ticker = setInterval(tick, 100);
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
