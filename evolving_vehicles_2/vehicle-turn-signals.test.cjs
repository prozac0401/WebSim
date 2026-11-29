'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');
require('./assets/models/turn-signal-depths');
require('./vehicle-drl');require('./vehicle-turn-signal-kia');require('./vehicle-turn-signal-hyundai');require('./vehicle-turn-signal-fleet');
require('./vehicle-details');
const lights=require('./vehicle-turn-signals'),shell=require('./vehicle-meshes');
// WebGL emits directly from indexed lens ranges. create().faces contains
// only the independent shell lenses or fitted guides still required.
function visibleOptics(mesh,asset,direction){
  const native=asset?mesh.manufacturer?.primitives:mesh.manufacturer?.fallbackPrimitives;
  const overlays=lights.create({entry:{indicator:direction,indicatorOn:true}},mesh,asset).faces;
  const result=Array.from(overlays),side=direction==='left'?-1:1,covered=new Set();
  for(const p of native||[])for(const range of p.turnRanges||[]){
    if(range.side*Math.sign(mesh.modelScale[1])!==side)continue;
    covered.add(range.part);
    for(let i=range.first;i<range.first+range.count;i+=3){
      const vertices=Array.from(p.indices.subarray(i,i+3),index=>Object.fromEntries(['x','y','z'].map((k,n)=>[k,(p.vertices[index*8+n]+mesh.modelOffset[n])*mesh.modelScale[n]])));
      result.push({part:range.part,vertices});
    }
  }
  assert(!overlays.some(f=>covered.has(f.part)),'a native lens must not also get a traced line');
  return result;
}
function check(mesh,asset){
  const car={entry:{indicator:'left',indicatorOn:false},brakeLightState:{intensity:1}};
  assert.equal(lights.create(car,mesh,asset),null);
  for(const [indicator,sign] of [['left',-1],['right',1]]){
    Object.assign(car.entry,{indicator,indicatorOn:true});
    const lit=lights.create(car,mesh,asset);
    const id=mesh.metadata.id,faces=visibleOptics(mesh,asset,indicator);
    const repeater=id==='g80'||id==='gr86'?'fender-indicator':'mirror-indicator';
    assert.deepEqual([...new Set(faces.map(f=>f.part))].sort(),[repeater,'front-indicator','rear-indicator'].sort(),id+' '+indicator);
    for(const f of faces)for(const p of f.vertices){
      assert(p.y*sign>0,indicator+' only');
      if(f.part==='rear-indicator')assert(p.x<-mesh.length*.24);
      else if(f.part==='front-indicator')assert(p.x>mesh.length*.24);
      else assert(p.y*sign>mesh.width*.32,id+' side lens on flank');
      assert(p.z>0&&p.z<mesh.height);
      if(f.fill){
        const brightFront=f.part==='front-indicator'&&['santafe','ioniq5','carnival','k5','morning','staria'].includes(id);
        const brightRear=(id==='morning'||id==='k5')&&f.part==='rear-indicator';
        const tuned=!asset&&(brightFront||brightRear||id==='g80'&&f.part!==repeater);
        assert.equal(f.fill,tuned?'#ffca43':'#ffad18');
      }
    }
    car.entry.indicatorOn=false;assert.equal(lights.create(car,mesh,asset),null);
    car.entry.indicatorOn=true;assert.strictEqual(lights.create(car,mesh,asset),lit,'reuse GPU overlay across blinks');
  }
  car.entry.indicator=null;assert.equal(lights.create(car,mesh,asset),null);
}
test('both lamp clusters follow the selected side and current displayed phase for every reference-built shell',()=>{
  for(const id of Object.keys(shell.MODELS))check(shell.create(id),false);
});
test('STARIA shell fills only the rear pixel columns from inboard to outboard and resets each blink',()=>{
  const tourist=require('./nordschleife-tourist-run'),mesh=shell.create('staria');
  for(const indicator of ['left','right']){
    const car={entry:{indicator,indicatorSinceMs:1000}};
    let inner,frontAndMirror;
    for(const [offset,expected] of [[0,[0]],[75,[0,2]],[150,[0,2,4]],[359,[0,2,4]],[360,[]],[720,[0]]]){
      tourist.setIndicatorClock(car.entry,1000+offset);
      const overlay=lights.create(car,mesh,false);
      if(!expected.length){assert.equal(overlay,null);continue;}
      const rear=overlay.faces.filter(f=>f.part==='rear-indicator');
      assert.deepEqual([...new Set(rear.map(f=>f.stage))].sort(),expected);
      const fixed=overlay.faces.filter(f=>f.part!=='rear-indicator');
      const front=fixed.filter(f=>f.part==='front-indicator');
      assert.equal(front.length,4,'two upper shell lenses per side, each split into two triangles');
      assert(front.every(f=>mesh.faces.some(base=>base.part==='front-indicator'&&base.vertices===f.vertices)),'same recessed lens vertices in the on/off states');
      if(!inner){inner=overlay;frontAndMirror=fixed;}
      assert.deepEqual(fixed,frontAndMirror,'front and mirror fill at the first stage');
      if(offset===720)assert.strictEqual(overlay,inner,'next cycle reuses the first stage');
      assert.strictEqual(lights.create(car,mesh,false),overlay,'paused frame is stable');
    }
  }
});
test('every selectable native body puts the three lamps on the selected side in WebGL and Canvas',()=>{
  const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
  for(const id of ['gr86','supra','staria','santafe','ioniq5','g70','g80','morning','avante_n','bmw_m2','carnival','k5']){
    const ctx=vm.createContext({atob,Uint8Array,Uint16Array,Uint32Array,Float32Array,Blob,Response,DecompressionStream,
      VehicleTurnSignals:lights,VehicleWheels:require('./vehicle-wheels'),VehicleDRL:require('./vehicle-drl'),VehicleBrakeLights:require('./vehicle-brake-lights'),VehicleMeshes:shell});
    vm.runInContext(read('manufacturer-models.js'),ctx);
    let packed;vm.runInNewContext(read('assets/models/'+id+'-runtime.js'),{ManufacturerModels:{register:m=>{packed=m;},registerCompressed:s=>{packed=JSON.parse(zlib.gunzipSync(Buffer.from(s,'base64')));}}});
    ctx.ManufacturerModels.register(packed);
    const b=packed.bounds;
    const mesh=ctx.ManufacturerModels.create(id,{lengthMm:(b.max[0]-b.min[0])*1000,widthMm:shell.MODELS[id]?.width*1000||1850,heightMm:(b.max[2]-b.min[2])*1000},'#bcbcb7');
    check(mesh,true);check(mesh,false);
    const lit=visibleOptics(mesh,true,'left');
    const lamps=part=>lit.filter(f=>f.part===part).flatMap(f=>f.vertices);
    if(id==='g80'){
      const z=lamps('fender-indicator').map(p=>p.z);
      assert(z.some(h=>h<.71)&&z.some(h=>h>.73)&&z.every(h=>h<.713||h>.724),'two separate fender bands');
      const rear=lamps('rear-indicator').map(p=>p.z);
      assert(rear.some(h=>h<.80)&&rear.some(h=>h>.82)&&rear.every(h=>h<.804||h>.818),'upper and lower rear turn slots with a dark gap');
    }
    if(id==='gr86'){
      for(const level of ['primitives','fallbackPrimitives']){
        const parts=mesh.manufacturer[level],tail=parts.find(p=>p.name==='ZN8 rear position C'),stop=parts.find(p=>p.name==='ZN8 outer stop sector');
        assert(tail?.positionLamp&&!tail.turnRanges&&!tail.brakeLight&&tail.triangles<500,'steady red fitted perimeter');
        const cover=parts.find(p=>p.name==='Object_11'&&p.opticalCover);
        for(let n=0;n<tail.vertices.length;n+=8*7){
          const [x,y,z]=tail.vertices.subarray(n,n+3);let nearest=Infinity;
          for(let t=0;t<cover.indices.length;t+=3){
            const [a,b,c]=Array.from(cover.indices.subarray(t,t+3),j=>cover.vertices.subarray(j*8,j*8+3));
            const by=b[1]-a[1],bz=b[2]-a[2],cy=c[1]-a[1],cz=c[2]-a[2],det=by*cz-bz*cy;
            if(Math.abs(det)<1e-10)continue;
            const u=((y-a[1])*cz-(z-a[2])*cy)/det,v=(by*(z-a[2])-bz*(y-a[1]))/det;
            if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)nearest=Math.min(nearest,a[0]+u*(b[0]-a[0])+v*(c[0]-a[0]));
          }
          assert(Math.abs(x-nearest-.003)<.00002,'running light stays within the clear cover at either LOD');
        }
        assert(stop?.brakeLight?.overlay&&!stop.turnRanges&&stop.triangles===24,'separate outboard stop sectors');
        const gaps=[.504,.54,.575];
        const turn=parts.find(p=>p.materialName==='Fari0051Mtl');
        for(const r of turn.turnRanges){
          const groups=new Set();
          for(const i of turn.indices.subarray(r.first,r.first+r.count)){
            const y=Math.abs(turn.vertices[i*8+1]);
            groups.add(gaps.filter(x=>y>x+.003).length);
            assert(y>.47&&y<.62,'clear turn cells inside the running-light outline');
          }
          assert.equal(groups.size,4,'four separate rear LED cups per side');
        }
        assert(parts.filter(p=>p.opticalCover).length>=2,'both outer cover and inner turn glass transmit light');
      }
      assert(mesh.faces.some(f=>f.fill==='#ff110b'&&f.material==='light'),'actual Canvas mesh carries the steady illuminated red C');
      assert(lamps('fender-indicator').every(p=>p.x>1.54&&Math.abs(p.y)>.82),'ahead of front wheel');
      assert(lamps('front-indicator').every(p=>Math.abs(p.y)>.49&&Math.abs(p.y)<.58&&p.z>.60&&p.z<.68),'only the small inboard front optic');
      assert(!mesh.manufacturer.primitives.some(p=>p.drl&&p.turnRanges),'white clearance guide stays separate');
    }
    if(id==='morning'){
      const front=lamps('front-indicator'),rear=lamps('rear-indicator');
      assert(front.every(p=>Math.abs(p.y)>.37&&Math.abs(p.y)<.60&&p.z>.72&&p.z<.79),'diagonal cells below the white guide');
      // Cast from the native cell through its actual clear cover, both
      // head-on and at 45 degrees. A floating decal would miss or lie ahead.
      const cover=mesh.manufacturer.primitives.find(p=>p.name==='Ext_headlights_GTL_glassclear001');
      const cells=mesh.manufacturer.primitives.find(p=>p.name==='Ext_headlights_GTL_chrome__squares001');
      assert(!cover.turnRanges);
      for(const range of cells.turnRanges.filter(r=>r.side)){
        for(let j=range.first;j<range.first+range.count;j+=3){
          const center=[0,1,2].map(axis=>[0,1,2].reduce((n,k)=>n+cells.vertices[8*cells.indices[j+k]+axis]/3,0));
          for(const slope of [0,range.side]){
            const u=center[1]-slope*center[0],v=center[2];
            let gap=Infinity;
            for(let t=0;t<cover.indices.length;t+=3){
              const [a,b,c]=[0,1,2].map(k=>{
                const n=cover.indices[t+k]*8,x=cover.vertices[n];return [x,cover.vertices[n+1]-slope*x,cover.vertices[n+2]];
              });
              const du=b[1]-a[1],dv=b[2]-a[2],eu=c[1]-a[1],ev=c[2]-a[2],den=du*ev-dv*eu;
              if(Math.abs(den)<1e-10)continue;
              const q=((u-a[1])*ev-(v-a[2])*eu)/den,h=(du*(v-a[2])-dv*(u-a[1]))/den;
              if(q<0||h<0||q+h>1)continue;
              const dx=a[0]+q*(b[0]-a[0])+h*(c[0]-a[0])-center[0];
              if(dx>0)gap=Math.min(gap,dx*Math.hypot(1,slope));
            }
            assert(gap>.004&&gap<.032,'Morning emitter behind glass on its own side');
          }
        }
      }
      const bands=[[.64,.654],[.655,.667],[.668,.680]];
      assert(bands.every(([lo,hi])=>rear.some(p=>Math.abs(p.y)>lo&&Math.abs(p.y)<hi)),'all three rear reflector flutes');
      assert(rear.every(p=>bands.some(([lo,hi])=>Math.abs(p.y)>lo&&Math.abs(p.y)<hi)&&p.z>.75&&p.z<.89),'lower flutes only, with two dark gaps');
      const flutes=mesh.manufacturer.primitives.find(p=>p.name==='Ext_GTL_taillights_chrome__squares001');
      const rearCover=mesh.manufacturer.primitives.find(p=>p.name==='Ext_GTL_taillights_glassclear1001');
      for(let i=0,k=0;i<flutes.vertices.length;i+=8,k+=3){
        const [x,sourceY,z]=flutes.vertices.subarray(i,i+3),y=flutes.turnPositions[k+1];
        const center=Math.abs(sourceY)<.655?.648:Math.abs(sourceY)<.667?.661:.674;
        assert(Math.abs(y-sourceY)<.0021&&Math.abs(Math.abs(y)-center)<.0062,'the lit bevel remains within its own flute');
        assert.equal(flutes.turnPositions[k+2],z);
        let outer=Infinity;
        for(let t=0;t<rearCover.indices.length;t+=3){
          const [a,b,c]=Array.from(rearCover.indices.subarray(t,t+3),j=>rearCover.vertices.subarray(j*8,j*8+3));
          const by=b[1]-a[1],bz=b[2]-a[2],cy=c[1]-a[1],cz=c[2]-a[2],det=by*cz-bz*cy;
          if(Math.abs(det)<1e-12)continue;
          const u=((y-a[1])*cz-(z-a[2])*cy)/det,v=(by*(z-a[2])-bz*(y-a[1]))/det;
          if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)outer=Math.min(outer,a[0]+u*(b[0]-a[0])+v*(c[0]-a[0]));
        }
        assert(Math.abs(outer-flutes.turnPositions[k]-.0007)<.00002,'the active flute reaches its own curved window');
        assert(x>outer+.002&&x<outer+.014,'the resting reflector sits inside the sealed lamp');
      }
      assert(!flutes.brakeLight&&!rearCover.turnRanges,'the red lamp and casing remain independent');
    }
    if(id==='bmw_m2'){
      assert(lamps('front-indicator').every(p=>Math.abs(p.y)>.70&&Math.abs(p.y)<.83&&p.z>.60&&p.z<.77),'outside the corona rings');
      for(const level of ['primitives','fallbackPrimitives']){
        const parts=mesh.manufacturer[level],ranges=parts.flatMap(p=>p.turnRanges||[]);
        for(const side of [-1,1]){
          for(const sign of [-1,1])assert.ok(ranges.some(r=>r.side===side&&r.part==='front-indicator'&&Math.sign(r.bulb?.[3])===sign),level+' includes the separate PY21W cap and reflector');
          assert.ok(ranges.some(r=>r.side===side&&r.part==='rear-indicator'&&r.bulb?.[3]>0));
        }
        assert.ok(parts.every(p=>!(p.drl||p.positionLamp||p.opticalCover||p.brakeLight)||!p.turnRanges),'the four white coronas, steady red L, brake and reversing light are independent');
      }
      assert(lamps('rear-indicator').every(p=>Math.abs(p.y)>.55&&Math.abs(p.y)<.75&&p.z>.82&&p.z<.95),'amber lens inside the rear cluster');
    }
    if(id==='supra'){
      for(const level of ['primitives','fallbackPrimitives']){
        const parts=mesh.manufacturer[level],guide=parts.find(p=>p.name==='Object_60');
        assert(guide.drl&&guide.turnRanges.every(r=>r.side&&r.part==='front-indicator'),'one source conductor switches between white and amber');
        const diffuser=parts.find(p=>p.name==='Object_70'&&p.materialName==='headlight.007');
        assert.ok(diffuser&&!diffuser.drl&&diffuser.material===3.25,'the molded diffuser retains its original resting finish');
        for(const side of [-1,1]){
          const faces=diffuser.turnRanges.filter(r=>r.side===side&&r.part==='front-indicator');
          assert.ok(faces.length&&faces.every(r=>r.count>0),'both molded diffusers switch with their LED cores');
        }
        assert.equal(diffuser.turnRanges.reduce((sum,r)=>sum+r.count,0),diffuser.indices.length);
        const projectors=parts.find(p=>p.name==='Object_59'),cover=parts.find(p=>p.drlCover);
        assert(projectors&&!projectors.drl&&!projectors.turnRanges&&projectors.material===3,'separate low/high beams rest between flashes');
        assert(cover?.name.includes('_headlampCover')&&cover.alpha<.2&&!cover.turnRanges,'original cover stays transparent');
      }
      assert.equal(lights.create({entry:{indicator:'left',indicatorOn:true}},{metadata:{id},faces:[]},false),null,'no floating lights while waiting for the required body');
      assert(lamps('mirror-indicator').every(p=>p.x<.19&&p.x>.035&&p.z>.93),'actual mirror cover');
      const wedge=lamps('rear-indicator');
      assert(wedge.every(v=>v.x< -1.89&&Math.abs(v.y)>.54&&Math.abs(v.y)<.70),'inside the outer red horseshoe');
      assert(Math.max(...wedge.map(v=>v.z))-Math.min(...wedge.map(v=>v.z))>.045,'full-height tapered turn wedge');
    }
    if(id==='g70')assert(lamps('front-indicator').every(p=>p.z<.51),'bumper lamp below headlight');
    if(id==='santafe'||id==='ioniq5'||id==='staria'){
      const tint={staria:[1,.84,.17,-1],santafe:[1,.77,.095,-1],ioniq5:[1,.855,.055,-1]}[id];
      for(const p of mesh.manufacturer.primitives)for(const r of p.turnRanges||[]){
        if(r.part==='front-indicator'){
          assert.deepEqual(Array.from(r.bulb),tint,id+' calibrated amber only during its active range');
          if(id!=='staria'){
            assert.ok(p.drl,id+' selects the original white LED face');
            assert.deepEqual(Array.from(p.color),[.93,.965,1],id+' normal running signature stays white');
          }
        }else if(r.side)assert.equal(r.bulb,undefined,id+' keeps rear and mirror emission');
      }
    }
    if(id==='ioniq5'||id==='santafe'){
      const windows=mesh.manufacturer.primitives.filter(p=>p.turnPositions);
      const names=id==='ioniq5'?['STOCK_LIGHTS']:['Box016','Box040','Object014','Object140'];
      assert.deepEqual(Array.from(windows,p=>p.name).sort(),names,'only the original front apertures widen during their active blink');
      for(const p of windows){
        let spread=0,mounted=0;
        for(let i=0,j=0;i<p.vertices.length;i+=8,j+=3){
          const dx=p.turnPositions[j]-p.vertices[i];
          const dy=Math.abs(p.turnPositions[j+1]-p.vertices[i+1]),dz=Math.abs(p.turnPositions[j+2]-p.vertices[i+2]);
          assert.ok(dy<=.003501&&dz<=.003501,'the aperture edges stay within 3.5 mm of the source light');
          spread=Math.max(spread,dy,dz);
          if(id==='ioniq5')assert.equal(dx,0,'both U banks retain their different projector recesses');
          else if(dx>.002)mounted++;
        }
        assert.ok(spread>.002);
        if(id==='santafe')assert.ok(mounted>p.turnPositions.length/6,'most active H vertices are seated at the headlamp glazing');
      }
    }
    if(id==='staria'){
      assert(lamps('front-indicator').every(p=>p.z<.84),'headlight bank beneath upper running light');
      const cups=mesh.manufacturer.primitives.find(p=>p.turnRanges?.some(r=>r.part==='front-indicator'));
      assert.equal(cups.materialName,'Chrome','both original upper reflector cups emit');
      assert.equal(cups.alpha,1);
      assert.deepEqual(Array.from(cups.turnRanges).filter(r=>r.side).map(r=>r.count/3),[94,96],'both complete source reflectors on either side');
      const cell=mesh.manufacturer.primitives.find(p=>p.name===cups.name&&p.materialName==='Glass');
      assert(cell.alpha>0&&cell.alpha<.3,'white/off uses the clear source domes');
      assert.deepEqual(Array.from(cell.turnRanges,r=>r.side),[-1,0,1]);
      for(const range of cell.turnRanges.filter(r=>r.side)){
        const spans=[[],[]];
        for(const i of cell.indices.subarray(range.first,range.first+range.count)){
          const y=cell.vertices[i*8+1],z=cell.vertices[i*8+2];
          assert.equal(Math.sign(y),range.side);
          assert(z>.731&&z<.80,'lower headlight cells never flash');
          spans[Math.abs(y)<.738?0:1].push(Math.abs(y));
        }
        assert(spans.every(ys=>Math.max(...ys)-Math.min(...ys)>.06),'each original upper dome fills across its lens');
      }
      const cover=mesh.manufacturer.primitives.find(p=>p.name==='VARIANTGROUP_HYBRID_BODYKIT'&&p.materialName==='Glass');
      assert(cover&&!cover.turnRanges,'shared outer glazing remains clear');
      const pixels=mesh.manufacturer.primitives.find(p=>p.turnRanges?.some(r=>r.part==='rear-indicator'));
      for(const side of [-1,1]){
        const ranges=pixels.turnRanges.filter(r=>r.side===side&&r.part==='rear-indicator');
        assert.deepEqual(ranges.map(r=>r.stage),[0,1,2,3,4],'five ordered native pixel columns');
        let inner=0;
        for(const range of ranges){
          const indices=pixels.indices.subarray(range.first,range.first+range.count);
          const y=indices.reduce((sum,i)=>sum+Math.abs(pixels.vertices[i*8+1]),0)/indices.length;
          assert(y>inner,'each successive column moves away from the tailgate');inner=y;
        }
      }
    }
    if(id==='santafe'){
      const parts=mesh.manufacturer.primitives;
      const front=parts.filter(p=>p.turnRanges?.some(r=>r.part==='front-indicator'));
      assert.ok(front.every(p=>p.drl),'daytime and amber share the same H optical surfaces');
      for(const name of ['Box016','Box040','Object014','Object140']){
        assert.ok(front.some(p=>p.name===name),'the four filled fields and centre diffuser on each side light up');
      }
      const guide=parts.find(p=>p.fittedTurnLens==='mx5-kr');
      assert.ok(guide);assert.ok(guide.color.every(c=>c>.4&&c<.55),'unlit clear strip is neutral');
      // Both edges can touch the housing while a straight chord still falls
      // behind its bulging centre. Probe the visible face through the fold.
      const frontDepth=(surfaces,y,z)=>{
        let nearest=Infinity;
        for(const p of surfaces)for(let i=0;i<p.indices.length;i+=3){
          const v=p.vertices,a=p.indices[i]*8,b=p.indices[i+1]*8,c=p.indices[i+2]*8;
          const by=v[b+1]-v[a+1],bz=v[b+2]-v[a+2],cy=v[c+1]-v[a+1],cz=v[c+2]-v[a+2];
          const d=by*cz-bz*cy;if(Math.abs(d)<1e-11)continue;
          const dy=y-v[a+1],dz=z-v[a+2],u=(dy*cz-dz*cy)/d,h=(by*dz-bz*dy)/d;
          if(u>=0&&h>=0&&u+h<=1)nearest=Math.min(nearest,v[a]+u*(v[b]-v[a])+h*(v[c]-v[a]));
        }
        return nearest;
      };
      const frames=parts.filter(p=>p.domesticLampFrame);
      for(const side of [-1,1])for(let n=0;n<12;n++)for(const across of [.18,.5,.82]){
        const y=.33+.039*n,z=.634-.016*(y-.322)-.0115*across;
        const frame=frontDepth(frames,side*y,z),surface=frontDepth([guide],side*y,z);
        assert.ok(Math.abs((frame-surface)-.0007)<1e-5,'whole turn strip clears its own curved housing at all 72 probes');
      }
      const reflectors=parts.filter(p=>p.domesticReflector);
      assert.equal(reflectors.length,1);assert.equal(parts.filter(p=>p.domesticLampFrame).length,4);
      const lens=reflectors[0],vs=lens.vertices;
      for(let i=0;i<vs.length;i+=8){
        const y=Math.abs(vs[i+1]);assert.ok(y<=.57801||y>=.58399,'molded recess separates the two red fields');
        assert.ok(vs[i+2]<.615&&vs[i+2]>.58,'red reflectors stay below the turn rail');
        assert.ok(Math.abs(Math.hypot(vs[i+3],vs[i+4],vs[i+5])-1)<1e-5);
      }
      assert.ok(reflectors.every(p=>p.material===2&&p.alpha===1&&p.color[0]>10*p.color[1]&&!p.turnRanges&&!p.brakeLight),'both red reflector faces remain passive through every turn and brake phase');
      for(const direction of ['left','right'])for(const native of [true,false]){
        const v=visibleOptics(mesh,native,direction).filter(f=>f.part==='rear-indicator').flatMap(f=>f.vertices);
        const y=v.map(p=>Math.abs(p.y)),z=v.map(p=>p.z);
        assert.ok(Math.max(...y)-Math.min(...y)>.44,'long Korean bumper rail on '+direction);
        assert.ok(Math.max(...z)-Math.min(...z)<.035&&Math.min(...z)>.55&&Math.max(...z)<.64,'thin upper edge of the bumper cluster');
      }
      assert.deepEqual(lights.prepare(mesh.manufacturer).primitives.filter(p=>p.fittedTurnLens),[guide],'repeated preparation retains a single existing strip');
      // Moving each source cover longitudinally must move every sampled point
      // by exactly the same amount while preserving the designed y/z footprint.
      const covers=parts.filter(p=>/^reardirect_set1_(?:coverglass|innerglass)/.test(p.name)).map(p=>{
        const vertices=p.vertices.slice();for(let i=0;i<vertices.length;i+=8)vertices[i]+=.02;
        return {...p,vertices};
      });
      const shifted=lights.prepare({...mesh.manufacturer,primitives:covers}).primitives.find(p=>p.fittedTurnLens);
      for(let i=0;i<guide.vertices.length;i+=8){
        assert.ok(Math.abs(shifted.vertices[i]-guide.vertices[i]-.02)<1e-5);
        assert.equal(shifted.vertices[i+1],guide.vertices[i+1]);assert.equal(shifted.vertices[i+2],guide.vertices[i+2]);
      }
    }
    const stored=globalThis.VehicleTurnSignalDepths[id];
    assert.equal(stored[0],mesh.sourceAsset.triangles);
    const samples=lights.bakeDepths(mesh,'left',true),baked=Buffer.from(stored[1],'base64');
    assert.equal(baked.length,2*samples.length);
    samples.forEach((sample,i)=>assert.equal(sample,baked.readUInt16LE(2*i),id+' baked depth'));
  }
});


