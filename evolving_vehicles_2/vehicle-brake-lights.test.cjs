'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib'),{createHash}=require('node:crypto');
const Brake=require('./vehicle-brake-lights.js'),Wheels=require('./vehicle-wheels.js'),DRL=require('./vehicle-drl.js'),Paint=require('./vehicle-paint-materials.js');
const ids=['staria','ioniq5','santafe','morning','k5','carnival','g80','torres','g70','supra','bmw_m2','avante_n','gr86'],fixtures=new Map();
function load(id){
 if(fixtures.has(id))return fixtures.get(id);
 let data;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'assets/models',id+'-runtime.js'),'utf8'),{ManufacturerModels:{registerCompressed:s=>data=JSON.parse(zlib.gunzipSync(Buffer.from(s,'base64')))}});
 const unpack=p=>{const v=Buffer.from(p.vertices,'base64'),i=Buffer.from(p.indices,'base64'),I=p.indexType===2?Uint16Array:Uint32Array;return {...p,texture:p.texture??data.textures?.[p.textureIndex],vertices:new Float32Array(v.buffer,v.byteOffset,v.length/4),indices:new I(i.buffer,i.byteOffset,i.length/I.BYTES_PER_ELEMENT)};};
 data.primitives=data.primitives.map(unpack);if(data.fallbackPrimitives)data.fallbackPrimitives=data.fallbackPrimitives.map(unpack);
 data=Paint.prepare(DRL.prepare(Wheels.prepare(data)));fixtures.set(id,data);return data;
}
const lampParts=d=>(d.primitives||[]).filter(p=>p.brakeLight);
function digest(parts){const h=createHash('sha256');for(const p of parts){h.update(Buffer.from(p.vertices.buffer,p.vertices.byteOffset,p.vertices.byteLength));h.update(Buffer.from(p.indices.buffer,p.indices.byteOffset,p.indices.byteLength));h.update(JSON.stringify([p.color,p.alpha,p.material,p.paint,p.texture]));}return h.digest('hex');}
function moments(parts){const sums=Array(16).fill(0);let count=0;for(const p of parts)for(const i of p.indices){count++;for(let j=0;j<8;j++){const x=p.vertices[i*8+j];sums[j]+=x;sums[j+8]+=x*x;}}return {count,sums};}
test('the twelve selectable bodies and archived Torres have bounded rear stop geometry in main and every supplied LOD',()=>{
 for(const id of ids){const source=load(id),out=Brake.prepare(source);assert.equal(Brake.prepare(source),out,id+' source cached');assert.equal(Brake.prepare(out),out,id+' idempotent');
  for(const key of ['primitives','fallbackPrimitives']){if(!source[key])continue;const lamps=out[key].filter(p=>p.brakeLight);assert.ok(lamps.length,id+' '+key+' stop lamps');let left=false,right=false;
   for(const p of lamps){assert.equal(p.brakeLight.vehicle,id);assert.ok(Object.isFrozen(p.brakeLight));assert.ok(!p.paint&&!p.wheel&&!p.drl,id+' not paint, wheel or front DRL');assert.ok(['stop','high-mount'].includes(p.brakeLight.role));assert.ok(p.indices.length>0&&p.indices.length%3===0);
    for(const i of p.indices){assert.ok(i<p.vertices.length/8);const x=p.vertices[i*8],y=p.vertices[i*8+1],z=p.vertices[i*8+2];assert.ok(Number.isFinite(x+y+z));assert.ok(x<-.5,id+' behind cabin/front lamps');assert.ok(z>.65,id+' no low bumper reflector/fog lamp');if(p.brakeLight.role==='stop'){left||=y<-.3;right||=y>.3;}}
   }assert.ok(left&&right,id+' both outer sides');
  }
 }
});
test('the twelve real meshes preserve source bytes, every indexed vertex/normal/UV and unrelated part identity',()=>{
 for(const id of ids.filter(id=>id!=='torres')){const source=load(id);for(const key of ['primitives','fallbackPrimitives']){if(!source[key])continue;const before=digest(source[key]),out=Brake.prepare(source)[key];assert.equal(digest(source[key]),before,id+' immutable source');
   const names=new Set(out.filter(p=>p.brakeLight&&!p.brakeLight.overlay||p.positionLamp||p.opticalCover||p.turnReflector).map(p=>p.name).filter(name=>source[key].some(p=>p.name===name))),old=source[key].filter(p=>names.has(p.name)),next=out.filter(p=>!p.brakeLight?.overlay&&names.has(p.name));const a=moments(old),b=moments(next);
   assert.equal(a.count,b.count,id+' exact source triangle count');for(let i=0;i<a.sums.length;i++)assert.ok(Math.abs(a.sums[i]-b.sums[i])<Math.max(1e-5,Math.abs(a.sums[i])*1e-10),id+' indexed component '+i);
   for(const p of source[key])if(!names.has(p.name)||p.wheel||p.drl||p.paint)assert.ok(out.includes(p),id+' unrelated source identity '+p.name);
   for(const p of out.filter(p=>p.brakeLight&&!p.brakeLight.overlay&&!p.brakeLight.emissionMap)){const original=source[key].find(q=>q.name===p.name&&q.materialName===p.materialName&&q.color===p.color);assert.ok(original,id+' original part');for(const field of ['material','paint','alpha','texture','textureIndex','photoProjected'])assert.equal(p[field],original[field],id+' appearance retained '+field);assert.equal(p.color,original.color,id+' original color reference');}
  }}
});
test('F87 daytime guide, lower service brake and upper brake-force chamber use distinct original faces',()=>{
 const data=Brake.prepare(load('bmw_m2'));
 for(const key of ['primitives','fallbackPrimitives']){
  const parts=data[key],tail=parts.filter(p=>p.positionLamp);
  assert.equal(tail.length,1);assert.ok(tail[0].sourceParts.every(s=>s.name==='pPlane22'));
  assert.equal(tail[0].material,4);assert.match(tail[0].texture,/bmw-f87-rear-optics/);
  const stopMap=parts.find(p=>p.brakeLight?.emissionMap);
  assert.equal(stopMap.texture,tail[0].texture);assert.ok(stopMap.textureOpaque);
  for(const [y,z] of [[.5155,.779],[.6325,.784],[.7265,.794]])assert.ok(stopMap.brakeLight.sampleEmission(y,z)>.99);
  assert.ok(stopMap.brakeLight.sampleEmission(.57,.782)<.4,'original optical cavities keep darker intervals');assert.ok(!tail[0].brakeLight&&tail[0].color[0]>.85);
  for(const p of parts.filter(p=>p.brakeLight)){
   const upper=p.sourceParts.every(s=>['red_08','red_09','r_glass_04'].includes(s.name));
   assert.ok(upper||p.sourceParts.every(s=>['red_02','r_glass_02'].includes(s.name)));
   assert.equal(p.brakeLight.minDeceleration,upper?5:undefined);
  }
  assert.ok(parts.some(p=>p.opticalCover&&p.sourceParts.every(s=>s.name==='glass_02')&&!p.brakeLight),'clear reverse window');
 }
});
test('rear reverse lamps, amber turn parts, bumper reflectors and shared front guides are never tagged',()=>{
 const exclusions={
  staria:p=>p.materialName==='TrimRed',
  ioniq5:p=>p.name==='STOCK_BODYKIT'&&p.materialName==='REDREFLECTOR'||p.materialName==='WHITEATLAS',
  santafe:p=>/^(reardirect|rearfog)/.test(p.name)||p.name==='Object139.002',
  morning:p=>p.materialName==='Lights_red'||/Bumper_Rear/.test(p.name),
  k5:p=>p.name==='lights rear_red_0 | rear bumper details_red_0',
  carnival:p=>p.name==='RL signal'||p.materialName==='RL ref2'||p.materialName==='RL bumper',
  g80:p=>p.materialName==='LGT_R_BACKUP_REF',
  g70:p=>['Material__279','Material__289','Material__290','Material__291','Material__292','Material__307'].includes(p.materialName),
  supra:p=>['tailight.002','tailight.003','tailight.005','WebSim_reverse_lamp_lenses'].includes(p.materialName),
  avante_n:p=>/_Reflectors$|_RedBadges$|_DRLs$/.test(p.materialName||''),
  gr86:p=>p.materialName==='Ln3Mtl'||!!p.drl
 };
 for(const [id,predicate]of Object.entries(exclusions)){const source=load(id),out=Brake.prepare(source);const check=source.primitives.filter(predicate);assert.ok(check.length,id+' real exclusion fixture');for(const p of check){assert.ok(out.primitives.includes(p),id+' excluded identity '+p.name);assert.ok(!p.brakeLight);}}
 const bmw=Brake.prepare(load('bmw_m2'));for(const key of ['primitives','fallbackPrimitives']){const tagged=bmw[key].filter(p=>p.brakeLight);for(const p of tagged)assert.ok(p.sourceParts.every(s=>/^(red_|r_glass_0[24]$)/.test(s.name)),'only red original emitters or lenses');const amber=bmw[key].filter(p=>(p.sourceParts||[]).some(s=>s.name==='orange_01'||s.name==='o_glass_01'));assert.ok(amber.length);assert.ok(amber.every(p=>!p.brakeLight),'amber source and lens retained but not illuminated');}
});
test('opaque outer stop lenses emit without changing their OFF opacity or illuminating clear inner sections',()=>{
 for(const id of ['gr86','avante_n','bmw_m2','k5','g80']){const source=load(id),out=Brake.prepare(source);for(const key of ['primitives','fallbackPrimitives']){if(!out[key])continue;const covers=out[key].filter(p=>p.brakeLight?.cover||p.brakeLight?.overlay);assert.ok(covers.length,id+' '+key+' actual visible covers');for(const p of covers.filter(p=>!p.brakeLight.overlay)){const original=source[key].find(q=>q.name===p.name&&q.materialName===p.materialName);assert.equal(p.alpha,original.alpha,id+' OFF opacity');if(!p.brakeLight.emissionMap)assert.equal(p.texture,original.texture,id+' OFF texture');}
   if(id==='gr86')for(const p of covers)for(let t=0;t<p.indices.length;t+=3){const q=[0,1,2].map(j=>p.indices[t+j]*8),y=q.reduce((n,k)=>n+p.vertices[k+1],0)/3,z=q.reduce((n,k)=>n+p.vertices[k+2],0)/3;assert.ok(!(Math.abs(y)<.64&&z>.785&&z<.83),'central clear rectangle remains unlit');}
   if(id==='avante_n')for(const p of covers)for(let t=0;t<p.indices.length;t+=3){const q=[0,1,2].map(j=>p.indices[t+j]*8);assert.ok(q.reduce((n,k)=>n+p.vertices[k+2],0)/3>.82,'lower reverse/turn lenses remain unlit');}
  }}
});
test('identified central high stop strips are retained without inventing missing source lamps',()=>{
 for(const id of ['staria','ioniq5','santafe','morning','carnival','supra','avante_n','gr86']){const out=Brake.prepare(load(id)),high=lampParts(out).filter(p=>p.brakeLight.role==='high-mount');assert.ok(high.length,id+' high stop');for(const p of high)for(const i of p.indices){assert.ok(Math.abs(p.vertices[i*8+1])<.42,id+' central');assert.ok(p.vertices[i*8+2]>.9,id+' above tail lamps');}}
});
test('fitted stop guides preserve the original optical silhouette and never turn a whole lens into an emitter',()=>{
 for(const id of ['g70','staria','ioniq5','santafe','morning','carnival','k5','supra','avante_n']){
  const out=Brake.prepare(load(id));
  for(const key of ['primitives','fallbackPrimitives']){if(!out[key])continue;
   const parts=out[key],guides=parts.filter(p=>p.brakeLight&&!p.brakeLight.cover&&!p.brakeLight.overlay);
   const projected=parts.filter(p=>p.brakeLight?.overlay&&!p.brakeLight.restingLens);assert.ok(projected.length,id+' '+key+' fitted lamps');
   const points=new Set(guides.flatMap(p=>Array.from(p.indices,i=>p.vertices[i*8+1].toFixed(5)+','+p.vertices[i*8+2].toFixed(5))));
   for(const p of projected){assert.equal(p.texture,null);assert.equal(p.alpha,1);assert.ok(p.name.endsWith('-stop-lens'));
    for(const i of p.indices){const v=p.vertices;assert.ok(points.has(v[i*8+1].toFixed(5)+','+v[i*8+2].toFixed(5)),id+' exact source guide silhouette');}
   }
  }
 }
 for(const p of lampParts(Brake.prepare(load('g80')))){assert.equal(p.brakeLight.boost,0);assert.equal(p.brakeLight.restScale,1);assert.ok(!p.brakeLight.overlay,'G80 existing LED appearance retained');}
});
test('G70 shows a steady C-shaped tail guide and three separate brake blades behind each cover in both LODs',()=>{
 const model=Brake.prepare(load('g70'));
 for(const key of ['primitives','fallbackPrimitives']){
  const lamps=model[key].filter(p=>p.brakeLight?.overlay&&p.brakeLight.role==='stop');
  assert.equal(lamps.length,2,key+' steady and braking surfaces');
  const tail=lamps.find(p=>p.brakeLight.position),stops=lamps.find(p=>!p.brakeLight.position);
  assert.ok(tail&&stops);assert.ok(tail.color[0]>.5&&tail.color[0]<.8&&tail.color[1]<.1);
  const span=b=>b.max[1]-b.min[1];
  const c=DRL.componentMask(tail,b=>span(b)>.18),blades=DRL.componentMask(stops,b=>span(b)<.10);
  assert.ok(c.some(Boolean));assert.ok(blades.every(Boolean));
  for(const p of lamps)for(const i of p.indices)assert.ok(p.vertices[8*i+2]>.71,'lower clear turn/reverse lens stays unlit by service brake');
 }
});
test('G70 high-mounted LED follows the top centre of each actual backlight and stays dark when released',()=>{
 const model=Brake.prepare(load('g70'));
 for(const key of ['primitives','fallbackPrimitives']){
  const parts=model[key],high=parts.filter(p=>p.brakeLight?.role==='high-mount');
  assert.equal(high.length,1);const lamp=high[0],glass=parts.find(p=>p.name==='Object_35'),v=glass.vertices;
  if(key==='fallbackPrimitives'){
   const covers=(p,x,y)=>{
    for(let j=0;j<p.indices.length;j+=3){
     const [a,b,c]=Array.from(p.indices.subarray(j,j+3),n=>8*n),g=p.vertices;
     const bx=g[b]-g[a],by=g[b+1]-g[a+1],cx=g[c]-g[a],cy=g[c+1]-g[a+1],den=bx*cy-by*cx;
     if(Math.abs(den)<1e-11)continue;
     const dx=x-g[a],dy=y-g[a+1],u=(dx*cy-dy*cx)/den,t=(bx*dy-by*dx)/den;
     if(u>=0&&t>=0&&u+t<=1&&g[a+2]+u*(g[b+2]-g[a+2])+t*(g[c+2]-g[a+2])>1.2)return true;
    }
    return false;
   };
   const pane=Brake.canvasSurface(glass,'g70');
   assert.ok(covers(glass,-1.19,.035)&&!covers(pane,-1.19,.035)&&covers(lamp,-1.19,.035),'the Canvas lens fills the window opening');
   assert.ok(covers(pane,-1.19,.25),'surrounding glass remains intact');
  }
  assert.ok(lamp.brakeLight.restingLens&&!lamp.brakeLight.position&&lamp.color[0]<.15);
  assert.equal(Brake.intensity({brakeLightState:{intensity:0}},lamp.brakeLight),0);
  assert.equal(Brake.intensity({brakeLightState:{intensity:1}},lamp.brakeLight),1);
  for(let i=0;i<lamp.vertices.length;i+=8){
   const [x,y,z]=lamp.vertices.subarray(i,i+3);assert.ok(Math.abs(y)<.214&&z>1.22&&x> -1.218&&x< -1.16);
   let highest=-Infinity;
   for(let j=0;j<glass.indices.length;j+=3){
    const [a,b,c]=Array.from(glass.indices.subarray(j,j+3),n=>8*n);
    const bx=v[b]-v[a],by=v[b+1]-v[a+1],cx=v[c]-v[a],cy=v[c+1]-v[a+1],den=bx*cy-by*cx;
    if(Math.abs(den)<1e-11)continue;
    const dx=x-v[a],dy=y-v[a+1],u=(dx*cy-dy*cx)/den,t=(bx*dy-by*dx)/den;
    if(u>=-.0002&&t>=-.0002&&u+t<=1.0002)highest=Math.max(highest,v[a+2]+u*(v[b+2]-v[a+2])+t*(v[c+2]-v[a+2]));
   }
   assert.ok(z-highest>0&&z-highest<.001,key+' lens is flush with its own window');
  }
 }
});
test('Torres adds only small photo-aligned stop overlays and preserves its complete photographic source',()=>{
 const source=load('torres'),before=digest(source.primitives),out=Brake.prepare(source),lamps=lampParts(out);assert.equal(digest(source.primitives),before);assert.equal(out.photoProjection,source.photoProjection);for(const p of source.primitives)assert.ok(out.primitives.includes(p));
 assert.equal(lamps.length,7);assert.equal(lamps.filter(p=>p.brakeLight.role==='stop').length,6);assert.equal(lamps.filter(p=>p.brakeLight.role==='high-mount').length,1);assert.deepEqual(out.brakeLightOverlays,lamps);assert.equal(lamps.reduce((n,p)=>n+p.triangles,0),136);
 let area=0;for(const p of lamps){assert.equal(p.brakeLight.overlay,true);assert.equal(p.photoProjected,false);assert.equal(p.texture,null);for(let t=0;t<p.indices.length;t+=3){const v=[0,1,2].map(j=>Array.from(p.vertices.subarray(p.indices[t+j]*8,p.indices[t+j]*8+3))),u=v[1].map((x,i)=>x-v[0][i]),w=v[2].map((x,i)=>x-v[0][i]);area+=Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0])/2;}}
 assert.ok(area>.005&&area<.06,'small lamps, not a replacement tail panel: '+area);
 const c=source.photoProjection.cameras.reduce((a,b)=>a.eye[0]<b.eye[0]?a:b),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0),rects=[[461,333,465,369],[469,333,473,369],[477,333,481,369],[959,333,963,369],[967,333,971,369],[975,333,979,369],[635,121,806,125]];
 for(const [j,p]of lamps.entries()){const [x0,y0,x1,y1]=rects[j];for(let i=0;i<p.vertices.length;i+=8){const v=[p.vertices[i]+.004,p.vertices[i+1],p.vertices[i+2]].map((x,k)=>x+(c.offset?.[k]||0)),depth=c.distance-dot(c.eye,v),x=(c.center[0]+c.focal*dot(c.right,v)/depth)/c.width*1440,y=(c.center[1]-c.focal*dot(c.up,v)/depth)/c.height*729;assert.ok(x>=x0-.002&&x<=x1+.002&&y>=y0-.002&&y<=y1+.002,'overlay exactly follows calibrated source photo region');}}
});
test('unknown models, absent photos and malformed source partitions fail closed without guessing lamps',()=>{
 for(const id of ['grandeur','avante','ray','musso_ev','porter2','unknown']){const d={id,primitives:[]};assert.equal(Brake.prepare(d),d);}
 assert.equal(Brake.prepare(null),null);assert.equal(Brake.prepare(undefined),undefined);
 const torres={id:'torres',primitives:[]};assert.equal(Brake.prepare(torres).primitives.length,0);
 const p={name:'red_01 | orange_01',materialName:'MAT_BACKLIGHT',material:4,vertices:new Float32Array(24),indices:new Uint16Array([0,1,2]),sourceParts:[{name:'red_01',triangles:2}]};const source={id:'bmw_m2',primitives:[p]};assert.equal(Brake.prepare(source).primitives[0],p);assert.equal(p.brakeLight,undefined);
});
