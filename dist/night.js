/* Rennes by night. Each painted tile is read once to find its windows and its
   streets; the lights found are screened over the darkened map. */
window.installRennesNight = function ({camera, view, levels, tileImage, life, scenes}) {
  const layer = document.createElement('canvas');
  layer.id = 'nightLayer';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.opacity = '0';
  // The light plates are inserted before this canvas later: lights are added
  // after the map has been darkened.
  (document.getElementById('sceneLayer') || document.getElementById('lifeCanvas')).after(layer);
  const g = layer.getContext('2d');

  // The Roazhon Park bowl and its four masts, in native mosaic pixels.
  const bowl = [[14963, 27179], [15426, 26898], [15669, 27085], [15207, 27404]];
  const stadium = {x: 14680, y: 26570, width: 1254, height: 1254, centre: [15316, 27150], image: new Image()};

  /* Light map of one tile, at half its size, from its RGBA pixels.
     Near the ground a window is a small dark spot set in a cream façade, and
     two in three are lit. From afar windows vanish, so façades sparkle instead.
     The function is self-contained: it also runs in a worker. */
  function lightMap(pixels, width, height, level) {
    const warm = [255, 196, 110], cold = [190, 215, 255], lamp = [255, 160, 72];
    const count = width * height;
    // Sum of a small-integer map over a square window, clamped at the edges.
    function boxSum(source, w, h, radius) {
      const pass = new Uint32Array(w * h), out = new Uint32Array(w * h);
      for (let y = 0; y < h; y++) {
        let sum = 0;
        const row = y * w;
        for (let x = 0; x <= Math.min(radius, w - 1); x++) sum += source[row + x];
        for (let x = 0; x < w; x++) {
          pass[row + x] = sum;
          if (x + radius + 1 < w) sum += source[row + x + radius + 1];
          if (x - radius >= 0) sum -= source[row + x - radius];
        }
      }
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let y = 0; y <= Math.min(radius, h - 1); y++) sum += pass[y * w + x];
        for (let y = 0; y < h; y++) {
          out[y * w + x] = sum;
          if (y + radius + 1 < h) sum += pass[(y + radius + 1) * w + x];
          if (y - radius >= 0) sum -= pass[(y - radius) * w + x];
        }
      }
      return out;
    }
    // Stable value in [0, 1) for a pair of integers.
    function chance(a, b) {
      let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0;
      h = Math.imul(h ^ h >>> 13, 1274126177);
      return ((h ^ h >>> 16) >>> 0) / 4294967296;
    }

    const cream = new Uint8Array(count), road = new Uint8Array(count), dark = new Uint8Array(count);
    const darkLimit = level ? 150 : 125;
    for (let i = 0, p = 0; i < count; i++, p += 4) {
      const r = pixels[p], gr = pixels[p + 1], b = pixels[p + 2];
      const light = .3 * r + .59 * gr + .11 * b;
      if (r > 185 && r - b > 30 && gr > 145 && r >= gr && gr >= b - 4) cream[i] = 1;
      if (light < darkLimit && gr < r + 18) dark[i] = 1;
      const spread = Math.max(r, gr, b) - Math.min(r, gr, b);
      if (r - b >= 6 && r - b < 46 && spread < 52 && light > 105 && light < 190 && gr < r + 6) road[i] = 1;
    }
    // 1: bright warm window, 2: cool screen, 3: dimmed warm window.
    const lit = new Uint8Array(count);
    if (level <= 1) {
      // Group the dark pixels set in a façade into spots; a spot the size of a
      // window is switched on or off as a whole.
      const radius = level ? 3 : 6;
      const density = boxSum(cream, width, height, radius);
      const enough = .4 * (2 * radius + 1) ** 2;
      const least = level ? 2 : 6, most = level ? 45 : 170, widest = level ? 8 : 15, tallest = level ? 12 : 24;
      const stack = new Int32Array(count), seen = new Uint8Array(count);
      for (let start = 0; start < count; start++) {
        if (seen[start] || !dark[start] || density[start] <= enough) continue;
        let size = 0, top = 0, left = width, right = 0, low = height, high = 0;
        stack[top++] = start;
        seen[start] = 1;
        while (top > size) {
          const i = stack[size++], x = i % width, y = (i - x) / width;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < low) low = y;
          if (y > high) high = y;
          for (let side = 0; side < 4; side++) {
            const j = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < width - 1 ? i + 1 : -1) : side === 2 ? i - width : i + width;
            if (j < 0 || j >= count || seen[j] || !dark[j] || density[j] <= enough) continue;
            seen[j] = 1;
            stack[top++] = j;
          }
        }
        if (size < least || size > most || right - left >= widest || high - low >= tallest) continue;
        const k = chance(left + start % 7, low);
        if (k >= .68) continue;
        const kind = k < .06 ? 2 : k < .38 ? 1 : 3;
        for (let n = 0; n < size; n++) lit[stack[n]] = kind;
      }
    } else {
      // Wide cream surfaces are squares and fields, not façades: they stay dark.
      const radius = 4, density = boxSum(cream, width, height, radius);
      const tooMuch = .6 * (2 * radius + 1) ** 2;
      const share = level >= 5 ? .12 : level === 4 ? .1 : .09;
      for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i++) {
          if (!cream[i] || density[i] > tooMuch) continue;
          const k = chance(x, y);
          if (k < share) lit[i] = k < share * .1 ? 2 : 1;
        }
      }
    }
    // Halve everything: the light map is soft, and a quarter of the memory.
    const w = width / 2, h = height / 2, half = w * h;
    const warmSum = new Uint8Array(half), coldSum = new Uint8Array(half), creamSum = new Uint8Array(half);
    const litSum = new Uint8Array(half), roadSum = new Uint8Array(half);
    for (let y = 0, o = 0; y < h; y++) {
      for (let x = 0; x < w; x++, o++) {
        const i = y * 2 * width + x * 2;
        for (let n = 0; n < 4; n++) {
          const j = i + (n & 1) + (n >> 1) * width;
          if (lit[j] === 1) warmSum[o] += 20; else if (lit[j] === 2) coldSum[o] += 20; else if (lit[j] === 3) warmSum[o] += 13;
          creamSum[o] += cream[j];
          roadSum[o] += road[j];
        }
        litSum[o] = (warmSum[o] + coldSum[o]) / 5;
      }
    }
    // Windows spill onto their façade, and lamps tint the streets.
    const halo = boxSum(litSum, w, h, 3), street = boxSum(roadSum, w, h, 4);
    const near = level <= 1, far = level >= 3;
    const gain = (near ? 1.7 : far ? 4 : 3) / 80, spillGain = near ? .5 : far ? 1.1 : .8, streetGain = (near ? .22 : .08) / (81 * 4);
    const data = new Uint8ClampedArray(half * 4);
    for (let o = 0, p = 0; o < half; o++, p += 4) {
      const direct = warmSum[o] * gain, cool = coldSum[o] * gain;
      const spill = Math.min(1, halo[o] * 2.2 / (49 * 16)) * (.35 + .65 * creamSum[o] / 4) * spillGain;
      const lamps = street[o] * streetGain;
      data[p] = (direct + spill) * warm[0] + cool * cold[0] + lamps * lamp[0];
      data[p + 1] = (direct + spill) * warm[1] + cool * cold[1] + lamps * lamp[1];
      data[p + 2] = (direct + spill) * warm[2] + cool * cold[2] + lamps * lamp[2];
      data[p + 3] = 255;
    }
    return data;
  }

  // Tiles are read off the main thread where workers are available.
  const waiting = new Map();
  let worker = null, jobs = 0;
  try {
    const source = 'const lightMap = ' + lightMap + ';\n' +
      'onmessage = ({data}) => {\n' +
      '  const out = lightMap(new Uint8ClampedArray(data.pixels), data.width, data.height, data.level);\n' +
      '  postMessage({id: data.id, out: out.buffer}, [out.buffer]);\n' +
      '};';
    worker = new Worker(URL.createObjectURL(new Blob([source], {type: 'text/javascript'})));
    worker.onmessage = ({data}) => {
      const done = waiting.get(data.id);
      waiting.delete(data.id);
      done?.(new Uint8ClampedArray(data.out));
    };
    worker.onerror = () => {
      worker = null;
      for (const done of waiting.values()) done(null);
      waiting.clear();
    };
  } catch { worker = null; }

  const glow = new Map(), queue = [];
  const scratch = document.createElement('canvas');
  const scratchContext = scratch.getContext('2d', {willReadFrequently: true});
  let lights = 0, shown = 0, fadeFrom = 0, fadeStart = 0, fadeLength = 0;
  let scheduled = false, busy = 0, blocked = false, frame = 0;
  let painted = null, lastPaint = 0, settling = false;

  function finish(key, data, width, height) {
    const entry = glow.get(key);
    if (!entry) return;
    if (!data) { glow.delete(key); return; }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
    entry.canvas = canvas;
    entry.born = performance.now();
  }
  // Hand over one waiting tile at a time so that panning stays smooth.
  function work() {
    scheduled = false;
    const job = queue.shift();
    if (!job) return;
    const entry = glow.get(job.key);
    const image = entry && !entry.canvas ? tileImage(job.level, job.tx, job.ty) : null;
    const width = image ? image.naturalWidth & ~1 : 0, height = image ? image.naturalHeight & ~1 : 0;
    let pixels = null;
    if (width >= 2 && height >= 2) {
      try {
        scratch.width = width;
        scratch.height = height;
        scratchContext.drawImage(image, 0, 0);
        pixels = scratchContext.getImageData(0, 0, width, height).data;
      } catch {
        // Pixels cannot be read when the map is opened as a local file.
        blocked = true;
      }
    }
    if (!pixels) {
      if (entry && !entry.canvas) glow.delete(job.key);
    } else if (worker) {
      const id = ++jobs;
      busy++;
      waiting.set(id, data => {
        busy--;
        finish(job.key, data, width / 2, height / 2);
        schedule();
      });
      worker.postMessage({id, pixels: pixels.buffer, width, height, level: job.level}, [pixels.buffer]);
    } else {
      finish(job.key, lightMap(pixels, width, height, job.level), width / 2, height / 2);
    }
    schedule();
  }
  function schedule() {
    if (scheduled || !queue.length || busy >= 2) return;
    scheduled = true;
    setTimeout(work, 0);
  }
  function prune() {
    const keep = view().width < 700 ? 20 : 44;
    if (glow.size <= keep + 8) return;
    const oldest = [...glow.entries()].sort((a, b) => a[1].seen - b[1].seen);
    for (let i = 0; i < oldest.length - keep; i++) glow.delete(oldest[i][0]);
  }

  function flare(x, y, radius, color) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = light;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  function drawStadium(width, height) {
    const [centreX, centreY] = stadium.centre, reach = 600 * camera.z;
    if (Math.abs(centreX - camera.x) * camera.z > width / 2 + reach ||
        Math.abs(centreY - camera.y) * camera.z > height / 2 + reach) return;
    if (!stadium.image.src) stadium.image.src = 'roazhon.webp';
    g.globalCompositeOperation = 'lighter';
    flare(centreX, centreY, 520, 'rgba(150,180,235,.2)');
    if (stadium.image.complete && stadium.image.naturalWidth) {
      // Under the floodlights the bowl shows its daylight colours again.
      g.save();
      g.beginPath();
      bowl.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.closePath();
      g.clip();
      g.globalAlpha = .82;
      g.drawImage(stadium.image, stadium.x, stadium.y, stadium.width, stadium.height);
      // So do the players and the crowd of the match scene.
      const scene = scenes?.canvas;
      if (scene && !scene.hidden && scene.width === layer.width && scene.height === layer.height) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = .9;
        g.drawImage(scene, 0, 0);
      }
      g.restore();
    }
    for (const [x, y] of bowl) {
      flare(x, y - 26, 95, 'rgba(225,238,255,.5)');
      flare(x, y - 26, 20, 'rgba(255,255,255,.95)');
    }
    g.globalCompositeOperation = 'source-over';
  }

  function render(time) {
    // Follow the fade set by the light selector.
    if (shown !== lights) {
      const k = fadeLength ? Math.min(1, (time - fadeStart) / fadeLength) : 1;
      shown = k >= 1 ? lights : fadeFrom + (lights - fadeFrom) * k;
      layer.style.opacity = String(shown);
    }
    if (shown <= 0) {
      if (layer.width) { layer.width = layer.height = 0; painted = null; }
      return;
    }
    const tiles = levels();
    if (!tiles) return;
    const {width, height, dpr} = view();
    const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
    if (layer.width !== pixelWidth || layer.height !== pixelHeight) {
      layer.width = pixelWidth;
      layer.height = pixelHeight;
    }
    // Repaint at once when the view moved or tiles are arriving; otherwise
    // only as often as the cars and the match need.
    const moved = !painted || painted.x !== camera.x || painted.y !== camera.y || painted.z !== camera.z ||
      painted.width !== pixelWidth || painted.height !== pixelHeight;
    if (!moved && !settling && time - lastPaint < 1000 / 30) return;
    painted = {x: camera.x, y: camera.y, z: camera.z, width: pixelWidth, height: pixelHeight};
    lastPaint = time;
    settling = false;
    frame++;
    const s = camera.z * dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pixelWidth, pixelHeight);
    g.setTransform(s, 0, 0, s, pixelWidth / 2 - camera.x * s, pixelHeight / 2 - camera.y * s);
    g.imageSmoothingEnabled = true;
    // Same level and tiles as the terrain underneath.
    const level = Math.max(0, Math.min(tiles.maxZ, Math.floor(-Math.log2(s * 1.15))));
    const size = tiles.size * 2 ** level, grid = tiles.levels[level], factor = 2 ** level * 2;
    const x0 = camera.x - width / 2 / camera.z, x1 = camera.x + width / 2 / camera.z;
    const y0 = camera.y - height / 2 / camera.z, y1 = camera.y + height / 2 / camera.z;
    const tx0 = Math.max(0, Math.floor(x0 / size)), tx1 = Math.min(grid.cols - 1, Math.floor(x1 / size));
    const ty0 = Math.max(0, Math.floor(y0 / size)), ty1 = Math.min(grid.rows - 1, Math.floor(y1 / size));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const key = level + '/' + tx + '_' + ty;
        let entry = glow.get(key);
        if (!entry) {
          if (blocked || !tileImage(level, tx, ty)) continue;
          entry = {canvas: null, born: 0, seen: frame};
          glow.set(key, entry);
          queue.push({key, level, tx, ty});
          schedule();
        }
        entry.seen = frame;
        if (!entry.canvas) continue;
        const age = (time - entry.born) / 450;
        if (age < 1) settling = true;
        g.globalAlpha = Math.max(0, Math.min(1, age));
        g.drawImage(entry.canvas, tx * size, ty * size, entry.canvas.width * factor + .75 / s, entry.canvas.height * factor + .75 / s);
      }
    }
    g.globalAlpha = 1;
    drawStadium(width, height);
    // Headlights, tail lights and boat lamps on screen.
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'lighter';
    life?.paintLights?.(g);
    g.globalCompositeOperation = 'source-over';
    prune();
  }

  function setLights(value, duration) {
    fadeFrom = shown;
    fadeStart = performance.now();
    fadeLength = duration;
    lights = value;
  }
  window.addEventListener('rennes:light', event => setLights(event.detail.lights, event.detail.duration));

  // A copy of the lights on screen, for the postcard.
  render.snapshot = () => {
    if (shown <= 0 || !layer.width) return null;
    const canvas = document.createElement('canvas');
    canvas.width = layer.width;
    canvas.height = layer.height;
    canvas.getContext('2d').drawImage(layer, 0, 0);
    return {canvas, strength: shown};
  };
  return render;
};
