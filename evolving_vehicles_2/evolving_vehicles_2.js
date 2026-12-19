(async () => {
'use strict';
const DEFAULT_VEHICLE='supra',DEFAULT_CIRCUIT='inje',DEFAULT_CAMERA='follow';
// Temporarily hide inaccurate exteriors from the picker. Keep the original
// model registrations and powertrain presets so an acquired mesh can restore them.
const HIDDEN_VEHICLES=new Set(['grandeur','avante','ray','musso_ev','porter2']);
const $=id=>document.getElementById(id),E=window.TuningEvolution,vehicles=TrackRace.VEHICLES.filter(v=>!HIDDEN_VEHICLES.has(v.id)),circuits=[...RaceCircuits].sort((a,b)=>Number(b.id===DEFAULT_CIRCUIT)-Number(a.id===DEFAULT_CIRCUIT)),canvas=$('canvas');
let population=[],race,session,generation=1,history=[],watch=0,camera=DEFAULT_CAMERA,running=false,manual=false,fast=false,recorded=false,lastFrame=null,lastUI=-1,imageId='',inspectorKey='';
let paidPopulationSize=Number($('population-size').value),autoEvolution=true,autoStockRepeat=true,stockRun=1;
let indicatorClockMs=0;
let cleanFrameMs=1000/60, recentFrameMs=cleanFrameMs, lastFrameBlurred=false, retryBlurAt=0;
const palette=['#2e8eaa','#df8245','#8a70b5','#c94e63','#5d9d55','#d2ad38','#576eb7','#b57045','#48a89b','#b76192','#748b48','#697c8e'];
const renderer=new CircuitRenderer(canvas,{onSelect:id=>selectCar(id),onChange:state=>{if(!race)return;camera=state.mode;['overview','follow','follow-classic','top','eau-rouge','pits'].forEach(id=>$(id).setAttribute('aria-pressed',String(id===camera)));$('orbit-mode').setAttribute('aria-pressed',String(state.interactionMode!=='pan'));$('pan-mode').setAttribute('aria-pressed',String(state.interactionMode==='pan'));draw();}});
const currentCircuit=()=>circuits.find(c=>c.id===$('circuit').value)||circuits[0];
const stockMode=()=>Number($('budget').value)===0;
const watching=()=>race.cars.find(c=>c.id===watch)||race.cars[0];
const driving=()=>race.finishShot?.car||watching();
const modelReady=()=>!ManufacturerModels.canLoad($('vehicle-model').value)||ManufacturerModels.has($('vehicle-model').value);
const tell=text=>{$('message').textContent=text;};
const fTime=value=>{if(!Number.isFinite(value)||value<=0)return '—';const ms=Math.round(value*1000);return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');};
const seedValue=()=>{const v=Math.round(Number($('seed').value));return Number.isFinite(v)?Math.max(1,Math.min(2147483646,v)):31415;};
function standingsLabel(car){
 const spec=car.entrant.factorySpec||car.spec,engine=spec.engine||'',electric=spec.electric||spec.powertrainType==='electric';
 const name=car.entrant.name,drive={fwd:'전륜',rwd:'후륜',awd:'사륜'}[spec.factoryDrive]||spec.factoryDrive;
 const power=electric?'전기모터 '+(Math.round((spec.motorPowerKw||spec.powerPs*.73549875)*10)/10)+' kW':
  (spec.displacementCc/1000).toFixed(1)+'L '+(spec.powertrainType==='hybrid'?'하이브리드':spec.powertrainType==='diesel'?'디젤':spec.powertrainType==='lpg'?'LPG':'가솔린')+(/터보/.test(engine)?' 터보':'');
 const gearbox=PowertrainProfiles.resolve(car).transmissionLabel;
 const wheel=spec.wheelInches||Number((spec.frontTire||'').match(/R(\d+)/i)?.[1])||Number((spec.variant||'').match(/(\d+)인치/)?.[1]);
 const details=[power,electric&&spec.batteryKwh?'배터리 '+spec.batteryKwh+' kWh':null,drive,!electric?gearbox:null,wheel?wheel+'인치':null].filter(Boolean).join(' · ');
 return {name,details,text:name+' · '+details};
}
$('vehicle-source').before(document.querySelector('.slope-readout'));
for(const [label,list] of [
 ['국내 · 자동차 경주장',circuits.filter(c=>c.countryCode==='KR'&&c.category!=='드라이빙 체험'&&c.category!=='운영 확인 필요')],
 ['국내 · 드라이빙 체험',circuits.filter(c=>c.countryCode==='KR'&&c.category==='드라이빙 체험')],
 ['국내 · 운영 확인 필요',circuits.filter(c=>c.countryCode==='KR'&&c.category==='운영 확인 필요')],
 ['해외 · 자동차 경주장',circuits.filter(c=>c.countryCode!=='KR')]
]){const group=document.createElement('optgroup');group.label=label;list.forEach(c=>group.append(new Option(c.name+' · '+(c.lengthM/1000).toFixed(3)+' km',c.id)));if(list.length)$('circuit').append(group);}
const query = new URLSearchParams(window.location.search);
const requestedCircuit = query.get('circuit');
const stockLink = requestedCircuit === 'de-20832';
if(stockLink){$('budget').value='0';$('budget').disabled=true;}
const LANE_NAMES = Object.freeze({left:'왼쪽',middle:'가운데',right:'오른쪽'});
if(query.get('timing')==='btg') $('tourist-repeat').value='gate';
if(['1','3','5'].includes(query.get('laps'))) $('laps').value=query.get('laps');
if(Object.hasOwn(LANE_NAMES,query.get('lane'))) $('tourist-lane').value=query.get('lane');
$('circuit').value = circuits.some(c => c.id === requestedCircuit) ? requestedCircuit : DEFAULT_CIRCUIT;
$('circuit-quick').replaceChildren(...[...$('circuit').children].map(g=>g.cloneNode(true)));
vehicles.forEach(v=>$('vehicle-model').append(new Option(v.name,v.id)));$('vehicle-model').value=DEFAULT_VEHICLE;
let terrainRequest, experimentVersion=0;
function loadNordschleifeTerrain(){
 if(window.NordschleifeTerrainMesh)return Promise.resolve();
 if(!terrainRequest)terrainRequest=new Promise(resolve=>{
  const script=document.createElement('script');
  script.src='data/terrain/de-20832-mesh.js?v=20261129-graded-return-1';
  script.onload=resolve;
  script.onerror=()=>{script.remove();terrainRequest=null;resolve();};
  document.head.append(script);
 });
 return terrainRequest;
}
async function experiment(note){
 const version=++experimentVersion;
 if(currentCircuit().id==='de-20832'&&!window.NordschleifeTerrainMesh){
  running=false;fast=false;tell('노르트슐라이페 지형을 불러오는 중입니다.');
  for(const id of ['start','step','evaluate','next-generation','reset'])$(id).disabled=true;
  await loadNordschleifeTerrain();
  if(version!==experimentVersion)return;
 }
 $('reset').disabled=false;
 if(stockLink)$('budget').value='0';
 generation=1;stockRun=1;history=[];$('seed').value=seedValue();
 population=E.createPopulation({vehicleId:$('vehicle-model').value,count:paidPopulationSize,seed:seedValue(),budget:Number($('budget').value)});
 updateModeControls();
 prepareRace(note||(stockMode()?'세부 트림별 한 대씩, 튜닝 없이 출고 상태를 비교합니다. 자동 반복 주행을 켜 두면 같은 구성으로 다시 달립니다.':'한 차종의 출고 사양과 튜닝을 추첨했습니다. 레이스 또는 빠른 평가로 첫 세대를 비교하세요.'));
}
function updateModeControls(){
 const stock=stockMode(),count=$('population-size');
 count.querySelector('[data-stock-count]')?.remove();
 if(stock){const option=new Option(population.length+'대 · 트림별 1대','stock');option.dataset.stockCount='';count.append(option);count.value='stock';}
 else count.value=String(paidPopulationSize);
 count.disabled=stock;$('population-label').textContent=stock?'출고 비교 차량':'세대당 차량';
 $('auto-evolve').checked=stock?autoStockRepeat:autoEvolution;
 $('auto-evolve-label').textContent=stock?'자동 반복 주행':'자동 세대 진행';
 $('seed').disabled=stock;$('reroll').disabled=stock;
 $('roster-note').textContent=stock?'등록된 실제 세부 트림별로 한 대씩 모두 참가합니다. 차량 수와 사양은 자동으로 정해집니다.':'같은 차종의 실제 엔진·구동 조합을 추첨합니다. 낮은 출고 성능에 항목별 추가 예산과 더 많은 튜닝 단계가 주어집니다.';
}
function prepareRace(note,keepWatch=false,continuation=false){
 if(!continuation){
  running=false;fast=false;lastFrame=null;
  population=population.map((p,i)=>({...p,color:palette[i%palette.length]}));
  session=new ContinuousRace({circuit:currentCircuit(),entrants:population,seed:seedValue(),generation,stockRun,laps:Number($('laps').value),surface:$('surface').value,touristLane:$('tourist-lane').value,touristRepeat:$('tourist-repeat').value});
 }
 recorded=false;lastUI=-1;race=session.race;indicatorClockMs=0;advanceIndicatorClock(0);
 if(!keepWatch||!race.cars.some(c=>c.id===watch))watch=race.cars[0].id;
 inspectorKey='';imageId='';renderer.setRace(race,{preserveCamera:continuation});if(!continuation)renderer.setView(camera);camera=renderer.mode;
 if(continuation)renderer.advanceCamera(0,{watch,snap:true});
 const c=currentCircuit();$('tourist-lane-field').hidden=!race.entryRoute;$('circuit-quick').value=c.id;$('circuit-title').textContent=c.name;
 $('eau-rouge').hidden=c.id!=='spa';['overview','follow','follow-classic','top','eau-rouge','pits'].forEach(id=>$(id).setAttribute('aria-pressed',String(id===camera)));
 const env=window.TrackEnvironmentData?.[c.id];
 $('environment-note').replaceChildren(document.createTextNode(c.id==='de-20832'?'도로와 산비탈 높이는 라인란트팔츠 주정부의 1 m 지형 자료를 사용합니다. 숲과 초지는 지도·위성자료로 구분하고 실차 온보드로 대조했습니다. 개별 나무의 위치와 높이는 추정값입니다. ':env?.features?.length?'주변 환경: 사진·지도에서 확인한 구역과 기본 잔디·추정 배경 수목을 함께 표시합니다. 사진 밖의 식생 배치와 지형 높이는 시각적 추정입니다. ':'주변 환경: 기본 잔디와 추정 배경 수목을 표시합니다. 실제 식생 위치와 지형 높이를 측량한 자료는 아닙니다. '));
 const sourceLink=document.createElement('a');sourceLink.href='data/environment/README.md';sourceLink.textContent='사진 출처·재현 범위 ↗';$('environment-note').append(sourceLink);
 if(c.id==='de-20832'){
  const link=document.createElement('a');
  link.href='qa/nordschleife-reference.html';link.target='_blank';link.rel='noopener';
  link.textContent='온보드 30구간 보기 ↗';$('environment-note').append(' · ',link);
 }
 const boardSources=new Map((env?.metadata?.distanceBoards||[]).map(board=>[board.corner,board.sourceId]));
 for(const [corner,sourceId] of boardSources){
  const source=env.sources.find(item=>item.id===sourceId);
  if(!source?.url)continue;
  const link=document.createElement('a');link.href=source.url;link.textContent=corner+' 거리표 자료 ↗';
  $('environment-note').append(' · ',link);
 }
 $('pits').hidden=!renderer.pits?.focus;
 $('pit-note').replaceChildren(document.createTextNode(renderer.pits?.stats.features?'피트·서비스 시설: 실제 사진과 배치도를 참고한 근사 재구성입니다. 건물 높이와 세부 형태는 추정이며, 드라이빙센터의 대기·정비 구역은 레이스 피트와 구분합니다. ':'피트·서비스 시설: 위치가 확인된 자료가 충분하지 않아 시설을 임의로 배치하지 않았습니다. '));
 const pitLink=document.createElement('a');pitLink.href='data/pits/README.md';pitLink.textContent='피트 사진·시설별 출처 ↗';$('pit-note').append(pitLink);
 const distanceLabel=race.touristTiming?.format==='BTG'?'BTG '+(race.touristTiming.lengthM/1000).toFixed(1)+' km · 전체 ':race.touristTiming?'T13 풀랩 ':'지도 ';
 $('circuit-subtitle').textContent=c.country+' / '+c.nameEn+' / '+distanceLabel+(c.lengthM/1000).toFixed(3)+' km';
 $('circuit-description').textContent=[c.description,c.sourceNote].filter(Boolean).join(' ');
 $('map-source').href=c.sourceUrl;$('map-source').textContent=c.attribution||c.source;
 $('map-license').href=c.licenseUrl||(c.countryCode==='KR'?'data/LICENSE.ODbL-1.0.txt':'data/LICENSE.f1-circuits.txt');
 $('map-license').textContent=c.license||(c.countryCode==='KR'?'ODbL 1.0':'MIT');
 $('standings').replaceChildren();
 for(const car of race.cars){
  const row=document.createElement('tr');row.dataset.car=car.id;
  const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.dataset.watch=car.id;
  button.innerHTML='<span class="rank"></span><span class="car-dot"></span><span class="driver-name"></span><span class="car-race-number"></span>';
  const label=standingsLabel(car),model=document.createElement('span'),details=document.createElement('small');
  model.textContent=label.name;details.textContent=label.details;
  button.querySelector('.car-dot').style.background=car.color;button.querySelector('.driver-name').replaceChildren(model,details);
  button.querySelector('.car-race-number').textContent='#'+String(car.index+1).padStart(2,'0');
  button.setAttribute('aria-label',String(car.index+1)+'번 '+label.text+' 관찰');
  button.addEventListener('click',()=>selectCar(car.id));td.append(button);row.append(td);
  for(let i=0;i<4;i++)row.append(document.createElement('td'));$('standings').append(row);
 }
 updateElevation();updateUI();draw();if(note)tell(note);
 const modelId=race.cars[0]?.vehicleId;
 if(!ManufacturerModels.has(modelId)&&ManufacturerModels.canLoad(modelId)){
  ManufacturerModels.load(modelId);
 }
}
function updateModelStatus(){
 const id=$('vehicle-model').value,state=ManufacturerModels.getLoadState(id),ready=modelReady(),panel=$('model-status');
 panel.hidden=ready;$('stage').setAttribute('aria-busy',String(!ready&&state.status!=='error'));
 if(ready)return;
 const failed=state.status==='error';panel.dataset.state=failed?'error':'loading';
 const message=failed?'차량 외형을 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.':'차량 외형을 불러오는 중…';
 if($('model-status-text').textContent!==message)$('model-status-text').textContent=message;
 $('model-loading-indicator').hidden=failed;
 $('model-retry').hidden=!failed;
}
// Observe the selected model, not a particular race instance: reset/circuit
// changes during loading must still repaint the newly created race.
ManufacturerModels.subscribe(state=>{if(race&&state.id===$('vehicle-model').value){updateUI();draw();}});
function selectCar(id){
 if(watch!==id)race.finishShot=null;
 if(session.complete&&!running)finishGeneration();
 watch=id;inspectorKey='';updateElevation();updateUI();draw();
}
function draw(motionBlur=false){
 if(!race)return false;
 const blurred=renderer.render({watch,mode:camera,showLine:$('show-line').checked,motionBlur});
 const source=renderer.getModelInfo(),note=watching().spec.visualVariantNote||'',key=source.kind+'|'+source.label+'|'+note;
 const node=$('exterior-source');
 if(node.dataset.source!==key){
  node.dataset.source=key;node.replaceChildren(document.createTextNode(source.label+(note?' · '+note:'')));
  if(source.kind==='community-mesh'){
   const link=document.createElement('a');link.href='MODEL-SOURCES.md';link.target='_blank';link.rel='noopener';
   link.textContent=' · 제작자·CC BY 4.0·변경 내역 ↗';node.append(link);
  }
 }
 return blurred;
}
function setCamera(mode){renderer.setView(mode);camera=renderer.mode;['overview','follow','follow-classic','top','eau-rouge','pits'].forEach(id=>$(id).setAttribute('aria-pressed',String(id===camera)));draw();}
function updateElevation(){
 const t=race.track,car=watching(),points=t.points;$('elevation-plot').hidden=!t.hasElevation;
 $('elevation-origin').textContent=car.entry?'T13 기준 0 km':'출발 0 km';
 $('elevation-chart').setAttribute('aria-label',car.entry?'T13부터 한 바퀴의 고도. 세로선은 관찰 차량의 현재 위치입니다.':'출발선부터 한 바퀴까지의 지형 고도. 세로선은 선택 차량의 현재 위치입니다.');
 if(!t.hasElevation){$('elevation-range').textContent='고도 데이터 없음';return;}
 const low=t.elevationMin,high=t.elevationMax,range=Math.max(2,high-low);
 const coords=[...points,points[0]].map((p,i)=>(i/points.length*1000).toFixed(2)+','+(82-(p.z-low)/range*74).toFixed(2)),line='M'+coords.join(' L');
 $('elevation-line').setAttribute('d',line);$('elevation-area').setAttribute('d',line+' L1000,90 L0,90 Z');
 $('elevation-range').textContent=low.toFixed(0)+'–'+high.toFixed(0)+' m';$('elevation-gain').textContent='누적 상승 '+t.elevationGainM.toFixed(0)+' m';
 $('elevation-distance').textContent='선택 차량 주행선 '+(car.trackLength/1000).toFixed(3)+' km';
 if(t.elevationProfile?.id==='de-20832-dgm1'){
  const link=document.createElement('a');link.href=t.elevationProfile.sourceUrl;link.target='_blank';link.rel='noopener';link.textContent='라인란트팔츠 DGM1 · 원본 지형 격자 1 m';
  $('elevation-note').replaceChildren(link,document.createTextNode(' · 노면 고도는 4 m마다 추출했고, 교량 5곳은 양쪽 접속부 사이를 보간했습니다. 주변 사면은 약 10 m마다, 먼 산지는 80 m 격자로 표시합니다. © GeoBasis-DE / LVermGeoRP 2026, dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]'));
 }else if(t.elevationProfile){
  const link=document.createElement('a');link.href=t.elevationProfile.sourceUrl;link.target='_blank';link.rel='noopener';link.textContent='Spa 2026 공식 지도 · 거리별 고도';
  $('elevation-note').replaceChildren(link,document.createTextNode(' · 18개 측점 사이를 보간했습니다. 오 루주 391 m → 라디용 415 m. 측점 사이 경사·노면 캠버는 추정입니다.'));
 }else $('elevation-note').innerHTML='<a href="https://open-meteo.com/en/docs/elevation-api" target="_blank" rel="noopener">Copernicus DEM · Open-Meteo · 90 m 해상도</a> · 거리 기준 평활화. 실제 노면·교량 높이와 다를 수 있습니다.';
 if(t.elevationRefinement)$('elevation-note').append(document.createTextNode(' 태백 첫 오르막은 코너의 급격한 기울기 변화를 줄이도록 높이 상승을 접근 구간에 분산한 추정 노면입니다.'));
 $('elevation-note').append(document.createTextNode(' 3D 고저차 '+renderer.elevationScale+'배 · 고도와 경사는 주행 계산에 쓰는 노면 기준입니다.'));
}
function updateTuning(car){
 const p=car.entrant,spec=car.spec,key=p.uid+':'+generation+':'+JSON.stringify(p.levels);if(inspectorKey===key)return;inspectorKey=key;
 const q=E.quote({vehicleId:p.vehicleId,variantId:p.variantId,levels:p.levels,budget:p.budget}),stock=p.budget===0;
 $('tuning-generation').textContent=stock?'출고 상태':generation+'세대';$('budget-used').textContent=stock?'예산 없음':q.cost+' / '+p.budget+' 크레딧';
 $('credit-summary').textContent=stock?'사양 보정 예산도 적용하지 않습니다. 모든 튜닝은 0단계입니다.':'사양 보정 전용 예산 · '+E.CATEGORIES.map(c=>c.label+' '+(q.credits[c.id]||0)).join(' / ');
 $('tuning-note').textContent=stock?'출고 상태 비교 중에는 튜닝을 변경할 수 없습니다. 튜닝 예산을 선택하면 다시 조정할 수 있습니다.':'P는 가상 튜닝 크레딧입니다. 단계별 비용은 누적됩니다. 전용 보정 예산을 먼저 사용하며, 직접 변경하면 새 실험으로 평가합니다.';
 $('tuning-controls').replaceChildren();
 E.CATEGORIES.forEach(category=>{
  const id=category.id,row=document.createElement('div');row.className='tune-row';
  const label=document.createElement('label');label.className='tune-label';label.htmlFor='tune-'+id;
  const title=document.createElement('span');title.textContent=category.label;const select=document.createElement('select');select.id='tune-'+id;
  for(let level=0;level<=q.maxLevels[id];level++){
   const n=E.quote({vehicleId:p.vehicleId,variantId:p.variantId,levels:{...p.levels,[id]:level},budget:p.budget});
   const option=new Option(stock?'출고 상태 · 0단계':level+'단계 · '+n.costByCategory[id]+' P',String(level));option.disabled=!n.valid;select.append(option);
  }
  select.value=p.levels[id];select.disabled=stock;select.addEventListener('change',()=>editTuning(car.id,id,Number(select.value)));
  label.append(title,select);row.append(label);const meter=document.createElement('div');meter.className='tune-meter';
  for(let i=0;i<q.maxLevels[id];i++){const pip=document.createElement('i');if(i<p.levels[id])pip.className='active';meter.append(pip);}if(!stock)row.append(meter);
  const note=document.createElement('small');note.textContent=stock?'출고 사양 유지':'비용 '+q.costByCategory[id]+' · 보정 사용 '+(q.creditUsed[id]||0)+' / '+(q.credits[id]||0)+' · 최대 '+q.maxLevels[id]+'단계';row.append(note);$('tuning-controls').append(row);
 });
 const factory=p.factorySpec||p.baseSpec||{},dist=spec.frontWeightFraction??.5;
 const traits=[['엔진 / 모터',spec.engine||p.engine||p.variantLabel],['배기량',spec.displacementCc?spec.displacementCc.toLocaleString('ko-KR')+' cc':'전기 모터'],['앞 : 뒤 무게배분',Math.round(dist*100)+' : '+Math.round((1-dist)*100)+' (모형)'],['무게중심 높이',((spec.cgHeightM??.55)*100).toFixed(0)+' cm (모형)'],['출고 → 현재 출력',Math.round(factory.powerPs||p.factoryPowerPs||spec.powerPs)+' → '+Math.round(car.powerPs)+' PS'],['최고속도 한계',(car.theoreticalTopSpeed*3.6).toFixed(0)+' km/h (모형)'],['튜닝 단계',E.CATEGORIES.map(c=>p.levels[c.id]).join(' / ')],['보존 / 변이',({initial:'초기 추첨',elite:'최고 세팅 보존',offspring:'교배 · 돌연변이',immigrant:'새 사양 유입'}[p.lineage?.kind] || '직접 튜닝')]];
 const drivetrain=PowertrainProfiles.resolve(car);
 traits.splice(2,0,['변속기',drivetrain.transmissionLabel+(drivetrain.powertrainType==='hybrid'?' · 하이브리드':'')]);
 $('vehicle-traits').replaceChildren();traits.forEach(([k,v])=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;$('vehicle-traits').append(dt,dd);});
}
function editTuning(carId,id,level){
 if(stockMode())return;
 const index=race.cars.findIndex(c=>c.id===carId),old=population[index],levels={...old.levels,[id]:level};
 const q=E.quote({vehicleId:old.vehicleId,variantId:old.variantId,levels,budget:old.budget});
 if(!q.valid){inspectorKey='';updateUI();tell('예산 또는 이 사양의 최대 단계를 넘습니다.');return;}
 population[index]=E.createEntrant({...old,levels,generation:1,lineage:{kind:'manual',parents:[]}});generation=1;history=[];
 prepareRace('선택 차량의 튜닝을 적용했습니다. 현재 구성을 기준으로 새 진화 실험을 시작합니다.',true);
}
function historyUI(){
 const stock=stockMode();$('evolution-title').textContent=stock?'출고 상태 비교':'원메이크 튜닝 진화';
 $('generation-label').textContent=stock?'반복 주행':'현재 세대';$('generation-stat').textContent=stock?stockRun+'회차':generation;$('make-summary').textContent=vehicles.find(v=>v.id===$('vehicle-model').value).name+' · '+population.length+'대';
 const valid=history.filter(h=>Number.isFinite(h.best)),champion=valid.reduce((a,b)=>!a||b.best<a.best?b:a,null);
 $('champion-time').textContent=champion?fTime(champion.best):'—';
 $('improvement-stat').textContent=!stock&&champion&&valid[0]?((valid[0].best-champion.best)/valid[0].best*100).toFixed(2)+'%':'—';
 document.querySelector('.history-chart').classList.toggle('has-history',!stock&&valid.length>0);
 if(stock){$('history-path').setAttribute('d','');$('history-caption').textContent=champion?'출고 상태 최고 기록 · '+champion.variantLabel+' · '+fTime(champion.best):'세부 트림별 한 대씩 비교합니다. 자동 반복 주행을 끄면 완주 후 멈춥니다.';return;}
 if(valid.length){
  const min=Math.min(...valid.map(h=>h.best)),max=Math.max(...valid.map(h=>h.best)),range=Math.max(.5,max-min);
  const coords=valid.map((h,i)=>(10+i/Math.max(1,valid.length-1)*780).toFixed(2)+','+(8+(h.best-min)/range*48).toFixed(2));
  $('history-path').setAttribute('d','M'+coords.join(' L')+(valid.length===1?' l12,0':''));
  $('history-caption').textContent='1–'+history.at(-1).generation+'세대 · 플라잉 스타트 기준 · 최고 '+champion.generation+'세대 / '+champion.variantLabel+' / 단계 '+E.CATEGORIES.map(c=>champion.levels[c.id]).join('·');
 }else{$('history-path').setAttribute('d','');$('history-caption').textContent=history.length?'완주 기록이 없습니다. 다음 세대에서 세팅을 다시 탐색합니다.':'첫 세대를 평가하면 기록 변화가 나타납니다.';}
}
function recordEvaluation(results,completedGeneration=generation){
 const best=results.find(c=>c.finished),record={generation:completedGeneration,best:best?.finishTime??null,variantLabel:best?.entrant.variantLabel||'',levels:{...best?.entrant.levels},uid:best?.entrant.uid,finishers:results.filter(c=>c.finished).length};
 const index=history.findIndex(h=>h.generation===completedGeneration);if(index<0)history.push(record);else history[index]=record;
 return best;
}
function finishGeneration(){
 if(recorded||!session.complete)return;recorded=true;fast=false;running=false;
 const best=recordEvaluation(session.completeEvaluation());
 if(stockMode()){tell(best?'출고 상태 비교 완료 · '+best.entrant.variantLabel+' · '+fTime(best.finishTime):'출고 상태 비교에서 완주 차량이 없습니다.');return;}
 tell(best?generation+'세대 평가 완료 · #'+(best.index+1)+' '+best.entrant.variantLabel+' · '+fTime(best.finishTime)+' — 우수 세팅을 보존하고 다음 세대를 만들 수 있습니다.':'이번 세대는 완주 차량이 없습니다. 주행 거리를 기준으로 다음 세대를 선발합니다.');
}
function nextGeneration(auto=false){
 if(stockMode())return;
 if(!session.complete)return;finishGeneration();
 const next=E.breed(population,session.completeEvaluation(),{seed:(seedValue()+Math.imul(generation+1,104729))>>>0,generation:generation+1});generation++;population=next;
 prepareRace(generation+'세대 · 우수 세팅 보존 + 교배·돌연변이로 새 튜닝을 만들었습니다.');
 if(auto){running=true;updateUI();}
}
function updatePaintUI(car){
 const variantId=car.entrant?.variantId||car.spec?.variantId;
 const colors=window.VehiclePaints?.get(car.vehicleId,variantId||car.spec)||[],field=$('paint-field'),select=$('paint-color');
 field.hidden=!colors.length;if(!colors.length)return;
 const key=car.vehicleId+'|'+(variantId||'');
 if(select.dataset.vehicle!==key){select.replaceChildren(...colors.map(p=>new Option(p.name+(p.code?' · '+p.code:'')+(p.finish==='matte'&&!p.name.includes('무광')?' · 무광':''),p.id)));select.dataset.vehicle=key;}
 select.value=renderer.getPaintInfo(car)?.id||colors[0].id;
}
const ENTRY_PHASES = Object.freeze({
 approach:'차단기 접근', waiting:'차단기 대기', opening:'차단기 올라가는 중', released:'진입로 서행',
 outlap:'교량까지 이동', between:'BTG 구간 종료', returning:'차단기로 복귀', dnf:'주행 중단'
});
function entryLabel(car){
 if(car.flyingStart&&car.timingStartedAt===null&&!car.dnf)
  return '플라잉 스타트 · 출발선까지 '+Math.ceil(-car.distance)+' m';
 const entry=car.entry;
 if(entry && (entry.phase==='released'||entry.phase==='outlap')){
  if(entry.noiseZoneRemainingM!=null)return '소음 보호 30 km/h · '+Math.ceil(entry.noiseZoneRemainingM)+' m 남음';
  if(entry.rollingOn)return '제한 종료 · 60 km/h까지 가속';
  if(entry.phase==='outlap'&&entry.timing.format==='T13'){
   const pace=car.distance < -NordschleifeTouristRun.buildPaceM?'준비 주행':
    car.distance < -NordschleifeTouristRun.fullPaceM?'페이스 올리는 중':'플라잉 스타트';
   return pace+' · T13까지 '+Math.ceil(-car.distance)+' m';
  }
  if(entry.phase==='outlap')return '본선 가속 · 교량까지';
 }
 return car.entry && ENTRY_PHASES[car.entry.phase];
}
function updateTurnIndicator(car){
 const lamp=$('turn-indicator'),side=car.entry?.indicator;
 if(!side){
  if(!lamp.hidden){lamp.hidden=true;lamp.classList.remove('lit');}
  return;
 }
 if(lamp.hidden||lamp.dataset.side!==side){
  lamp.hidden=false;lamp.dataset.side=side;
  lamp.textContent=side==='left'?'◀':'▶';
  lamp.setAttribute('aria-label',side==='left'?'좌측 방향지시등':'우측 방향지시등');
 }
 lamp.classList.toggle('lit',car.entry.indicatorOn);
}
function updateTiming(car,leader){
 const format=car.entry?.timing.format,phase=entryLabel(car);
 $('tourist-hud').hidden=false;
 $('time-stat-label').textContent=format?'관찰 차량 '+format+' 누적':'관찰 차량 누적';
 const elapsed=race.elapsedForCar(car);
 $('time-stat').textContent=elapsed>0?fTime(elapsed):'00:00.000';
 $('lap-stat').textContent=leader.timingStartedAt===null?'계측 대기':Math.min(race.laps,leader.lap+1)+' / '+race.laps;
 const lapTime=race.lapElapsedForCar(car);
 const inLane=['approach','waiting','opening','released','returning'].includes(car.entry?.phase);
 const laneName=LANE_NAMES[car.entry?.lane];
 let status=phase||(format||'랩')+' · '+Math.min(race.laps,car.lap+1)+' / '+race.laps;
 if(inLane&&laneName)status=laneName+' · '+phase;
 if(car.finished)status=format?format+' 완주':'완주';
 if(car.dnf)status='주행 중단';
 $('tourist-phase').textContent=status;
 $('tourist-clock').textContent=lapTime>0?fTime(lapTime):'00:00.000';
 updateTurnIndicator(driving());
}
function updateUI(){
 if(!race)return;const order=race.standings(),car=watching(),leader=order[0],spec=car.spec,p=car.entrant,stock=stockMode(),ready=modelReady();
 updateModelStatus();
 updatePowertrainHUD(driving());updatePaintUI(car);
 $('start').textContent=session.complete?(stock?'↺ 같은 구성 재주행':'↺ 같은 세대 재주행'):running?'Ⅱ 일시정지':race.time>0?'▶ 계속 달리기':'▶ 레이스 시작';
 $('reset').textContent=stock?'↻ 같은 구성 재주행':'↻ 같은 세대 재주행';
 $('start').setAttribute('aria-pressed',String(running));$('start').disabled=!ready;$('step').disabled=!ready||session.complete;$('evaluate').disabled=!ready||session.complete||fast;$('evaluate').textContent=fast?'평가 중…':stock?'출고 성능 빠른 평가':'이번 세대 빠른 평가';
 $('next-generation').disabled=!ready||stock||!session.complete;$('race-status').textContent=!ready?'차량 외형 준비':session.complete?(stock?'출고 비교 완료':'세대 평가 완료'):fast?'빠른 평가 중':running?(session.finishPlaying?'완주 · 결승선 통과':'● 레이스 진행 중'):race.time>0?'일시정지':'출발 준비';
 updateTiming(car,leader);
 $('best-stat').textContent=fTime(Math.min(...race.cars.map(c=>c.bestLap||Infinity)));$('finish-stat').textContent=race.cars.filter(c=>c.finished).length+' / '+race.cars.length;
 const focus=$('standings').contains(document.activeElement)?document.activeElement:null;
 order.forEach((c,i)=>{const row=$('standings').querySelector('[data-car="'+c.id+'"]');row.classList.toggle('selected',c.id===car.id);row.querySelector('button').setAttribute('aria-pressed',String(c.id===car.id));row.querySelector('.rank').textContent=i+1;row.children[1].textContent=((c===car?driving():c).speed*3.6).toFixed(0)+' km/h';row.children[2].textContent=c.dnf?'중단':c.finished?'완주':entryLabel(c)||Math.min(race.laps,c.lap+1)+' / '+race.laps;row.children[3].textContent=fTime(c.bestLap);row.children[4].textContent=c.dnf?c.distance.toFixed(0)+' m':c.finished?fTime(c.finishTime):c.timingStartedAt===null?'계측 대기':i===0?'LEADER':'+'+Math.max(0,(race.progressForCar(leader)-race.progressForCar(c))*(c.entry?race.entryRoute.timedLength:race.track.centerlineLength)).toFixed(0)+' m';if($('standings').children[i]!==row)$('standings').insertBefore(row,$('standings').children[i]||null);});
 if(focus&&document.activeElement!==focus)focus.focus({preventScroll:true});
 $('watch-number').textContent=String(car.index+1).padStart(2,'0');$('watch-name').textContent=vehicles.find(v=>v.id===car.vehicleId).name;$('drive-stat').textContent={fwd:'전륜',rwd:'후륜',awd:'사륜'}[spec.factoryDrive]||spec.factoryDrive;
 $('trim-stat').textContent=p.variantLabel;$('velocity-stat').textContent=(driving().speed*3.6).toFixed(0);
 const phase=car.dnf?'dnf':car.finished?'finished':race.time===0?'ready':car.phase;
 $('phase-stat').textContent=entryLabel(car)||{ready:'출발 준비',finished:'완주',dnf:'주행 중단',accelerating:'가속 중',braking:'감속 중',cornering:'코너링',cruising:'속도 유지'}[phase]||'주행 중';$('phase-stat').dataset.phase=phase;
 $('car-progress').style.width=(car.finished?100:Math.max(0,race.progressForCar(car)%1)*100)+'%';$('power-stat').textContent=Math.round(car.powerPs)+' PS';$('mass-stat').textContent=Math.round(car.massKg).toLocaleString('ko-KR')+' kg';$('torque-stat').textContent=Math.round(car.torqueNm)+' Nm';$('last-lap-stat').textContent=fTime(car.lapTimes.at(-1));
 const pos=race.sampleForCar(driving(),driving().distance);$('elevation-stat').textContent=pos.elevation==null?'—':pos.elevation.toFixed(1)+' m';$('grade-stat').textContent=race.track.hasElevation?(pos.grade>=0?'+':'−')+Math.abs(pos.grade*100).toFixed(1)+'%':'—';
 const cursor=car.finished&&!car.entry&&!race.finishShot?1000:pos.centerS/race.track.centerlineLength*1000;$('elevation-cursor').setAttribute('x1',cursor);$('elevation-cursor').setAttribute('x2',cursor);
 $('vehicle-source').href=spec.sourceUrl||(window.CircuitVehicleSpecs||VehicleSpecs)[car.vehicleId].sourceUrl;$('vehicle-source').textContent='출고 사양 출처 ↗';
 if(imageId!==car.vehicleId){imageId=car.vehicleId;const art=VehicleArtwork[imageId];
  if(ManufacturerModels.requiresAsset(imageId)){const image=document.createElement('img');image.src='assets/reference/'+imageId+'-model-preview.png'+(['g70','supra'].includes(imageId)?'?v=20261027-handedness-2':['bmw_m2','gr86','k5'].includes(imageId)?'?v=20261019-finish-1':'');image.alt='';image.style.cssText='width:100%;height:100%;object-fit:contain';$('car-image').replaceChildren(image);}
  else if(art){const [x,y,w,h]=art.bounds;$('car-image').innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x-15,y-15,w+30,h+30].join(' ')+'"><image href="../evolving_vehicles/'+art.file+'" width="'+art.width+'" height="'+art.height+'"/></svg>';}
  else $('car-image').replaceChildren();
 }
 updateTuning(car);historyUI();
}
// Internal diagnostics only: thermal state remains available through
// render_game_to_text, without a public condition panel or per-frame DOM work.
function conditionSnapshot(car){return car.condition&&window.VehicleCondition?window.VehicleCondition.snapshot(car.condition):null;}
let powertrainHUDKey='';
function updatePowertrainHUD(car){
 const t=car.telemetry,hud=$('powertrain-hud'),hidden=!t||t.kind==='electric';
 if(hidden){if(powertrainHUDKey!=='hidden'){hud.hidden=true;powertrainHUDKey='hidden';}return;}
 const stopped=car.finished||car.dnf,gear=stopped?'—':t.gearLabel;
 const shifting=!stopped&&t.shifting,shiftDescription=shifting?(t.neutral?'수동 변속 중 · 동력 차단':'변속 중'):'';
 const lamps=stopped?0:t.shiftLights,cue=!stopped&&t.shiftCue,rpm=stopped?0:Math.round(t.rpmNormalized*100);
 const condition=car.condition&&window.VehicleCondition?window.VehicleCondition.snapshot(car.condition):null,batteryPower=condition?.power,flowScale=Math.max(1,condition?.powertrain?.batteryAssistLimitW||0,condition?.powertrain?.regenLimitW||0);
 const flow=stopped?0:Math.max(-1,Math.min(1,batteryPower?(batteryPower.batteryDischargeW-batteryPower.batteryChargeW)/flowScale:t.battery?.flow||0)),mode=flow<0?'charging':flow>0?'using':'idle',label={charging:'충전 중',using:'사용 중',idle:'대기'}[mode];
 const chargeWidth=(Math.max(0,-flow)*100).toFixed(1)+'%',useWidth=(Math.max(0,flow)*100).toFixed(1)+'%',flowValue=Math.round(flow*100);
 const name=vehicles.find(v=>v.id===car.vehicleId)?.name||car.name;
 const spec=car.entrant.factorySpec||car.spec,litres=(spec.displacementCc/1000).toFixed(1);
 const engine=spec.powertrainType==='diesel'?litres+'D':spec.powertrainType==='hybrid'?litres+' HEV':spec.powertrainType==='lpg'?litres+' LPG':litres+(/터보/.test(spec.engine||'')?'T':'');
 const variant='#'+String(car.index+1).padStart(2,'0')+' '+engine+' '+({fwd:'전륜',rwd:'후륜',awd:'사륜'}[spec.factoryDrive]||'');
 const engineRPM=!stopped&&t.gearSource==='physics'&&Number.isFinite(car.transmission?.rpm)?Math.round(car.transmission.rpm/10)*10:null;
 const rpmText=engineRPM===null?'— rpm':'≈ '+engineRPM.toLocaleString('en-US')+' rpm';
 const ngs=car.ngs,ngsVisible=!stopped&&!!ngs?.supported,ngsActive=ngsVisible&&ngs.active;
 const ngsText=ngsActive?'+'+Math.round(ngs.boostPs)+' PS · '+ngs.remainingSeconds.toFixed(1)+' s':ngsVisible&&ngs.cooldownSeconds>0?'재사용 '+Math.ceil(ngs.cooldownSeconds)+' s':'대기';
 const key=JSON.stringify([name,car.uid,car.entrant.variantId,variant,engineRPM,t.kind,!!stopped,gear,t.gear,!!shifting,!!t.neutral,lamps,cue,rpm,mode,chargeWidth,useWidth,flowValue,ngsVisible,ngsActive,ngsText]);
 if(key===powertrainHUDKey)return;powertrainHUDKey=key;hud.hidden=false;
 $('powertrain-car').textContent=name;hud.dataset.kind=t.kind;
 $('powertrain-variant').textContent=variant;$('powertrain-variant').title=car.entrant.variantLabel;
 $('powertrain-rpm').textContent=rpmText;hud.dataset.variantId=car.entrant.variantId;hud.dataset.uid=car.uid;
 $('gear-value').textContent=gear;$('gear-value').dataset.wide=String(gear.length>1);
 hud.dataset.shifting=String(!!shifting);$('gear-value').title=shiftDescription;
 $('gear-value').setAttribute('aria-label',stopped?'주행 종료':t.neutral?'변속 중 중립 · 동력 차단':(Number.isInteger(t.gear)?gear+'단':gear)+(shifting?' · 변속 중':''));
 [...$('shift-lights').children].forEach((lamp,i)=>lamp.classList.toggle('lit',i<lamps));
 $('shift-lights').setAttribute('aria-valuenow',rpm);$('shift-lights').setAttribute('aria-valuetext',stopped?'주행 종료':shiftDescription|| (cue?'변속 시점':lamps+'개 신호등 점등'));
 $('shift-cue').textContent=cue?'변속':t.gear===null?'회전 신호':'변속 신호';$('shift-cue').classList.toggle('shift-ready',cue);
 $('ngs-status').hidden=!ngsVisible;$('ngs-status').dataset.active=String(!!ngsActive);$('ngs-value').textContent=ngsText;
 $('hybrid-flow').hidden=t.kind!=='hybrid';
 $('hybrid-flow').dataset.mode=mode;$('battery-mode').textContent=label;
 $('charge-fill').style.width=chargeWidth;$('use-fill').style.width=useWidth;
 $('battery-flow').setAttribute('aria-valuenow',flowValue);$('battery-flow').setAttribute('aria-valuetext',label);
}
function simulate(seconds,rate=1){
 const transitions=session.step(seconds,{watchId:watch,auto:$('auto-evolve').checked&&(running||fast),rate,skipFinish:fast});
 if(transitions.length){
  if(fast){fast=false;running=true;}
  for(const t of transitions)recordEvaluation(t.results,t.completedGeneration);
  generation=session.generation;stockRun=session.stockRun;population=session.population;
  prepareRace(stockMode()?'출고 상태 '+stockRun+'회차 · 다음 측정을 시작합니다.':generation+'세대 · 다음 측정을 시작합니다.',true,true);
 }
 if(session.complete)finishGeneration();
}
function toggle(){if(!race||!modelReady())return;fast=false;if(session.complete)prepareRace(stockMode()?'같은 출고 사양으로 다시 달립니다.':'같은 세대와 같은 튜닝으로 다시 달립니다.',true);running=!running;lastFrame=null;updateUI();if(!running&&lastFrameBlurred)draw();}
// High-speed playback can request several simulated seconds from one animation frame.
// Run that work in small batches and yield for input and painting on slower devices.
function advancePlayback(delta) {
 const rate=Number($('speed').value);
 if(!fast && (rate<=4||session.finishPlaying)){simulate(delta*rate,rate);return;}
 const evaluating=fast, deadline=performance.now()+8;
 let remaining=evaluating?12:delta*rate;
 while(remaining>1e-9 && (evaluating?fast:running)){
  const batch=Math.min(remaining,8*TrackRace.FIXED_DT);
  simulate(batch,rate);
  remaining-=batch;
  if(performance.now()>=deadline)break;
 }
}
function advanceIndicatorClock(elapsedMs){
 if(!race.entryRoute)return;
 indicatorClockMs+=elapsedMs;
 for(const car of race.cars)NordschleifeTouristRun.setIndicatorClock(car.entry,indicatorClockMs);
}
function allowRoadBlur(timestamp, interval) {
 // RAF intervals include compositor delays. Learn the clean cadence while the
 // effect is off and give it a cooldown if enabling it makes frames slower.
 if (interval <= 0 || interval > 50) {
  recentFrameMs = cleanFrameMs;
  retryBlurAt = timestamp + 750;
  return false;
 }
 recentFrameMs += (interval - recentFrameMs) * .15;
 if (!lastFrameBlurred) cleanFrameMs += (interval - cleanFrameMs) * .15;
 else if (recentFrameMs > cleanFrameMs + Math.max(1, cleanFrameMs * .08)) retryBlurAt = timestamp + 1000;
 return timestamp >= retryBlurAt && recentFrameMs < 34 && interval < 36;
}
function frame(timestamp){
 const before=race.time,wasFinishing=session.finishPlaying;
 const elapsedMs=lastFrame===null?0:Math.max(0,timestamp-lastFrame);lastFrame=timestamp;
 // A slow renderer must not stretch the five-second finish. Visibility
 // changes reset lastFrame so time in another tab is never charged.
 const delta=Math.min(elapsedMs/1000,wasFinishing?5:.1);
 if(!manual && (fast||running)){advanceIndicatorClock(elapsedMs);advancePlayback(delta);}
 const displayTime=session.finishPlaying?race.finishShot.run.time:race.time;
 if(Math.abs(lastUI-displayTime)>.12||wasFinishing!==session.finishPlaying||session.complete&&lastUI!==displayTime){updateUI();lastUI=displayTime;}
 // Gear changes and an MT's neutral interval follow this render's physical
 // snapshot, independently of the slower roster/statistics refresh.
 updatePowertrainHUD(driving());
 if(driving().entry)updateTurnIndicator(driving());
 const cameraMoved=renderer.advanceCamera(delta,{watch,snap:fast||manual});
 if(running||fast||wasFinishing||before!==race.time||cameraMoved){
  const follow=camera==='follow-classic'||camera==='follow';
  lastFrameBlurred=draw(running&&!manual&&!fast&&follow&&allowRoadBlur(timestamp,elapsedMs));
 }
 requestAnimationFrame(frame);
}
async function fullscreen(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else if($('stage').classList.contains('fullscreen-fallback'))$('stage').classList.remove('fullscreen-fallback');else if($('stage').requestFullscreen)await $('stage').requestFullscreen();else $('stage').classList.add('fullscreen-fallback');}catch(_){$('stage').classList.toggle('fullscreen-fallback');}renderer.resize();draw();
}
$('start').addEventListener('click',toggle);
$('model-retry').addEventListener('click',()=>ManufacturerModels.load($('vehicle-model').value));
$('step').addEventListener('click',()=>{running=false;fast=false;simulate(1);renderer.advanceCamera(0,{watch,snap:true});updateUI();draw();});
$('reset').addEventListener('click',()=>prepareRace(stockMode()?'같은 출고 사양으로 다시 배치했습니다.':'같은 세대의 출고 사양과 튜닝으로 다시 배치했습니다.',true));
$('paint-color').addEventListener('change',()=>{renderer.setPaint(watching(),$('paint-color').value);updatePaintUI(watching());draw();});
$('evaluate').addEventListener('click',()=>{if(session.complete)return;running=false;fast=true;lastFrame=null;updateUI();});
$('next-generation').addEventListener('click',()=>nextGeneration(false));$('auto-evolve').addEventListener('change',()=>{const enabled=$('auto-evolve').checked;if(stockMode())autoStockRepeat=enabled;else autoEvolution=enabled;});
$('population-size').addEventListener('change',()=>{if(!stockMode()){paidPopulationSize=Number($('population-size').value);experiment();}});
$('vehicle-model').addEventListener('change',()=>{camera=DEFAULT_CAMERA;experiment();});
for(const id of ['budget','seed','circuit','laps','surface','tourist-lane','tourist-repeat'])$(id).addEventListener('change',()=>experiment());
$('circuit-quick').addEventListener('change',()=>{$('circuit').value=$('circuit-quick').value;experiment('서킷을 바꾸어 새 실험을 시작합니다.');});
$('reroll').addEventListener('click',()=>{$('seed').value=(seedValue()+104729)%2147483646||1;experiment('새 시드로 출고 사양과 튜닝 조합을 추첨했습니다.');});
['overview','follow','follow-classic','top','eau-rouge','pits'].forEach(id=>$(id).addEventListener('click',()=>setCamera(id)));
$('zoom-in').addEventListener('click',()=>{renderer.zoom(1.4);draw();});$('zoom-out').addEventListener('click',()=>{renderer.zoom(1/1.4);draw();});
$('orbit-mode').addEventListener('click',()=>renderer.setInteractionMode('orbit'));
$('pan-mode').addEventListener('click',()=>renderer.setInteractionMode('pan'));
$('recenter').addEventListener('click',()=>renderer.recenter());
$('show-line').addEventListener('change',()=>draw());$('fullscreen').addEventListener('click',fullscreen);
function setViewMenu(open,restoreFocus=false){$('map-controls').classList.toggle('is-open',open);$('view-menu-toggle').setAttribute('aria-expanded',String(open));if(restoreFocus)$('view-menu-toggle').focus();}
$('view-menu-toggle').addEventListener('click',()=>setViewMenu($('view-menu-toggle').getAttribute('aria-expanded')!=='true'));
$('map-controls').addEventListener('click',event=>{const button=event.target.closest('button');if(button&&!['zoom-in','zoom-out'].includes(button.id))setViewMenu(false,true);});
document.addEventListener('pointerdown',event=>{if(!event.target.closest('#map-controls,#view-menu-toggle'))setViewMenu(false);});

