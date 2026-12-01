{
const cv = document.getElementById('map'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let meta = null, bgImg = null, have = [], maxZ = 0, TS = 1024;
const cache = new Map();
let frame = 0, dirty = true, W = 0, H = 0, dpr = 1;
const cam = { x: 0, y: 0, z: 0.1 };
let minZ = 0.01; const MAXZ = 2.5;
let anim = null, vel = null, sel = null;
let locator = null, explorer = null;
let hoveredPlace = null;
let markersOn = true, visiblePins = [], shownScale = '';
function endFollow() {
  anim = null; vel = null;
  drawLife.release?.();
}
function goToPlace(p) {
  selectPoi(p);
  if (p.name === 'Roazhon Park') flyTo(15285, 27140, stadiumZoom());
  else flyTo(p.x, p.y, Math.max(.45, Math.min(.9, Math.max(W, H) / 2200)));
  hideHint();
}
function updateScale() {
  const maxWidth = W < 600 ? 60 : 88;
  const maxM = maxWidth * .2 / cam.z;
  const power = 10 ** Math.floor(Math.log10(maxM));
  const steps = [5, 2, 1];
  const metres = (steps.find(n => n * power <= maxM) || 1) * power;
  const label = metres >= 1000 ? (metres/1000).toLocaleString('fr-FR') + ' km' : metres.toLocaleString('fr-FR') + ' m';
  const width = Math.round(metres * cam.z / .2);
  const key = label + '/' + width;
  if (key === shownScale) return;
  shownScale = key;
  $('scale-label').textContent = label;
  $('scale-bar').style.width = width + 'px';
}
function drawPins() {
  visiblePins = [];
  if (!markersOn || cam.z < .065) return;
  const occupied = [];
  for (const p of meta.pois) {
    if (sel && p.name === sel.name) continue;
    const [x,y] = toScreen(p.x,p.y);
    if (x < 18 || x > W-18 || y < 80 || y > H-76) continue;
    if (occupied.some(other => Math.hypot(other.x-x,other.y-y) < 42)) continue;
    occupied.push({x,y});
    visiblePins.push({x,y:y-10,p});
    window.RennesPin.draw(ctx, p, x, y, cam.z, hoveredPlace === p);
  }
}
function nearestPin(x,y,slop = 22) {
  return visiblePins.reduce((best,pin) => {
    const distance = Math.hypot(x-pin.x,y-pin.y);
    return distance < slop && (!best || distance < best.distance) ? {p:pin.p,distance} : best;
  }, null)?.p;
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  if (meta) minZ = Math.min(W / (meta.W * 1.35), H / (meta.H * 1.35));
  clampCam(); dirty = true;
}
function clampCam() {
  if (!meta) return;
  cam.z = Math.max(minZ, Math.min(MAXZ, cam.z));
  const b = meta.bg;
  cam.x = Math.max(Math.min(0, b.x), Math.min(Math.max(meta.W, b.x + b.w), cam.x));
  cam.y = Math.max(Math.min(0, b.y), Math.min(Math.max(meta.H, b.y + b.h), cam.y));
}
function tile(z, x, y, request) {
  const k = z + '/' + x + '_' + y;
  let e = cache.get(k);
  if (!e) {
    if (!have[z] || !have[z].has(x + '_' + y)) return null;
    if (!request) return null;
    e = { img: new Image(), ok: false, t: frame };
    e.img.decoding = 'async';
    e.img.onload = () => { e.ok = true; e.failed = false; dirty = true; };
    e.img.onerror = () => {
      if (cache.get(k) !== e) return;
      e.failed = true;
      if (e.retried) return;
      e.retried = true;
      setTimeout(() => {
        if (cache.get(k) !== e || !navigator.onLine) return;
        e.img.src = 't/' + k + '.webp';
      }, 1800);
    };
    e.img.src = 't/' + k + '.webp';
    cache.set(k, e);
  }
  e.t = frame;
  return e;
}
function prune() {
  const keep = W < 700 ? 28 : 52;
  if (cache.size < keep + 14) return;
  const arr = [...cache.entries()].filter(([k]) => !k.startsWith(maxZ + '/')).sort((a, b) => a[1].t - b[1].t);
  for (let i = 0; i < arr.length - keep; i++) { cache.delete(arr[i][0]); }
}
function drawTile(ctx, z, tx, ty, scale, pending) {
  const sc = 2 ** z, sz = TS * sc;
  const e = tile(z, tx, ty, true);
  if (e && !e.ok) pending?.add(e.img);
  if (e && e.ok) { const iw = e.img.naturalWidth, ih = e.img.naturalHeight; ctx.drawImage(e.img, tx * sz, ty * sz, iw * sc + 0.75 / scale, ih * sc + 0.75 / scale); return; }
  for (let zz = z + 1; zz <= maxZ; zz++) {
    const d = zz - z, ptx = tx >> d, pty = ty >> d;
    const p = tile(zz, ptx, pty, zz === maxZ || zz === z + 1);
    if (p && p.ok) {
      const psc = 2 ** zz;
      const sx = (tx * sz - ptx * TS * psc) / psc, sy = (ty * sz - pty * TS * psc) / psc, sw = sz / psc;
      const iw = Math.min(sw, p.img.naturalWidth - sx), ih = Math.min(sw, p.img.naturalHeight - sy);
      if (iw > 0 && ih > 0) ctx.drawImage(p.img, sx, sy, iw, ih, tx * sz, ty * sz, iw * psc + 0.75 / scale, ih * psc + 0.75 / scale);
      return;
    }
  }
}
function toScreen(x, y) { return [(x - cam.x) * cam.z + W / 2, (y - cam.y) * cam.z + H / 2]; }
const stadiumImage = new Image();
const stadium = {x:14680,y:26570,width:1254,height:1254};
function stadiumZoom() { return Math.min(W / 1400, H / 1150, 1.35); }
function paintTerrain(ctx, view, pixelRatio, pending) {
  const {width, height} = ctx.canvas;
  const s = view.z * pixelRatio;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg') || '#d8ccb4';
  ctx.fillRect(0, 0, width, height);
  if (!meta) return;
  ctx.setTransform(s, 0, 0, s, width / 2 - view.x * s, height / 2 - view.y * s);
  if (bgImg && bgImg.complete && bgImg.naturalWidth) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bgImg, meta.bg.x, meta.bg.y, meta.bg.w, meta.bg.h);
  }
  if (bgImg && !bgImg.complete) pending?.add(bgImg);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const x0 = view.x - width / 2 / s, x1 = view.x + width / 2 / s, y0 = view.y - height / 2 / s, y1 = view.y + height / 2 / s;
  const z = Math.max(0, Math.min(maxZ, Math.floor(-Math.log2(s * 1.15))));
  const sz = TS * 2 ** z, L = meta.levels[z];
  const tx0 = Math.max(0, Math.floor(x0 / sz)), tx1 = Math.min(L.cols - 1, Math.floor(x1 / sz));
  const ty0 = Math.max(0, Math.floor(y0 / sz)), ty1 = Math.min(L.rows - 1, Math.floor(y1 / sz));
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) drawTile(ctx, z, tx, ty, s, pending);
  if (x1 > stadium.x && x0 < stadium.x + stadium.width && y1 > stadium.y && y0 < stadium.y + stadium.height) {
    if (!stadiumImage.src) {
      stadiumImage.onload = () => dirty = true;
      stadiumImage.src = 'roazhon.webp';
    }
    if (!stadiumImage.complete) pending?.add(stadiumImage);
    if (stadiumImage.complete && stadiumImage.naturalWidth) ctx.drawImage(stadiumImage, stadium.x, stadium.y, stadium.width, stadium.height);
  }
  ctx.resetTransform();
}
function draw() {
  frame++;
  paintTerrain(ctx, cam, dpr);
  if (!meta) return;
  // hamlet labels
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const la = !markersOn ? 0 : cam.z < 0.035 ? (cam.z - 0.018) / 0.017 : cam.z > 0.2 ? 1 - (cam.z - 0.2) / 0.12 : 1;
  if (la > 0.02) {
    ctx.font = '600 12.5px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 3.5;
    const boxes = [];
    for (const l of meta.labels) {
      const [sx, sy] = toScreen(l.x, l.y);
      if (sx < -80 || sx > W + 80 || sy < 60 || sy > H - 30) continue;
      const w = ctx.measureText(l.name).width + 10, b = [sx - w / 2, sy - 9, sx + w / 2, sy + 9];
      if (b[0] < 4 || b[2] > W - 4) continue;
      if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
      boxes.push(b);
      ctx.globalAlpha = Math.min(1, la) * 0.95;
      ctx.strokeStyle = 'rgba(45,32,18,.55)'; ctx.strokeText(l.name, sx, sy);
      ctx.fillStyle = '#fffaf0'; ctx.fillText(l.name, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
  drawPins(); updateScale(); locator?.render();
  if (sel) {
    const [sx, sy] = toScreen(sel.x, sel.y);
    ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fillStyle = '#c8553d'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    const c = $('card'); c.style.left = sx + 'px'; c.style.top = sy + 'px'; c.style.visibility = sx < 0 || sx > W || sy < 0 || sy > H ? 'hidden' : '';
  }
  prune();
}
// Capture the camera, vehicles and light at the same instant. The offscreen
// terrain pass can then wait for sharper tiles without moving the composition.
async function snapshot() {
  if (!meta || !W || !H) throw new Error('Carte en cours de chargement');
  const view = {...cam};
  const mode = window.RennesLight.getMode();
  const width = W, height = H;
  const ratio = Math.min(2.5, 2200 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const g = canvas.getContext('2d', {alpha: false});
  const vehicles = document.createElement('canvas');
  const live = $('lifeCanvas');
  vehicles.width = live.width;
  vehicles.height = live.height;
  if (live.width && live.height) vehicles.getContext('2d').drawImage(live, 0, 0);
  // The metro plan keeps its own colours, on screen and on the postcard.
  const plan = document.body.classList.contains('rx-metro');
  const night = plan ? null : drawNight.snapshot();
  // An open scene belongs to the postcard too, under the same light.
  const sceneLayer = drawScenes.canvas;
  let scene = null;
  if (!sceneLayer.hidden && sceneLayer.width && sceneLayer.height) {
    scene = document.createElement('canvas');
    scene.width = sceneLayer.width;
    scene.height = sceneLayer.height;
    scene.getContext('2d').drawImage(sceneLayer, 0, 0);
  }

  let title = 'Rennes';
  if (sel && Math.abs(sel.x-view.x)*view.z < width*.48 && Math.abs(sel.y-view.y)*view.z < height*.48) title = sel.name;
  else if (view.z >= .20) {
    const near = meta.pois.map(p => ({p, dist: Math.hypot(p.x - view.x, p.y - view.y)}))
      .sort((a,b) => a.dist - b.dist)[0];
    if (near && near.dist < 320 && near.dist*view.z < Math.min(width,height)*.26) title = near.p.name;
  }
  const pending = new Set();
  paintTerrain(g, view, ratio, pending);
  if (pending.size) {
    let deadline;
    try {
      await Promise.race([
        Promise.allSettled([...pending].map(img => img.decode())),
        new Promise(resolve => { deadline = setTimeout(resolve, 3000); })
      ]);
    } finally { clearTimeout(deadline); }
    paintTerrain(g, view, ratio);
  }
  if (vehicles.width && vehicles.height) g.drawImage(vehicles, 0, 0, canvas.width, canvas.height);
  if (scene) g.drawImage(scene, 0, 0, canvas.width, canvas.height);
  if (scene && drawScenes.title()) title = drawScenes.title();
  if (!plan) window.RennesLight.paint(g, canvas.width, canvas.height, mode);
  if (night) {
    g.save();
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = night.strength;
    g.drawImage(night.canvas, 0, 0, canvas.width, canvas.height);
    g.restore();
  }
  return {canvas, title};
}
window.RennesView = {snapshot};
const drawLife=window.installRennesLife({canvas:$('lifeCanvas'),camera:cam,view:()=>({width:W,height:H,dpr}),fly:(x,y,z,t)=>{explorer?.stop();selectPoi(null);flyTo(x,y,z,t)}, follow:(x,y)=>{if(!anim){cam.x=x;cam.y=y;clampCam();dirty=true;}}, reducedMotion:reduce});
const drawScenes = window.installRennesScenes({camera: cam, view: () => ({width: W, height: H, dpr}), go: (x, y, z) => { endFollow(); explorer?.stop(); closePanels(); selectPoi(null); flyTo(x, y, z, 600); }});
const drawNight = window.installRennesNight({
  camera: cam, view: () => ({width: W, height: H, dpr}),
  levels: () => meta && {size: TS, maxZ, levels: meta.levels},
  tileImage: (z, x, y) => { const e = have[z]?.has(x + '_' + y) ? tile(z, x, y, true) : null; return e && e.ok ? e.img : null; },
  life: drawLife, scenes: drawScenes
});
const drawSound = window.installRennesSound({camera: cam, view: () => ({width: W, height: H}), life: drawLife, scenes: drawScenes, places: () => meta ? meta.pois : []});
function loop(t) {
  if (anim) {
    const k = Math.min(1, (t - anim.t0) / anim.d), e = k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    const lz0 = Math.log(anim.a.z), lz1 = Math.log(anim.b.z);
    const arc = anim.arc * Math.sin(Math.PI * e);
    cam.z = Math.exp(lz0 + (lz1 - lz0) * e - arc);
    cam.x = anim.a.x + (anim.b.x - anim.a.x) * e; cam.y = anim.a.y + (anim.b.y - anim.a.y) * e;
    dirty = true; if (k >= 1) anim = null;
  } else if (vel && !ptrs.size) {
    cam.x -= vel.x / cam.z; cam.y -= vel.y / cam.z; vel.x *= 0.92; vel.y *= 0.92;
    if (Math.hypot(vel.x, vel.y) < 0.3) vel = null; clampCam(); dirty = true;
  }
  if (meta) drawLife.advance?.(t);
  if (dirty) { dirty = false; draw(); }
  if (meta) drawLife(t);
  if (meta) drawScenes(t);
  if (meta) drawNight(t);
  if (meta) drawSound(t);
  requestAnimationFrame(loop);
}
function flyTo(x, y, z, d) {
  endFollow();
  if (reduce) { cam.x = x; cam.y = y; cam.z = z; clampCam(); dirty = true; return; }
  const dist = Math.hypot(x - cam.x, y - cam.y) * Math.min(cam.z, z);
  const arc = Math.min(1.6, Math.max(0, Math.log(1 + dist / Math.max(W, H)) * 1.2));
  anim = { a: { ...cam }, b: { x, y, z: Math.max(minZ, Math.min(MAXZ, z)) }, t0: performance.now(), d: d || 1300, arc };
}
function zoomAt(f, sx, sy) {
  const nz = Math.max(minZ, Math.min(MAXZ, cam.z * f));
  const mx = cam.x + (sx - W / 2) / cam.z, my = cam.y + (sy - H / 2) / cam.z;
  cam.z = nz; cam.x = mx - (sx - W / 2) / nz; cam.y = my - (sy - H / 2) / nz;
  clampCam(); dirty = true;
}
function hideHint() { $('hint').classList.add('gone'); }
// pointer interaction
const ptrs = new Map(); let last = null, pinch = null, lastTap = null, moved = 0;
cv.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.pointerType !== 'touch') return;
  endFollow(); cv.focus({preventScroll:true});
  hoveredPlace = null; cv.classList.remove('interactive');
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  anim = null; vel = null; moved = 0; cv.classList.add('drag'); closePanels();
  if (ptrs.size === 2) { moved = 99; lastTap = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; }
  last = { x: e.clientX, y: e.clientY, t: performance.now() };
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) {
    if (e.pointerType === 'mouse' && !ptrs.size) {
      const p = nearestPin(e.clientX, e.clientY, 15);
      if (p !== hoveredPlace) { hoveredPlace = p; dirty = true; }
      cv.classList.toggle('interactive', !!p || !!drawLife.hit?.(e.clientX, e.clientY) || drawScenes.hit(e.clientX, e.clientY));
    }
    return;
  }
  const p = ptrs.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size >= 2 && pinch) {
    moved = 99; vel = null;
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    cam.x -= (cx - pinch.cx) / cam.z; cam.y -= (cy - pinch.cy) / cam.z;
    if (pinch.d && d) zoomAt(d / pinch.d, cx, cy); pinch = { d, cx, cy }; hideHint();
  } else if (ptrs.size === 1) {
    cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam(); dirty = true;
    moved += Math.abs(dx) + Math.abs(dy); if (moved > 6) hideHint();
    const t = performance.now(); vel = { x: dx * 16 / Math.max(8, t - last.t), y: dy * 16 / Math.max(8, t - last.t) }; last = { x: e.clientX, y: e.clientY, t };
  }
});
cv.addEventListener('pointerleave', () => {
  hoveredPlace = null; cv.classList.remove('interactive'); dirty = true;
});
function up(e) {
  if (!ptrs.delete(e.pointerId)) return;
  if (ptrs.size < 2) pinch = null;
  if (ptrs.size === 1) { const [remaining] = ptrs.values(); last = {...remaining, t:performance.now()}; }
  if (e.type === 'pointercancel') { moved = 99; vel = null; lastTap = null; }
  if (ptrs.size === 0) {
    cv.classList.remove('drag');
    if (reduce || performance.now() - last.t > 80 || !vel) vel = null; else vel = { ...vel };
    if (moved < 6) {
      const now = performance.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<28) { vel = null; const f = 2; const mx = cam.x + (e.clientX - W / 2) / cam.z, my = cam.y + (e.clientY - H / 2) / cam.z; flyTo(cam.x + (mx - cam.x) * (1 - 1 / f), cam.y + (my - cam.y) * (1 - 1 / f), cam.z * f, 420); lastTap = null; }
      else {
        lastTap = {t:now,x:e.clientX,y:e.clientY}; vel = null;
        if (drawScenes.pick(e.clientX, e.clientY, e.pointerType)) { lastTap = null; hideHint(); return; }
        const directPin = nearestPin(e.clientX,e.clientY,14);
        if (!directPin && drawLife.pick?.(e.clientX,e.clientY,e.pointerType)) {
          lastTap = null; hideHint(); return;
        }
        const p = directPin || nearestPin(e.clientX,e.clientY);
        if (p || sel) { explorer?.stop(); selectPoi(p || null); hideHint(); }
      }
    }
  }
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => {
  e.preventDefault(); endFollow(); hideHint();
  const k = e.ctrlKey ? 0.012 : 0.0016, dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  zoomAt(Math.exp(-dy * k), e.clientX, e.clientY);
}, { passive: false });
addEventListener('keydown', e => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') {
    const active = !$('explorePanel').hidden ? $('exploreBtn') : !$('aboutPanel').hidden ? $('cityBtn') : null;
    if (active) { closePanels(); active.focus(); }
    return;
  }
  if (e.target.closest?.('input,textarea,select,[contenteditable],.panel') || !meta) return;
  if (e.key === '/' && !e.repeat) {
    e.preventDefault(); closePanels(); toggle('exploreBtn','explorePanel'); return;
  }
  if (e.target !== cv && e.target !== document.body) return;
  const st = 120 / cam.z;
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(e.key)) return;
  e.preventDefault(); endFollow(); hideHint();
  if (e.key === 'ArrowLeft') cam.x -= st; else if (e.key === 'ArrowRight') cam.x += st;
  else if (e.key === 'ArrowUp') cam.y -= st; else if (e.key === 'ArrowDown') cam.y += st;
  else zoomAt(e.key === '-' ? 1/1.5 : 1.5, W/2, H/2);
  clampCam(); dirty = true;
});
$('zin').onclick = () => flyTo(cam.x, cam.y, cam.z * 2, 350);
$('zout').onclick = () => flyTo(cam.x, cam.y, cam.z / 2, 350);
$('overview').onclick = () => {explorer?.stop();selectPoi(null); flyTo(meta.W/2,meta.H/2,Math.min(W/meta.W,H/meta.H)*.98);};
$('home').onclick = () => { explorer?.stop();selectPoi(null); flyTo(meta.center.x, meta.center.y, homeZ()); };
function homeZ() { return Math.max(0.24, Math.max(W, H) / 3200); }
// panels
function closePanels() { for (const [b, p] of [['cityBtn', 'aboutPanel'], ['exploreBtn', 'explorePanel'], ['lifeBtn','lifePanel']]) { $(p).hidden = true; $(b).setAttribute('aria-expanded', 'false'); } }
function toggle(b, p) { const open = $(p).hidden; closePanels(); if (open) { $(p).hidden = false; $(b).setAttribute('aria-expanded', 'true'); if (p === 'explorePanel') explorer?.opened(); } }
$('pins').onclick = () => {
  markersOn = !markersOn; $('pins').setAttribute('aria-pressed', String(markersOn));
  dirty = true;
};
$('lifeBtn').addEventListener('click', () => {
  for (const [b,p] of [['cityBtn','aboutPanel'],['exploreBtn','explorePanel']]) {
    $(p).hidden = true; $(b).setAttribute('aria-expanded','false');
  }
});
$('cityBtn').onclick = () => toggle('cityBtn', 'aboutPanel');
$('exploreBtn').onclick = () => toggle('exploreBtn', 'explorePanel');
function selectPoi(p) {
  sel = p; window.RennesPlaces.show(p); const c = $('card');
  if (!p) { c.hidden = true; dirty = true; return; }
  c.querySelector('b').textContent = p.name; c.querySelector('span').textContent = p.desc; c.style.visibility = 'hidden'; c.hidden = false; dirty = true;
}
window.addEventListener('rennes:place-dismiss', () => selectPoi(null));
Promise.resolve(window.rennesAtlas).then(m => {
  meta = m; TS = m.tile; maxZ = m.levels.length - 1;
  have = m.levels.map(l => new Set(l.tiles));
  explorer = window.installRennesExplorer({meta: m, panel: $('explorePanel'), go: goToPlace, close: closePanels});
  $('painted-count').textContent = m.painted.toLocaleString('fr-FR');
  $('coverage').value = m.painted;
  bgImg = new Image(); bgImg.onload = () => dirty = true; bgImg.src = 'bg.webp';
  resize();
  for (const t of m.levels[maxZ].tiles) { const [x, y] = t.split('_').map(Number); tile(maxZ, x, y, true); }
  cam.x = m.center.x; cam.y = m.center.y; cam.z = homeZ();
  if (location.hash === '#roazhon-park') {
    cam.x = 15285; cam.y = 27140; cam.z = stadiumZoom();
  }
  clampCam();
  locator = window.installRennesLocator({
    meta: m, getView: () => ({...cam, width: W, height: H}),
    move: (x, y, z, instant) => {
      endFollow(); explorer.stop(); closePanels(); selectPoi(null); hideHint();
      if (instant) { Object.assign(cam, {x, y, z}); clampCam(); dirty = true; }
      else flyTo(x, y, z, 680);
    }
  });
  // Inline scripts finish initializing the light controls before restoring a shared view.
  // A link ending in #scene=metro, marche, match or cortege opens on that scene.
  const restore = () => {
    locator.restore();
    const scene = /^#scene=([a-z]+)$/.exec(location.hash);
    if (scene && drawScenes.open(scene[1])) hideHint();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore, {once:true});
  else restore();
  $('load').hidden = true;
  dirty = true;
}).catch(() => { $('load').textContent = 'Impossible de charger la carte.'; });
addEventListener('online', () => {
  for (const [key,entry] of cache) if (entry.failed) cache.delete(key);
  dirty = true;
});
addEventListener('resize', resize);
new ResizeObserver(resize).observe(cv);
// compass: screen-up is the view heading; north sits theta degrees anticlockwise
const setNeedle = () => { if (meta) $('needle').style.transform = 'rotate(' + (-meta.theta) + 'deg)'; else setTimeout(setNeedle, 300); };
setNeedle();
setTimeout(hideHint, 7000);
requestAnimationFrame(loop);
}
