/* Indicator lenses in the facelift DL3 and KA4 assets. Source coordinates
 * are metres, before each car's handedness and body scale are applied. */
(function(root){
  'use strict';
  const frontGuide = {part:'front-indicator', matches:p=>!!p.drl, bulb:[1,.80,.10,-1]};
  const k5Rear=p=>p.materialName==='material'&&p.name.startsWith('lights rear_red_0');
  const optics = {
    k5:[
      frontGuide,
      {
        part:'rear-indicator',
        matches:k5Rear,bulb:[1,.845,.14,-1],
        // The trunk and quarter panel each carry half of the lower horizontal
        // optic. The upper stop surface, outer chevrons and bumper reflector
        // share its source material. Select the complete, disconnected guides.
        component:b=>b.min[2]>.907 && b.max[2]<.933 && b.max[1]-b.min[1]>.085
      },
      {
        part:'side-repeater',
        matches:p=>p.materialName==='steel2' && p.name.includes('mirrors_steel2_0'),
        triangle:(x,y)=>x>.53 && x<.70 && Math.abs(y)>.97
      }
    ],
    carnival:[
      {...frontGuide,bulb:[1,.89,.085,-1]},
      {part:'rear-indicator', matches:p=>p.name==='RL signal' && p.materialName==='rl emergency'},
      {part:'side-repeater', matches:p=>/^side signal [12]$/.test(p.name) && p.materialName==='side lamp'}
    ]
  };
  for(const id of ['k5','carnival']){
    optics[id].prepareParts=parts=>{
      // The KA4 includes the molded surround of its long upright and upper
      // diffuser in a second material of the very same inner lens.
      const cover=id==='k5'?parts.find(p=>p.name==='lights glass_glasss2222_0'):
        parts.find(p=>p.name==='HL_INNER LENS_SIGNAL'&&p.materialName==='Material #5402');
      const rearGlass=id==='k5'&&parts.find(p=>p.name==='lights glass_Material #2125716590_0');
      return parts.map(p=>{
        if(p.drl)return id==='k5'?root.VehicleDRL.frontAperture(p,cover,.006,.007):
          root.VehicleDRL.frontAperture(p,cover,.009,.010);
        // Both halves of the DL3 lower optic are recessed 5–7 mm under
        // the smoked lens. Keep its 3 mm trunk seam at exactly the stock
        // lateral coordinates; only the luminous height grows on a flash.
        if(rearGlass&&k5Rear(p))return root.VehicleDRL.lensAperture(p,rearGlass,0,.0055,-1);
        return p;
      });
    };
  }
  root.KiaTurnSignalOptics=optics;
  if(typeof module!=='undefined' && module.exports)module.exports=optics;
})(typeof window!=='undefined'?window:globalThis);
