/* Indicator optics on the released A90, ZN8, F87 and Picanto meshes.
 * Component bounds use source metres (+X forward, +Z up) on both sides.
 * See data/VEHICLE-TURN-SIGNALS.md for the reference models and lamps. */
(function(root){
  'use strict';
  const front='front-indicator',rear='rear-indicator',side='side-repeater';

  // The full F87 mesh packs several optical parts into one draw group. Its
  // reduced mesh keeps them separate. The converter retains triangle spans
  // in both cases, including after the red stop lights have been split off.
  function bmwParts(part,material,names,bulb,select){
    const spans=new WeakMap();
    return {part,bulb,matches(p){
      if(p.materialName!==material||!p.sourceParts)return false;
      if(!spans.has(p)){
        let start=0;
        const selected=[];
        for(const item of p.sourceParts){
          const end=start+item.triangles;
          if(names.includes(item.name))selected.push([start,end]);
          start=end;
        }
        spans.set(p,start===p.indices.length/3?selected:[]);
      }
      return spans.get(p).length>0;
    },triangle:(x,y,z,p,i)=>(!select||select(x,y,z))&&spans.get(p).some(([start,end])=>i>=start&&i<end)};
  }

  const recipes={
    supra:[
      // The inner LED and its molded diffuser share the switchback optical
      // path. The larger diffuser is reflective in daylight and fills with
      // amber during a flash. Object_59 is the independent projector bank.
      {part:front,matches:p=>p.name==='Object_60'&&p.materialName==='headlight'&&!!p.drl},
      {part:front,matches:p=>p.name==='Object_70'&&p.materialName==='headlight.007'},
      {part:rear,matches:p=>p.name==='Object_11'&&p.materialName==='tailight.003'},
      {part:side,matches:p=>p.name==='Object_5'&&p.materialName==='glass.018'}
    ],
    gr86:[
      // The inboard signal optic and the larger outboard Bi-Beam projector
      // share Object_7. The curved clearance light is a separate material.
      {part:front,matches:p=>p.name==='Object_7'&&p.materialName==='FariFront1Mtl',
        triangle:(x,y)=>Math.abs(y)<.59},
      {part:rear,matches:p=>p.name==='Object_6'&&p.materialName==='Fari0051Mtl'},
      {part:side,matches:p=>p.name==='Object_3'&&p.materialName==='Bumperf0051Mtl'}
    ],
    bmw_m2:[
      // The original bulb cap is a separate connected component within
      // chrome_14; its surround and chrome_13 are faceted reflector faces.
      ...[-1,1].flatMap(side=>{
        // The source body is slightly rolled; the two caps differ by 22 mm
        // vertically. Measure each, including its matching reflector centre.
        const z=side<0?.680:.701;
        return [
          bmwParts(front,'MAT_FRONTLIGHT',['chrome_14'],[1.739,.778,z,-.014],
            (x,y,h)=>x<1.75&&side*y>.761&&side*y<.795&&Math.abs(h-z)<.016),
          bmwParts(front,'MAT_FRONTLIGHT',['chrome_13','chrome_14'],[1.739,.778,z,.038],(x,y)=>side*y>0),
          bmwParts(rear,'MAT_BACKLIGHT',['orange_01','o_glass_01'],[-1.972,.684,side<0?.868:.886,.052],(x,y)=>side*y>0)
        ];
      })
    ],
    morning:[
      // JA GT-line: the diagonal facets below the white upper guide are the
      // front turn optic. These faces sit 6–30 mm behind the clear cover;
      // the surrounding chrome lips and white upper/vertical guides stay unlit or white.
      {part:front,bulb:[1,.82,.11,-1],matches:p=>p.name==='Ext_headlights_GTL_chrome__squares001',
        component:b=>b.min[2]<.74&&b.max[2]<.78},
      // Type B diagram calls out the three lower reflector flutes in the
      // rear combination lamp, below the four separate red stop flutes.
      {part:rear,bulb:[1,.91,.23,-1],matches:p=>p.name==='Ext_GTL_taillights_chrome__squares001'},
      {part:side,matches:p=>/^Mesh22[12]_7$/.test(p.name)&&p.materialName==='Glass_clear',
        triangle:(x,y)=>Math.abs(y)>.8}
    ]
  };
  recipes.morning.prepareParts=parts=>{
    const cover=parts.find(p=>p.name==='Ext_headlights_GTL_glassclear001');
    return parts.map(p=>p.name==='Ext_headlights_GTL_chrome__squares001'?
      root.VehicleDRL.frontAperture(p,cover,.0025,.0045):p);
  };
  root.FleetTurnSignalOptics=recipes;
  if(typeof module!=='undefined'&&module.exports)module.exports=recipes;
})(typeof window!=='undefined'?window:globalThis);
