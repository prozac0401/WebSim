'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Race=require('./race-engine'),track=Race.buildTrack(require('./circuits').find(c=>c.id==='de-20832'));
const route=require('./nordschleife-entry').build(track);
const Terrain=require('./circuit-terrain'),terrain=Terrain.unpack(require('./data/terrain/de-20832-mesh'));
const road=require('./circuit-road').build(track),sceneAPI=require('./tourist-entry-scene');
const half=track.width/2+Math.min(1.1,track.width*.065);
function edge(s,x,y){
  const m=road.sample(s);
  return {distance:-(x-m.x)*Math.sin(m.angle)+(y-m.y)*Math.cos(m.angle)-half,z:m.z};
}
const scene=sceneAPI.build(route,terrain.sampleHeight,edge,track.points);
function inFace(p,vertices){
  let inside=false;
  for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
    const a=vertices[i],b=vertices[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
const mean=v=>v.reduce((p,q)=>({x:p.x+q.x/v.length,y:p.y+q.y/v.length,z:p.z+q.z/v.length}),{x:0,y:0,z:0});
const local=(p,b)=>({along:(p.x-b.x)*Math.cos(b.angle)+(p.y-b.y)*Math.sin(b.angle),across:-(p.x-b.x)*Math.sin(b.angle)+(p.y-b.y)*Math.cos(b.angle)});
const parts=kind=>scene.faces.filter(f=>f.kind===kind);
// Intersect horizontal plan-view cross sections with the actual painted mesh.
function paintAt(station,base=route.gates[1]){
  const bands=[];
  for(const f of parts('entry-edge')){
    const v=f.vertices.map(p=>local(p,base)),intersects=[];
    for(let i=0;i<v.length;i++){
      const a=v[i],b=v[(i+1)%v.length];
      if((a.along>station)===(b.along>station))continue;
      const t=(station-a.along)/(b.along-a.along);
      intersects.push(a.across+(b.across-a.across)*t);
    }
    if(intersects.length)bands.push([Math.min(...intersects),Math.max(...intersects)]);
  }
  const result=[];
  for(const [left,right] of bands.sort((a,b)=>a[0]-b[0])){
    const prev=result.at(-1);
    if(prev&&left<=prev[1]+1e-6)prev[1]=Math.max(prev[1],right);
    else result.push([left,right]);
  }
  return result;
}
test('plaza paint follows the observed transverse sections, both ends of the ticket islands and the exit merge',()=>{
  const centres=s=>paintAt(s).map(([a,b])=>(a+b)/2);
  const near=(value,want,tolerance=.2)=>Math.abs(value-want)<tolerance;
  for(const [s,expected] of [[-32,[-1.6,2.4,5.4]],[-14,[-1.8,2.3,5.4]],[10,[-1.9,2.1,5.1]],[22,[-1.8,2]],[23,[-1.8,2,5.1]],[26,[-1.8,5.1]],[31,[]]]){
    const lines=centres(s);
    assert.equal(lines.length,expected.length,'number of stripes at '+s);
    lines.forEach((c,i)=>assert(near(c,expected[i]),'paint station '+s+' offset '+c));
  }
  const side=-route.width/2-.12;
  for(const [i,gate] of route.gates.entries()){
    const island=parts('entry-island').filter(f=>f.vertices.length===4&&
      f.vertices.every(p=>Math.abs(local(p,gate).across-side)<.6));
    const curb=island.flatMap(f=>f.vertices.map(p=>local(p,gate)));
    const min=Math.min(...curb.map(p=>p.across)),max=Math.max(...curb.map(p=>p.across));
    const front=Math.min(...curb.map(p=>p.along)),back=Math.max(...curb.map(p=>p.along));
    for(const s of [front-.01,back+.01]){
      const lines=paintAt(s,gate).filter(([a,b])=>a>side-.75&&b<side+.75);
      assert.equal(lines.length,i===0?1:2,'only the two dividers fork');
      if(i!==0)assert(near(lines[0][1],min,.012),'left leg touches curb');
      assert(near(lines.at(-1)[0],max,.012),'right leg touches curb');
    }
    for(const s of [front+.2,0,back-.2]){
      assert(paintAt(s,gate).every(([a,b])=>b<min||a>max),'no continuous stripe under an island');
    }
  }
  for(const [s,y] of [[-8,-1.8],[-8,2.2],[7,-1.7],[7,2.2]]){
    for(const shift of [-.001,.001]){
      const bands=paintAt(s+shift).filter(([a,b])=>a>y-.1&&b<y+.1);
      const width=bands.reduce((total,[a,b])=>total+b-a,0);
      assert(near(width,.11,.002),'fork joins one stripe at '+s);
    }
  }
});
test('the three driving paths keep a 2.2 m clear cross section between the painted edges through the plaza',()=>{
  const gate=route.gates[1];
  const lines=Object.values(route.lanes).map(lane=>lane.returnRoute.points.map(p=>local(p,gate)));
  for(let s=-35;s<=31;s+=.25){
    const paint=paintAt(s);
    for(const line of lines){
      const i=line.findIndex(p=>p.along>=s),a=line[i-1],b=line[i];
      const y=a.across+(b.across-a.across)*(s-a.along)/(b.along-a.along);
      assert(paint.every(([left,right])=>y+1.1<left||y-1.1>right),'body clearance at '+s);
    }
  }
});
test('every ticket island and every lane sits on the paved fan; the parking apron is also paved',()=>{
  const paved=parts('asphalt'),covered=p=>paved.some(f=>inFace(p,f.vertices));
  for(const gate of route.gates){
    assert(covered(gate),'pavement beneath vehicle');
    const left=route.width/2+.32;
    const island={x:gate.x+Math.sin(gate.angle)*left-Math.cos(gate.angle),y:gate.y-Math.cos(gate.angle)*left-Math.sin(gate.angle)};
    assert(covered(island),'asphalt beyond the ticket reader island');
    assert(scene.contains(island.x,island.y,.5),'no procedural tree at gate');
  }
  const p=mean(route.parkingApron);assert(covered(p));assert(scene.contains(p.x,p.y,0));
  for(const f of paved)for(const p of f.vertices)assert(Number.isFinite(p.z));
  assert.equal(sceneAPI.build(null),null);
});
test('the return-lane asphalt follows the terrain folds before the forecourt',()=>{
  const lane=route.returnRoute,gate=route.gates[1];
  const triangles=parts('asphalt').filter(f=>f.vertices.some(v=>{
    const s=local(v,gate).along;return s> -175&&s< -48;
  })).flatMap(f=>f.vertices.slice(2).map((c,i)=>{
    const a=f.vertices[0],b=f.vertices[i+1];
    return {a,b,c,minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),
      minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y)};
  }));
  function deckHeight(x,y){
    let highest=-Infinity;
    for(const {a,b,c,minX,maxX,minY,maxY} of triangles){
      if(x<minX||x>maxX||y<minY||y>maxY)continue;
      const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y,det=ux*vy-uy*vx;
      if(Math.abs(det)<1e-10)continue;
      const u=((x-a.x)*vy-(y-a.y)*vx)/det,v=(ux*(y-a.y)-uy*(x-a.x))/det;
      if(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8)highest=Math.max(highest,a.z+u*(b.z-a.z)+v*(c.z-a.z));
    }
    return highest;
  }
  let count=0;
  for(let s=lane.gateDistance-170;s<lane.gateDistance-52;s+=.37){
    const p=lane.sample(s);
    for(let across=-1.6;across<=1.6;across+=.2){
      const x=p.x-Math.sin(p.angle)*across,y=p.y+Math.cos(p.angle)*across;
      if(edge(p.centerS,x,y).distance<2)continue;
      const clearance=deckHeight(x,y)-terrain.sampleHeight(x,y);
      assert(clearance>.025&&clearance<.12,'deck clearance '+clearance+' at '+s+', '+across);
      count++;
    }
  }
  assert(count>3500);
});
test('each selected lane opens its own boom while both adjacent ticket lanes stay closed',()=>{
  const allDown=scene.armFaces(0);
  assert.strictEqual(scene.armFaces(0,'left'),allDown);
  for(const gate of route.gates){
    const at=gate.lane,closed=allDown.filter(f=>f.lane===at),open=scene.armFaces(1,at),mid=scene.armFaces(.5,at);
    const vertices=list=>list.filter(f=>f.lane===at).flatMap(f=>f.vertices);
    const highest=list=>Math.max(...vertices(list).map(p=>p.z));
    assert(closed.length>0);
    assert(highest(open)>highest(allDown)+3.2);
    assert(highest(mid)>highest(allDown)+2);
    assert(Math.max(...vertices(allDown).map(p=>local(p,gate).across))>route.width*.44);
    assert(Math.max(...vertices(open).map(p=>local(p,gate).across))<-1.5);
    assert.strictEqual(scene.armFaces(1,at),open);
    assert.deepEqual(open.filter(f=>f.lane!==at),allDown.filter(f=>f.lane!==at));
    assert.deepEqual(mid.filter(f=>f.lane!==at),allDown.filter(f=>f.lane!==at));
  }
  assert.equal(parts('entry-barrier-arm').length,0,'no baked closed duplicate obstructs the selected lane');
  const wire=parts('entry-fence-wire');assert(wire.length);
  const paved=parts('asphalt');
  for(const lane of Object.values(route.lanes)){
    for(const q of lane.returnRoute.points){
      if(edge(q.centerS,q.x,q.y).distance>.2)assert(paved.some(f=>inFace(q,f.vertices)),lane.lane+' stays on pavement at '+q.s);
      assert(wire.every(f=>f.vertices.every(pt=>(q.x-pt.x)**2+(q.y-pt.y)**2>4)),lane.lane+' stays clear of the fence');
    }
  }
  for(const branch of [route,route.returnRoute]){
    const p=branch.sample(branch===route?branch.length:0);
    assert(!parts('entry-edge').some(f=>inFace(p,f.vertices)),'access stripes end on the right-hand main road edge');
  }
});
function segmentDistance(p,a,b){
  const x=b.x-a.x,y=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y)));
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);
}
const distanceToLine=(p,line)=>Math.min(...line.slice(1).map((b,i)=>segmentDistance(p,line[i],b)));
test('the cone separator opens before merging and leaves room for entering and passing vehicles',()=>{
  const tops=parts('entry-cone-base').filter(f=>f.vertices.every(p=>p.z===f.vertices[0].z));
  const cones=tops.map(f=>mean(f.vertices)),gate=route.gates[1];
  assert(cones.length>=6);
  assert(parts('entry-merge-cone').some(f=>f.fill==='#f3eee2'),'reflective bands');
  const ahead=p=>local(p,gate).along;
  assert(Math.abs(ahead(cones[0])-ahead(route.tracksideFence.at(-1)))<3);
  assert(ahead(cones.at(-1))<ahead(route.points.at(-1))-15,'open merge nose');
  for(let i=1;i<cones.length;i++){
    const gap=ahead(cones[i])-ahead(cones[i-1]);
    assert(gap>3.5&&gap<5,'continuous row toward the main straight');
  }
  const main=track.racingLine.anchors.filter(p=>Math.abs(p.centerS-route.mergeCenterS)<140);
  for(const cone of cones)assert(distanceToLine(cone,main)>1.65,'passing racing line');
  for(const lane of Object.values(route.lanes)){
    for(let s=lane.gateDistance+30;s<lane.length;s+=.25){
      const pose=lane.sample(s);
      for(const cone of cones){
        const {along,across}=local(cone,pose);
        // Include a six-metre vehicle's overhang on the curve and the cone's square foot.
        if(Math.abs(along)<3.3)assert(across < -1.48,'clear on the left of the '+lane.lane+' vehicle');
      }
    }
  }
});
test('the entire display sits beside the mapped fence, outside every toll lane and the main road shoulder',()=>{
  const display=parts('entry-display');assert.equal(display.length,10,'one two-piece structure');
  const gate=route.gates[1],station=route.sample(route.gateDistance+7).centerS;
  for(const p of display.flatMap(f=>f.vertices)){
    assert(edge(station,p.x,p.y).distance>.24,'mainline shoulder');
    assert(distanceToLine(p,route.apronEdges.left)>1.18+.20,'plaza shoulder');
    assert(local(p,gate).across<-6.7);
  }
  const pole=display[0].vertices;assert(distanceToLine(mean(pole),route.tracksideFence)<.27);
  const other=sceneAPI.build(route.lanes.right,terrain.sampleHeight,edge,track.points);
  assert.deepEqual(other.faces,scene.faces,'switching the selected lane never shifts the plaza fixtures');
});
test('approach markings follow photographed positions; close-range printing shares the spatial LOD batches',()=>{
  const lod=require('./circuit-scene-lod').build({faces:scene.faces});
  const heads=parts('entry-direction-arrow').filter(f=>f.vertices.length===3);
  const rows=route.gates.map(g=>heads.filter(f=>{
    const p=local(mean(f.vertices),g);
    return Math.abs(p.along+2.65)<.09&&Math.abs(p.across+route.width/2+.12)<.29;
  }).map(f=>Math.sign(local(f.vertices[1],g).across-local(mean(f.vertices),g).across)).sort());
  assert.deepEqual(rows,[[1],[-1,1],[-1,1]]);
  for(const kind of ['entry-camera-sign','entry-car-only','entry-access-limit','entry-auxiliary-sign','entry-reader-pad','entry-straight','entry-regulation-panel','entry-fence-notice']){
    assert(parts(kind).length,kind);
  }
  const close=parts('entry-caption').concat(parts('entry-limit-distance'),parts('entry-noise-caption'),
    parts('entry-restriction-marks'),parts('entry-course-outline'));
  assert(parts('entry-course-outline').length>=80,'the right-side sign shows the circuit shape');
  assert(lod.batch(close).every(b=>b.kind==='detail'),'unreadable print is culled at distance');
  assert(lod.batch(parts('entry-regulation-panel').filter(f=>!f.detail)).every(b=>b.kind==='always'),'sign silhouettes remain');
  const board=parts('entry-course-board');assert(board.length);
  for(const p of board.flatMap(f=>f.vertices)){
    assert(distanceToLine(p,route.apronEdges.right)>.75+.5,'board clears the outside tarmac edge');
    assert(local(p,route.gates[1]).across>4);
  }
  const rightSign=parts('entry-straight').flatMap(f=>f.vertices).map(p=>local(p,route.gates[1])).filter(p=>p.across>0);
  assert(rightSign.length);
  assert(rightSign.every(p=>p.along>8.5&&p.along<9.5&&p.across>6.3&&p.across<6.9),'right-hand sign on the sidewalk beyond the red building');
});

