// The paths are sampled from the French IGN road and river networks in map pixels.
window.installRennesLife = function ({canvas, camera, view, fly, reducedMotion}) {
  const ctx = canvas.getContext('2d');
  const panel = document.getElementById('lifePanel');
  const menu = document.getElementById('lifeBtn');
  const choices = [...panel.querySelectorAll('input')];
  let running = !reducedMotion, seconds = 0, last = null, lastPaint = -1;
  let plane = null, nextFlight = 2.2, flightNumber = 0, focus = null;
  const tracks = window.rennesTrajets.map((track, i) => {
    const distances = [0];
    for (let j = 1; j < track.points.length; j++) {
      const a = track.points[j-1], b = track.points[j];
      distances.push(distances[j-1] + Math.hypot(b[0]-a[0], b[1]-a[1]));
    }
    const length = distances.at(-1);
    const speed = track.kind === 'boat' ? 7 + i%3 : 26 + i%12;
    const duration = length/speed, cycle = duration + (track.kind === 'boat' ? 9 : 6);
    return {...track, i, distances, length, speed, duration, cycle, offset: ((i+1)*0.61803398875%1)*cycle};
  });
  function enabled(kind) {return choices.some(c => c.value === kind && c.checked);}
  function position(t) {
    const age = (seconds + t.offset) % t.cycle;
    if (age >= t.duration) return null;
    const s = age*t.speed;
    let lo = 1, hi = t.points.length-1;
    while (lo<hi) { const mid=(lo+hi)>>1; if (t.distances[mid]<s) lo=mid+1; else hi=mid; }
    const a=t.points[lo-1], b=t.points[lo], mix=(s-t.distances[lo-1])/Math.max(1,t.distances[lo]-t.distances[lo-1]);
    return {x:a[0]+(b[0]-a[0])*mix,y:a[1]+(b[1]-a[1])*mix,angle:Math.atan2(b[1]-a[1],b[0]-a[0]),alpha:Math.min(1,age/.8,(t.duration-age)/.8)};
  }
  function polygon(points, fill) {
    ctx.fillStyle=fill;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
  }
  function box(x,y,w,h,r,color) {ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
  const colors=['#ad4b37','#e6ddc9','#55798b','#839276','#d5ad60','#e5e1cd'];
  function drawCar(i) {
    box(-10,-3.5,22,8.5,3,'#443d35aa');
    box(-11,-5,21,9,3,colors[i%colors.length]);box(-5,-4.4,11,7.6,2,'#45585a');
    box(-3.4,-4,5.3,6.8,1,colors[i%colors.length]);
    box(8.3,-3.8,1.5,2,.4,'#fff2bf');box(8.3,1,1.5,2,.4,'#fff2bf');
  }
  function drawBoat(i) {
    const length=i%3===0?1.2:1;ctx.scale(length,length);
    for(let j=0;j<3;j++){
      const aft=19+j*8+(seconds*4%7);ctx.strokeStyle='rgba(220,245,228,'+(.40-j*.10)+')';
      ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(-aft-7,-6-j*2);ctx.lineTo(-aft,-3-j*1.2);ctx.moveTo(-aft-7,6+j*2);ctx.lineTo(-aft,3+j*1.2);ctx.stroke();
    }
    polygon([[-16,-5],[5,-6],[17,-1],[18,0],[6,6],[-15,5]],'#483e34');
    polygon([[-15,-4],[5,-5],[15,0],[5,5],[-15,4]],'#f3dfbd');
    box(-12,-3.2,9,6,1,'#ab7750');box(-2,-4,9,7.6,1.3,'#576e73');box(-1,-3,6,5.5,1,'#e6e1ce');
  }
  function startFlight(v) {
    const width=v.width/camera.z, height=v.height/camera.z;
    const flip=(flightNumber++%2)?-1:1;
    plane={x:camera.x-flip*width*.57,y:camera.y-height*.24,dx:flip*width*1.15,dy:height*.40,start:seconds,duration:24,flip};
    nextFlight=seconds+61;
  }
  function drawPlane(v) {
    if (!plane && seconds>=nextFlight) startFlight(v);
    if (!plane) return;
    const t=(seconds-plane.start)/plane.duration;
    if(t>1){plane=null;return;}
    const x=(plane.x+t*plane.dx-camera.x)*camera.z+v.width/2, y=(plane.y+t*plane.dy-camera.y)*camera.z+v.height/2;
    const size=Math.max(.33,Math.min(1.3,camera.z*1.6));
    const silhouette=[[-20,-2],[-13,-3],[-15,-8],[-13,-9],[-7,-3],[0,-3],[-5,-16],[-2,-18],[7,-3],[15,-2],[21,0],[17,2],[7,3],[-2,17],[-5,16],[0,3],[-8,3],[-14,8],[-16,7],[-13,2]];
    ctx.save();ctx.translate(x+7*size,y+13*size);ctx.rotate(Math.atan2(plane.dy,plane.dx));ctx.scale(size,size);polygon(silhouette,'#26352c45');ctx.restore();
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(plane.dy,plane.dx));ctx.scale(size,size);polygon(silhouette,'#584d43');
    ctx.scale(.94,.89);polygon(silhouette,'#f7edd4');polygon([[-16,-2],[-7,-2],[-10,1],[-16,1]],'#ad503d');box(10,-1.5,5,3,1,'#5e7c83');ctx.restore();
  }
  function render(time) {
    const v=view();if (!v.width || !v.height || !camera.z) return;
    if(last!==null && running && !document.hidden)seconds+=Math.min(.12,(time-last)/1000);
    last=time;
    const key=[camera.x,camera.y,camera.z,v.width,v.height,v.dpr,running,...choices.map(c=>c.checked)].join('/');
    if(key===render.key && (!running || time-lastPaint<34))return;
    render.key=key;lastPaint=time;
    if(canvas.width!==Math.round(v.width*v.dpr)||canvas.height!==Math.round(v.height*v.dpr)){canvas.width=Math.round(v.width*v.dpr);canvas.height=Math.round(v.height*v.dpr);}
    ctx.setTransform(v.dpr,0,0,v.dpr,0,0);ctx.clearRect(0,0,v.width,v.height);
    if(camera.z>.07)for(const t of tracks){
      if(!enabled(t.kind))continue;const p=position(t);if(!p)continue;
      const x=(p.x-camera.x)*camera.z+v.width/2,y=(p.y-camera.y)*camera.z+v.height/2;
      if(x< -70||x>v.width+70||y< -70||y>v.height+70)continue;
      ctx.save();ctx.translate(x,y);ctx.rotate(p.angle);ctx.scale(camera.z,camera.z);ctx.globalAlpha=p.alpha*Math.min(1,(camera.z-.07)*10);
      if(t.kind==='car')drawCar(t.i);else drawBoat(t.i);ctx.restore();
    }
    if(enabled('plane'))drawPlane(v);
  }
  function setRunning(on){running=on;last=null;const b=panel.querySelector('[data-play]');b.textContent=on?'Mettre en pause':'Animer la carte';b.setAttribute('aria-pressed',String(on));render.key='';}
  setRunning(running);
  menu.onclick=()=>{panel.hidden=!panel.hidden;menu.setAttribute('aria-expanded',String(!panel.hidden));};
  function close(){panel.hidden=true;menu.setAttribute('aria-expanded','false');}
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!menu.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();menu.focus();}});
  panel.querySelector('[data-play]').onclick=()=>setRunning(!running);
  for(const b of panel.querySelectorAll('[data-find]'))b.onclick=()=>{
    const kind=b.dataset.find;choices.find(c=>c.value===kind).checked=true;setRunning(true);close();
    if(kind==='plane'){startFlight(view());plane.start=seconds-5;return;}
    const options=tracks.filter(t=>t.kind===kind);
    const nearest=options.sort((a,b)=>{
      const dist=t=>Math.hypot(t.points[0][0]-camera.x,t.points[0][1]-camera.y);
      return dist(a)-dist(b);
    });const target=nearest.find(t=>t.i!==focus)||nearest[0];if(!target)return;
    focus=target.i;target.offset=(target.cycle-(seconds%target.cycle)+target.duration*.34)%target.cycle;const p=position(target);fly(p.x,p.y,1.08,850);
  };
  return render;
};
