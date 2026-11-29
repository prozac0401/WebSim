/* Lamp optics in source metres (+X forward, +Z up). The renderer resolves
 * left/right after applying the individual model's handedness. */
(function(root){
  'use strict';
  const front = 'front-indicator', rear = 'rear-indicator', side = 'side-repeater';
  const cn7RearBowl=[-2.0615,.648,.785,.080];
  const g80RearDiffuser=[1,.92,.22,-1];
  const mx5HeadDiffuser=[1,.77,.095,-1],ne1PixelDiffuser=[1,.855,.055,-1];
  const stariaCellDiffuser=[1,.84,.17,-1];
  const optics = {
    g80: [
      {part: front, matches: p => p.materialName === 'LGT_DRL_TURN_LINE'},
      {part: front, matches: p => p.g80TurnWindow?.part===front,
        triangle:(x,y,z,p,i)=>i>=p.g80TurnWindow.first},
      // The Canadian model puts its red stop inserts in the two clear slots
      // used by the Korean turn lamps (item 3 in the RG3 rear diagram).
      // The surrounding red position/stop covers and the bumper stay red.
      {part: rear, bulb:g80RearDiffuser, matches: p => p.name === '92401T1010_17' && p.materialName === 'LGT_STOP_CR_RED'},
      {part: rear, bulb:g80RearDiffuser, matches: p => p.g80TurnWindow?.part===rear,
        triangle:(x,y,z,p,i)=>i>=p.g80TurnWindow.first},
      {part: side, matches: p => p.name === '92101T1530_75' && p.materialName === 'Glass_Light_2',
        triangle: x => x < 1.5}
    ],
    g70: [
      // The four bumper lens sections share a material with the headlamps.
      {part: front, matches: p => p.name === 'Object_10' && p.materialName === 'Material__286',
        triangle: (x, y, z) => z < .51},
      // On this 2019 body the outer bulb is the turn signal, the inner one
      // is the reverse light. The divider in the shared clear cover is at .57 m.
      {part: rear, matches: p => p.name === 'Object_14' && p.materialName === 'Material__289',
        triangle: (x, y, z, p, i) => {
          for(let j=0;j<3;j++)if(Math.abs(p.vertices[p.indices[3*i+j]*8+1])<.565)return false;
          return true;
        }}
    ],
    ioniq5: [
      // NE1 LED type B: 4 (DRL) and 5 (turn) share both pixel outlines on
      // each side. VehicleDRL has already separated those from the projectors.
      {part: front, bulb:ne1PixelDiffuser, matches: p => !!p.drl && p.name === 'STOCK_LIGHTS' && p.materialName === 'REFRACT'},
      // The low row of the upper arrays spans both the liftgate and quarter.
      // This overlay already maps the original individual pixel faces to the
      // outside of the lens. Adjacent rows retain their stop/position function.
      {part: rear, matches: p => p.name === 'STOCK_LIGHTS-stop-lens' && !!p.brakeLight?.overlay,
        triangle: (x, y, z) => Math.abs(y) > .4 && z > .947 && z < .962},
      {part: side, matches: p => p.name === 'STOCK_MIRROR' && p.materialName === 'CLEARGLASS'}
    ],
    santafe: [
      {part: front, bulb:mx5HeadDiffuser, matches: p => p.drl?.vehicle === 'santafe'},
      {part: rear, matches: p => p.fittedTurnLens === 'mx5-kr'},
      {part: side, matches: p => /^87610_P6000_0(?:11|44)$/.test(p.name) && p.materialName === 'L_lamp_Grass'}
    ],
    staria: [
      // The two upper cells have individual domed diffusers inside the bank.
      // Transmit their recessed emitters through those domes while the common
      // cover and the lower headlight cells keep their factory transparency.
      {part: front, bulb:stariaCellDiffuser, matches: p => p.name === 'VARIANTGROUP_HYBRID_HEADLIGHTS' && p.materialName === 'Chrome',
        component: b => b.min[2] > .74 && b.max[2] < .78 && b.max[0]-b.min[0] < .02},
      {part: front, bulb:stariaCellDiffuser, matches: p => p.name === 'VARIANTGROUP_HYBRID_HEADLIGHTS' && p.materialName === 'Glass',
        component: b => b.min[2] > .731 && b.max[2] < .80},
      {part: rear, matches: p => p.name === 'BODYTYPE_PREMIUM' && p.materialName === 'CheckerWhite',
          triangle: (x, y, z) => z > .925 && z < 1.071,
          stage: (x, y, z) => {
            // Four columns run across the face. The fifth wraps onto the flank
            // beyond the X gap. Remove the small tilt of the first four columns.
            const across=Math.abs(y)+.03*(z-1);
            if(x> -2.453)return 4;
            if(across>.830)return 3;
            if(across>.810)return 2;
            return across>.790?1:0;
          }},
      {part: side, matches: p => p.name === 'STARIA_COMMON' && p.materialName === 'Glass',
        triangle: (x, y) => Math.abs(y) > 1.09}
    ],
    avante_n: [
      // Both bulb globes, their fluted bowls and the outer covers survive in
      // each CN7 N LOD. Leave the clear covers in their original material.
      {part: front, bulb: [2.1655, .4905, .600, -.007], matches: p => /_HeadLightsGlass$/.test(p.materialName),
        component: b => b.min[0] > 2.155 && b.max[0] < 2.175 && b.min[2] > .586 && b.max[2] < .611},
      {part: front, bulb: [2.1655, .4905, .600, .025], matches: p => /_Elantra_N_DRLs$/.test(p.materialName) && !p.drl,
        component: b => b.min[0] > 2.14 && b.max[0] > 2.19 && b.max[2] < .63},
      // The source exports one rear globe as light glass, the other grouped
      // with the reflectors. Both have the same small bulb proportions.
      {part: rear, bulb: [-2.0615, .648, .785, -.007], matches: p => /_(?:BrakeLightsGlass|Elantra_N_DRLs)$/.test(p.materialName) && !p.brakeLight && !p.drl,
        component: b => b.min[0] > -2.074 && b.max[0] < -2.050 && b.min[2] > .772 && b.max[2] < .797},
      {part: rear, bulb: cn7RearBowl, matches: p => /_Elantra_N_DRLs$/.test(p.materialName) && !p.drl,
        component: b => b.max[0] < -2 && b.min[0] > -2.16 && b.max[0] - b.min[0] > .09 &&
          Math.min(Math.abs(b.min[1]), Math.abs(b.max[1])) > .522 && b.min[2] > .74 && b.max[2] < .82},
      {part: side, matches: p => /_HeadLightsGlass$/.test(p.materialName),
        triangle: x => x < 1}
    ]
  };
  // Cut each domestic optical field directly from the existing curved outer
  // cover and its adjoining insert. A chord spanning the two edges can fall
  // behind the molded lip even when both endpoints touch the source surface.
  function clipFace(points,distance){
    const out=[];
    let a=points[points.length-1],da=distance(a);
    for(const b of points){
      const db=distance(b);
      if((da<0)!==(db<0)){
        const t=da/(da-db);
        out.push(a.map((v,i)=>v+t*(b[i]-v)));
      }
      if(db>=0)out.push(b);
      a=b;da=db;
    }
    return out;
  }
  // Transmit the RG3 LED stripes through the patch of outer lens facing
  // each guide. The original fender repeater already emits at its outer
  // optical surface. Tinting only the deeply inset guides muted the other
  // two ends of the car, especially beneath the Canadian red rear glass.
  function g80Window(p){
    if(p.g80TurnWindow||p.turnPositions)return p;
    if(p.name==='92401T1010_17'&&p.materialName==='LGT_STOP_CR_RED'){
      // The export's red stop guide sits behind a wider clear aperture. Only
      // the amber channel fills this opening. Retain the factory brake shape.
      const turnPositions=new Float32Array(p.vertices.length/8*3);
      for(let i=0,k=0;i<p.vertices.length;i+=8,k+=3){
        const z=p.vertices[i+2],center=z<.81?.7855:.8327,offset=z-center;
        turnPositions[k]=p.vertices[i];turnPositions[k+1]=p.vertices[i+1];
        turnPositions[k+2]=z+Math.sign(offset)*Math.min(.0065,1.9*Math.abs(offset));
      }
      return {...p,turnPositions};
    }
    const head=p.name==='92101T1530_75'&&p.materialName==='Glass_Light_2';
    const tail=p.brakeLight?.cover&&(p.name==='92401T1010_13'||p.name==='92401T1010_21');
    if(!head&&!tail)return p;
    // Heights follow the centres of the two original guides in source metres.
    // The front aperture rises around the fender. The two rear lights each
    // have a different inboard end and a break at the edge of the trunk.
    const bands=[];
    for(const top of [false,true]){
      const height=head?(top?.687:.634):(top?.833:.785);
      const center=v=>height+(head?.048*(Math.abs(v[1])-.59):0);
      const half=head?.010:.009;
      const intervals=head?[[top?.596:.577,.914]]:top?[[.375,.601],[.615,.847]]:[[.406,.590],[.605,.849]];
      for(const [lo,hi] of intervals){
        bands.push([v=>Math.abs(v[1])-lo,v=>hi-Math.abs(v[1]),v=>v[2]-center(v)+half,
          v=>center(v)+half-v[2],v=>head?v[0]-(top?1.975:2.003):(top?-2.010:-2.050)-v[0]]);
      }
    }
    const vertices=Array.from(p.vertices),rest=[],lit=[],source=new Map(),rows=[];
    function point(i){
      if(!rows[i]){rows[i]=vertices.slice(i*8,i*8+8);source.set(rows[i],i);}
      return rows[i];
    }
    function append(out,poly){
      if(poly.length<3)return;
      const face=poly.map(v=>{
        if(!source.has(v)){source.set(v,vertices.length/8);vertices.push(...v);}
        return source.get(v);
      });
      for(let j=1;j<face.length-1;j++)out.push(face[0],face[j],face[j+1]);
    }
    for(let at=0;at<p.indices.length;at+=3){
      const a=p.indices[at],b=p.indices[at+1],c=p.indices[at+2];
      // A single material contains the headlamp and both fender repeaters.
      if(head&&p.vertices[8*a]<1.5){rest.push(a,b,c);continue;}
      let pending=[[point(a),point(b),point(c)]];
      for(const band of bands){
        const next=[];
        for(let poly of pending){
          if(band.some(plane=>poly.every(v=>plane(v)<0))){next.push(poly);continue;}
          for(const plane of band){
            if(poly.length<3||poly.every(v=>plane(v)>=0))continue;
            const outside=clipFace(poly,v=>-plane(v));
            if(outside.length>=3)next.push(outside);
            poly=clipFace(poly,plane);
          }
          append(lit,poly);
        }
        pending=next;
      }
      for(const poly of pending)append(rest,poly);
    }
    if(!lit.length)return p;
    const Index=vertices.length/8>65535?Uint32Array:Uint16Array;
    return {...p,vertices:new Float32Array(vertices),indices:new Index(rest.concat(lit)),indexType:Index.BYTES_PER_ELEMENT,
      triangles:(rest.length+lit.length)/3,g80TurnWindow:{part:head?front:rear,first:rest.length/3}};
  }
  optics.g80.prepareParts=parts=>parts.map(g80Window);

  // The original CN7 turns use a silver fluted bowl behind two skins of
  // black glass. Keep the dark finish around the stops and reverse optics.
  // Within the actual lower signal window, transmit the bulb through both
  // glass layers, including its tapered boundary on the outer shell.
  function cn7SignalWindow(p){
    if(!p.materialName?.endsWith('_BrakeLightsGlass')||p.opticalCover||p.brakeLight)return [p];
    const mask=root.VehicleDRL.componentMask;
    const inner=mask(p,b=>b.max[0]<-2&&b.min[2]>.745&&b.max[2]<.818&&
      Math.min(Math.abs(b.min[1]),Math.abs(b.max[1]))>.52&&b.max[1]-b.min[1]>.17);
    if(!inner.some(Boolean))return [p];
    const outside=mask(p,b=>b.min[0]<-2.13&&b.max[0]>-1.85&&b.min[2]<.74&&b.max[2]>.84);
    const vertices=Array.from(p.vertices),rest=[],clear=[];
    const vertex=i=>vertices.slice(8*i,8*i+8);
    const volume=[];
    for(const sign of [-1,1]){
      // These five tangent directions follow the nearly straight molded
      // borders: inner edge, sloping floor, angled outer edge, top and bevel.
      // Measure every supporting plane on this side and LOD's actual lens.
      const normals=[[-1,0],[-.145,-1],[1,-.24],[.040,1],[-1,.27]];
      const limits=normals.map(()=>-Infinity);
      for(let i=0;i<p.indices.length;i+=3)if(inner[i/3]){
        for(let j=0;j<3;j++){
          const k=p.indices[i+j]*8,y=sign*p.vertices[k+1],z=p.vertices[k+2];
          if(y<=0)continue;
          normals.forEach(([ny,nz],n)=>{limits[n]=Math.max(limits[n],ny*y+nz*z);});
        }
      }
      if(!Number.isFinite(limits[0]))return [p];
      volume.push(normals.map(([ny,nz],n)=>{
        // The outer skin sits about 9 mm ahead of the fluting. Its narrow
        // clear bevel also transmits light as seen from the rear quarter.
        const limit=limits[n]+.006*Math.hypot(ny,nz);
        return q=>limit-ny*sign*q[1]-nz*q[2];
      }));
    }
    function append(target,poly){
      if(poly.length<3)return;
      const first=vertices.length/8;
      for(const v of poly)vertices.push(...v);
      for(let j=1;j<poly.length-1;j++)target.push(first,first+j,first+j+1);
    }
    for(let i=0;i<p.indices.length;i+=3){
      const ix=[p.indices[i],p.indices[i+1],p.indices[i+2]];
      if(inner[i/3]){clear.push(...ix);continue;}
      if(!outside[i/3]){rest.push(...ix);continue;}
      let poly=ix.map(vertex);
      const planes=volume[poly[0][1]<0?0:1];
      if(planes.some(plane=>poly.every(v=>plane(v)<0))){rest.push(...ix);continue;}
      if(planes.every(plane=>poly.every(v=>plane(v)>=0))){clear.push(...ix);continue;}
      for(const plane of planes){
        if(!poly.length)break;
        if(poly.every(v=>plane(v)>=0))continue;
        append(rest,clipFace(poly,q=>-plane(q)));
        poly=clipFace(poly,plane);
      }
      append(clear,poly);
    }
    const source={...p,vertices:new Float32Array(vertices)};
    const part=indices=>root.VehicleDRL.compact(source,indices);
    return [part(rest),{...part(clear),name:p.name+' lower turn window',opticalCover:'cn7-rear-turn-window',
      material:1,color:[.19,.20,.205],alpha:.075,
      // Canvas has no depth buffer. Bake the light transmitted by the bowl
      // onto its own glass faces so the tessellated glass edge strokes do not
      // bury a subpixel bulb. These faces retain the shell's physical depth.
      canvasTurnEmitter:{part:rear,bulb:cn7RearBowl}}];
  }
  optics.avante_n.prepareParts=parts=>parts.some(p=>p.opticalCover==='cn7-rear-turn-window')
    ?parts:parts.flatMap(cn7SignalWindow);

  // Each NE1 pixel bank has its own recessed U-shaped guide. Its molded
  // prism cells extend a few millimetres past the white emitter. Keep both
  // unequal recess depths and the projector opening inside each U.
  optics.ioniq5.prepareParts=parts=>parts.map(p=>p.drl&&p.name==='STOCK_LIGHTS'&&p.materialName==='REFRACT'
    ?root.VehicleDRL.frontAperture(p,null,.00275,.0035):p);

  const tilePath='assets/models/mx5-lens-prisms.webp';
  const tile=root.document?.currentScript?.src?new URL(tilePath,root.document.currentScript.src).href:tilePath;
  optics.santafe.prepareParts=function(parts){
    // The four rectangles and crossbar have their own five molded openings.
    // Fill these small windows of the source glazing symmetrically; the white
    // cores and their decorative perimeter guides stay in the lamp housing.
    const frontGlass=parts.filter(p=>/^3DX_Headlamp_Front_SharedParts_3xf__file__1(?:19|20)$/.test(p.name));
    if(frontGlass.length===2)parts=parts.map(p=>{
      if(!p.drl||!['Box016','Box040','Object014','Object140'].includes(p.name))return p;
      const glass=frontGlass.find(g=>Math.sign(g.bounds.min[1])===Math.sign(p.bounds.min[1]));
      return root.VehicleDRL.frontAperture(p,glass,.0035,.003);
    });
    if(parts.some(p=>p.fittedTurnLens==='mx5-kr'))return parts;
    const inserts=parts.filter(p=>/^reardirect_set1_innerglass(?:003)?$/.test(p.name)&&p.materialName==='L_Rear_pattern_Grass_white.001');
    const covers=parts.filter(p=>/^reardirect_set1_coverglass(?:003)?$/.test(p.name)&&p.materialName==='L_Rear_pattern_Grass_red_B.001');
    if(covers.length!==2)return parts;

    const mesh=()=>({vertices:[],indices:[],bounds:{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]}});
    const rail=mesh(),reflector=mesh();
    for(const cover of covers){
      const side=Math.sign(cover.bounds.min[1]+cover.bounds.max[1]);
      const insert=inserts.find(p=>Math.sign(p.bounds.min[1]+p.bounds.max[1])===side);
      // The clear rail and two separate ruby fields sit inside a smoked rim.
      // Use the original outer lens and its adjoining insert wherever the
      // Korean optics cross the opening left by the export-market bulb.
      function addBand(target,from,to,drop,height){
        const top=q=>.634-.016*(side*q[1]-.322)-drop;
        const cuts=[q=>side*q[1]-from,q=>to-side*q[1],q=>top(q)-q[2],q=>q[2]-top(q)+height];
        let added=false;
        for(const source of [cover,insert].filter(Boolean)){
          const v=source.vertices,ix=source.indices;
          for(let t=0;t<ix.length;t+=3){
            let face=[0,1,2].map(j=>Array.from(v.subarray(ix[t+j]*8,ix[t+j]*8+6)));
            for(const cut of cuts){face=clipFace(face,cut);if(face.length<3)break;}
            if(face.length<3)continue;
            const first=target.vertices.length/8;
            for(const q of face){
              const depth=q[0]-.0007,len=Math.hypot(q[3],q[4],q[5])||1;
              target.vertices.push(depth,q[1],q[2],q[3]/len,q[4]/len,q[5]/len,
                (side*q[1]-from)/.024,(top(q)-q[2])/.024);
              for(let axis=0;axis<3;axis++){
                const c=axis===0?depth:q[axis];
                target.bounds.min[axis]=Math.min(target.bounds.min[axis],c);
                target.bounds.max[axis]=Math.max(target.bounds.max[axis],c);
              }
            }
            for(let j=1;j+1<face.length;j++)target.indices.push(first,first+j,first+j+1);
            added=true;
          }
        }
        return added;
      }
      if(!addBand(rail,.322,.776,0,.0115)||
         !addBand(reflector,.324,.578,.020,.020)||
         !addBand(reflector,.584,.773,.020,.020))return parts;
    }
    function fitted(mesh,material){
      return {...material,material:2,alpha:1,paint:false,texture:tile,textureRepeat:true,textureOpaque:true,
        vertices:new Float32Array(mesh.vertices),indices:new Uint16Array(mesh.indices),indexType:2,
        triangles:mesh.indices.length/3,bounds:mesh.bounds};
    }
    const lowerFaces=new Set([...covers,...inserts]);
    const domestic=parts.map(p=>lowerFaces.has(p)?{...p,material:2,color:[.15,.014,.024],alpha:1,
      paint:false,texture:null,textureIndex:undefined,domesticLampFrame:true}:p);
    return domestic.concat(
      fitted(rail,{name:'MX5 domestic bumper indicator',materialName:'clear LED turn guide',fittedTurnLens:'mx5-kr',color:[.48,.49,.48]}),
      fitted(reflector,{name:'MX5 domestic lower red prisms',materialName:'passive ruby retroreflector',domesticReflector:true,color:[.65,.029,.044]})
    );
  };
  root.HyundaiTurnSignalOptics = optics;
  if(typeof module !== 'undefined' && module.exports)module.exports = optics;
})(typeof window !== 'undefined' ? window : globalThis);
