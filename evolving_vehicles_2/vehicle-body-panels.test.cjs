'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib');

function parts(id,level='primitives'){
  let data;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'assets/models',id+'-runtime.js'),'utf8'),{
    ManufacturerModels:{registerCompressed:encoded=>{data=JSON.parse(zlib.gunzipSync(Buffer.from(encoded,'base64')));}}
  });
  return data[level];
}

function decode(data,Type){
  const bytes=Buffer.from(data,'base64');
  return new Type(bytes.buffer,bytes.byteOffset,bytes.byteLength/Type.BYTES_PER_ELEMENT);
}

// A lateral ray hits the outer sheet before the door's inner return. Interpolate
// the same vertex normals used for the moving specular highlight in WebGL.
function checkSheet(part,samples,axes=[0,1,2],angleLimit=.15,depthLimit=.0001){
  const [across,out,up]=axes;
  const v=decode(part.vertices,Float32Array),indices=decode(part.indices,part.indexType===2?Uint16Array:Uint32Array);
  for(const [side,x,z,expectedDepth,...normal] of samples){
    let hit;
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*8,b=indices[i+1]*8,c=indices[i+2]*8;
      const ax=v[a+across]-v[c+across],az=v[a+up]-v[c+up],bx=v[b+across]-v[c+across],bz=v[b+up]-v[c+up],det=ax*bz-az*bx;
      if(Math.abs(det)<1e-12)continue;
      const u=((x-v[c+across])*bz-(z-v[c+up])*bx)/det,w=(ax*(z-v[c+up])-az*(x-v[c+across]))/det,t=1-u-w;
      if(Math.min(u,w,t)<-1e-9)continue;
      const mix=k=>u*v[a+k]+w*v[b+k]+t*v[c+k],depth=side*mix(out);
      if(!hit||depth>hit.depth)hit={depth,n:[mix(3+across),side*mix(3+out),mix(3+up)]};
    }
    const label=part.name+' side '+side+' at '+[x,z];
    assert.ok(hit&&Math.abs(hit.depth-expectedDepth)<depthLimit,label+' source depth');
    const dot=hit.n.reduce((s,n,k)=>s+n*normal[k],0)/(Math.hypot(...hit.n)*Math.hypot(...normal));
    assert.ok(dot>Math.cos(angleLimit*Math.PI/180),label+' source normal');
  }
}

test('STARIA front and sliding doors retain the source lower fold, mid-panel crown and upper shoulder on both sides',()=>{
  const body=parts('staria').find(p=>p.name==='STARIA_COMMON'&&p.materialName==='YAC');
  // Reference rays measured on the full STARIA_SPINNER_06122026.glb.
  checkSheet(body,[
    [-1,-.425,.39,.937626,-.002984,.977815,-.209451],[-1,-.425,.71,.975495,-.003915,.999751,-.021975],
    [-1,-.425,1.075,.958100,-.006938,.993680,.112035],[-1,.35,.39,.934574,.014328,.979201,-.202388],
    [-1,.35,.71,.972129,.012545,.999249,-.036655],[-1,.35,1.075,.956490,.010937,.992953,.118006],
    [1,-.95,.39,.940894,.054498,.977440,-.204059],[1,-.95,.71,.974707,.019796,.999804,-.000547],
    [1,-.95,1.075,.951477,-.019762,.993684,.110462],[1,.8,.39,.930345,.014413,.979638,-.200254],
    [1,.8,.71,.967868,.014813,.999657,-.021617],[1,.8,1.075,.946174,.029234,.989765,.139678]
  ]);
});

test('Morning driver front and rear door skins follow the dealer model around the shut line',()=>{
  const model=parts('morning'),front=model.find(p=>p.name==='Mesh222'),rear=model.find(p=>p.name==='Mesh224');
  // Reference rays measured in the public Picanto viewer's closed-door pose.
  checkSheet(front,[
    [1,-.27,.645,.795113,-.004979,.999985,.002169],[1,-.29,.695,.794524,-.019687,.999042,.039092],
    [1,-.23,.600,.794963,-.010932,.999594,-.026308],[1,-.21,.71,.793612,.000707,.998563,.053579]
  ]);
  checkSheet(rear,[
    [1,-.32,.745,.791002,.001570,.996855,.079231],[1,-.32,.695,.794473,-.003642,.999382,.034958],
    [1,-.34,.520,.789936,-.012038,.997168,-.074238],[1,-.35,.730,.791967,-.004288,.997837,.065600]
  ]);
});

test('G70 bumper, recessed rear face and trunk deck retain their original curved paint normals',()=>{
  const model=parts('g70'),bumper=model.find(p=>p.name==='Object_28'),trunk=model.find(p=>p.name==='Object_29');
  // Rays through outward-facing triangles in the attributed G70 GLB, in the runtime axes.
  checkSheet(bumper,[
    [-1,.5725,.4052,2.250334,.294183,.476728,.828364],[-1,-.335,.4052,2.330288,-.183517,.971763,-.148315],
    [-1,.3415,.4052,2.329421,.182817,.970554,-.156856],[-1,.028,.5716,2.349333,.012786,.968893,.247148]
  ],[1,0,2],.6,.00025);
  checkSheet(trunk,[
    [-1,.007,.886,2.267007,.001760,.999997,-.001392],[-1,.370,.886,2.238987,.170994,.985085,-.019216],
    [-1,-.2075,.8732,2.214927,-.063629,.985368,.158120]
  ],[1,0,2],.6,.00025);
  checkSheet(trunk,[
    [1,-.491,-2.1832,.991368,-.043901,.998776,.022787],[1,.499,-2.1832,.991095,.058663,.998273,-.003265]
  ],[1,2,0],.6,.00025);
});

