// Run with a local copy of Playwright and the repository served over HTTP.
// node qa/capture-nordschleife.cjs http://localhost:8000 [output-directory]
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PW_LIBRARY || 'playwright');
const app = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[3] || path.join(app, '../output/environment-references/nordschleife-onboard'));
const base = process.argv[2] || 'http://localhost:8000';
const guide = fs.readFileSync(path.join(app, 'data/environment/NORDSCHLEIFE-ONBOARD.md'), 'utf8');
const cuts = [...guide.matchAll(/^\| ([^|]+?) \| \[([\d:]+)\]\((https:[^)]+#t=(\d+))\) \| ([\d.]+) \| (.+?) \|/gm)]
  .map(([,name,clock,video,sec,km,note]) => ({name,clock,video,sec:Number(sec),km:Number(km),note}));
const telemetry = require('../data/environment/nordschleife-onboard-stations.json');
for(const cut of cuts){cut.station=telemetry.frames.find(f=>f.timeS===cut.sec)?.estimatedStationM;if(!Number.isFinite(cut.station))throw Error('Missing video station '+cut.sec);}
if (cuts.length !== 30) throw Error('Expected the 30 documented onboard stations');
fs.mkdirSync(path.join(out, 'ev2'), {recursive:true});

async function capture() {
  const browser = await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors = [], stats = [];
  try {
    const page = await browser.newPage({viewport:{width:1536,height:960},deviceScaleFactor:1});
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    // Capture the live renderer in the test page only. Production exposes no seek control.
    await page.addInitScript(() => {
      let Renderer;
      Object.defineProperty(window, 'CircuitRenderer', {
        get:()=>Renderer,
        set:Base=>{Renderer=class extends Base {
          constructor(...args){ super(...args); window.qaNordRenderer=this; }
        };}
      });
    });
    await page.goto(new URL('/evolving_vehicles_2/evolving_vehicles_2.html?circuit=de-20832',base).href,{timeout:120000});
    await page.waitForFunction(()=>window.qaNordRenderer?.race && window.render_game_to_text
      && JSON.parse(render_game_to_text()).modelLoad.status==='ready',null,{timeout:120000});
    await page.evaluate(()=>{document.getElementById('show-line').checked=false;});
    for (const cut of cuts) {
      const result = await page.evaluate(m => {
        const r=window.qaNordRenderer, race=r.race, car=race.cars[0];
        let lo=25, hi=car.trackLength-25;
        for(let i=0;i<40;i++){
          const d=(lo+hi)/2;
          if(race.sampleForCar(car,d).centerS<m)lo=d;else hi=d;
        }
        car.distance=(lo+hi)/2; car.entry.phase='timed'; car.speed=18;
        r.advanceCamera(0,{watch:car.id,snap:true});
        r.render({watch:car.id,mode:'follow',showLine:false,motionBlur:false});
        const {fullTriangles,submittedTriangles,staticDrawCalls,staticUploads} = r.terrainRenderer.sceneStats;
        const canvas=document.getElementById('canvas'),pixels=()=>canvas.toDataURL('image/webp',.87).split(',')[1],image=pixels();
        // A second, test-only camera looks along the racing line. The real camera
        // intrinsics are unknown. Keep its 82-degree horizontal lens and 1.2 m eye
        // height fixed across all stations so comparisons use a consistent scale.
        const sample=d=>DrivingPose.sampleCar(race,car,d);
        const eye=sample(car.distance+1.8),forward=sample(car.distance+5.8),heading=Math.atan2(forward.y-eye.y,forward.x-eye.x);
        const pitch=-Math.atan2(forward.z-eye.z,Math.hypot(forward.x-eye.x,forward.y-eye.y))+.02;
        const camera=r._camera;
        try{
          r._camera=()=>r._createCamera({x:eye.x,y:eye.y,z:eye.z+1.2},0,heading+Math.PI/2,pitch,r.width/(2*Math.tan(41*Math.PI/180)),r.width/2,r.height*.51);
          r.render({watch:car.id,mode:'follow',showLine:false,motionBlur:false});
        }finally{r._camera=camera;}
        return {s:race.sampleForCar(car,car.distance).centerS,fullTriangles,submittedTriangles,staticDrawCalls,staticUploads,
          webgl:r.terrainRenderer.available,image,driver:pixels()};
      },cut.station);
      const {image,driver,...sample}=result;
      if(!sample.webgl)throw Error('WebGL unavailable at '+cut.name);
      if(Math.abs(sample.s-cut.station)>.1)throw Error('Invalid station for '+cut.name);
      fs.writeFileSync(path.join(out,'ev2',cut.sec+'.webp'),Buffer.from(image,'base64'));
      fs.writeFileSync(path.join(out,'ev2',cut.sec+'-driver.webp'),Buffer.from(driver,'base64'));
      stats.push({name:cut.name,...sample});
    }
    const env=await page.evaluate(()=>qaNordRenderer.environment.stats);
    fs.writeFileSync(path.join(out,'ev2','render.json'),JSON.stringify({stats,env,errors},null,2));
    console.log(stats.length+' stations captured. '+errors.length+' browser errors.');
    if(errors.length)throw Error(errors.join('\n'));
  } finally { await browser.close(); }
}

function writeGallery() {
  const files=fs.readdirSync(out);
  for (const cut of cuts) cut.photo=files.find(f=>f.startsWith(String(cut.sec).padStart(3,'0')+'-') && f.endsWith('.jpg'));
  const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const sections=cuts.map((c,i)=>`<section id="s${c.sec}"><h2><small>${String(i+1).padStart(2,'0')} / 30</small> ${esc(c.name)}</h2>
    <p>${esc(c.note)}</p><div class="pair"><figure>${c.photo?`<img loading="lazy" src="${encodeURI(c.photo)}" alt="${esc(c.name)} 실차 온보드">`:'<p>로컬 참고 컷이 없습니다. 원본 시간 링크를 이용하세요.</p>'}<figcaption>실차 · 911 GT3 RS · <a href="${c.video}">${c.clock} 원본 영상 ↗</a></figcaption></figure>
    <figure><img loading="lazy" class="game" src="ev2/${c.sec}-driver.webp" data-sec="${c.sec}" alt="${esc(c.name)} EV2 주행 방향 화면"><figcaption>EV2 · <span class="view-name">운전자 눈높이 비교 시점</span> · T13 기준 약 ${(c.station/1000).toFixed(2)} km</figcaption></figure></div></section>`).join('');
  fs.writeFileSync(path.join(out,'index.html'),`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EV2 노르트슐라이페 구간 비교</title><style>
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#f4f2eb;color:#1d3028;font:16px/1.65 system-ui,sans-serif}main{max-width:1440px;margin:auto;padding:28px clamp(15px,4vw,64px)}h1{font-size:clamp(28px,4vw,50px);letter-spacing:-.04em;line-height:1.18}small{font:600 13px system-ui;color:#416c50}h2{line-height:1.25}h2 small{display:block;margin-bottom:.5em}a{color:#21604d}nav{position:sticky;top:0;background:#f4f2ebf2;padding:8px 0;border-bottom:1px solid #bbc8c1;z-index:1}select{font:inherit;max-width:80%;padding:.3em}section{padding:24px 0;border-top:1px solid #c0ccc2;scroll-margin-top:58px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}img{width:100%;height:auto;display:block}figcaption{font-size:14px;padding:5px 0}@media(max-width:720px){.pair{grid-template-columns:1fr}}
    </style><main><small>WEBSIM / EV2</small><h1>노르트슐라이페, 한 바퀴의 풍경</h1><p>2022년 포르쉐 온보드 30컷과 같은 구간의 EV2 화면입니다. 주행 방향을 따라 숲이 열리는 쪽, 가드레일과 도색을 비교할 수 있습니다. 게임 촬영 위치는 영상 속 속도계를 적분해 T13 기준으로 맞춘 근사값입니다. 비교 시점은 높이 1.2 m, 수평 화각 82°로 통일했습니다. 실차 카메라의 정확한 장착 위치·광학계는 공개되지 않았습니다. 게임 기본 후방 시점으로 전환할 수도 있습니다.</p><p>실차 영상 및 프레임 © Porsche AG. 이 비교표의 프레임은 로컬 검토용으로 보관합니다.</p>
    <nav><label>구간 이동 <select onchange="location.hash=this.value">${cuts.map(c=>`<option value="s${c.sec}">${(c.station/1000).toFixed(2)} km · ${esc(c.name)}</option>`).join('')}</select></label> <label><input type="checkbox" id="chase"> 게임 기본 후방 시점</label></nav>${sections}</main><script>
    document.querySelector('#chase').addEventListener('change',e=>{for(const img of document.querySelectorAll('.game'))img.src='ev2/'+img.dataset.sec+(e.target.checked?'':'-driver')+'.webp';for(const span of document.querySelectorAll('.view-name'))span.textContent=e.target.checked?'GR 수프라 후방 추적':'운전자 눈높이 비교 시점';});
    </script></html>`);
}
capture().then(writeGallery).catch(e=>{ console.error(e); process.exitCode=1; });
