/* Visible indicator lenses in the vehicle's metric frame (+X nose, +Y right).
 * The presentation clock owns the blink; cached overlays contain geometry only.
 * Native guides are traced in released asset metres. See data/VEHICLE-TURN-SIGNALS.md. */
(function(root){
  'use strict';
  const cache=new WeakMap();
  const brightFrontShells=new Set(['santafe','ioniq5','carnival','k5','morning','staria']);
  const front=(w,...line)=>({part:'front-indicator',w,line});
  const rear=(w,...line)=>({part:'rear-indicator',w,line});
  const mirror=(w,...line)=>({part:'mirror-indicator',w,line});
  const fender=(w,...line)=>({part:'fender-indicator',w,line});
  // Front and rear pairs are |y|/z. Repeaters are x/z. Each polyline lies
  // within its own lens, including the separate cells and the two G80 bands.
  const profiles={
    supra:{size:[4.38,1.297],lamps:[
      front(.019,.31,.532,.48,.54,.63,.568,.73,.60,.797,.643),
      // The Y245320C02 turn wedge sits inside the red horseshoe. Trace both
      // edges of Object_11, whose width changes by approximately 5 cm.
      {part:'rear-indicator',edges:[[.552,.793,.797],[.571,.774,.800],[.611,.758,.801],
        [.635,.752,.798],[.661,.745,.790],[.677,.742,.761],[.687,.744,.747]]},
      mirror(.013,.050,.961,.106,.958,.17,.949)]},
    gr86:{size:[4.265,1.30],lamps:[
      front(.024,.486,.59,.58,.596,.68,.623,.737,.651,.753,.71),
      rear(.035,.468,.788,.55,.798,.613,.804),fender(.026,1.569,.525,1.586,.496,1.623,.441,1.641,.406)]},
    g70:{size:[4.73,1.371],lamps:[
      front(.033,.673,.397,.724,.412,.777,.451),
      rear(.031,.57,.717,.63,.725,.731,.74),mirror(.015,.54,.93,.615,.933,.693,.929)]},
    g80:{size:[5.016,1.491],lamps:[
      front(.014,.58,.632,.72,.64,.83,.647,.884,.647),front(.014,.647,.686,.76,.698,.884,.703),
      rear(.010,.406,.786,.590,.786),rear(.010,.607,.786,.737,.790,.829,.792),
      rear(.011,.375,.831,.600,.833),rear(.011,.617,.833,.737,.835,.829,.837),
      fender(.014,1.035,.745,1.214,.741,1.38,.739),fender(.014,1.037,.697,1.17,.692,1.30,.691)]},
    bmw_m2:{size:[4.468,1.428],lamps:[
      front(.035,.731,.701,.766,.718,.798,.73),rear(.045,.588,.857,.656,.887,.717,.905),
      mirror(.014,.413,1.015,.504,1.013,.59,1.008)]},
    avante_n:{size:[4.675,1.406],lamps:[
      front(.029,.444,.605,.487,.604,.526,.599),rear(.036,.538,.772,.624,.765,.700,.759),
      mirror(.012,.58,.955,.633,.955,.673,.951)]},
    k5:{size:[4.905,1.499],lamps:[
      front(.018,.492,.696,.673,.727,.789,.752,.822,.811),
      front(.019,.785,.747,.773,.703,.794,.659,.792,.61),
      rear(.025,.524,.923,.646,.918,.74,.914),mirror(.014,.552,1.014,.63,1.01,.702,1.004)]},
    carnival:{size:[5.172,1.798],lamps:[
      front(.019,.348,.967,.591,.973,.797,.974,.866,.989,.877,.95,.864,.865,.86,.735),
      ...[.981,1.021,1.062].map(z=>rear(.018,.773,z,.811,z+.006)),
      mirror(.014,.83,1.244,.884,1.244,.948,1.236)]},
    santafe:{size:[4.841,1.781],lamps:[
      front(.03,.564,.851,.575,.976),front(.024,.588,.91,.748,.919),front(.03,.786,.844,.798,.975),
      rear(.0115,.322,.628,.551,.624,.776,.621),mirror(.015,.61,1.27,.655,1.264,.706,1.253)]},
    ioniq5:{size:[4.655,1.636],lamps:[
      front(.018,.465,.78,.465,.734,.593,.734,.593,.78),
      front(.018,.675,.794,.675,.747,.822,.752,.822,.798),
      ...[.597,.644,.691,.738].map(y=>rear(.038,y-.015,.965,y+.015,.965)),
      mirror(.011,.543,1.106,.614,1.105,.675,1.104)]},
    staria:{size:[5.261,1.99],lamps:[
      ...[.691,.745,.799].map(y=>front(.032,y-.016,.772,y+.016,.777)),
      ...[.944,.994,1.044].map(z=>rear(.032,.756,z,.835,z+.001)),
      mirror(.017,1.024,1.327,1.1,1.322,1.154,1.316)]},
    morning:{size:[3.598,1.504],lamps:[
      front(.021,.452,.749,.57,.766,.66,.812,.69,.85),
      rear(.017,.581,.987,.649,.987,.692,.987),rear(.024,.681,.975,.685,.9,.689,.796),
      mirror(.013,.534,.983,.580,.979,.628,.972)]},
    torres:{size:[4.723,1.739],lamps:[
      front(.022,.512,.849,.59,.851,.624,.895,.832,.913),
      rear(.026,.666,1.108,.753,1.109,.827,1.114),mirror(.017,.525,1.211,.59,1.21,.652,1.206)]}
  };
  // The archived photo models can still be opened by older saved races.
  const archived={
    grandeur:[[.51,.91,.81,.91],[.54,.86,.81,.86],[.58,.997,.70,.99]],
    avante:[[.52,.78,.76,.80],[.65,.83,.77,.83],[.65,1.04,.75,1.04]],
    ray:[[.53,.85,.695,.85],[.57,.91,.68,.91],[.70,1.11,.83,1.10]],
    musso_ev:[[.565,1.012,.821,1.02],[.68,.947,.837,.948],[.76,1.22,.89,1.21]],
    porter2:[[.66,.96,.79,.96],[.665,.64,.785,.64],[1.88,1.395,1.94,1.389]]
  };
  for(const [id,[a,b,c]] of Object.entries(archived)){
    profiles[id]={size:({grandeur:[5.018,1.463],avante:[4.768,1.414],ray:[3.629,1.689],musso_ev:[5.189,1.757],porter2:[5.17,1.97]})[id],
      lamps:[front(.033,...a),rear(.036,...b),mirror(.015,...c)]};
  }

  // Group the existing indices once. Unlit primitives still use a single draw
  // and the same vertex buffer, UVs, normals and triangle count as the source.
  function prepare(data){
    const recipes=(root.KiaTurnSignalOptics||{})[data.id]||(root.HyundaiTurnSignalOptics||{})[data.id]||(root.FleetTurnSignalOptics||{})[data.id];
    if(!recipes)return data;
    const midY=(data.bounds.min[1]+data.bounds.max[1])/2;
    const prepared={...data};
    for(const level of ['primitives','fallbackPrimitives']){
      if(!data[level])continue;
      const parts=recipes.prepareParts?recipes.prepareParts(data[level]):data[level];
      prepared[level]=parts.map(p=>{
        if(p.wheel||p.turnRanges)return p;
        const rules=recipes.filter(r=>r.matches(p)).map((r,i)=>({rule:r,styleKey:r.bulb?'/bulb'+i:'',mask:r.component?root.VehicleDRL.componentMask(p,r.component):null}));
        if(!rules.length)return p;
        const groups=new Map(),v=p.vertices,ix=p.indices;
        for(let i=0;i<ix.length;i+=3){
          const a=ix[i]*8,b=ix[i+1]*8,c=ix[i+2]*8;
          const x=(v[a]+v[b]+v[c])/3,y=(v[a+1]+v[b+1]+v[c+1])/3,z=(v[a+2]+v[b+2]+v[c+2])/3;
          const selection=rules.find(({rule,mask})=>(!mask||mask[i/3])&&(!rule.triangle||rule.triangle(x,y,z,p,i/3)));
          const hit=selection?.rule;
          const part=hit?.part==='side-repeater'?(data.id==='gr86'||data.id==='g80'?'fender-indicator':'mirror-indicator'):hit?.part;
          const side=part?Math.sign(y-midY):0,stage=hit?.stage?.(x,y,z)||0;
          const key=side?side+'/'+part+'/'+stage+selection.styleKey:'rest';
          if(!groups.has(key))groups.set(key,{side,part,stage,bulb:hit?.bulb,indices:[]});
          groups.get(key).indices.push(ix[i],ix[i+1],ix[i+2]);
        }
        if(![...groups.values()].some(g=>g.side))return p;
        let first=0;
        const indices=new ix.constructor(ix.length);
        const turnRanges=[...groups.values()].sort((a,b)=>a.side-b.side||a.stage-b.stage).map(group=>{
          indices.set(group.indices,first);
          const range={first,count:group.indices.length,side:group.side,part:group.part,stage:group.stage};
          if(group.bulb)range.bulb=group.bulb;
          first+=range.count;
          return range;
        });
        return {...p,indices,turnRanges};
      });
    }
    return prepared;
  }

  function activeSide(car){
    const e=car?.entry;
    return e?.indicatorOn?(e.indicator==='left'?-1:e.indicator==='right'?1:0):0;
  }
  // The Korean STARIA Lounge rear lamps fill outward, over an estimated
  // 150 ms. The entry clock owns pause, side changes and each new blink.
  function activeStage(car){
    return Math.min(4,Math.floor((car?.entry?.indicatorPhaseMs??150)/37.5));
  }
  function stripSections(line,width){
    const sections=[];
    for(let i=2;i<line.length;i+=2){
      const a=line[i-2],b=line[i-1],da=line[i]-a,db=line[i+1]-b,len=Math.hypot(da,db);
      const count=Math.max(1,Math.ceil(len/.037)),u=-db*width/(2*len),v=da*width/(2*len);
      const rows=[];
      for(let k=0;k<=count;k++){
        const s=a+da*k/count,t=b+db*k/count;
        rows.push([{u:s+u,v:t+v,d:-Infinity},{u:s-u,v:t-v,d:-Infinity}]);
      }
      sections.push(rows);
    }
    return sections;
  }

  // Coordinate the independent reference-built Canvas shells with the repeaters
  // on their own mirror housings (and G80 fender bars).
  function shellGuide(mesh,guide,side){
    const mirror=guide.part==='mirror-indicator';
    const color=mirror?'#c9d8dd':'#adbfc6';
    const lines=mesh.faces.filter(f=>f.stroke===color&&!f.fill&&f.vertices.every(p=>p.y*side>0));
    if(!lines.length)return null;
    const line=mirror?lines[0]:lines.reduce((a,b)=>Math.abs(a.vertices[0].z-guide.line[1])<Math.abs(b.vertices[0].z-guide.line[1])?a:b);
    return line.vertices.flatMap(p=>[p.x,p.z]);
  }

  // Intersect each cross-section of the lens with the first actual exterior
  // surface, using the same coordinate frame as the triangles being drawn.
  // Drop a patch if it misses the model. Never borrow an adjacent ray's depth.
  function project(mesh,primitives,guide,frame){
    const {side,native}=frame,part=guide.part;
    const lateral=part==='mirror-indicator'||part==='fender-indicator';
    const axis=lateral?1:0,uAxis=1-axis;
    const normal=lateral?side:part==='front-indicator'?1:-1;
    let line=guide.line;
    if(!native&&line){
      line=line.map((n,i)=>n*(i%2?frame.sz:lateral?frame.sx:frame.sy));
      if(part==='mirror-indicator'||frame.id==='g80'&&part==='fender-indicator')
        line=shellGuide(mesh,{part,line},side)||line;
    }
    const sections=guide.edges?[guide.edges.map(([u,lo,hi])=>[hi,lo].map(z=>({
      u:u*(native?1:frame.sy),v:z*(native?1:frame.sz),d:-Infinity
    })))]:stripSections(line,guide.w*(native?1:frame.sz));
    const samples=sections.flat(2);
    const sign=lateral?1:side;
    for(const p of samples)p.u*=sign;
    const uLo=Math.min(...samples.map(p=>p.u)),uHi=Math.max(...samples.map(p=>p.u)),vLo=Math.min(...samples.map(p=>p.v)),vHi=Math.max(...samples.map(p=>p.v));
    const minDepth=native?(lateral?part==='mirror-indicator'?(mesh.manufacturer.bounds.max[1]-mesh.manufacturer.bounds.min[1])/2-.176:mesh.width*.31:
      frame.id==='supra'&&part==='rear-indicator'?1.89:frame.profile.size[0]*.31)
      :lateral?(part==='mirror-indicator'?mesh.width*.46:mesh.width*.31):mesh.length*.31;
    function hit(au,av,ad,bu,bv,bd,cu,cv,cd){
      const u0=Math.min(au,bu,cu),u1=Math.max(au,bu,cu),v0=Math.min(av,bv,cv),v1=Math.max(av,bv,cv);
      if(u1<uLo||u0>uHi||v1<vLo||v0>vHi||Math.max(ad*normal,bd*normal,cd*normal)<minDepth)return;
      const du=bu-au,dv=bv-av,eu=cu-au,ev=cv-av,den=du*ev-eu*dv;
      if(Math.abs(den)<1e-12)return;
      for(const p of samples){
        if(p.u<u0||p.u>u1||p.v<v0||p.v>v1)continue;
        const j=((p.u-au)*ev-(p.v-av)*eu)/den,k=(du*(p.v-av)-dv*(p.u-au))/den;
        if(j<-.000001||k<-.000001||j+k>1.000001)continue;
        const d=(ad+j*(bd-ad)+k*(cd-ad))*normal;
        if(d>minDepth&&d>p.d)p.d=d;
      }
    }
    if(frame.depths){
      for(const p of samples){
        const value=frame.depths[frame.cursor++];
        if(value!==65535)p.d=value/10000;
      }
    }else if(native){
      for(const p of primitives){
        if(p.wheel||p.brakeLight?.overlay||p.fittedTurnLens)continue;
        const box=p.bounds;
        if(box&&(box.max[uAxis]<uLo||box.min[uAxis]>uHi||box.max[2]<vLo||box.min[2]>vHi||
            (normal>0?box.max[axis]:-box.min[axis])<minDepth))continue;
        const verts=p.vertices,ix=p.indices;
        for(let i=0;i<ix.length;i+=3){
          const a=8*ix[i],b=8*ix[i+1],c=8*ix[i+2];
          hit(verts[a+uAxis],verts[a+2],verts[a+axis],verts[b+uAxis],verts[b+2],verts[b+axis],verts[c+uAxis],verts[c+2],verts[c+axis]);
        }
      }
    }else{
      for(const f of mesh.faces){
        if(f.wheel||!f.fill)continue;
        const a=f.vertices[0],u=lateral?'x':'y',d=lateral?'y':'x';
        for(let i=1;i<f.vertices.length-1;i++){
          const b=f.vertices[i],c=f.vertices[i+1];hit(a[u],a.z,a[d],b[u],b.z,b[d],c[u],c.z,c[d]);
        }
      }
    }
    if(frame.capture)for(const p of samples)frame.capture.push(Number.isFinite(p.d)?Math.round(p.d*10000):65535);
    function vertex(p){
      const depth=(p.d+.0016)*normal,x=lateral?p.u:depth,y=lateral?depth:p.u;
      if(!native)return {x,y,z:p.v};
      const scale=mesh.modelScale,offset=mesh.modelOffset;
      return {x:(x+offset[0])*scale[0],y:(y+offset[1])*scale[1],z:(p.v+offset[2])*scale[2]};
    }
    const faces=[];
    for(const strip of sections)for(let i=1;i<strip.length;i++){
      const patch=[strip[i-1][0],strip[i][0],strip[i][1],strip[i-1][1]];
      if(patch.every(p=>Number.isFinite(p.d)))faces.push({vertices:patch.map(vertex),fill:'#ffad18',material:'light',flat:true,part});
    }
    return faces;
  }
  function opticalCover(mesh,parts,side,part){
    // The A90 mirror lens wraps forward. The ZN8 front bumper lens is
    // inset at the edge of a wheel opening. Both survive as individual
    // parts in the full and reduced meshes, including the curved flanks.
    const isMirror=part==='mirror-indicator';
    const lens=isMirror?parts.find(p=>p.name==='Object_5'&&p.materialName==='glass.018'):
      parts.find(p=>p.name==='Object_3'&&p.materialName==='Bumperf0051Mtl');
    if(!lens)return [];
    const faces=[],v=lens.vertices,indices=lens.indices,scale=mesh.modelScale,offset=mesh.modelOffset;
    for(let i=0;i<indices.length;i+=3){
      if(side*v[8*indices[i]+1]<0)continue;
      const vertices=[];
      for(let k=i;k<i+3;k++){
        const j=8*indices[k];
        // The clear A90 guide tapers to 2 mm. Give its illuminated edge
        // a 3 mm fringe against the cap so the <1-pixel guide survives
        // viewport sampling. Preserve its taper, curvature and endpoints.
        const fringe=isMirror?Math.sign(v[j+2]-(.968-.12*v[j]))*.003:0;
        vertices.push({x:(v[j]+offset[0]+(isMirror?.004:0))*scale[0],y:(v[j+1]+offset[1]+side*.004)*scale[1],
          z:(v[j+2]+offset[2]+fringe)*scale[2]});
      }
      faces.push({vertices,fill:'#ffad18',material:'light',flat:true,part});
    }
    return faces;
  }
  function fit(mesh,direction,useAsset,capture){
    const id=mesh.manufacturer?.id||mesh.metadata?.id,profile=profiles[id];
    const primitives=useAsset?mesh.manufacturer?.primitives:mesh.manufacturer?.fallbackPrimitives;
    if(!profile)return {faces:[],length:mesh.length,width:mesh.width,height:mesh.height};
    const side=direction==='left'?-1:1,native=!!primitives;
    const stored=root.VehicleTurnSignalDepths?.[id];
    const slot=(useAsset?0:2)+(side<0?0:1);
    let depths;
    if(!capture&&native&&stored&&stored[0]===(mesh.sourceAsset||mesh.manufacturer).triangles&&stored[slot+1]){
      const bytes=atob(stored[slot+1]);
      depths=new Uint16Array(bytes.length/2);
      for(let i=0;i<depths.length;i++)depths[i]=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
    }
    const frame={id,profile,native,depths,capture,cursor:0,side:native?side*Math.sign(mesh.modelScale[1]):side,
      sx:mesh.length/profile.size[0],sy:mesh.width/(root.VehicleMeshes?.MODELS[id]?.width||mesh.width),sz:mesh.height/profile.size[1]};
    const covered=new Set(),faces=[];
    if(native){
      for(const p of primitives)for(const range of p.turnRanges||[]){
        if(range.side===frame.side)covered.add(range.part);
      }
    }else{
      // Reference-built bodies have a different silhouette. Use their own
      // authored diffuser faces, including the shared front DRL where present.
      for(const f of mesh.faces){
        if(!f.fill||!f.vertices.every(v=>v.y*side>0))continue;
        const sharedFront=(id==='k5'||id==='carnival')&&f.part==='lamp-signature'&&f.fill==='#cfe3ed'&&f.vertices[0].x>0;
        const part=sharedFront?'front-indicator':f.part;
        if(part!=='front-indicator'&&part!=='rear-indicator')continue;
        const bright=part==='front-indicator'?brightFrontShells.has(id):id==='morning'||id==='k5';
        covered.add(part);
        faces.push({vertices:f.vertices,fill:bright?'#ffca43':f.turnFill||'#ffad18',
          material:bright?'indicator-diffuser':'light',flat:true,part,stage:f.turnStage||0});
      }
    }
    for(const guide of profile.lamps){
      const cover=native&&((id==='supra'&&guide.part==='mirror-indicator')||(id==='gr86'&&guide.part==='fender-indicator'));
      if(covered.has(guide.part)&&!capture){
        // Baked samples include every projected guide, in profile order.
        if(depths&&!cover)frame.cursor+=guide.edges?guide.edges.length*2:stripSections(guide.line,guide.w).reduce((n,rows)=>n+rows.length*2,0);
        continue;
      }
      const patches=cover?opticalCover(mesh,primitives,frame.side,guide.part):project(mesh,primitives,guide,frame);
      for(const patch of patches)faces.push(patch);
    }
    return {faces,length:mesh.length,width:mesh.width,height:mesh.height};
  }
  function create(car,mesh,useAsset){
    const e=car.entry;
    if(!e?.indicatorOn||(e.indicator!=='left'&&e.indicator!=='right'))return null;
    if(!mesh.manufacturer&&!mesh.faces?.length)return null;
    const key=(useAsset&&mesh.manufacturer?'asset-':'shell-')+e.indicator;
    let row=cache.get(mesh);if(!row){row={};cache.set(mesh,row);}
    const signal=row[key]||(row[key]=fit(mesh,e.indicator,useAsset));
    if(mesh.metadata?.id!=='staria'||useAsset)return signal;
    const stage=activeStage(car);
    if(stage===4)return signal;
    const phaseKey=key+stage;
    return row[phaseKey]||(row[phaseKey]={...signal,distant:undefined,faces:signal.faces.filter(f=>!(f.stage>stage))});
  }
  // Below nine screen pixels one sample per optic suffices. Cache the
  // selected source triangles without expanding an entire Canvas body.
  function distantFaces(car,mesh){
    const signal=create(car,mesh,false);
    if(!signal)return [];
    if(signal.distant)return signal.distant;
    const byPart=new Map(signal.faces.map(f=>[f.part,f]));
    const side=activeSide(car)*Math.sign(mesh.modelScale?.[1]||1);
    for(const p of mesh.manufacturer?.fallbackPrimitives||[])for(const r of p.turnRanges||[]){
      if(r.side!==side||byPart.has(r.part))continue;
      const i=r.first+3*Math.floor(r.count/6),vertices=[];
      for(let n=0;n<3;n++){
        const k=p.indices[i+n]*8,scale=mesh.modelScale,off=mesh.modelOffset;
        vertices.push({x:(p.vertices[k]+off[0])*scale[0],y:(p.vertices[k+1]+off[1])*scale[1],z:(p.vertices[k+2]+off[2])*scale[2]});
      }
      byPart.set(r.part,{vertices,part:r.part});
    }
    return signal.distant=[...byPart.values()];
  }
  const api={create,prepare,activeSide,activeStage,distantFaces};root.VehicleTurnSignals=api;
  if(typeof module!=='undefined'&&module.exports)module.exports={...api,bakeDepths(mesh,side,asset){
    const samples=[];fit(mesh,side,asset,samples);return samples;
  }};
})(typeof window!=='undefined'?window:globalThis);
