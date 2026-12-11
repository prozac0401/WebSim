'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const data=require('./track-environment-data.js')['de-20832'];
const baked=require('./data/environment/overseas/de-20832-forest.json');
const Race=require('./race-engine.js'),Environment=require('./track-environment.js'),Pits=require('./pit-facilities.js');
const Surface=require('./terrain-surfaces.js'),Materials=require('./scenery-materials.js');
require('./scenery-texture.js');
const circuit=require('./circuits.js').find(c=>c.id==='de-20832'),track=Race.buildTrack(circuit);
const pits=Pits.build(track,require('./data/pits/de-20832.json'));
const ground=(x,y)=>120+.04*x+.08*y;
const env=Environment.build(track,circuit,data,{groundHeight:ground,excludeTree:(x,y,r)=>pits.contains(x,y,r)});
const feature='mapped-woodland-de-20832';
test('packaged canopy uses mapped footprints and the class-10 crop with explicit source and date',()=>{
  assert.deepEqual(data.forestMesh,baked.forestMesh);
  assert.ok(data.sources.some(s=>s.id===baked.source.id&&s.license==='CC BY 4.0'&&/2021/.test(s.attribution)));
  assert.match(baked.source.windowSha256,/^[0-9a-f]{64}$/);
  for(const id of baked.forestMesh.triangles.concat(baked.forestMesh.boundary))
    assert.ok(Number.isInteger(id)&&id>=0&&id<baked.forestMesh.vertices.length);
});
test('foreground trees use two depth-tested cards, preserve the full road and facilities, and stay within the face budget',()=>{
  const trees=env.objects.filter(o=>o.featureId===feature);
  const edges=env.faces.filter(f=>f.featureId===feature&&f.kind==='forest-edge');
  const crowns=env.faces.filter(f=>f.featureId===feature&&f.kind==='tree');
  assert.ok(trees.length>2000);assert.equal(crowns.length,trees.length*2);
  assert.equal(edges.length,baked.forestMesh.boundary.length/2);
  assert.equal(env.stats.kinds['forest-canopy'],baked.forestMesh.triangles.length/3);
  assert.ok(env.stats.faces<50000);assert.ok(env.stats.forestMesh.faces<35000);
  for(const t of trees){
    assert.ok(t.individualPositionEstimated&&t.radius<(t.section==='exmuhle-bank'?7.5:6));
    assert.equal(t.z,ground(t.x,t.y));
    assert.ok(env.roadDistance(t.x,t.y)>env.clearanceM+t.radius);
    assert.ok(!pits.contains(t.x,t.y,t.radius+1));
  }
  for(const f of edges)for(const p of f.vertices.slice(0,2))
    assert.ok(p.z<ground(p.x,p.y),'the skirt enters the terrain even at its endpoints');
});
test('dense Foxhole and Kesselchen have both treelines, Döttinger Höhe retains its open right side',()=>{
  function distances(s){
    const i=Math.floor(s/track.spacing),p=track.points[i],q=track.points[i+1],a=Math.atan2(q.y-p.y,q.x-p.x);
    const left=[],right=[];
    for(const o of env.objects.filter(o=>o.featureId===feature)){
      const x=o.x-p.x,y=o.y-p.y,f=x*Math.cos(a)+y*Math.sin(a),l=y*Math.cos(a)-x*Math.sin(a);
      if(Math.abs(f)<40&&Math.abs(l)<170)(l<0?left:right).push(Math.abs(l));
    }return [Math.min(...left),Math.min(...right)];
  }
  for(const s of [4600,10400])for(const d of distances(s))assert.ok(d<35,s+' m');
  const [left,right]=distances(18900);assert.ok(left<35);assert.ok(right>90);
  const bank=env.objects.filter(o=>o.section==='exmuhle-bank');
  assert.ok(bank.length>=24&&bank.every(o=>o.height>=18&&o.height<=26),'two mature rows at the Ex-Mühle sign');
  assert.ok(distances(8187)[1]<15,'the right bank starts immediately beyond the rail');
  for(let s=18150;s<19820;s+=70)assert.ok(distances(s)[0]<20,'DOP20 tree row along public road at '+s);
  const observed=env.objects.filter(t=>t.sourceId==='rlp-dop20-road');
  assert.ok(observed.length>140);assert.ok(observed.some(t=>t.height<6));
  const gravel=data.features.find(f=>f.id==='aremberg-outside-gravel-bed').geometry.coordinates[0];
  const pr=track.projection;
  const outline=gravel.map(([lon,lat])=>({
    x:((lon-pr.origin[0])*pr.metresPerDegree*Math.cos(pr.latitudeRad)-pr.offset.x)*pr.scale,
    y:(-(lat-pr.origin[1])*pr.metresPerDegree-pr.offset.y)*pr.scale}));
  const ar=env.objects.filter(o=>o.sourceId&&Math.hypot(o.x-track.points[975].x,o.y-track.points[975].y)<155);
  assert.ok(ar.length>=16,'a discrete treeline follows the outside gravel margin');
  for(const o of ar)for(let i=1;i<outline.length;i++){
    const a=outline[i-1],b=outline[i],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((o.x-a.x)*dx+(o.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    assert.ok(Math.hypot(o.x-a.x-t*dx,o.y-a.y-t*dy)>o.radius,'canopy stays beyond gravel');
  }
});
test('software foliage cutouts leave background colour and depth visible through gaps',()=>{
  const tree=env.faces.find(f=>f.foliage===6&&f.atlasSlot===0),uv=Materials.mappingFor(tree);
  assert.equal(uv.material,6);
  const points=[{x:0,y:64},{x:64,y:64},{x:64,y:0},{x:0,y:0}].map(p=>({...p,depth:2}));
  const fg=Surface.attachMapping({points,depth:2,fill:'#507444'},tree.vertices,uv);
  const bg={points:points.map(p=>({...p,depth:4})),depth:4,fill:'#fe0000'};
  const a=Surface.rasterize([fg,bg],64,64),b=Surface.rasterize([bg,fg],64,64);
  assert.deepEqual(a.pixels,b.pixels);
  let visible=0,foliage=0;
  for(let i=0;i<a.depths.length;i++){
    if(a.pixels[i*4]===254){visible++;assert.equal(a.depths[i],.25);}
    else{foliage++;assert.equal(a.depths[i],.5);}
  }
  assert.ok(visible>900&&foliage>900,'both foreground leaves and the background show through');
});
