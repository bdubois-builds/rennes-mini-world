/* #vue=x,y,z stores coordinates in native mosaic pixels and CSS pixels per
   native pixel. This preserves the focal point and magnification across screens. */
(() => {
  'use strict';
  const bookmarkKey = 'rennes-mini-world:repere:1';
  const icons = {
    map: 'M3 5.5 9 3l6 2.5L21 3v15.5L15 21l-6-2.5L3 21V5.5ZM9 3v15.5M15 5.5V21',
    fold: 'm6 14 6-6 6 6',
    pin: 'M17 10c0 4-5 9-5 9s-5-5-5-9a5 5 0 1 1 10 0ZM12 8.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z',
    back: 'M5 9h9a5 5 0 0 1 0 10h-2M9 5 5 9l4 4',
    share: 'M12 15V3m-4 4 4-4 4 4M6 12H4v8h16v-8h-2'
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function icon(key) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', icons[key]);
    svg.append(path);
    return svg;
  }
  function button(key, title, visible) {
    const btn = el('button', 'loc-btn');
    btn.type = 'button';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.append(icon(key), el('span', '', visible));
    return btn;
  }

  window.installRennesLocator = function ({meta, getView, move}) {
    const {W, H, bg} = meta;
    // Include the unpainted surroundings in the same coordinates as the large canvas.
    const left = Math.min(0, bg.x), top = Math.min(0, bg.y);
    const width = Math.max(W, bg.x + bg.w) - left;
    const height = Math.max(H, bg.y + bg.h) - top;
    const smallScreen = window.matchMedia('(max-width: 700px), (max-height: 500px)');
    let open = !smallScreen.matches, touchedToggle = false, overviewReady = false;
    let bookmark = null, previousRectangle = '', statusTimer = 0;
    const wrapper = el('aside', 'loc');
    wrapper.setAttribute('aria-label', 'Mini-carte et repère');
    const toggle = button('map', 'Afficher ou replier la mini-carte', 'Mini-carte');
    toggle.classList.add('loc-toggle');
    toggle.setAttribute('aria-controls', 'locator-body');
    toggle.append(icon('fold'));
    const body = el('div', 'loc-body');
    body.id = 'locator-body';
    const preview = el('div', 'loc-preview');
    preview.tabIndex = 0;
    preview.setAttribute('role', 'group');
    preview.setAttribute('aria-label', 'Naviguer dans la mini-carte');
    preview.setAttribute('aria-describedby', 'locator-keys');
    preview.style.aspectRatio = width + '/' + height;
    const keys = el('span', 'loc-visually-hidden', 'Touchez un point pour y aller. Au clavier, déplacez le centre avec les flèches. La touche Début ramène à la mairie.');
    keys.id = 'locator-keys';
    const frame = el('span', 'loc-frame');
    frame.setAttribute('aria-hidden', 'true');
    const center = el('span', 'loc-center');
    center.setAttribute('aria-hidden', 'true');
    preview.append(keys, frame, center);
    const actions = el('div', 'loc-actions');
    const save = button('pin', 'Épingler la vue actuelle sur cet appareil', 'Épingler');
    const recall = button('back', 'Revenir au repère enregistré', 'Repère');
    const share = button('share', 'Copier le lien de cette vue', 'Copier le lien');
    actions.append(save, recall, share);
    const feedback = el('div', 'loc-feedback');
    feedback.setAttribute('role', 'status');
    const manualLink = el('input', 'loc-link');
    manualLink.readOnly = true;
    manualLink.hidden = true;
    manualLink.setAttribute('aria-label', 'Lien de la vue à copier');
    body.append(preview, actions, feedback, manualLink);
    wrapper.append(toggle, body);
    document.body.append(wrapper);

    function isView(v) {
      return v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)
        && v.z > 0 && v.z <= 2.5 && v.x >= left && v.x <= left + width
        && v.y >= top && v.y <= top + height;
    }
    function parseHash(hash) {
      const pattern = /^#vue=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/;
      const [position, ...options] = String(hash).split('&');
      const match = pattern.exec(position);
      if (!match) return null;
      const v = {x: Number(match[1]), y: Number(match[2]), z: Number(match[3]), light: new URLSearchParams(options.join('&')).get('lumiere')};
      return isView(v) ? v : null;
    }
    function encodeView({x, y, z, light}) {
      const position = '#vue=' + [x.toFixed(2), y.toFixed(2), z.toFixed(8)].join(',');
      return light ? position + '&lumiere=' + encodeURIComponent(light) : position;
    }
    function goToView(v, instant) {
      if (v.light) window.RennesLight?.setMode(v.light, {persist:false});
      move(v.x, v.y, v.z, instant);
    }
    function restore() {
      const target = parseHash(location.hash);
      if (!target) return false;
      goToView(target, true);
      return true;
    }
    // The rest of the viewer owns named destinations (including #roazhon-park).
    // Remember the pre-share camera on an existing history entry so Back restores it.
    window.addEventListener('hashchange', () => {
      if (restore()) return;
      const prior = history.state && history.state.rennesPriorView;
      if (isView(prior)) goToView(prior, true);
    });
    function notice(message) {
      clearTimeout(statusTimer);
      feedback.textContent = message;
      statusTimer = setTimeout(() => { feedback.textContent = ''; }, 4000);
    }
    function updateBookmark() {
      recall.hidden = !bookmark;
      save.classList.toggle('loc-icon-only', !!bookmark);
      const title = bookmark ? 'Remplacer le repère par la vue actuelle' : 'Épingler la vue actuelle sur cet appareil';
      save.title = title;
      save.setAttribute('aria-label', title);
    }
    try { bookmark = parseHash(localStorage.getItem(bookmarkKey) || ''); } catch {}
    updateBookmark();
    save.addEventListener('click', () => {
      const point = getView();
      bookmark = {x: point.x, y: point.y, z: point.z, light:window.RennesLight?.getMode()};
      let message = 'Repère enregistré sur cet appareil.';
      try { localStorage.setItem(bookmarkKey, encodeView(bookmark)); }
      catch { message = 'Repère enregistré pour cette visite.'; }
      updateBookmark();
      notice(message);
    });
    recall.addEventListener('click', () => {
      if (bookmark) goToView(bookmark, false);
    });
    share.addEventListener('click', async () => {
      const view = {...getView(), light:window.RennesLight?.getMode()};
      const target = new URL(location.href);
      target.hash = encodeView(view);
      manualLink.hidden = true;
      // File URLs can be opened locally but are not portable between computers.
      const local = target.protocol === 'file:';
      const link = local ? target.hash : target.href;
      if (!local && location.hash !== target.hash) {
        try {
          const state = { ...history.state, rennesPriorView: { x: view.x, y: view.y, z: view.z, light: view.light }};
          history.replaceState(state, '', location.href);
          history.pushState(null, '', target.href);
        } catch {}
      }
      try {
        await navigator.clipboard.writeText(link);
        notice(local ? 'Position copiée.' : 'Lien de cette vue copié.');
      } catch {
        manualLink.value = link;
        manualLink.hidden = false;
        manualLink.focus();
        manualLink.select();
        notice('Copiez la sélection.');
      }
    });

    function addPreviewImage(src, x, y, w, h) {
      const img = el('img', 'loc-image');
      img.alt = '';
      img.draggable = false;
      img.style.left = (x - left) / width * 100 + '%';
      img.style.top = (y - top) / height * 100 + '%';
      img.style.width = w / width * 100 + '%';
      img.style.height = h / height * 100 + '%';
      img.src = src;
      preview.insertBefore(img, frame);
    }
    function createPreview() {
      if (overviewReady) return;
      overviewReady = true;
      addPreviewImage('bg.webp', bg.x, bg.y, bg.w, bg.h);
      const level = meta.levels.length - 1;
      const scale = 2 ** level, span = meta.tile * scale;
      for (const entry of meta.levels[level].tiles) {
        const [tx, ty] = entry.split('_').map(Number);
        const x = tx * span, y = ty * span;
        const w = Math.ceil(Math.min(span, W - x) / scale) * scale;
        const h = Math.ceil(Math.min(span, H - y) / scale) * scale;
        addPreviewImage('t/' + level + '/' + entry + '.webp', x, y, w, h);
      }
    }
    const unit = n => Math.max(0, Math.min(1, n));
    const pct = n => (n * 100).toFixed(3) + '%';
    function render() {
      if (!open) return;
      const v = getView();
      if (!Number.isFinite(v.z) || v.z <= 0 || !v.width || !v.height) return;
      const x = (v.x - left) / width, y = (v.y - top) / height;
      const dx = v.width / (2 * v.z * width), dy = v.height / (2 * v.z * height);
      const x0 = unit(x - dx), y0 = unit(y - dy);
      const r = [pct(x0), pct(y0), pct(unit(x + dx) - x0), pct(unit(y + dy) - y0), pct(x), pct(y)];
      const key = r.join(' ');
      if (key === previousRectangle) return;
      previousRectangle = key;
      [frame.style.left, frame.style.top, frame.style.width, frame.style.height, center.style.left, center.style.top] = r;
    }
    function syncToggle() {
      toggle.setAttribute('aria-expanded', String(open));
      body.hidden = !open;
      if (open) { createPreview(); render(); }
      else manualLink.hidden = true;
    }
    toggle.addEventListener('click', () => { touchedToggle = true; open = !open; syncToggle(); });
    smallScreen.addEventListener('change', () => {
      if (!touchedToggle) { open = !smallScreen.matches; syncToggle(); }
    });
    function recenter(e) {
      const bounds = preview.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = left + unit((e.clientX - bounds.left) / bounds.width) * width;
      const y = top + unit((e.clientY - bounds.top) / bounds.height) * height;
      move(x, y, getView().z, true);
    }
    let activePointer = null;
    preview.addEventListener('pointerdown', e => {
      if (e.button !== 0 || activePointer !== null) return;
      activePointer = e.pointerId;
      preview.setPointerCapture(e.pointerId);
      recenter(e);
    });
    preview.addEventListener('pointermove', e => {
      if (activePointer === e.pointerId) recenter(e);
    });
    const release = e => { if (activePointer === e.pointerId) activePointer = null; };
    preview.addEventListener('lostpointercapture', release);
    preview.addEventListener('pointercancel', release);
    preview.addEventListener('pointerup', release);
    preview.addEventListener('keydown', e => {
      const v = getView();
      const step = e.shiftKey ? 0.1 : 0.025;
      let x = v.x, y = v.y;
      switch (e.key) {
        case 'ArrowLeft': x -= width * step; break;
        case 'ArrowRight': x += width * step; break;
        case 'ArrowUp': y -= height * step; break;
        case 'ArrowDown': y += height * step; break;
        case 'Home': x = meta.center.x; y = meta.center.y; break;
        default: return;
      }
      e.preventDefault(); e.stopPropagation();
      move(x, y, v.z, true);
    });
    syncToggle();
    return { render, restore };
  };
})();
