'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Race=require('./race-engine'),Environment=require('./track-environment');
const id='de-20832', circuit=require('./circuits').find(c=>c.id===id),track=Race.buildTrack(circuit);
const source=require('./data/environment/overseas/de-20832-guardrails.json');
test('Nordschleife mapped barriers cover both sides and clear roads, pits and the tourist merge',t=>{
  const data=require('./track-environment-data')[id];
  assert.deepEqual(data.guardrails,source.guardrails);
  assert.ok(source.guardrails.every(line=>line.way>0&&line.version>0&&['left','right'].includes(line.side)));
  const packed=require('./data/terrain/de-20832-mesh'),terrain=require('./circuit-terrain').unpack(packed,data.railGrades);
  const pits=require('./pit-facilities').build(track,require('./pit-facility-data')[id],terrain.sampleHeight);
  const route=require('./nordschleife-entry').build(track);
  const plaza=require('./nordschleife-entry-plaza').build(track,route,terrain.sampleHeight);
  const scene=require('./tourist-entry-scene').build(route,terrain.sampleHeight,null,track.points,plaza);
  const excluded=(x,y,r)=>pits.contains(x,y,r)||scene.contains(x,y,r);
  const env=Environment.build(track,id,data,{groundHeight:terrain.sampleHeight,excludeTree:excluded});
  const rails=env.faces.filter(f=>f.kind==='guardrail'),stats=env.stats.mappedGuardrails;
  assert.ok(rails.every(f=>f.railProfile==='ribbon'),'original eight samples must not render a second copy');
  assert.equal(rails.length,stats.panels);
  assert.ok(stats.ways>=60&&stats.lengthM>36500,'main circuit retains nearly forty kilometres of trackside metal');
  const covered=new Set(),finishes=new Set(),sections=new Set(),lookup=new Map(source.guardrails.map(l=>['rail-'+l.way+'-'+l.part,l]));
  const grades=source.railGrades;
  assert.equal(grades.meshSha256,packed.source.meshSha256);
  const cutIds=new Set(grades.shoulderCuts.filter((_,i)=>i%2===0)),indices=Buffer.from(packed.indicesU16,'base64');
  assert.ok(cutIds.size>0&&cutIds.size===grades.shoulderCuts.length/2);
  let index=0;
  for(const run of packed.faceRuns){
    if(run.kind==='terrain-underlay')for(let i=0;i<3*run.count;i++)assert.ok(!cutIds.has(indices.readUInt16LE(2*(index+i))),'preserve every road underlay edge');
    index+=run.count*3;
  }
  for(const side of ['left','right'])for(let i=0;i<grades.count;i++)
    assert.ok(Math.abs(grades[side][i]-grades[side][(i+1)%grades.count])*.01<=grades.spacingM*.018+.011,
      'no sawtooth longitudinal installation on either side');
  let visible=0,nFeet=0,deckSpan=0;
  const footings=env.faces.filter(f=>f.kind==='rail-footing');
  assert.ok(footings.some(f=>f.footing==='verge')&&footings.some(f=>f.footing==='deck'));
  assert.equal(lookup.size,source.guardrails.length,'stable IDs for separate paint and geometry segments');
  for(const f of rails){
    const a=f.vertices[0],b=f.vertices[1],key=lookup.get(f.featureId);
    assert.ok(key);
    for(const p of [a,b]){
      const ground=terrain.sampleHeight(p.x,p.y);
      if(p.z+.35>=ground)visible++;
      // DGM1 samples bare terrain underneath each overpass; beams and
      // their foundations belong on the deck. A six-metre drop is real here.
      if(p.z-ground>4){
        deckSpan++;
        assert.ok(footings.some(g=>g.featureId===f.featureId&&g.footing==='deck'));
      }
      nFeet++;
      assert.ok(!excluded(p.x,p.y,.05));
    }
    for(const u of [.25,.5,.75]){
      const x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u;
      assert.ok(env.roadDistance(x,y)>env.clearanceM);
      assert.ok(!excluded(x,y,.08),'no beam crosses the entrance or pits');
    }
    covered.add(key.side);
    if(key.observation){sections.add(key.observation+' '+key.side);finishes.add(f.railFinish);}
  }
  assert.deepEqual(covered,new Set(['left','right']));
  assert.ok(visible>.975*nFeet,'high banks cannot bury long stretches of the beam');
  assert.ok(deckSpan>5,'check the true bridge crossings');
  assert.equal(sections.size,source.finishObservations.intervals.length);
  assert.deepEqual(finishes,new Set(['padded','folded']));
  t.diagnostic('rail quads '+rails.length+' / rendered length '+stats.lengthM.toFixed(0)+' m / total environment faces '+env.faces.length+' / unobscured beam bases '+(100*visible/nFeet).toFixed(2)+'%');
  assert.ok(env.faces.length<50000,'bounded scene with woodland and protection');
});

test('galvanized beam folds follow road grade and plain red/white protection stays solid',()=>{
  const M=require('./scenery-materials');
  const a={x:2,y:10,z:5},b={x:16,y:30,z:8};
  const face={kind:'guardrail',railProfile:'ribbon',railFinish:'folded',barrierPart:'beam',
    vertices:[a,b,{...b,z:b.z+.72},{...a,z:a.z+.72}]};
  const m=M.mappingFor(face),v=p=>m.vx*p.x+m.vy*p.y+m.vz*p.z+m.v0;
  assert.equal(m.material,8);
  [0,0,1,1].forEach((expected,i)=>assert.ok(Math.abs(v(face.vertices[i])-expected)<1e-10));
  assert.equal(M.mappingFor({...face,railFinish:'padded'}),null);
  assert.equal(M.mappingFor({...face,railProfile:'armco'}).material,4,'legacy folded geometry still uses zinc');
});
