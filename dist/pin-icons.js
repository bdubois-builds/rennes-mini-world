(() => {
  'use strict';

  // Icon geometry is centred on the head of the pin, in CSS pixels.
  const types = {
    landmark: {
      ink:'#733c2e',
      path:'M-5.2-1.7 0-4.8l5.2 3.1ZM-4 3.3V-.4M0 3.3V-.4M4 3.3V-.4M-5.1 4.6H5.1'
    },
    park: {
      ink:'#31583b',
      path:'M-4.4 2.8c-1.6-3.7.6-6.7 8.7-7.2.1 5-2 9.1-6.7 7.7M-4.2 4.6.9-.5'
    },
    water: {
      ink:'#26566a',
      path:'M-5.2-2.1q1.3 1.5 2.6 0t2.6 0 2.6 0 2.6 0M-5.2 1.6q1.3 1.5 2.6 0t2.6 0 2.6 0 2.6 0'
    },
    stadium: {
      ink:'#87432b',
      path:'M-5.4-3.4H5.4v6.8H-5.4ZM0-3.3v6.6M-5.1-1h1.4v2h-1.4M5.1-1H3.7v2h1.4'
    },
    bar: {
      ink:'#8a4a22',
      path:'M-4.2-3.6H2V2.4a1.6 1.6 0 0 1-1.6 1.6H-2.6A1.6 1.6 0 0 1-4.2 2.4ZM2-1.9H3.4A1.3 1.3 0 0 1 4.7-.6V.5A1.3 1.3 0 0 1 3.4 1.8H2M-4.2-1.3H2'
    },
    school: {
      ink:'#5a4762',
      path:'m-5.4-1.6 5.4-2.7 5.4 2.7L0 1.1ZM-3.2.9v2Q0 5 3.2 2.9v-2'
    }
  };
  for (const type of Object.values(types)) type.icon = new Path2D(type.path);

  const categories = new Map([
    ['Parc des Gayeulles','park'], ['Parc du Thabor','park'],
    ['La Vilaine','water'], ['Canal d’Ille-et-Rance','water'], ['L’Ille','water'],
    ['Roazhon Park','stadium'], ['Collège les Gayeulles','school']
  ]);
  function category(place) {
    const known = categories.get(place?.name);
    if (known) return types[known];
    const description = place?.desc || '';
    if (/parc|jardin/i.test(description)) return types.park;
    if (/eau|rivière|canal/i.test(description)) return types.water;
    if (/sport|stade/i.test(description)) return types.stadium;
    if (/\b(bar|café|bistrot|pub)\b/i.test(description)) return types.bar;
    if (/école|lycée|collège/i.test(description)) return types.school;
    return types.landmark;
  }
  const pin = new Path2D('M0 0C-1.8-2.4-9.4-6.1-9.4-12A9.4 9.4 0 1 1 9.4-12C9.4-6.1 1.8-2.4 0 0Z');
  const small = new Path2D('M0 0C-1.5-2.4-6.7-6-6.7-10.4A6.7 6.7 0 1 1 6.7-10.4C6.7-6 1.5-2.4 0 0Z');

  function draw(ctx, place, x, y, zoom, hover = false) {
    const type = category(place);
    const detailed = zoom >= .19 || hover;
    const shape = detailed ? pin : small;
    ctx.save();
    ctx.translate(x,y);
    if (hover) ctx.scale(1.12,1.12);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(26,39,32,.38)';
    ctx.shadowOffsetY = 1;
    ctx.shadowBlur = 2;
    ctx.fillStyle = hover ? '#fffdf5' : '#fff8e7';
    ctx.fill(shape);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = type.ink;
    ctx.lineWidth = hover ? 1.7 : 1.3;
    ctx.stroke(shape);
    ctx.translate(0,detailed ? -12 : -10.4);
    if (detailed) {
      ctx.lineWidth = 1.45;
      ctx.stroke(type.icon);
    } else {
      ctx.fillStyle = type.ink;
      ctx.beginPath();
      ctx.arc(0,0,2.2,0,2*Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  window.RennesPin = {draw};
})();
