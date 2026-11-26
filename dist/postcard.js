(() => {
  'use strict';

  const bar = document.getElementById('top');
  if (!bar || document.getElementById('postcardBtn')) return;

  const camera = document.createElement('button');
  camera.id = 'postcardBtn';
  camera.className = 'action';
  camera.type = 'button';
  camera.title = 'Créer une carte postale de cette vue';
  camera.setAttribute('aria-label', camera.title);
  camera.setAttribute('aria-haspopup', 'dialog');
  camera.setAttribute('aria-controls', 'postcard-dialog');
  camera.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8a1.5 1.5 0 0 1 1.5-1.5h3L9 4h6l1.5 2.5h3A1.5 1.5 0 0 1 21 8v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18Z"/><circle cx="12" cy="12.8" r="3.7"/></svg><span>Carte postale</span>';
  bar.append(camera);

  const dialog = document.createElement('dialog');
  dialog.id = 'postcard-dialog';
  dialog.setAttribute('aria-labelledby', 'postcard-title');
  dialog.innerHTML = `
    <header class="pc-header">
      <h2 id="postcard-title">Votre carte postale</h2>
      <button type="button" class="pc-close" aria-label="Revenir à la carte" autofocus>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12m0-12L6 18"/></svg>
      </button>
    </header>
    <div class="pc-stage"><img class="pc-image" hidden alt=""></div>
    <div class="pc-status" role="status" aria-live="polite"></div>
    <footer class="pc-footer">
      <span class="pc-size"></span>
      <div class="pc-actions">
        <button type="button" class="pc-share" hidden>Partager…</button>
        <a class="pc-save" target="_blank" rel="noopener" download hidden>Enregistrer le PNG</a>
        <button type="button" class="pc-retry" hidden>Réessayer</button>
      </div>
    </footer>`;
  document.body.append(dialog);

  const get = selector => dialog.querySelector(selector);
  const image = get('.pc-image');
  const status = get('.pc-status');
  const dimensions = get('.pc-size');
  const save = get('.pc-save');
  const share = get('.pc-share');
  const retry = get('.pc-retry');
  let serial = 0;
  let objectUrl = null;
  let file = null;

  function clearCapture() {
    image.hidden = true;
    image.removeAttribute('src');
    save.hidden = share.hidden = retry.hidden = true;
    save.removeAttribute('href');
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    file = null;
    dimensions.textContent = '';
  }

  // The ermine and franking lines are drawn in ink at the export resolution.
  function printMark(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#9d5037';
    ctx.fillStyle = '#9d5037';
    ctx.lineWidth = 1.7;
    for (let row = 0; row < 3; row++) {
      const base = 55 + row * 10;
      ctx.beginPath();
      ctx.moveTo(0, base);
      ctx.bezierCurveTo(19, base - 11, 29, base + 10, 47, base);
      ctx.bezierCurveTo(65, base - 11, 78, base + 10, 95, base);
      ctx.stroke();
    }
    ctx.translate(108, 48);
    ctx.rotate(-0.10);
    ctx.beginPath();
    ctx.arc(0, 0, 43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 37, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill(new Path2D('M0 -11 Q-8 -18 -2 -24 Q2 -20 0 -11Z M-2 -7 Q-14 -5 -15 -12 Q-8 -16 -2 -7Z M3 -7 Q7 -16 15 -13 Q13 -5 3 -7Z M0 -5 Q4 9 14 15 L6 15 L6 20 L0 16 L-6 21 L-6 15 L-14 16 Q-4 8 0 -5Z'));
    ctx.restore();
  }

  function printPostcard(source, title) {
    if (!source?.width || !source.height) throw new Error('empty capture');
    const width = 1200;
    const inset = 34;
    const artWidth = width - inset * 2;
    const sourceRatio = source.width / source.height;
    const artHeight = Math.round(artWidth / Math.max(0.46, Math.min(3, sourceRatio)));
    const height = inset + artHeight + 195;
    const layoutScale = Math.min(1.6, 2460 / Math.max(width, height));
    const result = document.createElement('canvas');
    result.width = Math.round(width * layoutScale);
    result.height = Math.round(height * layoutScale);
    const ctx = result.getContext('2d', {alpha: false});
    if (!ctx) throw new Error('canvas unavailable');
    ctx.scale(result.width / width, result.height / height);
    ctx.fillStyle = '#f8f2df';
    ctx.fillRect(0, 0, width, height);

    // Preserve the full composition even on unusually wide or narrow screens.
    const fit = Math.min(artWidth / source.width, artHeight / source.height);
    const w = source.width * fit;
    const h = source.height * fit;
    const x = (width - w) / 2;
    const y = inset + (artHeight - h) / 2;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, x, y, w, h);
    ctx.strokeStyle = 'rgba(54,58,39,.27)';
    ctx.strokeRect(x, y, w, h);

    const edge = inset + artHeight;
    const left = inset + 6;
    const titleWidth = width - inset - 210 - left;
    ctx.fillStyle = '#7c452e';
    ctx.font = '600 19px system-ui, sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2.6px';
    ctx.fillText(title === 'Rennes' ? 'BRETAGNE  ·  FRANCE' : 'RENNES  ·  BRETAGNE', left, edge + 46);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    let typeSize = 61;
    ctx.font = typeSize + 'px Georgia, serif';
    while (typeSize > 24 && ctx.measureText(title).width > titleWidth) {
      typeSize -= 1;
      ctx.font = typeSize + 'px Georgia, serif';
    }
    let caption = title;
    while (caption.length > 1 && ctx.measureText(caption).width > titleWidth) {
      caption = caption.slice(0, -2).trimEnd() + '…';
    }
    ctx.fillStyle = '#204638';
    ctx.fillText(caption, left - 1, edge + 117);
    printMark(ctx, width - inset - 160, edge + 28);
    ctx.fillStyle = '#c2b79b';
    ctx.fillRect(left, edge + 141, width - left * 2, 1);
    ctx.fillStyle = '#4b5b49';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText('Mini World', left, edge + 172);
    ctx.textAlign = 'right';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('© IGN · Cadastre Etalab · Licence Ouverte 2.0', width - left, edge + 172);
    return result;
  }

  async function capture() {
    const id = ++serial;
    clearCapture();
    dialog.dataset.busy = 'true';
    status.textContent = 'Préparation de l’image…';
    try {
      const {canvas, title} = await window.RennesView.snapshot();
      if (id !== serial) return;
      const label = String(title || '').trim() || 'Rennes';
      const output = printPostcard(canvas, label);
      const blob = await new Promise((resolve, reject) => {
        output.toBlob(value => value ? resolve(value) : reject(new Error('PNG unavailable')), 'image/png');
      });
      if (id !== serial) return;
      const slug = label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const name = 'carte-postale-' + (slug || 'rennes') + '.png';
      objectUrl = URL.createObjectURL(blob);
      image.src = objectUrl;
      image.alt = 'Carte postale illustrée de ' + label + ', dans le cadrage choisi.';
      await image.decode();
      if (id !== serial) return;
      image.hidden = false;
      save.href = objectUrl;
      save.download = name;
      save.hidden = false;
      dimensions.textContent = output.width + ' × ' + output.height + ' px';
      status.textContent = '';
      if (typeof File === 'function' && navigator.canShare && navigator.share) {
        try {
          file = new File([blob], name, {type: 'image/png'});
          share.hidden = !navigator.canShare({files: [file]});
        } catch {
          file = null;
        }
      }
    } catch {
      if (id !== serial) return;
      clearCapture();
      status.textContent = 'La vue n’a pas pu être capturée. Vous pouvez réessayer dès que la carte est chargée.';
      retry.hidden = false;
    } finally {
      if (id === serial) delete dialog.dataset.busy;
    }
  }

  camera.addEventListener('click', () => {
    if (dialog.open) return;
    dialog.showModal();
    capture();
  });
  get('.pc-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  // Keep map keyboard shortcuts local to the map. Native Escape still closes the dialog.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => {
    serial++;
    clearCapture();
    camera.focus({preventScroll: true});
  });
  retry.addEventListener('click', capture);
  share.addEventListener('click', async () => {
    if (!file) return;
    const id = serial;
    share.disabled = true;
    try {
      await navigator.share({files: [file]});
    } catch (error) {
      if (id === serial && error.name !== 'AbortError') {
        status.textContent = 'Le partage direct est indisponible. Vous pouvez enregistrer le PNG.';
      }
    } finally {
      share.disabled = false;
    }
  });
})();