document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('view-menu-toggle').getAttribute('aria-expanded')==='true'){event.preventDefault();setViewMenu(false,true);return;}
 if(event.key==='Escape'&&document.fullscreenElement){event.preventDefault();document.exitFullscreen().catch(()=>{});}
 if(event.key==='Escape'&&$('stage').classList.contains('fullscreen-fallback')){$('stage').classList.remove('fullscreen-fallback');renderer.resize();draw();}
 if(event.target.closest('input,select,textarea,button,a,summary,[contenteditable]')||event.ctrlKey||event.metaKey||event.altKey)return;
 if(event.code==='Space'){event.preventDefault();toggle();}if(event.key.toLowerCase()==='f'){event.preventDefault();fullscreen();}
 if(document.activeElement===canvas&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();const dx=event.key==='ArrowLeft'?-25:event.key==='ArrowRight'?25:0,dy=event.key==='ArrowUp'?-18:event.key==='ArrowDown'?18:0;if(event.shiftKey||renderer.getState().interactionMode==='pan')renderer.pan(dx,dy);else renderer.orbit(dx,dy);draw();}
});
document.addEventListener('fullscreenchange',()=>{renderer.resize();draw();});document.addEventListener('visibilitychange',()=>{lastFrame=null;});new ResizeObserver(()=>{renderer.resize();draw();}).observe($('stage'));
new ResizeObserver(entries=>{for(const entry of entries)$('stage').style.setProperty('--powertrain-hud-height',entry.target.getBoundingClientRect().height+'px');}).observe($('powertrain-hud'));
window.advanceTime=milliseconds=>{
 if(!race)return;
 manual=true;let seconds=Math.max(0,Math.min(Number(milliseconds)||0,3600000))/1000;
 while(seconds>1e-7 && (fast||running)){
  const chunk=Math.min(seconds,.25);
  advanceIndicatorClock(chunk*1000);
  const rate=fast?256:Number($('speed').value);
  simulate(chunk*rate,rate);
  seconds-=chunk;
 }
 renderer.advanceCamera(0,{watch,snap:true});updateUI();draw();
};
window.render_game_to_text=()=>JSON.stringify(!race?{mode:'loading',circuit:currentCircuit().id}:{
 modelLoad:ManufacturerModels.getLoadState($('vehicle-model').value),
 watchPaint:renderer.getPaintInfo(watching()),
 mode:session.complete?'finished':fast?'evaluating':running?'racing':race.time>0?'paused':'ready',
 watchTelemetry:driving().telemetry,
 watchTransmission:driving().transmission||null,
 startCue:renderer.startCue||null,
 lapSeconds:race.lapElapsedForCar(watching()),elapsedSeconds:race.elapsedForCar(watching()),
 finishShot:race.finishShot?{playing:session.finishPlaying,elapsed:race.finishShot.elapsed,distanceM:driving().distance,speedKmh:driving().speed*3.6}:null,
 watchNGS:driving().ngs||null,
 watchCondition:conditionSnapshot(driving()),
 watchLapConditions:(watching().lapConditions||[]).slice(-5),
 watchIdentity:{uid:watching().uid,variantId:watching().entrant.variantId,variantLabel:watching().entrant.variantLabel,speedKmh:driving().speed*3.6},
 patrolLights:renderer.getPatrolInfo?.()||[],
 brakeLights:renderer.getBrakeInfo?.()||[],
 coordinateSystem:(race.entryRoute?'Gate access and '+race.touristTiming.format+' flying timing. ':'Untimed approach at negative distance. ')+'3D local metres: x east, y south, elevation AMSL. Performance-dependent per-car racing paths. Independent timed runs. Only the watched car is drawn.',
 tourist:watching().entry?{lane:watching().entry.lane,phase:watching().entry.phase,gateOpen:watching().entry.gateOpen,routeDistance:watching().entry.routeDistance,noiseZoneRemainingM:watching().entry.noiseZoneRemainingM,rollingOn:watching().entry.rollingOn,indicator:watching().entry.indicator,indicatorOn:watching().entry.indicatorOn,...watching().entry.timing,repeatMode:watching().entry.repeatMode,lapSeconds:race.lapElapsedForCar(watching()),elapsedSeconds:race.elapsedForCar(watching())}:null,
 evaluation:{start:race.entryRoute?'tourist-access':'flying',complete:session.evaluationComplete,automaticBlocked:session.automaticBlocked},
 guidance:race.finishShot||watching().entry&&watching().entry.phase!=='timed'?null:window.RacingGuidance?.preview(race,watching(),[watching().distance])[0],
 guidanceArrows:renderer.guidanceArrows||[],
 visualPath:DrivingPose.info(race,watching()),environment:renderer.environment?.stats||null,pitFacilities:renderer.pits?.stats||null,elevationProfile:race.track.elevationProfile||null,elevationRefinement:race.track.elevationRefinement||null,
 circuit:currentCircuit().id,vehicleId:$('vehicle-model').value,generation,seed:seedValue(),budget:Number($('budget').value),stockComparison:stockMode(),stockRun,lengthM:race.track.length,centerlineLengthM:race.track.centerlineLength||currentCircuit().lengthM,time:+race.time.toFixed(3),laps:race.laps,surface:race.surface,playback:Number($('speed').value),autoEvolve:!stockMode()&&$('auto-evolve').checked,autoRepeat:stockMode()&&$('auto-evolve').checked,watch,camera:renderer.getState(),showLine:$('show-line').checked,history:history.slice(-30),elevation:{available:race.track.hasElevation,minM:race.track.elevationMin,maxM:race.track.elevationMax},
 cars:race.standings().map((c,i)=>{const shown=c.id===watch?driving():c,p=race.sampleForCar(shown,shown.distance),v=DrivingPose.sampleCar(race,shown),e=c.entrant;return{id:c.id,uid:e.uid,vehicleId:c.vehicleId,variantId:e.variantId,variantLabel:e.variantLabel,position:i+1,condition:conditionSnapshot(c),lapConditions:(c.lapConditions||[]).slice(-5),serviceBrakeForceN:c.serviceBrakeForceN,regenBrakeForceN:c.regenBrakeForceN||0,frictionBrakeForceN:c.frictionBrakeForceN||0,levels:e.levels,credits:e.credits,cost:e.cost,budget:e.budget,maxLevels:e.maxLevels,massKg:c.massKg,powerPs:c.powerPs,drive:c.spec.factoryDrive,frontWeightFraction:c.spec.frontWeightFraction,x:+p.x.toFixed(2),y:+p.y.toFixed(2),elevationM:p.elevation,grade:p.grade,distanceM:+c.distance.toFixed(2),trackLengthM:c.trackLength,firstLapLengthM:c.firstLapLength,totalDistanceM:c.totalDistance,pathState:race.pathStateForCar(c),centerS:p.centerS,lineModel:c.racingLine?.method,linePerformance:c.racingLine?.performance,visual:{x:v.x,y:v.y,angle:v.angle},standingStart:c.standingStartDistance!==null,speedKmh:+(shown.speed*3.6).toFixed(1),entryLane:c.entry?.lane,entryPhase:c.entry?.phase,indicator:c.entry?.indicator,indicatorOn:c.entry?.indicatorOn,timingStartedAt:c.timingStartedAt,lapTimes:c.lapTimes,bestLap:c.bestLap,finished:c.finished,finishTime:c.finishTime,dnf:c.dnf};})
});
await experiment();renderer.resize();draw();requestAnimationFrame(frame);
})();
