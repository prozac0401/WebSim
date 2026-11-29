/* Lamp optics in source metres (+X forward, +Z up). The renderer resolves
 * left/right after applying the individual model's handedness. */
(function(root){
  'use strict';
  const front = 'front-indicator', rear = 'rear-indicator', side = 'side-repeater';
  const optics = {
    g80: [
      {part: front, matches: p => p.materialName === 'LGT_DRL_TURN_LINE'},
      // The Canadian model puts its red stop inserts in the two clear slots
      // used by the Korean turn lamps (item 3 in the RG3 rear diagram).
      // The surrounding red position/stop covers and the bumper stay red.
      {part: rear, matches: p => p.name === '92401T1010_17' && p.materialName === 'LGT_STOP_CR_RED'},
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
      {part: front, matches: p => !!p.drl && p.name === 'STOCK_LIGHTS' && p.materialName === 'REFRACT'},
      // The low row of the upper arrays spans both the liftgate and quarter.
      // This overlay already maps the original individual pixel faces to the
      // outside of the lens. Adjacent rows retain their stop/position function.
      {part: rear, matches: p => p.name === 'STOCK_LIGHTS-stop-lens' && !!p.brakeLight?.overlay,
        triangle: (x, y, z) => Math.abs(y) > .4 && z > .947 && z < .962},
      {part: side, matches: p => p.name === 'STOCK_MIRROR' && p.materialName === 'CLEARGLASS'}
    ],
    santafe: [
      {part: front, matches: p => p.drl?.vehicle === 'santafe'},
      {part: rear, matches: p => p.fittedTurnLens === 'mx5-kr'},
      {part: side, matches: p => /^87610_P6000_0(?:11|44)$/.test(p.name) && p.materialName === 'L_lamp_Grass'}
    ],
    staria: [
      // US4 type C lamp 1: the two upper optical cups inside the headlight.
      // Leave both their domed clear lenses and the common glazing transparent.
      {part: front, matches: p => p.name === 'VARIANTGROUP_HYBRID_HEADLIGHTS' && p.materialName === 'Chrome',
        component: b => b.min[2] > .74 && b.max[2] < .78 && b.max[0]-b.min[0] < .02},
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
      {part: rear, bulb: [-2.0615, .648, .785, .036], matches: p => /_Elantra_N_DRLs$/.test(p.materialName) && !p.drl,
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
  const tilePath='assets/models/mx5-lens-prisms.webp';
  const tile=root.document?.currentScript?.src?new URL(tilePath,root.document.currentScript.src).href:tilePath;
  optics.santafe.prepareParts=function(parts){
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