test('the three ticket gates show 300 m between upright arrows and the noise caption below',()=>{
  for(const gate of route.gates){
    const center=-route.width/2-.12;
    const onBoard=k=>parts(k).filter(f=>Math.abs(local(mean(f.vertices),gate).across-center)<.34);
    const planar=faces=>faces.map(f=>f.vertices.map(v=>({x:local(v,gate).across-center,y:v.z})));
    const ink=planar(onBoard('entry-limit-distance'));
    const xs=ink.flat().map(p=>p.x),ys=ink.flat().map(p=>p.y);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.max(...ys),bottom=Math.min(...ys);
    const arrows=planar(onBoard('entry-auxiliary-sign').filter(f=>f.vertices.length===3));
    assert.equal(arrows.length,2);
    assert(arrows.some(a=>a.every(p=>p.x<left))&&arrows.some(a=>a.every(p=>p.x>right)));
    assert(arrows.every(a=>a[1].y>a[0].y&&a[1].y>a[2].y));
    const rows=Array.from({length:5},(_,y)=>Array.from({length:17},(_,x)=>{
      const sample={x:left+(x+.5)*(right-left)/17,y:top-(y+.5)*(top-bottom)/5};
      return ink.some(p=>inFace(sample,p))?'#':'.';
    }).join(''));
    assert.deepEqual(rows,[
      '##...#...#.......','..#.#.#.#.#.##.#.','.##.#.#.#.#.#.#.#',
      '..#.#.#.#.#.#.#.#','##...#...#..#.#.#'
    ]);
    const caption=planar(onBoard('entry-noise-caption')).flat();
    assert(caption.length&&caption.every(p=>p.y<bottom&&Math.abs(p.x)<.32));
  }
});
test('BTG timing stations pass under the single existing road bridge and the measured finish gantry',()=>{
  const pits=require('./pit-facilities').build(track,require('./pit-facility-data')[track.id]);
  const bridge=pits.faces.filter(f=>f.featureId==='antoniusbuche-road-bridge');
  const start=road.sample(route.timingStartCenterS),finish=road.sample(route.timingFinishCenterS);
  const soffit=bridge.filter(f=>f.kind==='road-bridge-soffit'&&inFace(start,f.vertices));
  assert(soffit.length&&soffit.every(f=>f.vertices.every(p=>p.z-start.z>4.8)));
  assert(bridge.some(f=>f.kind==='road-bridge-rail'));
  assert(parts('btg-gantry-panel').some(f=>inFace(finish,f.vertices)&&f.vertices.every(p=>p.z-finish.z>5)));
  assert(parts('btg-gantry-letter').length);
});

// Sample the same front/rear axle and lateral supports that drive the chase camera.
test('the surveyed return surface keeps all three bodies on a continuous uphill grade',()=>{
  const display=require('./circuit-renderer').prototype._displayPose;
  const renderer={entryScene:scene,elevationScale:1,_displayHeight:z=>z};
  const car={wheelbaseM:2.47,trackWidthM:1.59};
  for(const entry of Object.values(route.lanes)){
    const lane=entry.returnRoute;
    let last;
    for(let s=0;s<=lane.length;s+=.25){
      const p=lane.sample(s),q=display.call(renderer,{...p,pathKind:'entry'},car);
      assert(q.grade>.015&&q.grade<.07,'smooth climb at '+s);
      assert(Math.abs(q.roll)<.061,'crossfall at '+s);
      if(last){
        assert(Math.abs(q.grade-last.grade)<.003,'axle support change at '+s);
        assert(Math.abs(q.roll-last.roll)<.004,'lateral support change at '+s);
        assert(Math.abs(q.angle-last.angle)<.04,'unwrapped fork heading at '+s);
      }
      last=q;
    }
  }
});
