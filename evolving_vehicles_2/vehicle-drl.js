/* Daylight signatures on the released source meshes. Coordinates are source
 * metres (+X forward, +Z up). No lamps, vertices or time-dependent glow are
 * added: only the identified front light-guide triangles change material.
 * Tail lamps, projector bulbs, bumper fog lamps and amber side markers retain
 * their source appearance. The source buffers remain immutable. */
(function(root){
  'use strict';
  const cache=new WeakMap(),WHITE=Object.freeze([.93,.965,1]);
  const recipes={
    staria:{part:p=>p.name==='VARIANTGROUP_HYBRID_HEADLIGHTS'&&p.materialName==='CheckerMat',description:'hybrid upper horizontal light guide'},
    ioniq5:{part:p=>p.name==='STOCK_LIGHTS'&&p.materialName==='REFRACT',point:(x,y,z)=>z>.72&&z<.82&&((Math.abs(y)<.64&&x>2.128)||(Math.abs(y)>.65&&x>1.927)),description:'four parametric-pixel headlamp outlines; upper-bumper LED guide excluded'},
    santafe:{part:p=>p.materialName==='L_lamp_REF_line_Front_On.001'||p.materialName==='L_lamp_REF_square_Front_On.001',
      description:'four rectangular LED fields, centre crossbar and their perimeter guides in each MX5 H signature'},
    morning:{part:p=>p.name==='LightsMain__rear001'&&p.materialName==='Lights_white',point:x=>x>1.2,description:'front signature despite inherited rear source-part name'},
    k5:{part:p=>p.materialName==='white_Light223'&&/^lights front_/.test(p.name||''),description:'facelift star-map front light guides'},
    carnival:{part:p=>p.name==='HL_INNER LENS_SIGNAL'&&p.materialName==='HL',description:'star-map shared DRL/turn guide in white daytime mode; separate bulbs and fog lamps excluded'},
    g80:{part:p=>p.materialName==='LGT_DRL_TURN_LINE',description:'two-line shared DRL/turn guide in white daytime mode'},
    g70:{part:p=>p.materialName==='Material__288'&&p.name==='Object_13',component:b=>b.min[0]>2.08&&b.max[0]-b.min[0]>.14&&b.max[1]-b.min[1]>.15&&b.max[2]-b.min[2]<.06,description:'pre-facelift two narrow headlamp guides; shared projector and lower bulb components excluded'},
    supra:{part:p=>p.name==='Object_60'&&p.materialName==='headlight',description:'A90 switchback conductor seated in its original housing channel'},
    bmw_m2:{part:p=>p.materialName==='MAT_FRONTLIGHT'&&(p.name||'').split(' | ').every(n=>/^lights_0[123]$/.test(n)),description:'F87 corona rings and upper eyebrow guides; lens and chrome assemblies excluded'},
    avante_n:{part:p=>/_Elantra_N_DRLs$/.test(p.materialName||''),
      component:b=>b.min[0]>1.7&&b.max[0]-b.min[0]>.30&&b.max[1]-b.min[1]>.27,
      description:'CN7 upper daytime eyebrows; grille-side turn reflectors, projectors and outer markers excluded'},
    gr86:{part:p=>p.materialName==='Ln1Mtl',point:x=>x>1.4,description:'front C-shaped guides only; shared rear geometry and separate projector lens excluded'},
    torres:{sourcePhoto:true,description:'official turntable photographs already show the white daytime signature'}
  };
  function sourcePartMask(p,select){
    const parts=p.sourceParts||[];if(parts.reduce((n,s)=>n+s.triangles,0)!==p.indices.length/3)return null;
    return parts.flatMap(s=>Array(s.triangles).fill(select(s.name)));
  }
  const covers={
    supra:{part:p=>p.name.includes('_headlampCover')&&p.materialName==='Glass.013',cover:true,alpha:.17,description:'clear front lens over the switchback conductor and projector bank'},
    g70:{part:p=>p.name==='Object_10'&&p.materialName==='Material__286',point:(x,y,z)=>z>.54,
      cover:true,alpha:.045,description:'clear cover above both LED eyebrows, excluding the lower bumper indicators'},
    bmw_m2:{part:p=>p.materialName==='MAT_GLASS'&&(p.sourceParts||[]).some(s=>s.name==='glass_05'),sourcePart:n=>n==='glass_05',cover:true,alpha:.035,description:'clear headlight housing over both coronas, eyebrow and separate outer PY21W reflector'},
    avante_n:{part:p=>/_HeadLightsGlass$/.test(p.materialName||''),point:x=>x>1.4,cover:true,description:'front headlamp cover only; shared mirror cover retained'}
  };
  function compact(p,indices){
    const map=new Map(),vertices=[],remapped=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    for(const old of indices){let n=map.get(old);if(n===undefined){n=map.size;map.set(old,n);for(let j=0;j<8;j++){const value=p.vertices[old*8+j];vertices.push(value);if(j<3){bounds.min[j]=Math.min(bounds.min[j],value);bounds.max[j]=Math.max(bounds.max[j],value);}}}remapped.push(n);}
    const Index=map.size<65536?Uint16Array:Uint32Array;
    return {...p,vertices:new Float32Array(vertices),indices:new Index(remapped),indexType:Index.BYTES_PER_ELEMENT,bounds,triangles:indices.length/3};
  }
  function illuminate(p,id,description){
    return {...p,material:4,paint:false,color:WHITE.slice(),alpha:1,texture:null,textureIndex:undefined,photoProjected:false,
      drl:{vehicle:id,mode:'daytime',source:description}};
  }
  function appearance(p,recipe,id){return recipe.cover?{...p,material:1,paint:false,alpha:recipe.alpha??.12,drlCover:{vehicle:id,source:recipe.description}}:illuminate(p,id,recipe.description);}
  const m2Diffusers={
    part:p=>p.materialName==='MAT_FRONTLIGHT'&&(p.sourceParts||[]).some(s=>/^glass_0[47]$/.test(s.name)),
    sourcePart:n=>/^glass_0[47]$/.test(n),
    description:'continuous outer faces of the four open-top LED corona diffusers; round projector caps remain dark'
  };
  const g70Diffusers={
    part:p=>p.name==='Object_7'&&p.materialName==='Material__280',
    component:b=>b.min[0]>1.94&&b.min[0]<2.02&&b.max[0]>2.22&&b.max[1]-b.min[1]>.14&&b.max[2]-b.min[2]<.07,
    description:'two original white diffuser faces in front of the corresponding G70 LED guides'
  };
  function componentMask(p,select){
    // G70's source combines its two thin DRL guides, projector and three lower
    // bulbs in one material. Weld positions for connectivity (UV/normal seams
    // must not fragment a guide); select complete existing narrow components.
    // Both authored LODs retain these components, so no triangle-order or mesh
    // index assumptions are needed. This work runs only once at registration.
    const parent=Array.from({length:p.indices.length/3},(_,i)=>i),weld=new Map(),v=p.vertices;
    const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
    for(let t=0;t<parent.length;t++)for(let j=0;j<3;j++){const k=p.indices[t*3+j]*8,key=[v[k],v[k+1],v[k+2]].map(x=>Math.round(x*10000)).join(':');
      if(weld.has(key))parent[find(t)]=find(weld.get(key));else weld.set(key,t);
    }
    const bounds=new Map();for(let t=0;t<parent.length;t++){const key=find(t);let b=bounds.get(key);if(!b){b={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};bounds.set(key,b);}
      for(let j=0;j<3;j++)for(let c=0;c<3;c++){const n=v[p.indices[t*3+j]*8+c];b.min[c]=Math.min(b.min[c],n);b.max[c]=Math.max(b.max[c],n);}
    }
    const accepted=new Set([...bounds].filter(([,b])=>select(b)).map(([key])=>key));return parent.map((_,i)=>accepted.has(find(i)));
  }
  function split(parts,recipe,point,id){
    const result=[];
    for(const p of parts){
      if(p.drl||p.wheel||!recipe.part(p)){result.push(p);continue;}
      if(!point&&!recipe.component&&!recipe.sourcePart){result.push(appearance(p,recipe,id));continue;}
      const mask=recipe.sourcePart?sourcePartMask(p,recipe.sourcePart):recipe.component?componentMask(p,recipe.component):null;
      if(recipe.sourcePart&&!mask){result.push(p);continue;}
      const selected=[],rest=[],v=p.vertices;
      for(let i=0;i<p.indices.length;i+=3){const a=p.indices[i],b=p.indices[i+1],c=p.indices[i+2];
        const yes=mask?mask[i/3]:point((v[a*8]+v[b*8]+v[c*8])/3,(v[a*8+1]+v[b*8+1]+v[c*8+1])/3,(v[a*8+2]+v[b*8+2]+v[c*8+2])/3);
        (yes?selected:rest).push(a,b,c);
      }
      if(!selected.length){result.push(p);continue;}
      const subset=(indices,selectedSlice)=>{
        const part=compact(p,indices);
        if(recipe.sourcePart)part.sourceParts=p.sourceParts.filter(s=>recipe.sourcePart(s.name)===selectedSlice);
        return part;
      };
      if(rest.length)result.push(subset(rest,false));
      result.push(appearance(rest.length?subset(selected,true):p,recipe,id));
    }
    return result;
  }
  function prepare(data){
    if(!data||!Array.isArray(data.primitives)||!recipes[data.id])return data;
    if(cache.has(data))return cache.get(data);
    const recipe=recipes[data.id],cover=covers[data.id];
    // Torres' photographs already contain the illuminated signature. A white
    // replacement on its coarse hull introduced serrations and grille spill.
    // Preserve every primitive, material and photo projection byte-for-byte.
    const convert=parts=>{
      let lit=split(parts,recipe,recipe.point,data.id);
      if(data.id==='bmw_m2')lit=split(lit,m2Diffusers,null,data.id);
      if(data.id==='g70')lit=split(lit,g70Diffusers,null,data.id);
      return cover?split(lit,cover,cover.point,data.id):lit;
    };
    const result=recipe.sourcePhoto?{...data,daytimeLights:{mode:'source-photo-daytime',source:recipe.description}}:
      {...data,daytimeLights:{mode:'mesh-light-guides',source:recipe.description},primitives:convert(data.primitives),...(data.fallbackPrimitives?{fallbackPrimitives:convert(data.fallbackPrimitives)}:{})};
    cache.set(data,result);cache.set(result,result);return result;
  }
  // Trace the edges of a physical diffuser in its lamp elevation. Only its
  // illuminated silhouette uses this aperture. Resting buffers and optics,
  // including the unlit projector, keep their original indexed geometry.
  function lensAperture(p,glass,spreadY,spreadZ,direction=1){
    if(p.turnPositions)return p;
    const v=p.vertices,points=[],keys=new Map(),ids=[],edges=new Map();
    for(let i=0;i<v.length;i+=8){
      const key=[v[i],v[i+1],v[i+2]].map(x=>Math.round(x*1e5)).join(',');
      if(!keys.has(key)){keys.set(key,points.length);points.push({y:v[i+1],z:v[i+2],dy:0,dz:0});}
      ids.push(keys.get(key));
    }
    for(let i=0;i<p.indices.length;i+=3){
      for(let j=0;j<3;j++){
        const a=ids[p.indices[i+j]],b=ids[p.indices[i+(j+1)%3]],c=points[ids[p.indices[i+(j+2)%3]]];
        const lo=Math.min(a,b),hi=Math.max(a,b),A=points[lo],B=points[hi];
        const cross=(B.y-A.y)*(c.z-A.z)-(B.z-A.z)*(c.y-A.y);
        if(Math.abs(cross)<1e-11)continue;
        const key=lo+','+hi,e=edges.get(key)||{lo,hi,sides:0};
        e.sides|=cross>0?1:2;edges.set(key,e);
      }
    }
    for(const {lo,hi,sides} of edges.values()){
      if(sides===3)continue;
      const a=points[lo],b=points[hi],dy=b.y-a.y,dz=b.z-a.z,len=Math.hypot(dy,dz);
      const sign=(sides===1?1:-1)/len;
      for(const q of [a,b]){q.dy+=dz*sign;q.dz-=dy*sign;}
    }
    // Cover triangles are indexed once in 4 cm bins. Reuse the exact ray
    // intersection for UV seams; no sampling or projection runs per frame.
    const bins=new Map(),V=glass?.vertices;
    if(glass)for(let i=0;i<glass.indices.length;i+=3){
      const [a,b,c]=Array.from(glass.indices.subarray(i,i+3),n=>8*n);
      if(Math.max(direction*V[a],direction*V[b],direction*V[c])<1)continue;
      const y=V[a+1],z=V[a+2],by=V[b+1]-y,bz=V[b+2]-z,cy=V[c+1]-y,cz=V[c+2]-z,det=by*cz-bz*cy;
      if(Math.abs(det)<1e-10)continue;
      const tri={a,b,c,y,z,by,bz,cy,cz,det};
      for(let Y=Math.floor(Math.min(y,y+by,y+cy)*25);Y<=Math.floor(Math.max(y,y+by,y+cy)*25);Y++)
        for(let Z=Math.floor(Math.min(z,z+bz,z+cz)*25);Z<=Math.floor(Math.max(z,z+bz,z+cz)*25);Z++){
          const cell=Y+','+Z;if(!bins.has(cell))bins.set(cell,[]);bins.get(cell).push(tri);
        }
    }
    const turnPositions=new Float32Array(v.length/8*3);
    for(let i=0;i<ids.length;i++){
      const q=points[ids[i]],length=Math.hypot(q.dy,q.dz)||1;
      const y=q.y+spreadY*q.dy/length,z=q.z+spreadZ*q.dz/length;
      let x=v[i*8];
      if(q.coverDepth===undefined){
        let depth=-Infinity;
        for(const t of bins.get(Math.floor(y*25)+','+Math.floor(z*25))||[]){
          const u=((y-t.y)*t.cz-(z-t.z)*t.cy)/t.det,w=(t.by*(z-t.z)-t.bz*(y-t.y))/t.det;
          if(u<-.00001||w<-.00001||u+w>1.00001)continue;
          const hit=V[t.a]+u*(V[t.b]-V[t.a])+w*(V[t.c]-V[t.a]);
          const travel=(hit-x)*direction;
          if(travel>-.012&&travel<.13)depth=Math.max(hit*direction,depth);
        }
        q.coverDepth=depth;
      }
      if(Number.isFinite(q.coverDepth))x=direction*(q.coverDepth+.0008);
      turnPositions.set([x,y,z],i*3);
    }
    return {...p,turnPositions};
  }
  const api={prepare,componentMask,compact,lensAperture,frontAperture:lensAperture};root.VehicleDRL=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
