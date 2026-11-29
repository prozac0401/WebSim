/* Rear stop-lamp selection on the released model geometry. This module contains
 * no vehicle state: every source color, texture and buffer remains immutable.
 * The renderer applies emission per instance. Reflectors, reverse/turn lamps
 * and front DRLs are deliberately excluded. Coordinates are source metres.
 */
(function(root){
  'use strict';
  const cache=new WeakMap();
  // One atlas uses the existing F87 lamp UVs in both LODs. RGB gives the
  // diffuser its soft edges; alpha records the lower bulbs' optical falloff.
  const atlasPath='assets/models/bmw-f87-rear-optics.webp';
  const f87Atlas=root.document?.currentScript?.src?new URL(atlasPath,root.document.currentScript.src).href:atlasPath;
  function f87BulbStrength(y,z){
    const height=z-(y<0?y*.028:0);
    let peak=0;
    for(const [cy,cz] of [[.5155,.779],[.6325,.784],[.7265,.794]]){
      const dy=(Math.abs(y)-cy)/.036,dz=(height-cz)/.019;
      peak=Math.max(peak,1/Math.pow(1+dy*dy+dz*dz,1.13));
    }
    return peak;
  }
  const outer=source=>({role:'stop',source}),high=source=>({role:'high-mount',source});
  const recipes={
    staria:[
      {part:p=>p.name==='BODYTYPE_PREMIUM'&&p.materialName==='CheckerWhite',point:(x,y,z)=>x<-2.3&&Math.abs(y)>.7&&z>1.2,info:outer('upper original premium rear pixel emitters; lower auxiliary lights excluded')},
      {part:p=>p.name==='BODYTYPE_LIFTBACK_COMMON'&&p.materialName==='REDGLASS',info:high('original roof-spoiler stop lens')}
    ],
    ioniq5:[
      {part:p=>p.name==='STOCK_LIGHTS'&&p.materialName==='REFRACT',point:(x,y,z)=>x<-2&&Math.abs(y)>.4&&z>.93,info:outer('outer upper rear pixel guides; front guides and central/lower lamps excluded')},
      {part:p=>p.name==='ExteriorBaseModel'&&p.materialName==='REDREFLECTOR',point:(x,y,z)=>x<-1.7&&Math.abs(y)<.41&&z>1.4,info:high('original rear-spoiler strip, distinguished from lower reflectors by source part and position')}
    ],
    santafe:[
      {part:p=>p.materialName==='L_lamp_REF_square_Rear_On.001',info:outer('original H-shaped rear stop emitters; separate rear-direct/fog parts excluded')},
      {part:p=>p.name==='Object154'&&p.materialName==='L_lamp_REF_square_C.001',info:high('original spoiler stop emitter')}
    ],
    morning:[
      {part:p=>p.name==='Ext_GTL_taillights_chromered001'&&p.materialName==='Chrome',info:outer('original red-lens optical guides; amber Lights_red bulb material and lower bumper lamps excluded')},
      {part:p=>p.name==='Mesh220_9'&&p.materialName==='Rearlight',point:(x,y,z)=>x<-1.4&&Math.abs(y)<.25&&z>1.30,info:high('upper central spoiler lens within the combined rear-lens source')}
    ],
    k5:[
      {part:p=>p.materialName==='Red_Light'&&p.name==='lights rear_Red_Light_0',info:outer('facelift original rear red light guides; combined bumper-reflector material excluded')},
      {part:p=>p.name==='lights glass_Material #2125716590_0'&&p.materialName==='Material_2125716590',point:(x,y,z)=>x<-2&&z>.73,info:{...outer('original outer red stop lens above lower auxiliary/reflector region; separate clear lens retained'),cover:true}}
    ],
    carnival:[
      {part:p=>p.name==='RL red001'&&p.materialName==='rl signal on',info:outer('original red outer star-map guides; separate RL signal amber bars excluded')},
      {part:p=>p.materialName==='rear stop',info:high('original rear-spoiler stop strip')}
    ],
    g80:[
      {part:p=>p.materialName==='LGT_STOP_CR_RED',info:outer('original STOP optical material; reverse and reflector materials excluded')},
      {part:p=>p.materialName==='Glass_Rear_Red',point:(x,y,z)=>x<-1.9&&z>.75,info:{...outer('two original upper red stop-lamp cover bands; lower bumper reflector excluded'),cover:true}},
      {part:p=>p.name==='92401T1010_21'&&p.materialName==='EXT_COMMON_GLASS_IOR_16',info:{...outer('original outer red stop-lamp optical cover'),cover:true}}
    ],
    g70:[
      {part:p=>p.name==='Object_18'&&p.materialName==='Material__293',
        component:b=>b.max[1]-b.min[1]>.20,
        info:{...outer('outer C-shaped stop/tail guide on each original lamp'),position:true}},
      {part:p=>p.name==='Object_18'&&p.materialName==='Material__293',
        info:outer('three inner stop blades in each original lamp')}
    ],
    supra:[
      {part:p=>p.materialName==='tailight',info:outer('original outer red guides; the separate ECE turn wedge inside the horseshoe stays independent')},
      {part:p=>p.materialName==='tailight.004',info:high('original central rear-window stop strip')}
    ],
    bmw_m2:[
      // The F87 manual separates the L-shaped running light, three lower
      // service-brake chambers and one upper brake-force lamp on each side.
      {part:p=>p.materialName==='MAT_BACKLIGHT',sourcePart:n=>n==='pPlane22',
        surface:{positionLamp:true,material:4,color:[1,.17,.19],texture:f87Atlas,textureOpaque:true,textureIndex:undefined,alpha:1}},
      {part:p=>p.materialName==='MAT_GLASS',sourcePart:n=>n==='r_glass_01',
        surface:{opticalCover:true,material:1,color:[.49,.11,.12],texture:null,textureIndex:undefined,alpha:.07}},
      {part:p=>p.materialName==='MAT_BACKLIGHT',sourcePart:n=>n==='glass_02',
        surface:{opticalCover:true,material:1,color:[.60,.62,.64],texture:null,textureIndex:undefined,alpha:.30}},
      {part:p=>p.materialName==='MAT_BACKLIGHT',sourcePart:n=>n==='red_02',
        info:outer('three original lower service brake bulbs with their chamber')},
      {part:p=>p.materialName==='MAT_BACKLIGHT',sourcePart:n=>n==='r_glass_02',
        surface:{color:[.31,.038,.050],texture:f87Atlas,textureOpaque:true,textureIndex:undefined},
        info:{...outer('three original lower P21W bulb positions behind the ruby lens'),cover:true,
          emissionMap:true,sampleEmission:f87BulbStrength,tint:[1,.25,.18]}},
      {part:p=>p.materialName==='MAT_BACKLIGHT',sourcePart:n=>n==='red_08'||n==='red_09',
        info:{...outer('upper brake-force lamp'),minDeceleration:5}},
      {part:p=>p.materialName==='MAT_BACKLIGHT',sourcePart:n=>n==='r_glass_04',
        info:{...outer('upper brake-force lamp lens'),cover:true,minDeceleration:5}}
    ],
    avante_n:[
      {part:p=>/_RedMain1$/.test(p.materialName||''),info:outer('original outer rear stop emitters; reflectors, red trim and shared DRLs excluded')},
      {part:p=>/_BrakeLightsGlass$/.test(p.materialName||''),point:(x,y,z)=>x<-1.7&&Math.abs(y)>.36&&z>.83,info:{...outer('outer upper red stop areas of the original dark cover; lower clear turn/reverse region and center tail bar retained'),cover:true}},
      {part:p=>/_DarkRed$/.test(p.materialName||''),point:(x,y,z)=>x<-1.5&&Math.abs(y)<.2&&z>1,info:high('original central rear-window stop strip')}
    ],
    gr86:[
      {part:p=>p.materialName==='Ln4Mtl',point:(x,y,z)=>x<-1.6&&Math.abs(y)<.23&&z>.92,info:{...high('original central trunk stop strip'),restScale:.18}},
      {part:p=>p.materialName==='Ln4Mtl',point:x=>x<-1.5,surface:{color:[.31,.024,.034],material:2}},
      // Both the common cover and the inner turn lens are opaque in the source.
      {part:p=>(p.name==='Object_11'&&p.materialName==='Wind0011Mtl')||p.materialName==='Ln1Mtl',point:x=>x< -1.6,
        surface:{material:1,color:[.42,.45,.48],alpha:.13,texture:null,textureIndex:undefined,opticalCover:true}},
      // The outboard Bi-Beam projectors use the same material as the clear
      // inboard turn cup. Only that inboard cup and the rear turn cups rest dark.
      {part:p=>p.materialName==='FariFront1Mtl'||p.materialName==='Fari0051Mtl',
        point:(x,y)=>x< -1.5||(x>1.7&&Math.abs(y)<.59),surface:{turnReflector:true,material:3,color:[.40,.44,.48]}}
    ]
  };
  function compact(p,indices,sourceParts){
    const map=new Map(),vertices=[],remapped=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    for(const old of indices){let index=map.get(old);if(index===undefined){index=map.size;map.set(old,index);for(let j=0;j<8;j++){const value=p.vertices[old*8+j];vertices.push(value);if(j<3){bounds.min[j]=Math.min(bounds.min[j],value);bounds.max[j]=Math.max(bounds.max[j],value);}}}remapped.push(index);}
    const Index=map.size<65536?Uint16Array:Uint32Array;
    return {...p,vertices:new Float32Array(vertices),indices:new Index(remapped),indexType:Index.BYTES_PER_ELEMENT,bounds,triangles:indices.length/3,...(sourceParts?{sourceParts}:{} )};
  }
  // Small clear-lens pixels lose apparent brightness when minified against
  // their dark grid. Keep the optical footprint and unlit lens unchanged;
  // this brighter display red is an Ioniq-only emission calibration.
  const ioniqStopTint=Object.freeze([1,.38,.24]);
  function tag(p,info,id){return {...p,brakeLight:Object.freeze({vehicle:id,boost:id==='g80'?0:1,restScale:(id==='supra'||id==='gr86')?.35:1,...(id==='ioniq5'?{tint:ioniqStopTint}:{}),...info})};}

  // Several imported lenses are opaque, or attenuate a light twice. Project
  // the actual optical guides onto their own outer lens instead of emitting
  // the entire cover. In particular the clear/amber holes stay unlit. This
  // preserves all source buffers and needs no depth-test bypass or glow quad.
  const lensParts={
    g70:p=>p.name==='Object_15'&&p.materialName==='Material__290',
    staria:p=>p.name==='BODYTYPE_PREMIUM'&&p.materialName==='Glass',
    ioniq5:p=>p.name==='STOCK_LIGHTS'&&p.materialName==='CLEARGLASS',
    santafe:p=>/^rearlamp_set2_coverglass/.test(p.name),
    morning:p=>p.name==='Ext_GTL_taillights_glassclear1001',
    carnival:p=>p.name==='RL cover',
    k5:p=>p.name==='lights glass_Material #2125716590_0',
    supra:p=>/lampCover/.test(p.name)||p.name==='Object_19 | Object_20'&&p.materialName==='Glass.013',
    avante_n:p=>/_BrakeLightsGlass$/.test(p.materialName||'')||/_RedMainGlass$/.test(p.materialName||'')
  };
  // Fit the steady C and separate stop sector to the ZN8's original curved
  // red optic. The four clear turn cells occupy the opening inside this C.
  function gr86RearLights(parts){
    const lens=parts.find(p=>p.materialName==='Ln4Mtl'&&!p.brakeLight&&p.bounds?.max[0]<-1.5&&p.bounds.min[1]<-.4);
    if(!lens)return parts;
    const path=[[.496,.846],[.565,.846],[.634,.844],[.690,.843],[.708,.840],[.710,.830],
      [.708,.811],[.702,.794],[.694,.779],[.684,.766],[.669,.756],[.640,.747],[.601,.740],
      [.560,.735],[.514,.730],[.471,.726],[.429,.723]];
    function triangles(part){
      const surface=[];
      for(let i=0;i<(part?.indices.length||0);i+=3){
        const [a,b,c]=Array.from(part.indices.subarray(i,i+3),j=>part.vertices.subarray(j*8,j*8+3));
        if(Math.min(a[2],b[2],c[2])>.86||Math.max(a[2],b[2],c[2])<.71)continue;
        const dy=b[1]-a[1],dz=b[2]-a[2],ey=c[1]-a[1],ez=c[2]-a[2],den=dy*ez-dz*ey;
        if(Math.abs(den)>1e-10)surface.push({a,b,c,dy,dz,ey,ez,den,lo:Math.min(a[1],b[1],c[1]),hi:Math.max(a[1],b[1],c[1])});
      }
      return surface;
    }
    const skin=triangles(lens),cover=triangles(parts.find(p=>p.name==='Object_11'&&p.opticalCover));
    function at(y,z,surface,offset){
      let x=Infinity;
      for(const t of surface){
        if(y<t.lo||y>t.hi)continue;
        const u=((y-t.a[1])*t.ez-(z-t.a[2])*t.ey)/t.den,w=(t.dy*(z-t.a[2])-t.dz*(y-t.a[1]))/t.den;
        if(u>=0&&w>=0&&u+w<=1)x=Math.min(x,t.a[0]+u*(t.b[0]-t.a[0])+w*(t.c[0]-t.a[0]));
      }
      return Number.isFinite(x)?[x+offset,y,z]:null;
    }
    const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    const sections=[];
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.014);
      for(let j=0;j<n;j++)sections.push(lerp(a,b,j/n));
    }
    sections.push(path[path.length-1]);
    const rim=sections.map((p,i)=>{
      const a=sections[Math.max(0,i-1)],b=sections[Math.min(sections.length-1,i+1)];
      const dy=b[0]-a[0],dz=b[1]-a[1],scale=.0044/Math.hypot(dy,dz);
      return [[p[0]-dz*scale,p[1]+dy*scale],[p[0]+dz*scale,p[1]-dy*scale]];
    });
    const stop=[[[.652,.833],[.701,.833]],[[.647,.809],[.696,.808]],[[.637,.786],[.684,.783]],[[.653,.778],[.670,.770]]];
    function fitted(name,rows,color,stopLamp){
      const vertices=[],indices=[];
      for(const side of [-1,1]){
        let last=null;
        // The position guide sits behind the continuous outer glass. The
        // deeper stop reflector follows the red chamber and its molded ribs.
        const sample=(y,z)=>stopLamp?at(y,z,skin,-.00065):at(y,z,cover,.003);
        for(const [left,right] of rows){
          const center=lerp(left,right,.5),row=[];
          for(const point of [left,center,right]){
            const v=sample(side*point[0],point[1])||sample(side*(point[0]+center[0])*.5,(point[1]+center[1])*.5);
            row.push(v?vertices.length/8:-1);
            if(v)vertices.push(...v,-1,0,0,0,0);
          }
          if(last)for(let j=0;j<2;j++)for(const tri of [[last[j],last[j+1],row[j+1]],[last[j],row[j+1],row[j]]]){
            if(tri.every(k=>k>=0))indices.push(...tri);
          }
          last=row;
        }
      }
      const p={name,materialName:name,vertices:new Float32Array(vertices),indices:new Uint16Array(indices),indexType:2,triangles:indices.length/3,
        material:4,color,alpha:1,paint:false,texture:null,positionLamp:!stopLamp};
      return stopLamp?tag(p,{...outer('stock outboard brake reflector on the red ZN8 optic'),overlay:true,restScale:1,tint:[1,.10,.035]},'gr86'):p;
    }
    return [...parts,fitted('ZN8 rear position C',rim,[1,.065,.044],false),fitted('ZN8 outer stop sector',stop,[1,.13,.04],true)];
  }
  function lensOverlays(parts,id){
    const select=lensParts[id];if(!select)return parts;
    const covers=[];
    for(const p of parts.filter(select))for(let t=0;t<p.indices.length;t+=3){
      const a=[0,1,2].map(j=>Array.from(p.vertices.subarray(p.indices[t+j]*8,p.indices[t+j]*8+3)));
      if(a.some(q=>q[0]>-1))continue;
      const [A,B,C]=a,den=(B[2]-C[2])*(A[1]-C[1])+(C[1]-B[1])*(A[2]-C[2]);
      if(Math.abs(den)<1e-12)continue;
      covers.push({a,den,minY:Math.min(...a.map(q=>q[1])),maxY:Math.max(...a.map(q=>q[1])),minZ:Math.min(...a.map(q=>q[2])),maxZ:Math.max(...a.map(q=>q[2]))});
    }
    const project=(y,z)=>{
      let x=Infinity;
      for(const {a:[A,B,C],den,minY,maxY,minZ,maxZ}of covers){
        if(y<minY-1e-6||y>maxY+1e-6||z<minZ-1e-6||z>maxZ+1e-6)continue;
        const s=((B[2]-C[2])*(y-C[1])+(C[1]-B[1])*(z-C[2]))/den;
        const t=((C[2]-A[2])*(y-C[1])+(A[1]-C[1])*(z-C[2]))/den;
        if(s>=-1e-5&&t>=-1e-5&&s+t<=1.00001)x=Math.min(x,s*A[0]+t*B[0]+(1-s-t)*C[0]);
      }
      return Number.isFinite(x)?x-.0007:null;
    };
    // Picanto's red optical material also contains the back of the lamp bowl.
    // Preserve its opaque internal masks instead of projecting that hidden
    // backing over the clear indicator opening. A rear Y/Z grid bounds the
    // one-time visibility queries; no per-frame raycasts are introduced.
    const grid=new Map(),cell=(y,z)=>Math.floor(y*64)+','+Math.floor(z*64);
    if(id==='morning')for(const p of parts.filter(p=>(p.alpha??1)>=.99))for(let t=0;t<p.indices.length;t+=3){
      const a=[0,1,2].map(j=>Array.from(p.vertices.subarray(p.indices[t+j]*8,p.indices[t+j]*8+3)));
      if(a.some(q=>q[0]>-1)||a.every(q=>q[2]<.7)||a.every(q=>q[2]>1.1))continue;
      const [A,B,C]=a,den=(B[2]-C[2])*(A[1]-C[1])+(C[1]-B[1])*(A[2]-C[2]);if(Math.abs(den)<1e-12)continue;
      for(let y=Math.floor(Math.min(...a.map(q=>q[1]))*64);y<=Math.floor(Math.max(...a.map(q=>q[1]))*64);y++)for(let z=Math.floor(Math.min(...a.map(q=>q[2]))*64);z<=Math.floor(Math.max(...a.map(q=>q[2]))*64);z++){
        const key=y+','+z;if(!grid.has(key))grid.set(key,[]);grid.get(key).push({a,den});
      }
    }
    const visible=(x,y,z)=>{
      for(const {a:[A,B,C],den}of grid.get(cell(y,z))||[]){
        const s=((B[2]-C[2])*(y-C[1])+(C[1]-B[1])*(z-C[2]))/den,t=((C[2]-A[2])*(y-C[1])+(A[1]-C[1])*(z-C[2]))/den;
        if(s>=0&&t>=0&&s+t<=1&&s*A[0]+t*B[0]+(1-s-t)*C[0]<x-.001)return false;
      }return true;
    };
    const overlays=[];
    for(const p of parts.filter(p=>p.brakeLight&&!p.brakeLight.cover&&(p.brakeLight.role==='stop'||id==='supra'&&p.brakeLight.role==='high-mount'))){
      const points=new Map(),vertices=[],indices=[];
      for(let t=0;t<p.indices.length;t+=3){
        if(id==='morning'){
          const q=[0,1,2].map(j=>p.indices[t+j]*8),center=[0,1,2].map(j=>q.reduce((n,k)=>n+p.vertices[k+j],0)/3);
          if(!visible(...center))continue;
        }
        const triangle=[];
        for(let j=0;j<3;j++){
          const old=p.indices[t+j];let n=points.get(old);
          if(n===undefined){const k=old*8,y=p.vertices[k+1],z=p.vertices[k+2],x=project(y,z);
            n=x===null?-1:vertices.length/8;points.set(old,n);if(n>=0)vertices.push(x,y,z,-1,0,0,0,0);}
          triangle.push(n);
        }
        if(triangle.every(n=>n>=0))indices.push(...triangle);
      }
      if(!indices.length)continue;
      const I=vertices.length/8<65536?Uint16Array:Uint32Array;
      const position=!!p.brakeLight.position;
      overlays.push(tag({name:p.name+'-stop-lens',materialName:'projected-original-stop-guide',vertices:new Float32Array(vertices),indices:new I(indices),indexType:I.BYTES_PER_ELEMENT,triangles:indices.length/3,color:position?[.72,.036,.055]:[1,.03,.015],material:4,paint:false,alpha:1,texture:null},
        {role:p.brakeLight.role,overlay:true,...(position?{position:true}:{}),source:'original stop-guide silhouette fitted to its own rear lens; 0.7 mm display offset'},id));
    }
    if(id==='morning'){
      // The GT-line's three lower reflector flutes shine through the same
      // rear cover. Fit their lit image to that lens using the very same
      // intersections as the red stop optics. Their chrome stays recessed
      // when unlit; the three optical windows stay separate.
      parts=parts.map(p=>{
        if(p.name!=='Ext_GTL_taillights_chrome__squares001'||p.turnPositions)return p;
        const turnPositions=new Float32Array(p.vertices.length/8*3);
        for(let i=0,k=0;i<p.vertices.length;i+=8,k+=3){
          const y=p.vertices[i+1],z=p.vertices[i+2],absY=Math.abs(y);
          // Light fills the bevel on each side of the narrow chrome facets.
          // Their measured centres are 13 mm apart; retain a dark groove.
          const center=absY<.655?.648:absY<.667?.661:.674;
          const windowY=y+Math.sign(y)*(absY-center)*.48;
          turnPositions[k]=project(windowY,z)??p.vertices[i];turnPositions[k+1]=windowY;turnPositions[k+2]=z;
        }
        return {...p,turnReflector:true,turnPositions};
      });
    }
    return [...parts,...overlays];
  }
  function split(parts,recipe,id){
    const out=[];
    for(const p of parts){
      if(p.brakeLight||p.drl||p.wheel||p.paint||!recipe.part(p)){out.push(p);continue;}
      if(!recipe.point&&!recipe.sourcePart&&!recipe.component){out.push(tag(p,recipe.info,id));continue;}
      const components=recipe.component&&root.VehicleDRL.componentMask(p,recipe.component);
      const sourceParts=p.sourceParts||[];
      if(recipe.sourcePart&&(!sourceParts.some(s=>recipe.sourcePart(s.name))||sourceParts.reduce((n,s)=>n+s.triangles,0)!==p.indices.length/3)){out.push(p);continue;}
      const selected=[],rest=[],selectedParts=[],restParts=[],v=p.vertices;let si=0,end=sourceParts[0]?.triangles||0;
      for(let t=0;t<p.indices.length/3;t++){
        while(t>=end&&si+1<sourceParts.length){si++;end+=sourceParts[si].triangles;}
        const tri=Array.from(p.indices.subarray(t*3,t*3+3)),x=tri.reduce((s,i)=>s+v[i*8],0)/3,y=tri.reduce((s,i)=>s+v[i*8+1],0)/3,z=tri.reduce((s,i)=>s+v[i*8+2],0)/3;
        const yes=components?components[t]:recipe.sourcePart?recipe.sourcePart(sourceParts[si].name):recipe.point(x,y,z);
        (yes?selected:rest).push(...tri);
      }
      if(!selected.length){out.push(p);continue;}
      if(recipe.sourcePart)for(const s of sourceParts)(recipe.sourcePart(s.name)?selectedParts:restParts).push(s);
      if(rest.length)out.push(compact(p,rest,recipe.sourcePart?restParts:undefined));
      const part=rest.length?compact(p,selected,recipe.sourcePart?selectedParts:undefined):p;
      const surface=recipe.surface?{...part,...recipe.surface}:part;
      out.push(recipe.info?tag(surface,recipe.info,id):surface);
    }
    return out;
  }
  // The IK exterior has opaque glazing and no cabin lamp. Fit the visible
  // lens to Object_35's outside sheet of rear glass in each LOD. Clipping to
  // its existing triangles keeps the lens flush across the curved window.
  // The 2019 manual, illustration OIK077040, puts it under the top moulding.
  const windowEdges=[[0,-1.217,1],[0,-1.163,-1],[1,-.213,1],[1,.213,-1]];
  function clipWindow(polygon,axis,limit,inside){
      const out=[];
      for(let j=0;j<polygon.length;j++){
        const a=polygon[(j+polygon.length-1)%polygon.length],b=polygon[j];
        const da=(a[axis]-limit)*inside,db=(b[axis]-limit)*inside;
        if((da>=0)!==(db>=0)){
          const f=da/(da-db);out.push(a.map((value,k)=>value+f*(b[k]-value)));
        }
        if(db>=0)out.push(b);
      }
      return out;
  }
  function windowLensOverlap(v,a,b,c){
    return Math.min(v[a],v[b],v[c])<=-1.163&&Math.max(v[a],v[b],v[c])>=-1.217&&
      Math.min(v[a+1],v[b+1],v[c+1])<=.213&&Math.max(v[a+1],v[b+1],v[c+1])>=-.213&&Math.max(v[a+2],v[b+2],v[c+2])>1.2;
  }
  function g70WindowStop(parts){
    const glass=parts.find(p=>p.name==='Object_35'&&p.materialName==='window_glass1');
    if(!glass)return parts;
    const vertices=[],indices=[],v=glass.vertices,ix=glass.indices;
    for(let i=0;i<ix.length;i+=3){
      const a=8*ix[i],b=8*ix[i+1],c=8*ix[i+2];
      if(v[a+5]+v[b+5]+v[c+5]<0||!windowLensOverlap(v,a,b,c))continue;
      let polygon=[a,b,c].map(k=>Array.from(v.subarray(k,k+6)));
      for(const [axis,limit,inside] of windowEdges)polygon=clipWindow(polygon,axis,limit,inside);
      const start=vertices.length/8;
      for(const [x,y,z,nx,ny,nz] of polygon)vertices.push(x,y,z+.0006,nx,ny,nz,0,0);
      for(let j=1;j+1<polygon.length;j++)indices.push(start,start+j,start+j+1);
    }
    if(!indices.length)return parts;
    const lens={name:'G70 upper backlight stop lens',materialName:'fitted G70 high-mount LED',vertices:new Float32Array(vertices),indices:new Uint16Array(indices),
      indexType:2,triangles:indices.length/3,material:4,alpha:1,color:[.115,.050,.057],paint:false,texture:null};
    return [...parts,tag(lens,{...high('LED lens fitted to the upper centre of the rear window, 2019 manual OIK077040'),
      overlay:true,restingLens:true,tint:[1,.15,.075]},'g70')];
  }
  // An opaque, coarse window can overwrite a small coplanar lens when the
  // standalone Canvas sorts faces by their mean depth. Cut the exact same
  // aperture through the two existing window sheets for its painter only.
  function canvasSurface(p,id){
    if(id!=='g70'||!(p.name==='Object_35'&&p.materialName==='window_glass1'||p.name==='Object_23'&&p.materialName==='Material__368'))return p;
    const v=p.vertices,ix=p.indices,vertices=Array.from(v),indices=[];
    let changed=false;
    for(let i=0;i<ix.length;i+=3){
      const a=8*ix[i],b=8*ix[i+1],c=8*ix[i+2];
      if(!windowLensOverlap(v,a,b,c)){indices.push(ix[i],ix[i+1],ix[i+2]);continue;}
      const tri=[a,b,c].map(k=>Array.from(v.subarray(k,k+8))),outside=[];
      let polygon=tri;
      for(const [axis,limit,inside] of windowEdges){
        const rest=clipWindow(polygon,axis,limit,-inside);
        if(rest.length>=3)outside.push(rest);
        polygon=clipWindow(polygon,axis,limit,inside);
      }
      if(polygon.length<3){indices.push(ix[i],ix[i+1],ix[i+2]);continue;}
      changed=true;
      for(const ring of outside){
        const start=vertices.length/8;
        for(const q of ring)vertices.push(...q);
        for(let j=1;j+1<ring.length;j++)indices.push(start,start+j,start+j+1);
      }
    }
    return changed?{...p,vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}:p;
  }
  function torresOverlays(data){
    const cameras=data.photoProjection?.cameras,cam=cameras?.reduce((a,b)=>a.eye[0]<b.eye[0]?a:b);
    if(!cam||cam.eye[0]>-.9)return [];
    const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0),offset=cam.offset||[0,0,0];
    const project=p=>{const q=p.map((v,i)=>v+offset[i]),depth=cam.distance-dot(cam.eye,q);return [(cam.center[0]+cam.focal*dot(cam.right,q)/depth)/cam.width,(cam.center[1]-cam.focal*dot(cam.up,q)/depth)/cam.height,depth];};
    const triangles=[];
    for(const p of data.primitives){if(!p.photoProjected||p.wheel)continue;const v=p.vertices;
      for(let i=0;i<p.indices.length;i+=3){const a=[0,1,2].map(j=>Array.from(v.subarray(p.indices[i+j]*8,p.indices[i+j]*8+3)));if(a.some(q=>q[0]>-1.5)||a.every(q=>q[2]<.65))continue;const uv=a.map(project);triangles.push({a,uv,minU:Math.min(...uv.map(q=>q[0])),maxU:Math.max(...uv.map(q=>q[0])),minV:Math.min(...uv.map(q=>q[1])),maxV:Math.max(...uv.map(q=>q[1]))});}
    }
    function surface(u,w){
      let best=null,bestDepth=Infinity;
      for(const tri of triangles){if(u<tri.minU-1e-7||u>tri.maxU+1e-7||w<tri.minV-1e-7||w>tri.maxV+1e-7)continue;const {a,uv}=tri,[A,B,C]=uv,den=(B[1]-C[1])*(A[0]-C[0])+(C[0]-B[0])*(A[1]-C[1]);if(Math.abs(den)<1e-12)continue;
        const s=((B[1]-C[1])*(u-C[0])+(C[0]-B[0])*(w-C[1]))/den,t=((C[1]-A[1])*(u-C[0])+(A[0]-C[0])*(w-C[1]))/den;
        if(s< -1e-7||t< -1e-7||s+t>1.0000001)continue;
        const weights=[s/A[2],t/B[2],(1-s-t)/C[2]],sum=weights.reduce((m,n)=>m+n,0),depth=1/sum;
        if(depth<bestDepth){bestDepth=depth;best=[0,1,2].map(j=>weights.reduce((m,n,i)=>m+n*a[i][j],0)/sum);}
      }
      return best;
    }
    // Calibrated to the original rear turntable frame23 (1440x729 image).
    // Only the three red vertical stop elements per side and roof stop strip
    // are overlaid; white reversing areas and the bumper reflectors stay photo.
    const regions=[...[[461,465],[469,473],[477,481],[959,963],[967,971],[975,979]].map(([a,b])=>({rect:[a,333,b,369],role:'stop'})),{rect:[635,121,806,125],role:'high-mount'}];
    const parts=[];
    for(let r=0;r<regions.length;r++){
      const {rect:[x0,y0,x1,y1],role}=regions[r],vertices=[],indices=[],rows=role==='stop'?8:1,cols=role==='stop'?1:20;
      for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){
        const uv=[[k/cols,j/rows],[(k+1)/cols,j/rows],[(k+1)/cols,(j+1)/rows],[k/cols,(j+1)/rows]].map(([u,v])=>[(x0+(x1-x0)*u)/1440,(y0+(y1-y0)*v)/729]);
        const points=uv.map(([u,v])=>surface(u,v));if(points.some(p=>!p))continue;
        const start=vertices.length/8;for(const p of points)vertices.push(p[0]-.004,p[1],p[2],-1,0,0,0,0);indices.push(start,start+1,start+2,start,start+2,start+3);
      }
      if(!indices.length)continue;
      const p={name:'torres-stop-overlay-'+r,materialName:'source-photo-stop-overlay',vertices:new Float32Array(vertices),indices:new Uint16Array(indices),indexType:2,triangles:indices.length/3,color:[.85,.012,.018],material:4,paint:false,alpha:1,texture:null,photoProjected:false};
      parts.push(tag(p,{role,overlay:true,source:'small stop regions fitted to original rear photo and existing hull surface; 4 mm display offset'},data.id));
    }
    return parts;
  }
  function prepare(data){
    if(!data||!Array.isArray(data.primitives)||(!recipes[data.id]&&data.id!=='torres'))return data;
    if(cache.has(data))return cache.get(data);
    let result;
    if(data.id==='torres'){
      const overlays=torresOverlays(data);
      result={...data,primitives:[...data.primitives,...overlays]};
      // Its normal Canvas body is generated by VehicleMeshes rather than a
      // decoded fallback. The integration uses these same source-space overlays.
      result.brakeLightOverlays=overlays;
    }else{
      // For fitted models retain the source cover itself, unsplit and unlit.
      const convert=parts=>{
        const selected=lensOverlays(recipes[data.id].filter(recipe=>!lensParts[data.id]||!recipe.info.cover).reduce((out,recipe)=>split(out,recipe,data.id),parts),data.id);
        if(data.id==='gr86')return gr86RearLights(selected);
        return data.id==='g70'?g70WindowStop(selected):selected;
      };
      result={...data,primitives:convert(data.primitives),...(data.fallbackPrimitives?{fallbackPrimitives:convert(data.fallbackPrimitives)}:{})};
    }
    cache.set(data,result);cache.set(result,result);return result;
  }
  function intensity(car,lamp){
    if(!lamp)return 0;
    if(lamp.minDeceleration&&!(car?.massKg>0&&car.serviceBrakeForceN>=lamp.minDeceleration*car.massKg))return 0;
    return Math.max(0,Math.min(1,car?.brakeLightState?.intensity||0));
  }
  const api=Object.freeze({prepare,intensity,canvasSurface});root.VehicleBrakeLights=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
