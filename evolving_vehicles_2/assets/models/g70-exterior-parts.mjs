/* Selective material boundaries in the attributed, fixed-hash G70 source.
 * Runtime +X forward / +Y right / +Z up, metres.
 * Components are joined by quantized position to cross normal/UV seams. */
import {refineGenesisBPillar} from './genesis-b-pillar-surfaces.mjs';
const decode=(s,T)=>{const b=Buffer.from(s,'base64');return new T(b.buffer,b.byteOffset,b.byteLength/T.BYTES_PER_ELEMENT);};
const encode=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const colors={dark:[.018,.022,.027],darkChrome:[.14,.16,.18]};
function split(p,kind){
 const v=decode(p.vertices,Float32Array),ix=decode(p.indices,p.indexType===2?Uint16Array:Uint32Array),parent=Int32Array.from({length:v.length/8},(_,i)=>i),positions=new Map();
 const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const join=(a,b)=>{parent[find(b)]=find(a);};
 for(let i=0;i<parent.length;i++){
  const key=[0,1,2].map(a=>Math.round(v[i*8+a]*1e4)).join(',');
  if(positions.has(key))join(positions.get(key),i);else positions.set(key,i);
 }
 for(let i=0;i<ix.length;i+=3){join(ix[i],ix[i+1]);join(ix[i],ix[i+2]);}
 const components=new Map();
 for(let i=0;i<ix.length;i++){
  const id=find(ix[i]);let b=components.get(id);
  if(!b)components.set(id,b={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]});
  for(let a=0;a<3;a++){const n=v[ix[i]*8+a];b.min[a]=Math.min(b.min[a],n);b.max[a]=Math.max(b.max[a],n);}
 }
 const groups=new Map();
 for(let i=0;i<ix.length;i+=3){
  const b=components.get(find(ix[i]));let role='original';
  if(kind==='grille'&&b.min[0]>2.23&&b.min[1]>-.48&&b.max[1]<.48&&b.min[2]>.30&&b.max[2]<.70){
   role=b.max[1]-b.min[1]>.89&&b.max[2]-b.min[2]>.34?'grille-frame':'grille-support';
  }else if(kind==='grille-lattice' && b.min[0]>2.25 && b.min[2]>.296 && b.min[1]>-.485 && b.max[1]<.485){
   // Object_31 also includes three separate intakes below the crest.
   role='crest-lattice';
  }else if(kind==='rear-exhaust'){
   const x=(v[ix[i]*8]+v[ix[i+1]*8]+v[ix[i+2]*8])/3;
   const y=(v[ix[i]*8+1]+v[ix[i+1]*8+1]+v[ix[i+2]*8+1])/3,z=(v[ix[i]*8+2]+v[ix[i+1]*8+2]+v[ix[i+2]*8+2])/3;
   const radial=Math.hypot((y-(b.min[1]+b.max[1])/2)/((b.max[1]-b.min[1])/2),(z-(b.min[2]+b.max[2])/2)/((b.max[2]-b.min[2])/2));
   // Keep the oval lip metallic; the source's recessed closing surface should
   // read as a dark cavity, not a bright solid plug inside the exhaust.
   role=b.max[1]-b.min[1]>.18&&x<b.min[0]+.075&&radial>.72?'exhaust-tip':'exhaust-interior';
  }
  else if(kind==='rear-diffuser'){
   role=b.max[1]-b.min[1]>1.03?'rear-surround':b.max[1]-b.min[1]>.95?'rear-diffuser':'rear-mesh';
  }else if(kind==='rear-backing'&&b.max[0]<-2.0){role='rear-backing';
  }else if(kind==='window'&&b.min[2]>.87&&b.max[2]>1.20){role='window-frame';}
  else if(kind==='window'&&b.min[2]>.87&&b.max[2]<.96&&b.max[0]-b.min[0]>.90){role='window-frame';}
  else if(kind==='mirror-pillar'){
   if(b.max[0]<-.10&&b.max[2]>1.20)role='b-pillar';
   else if(b.min[0]>.49&&Math.min(Math.abs(b.min[1]),Math.abs(b.max[1]))>.81){
    // The source indicator/lower rim ends at z=.9331 m. Only the cap above
    // that existing boundary receives body paint; its underside stays black.
    const z=(v[ix[i]*8+2]+v[ix[i+1]*8+2]+v[ix[i+2]*8+2])/3;
    role=z>.934?'mirror-cap':'mirror-underside';
   }else role='mirror-mount';
  }
  if(!groups.has(role))groups.set(role,[]);groups.get(role).push(ix[i],ix[i+1],ix[i+2]);
 }
 if(groups.size===1&&groups.has('original'))return[p];
 return [...groups].map(([role,indices])=>{
  const map=new Map(),vertices=[],compact=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
  for(const old of indices){
   if(!map.has(old)){map.set(old,map.size);vertices.push(...v.subarray(old*8,old*8+8));for(let a=0;a<3;a++){bounds.min[a]=Math.min(bounds.min[a],v[old*8+a]);bounds.max[a]=Math.max(bounds.max[a],v[old*8+a]);}}
   compact.push(map.get(old));
  }
  const I=map.size<65536?Uint16Array:Uint32Array,result={...p,name:p.name+'__'+role,sourcePart:p.name,exteriorRole:role,
   vertices:encode(new Float32Array(vertices)),indices:encode(new I(compact)),indexType:I.BYTES_PER_ELEMENT,triangles:indices.length/3,bounds};
  if(role==='grille-frame'){result.color=[.84,.86,.88];result.material=3.4;}
  if(role==='crest-lattice'){result.color=[.63,.65,.67];result.material=3.4;}
  if(role==='grille-support'||role==='mirror-underside'||role==='mirror-mount'){result.color=colors.dark;result.material=2;}
  if(role==='exhaust-interior'||role==='rear-backing'){result.color=colors.dark;result.material=2;}
  if(role==='exhaust-tip'){result.color=[.57,.60,.63];result.material=3;}
  if(role==='rear-diffuser'){result.color=colors.dark;result.material=1;}
  if(role==='rear-surround'){result.color=[.27,.29,.31];result.material=3;}
  if(role==='rear-mesh'){result.color=[.055,.062,.069];result.material=3;}
  if(role==='b-pillar'){result.color=colors.dark;result.material=1;result.alpha=1;}
  if(role==='window-frame'){result.color=colors.darkChrome;result.material=3;}
  if(role==='mirror-cap'){result.paint=true;result.material=0;}
  return result;
 });
}
// Clip in the plane of each source triangle, preserving normals, UVs and
// winding along the cut. Both the roof and the quarter-window seals use it.
function clip(polygon,distance){
 const out=[];
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length],da=distance(a),db=distance(b);
  if(da>=0)out.push(a);
  if((da<0)!==(db<0))out.push(a.map((n,k)=>n+(b[k]-n)*da/(da-db)));
 }
 return out;
}