test('G70 recovers the local roof crown on both banks of the rear sunroof gasket',()=>{
  const model=parts('g70');
  // Sample against the crown measured from the broad roof sections alongside
  // the groove. The source channel wall used to tilt glass shading by 22°.
  checkSheet(model.find(p=>p.name==='Object_30__sunroof-glass'),[
    [1,-.609,.35,1.3516,-.0563,.9967,.0581],[1,-.603,-.36,1.3512,-.0553,.9967,-.0594]
  ],[0,2,1],.6,.00025);
  checkSheet(model.find(p=>p.name==='Object_30__original'),[
    [1,-.620,.19,1.3582,-.0556,.9979,.0339],[1,-.630,-.21,1.3568,-.0581,.9976,-.0376]
  ],[0,2,1],.6,.00025);
});

test('G70 both roof rails, roof-side curves and glass perimeter retain source normals',()=>{
  const model=parts('g70');
  // Upper-surface rays from the full attributed GLB. Each row is runtime
  // x, y, height (m) and the source outward unit normal in x, y, z order.
  const source={
    Object_24:[
      [-1.037,-.542,1.276147,-.205538,-.158113,.965792],[-.176,-.502,1.349401,.027261,-.039807,.998835],
      [.181,-.53,1.311553,.271205,-.068739,.960064],[-.953,.49,1.300475,-.175135,.136984,.974968],
      [-.26,.502,1.350794,.004437,.058514,.998277],[.244,.59,1.286036,.318773,.098194,.942731]
    ],
    Object_48:[
      [-.89,-.546,1.309226,-.148153,-.575689,.804135],[.118,-.582,1.328691,.157911,-.231181,.960010],
      [-.827,.546,1.321559,-.130681,.565574,.814278],[.244,.602,1.294957,.249750,.365504,.896678]
    ],
    Object_30__original:[[-1.058,-.482,1.280736,-.206774,-.270182,.940344],[-.848,.482,1.318516,-.140625,.132051,.981217]],
    'Object_30__sunroof-glass':[[-.428,-.482,1.350087,-.027576,-.069914,.997172],[-.344,.486,1.351587,-.012179,.068023,.997609]],
    'Object_30__sunroof-front-glass':[[.223,-.526,1.299310,.300154,-.094953,.949153],[.265,.430,1.294854,.319110,.083551,.944027]],
    'Object_30__sunroof-seal':[[-.344,.49,1.351319,-.011478,.074525,.997153],[.181,-.526,1.311887,.237324,-.248381,.939140]]
  };
  for(const [name,rays] of Object.entries(source)){
    checkSheet(model.find(p=>p.name===name),rays.map(([x,y,z,nx,ny,nz])=>[1,x,y,z,nx,nz,ny]),[0,2,1],.75,.00045);
  }
});

test('Santa Fe front and rear wheel openings retain their factory paint crowns, door ends and fuel flap',()=>{
  const model=parts('santafe');
  // Lateral rays measured on Hyundai's full SantaFe-2.glb. Each row is
  // forward X, height, outer depth (metres), then the outward unit normal.
  const body=[
    [1.889,.792,.935292,.080542,.996084,.036464], // bumper end
    [1.736,.882,.940390,.063754,.935077,.348665], // fender leading press
    [1.500,.885,.946466,.019179,.998915,.042449], // horizontal front crown
    [1.178,.873,.950593,-.008241,.999847,.015449],
    [1.016,.855,.939123,-.092557,.980134,.175418], // both banks of the front door gap
    [.962,.855,.938162,.059623,.997796,.029126],
    [-.820,.891,.934694,-.189386,.971943,-.139499], // rear door over the arch
    [-.955,.963,.928034,.053933,.940819,.334590],
    [-1.801,.675,.924323,.334417,.936083,-.109155] // rear bumper end
  ];
  const quarter=[
    [-1.261,.900,.947729,-.015674,.997953,.062008],
    [-1.468,.909,.942126,-.027584,.955359,.294155],
    [-1.648,.891,.933405,-.199538,.944684,.260302]
  ];
  for(const side of [1,-1]){
    const bodyName=side===1?'71122P6000_001':'71122P6000_002';
    const quarterName=side===1?'71122P6000_001.001':'71122P6000_001.003';
    const paint=name=>model.find(p=>p.name===name&&p.materialName==='ZGE');
    checkSheet(paint(bodyName),body.map(row=>[side,...row]),[0,1,2],2.25,.00045);
    checkSheet(paint(quarterName),quarter.map(row=>[side,...row]),[0,1,2],.5,.00020);
    // The fuel flap turns inward on one side. The opposite quarter continues
    // smoothly through the same coordinates on the original vehicle.
    const flap=side===1?[.922123,-.056167,.767010,-.639173]:[.922702,-.039875,.916227,.398669];
    checkSheet(paint(quarterName),[[side,-1.486,.960,...flap]],[0,1,2],1.05,.00030);
  }
});

test('G70 Canvas uses smooth original roof normals within its lower triangle budget',()=>{
  const model=parts('g70','fallbackPrimitives'),rail=model.find(p=>p.name==='Object_24');
  // The separately reduced tires place this mesh 16.34 mm lower in model space.
  const floor=.01634;
  checkSheet(rail,[
    [1,-.365,-.554,1.346452-floor,-.021637,.982835,-.183214],
    [1,-.722,.490,1.332643-floor,-.095598,.990948,.094246]
  ],[0,2,1],5,.004);
  checkSheet(model.find(p=>p.exteriorRole==='sunroof-glass'),[
    [1,.013,-.490,1.339677-floor,.095719,.993200,-.066266],
    [1,-.260,.402,1.357024-floor,.006007,.998351,.057095]
  ],[0,2,1],2,.003);
});
