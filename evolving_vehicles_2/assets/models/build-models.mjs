/** Reproducible local conversion of publicly served manufacturer meshes.
 * Install tooling: npm install --prefix output/model-tools @gltf-transform/core
 * @gltf-transform/extensions @gltf-transform/functions draco3dgltf meshoptimizer gl-matrix
 * Run from repository root: node evolving_vehicles_2/assets/models/build-models.mjs
 * Source meshes/assembly and provenance are preserved beside this script.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {gzipSync} from 'node:zlib';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {refineGenesisBPillar} from './genesis-b-pillar-surfaces.mjs';
import {refineG80RearBody} from './g80-rear-body.mjs';
import {preservePanelIndices} from './preserve-panel-indices.mjs';
const require=createRequire(path.resolve('output/model-tools/package.json'));
const {NodeIO}=await import(pathToFileURL(require.resolve('@gltf-transform/core')));
const {ALL_EXTENSIONS}=await import(pathToFileURL(require.resolve('@gltf-transform/extensions')));
const {weld,simplify,compactPrimitive}=await import(pathToFileURL(require.resolve('@gltf-transform/functions')));
const {MeshoptSimplifier}=await import(pathToFileURL(require.resolve('meshoptimizer')));
const draco=require('draco3dgltf'),{mat3,vec3}=require('gl-matrix');
await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule()});
const dir=path.dirname(fileURLToPath(import.meta.url));
const b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
function geometry(primitive,matrix,convert){
 compactPrimitive(primitive);
 const p=primitive.getAttribute('POSITION').getArray(),n=primitive.getAttribute('NORMAL')?.getArray(),uv=primitive.getAttribute('TEXCOORD_0')?.getArray();
 const data=new Float32Array(p.length/3*8),normalMatrix=mat3.normalFromMat4(mat3.create(),matrix),v=vec3.create(),nn=vec3.create(),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<p.length/3;i++){
  vec3.set(v,p[i*3],p[i*3+1],p[i*3+2]);vec3.transformMat4(v,v,matrix);
  vec3.set(nn,n?.[i*3]??0,n?.[i*3+1]??1,n?.[i*3+2]??0);vec3.transformMat3(nn,nn,normalMatrix);vec3.normalize(nn,nn);
  const q=convert(v,false),r=convert(nn,true);for(let j=0;j<3;j++){data[i*8+j]=q[j];data[i*8+j+3]=r[j];min[j]=Math.min(min[j],q[j]);max[j]=Math.max(max[j],q[j]);}
  data[i*8+6]=uv?.[i*2]??0;data[i*8+7]=uv?.[i*2+1]??0;
 }
 const raw=primitive.getIndices()?.getArray()||Uint32Array.from({length:p.length/3},(_,i)=>i);
 const indices=p.length/3<65536?new Uint16Array(raw):new Uint32Array(raw);
 return {vertices:b64(data),indices:b64(indices),indexType:indices.BYTES_PER_ELEMENT,bounds:{min,max},triangles:indices.length/3};
}
function classify(name,color,paint=false){
 if(paint)return 0;
 if(/glass|window|windshield/i.test(name)&&!/mirror|red|white|lens/i.test(name))return 1;
 if(/chrome|metal|rim|satin|disc|mirror|grille/i.test(name))return 3;
 if(/LED|DRL|STOP|BACKUP|turn|light|lamp/i.test(name)&&Math.max(...color)>.35)return 4;
 return 2;
}
function save(id,primitives,source){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const p of primitives)for(let j=0;j<3;j++){min[j]=Math.min(min[j],p.bounds.min[j]);max[j]=Math.max(max[j],p.bounds.max[j]);}
 const payload={id,source,bounds:{min,max},triangles:primitives.reduce((n,p)=>n+p.triangles,0),primitives};
 fs.writeFileSync(path.join(dir,id+'-runtime.js'),'/* Manufacturer source geometry; see SOURCES.json and MODEL-SOURCES.md. */\nManufacturerModels.registerCompressed('+JSON.stringify(gzipSync(JSON.stringify(payload),{level:9}).toString('base64'))+');\n');
 fs.writeFileSync(path.join(dir,id+'-runtime-summary.json'),JSON.stringify({...payload,primitives:primitives.map(({vertices,indices,texture,...p})=>({...p,textureBytes:texture?.length||0}))},null,2));
 console.log(id,primitives.length+' primitives',payload.triangles+' triangles',fs.statSync(path.join(dir,id+'-runtime.js')).size+' bytes',payload.bounds);
}
function simplifyG80Paint(primitive) {
 const accessor=primitive.getIndices(),indices=accessor.getArray();
 const positions=primitive.getAttribute('POSITION').getArray(),normals=primitive.getAttribute('NORMAL').getArray();
 if(indices.length!==409711*3)throw new Error('Recheck the G80 exterior panels.');
 // Face ranges of separate pressings in the pinned MY26 body assembly. Each
 // extra index is the last face of that pressing in the exporter's final batch.
 const sheets=[
  {name:'rear tow cover',first:20396,end:20915,extra:409698,weight:.50,ratio:1},
  {name:'rear bumper',first:23631,end:69948,extra:409693,weight:.75,ratio:.38},
  // The fuel flap sits flush with the left quarter and carries the same reflected line.
  {name:'fuel flap',first:79551,end:84451,weight:.48,ratio:.23},
  {name:'left front fender',first:102770,end:121436,extra:409685,weight:.48,ratio:.23},
  {name:'right front fender',first:121436,end:139728,extra:409684,weight:.48,ratio:.23},
  {name:'left rear door',first:139728,end:161029,extra:409683,weight:.55,ratio:.31},
  {name:'right rear door',first:190059,end:211229,extra:409680,weight:.55,ratio:.31},
  {name:'right rear quarter',first:230673,end:281683,extra:409678,weight:.48,ratio:.23},
  {name:'left rear quarter',first:301149,end:355230,extra:409676,weight:.48,ratio:.23},
  {name:'hood',first:387774,end:409675,weight:.25,ratio:.22}
 ];
 const [body]=MeshoptSimplifier.simplify(indices,positions,3,Math.floor(indices.length*.20/3)*3,.00045);
 const panels=new Set(),refined=[];
 for(const sheet of sheets){
  const count=sheet.end-sheet.first,hasExtra=sheet.extra!==undefined;
  const faces=new Uint32Array((count+(hasExtra?1:0))*3);
  faces.set(indices.subarray(sheet.first*3,sheet.end*3));
  if(hasExtra)faces.set(indices.subarray(sheet.extra*3,sheet.extra*3+3),count*3);
  for(const i of faces)panels.add(i);
  // Include normals in the error metric to retain the reflection across folds.
  const [result]=MeshoptSimplifier.simplifyWithAttributes(faces,positions,3,normals,3,
    [sheet.weight,sheet.weight,sheet.weight],null,Math.floor(faces.length*sheet.ratio/3)*3,.00045);
  refined.push(result);
 }
 const other=[];
 for(let i=0;i<body.length;i+=3){
  const a=body[i],b=body[i+1],c=body[i+2],panel=panels.has(a);
  if(panel!==panels.has(b)||panel!==panels.has(c))throw new Error('Recheck the boundary of the G80 exterior panels.');
  if(!panel)other.push(a,b,c);
 }
 const joined=new Uint32Array(refined.reduce((count,faces)=>count+faces.length,other.length));
 joined.set(other);let next=other.length;
 for(const faces of refined){joined.set(faces,next);next+=faces.length;}
 accessor.setArray(joined);
 compactPrimitive(primitive);
}
async function g80(){
 const assembly=JSON.parse(fs.readFileSync(path.join(dir,'g80/assembly.json'))),docs=new Map(),primitives=[];
 for(const file of new Set(assembly.instances.map(i=>i.file))){
  const doc=await io.read(path.join(dir,'g80',file));
  await doc.transform(weld());
  if(file==='G80_25T_Body_Paint_Draco.glb')simplifyG80Paint(doc.getRoot().listMeshes()[0].listPrimitives()[0]);
  else await doc.transform(simplify({simplifier:MeshoptSimplifier,ratio:.20,error:.00045}));
  docs.set(file,doc);
 }
 const center=.07338798;
 for(const inst of assembly.instances){
  const mesh=docs.get(inst.file).getRoot().listMeshes()[inst.mesh];
  for(const [i,p]of mesh.listPrimitives().entries()){
   const m=assembly.materials[inst.materials[i]||inst.materials[0]]||{},d=m.data||m,name=m.name||'',paint=inst.name==='model_body_paint';
   let color=d.diffuse||[.25,.25,.25],alpha=d.opacity??1;
   if(/Glass_Windshield/.test(name)){color=[.055,.075,.09];alpha=1;}
   if(/CHROME|Chrome|Rim_Chrome/i.test(name)&&Math.max(...color)<.2)color=[.65,.68,.70];
   if(/DRL|LED_LENS|LGT_R_BACKUP_REF/.test(name))color=[.8,.87,.9];
   if(/Glass_Rear_Red|LGT_POS_GLASS_WHITE/.test(name))color=[.6,.025,.03];
   const material=classify(name,color,paint);
   primitives.push({...geometry(p,inst.matrix,(v,normal)=>[-v[0]+(normal?0:center),v[2],v[1]+(normal?0:.0102)]),name:inst.name,materialName:name,color,material,paint,alpha,texture:null});
  }
 }
 const finished=primitives.map(p=>p.name==='model_body_paint'?refineG80RearBody(p):refineGenesisBPillar('g80',p));
 save('g80',finished,{kind:'manufacturer-mesh',label:'Genesis G80 2.5T · 공식 3D 외관',url:'https://playcanv.as/e/p/ignV6Ejt',configuration:'Public configurator active 2.5T body and wheel assembly; cosmetic trim is shared across simulated engines.'});
}
async function ioniq5(){
 const doc=await io.read(path.join(dir,'ioniq5/IONIQ5-7.glb'));
 await doc.transform(weld());
 const shell=doc.getRoot().listNodes().find(n=>n.getName()==='ExteriorBaseModel').getMesh();
 const body=shell.listPrimitives().find(p=>p.getMaterial()?.getName()==='AtlasWhiteMatte');
 const bodyPositions=body.getAttribute('POSITION').getArray();
 // Four outer door sheets of the pinned MY26 stock GLB. Each front sheet
 // has one additional face at the end of this shared paint primitive.
 const doorRanges=[[2451,2762],[3093,3308],[4541,4848],[4848,5085],[6310,6311],[6312,6313]];
 const simplifier={...MeshoptSimplifier,simplify(indices,positions,...options){
   const result=MeshoptSimplifier.simplify(indices,positions,...options);
   if(positions!==bodyPositions)return result;
   if(indices.length!==6315*3)throw new Error('Recheck the IONIQ 5 door assembly.');
   return [preservePanelIndices(indices,result[0],doorRanges),result[1]];
 }};
 await doc.transform(simplify({simplifier,ratio:.45,error:.00035}));
 const config=JSON.parse(fs.readFileSync(path.join(dir,'ioniq5/config.json'))),names=new Set(config.options[0].visibleObjs.map(n=>config.objectNames[n]||n)),primitives=[];
 for(const node of doc.getRoot().listNodes()){
  if(!node.getMesh()||!names.has(node.getName()))continue;
  for(const p of node.getMesh().listPrimitives()){
   const m=p.getMaterial(),name=m?.getName()||'',paint=/carpaint|body.?paint|exterior.?paint|AtlasWhite/i.test(name),base=m?.getBaseColorFactor()||[.4,.4,.4,1],texture=m?.getBaseColorTexture();
   let color=base.slice(0,3).map(x=>Math.pow(x,1/2.2)),alpha=base[3];
   // The race exterior uses dark privacy glazing; clear headlight lenses stay
   // transparent. This avoids unsorted opposite-side cabin glass overlays.
   if(/WINDOW/i.test(name)){color=[.055,.075,.085];alpha=1;}
   // Manufacturer coordinates are Y-up; orientation is verified by front lamps.
   primitives.push({...geometry(p,node.getWorldMatrix(),(v,normal)=>[-v[0],v[2],v[1]]),name:node.getName(),materialName:name,color,material:classify(name,color,paint),paint,alpha,texture:texture?'data:'+texture.getMimeType()+';base64,'+b64(texture.getImage()):null});
  }
 }
 save('ioniq5',primitives,{kind:'manufacturer-mesh',label:'Hyundai IONIQ 5 · 공식 3D 외관',url:'https://www.hyundai.com/au/en/cars/eco/ioniq5',configuration:'Official 2026 IONIQ 5 stock exterior; excludes N-Line/premium alternative parts.'});
}
const requested=process.argv[2];
if(requested&&!['g80','ioniq5'].includes(requested))throw new Error('Expected g80 or ioniq5.');
if(!requested||requested==='g80')await g80();
if(!requested||requested==='ioniq5')await ioniq5();