// Object_30 contains the pressed grooves of the closed sunroof in the same
// paint material as the antenna-side rear roof. The separate Object_24 rails
// are already painted. Split the original surface so the glass stays flush.
function splitRoof(part){
 const v=decode(part.vertices,Float32Array),ix=decode(part.indices,part.indexType===2?Uint16Array:Uint32Array);
 const groups=new Map();
 // Long triangles next to the rear gasket inherited its steep side-wall
 // normals. Fit the smooth crown on both banks of the groove (960 measured
 // points) so a glancing reflection follows the seal continuously.
 function sealNormal(p){
  const x=p[0]+.6125,y=p[1]-.000945,edge=Math.abs(x);
  if(edge>=.125||p[2]<1.2)return p;
  // The narrow side gutters turn downwards at the ends of this transverse
  // seam. Keep their lateral normals separate from the broad upper crown.
  const fade=Math.min(1,(.125-edge)/.055,Math.max(0,(.76-Math.abs(p[4]))/.48));
  const weight=fade*fade*(3-2*fade);
  const dx=.05287-.21594*x+.03553*y*y,dy=2*y*(-.09187+.03553*x)+.13549*y**3;
  const len=Math.hypot(dx,dy,1),normal=[-dx/len,-dy/len,1/len];
  const n=normal.map((target,i)=>p[3+i]+weight*(target-p[3+i])),norm=Math.hypot(...n);
  const result=p.slice();
  for(let k=0;k<3;k++)result[k+3]=n[k]/norm;
  return result;
 }
 function add(role,polygon){
  if(polygon.length<3)return;
  let group=groups.get(role);
  if(!group){group={vertices:[],indices:[],ids:new Map(),bounds:{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]}};groups.set(role,group);}
  const local=polygon.map(p=>{
   const point=sealNormal(p);
   const key=point.map(Math.fround).join(',');
   if(!group.ids.has(key)){
    group.ids.set(key,group.ids.size);group.vertices.push(...point);
    for(let n=0;n<3;n++){group.bounds.min[n]=Math.min(group.bounds.min[n],point[n]);group.bounds.max[n]=Math.max(group.bounds.max[n],point[n]);}
   }
   return group.ids.get(key);
  });
  for(let k=1;k+1<local.length;k++)if(local[0]!==local[k]&&local[0]!==local[k+1]&&local[k]!==local[k+1])group.indices.push(local[0],local[k],local[k+1]);
 }
 function assign(polygon,distance,role){
  if(polygon.every(p=>distance(p)<0))return polygon;
  if(polygon.every(p=>distance(p)>=0)){add(role,polygon);return [];}
  add(role,clip(polygon,distance));
  return clip(polygon,p=>-distance(p));
 }
 const front=p=>p[0]-(.201-.151*(p[1]-.000945)**2);
 // Inner edge of the side seal, sampled along the existing roof-to-rail join.
 const widths=[[-.615,.479],[-.45,.484],[-.25,.491],[-.05,.501],[.05,.509],[.15,.519],[.20,.526],[.31,.545]];
 function outsideSeal(p,side){
  const i=widths.findIndex((k,n)=>n>0&&p[0]<=k[0]);
  if(i<1)return -1;
  const [ax,ay]=widths[i-1],[bx,by]=widths[i];
  return side*(p[1]-.000945)-(ay+(by-ay)*(p[0]-ax)/(bx-ax));
 }
 for(let i=0;i<ix.length;i+=3){
  let poly=Array.from(ix.subarray(i,i+3),index=>Array.from(v.subarray(index*8,index*8+8)));
  if(poly[0][2]<1.2){add('original',poly);continue;}
  poly=assign(poly,p=>-.6155-p[0],'original');
  poly=assign(poly,p=>-.6095-p[0],'sunroof-seal');
  poly=assign(poly,p=>outsideSeal(p,-1),'sunroof-seal');
  poly=assign(poly,p=>outsideSeal(p,1),'sunroof-seal');
  poly=assign(poly,p=>front(p)-.0025,'sunroof-front-glass');
  poly=assign(poly,p=>front(p)+.0025,'sunroof-seal');
  add('sunroof-glass',poly);
 }
 return [...groups].map(([role,{vertices,indices,bounds}])=>{
  const original=role==='original',seal=role==='sunroof-seal';
  return {...part,name:part.name+'__'+role,sourcePart:part.name,exteriorRole:role,
   ...(!original&&{materialName:seal?'sunroof_weatherstrip':'sunroof_glazing',material:seal?2:1,paint:false,alpha:1,
    color:seal?[.026,.029,.032]:[.043,.058,.070]}),bounds,triangles:indices.length/3,indexType:2,
   vertices:encode(new Float32Array(vertices)),indices:encode(new Uint16Array(indices))};
 });
}
// The artist mesh joins each moving rear window and its fixed quarter light
// into one pane. Cut the divider footprint out of that curved surface. Clipping
// each front face also ends the strip exactly at the two modelled window rails.
function rearWindowDivider(glass){
 const v=decode(glass.vertices,Float32Array),ix=decode(glass.indices,glass.indexType===2?Uint16Array:Uint32Array);
 const vertices=[],indices=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
 // The period specifications side elevation and Genesis NYIAS photo 26 place
 // the beltline end about 0.135 wheelbases ahead of the rear axle. The roof end
 // is only 16 mm farther aft. Each end is clipped to its own side's window seal.
 const lowerX=-.900,upperX=-.916,lowerZ=.975,upperZ=1.252;
 const distance=p=>p[0]-(lowerX+(upperX-lowerX)*(p[2]-lowerZ)/(upperZ-lowerZ));
 for(let i=0;i<ix.length;i+=3){
  const corners=Array.from(ix.subarray(i,i+3),n=>Array.from(v.subarray(n*8,n*8+8)));
  const side=Math.sign(corners[0][1]);
  if(corners.reduce((sum,p)=>sum+p[4]*side,0)<1.5)continue;
  const polygon=clip(clip(corners,p=>.012-distance(p)),p=>.012+distance(p));
  if(polygon.length<3)continue;
  const start=vertices.length/8;
  for(const p of polygon){
   p[1]+=side*.003;
   const length=Math.hypot(p[3],p[4],p[5]);
   for(let a=0;a<3;a++){p[a+3]/=length;bounds.min[a]=Math.min(bounds.min[a],p[a]);bounds.max[a]=Math.max(bounds.max[a],p[a]);}
   vertices.push(...p);
  }
  for(let k=1;k+1<polygon.length;k++)indices.push(start,start+k,start+k+1);
 }
 if(!indices.length)throw Error('G70 rear divider did not meet the rear door glass');
 return {name:glass.name+'__rear-window-divider',sourcePart:glass.name,exteriorRole:'rear-window-divider',
  materialName:'rear_window_divider',material:1,color:colors.dark,alpha:1,paint:false,
  vertices:encode(new Float32Array(vertices)),indices:encode(new Uint16Array(indices)),indexType:2,triangles:indices.length/3,bounds};
}
export function refineG70Exterior(primitives){
 return primitives.flatMap(p=>{
  if(p.name==='Object_30'&&p.materialName==='Paint8')return splitRoof(p);
  if(p.name==='Object_59'&&p.materialName==='window_glass0')return [p,rearWindowDivider(p)];
  if(p.materialName==='Material__297')return[{...p,color:colors.dark,exteriorRole:'grille-backing'}];
  if(p.materialName==='Material__275')return split(p,'rear-exhaust');
  if(p.materialName==='Material__306')return split(p,'rear-diffuser');
  if(p.materialName==='Material__308')return[{...p,color:colors.dark,material:2,exteriorRole:'rear-backing'}];
  if(p.materialName==='Material__277')return split(p,'rear-backing');
  if(p.materialName==='chrome')return split(p,'grille-lattice');
  if(p.materialName==='chrome1')return split(p,'grille');
  if(/^chrome[34]$/.test(p.materialName))return split(p,'window');
  if(p.materialName==='Material__319')return split(p,'mirror-pillar');
  if(p.materialName==='Material__3190')return[{...p,color:colors.dark,material:1,alpha:1,exteriorRole:'b-pillar'}];
  return[p];
 }).map(p=>refineGenesisBPillar('g70',p));
}
