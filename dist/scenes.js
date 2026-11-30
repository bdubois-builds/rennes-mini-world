function installScenes({go, camera, view}) {
  const routes = {a:'JFK VU PON ANF STA REP CDG GAR JCA GCL HFR ITA TRI BLO POT'.split(' '), b:'SJG LCO CLE MAB COL GAR SGE STA JFE GCH LGA IJC BUN ATA CVI'.split(' ')};
  const scenes = {
    metro:['Métro souterrain','Plan des lignes · circulation illustrée',null],
    market:['Marché des Lices','Samedi matin · scène illustrée',[24285,22335]],
    stadium:['Soir de match','Roazhon Park · scène illustrée',[15113,27210]],
    march:['Le cortège','République · manifestation imaginaire',metroStations.REP.slice(1)]
  };
  const panel=document.querySelector('#lifePanel'), layer=document.createElement('canvas');
  layer.id='sceneLayer'; layer.setAttribute('aria-hidden','true');
  document.querySelector('#lifeCanvas').after(layer);
  const g=layer.getContext('2d'), menu=document.createElement('div');
  menu.className='sceneMenu'; panel.prepend(menu);
  const card=document.createElement('section'); card.id='sceneCard'; card.hidden=true;
  card.innerHTML='<button class="leave" aria-label="Quitter la scène">×</button><small></small><strong></strong><div class="station"><label>Station <select></select></label><output aria-live="polite"></output></div>';
  document.body.append(card);
  const station=card.querySelector('select'), output=card.querySelector('output');
  for(const [code,[name]] of Object.entries(metroStations).sort((a,b)=>a[1][0].localeCompare(b[1][0],'fr')))station.add(new Option(name,code));
  station.value='STA';
  let active='', timer, request, clock=0, last=0, predictions=[];
  function leave(){
    active=''; card.hidden=true; layer.hidden=true; clearInterval(timer); request?.abort();
    document.getElementById('lifeBtn').focus();
  }
  card.querySelector('.leave').onclick=leave;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)leave()});
  async function passages(){
    predictions=[]; request?.abort(); const controller=new AbortController(); request=controller;
    output.textContent='Consultation de STAR…';
    const now=new Date(), name=metroStations[station.value][0].replaceAll("'","''");
    const params=new URLSearchParams({where:"nomarret='"+name+"' AND depart >= date'"+now.toISOString()+"'",order_by:'depart',limit:'12'});
    const timeout=setTimeout(()=>controller.abort(),10000);
    try{
      const response=await fetch('https://data.explore.star.fr/api/explore/v2.1/catalog/datasets/tco-metro-circulation-passages-tr/records?'+params,{signal:controller.signal});
      if(!response.ok)throw Error();
      const {results}=await response.json(), seen=new Set(), lines=[];
      for(const r of results){
        const k=r.nomcourtligne+r.destination, mins=Math.ceil((Date.parse(r.depart)-Date.now())/60000);
        if(seen.has(k)||!Number.isFinite(mins)||mins<0)continue;
        seen.add(k); lines.push(r.nomcourtligne.toUpperCase()+' · '+r.destination+' · '+(mins?mins+' min':'imminent')+(r.precision?.includes('Temps réel')?' · direct':' · prévu'));
      }
      if(request===controller) predictions=results.filter(r=>r.precision?.includes('Temps réel')).map(r=>({line:r.nomcourtligne,sens:r.sens,depart:Date.parse(r.depart)}));
      if(request===controller)output.textContent=lines.length?'Passages STAR · '+now.toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'})+'\n'+lines.join('\n'):'STAR · Aucun départ annoncé';
    }catch{if(request===controller)output.textContent='Horaires STAR indisponibles · plan accessible';}
    finally{clearTimeout(timeout)}
  }
  station.onchange=()=>{go(...metroStations[station.value].slice(1),.08);passages()};
  for(const [id,[title,note,point]] of Object.entries(scenes)){
    const button=document.createElement('button'); button.textContent=title; menu.append(button);
    button.onclick=()=>{
      clearInterval(timer); request?.abort();active=id;clock=last=0;layer.hidden=false;card.hidden=false;
      card.querySelector('small').textContent=note; card.querySelector('strong').textContent=title;
      card.querySelector('.station').hidden=id!=='metro';
      if(point)go(...point,.53);else {station.onchange();timer=setInterval(()=>{if(!document.hidden)passages()},30000)}
      card.querySelector('.leave').focus();
    };
  }
  function dot(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
  function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function person(x,y,color){
    dot(x+2,y+1,2.7,'#53474666');rect(x-1.7,y-5,3.5,5,color);dot(x,y-6,1.8,'#c68c65');
  }
  return function render(time){
    if(!active)return;
    const {width:w,height:h,dpr}=view(), z=camera.z;
    if(last && document.querySelector('[data-play]').getAttribute('aria-pressed')==='true')clock+=Math.min(time-last,80)/1000;
    last=time;
    if(layer.width!==Math.round(w*dpr)||layer.height!==Math.round(h*dpr)){layer.width=Math.round(w*dpr);layer.height=Math.round(h*dpr)}
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
    const xy=(x,y)=>[(x-camera.x)*z+w/2,(y-camera.y)*z+h/2];
    if(active==='metro'){
      rect(0,0,w,h,'rgba(13,26,39,.84)');
      for(const [line,codes] of Object.entries(routes)){
        const pts=codes.map(k=>xy(...metroStations[k].slice(1))),color=line==='a'?'#ff9883':'#8ae5ae';
        g.strokeStyle=color;g.lineWidth=4;g.lineJoin='round';g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();
        for(let i=0;i<pts.length;i++){
          const [x,y]=pts[i];dot(x,y,4,color);dot(x,y,2,'#162c39');
          if(codes[i]===station.value){dot(x,y,7,'#fff4d5');g.font='bold 14px system-ui';g.fillStyle='#fff4d5';g.fillText(metroStations[codes[i]][0],x+11,y-8)}
        }
        // A halo marks a measured imminent passage at the selected station.
        const eta=predictions.filter(p=>p.line===line).map(p=>(p.depart-Date.now())/1000).find(t=>t>=0&&t<60);
        if(eta!==undefined){
          const [x,y]=xy(...metroStations[station.value].slice(1));
          g.strokeStyle=color;g.lineWidth=2;g.beginPath();g.arc(x,y,11+2*Math.sin(clock*2),0,Math.PI*2);g.stroke();
        }
        for(let i=0;i<14;i+=4){
          const f=(clock/7+i)%14,n=Math.floor(f),t=f-n,[x,y]=pts[n],[u,v]=pts[n+1];
          g.save();g.translate(x+(u-x)*t,y+(v-y)*t);g.rotate(Math.atan2(v-y,u-x));rect(-10,-4,20,8,'#f9edcf');rect(-8,-2,5,3,'#345562');rect(-1,-2,5,3,'#345562');g.restore();
        }
      }
      return;
    }
    const [x,y]=xy(...scenes[active][2]);g.translate(x,y);g.scale(z/.53,z/.53);
    if(active==='market'){
      for(let i=0;i<8;i++){
        const a=(i%4-1.5)*26+(i<4?0:11),b=Math.floor(i/4)*31-a*.2;
        rect(a-8,b,2,9,'#76513c');rect(a+8,b,2,9,'#76513c');rect(a-10,b-1,21,6,'#c78c54');
        for(let j=0;j<6;j++)rect(a-12+j*4,b-8,4,8,j%2?'#f9e7bb':i%2?'#bd5a4a':'#52846b');
        for(let j=0;j<5;j++)dot(a-8+j*4,b+2,1.6,j%2?'#759049':'#dd9a34');
        person(a+Math.sin(clock*.5+i)*8,b+14,'#415a65');
      }
    }else{
      for(let i=0;i<42;i++){
        const t=(i*1.618+clock*.08)%1, a=(t-.5)*130,b=Math.sin(i*12)*12-a*.25;
        person(a,b+Math.sin(clock*3+i),active==='stadium'?(i%2?'#b62f37':'#282535'):['#395f62','#bb704d','#86708e'][i%3]);
        if(i%9===0){rect(a,b-20,1,16,'#5a4538');rect(a,b-20,active==='march'?14:9,6,active==='march'?'#f6d480':'#d6313e')}
      }
    }
  };
}
