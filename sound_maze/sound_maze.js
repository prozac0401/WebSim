(() => {
  'use strict';
  const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d');
  const NX=120,NY=80,SCALE=7,field=new WaveField(),raster=document.createElement('canvas');raster.width=NX;raster.height=NY;
  const rctx=raster.getContext('2d'),pixels=rctx.createImageData(NX,NY);
  const historyMap = new WaveMaps.WaveHistory();
  let roomSeed = 1;
  const palettes = {
    ocean:  {base:[5,15,43], plus:[255,122,78], minus:[32,208,255], wall:[120,149,188], dark:true},
    aurora: {base:[20,13,53], plus:[89,253,186], minus:[197,112,255], wall:[151,143,187], dark:true},
    classic:{base:[245,247,240], plus:[48,119,94], minus:[193,114,94], wall:[49,70,60]},
    lagoon: {base:[245,247,240], plus:[49,116,151], minus:[144,90,143], wall:[49,70,60]}
  };
  const rgb = hex => hex.slice(1).match(/../g).map(value => parseInt(value, 16));
  let palette, view;
  function syncColors() {
    view = $('wave-view').value;
    const name = $('wave-palette').value;
    $('wave-colors').hidden = name !== 'custom';
    palette = palettes[name] || {
      ...palettes.ocean, plus:rgb($('tone-plus').value), minus:rgb($('tone-minus').value)
    };
    const [plus, minus, hint] = {
      instant:['양의 변위', '음의 변위', palette.dark ? '어두울수록 순간 변위가 작습니다.' : '옅을수록 순간 변위가 작습니다.'],
      rms:['큰 진폭', '중간 진폭', '최근 두 주기의 진동 크기입니다.'],
      interference:['보강', '상쇄', '두 음원의 개별 진동에 비해 커지거나 작아진 곳입니다.']
    }[view];
    $('legend-plus').textContent = $('label-plus').textContent = plus;
    $('legend-minus').textContent = $('label-minus').textContent = minus;
    $('legend-note').textContent = hint;
    for (const key of ['plus', 'minus', 'wall']) {
      $('dot-' + key).style.background = 'rgb(' + palette[key].join(',') + ')';
    }
  }
  let objects=[],walls=new Uint8Array(NX*NY),tool='move',selected=0,running=true,enabledB=true,manual=false,last=null,accumulator=0,pointer=null,edits=[],positionEditing=false;
  function remember(){edits.push({objects:objects.map(p=>({...p})),walls:walls.slice()});if(edits.length>20)edits.shift();}
  let audio=null,osc=null,gain=null,listening=false,goalState='',audioRatio=1;
  const message=text=>{$('message').textContent=text;};
  const markerScale=()=>Math.max(1,Math.min(2.2,640/Math.max(280,canvas.clientWidth)));
  function rebuild(){if(osc)osc.frequency.setTargetAtTime(660*24/Number($('wavelength').value),audio.currentTime,.1);field.reset({sources:objects.slice(0,2),target:objects[2],phase:Number($('phase').value),wavelength:Number($('wavelength').value),enabledB,walls});historyMap.reset(field.wavelength);goalState='';audioRatio=0;message(running?'새 조건의 파동을 계산하고 있습니다. 측정이 준비되면 상대 진폭을 확인하세요.':'파동이 멈춰 있습니다. 계속 보기를 눌러 새 조건을 측정하세요.');render();}
  function syncPosition(){const p=objects[selected];$('pos-x').value=p.x;$('pos-y').value=p.y;$('x-value').textContent=p.x;$('y-value').textContent=p.y;$('selected').value=selected;}
  function preset(name){
    ({objects,walls}=WaveMaps.create(name,roomSeed));
    enabledB=true;
    $('rooms-form').hidden=name!=='rooms';
    $('room-seed').value=roomSeed;
    $('phase').value=0;$('phase-value').textContent='0°';$('wavelength').value=24;$('wavelength-value').textContent='24칸';
    selected=0;running=true;edits=[];positionEditing=false;setTool('move');syncPosition();rebuild();
    const tips = {
      'double-slit':'두 틈을 지난 파동이 겹칩니다. 위상을 바꾸며 뒤쪽의 줄무늬와 조용한 자리를 찾으세요.',
      cove:'열린 고리 안에서 반사와 간섭이 만납니다. 고리 안 목표점의 진폭을 비교해 보세요.',
      offset:'두 음원과 목표점의 거리가 다릅니다. 위상과 위치를 조금씩 바꿔 25% 이하를 찾아보세요.',
      wall:'벽의 틈으로 파동이 퍼집니다. 벽 너머 목표점을 조용하게 만들어 보세요.',
      arcade:'기둥 사이로 퍼지는 파동을 관찰하세요. 파장을 12칸과 24칸으로 바꾸면 기둥 뒤의 평균 진폭은 어떻게 달라질까요?',
      reflectors:'두 반사경 사이에서 파동이 모이는 곳을 찾아보세요. 평균 진폭 지도를 고르면 반사가 겹친 무늬가 보입니다.',
      rings:'세 고리의 틈이 엇갈려 있습니다. 반대 위상으로 바꾼 뒤 가운데까지 이어지는 상쇄 무늬를 찾아보세요.',
      rooms:'방 미로 ' + roomSeed + '번입니다. 두 음원이 서로 다른 문을 지납니다. 벽을 한 구간 지우고 목표점의 변화를 비교하세요.'
    };
    message(tips[name] || 'B의 위상을 조절해 목표점 진폭을 A만 켰을 때의 25% 이하로 줄여 보세요.');
  }
  function canPlace(x,y,index){return x>=5&&x<NX-5&&y>=5&&y<NY-5&&!walls[y*NX+x]&&!objects.some((p,i)=>i!==index&&Math.hypot(p.x-x,p.y-y)<4);}
  function place(x,y,save=false){x=Math.round(x);y=Math.round(y);if(!canPlace(x,y,selected)){message('벽과 다른 표시를 피해 안쪽의 빈 공간에 놓아 주세요.');syncPosition();return false;}if(objects[selected].x===x&&objects[selected].y===y)return false;if(save)remember();objects[selected]={x,y};syncPosition();rebuild();return true;}
  function setTool(value){tool=value;document.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tool===value)));canvas.style.cursor=value==='view'?'default':value==='move'?'grab':'crosshair';canvas.style.touchAction=value==='view'?'pan-y':'none';}
  function editWall(x,y){for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<3||xx>=NX-3||yy<3||yy>=NY-3)continue;if(objects.some(p=>Math.hypot(p.x-xx,p.y-yy)<4))continue;walls[yy*NX+xx]=tool==='wall'?1:0;}}
  function position(e){const rect=canvas.getBoundingClientRect();return{x:(e.clientX-rect.left)/rect.width*NX-.5,y:(e.clientY-rect.top)/rect.height*NY-.5};}
  function hitObject(p){let hit=-1,distance=5*markerScale();objects.forEach((v,i)=>{const d=Math.hypot(v.x-p.x,v.y-p.y);if(d<distance){hit=i;distance=d;}});return hit;}
  function paint(e){const p=position(e);if(tool==='move'){selected=pointer.index;const moved=place(pointer.object.x+p.x-pointer.start.x,pointer.object.y+p.y-pointer.start.y,!pointer.edited);pointer.edited=pointer.edited||moved;}else{const x=Math.round(p.x),y=Math.round(p.y),n=Math.max(Math.abs(x-pointer.x),Math.abs(y-pointer.y));for(let i=0;i<=n;i++){const t=n?i/n:0;editWall(Math.round(pointer.x+(x-pointer.x)*t),Math.round(pointer.y+(y-pointer.y)*t));}pointer.x=x;pointer.y=y;rebuild();}}
  canvas.onpointerdown=e=>{if(e.button!==0||pointer)return;canvas.focus({preventScroll:true});const p=position(e),hit=hitObject(p);if(hit>=0){selected=hit;syncPosition();}render();if(tool==='view')return;if(tool==='move'&&hit<0){message('음원 A · 음원 B · 목표점 ◎ 중 옮길 표시를 직접 잡아 끌어 주세요. 옮길 대상을 고른 뒤 위치 슬라이더나 방향 버튼으로도 각각 이동할 수 있습니다.');return;}pointer={id:e.pointerId,index:selected,object:{...objects[selected]},start:p,x:Math.round(p.x),y:Math.round(p.y),edited:false};canvas.setPointerCapture(e.pointerId);if(tool==='move'){canvas.style.cursor='grabbing';}else{remember();paint(e);}};
  canvas.onpointermove=e=>{if(pointer?.id===e.pointerId&&canvas.hasPointerCapture(e.pointerId))paint(e);};
  function endPointer(e){if(pointer?.id!==e.pointerId)return;pointer=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);canvas.style.cursor=tool==='view'?'default':tool==='move'?'grab':'crosshair';}
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=endPointer;
  function render(){
    const {base, plus, minus, wall, dark} = palette;
    const glow = dark && window.WebSimAmbient?.enabled;
    const data = pixels.data;
    $('undo-edit').disabled = !edits.length;
    for (let i = 0; i < NX * NY; i++) {
      const j = i * 4;
      if (walls[i]) {
        data[j] = wall[0]; data[j+1] = wall[1]; data[j+2] = wall[2];
      } else {
        // A diverging scale for signed fields, a continuous ramp for amplitude.
        let from = base, to, t;
        if (view === 'rms') {
          const level = Math.tanh(16 * historyMap.rms(i));
          if (level < .5) { t = level * 2; to = minus; }
          else { t = (level - .5) * 2; from = minus; to = plus; }
        } else {
          const value = view === 'interference' ? historyMap.interference(i) :
            Math.tanh((field.a[i] + field.b[i]) * (dark ? 13 : 7));
          to = value >= 0 ? plus : minus;
          t = Math.min(1, Math.abs(value));
        }
        const light = glow && view === 'instant' ? 94 * t ** 6 : 0;
        for (let c = 0; c < 3; c++) data[j+c] = from[c] + (to[c] - from[c]) * t + light;
      }
      data[j+3] = 255;
    }
    rctx.putImageData(pixels,0,0);ctx.imageSmoothingEnabled=true;ctx.drawImage(raster,0,0,840,560);
    ctx.strokeStyle = dark ? '#e3f4ff1c' : '#49637f17';ctx.lineWidth=1;
    ctx.beginPath();
    for(let x=0;x<NX;x+=10){ctx.moveTo(x*SCALE,0);ctx.lineTo(x*SCALE,560);}
    for(let y=0;y<NY;y+=10){ctx.moveTo(0,y*SCALE);ctx.lineTo(840,y*SCALE);}
    ctx.stroke();
    const m = markerScale();
    const ink = dark ? '#ffffff' : '#151e34';
    objects.forEach((p,i) => {
      const x = (p.x+.5)*SCALE, y = (p.y+.5)*SCALE;
      ctx.beginPath();ctx.arc(x,y,18*m,0,Math.PI*2);
      ctx.fillStyle = i===2 ? '#fff' : i===0 ? '#2545ad' : enabledB ? '#9d3e51' : '#626c80';
      ctx.fill();ctx.strokeStyle = i===2 ? '#243251' : '#fff';ctx.lineWidth=3;ctx.stroke();
      if (i===selected) {
        ctx.setLineDash([4,4]);ctx.beginPath();ctx.arc(x,y,25*m,0,Math.PI*2);
        ctx.strokeStyle=ink;ctx.lineWidth=1.5;ctx.stroke();ctx.setLineDash([]);
      }
      ctx.font='bold '+16*m+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillStyle=i===2?'#192744':'#fff';ctx.fillText(i===0?'A':i===1?'B':'◎',x,y);
      const label = i===2 ? '목표점' : i===1 && !enabledB ? '꺼짐' : '음원 '+(i===0?'A':'B');
      const ly = y < 42*m ? y + 34*m : y - 34*m;
      ctx.font='bold '+12*m+'px sans-serif';
      ctx.lineWidth=3*m;ctx.strokeStyle=dark?'#101934ce':'#ffffffde';ctx.strokeText(label,x,ly);
      ctx.fillStyle=ink;ctx.fillText(label,x,ly);
    });
    const s=field.sample(),ready=s.settled,ratio=s.ratio;audioRatio=ready?Math.min(3,ratio):0;
    $('ratio-stat').textContent=ready?(ratio*100).toFixed(0)+'%':'측정 중';$('db-stat').textContent=ready?(ratio<=.001?'≤ −60':(20*Math.log10(ratio)).toFixed(1))+' dB':'—';
    const status=!ready?'측정 중':ratio<=.25?'목표 달성':'조절해 보세요';$('goal-chip').textContent=status;$('settle-stat').textContent=ready?(ratio<=.25?'조용한 자리를 찾았어요':'위상이나 위치를 바꿔 보세요'):'파동이 안정되는 중';
    if(status==='목표 달성'&&goalState!==status)message('목표 달성! 목표점의 진폭이 25% 이하입니다. B를 꺼서 A만 있을 때와 비교해 보세요.');goalState=status;
    $('pause').textContent=running?'일시정지':'계속 보기';$('toggle-b').textContent=enabledB?'음원 B 켜짐':'음원 B 꺼짐';$('toggle-b').setAttribute('aria-pressed',String(enabledB));
    if(gain&&audio)gain.gain.setTargetAtTime(listening&&running?audioRatio*.025:0,audio.currentTime,.05);
  }
  function update(){
    if (running) for (let i=0; i<3; i++) historyMap.step(field);
  }
  $('rooms-form').onsubmit = event => {
    event.preventDefault();
    roomSeed = Number($('room-seed').value);
    preset('rooms');
  };
  $('next-room').onclick = () => {
    roomSeed = roomSeed % 9999 + 1;
    preset('rooms');
  };
  $('pause').onclick=()=>{running=!running;last=null;render();};$('reset-wave').onclick=()=>{rebuild();message('배치는 유지하고 파동을 처음부터 다시 계산합니다.');};$('reset').onclick=()=>preset($('preset').value);$('preset').onchange=e=>preset(e.target.value);
  function phase(value){$('phase').value=value;$('phase-value').textContent=value+'°';rebuild();} $('phase').oninput=e=>phase(e.target.value);$('phase-zero').onclick=()=>phase(0);$('phase-opposite').onclick=()=>phase(180);
  $('wavelength').oninput=e=>{$('wavelength-value').textContent=e.target.value+'칸';if(osc)osc.frequency.setTargetAtTime(660*24/Number(e.target.value),audio.currentTime,.1);rebuild();};
  $('toggle-b').onclick=()=>{enabledB=!enabledB;rebuild();};$('selected').onchange=e=>{selected=Number(e.target.value);syncPosition();render();};
  function positionEdit(){if(!positionEditing){remember();positionEditing=true;}}
  $('pos-x').oninput=e=>{positionEdit();place(Number(e.target.value),objects[selected].y);};$('pos-y').oninput=e=>{positionEdit();place(objects[selected].x,Number(e.target.value));};
  for(const id of ['pos-x','pos-y']){ $(id).onchange=$(id).onblur=()=>{positionEditing=false;};}
  document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));document.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>{remember();const [x,y]=b.dataset.move.split(',').map(Number);place(objects[selected].x+x,objects[selected].y+y);});
  $('clear-walls').onclick=()=>{remember();walls.fill(0);rebuild();message('벽을 모두 지웠습니다. 같은 위치에서 파동의 변화를 비교해 보세요.');};
  $('undo-edit').onclick=()=>{positionEditing=false;const previous=edits.pop();if(!previous)return;objects=previous.objects;walls=previous.walls;syncPosition();rebuild();message('배치를 한 단계 되돌렸습니다. 복원한 배치에서 파동을 다시 계산합니다.');};
  syncColors();
  $('wave-palette').onchange = $('wave-view').onchange =
    $('tone-plus').oninput = $('tone-minus').oninput = () => { syncColors(); render(); };
  $('save-wave').onclick=()=>{const a=document.createElement('a');a.download='websim-sound-waves.png';a.href=canvas.toDataURL('image/png');a.click();};
  const fullscreen=async()=>{try{if(document.fullscreenElement){await document.exitFullscreen?.();}else if(typeof $('stage').requestFullscreen==='function'){await $('stage').requestFullscreen();}else{message('이 브라우저에서는 전체화면을 사용할 수 없습니다.');}}catch{message('이 브라우저에서는 전체화면을 사용할 수 없습니다.');}};$('fullscreen').onclick=fullscreen;
  canvas.onkeydown=e=>{const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(delta){e.preventDefault();remember();place(objects[selected].x+delta[0],objects[selected].y+delta[1]);}if(e.code==='Space'){e.preventDefault();$('pause').click();}if(e.key.toLowerCase()==='f')fullscreen();};
  function mute(){listening=false;if(gain)gain.gain.setTargetAtTime(0,audio.currentTime,.02);$('listen').textContent='소리 듣기';$('listen').setAttribute('aria-pressed','false');}
  $('listen').onclick=async()=>{if(listening){mute();return;}try{if(!audio){const AC=window.AudioContext||window.webkitAudioContext;audio=new AC();osc=audio.createOscillator();gain=audio.createGain();gain.gain.value=0;osc.frequency.value=660*24/Number($('wavelength').value);osc.connect(gain).connect(audio.destination);osc.start();}await audio.resume();listening=true;$('listen').textContent='소리 끄기';$('listen').setAttribute('aria-pressed','true');message('목표점 진폭을 소리 크기로 들려줍니다. 음높이는 들을 수 있는 범위로 변환한 보조 음입니다.');render();}catch{mute();message('이 브라우저에서는 소리를 재생할 수 없습니다. 화면의 상대 진폭으로 비교해 주세요.');}};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)mute();});addEventListener('pagehide',()=>{mute();audio?.close();});
  window.render_game_to_text=()=>JSON.stringify({coordinateSystem:'120×80 grid; top-left origin, x right, y down',running,objects,selected,tool,undo:edits.length,palette:$('wave-palette').value,view,preset:$('preset').value,roomSeed:$('preset').value==='rooms'?roomSeed:null,phase:Number($('phase').value),wavelength:Number($('wavelength').value),enabledB,wallCells:walls.reduce((s,v)=>s+v,0),ticks:field.ticks,measurement:field.sample(),listening});
  window.advanceTime=ms=>{manual=true;for(let i=0;i<Math.round(ms*60/1000);i++)update();render();};
  function frame(now){if(!manual&&last!==null){accumulator+=Math.min(.1,(now-last)/1000);while(accumulator>=1/60){update();accumulator-=1/60;}render();}last=now;requestAnimationFrame(frame);}preset($('preset').value);requestAnimationFrame(frame);
})();
