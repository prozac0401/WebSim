/* Indexed vehicle geometry. Data stays local and works from file://.
 * The original source provenance and configuration are in assets/models/.
 */
(function(root){
 'use strict';
 const models=new Map(),pending=new Set(),failures=[],wheelSelections=new WeakMap();
 // These older conversions retained the source's right-handed forward/left/up
 // frame. The circuit uses east/south/up and forward/right/up: a reflection,
 // not another rotation, is required. Already corrected meshes and calibrated
 // photographic models retain their own basis. See assets/models/HANDEDNESS.md.
 const legacyLeftAxis=new Set(['g70','g80','ioniq5','santafe','staria','carnival','morning','supra']);
 const lateralSign=data=>legacyLeftAxis.has(data.id)&&data.coordinateTransform?.handednessCorrectedForRenderer!==true?-1:1;
 const assetOnly=new Set(['g70','supra','bmw_m2','avante_n','gr86','k5']);
 const files=new Set(['g80','ioniq5','santafe','staria','carnival','morning','ray','k5','avante','grandeur','musso_ev','porter2',...assetOnly]),loading=new Map(),states=new Map(),listeners=new Set(),scripts=new WeakMap();
 const LOAD_POLICY=Object.freeze({maxAttempts:2,timeoutMs:45000,retryDelayMs:500});
 let attemptSerial=0;
 const scriptUrl=root.document?.currentScript?.src||'';
 const base=scriptUrl.replace(/[?#].*$/,'').replace(/[^/]*$/,'');
 const revision=scriptUrl.match(/[?&]v=([^&#]+)/)?.[1];
 const version=revision?'?v='+revision:'';
 const decode=(s,Type)=>{const raw=atob(s),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return new Type(bytes.buffer);};
 const failure=error=>{failures.push(String(error));if(failures.length>100)failures.shift();};
 function getLoadState(id){return Object.freeze({id,status:models.has(id)?'ready':'idle',phase:null,attempt:0,maxAttempts:LOAD_POLICY.maxAttempts,error:null,errorCode:null,retryable:false,...states.get(id)});}
 function publish(id,update){
  const state=Object.freeze({...getLoadState(id),...update});states.set(id,state);
  for(const listener of [...listeners])try{listener(state);}catch(error){failure('model state listener: '+error);}
 }
 // The MX5's reduced outer door panels share normals with their folded edges.
 // A few edge vertices light a broad, nearly flat triangle as if it pointed
 // into the shut line. Split only those corners from the edge's own shading.
 function santaFeDoorSkin(p){
  const v=p.vertices,ix=p.indices,side=p.name==='71122P6000_001'?1:-1,corners=new Map();
  for(let j=0;j<v.length;j+=8){
   if(v[j]>-.118&&v[j]<-.059&&v[j+1]*side>.85&&v[j+2]>.54&&v[j+2]<1.179&&Math.abs(v[j+3])>.045)
    corners.set(j/8,{normal:[0,0,0],offsets:[]});
  }
  for(let t=0;t<ix.length;t+=3){
   if(!corners.has(ix[t])&&!corners.has(ix[t+1])&&!corners.has(ix[t+2]))continue;
   const a=ix[t]*8,b=ix[t+1]*8,c=ix[t+2]*8;
   // The narrow door return follows the vertical cut. Only triangles reaching
   // at least 18 mm along the broad door skin contribute to its reflection.
   if(Math.max(v[a],v[b],v[c])-Math.min(v[a],v[b],v[c])<=.018)continue;
   const bx=v[b]-v[a],by=v[b+1]-v[a+1],bz=v[b+2]-v[a+2];
   const cx=v[c]-v[a],cy=v[c+1]-v[a+1],cz=v[c+2]-v[a+2];
   const nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx,length=Math.hypot(nx,ny,nz);
   if(!length||Math.abs(ny)<.72*length)continue;
   const orientation=Math.sign(ny)*side;
   for(let k=t;k<t+3;k++){
    const corner=corners.get(ix[k]);if(!corner)continue;
    corner.offsets.push(k);
    // Very thin bevel triangles can share an outer corner. Use the area-
    // weighted, outward normals of the long, longitudinally flat sheet.
    if(Math.abs(nx)<.11*length){
     corner.normal[0]+=nx*orientation;corner.normal[1]+=ny*orientation;corner.normal[2]+=nz*orientation;
    }
   }
  }
  const splits=[...corners].filter(([,c])=>Math.hypot(...c.normal)>0);
  if(!splits.length)return p;
  const vertices=new Float32Array(v.length+splits.length*8);
  const indices=vertices.length/8>65536&&p.indexType===2?new Uint32Array(ix):ix.slice();vertices.set(v);
  let index=v.length/8;
  for(const [old,{normal,offsets}] of splits){
   vertices.set(v.subarray(old*8,old*8+8),index*8);
   const length=Math.hypot(...normal);
   for(let j=0;j<3;j++)vertices[index*8+3+j]=normal[j]/length;
   for(const offset of offsets)indices[offset]=index;
   index++;
  }
  return {...p,vertices,indices,indexType:indices.BYTES_PER_ELEMENT};
 }
 function accept(data,context){
  if(context&&!context.active)return false;
  if(!data||typeof data.id!=='string'||!Array.isArray(data.primitives))throw new Error('Invalid model registration');
  if(context&&data.id!==context.id)throw new Error('Model file registered '+data.id+' instead of '+context.id);
  const unpack=p=>{
   const vertices=decode(p.vertices,Float32Array);
   // The authored Supra plate alone had reversed U to mask the old mirrored
   // body. Remove that compensation when reflecting the complete vehicle;
   // original source UVs, textures and all other authored details stay intact.
   if(data.id==='supra'&&lateralSign(data)<0&&p.materialName==='WebSim_display_plate')for(let i=6;i<vertices.length;i+=8)vertices[i]=1-vertices[i];
   // Carnival came from raw PlayCanvas JSON, whose loader flips V on import.
   // Its old converter copied that UV buffer without the parser's conversion.
   // GLB models already carry image-oriented UVs and must not receive this.
   if(data.id==='carnival'&&data.coordinateTransform?.uvOriginCorrectedForRenderer!==true&&(p.texture||p.textureIndex!==undefined))for(let i=7;i<vertices.length;i+=8)vertices[i]=1-vertices[i];
   const unpacked={...p,texture:p.texture??data.textures?.[p.textureIndex],vertices,indices:decode(p.indices,p.indexType===2?Uint16Array:Uint32Array)};
   return data.id==='santafe'&&p.paint&&p.materialName==='ZGE'&&/^71122P6000_00[12]$/.test(p.name)?santaFeDoorSkin(unpacked):unpacked;
  };
  data.primitives=data.primitives.map(unpack);
  if(data.fallbackPrimitives)data.fallbackPrimitives=data.fallbackPrimitives.map(unpack);
  if(data.wheelVariants)data.wheelVariants=Object.fromEntries(Object.entries(data.wheelVariants).map(([key,value])=>[key,{...value,primitives:value.primitives.map(unpack)}]));
  data=root.SupraQuarterPanels?.prepare(data,lateralSign(data))||data;
  data=root.BmwM2Exhaust?.prepare(data)||data;
  data=root.BmwM2Bumpers?.prepare(data)||data;
  data=root.VehicleWheels?.prepare(data)||data;
  data=root.VehicleDRL?.prepare(data)||data;
  data=root.VehiclePaintMaterials?.prepare(data)||data;
  data=root.VehicleBrakeLights?.prepare(data)||data;
  data=root.VehicleTurnSignals?.prepare(data)||data;
  // A managed script commits only after its own load + decoding complete.
  // An expired script retains its invalid token in the WeakMap, so even a late
  // execution after element removal cannot become an untracked registration.
  if(context)context.data=data;
  else {models.set(data.id,data);publish(data.id,{status:'ready',phase:null,error:null,errorCode:null,retryable:false});}
  return true;
 }
 function register(data){return accept(data,scripts.get(root.document?.currentScript));}
 function registerCompressed(source){
  const context=scripts.get(root.document?.currentScript);
  if(context&&!context.active)return Promise.resolve(false);
  if(context)publish(context.id,{phase:'decoding'});
  const work=Promise.resolve().then(async()=>{
   if(context&&!context.active)return false;
   const compressed=decode(source,Uint8Array);
   source=null; // Do not retain the large base64 string while the decoder waits.
   const data=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
   return accept(data,context);
  }).catch(error=>{if(context){if(context.active)context.error={code:'decode',message:String(error)};}else failure(error);return false;});
  // Also settle ready snapshots taken before a timeout, even if a broken
  // decoder never settles. The abandoned work still checks its token on exit.
  const task=context?Promise.race([work,context.cancelled]):work;
  pending.add(task);if(context)context.tasks.push(task);
  task.then(()=>pending.delete(task));return task;
 }
 // Material 1 also appears on clear lamp covers, pillars and trim. Use the
 // source's cabin-window part names when reducing the mesh to Canvas faces.
 function cabinGlassLimit(id, p) {
  if(p.material!==1||p.paint||p.photoPaint||p.photoProjected||p.brakeLight||p.drl||p.drlCover||p.opticalCover||p.positionLamp)return -Infinity;
  if(/window|windscreen|windshield/i.test((p.materialName||'')+' '+(p.name||'')))return Infinity;
  if(id==='g70'&&p.materialName==='sunroof_glazing')return Infinity;
  if(id==='k5'&&/^glass main_/.test(p.name))return Infinity;
  // The separate Supra head/tail lens group shares the cabin material name.
  if(id==='supra'&&p.materialName==='Glass.013'&&p.name==='Object_19 | Object_20')return Infinity;
  // GR86's Wind1Mtl combines disjoint windows (x <= .84 m) and headlamp
  // lenses (x >= 1.54 m) in the same indexed source primitive.
  if(id==='gr86'&&p.materialName==='Wind1Mtl')return 1.2;
  return -Infinity;
 }
 // Canvas resolves a reflector once per native triangle, using its distance
 // to the filament and its own facet normal. Glass covers keep their tint.
 function bulbFaceFill(p,first,bulb){
  const center=[0,0,0],normal=[0,0,0];
  for(let j=0;j<3;j++){
   const k=p.indices[first+j]*8;
   for(let a=0;a<3;a++){center[a]+=p.vertices[k+a]/3;normal[a]+=p.vertices[k+3+a];}
  }
  const facing=Math.abs(normal[0])/(Math.hypot(...normal)||1);
  let channels;
  if(bulb[3]===-1)channels=bulb.slice(0,3).map(c=>c*(.98+.02*facing));
  else if(bulb[3]<0)channels=[1,.60+.22*facing,.13+.19*facing*facing];
  else{
   const d2=(.30*(center[0]-bulb[0]))**2+(Math.abs(center[1])-bulb[1])**2+(center[2]-bulb[2])**2;
   const falloff=1/(1+d2/(bulb[3]*bulb[3])),facets=.32+.68*facing*facing,strength=falloff*(.45+.55*facets);
   const reflection=[strength,(.48+.16*falloff)*strength,.05*strength];
   channels=reflection.map((c,i)=>.24*p.color[i]+[.24,.082,.010][i]*facets+c);
  }
  return '#'+channels.map(c=>Math.round(255*Math.min(1,c)).toString(16).padStart(2,'0')).join('');
 }
 function create(id,spec,color){
  const sourceAsset=models.get(id);if(!sourceAsset)return null;
  let data=sourceAsset;
  const wheelVariant=id==='santafe'&&sourceAsset.wheelVariants?.['santafe-21']&&(spec.wheelInches===21||/R21\b/i.test(spec.frontTire||'')||/21인치/.test(spec.variant||''))?'santafe-21':null;
  if(wheelVariant&&sourceAsset.wheelVariants?.[wheelVariant]){
   let selections=wheelSelections.get(sourceAsset);if(!selections){selections=new Map();wheelSelections.set(sourceAsset,selections);}
   if(!selections.has(wheelVariant)){
    const primitives=sourceAsset.primitives.filter(p=>p.name!=='WHEELS_Base2').concat(sourceAsset.wheelVariants[wheelVariant].primitives);
    selections.set(wheelVariant,{...sourceAsset,primitives,triangles:primitives.reduce((sum,p)=>sum+p.indices.length/3,0)});
   }
   data=selections.get(wheelVariant);
  }
  let fallback;
  const length=(spec.lengthMm||5000)/1000,height=(spec.heightMm||1500)/1000,sourceLength=data.bounds.max[0]-data.bounds.min[0],sourceHeight=data.bounds.max[2]-data.bounds.min[2],side=lateralSign(data);
  const mesh={length,width:(spec.widthMm||1900)/1000,height,manufacturer:data,sourceAsset,paint:color,
   modelScale:[length/sourceLength,side*length/sourceLength,height/sourceHeight],modelOffset:[-(data.bounds.max[0]+data.bounds.min[0])/2,-(data.bounds.max[1]+data.bounds.min[1])/2,-data.bounds.min[2]],
   metadata:{id,...data.source,triangles:data.triangles,lateralSign:side,...(wheelVariant?{wheelVariant}:{})},get faces(){
    if(!fallback){
     if(data.fallbackPrimitives){
      const faces=[];
      for(const source of data.fallbackPrimitives){
       const p=root.VehicleBrakeLights?.canvasSurface?.(source,id)||source;
       const channels=p.color.map(c=>Math.round(Math.max(0,Math.min(1,c))*255));
       const fill=p.paint?color:(p.drlCover||p.opticalCover)?'rgba('+channels.join(',')+','+p.alpha+')':'#'+channels.map(c=>c.toString(16).padStart(2,'0')).join('');
       const crestChrome=p.exteriorRole==='grille-frame'||p.exteriorRole==='crest-lattice';
       const glassLimit=cabinGlassLimit(id,p),material=(p.drl||p.positionLamp)?'light':p.paint?'paint':crestChrome?'polished-chrome':p.material===2.25?'gloss-black':glassLimit===Infinity?'glass':'trim';
       let rangeIndex=0;
       for(let i=0;i<p.indices.length;i+=3){const vertices=[];
        if(p.turnRanges?.[rangeIndex+1]?.first===i)rangeIndex++;
        const lens=p.turnRanges?.[rangeIndex]||p.canvasTurnEmitter;
        for(let j=0;j<3;j++){const k=p.indices[i+j]*8;vertices.push({x:(p.vertices[k]+mesh.modelOffset[0])*mesh.modelScale[0],y:(p.vertices[k+1]+mesh.modelOffset[1])*mesh.modelScale[1],z:(p.vertices[k+2]+mesh.modelOffset[2])*mesh.modelScale[2]});}
        if(side<0)[vertices[1],vertices[2]]=[vertices[2],vertices[1]];
        const turnSide=p.canvasTurnEmitter?Math.sign(vertices[0].y):(lens?.side||0)*side;
        let turnVertices;
        if(turnSide&&p.turnPositions){
         turnVertices=[];
         for(let j=0;j<3;j++){const k=p.indices[i+j]*3;turnVertices.push({x:(p.turnPositions[k]+mesh.modelOffset[0])*mesh.modelScale[0],y:(p.turnPositions[k+1]+mesh.modelOffset[1])*mesh.modelScale[1],z:(p.turnPositions[k+2]+mesh.modelOffset[2])*mesh.modelScale[2]});}
         if(side<0)[turnVertices[1],turnVertices[2]]=[turnVertices[2],turnVertices[1]];
        }
        const glass=Number.isFinite(glassLimit)&&p.vertices[p.indices[i]*8]<glassLimit;
        let brakeLight=p.brakeLight;
        if(brakeLight?.sampleEmission){
         const a=p.indices[i]*8,b=p.indices[i+1]*8,c=p.indices[i+2]*8,v=p.vertices;
         const strength=brakeLight.sampleEmission((v[a+1]+v[b+1]+v[c+1])/3,(v[a+2]+v[b+2]+v[c+2])/3);
         brakeLight={...brakeLight,tint:[.37,.025,.035].map((base,k)=>base+(brakeLight.tint[k]-base)*strength)};
        }
        faces.push({vertices,fill,material:glass?'glass':material,...(p.drl?{drl:true}:{}),...(turnSide?{turnSide,turnPart:lens.part,turnStage:lens.stage,...(turnVertices?{turnVertices}:{})}:{}),...(lens?.bulb?{turnFill:bulbFaceFill(p,i,lens.bulb)}:{}),...(brakeLight?{brakeLight}:{}),...(p.wheel?{wheel:p.wheel}:/caliper|^58110/i.test(p.name||'')?{unsprung:true}:{})});
       }
      }
      fallback={faces};
     }else {
      fallback=assetOnly.has(id)?{faces:[]}:root.VehicleMeshes.create(id,spec,color);
      // Canvas uses an independently authored body for these models. Tag its
      // own upper red lenses so the lamps remain on that body's surface;
      // importing CAD lenses here would place them on a different silhouette.
      const stopLamp=data.primitives.find(p=>p.brakeLight)?.brakeLight;
      if(stopLamp)fallback={...fallback,faces:fallback.faces.map(face=>
       face.material==='light'&&face.fill==='#a90c17'&&
       ['upper-tail-lens','tail-pixels','lamp-signature'].includes(face.part)&&
       face.vertices.every(v=>v.x<0)&&face.vertices.reduce((sum,v)=>sum+v.z,0)/face.vertices.length>height*.35
        ?{...face,brakeLight:{vehicle:id,role:'stop',boost:id==='g70'||id==='g80'?0:1,...(stopLamp.tint?{tint:stopLamp.tint}:{}),source:'authored Canvas rear lamp'}}:face)};
     }
    }
    return fallback.faces;
   }};
  return mesh;
 }
 function load(id){
  if(models.has(id)||!files.has(id)||!root.document)return Promise.resolve(models.has(id));
  if(loading.has(id))return loading.get(id);
  const retryRequest=states.get(id)?.status==='error';
  let resolve;const task=new Promise(done=>{resolve=done;});loading.set(id,task);
  const finish=(ok,error)=>{
   ok=ok||models.has(id);
   if(loading.get(id)===task)loading.delete(id);
   publish(id,{status:ok?'ready':'error',phase:null,error:ok?null:error.message,errorCode:ok?null:error.code,retryable:!ok});resolve(ok);
  };
  (async()=>{
   let error;
   for(let attempt=1;attempt<=LOAD_POLICY.maxAttempts;attempt++){
    publish(id,{status:'loading',phase:'fetching',attempt,error:null,errorCode:null,retryable:false});
    const result=await loadAttempt(id,attempt>1||retryRequest);
    if(result.data){models.set(id,result.data);finish(true);return;}
    error=result.error;failure(id+': '+error.message);
    if(attempt<LOAD_POLICY.maxAttempts){
     publish(id,{phase:'retrying',error:error.message,errorCode:error.code});
     await new Promise(done=>root.setTimeout(done,LOAD_POLICY.retryDelayMs));
    }
   }
   finish(false,error);
  })().catch(error=>{failure(id+': '+error);finish(false,{code:'registration',message:String(error)});});
  return task;
 }
 function loadAttempt(id,retry){
  return new Promise(resolve=>{
   const script=root.document.createElement('script'),context={id,active:true,tasks:[],data:null,error:null};
   context.cancelled=new Promise(done=>{context.cancel=done;});scripts.set(script,context);
   const serial=++attemptSerial;
   script.src=base+'assets/models/'+id+'-runtime.js'+version+(retry?(version?'&':'?')+'retry='+Date.now().toString(36)+'-'+serial:'');
   const done=error=>{
    if(!context.active)return;context.active=false;context.cancel(false);root.clearTimeout(timer);
    script.onload=script.onerror=null;script.remove();
    for(const task of context.tasks)pending.delete(task);context.tasks.length=0;
    const data=error?null:context.data;context.data=null;resolve({data,error});
   };
   const timer=root.setTimeout(()=>done({code:'timeout',message:'Model loading timed out'}),LOAD_POLICY.timeoutMs);
   script.onerror=()=>done({code:'network',message:'Model file could not be loaded'});
   script.onload=()=>Promise.all(context.tasks).then(results=>done(context.error||(!context.data||results.some(ok=>!ok)?{code:'registration',message:'Model file did not register the requested model'}:null)));
   try{root.document.head.append(script);}catch(error){done({code:'network',message:String(error)});}
  });
 }
 root.ManufacturerModels={register,registerCompressed,create,load,getLoadState,subscribe(listener){if(typeof listener!=='function')throw new TypeError('Model listener must be a function');listeners.add(listener);return()=>listeners.delete(listener);},LOAD_POLICY,
  requiresAsset:id=>assetOnly.has(id),canLoad:id=>files.has(id),isLoading:id=>loading.has(id),has:id=>models.has(id),get:id=>models.get(id),ids:()=>[...models.keys()],get failures(){return [...failures];},get ready(){return Promise.all([...pending]);}};
})(typeof window!=='undefined'?window:globalThis);
