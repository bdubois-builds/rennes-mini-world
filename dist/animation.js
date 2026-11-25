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
  // A 45° orthographic model must change its visible faces when it turns.
  // Select the baked heading in the ground plane before applying camera zoom.
  const headings=48, cell=160, columns=8, categories={car:[],boat:[],plane:[]};
  for(const descriptor of window.rennesModeles){
    const model={...descriptor,image:new Image(),shadow:null,ready:false};
    categories[model.kind].push(model);
    model.image.onload=()=>{
      if(model.kind==='plane'){
        const shadow=document.createElement('canvas');
        shadow.width=model.image.naturalWidth;shadow.height=model.image.naturalHeight;
        const mask=shadow.getContext('2d');
        mask.drawImage(model.image,0,0);mask.globalCompositeOperation='source-in';
        mask.fillStyle='#3e403a';mask.fillRect(0,0,shadow.width,shadow.height);
        model.shadow=shadow;
      }
      model.ready=true;render.key='';
    };
    model.image.src='vehicules/'+model.name+'.webp';
  }
  function sprite(model,angle,unit,shadow=false){
    if(!model.ready)return;
    const yaw=Math.atan2(Math.sin(angle)*Math.SQRT2,Math.cos(angle));
    const index=(Math.round(yaw*headings/(Math.PI*2))+headings)%headings;
    const snapped=index*Math.PI*2/headings;
    const snappedScreen=Math.atan2(Math.sin(snapped)*Math.SQRT1_2,Math.cos(snapped));
    const side=model.span*unit;
    ctx.save();ctx.rotate(angle-snappedScreen);
    ctx.drawImage(shadow?model.shadow:model.image,index%columns*cell,Math.floor(index/columns)*cell,cell,cell,-side*.50,-side*.54,side,side);
    ctx.restore();
  }
  function wake(model,angle,unit,i){
    ctx.save();ctx.rotate(angle);ctx.scale(unit,unit);
    const stern=model.name==='peniche'?5.8:model.name==='canot'?2.8:3.8;
    const width=model.name==='peniche'?1.05:.80;
    const wave=(seconds*.42+i*.19)%1;
    for(const side of [-1,1]){
      for(let j=0;j<5;j++){
        const u=(j+wave)/5, dist=stern+u*6, w=width+u*2.2;
        ctx.beginPath();ctx.moveTo(-dist,side*w);
        ctx.quadraticCurveTo(-dist-.4,side*(w+.14),-dist-.75,side*(w+.35));
        ctx.strokeStyle='rgba(229,245,222,'+(.47*(1-u))+')';
        ctx.lineWidth=.13+.10*(1-u);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawSurface(t,angle){
    const models=categories[t.kind], model=models[t.i%models.length], unit=5;
    if(!model.ready)return;
    ctx.save();ctx.translate(.44*unit,.36*unit);ctx.rotate(angle);
    ctx.fillStyle=t.kind==='boat'?'rgba(20,49,47,.30)':'rgba(41,37,30,.33)';
    ctx.beginPath();ctx.ellipse(0,0,model.span*unit*.32,model.span*unit*.12,0,0,Math.PI*2);ctx.fill();ctx.restore();
    if(t.kind==='boat')wake(model,angle,unit,t.i);
    sprite(model,angle,unit);
  }
  function startFlight(v) {
    const width=v.width/camera.z, height=v.height/camera.z;
    const flip=(flightNumber++%2)?-1:1;
    plane={x:camera.x-flip*width*.57,y:camera.y-height*.24,dx:flip*width*1.15,dy:height*.40,start:seconds,duration:26,flip,variant:(flightNumber-1)%categories.plane.length};
    nextFlight=seconds+61;
  }
  function drawPlane(v) {
    if (!plane && seconds>=nextFlight) startFlight(v);
    if (!plane) return;
    const t=(seconds-plane.start)/plane.duration;
    if(t>1){plane=null;return;}
    const x=(plane.x+t*plane.dx-camera.x)*camera.z+v.width/2, y=(plane.y+t*plane.dy-camera.y)*camera.z+v.height/2;
    const model=categories.plane[plane.variant];if(!model.ready)return;
    const unit=Math.max(1.65,Math.min(8,camera.z*6.3));
    const angle=Math.atan2(plane.dy,plane.dx);
    ctx.save();ctx.translate(x+unit*3.1,y+unit*4.5);ctx.globalAlpha=.19;
    sprite(model,angle,unit*.91,true);ctx.restore();
    ctx.save();ctx.translate(x,y);sprite(model,angle,unit);ctx.restore();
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
      ctx.save();ctx.translate(x,y);ctx.scale(camera.z,camera.z);ctx.globalAlpha=p.alpha*Math.min(1,(camera.z-.07)*10);
      drawSurface(t,p.angle);ctx.restore();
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
    focus=target.i;target.offset=(target.cycle-(seconds%target.cycle)+target.duration*.34)%target.cycle;const p=position(target);fly(p.x,p.y,kind==='car'?2.25:1.85,850);
  };
  return render;
};