test('G80 shell keeps the two head and tail signal rows bright on their own faces and preserves the fender repeater',()=>{
  const mesh=shell.create('g80',{lengthMm:5005,widthMm:1925,heightMm:1465},'#eeeeee');
  for(const [direction,sign] of [['left',-1],['right',1]]){
    const car={entry:{indicator:direction,indicatorOn:true},brakeLightState:{intensity:1}};
    const lit=lights.create(car,mesh,false).faces;
    for(const part of ['front-indicator','rear-indicator']){
      const rest=mesh.faces.filter(f=>f.part===part&&f.vertices.every(p=>p.y*sign>0));
      const turns=lit.filter(f=>f.part===part);
      assert.equal(turns.length,rest.length);
      assert.ok(turns.length>4);
      const z=turns.map(f=>f.vertices.reduce((sum,p)=>sum+p.z,0)/f.vertices.length);
      assert.ok(Math.max(...z)-Math.min(...z)>.06,'both separate lamp rows are present');
      assert.ok(turns.every((f,i)=>f.vertices===rest[i].vertices&&f.fill===rest[i].turnFill&&f.fill!==rest[i].fill));
      assert.ok(turns.every(f=>parseInt(f.fill.slice(3,5),16)>=195),'compensated amber brightness survives projection');
    }
    const fenders=lit.filter(f=>f.part==='fender-indicator');
    assert.ok(fenders.length&&fenders.every(f=>f.fill==='#ffad18'));
    car.entry.indicatorOn=false;
    assert.equal(lights.create(car,mesh,false),null);
  }
});
