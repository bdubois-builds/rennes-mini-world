// Les punks à chien tiennent quelques places du centre. Ils flânent autour de
// leur coin, puis viennent réclamer une clope dès que la vue s'approche d'eux.
// Positions in the viewer's oblique grid: five pixels per horizontal metre.
window.installRennesPunks = function ({ctx, camera}) {
  const unit = 5, tilt = Math.SQRT1_2, tau = 2 * Math.PI;
  // People are drawn larger than life: at true scale they would be a few pixels tall.
  const big = 2.3;
  const leash = 9, reach = 45, nearZoom = .9, minZoom = .45;
  const spots = [
    {name: 'Place Sainte-Anne', x: 24978, y: 21408, crest: '#7bd13c', coat: '#8b6a48'},
    {name: 'Place de la République', x: 26391, y: 23076, crest: '#f0549a', coat: '#2f2b28'},
    {name: 'Place de la Mairie', x: 26106, y: 22533, crest: '#3fb6e8', coat: '#c9a66b'},
    {name: 'Parvis de la gare', x: 30035, y: 24506, crest: '#f2a22e', coat: '#6d4f3a'},
    {name: 'Place des Lices', x: 24075, y: 22500, crest: '#b06cf0', coat: '#d8d2c4'}
  ];
  const insist = [
    'Hé ! T’aurais pas une clope ?', 'Allez, juste une !', 'Même une roulée…',
    'Une p’tite pièce, alors ?', 'C’est pour le chien !', 'T’as du feu, au moins ?'
  ];
  const idle = [['T’aurais pas une clope ?'], ['Ouaf !', true], ['Une p’tite pièce ?'], ['Elle est où, la rue de la Soif ?']];
  const poked = [
    ['Aïe ! Doucement !'], ['Touche pas au chien !'], ['Ouaf ! Ouaf !', true], ['Alors, cette clope ?'],
    ['Allez, juste une !'], ['Même une roulée…'], ['Ouaf !', true], ['C’est pour le chien !'],
    ['T’as du feu, au moins ?'], ['Elle est où, la rue de la Soif ?']
  ];
  // Recorded lines, played only when a punk is touched: the map never talks unprompted.
  const voices = {
    'Hé ! T’aurais pas une clope ?': 'clope-he', 'Allez, juste une !': 'juste-une', 'Même une roulée…': 'roulee',
    'Une p’tite pièce, alors ?': 'piece-alors', 'C’est pour le chien !': 'pour-le-chien',
    'T’as du feu, au moins ?': 'du-feu', 'Bonne journée quand même !': 'bonne-journee',
    'T’aurais pas une clope ?': 'clope', 'Une p’tite pièce ?': 'piece',
    'Elle est où, la rue de la Soif ?': 'soif', 'Aïe ! Doucement !': 'aie',
    'Touche pas au chien !': 'chien', 'Alors, cette clope ?': 'alors-clope'
  };
  const clips = new Map();
  let speaking = null, sound = null;
  function speak(p, line) {
    const slug = voices[line];
    if (!slug) return;
    let clip = clips.get(slug);
    if (!clip) { clip = new Audio('sons/' + slug + '.mp3'); clips.set(slug, clip); }
    if (speaking && speaking !== clip) speaking.pause();
    speaking = clip;
    clip.currentTime = 0;
    clip.volume = .9;
    // Each punk keeps the same voice, pitched a little differently.
    clip.preservesPitch = false;
    clip.playbackRate = .92 + p.i * .045;
    clip.play()?.catch(() => {});
  }
  function bark(p, count) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    sound ||= new Ctx();
    if (sound.state === 'suspended') sound.resume();
    const pitch = 1.25 - p.i * .09;
    for (let n = 0; n < count; n++) {
      const t = sound.currentTime + .03 + n * .27;
      const tone = sound.createOscillator(), shape = sound.createBiquadFilter(), level = sound.createGain();
      tone.type = 'sawtooth';
      tone.frequency.setValueAtTime(330 * pitch, t);
      tone.frequency.exponentialRampToValueAtTime(620 * pitch, t + .035);
      tone.frequency.exponentialRampToValueAtTime(210 * pitch, t + .16);
      shape.type = 'bandpass'; shape.frequency.value = 900 * pitch; shape.Q.value = 1.1;
      level.gain.setValueAtTime(.0001, t);
      level.gain.exponentialRampToValueAtTime(.5, t + .02);
      level.gain.exponentialRampToValueAtTime(.0001, t + .19);
      tone.connect(shape).connect(level).connect(sound.destination);
      tone.start(t); tone.stop(t + .21);
    }
  }
  const punks = spots.map((spot, i) => ({
    ...spot, i, mx: 0, my: 0, dx: -1.1, dy: .3, face: 1, dogFace: 1, step: 0, moving: false,
    mode: 'idle', line: '', dogTalks: false, until: -1, next: 2.5 + i * 2.3, turn: i, pokes: 0,
    clock: null, sx: 0, sy: 0, scale: 0, shown: false
  }));
  let lastFound = -1;

  function say(p, seconds, [line, dogTalks = false], duration = 3.2) {
    p.line = line; p.dogTalks = dogTalks; p.until = seconds + duration;
    window.dispatchEvent(new CustomEvent('rennes:punk-dit', {detail: {line, chien: dogTalks, punk: p.i}}));
  }
  function update(p, seconds) {
    const dt = p.clock === null ? 0 : Math.max(0, Math.min(.25, seconds - p.clock));
    p.clock = seconds;
    // Metres on the ground, relative to the punk's usual spot.
    const vx = (camera.x - p.x) / unit, vy = (camera.y - p.y) / (unit * tilt);
    const away = Math.hypot(vx, vy);
    const near = camera.z >= nearZoom && away < reach;
    let tx, ty;
    if (near) {
      const pull = Math.min(1, leash / (away || 1));
      tx = vx * pull; ty = vy * pull;
    } else {
      tx = Math.cos(seconds * .11 + p.i * 2) * 4;
      ty = Math.sin(seconds * .07 + p.i) * 2.5;
    }
    const gx = tx - p.mx, gy = ty - p.my, gap = Math.hypot(gx, gy);
    const stride = Math.min(gap, (near ? 2.4 : 1.1) * dt);
    p.moving = gap > .2 && dt > 0;
    if (p.moving) {
      p.mx += gx / gap * stride; p.my += gy / gap * stride;
      p.step += stride * 3.4;
      if (Math.abs(gx) > .05) p.face = gx > 0 ? 1 : -1;
    }
    // The dog trails a step behind its owner.
    const hx = p.mx - p.face * 1.15, hy = p.my + .35;
    const ease = Math.min(1, dt * 3.2);
    if (Math.abs(hx - p.dx) > .05) p.dogFace = hx > p.dx ? 1 : -1;
    else p.dogFace = p.face;
    p.dx += (hx - p.dx) * ease; p.dy += (hy - p.dy) * ease;

    if (near && p.mode !== 'chase') { p.mode = 'chase'; p.turn = 0; say(p, seconds, [insist[0]], 3.4); }
    else if (p.mode === 'chase' && !near) {
      p.mode = 'idle'; say(p, seconds, ['Bonne journée quand même !'], 3); p.next = seconds + 9;
    } else if (p.mode === 'chase' && seconds > p.until + .7) {
      p.turn++; say(p, seconds, [insist[p.turn % insist.length]]);
    } else if (p.mode === 'idle' && seconds > p.next) {
      say(p, seconds, idle[p.turn++ % idle.length], 2.8); p.next = seconds + 8 + p.i * 1.3;
    }
  }

  function drawDog(p, seconds) {
    const wag = Math.sin(seconds * 11 + p.i) * .07;
    const trot = p.moving ? Math.sin(p.step * 1.6) * .06 : 0;
    ctx.fillStyle = 'rgba(30,28,22,.28)';
    ctx.beginPath(); ctx.ellipse(.05, .02, .36, .1, 0, 0, tau); ctx.fill();
    ctx.strokeStyle = p.coat; ctx.lineWidth = .075; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x, swing] of [[-.2, trot], [-.11, -trot], [.14, -trot], [.23, trot]]) {
      ctx.moveTo(x, -.2); ctx.lineTo(x + swing, 0);
    }
    ctx.moveTo(-.27, -.3); ctx.lineTo(-.4, -.48 + wag);
    ctx.stroke();
    ctx.fillStyle = p.coat;
    ctx.beginPath(); ctx.ellipse(0, -.27, .3, .13, 0, 0, tau); ctx.fill();
    ctx.beginPath(); ctx.arc(.3, -.41, .115, 0, tau); ctx.fill();
    ctx.beginPath(); ctx.ellipse(.42, -.38, .08, .055, 0, 0, tau); ctx.fill();
    ctx.beginPath(); ctx.moveTo(.22, -.48); ctx.lineTo(.25, -.63); ctx.lineTo(.33, -.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c23b2e';
    ctx.beginPath(); ctx.moveTo(.17, -.37); ctx.lineTo(.27, -.3); ctx.lineTo(.2, -.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b1b1b';
    ctx.beginPath(); ctx.arc(.49, -.39, .028, 0, tau); ctx.arc(.33, -.44, .022, 0, tau); ctx.fill();
  }
  function drawPunk(p, begging) {
    const swing = p.moving ? Math.sin(p.step) * .15 : 0;
    ctx.fillStyle = 'rgba(30,28,22,.3)';
    ctx.beginPath(); ctx.ellipse(.1, .02, .34, .11, 0, 0, tau); ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#262a31'; ctx.lineWidth = .13;
    ctx.beginPath();
    ctx.moveTo(-.06, -.5); ctx.lineTo(-.08 + swing, -.05);
    ctx.moveTo(.06, -.5); ctx.lineTo(.08 - swing, -.05);
    ctx.stroke();
    ctx.fillStyle = '#5b1f1c';
    ctx.beginPath(); ctx.ellipse(-.05 + swing, -.03, .1, .06, 0, 0, tau); ctx.ellipse(.11 - swing, -.03, .1, .06, 0, 0, tau); ctx.fill();
    ctx.fillStyle = '#1c1e23';
    ctx.beginPath(); ctx.moveTo(-.17, -.5); ctx.lineTo(-.19, -.9); ctx.quadraticCurveTo(0, -1.04, .19, -.9); ctx.lineTo(.17, -.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b3392f'; ctx.fillRect(-.17, -.6, .34, .08);
    // One arm holds the lead, the other asks.
    ctx.strokeStyle = '#1c1e23'; ctx.lineWidth = .1;
    ctx.beginPath(); ctx.moveTo(-.15, -.88); ctx.lineTo(-.25, -.58);
    const hand = begging ? [.46, -.74] : [.24, -.58];
    ctx.moveTo(.15, -.88); ctx.lineTo(...hand); ctx.stroke();
    ctx.fillStyle = '#e9c3a0';
    ctx.beginPath(); ctx.arc(hand[0], hand[1], .055, 0, tau); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -1.13, .135, 0, tau); ctx.fill();
    ctx.fillStyle = p.crest;
    ctx.beginPath();
    ctx.moveTo(-.13, -1.17); ctx.lineTo(-.2, -1.37); ctx.lineTo(-.08, -1.27); ctx.lineTo(-.07, -1.47);
    ctx.lineTo(.01, -1.29); ctx.lineTo(.07, -1.46); ctx.lineTo(.1, -1.26); ctx.lineTo(.19, -1.36);
    ctx.lineTo(.13, -1.17); ctx.closePath(); ctx.fill();
  }
  function bubble(text, x, y, width, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 12px system-ui, sans-serif';
    const w = Math.ceil(ctx.measureText(text).width) + 18, h = 25;
    const left = Math.max(6, Math.min(width - w - 6, x - w / 2)), top = y - h - 7;
    const tip = Math.max(left + 10, Math.min(left + w - 10, x));
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(left, top, w, h, 9); else ctx.rect(left, top, w, h);
    ctx.moveTo(tip - 5, top + h - 1); ctx.lineTo(tip, top + h + 6); ctx.lineTo(tip + 5, top + h - 1);
    ctx.fillStyle = '#fffdf5'; ctx.fill();
    ctx.strokeStyle = 'rgba(25,61,50,.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#fffdf5'; ctx.fillRect(tip - 4.4, top + h - 2, 8.8, 2.4);
    ctx.fillStyle = '#193d32'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, left + w / 2, top + h / 2 + .5);
    ctx.restore();
  }

  function draw(v, seconds) {
    for (const p of punks) {
      update(p, seconds);
      p.shown = false;
      if (camera.z < minZoom) continue;
      const x = (p.x + p.mx * unit - camera.x) * camera.z + v.width / 2;
      const y = (p.y + p.my * unit * tilt - camera.y) * camera.z + v.height / 2;
      if (x < -60 || x > v.width + 60 || y < -20 || y > v.height + 80) continue;
      const scale = unit * camera.z * big;
      const dogX = x + (p.dx - p.mx) * unit * camera.z, dogY = y + (p.dy - p.my) * unit * tilt * camera.z;
      const talking = Boolean(p.line) && seconds < p.until;
      p.sx = x; p.sy = y; p.scale = scale; p.shown = true;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (camera.z - minZoom) * 6);
      // The lead runs from the back hand to the collar.
      ctx.beginPath(); ctx.moveTo(x - p.face * .25 * scale, y - .58 * scale);
      ctx.quadraticCurveTo((x + dogX) / 2, Math.max(y, dogY) - .15 * scale, dogX + p.dogFace * .2 * scale, dogY - .33 * scale);
      ctx.strokeStyle = 'rgba(60,45,30,.8)'; ctx.lineWidth = Math.max(.6, scale * .03); ctx.stroke();
      const dogFirst = dogY <= y;
      for (const dog of dogFirst ? [true, false] : [false, true]) {
        ctx.save();
        if (dog) { ctx.translate(dogX, dogY); ctx.scale(scale * p.dogFace, scale); drawDog(p, seconds); }
        else { ctx.translate(x, y); ctx.scale(scale * p.face, scale); drawPunk(p, talking && !p.dogTalks); }
        ctx.restore();
      }
      ctx.restore();
      if (talking && camera.z >= .75) {
        const fade = Math.min(1, (p.until - seconds) * 4);
        if (p.dogTalks) bubble(p.line, dogX + p.dogFace * .3 * scale, dogY - .62 * scale, v.width, fade);
        else bubble(p.line, x, y - 1.45 * scale, v.width, fade);
      }
    }
  }
  function at(x, y, pointerType) {
    const slop = pointerType === 'touch' ? 12 : 5;
    return punks.find(p => p.shown && Math.abs(x - p.sx) < p.scale * .75 + slop
      && y > p.sy - p.scale * 1.5 - slop && y < p.sy + p.scale * .15 + slop) || null;
  }
  function poke(x, y, pointerType, seconds) {
    const p = at(x, y, pointerType);
    if (!p) return false;
    const reply = poked[p.pokes++ % poked.length];
    say(p, seconds, reply);
    if (reply[1]) bark(p, reply[0].split('Ouaf').length - 1); else speak(p, reply[0]);
    return true;
  }
  // The closest punk first, then the others in turn.
  function next() {
    const ordered = punks.map(p => ({p, away: Math.hypot(p.x - camera.x, p.y - camera.y)})).sort((a, b) => a.away - b.away);
    const pick = (ordered.find(item => item.p.i !== lastFound) || ordered[0]).p;
    lastFound = pick.i;
    return pick;
  }
  return {draw, at, poke, next};
};
