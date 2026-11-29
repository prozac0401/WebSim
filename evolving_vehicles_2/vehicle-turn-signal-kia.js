/* Indicator lenses in the facelift DL3 and KA4 assets. Source coordinates
 * are metres, before each car's handedness and body scale are applied. */
(function(root){
  'use strict';
  const frontGuide = {part:'front-indicator', matches:p=>!!p.drl};
  const optics = {
    k5:[
      frontGuide,
      {
        part:'rear-indicator',
        matches:p=>p.materialName==='material' && p.name.startsWith('lights rear_red_0'),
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
      frontGuide,
      {part:'rear-indicator', matches:p=>p.name==='RL signal' && p.materialName==='rl emergency'},
      {part:'side-repeater', matches:p=>/^side signal [12]$/.test(p.name) && p.materialName==='side lamp'}
    ]
  };
  root.KiaTurnSignalOptics=optics;
  if(typeof module!=='undefined' && module.exports)module.exports=optics;
})(typeof window!=='undefined'?window:globalThis);
