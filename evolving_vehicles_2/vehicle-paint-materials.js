/* Source-specific paint boundaries. Geometry, textures and non-body parts stay
 * immutable. Torres uses complete OEM color photographs, never a whole-photo
 * tint or an inferred pixel mask. Shader colors/finishes are display estimates. */
(function(root){
'use strict';
const cache=new WeakMap();
// Median of the unoccluded center hood strip in each official front frame
// (05.jpg, normalized 1024x518: x430..594/y237..247). These are photo-matching
// fill colors, not measured factory pigments. No source pixels are recolored.
const torresPhotoFill=Object.freeze({EBL:'#848283',WAA:'#cbccc7',GAO:'#575d58',ADL:'#6d737f',BAS:'#172747',LAK:'#27282a'});
function prepare(data){
 if(!data||!Array.isArray(data.primitives)||!['avante_n','torres','g70','g80'].includes(data.id))return data;
 if(cache.has(data))return cache.get(data);
 const body=p=>!p.wheel&&!p.drl&&!p.drlCover&&(data.id==='avante_n'
  ?p.materialName==='M_2022_Hyundai_Elantra_N_Ceramic_White'
  :['inferred-painted-roof','inferred-painted-hood'].includes(p.name));
 const parts=list=>list.map(p=>{
  // The Genesis window appliques are opaque lacquered black trim.
  if(data.id==='g80')return p.name==='82250T1000_1'&&p.materialName==='S_GARNISH_923'?{...p,material:2.25}:p;
  if(data.id==='g70'){
   if(p.exteriorRole==='b-pillar'||p.exteriorRole==='rear-window-divider')return {...p,material:2.25};
   // Use the neutral satin values of the G80 grille and mouldings on the
   // separately modelled G70 brightwork. The black grille support, rubber
   // window seals and matte intake surround keep their source materials.
   if(p.name==='Object_33__grille-frame')return {...p,material:3.25,color:[.66,.68,.70]};
   if(p.name==='Object_31'&&p.materialName==='chrome')return {...p,color:[.46,.47,.48]};
   if(/^Object_5[4-7]__window-frame$/.test(p.name))return {...p,material:3.25,color:[.54,.56,.58]};
   // The red plastic cover is a smoked film above a separate white/clear
   // turn window. It should not glow uniformly behind the C and stop blades.
   if(p.name==='Object_15'&&p.materialName==='Material__290')return {...p,material:1,color:[.37,.018,.030],alpha:.78};
   return p;
  }
  if(!body(p))return p;
  // Inferred panels are not calibrated to visible source pixels: projecting
  // the hood stretched windshield pixels over it. Keep their geometry and use
  // a photo-matched fill with only a weak neutral reflection in the shader.
  if(data.id==='torres')return {...p,paint:true,photoPaint:true,photoPaintColors:torresPhotoFill,material:0};
  return {...p,paint:true,material:0};
 });
 const photoVariants=root.VehiclePaintPhotos?.[data.id]?.paintVariants;
 const result={...data,primitives:parts(data.primitives),
  ...(data.fallbackPrimitives?{fallbackPrimitives:parts(data.fallbackPrimitives)}:{}),
  ...(data.id==='torres'&&data.photoProjection&&photoVariants
   ?{photoProjection:{...data.photoProjection,paintVariants:photoVariants}}:{})};
 cache.set(data,result);cache.set(result,result);return result;
}
const api=Object.freeze({prepare});root.VehiclePaintMaterials=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
