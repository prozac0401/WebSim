'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Relief=require('./track-relief.js');
function data(extra={}){return{sources:[{id:'dem'}],metadata:{terrainReliefGrid:{sourceId:'dem',evidence:'Independent test grid',minX:0,minY:0,spacingM:50,columns:3,rows:3,heightsAMSL:[100,150,200,200,250,300,300,350,400],...extra}}};}
test('relief grid preserves source samples and applies the display transform exactly once',()=>{
 const d=data(),before=JSON.stringify(d),r=Relief.compile(d,z=>100+(z-100)*1.75);
 assert.equal(r.sample(25,25),231.25);assert.equal(r.sample(50,50),362.5);assert.equal(r.delta(25,25,200),31.25);
 assert.equal(r.sample(-10,25),187.5);assert.equal(r.sample(110,110),625);assert.equal(r.sample(NaN,0),null);assert.equal(JSON.stringify(d),before);
});
test('outside-only relief preserves the whole infield while retaining mountains beyond it',()=>{
 const track={points:[{x:20,y:20},{x:80,y:20},{x:80,y:80},{x:20,y:80}]},r=Relief.compile(data({outsideTrackOnly:true}),z=>z,track);
 assert.equal(r.delta(50,50,100),0);assert.equal(r.delta(90,50,100),190);assert.throws(()=>r.delta(90,50,NaN),/finite/);
});
test('missing, uncited, malformed or unbounded relief cannot change legacy ground',()=>{
 assert.equal(Relief.compile({}),null);for(const p of [{sourceId:'missing'},{evidence:''},{columns:1},{rows:10000},{spacingM:1},{heightsAMSL:[NaN]}, {heightsAMSL:Array(9).fill(10001)}])assert.equal(Relief.compile(data(p)),null);
 assert.equal(Relief.compile(data(),()=>Infinity),null);
});

test('Nordschleife road and surrounding DGM use independent heights across bridge decks and hillsides',()=>{
 const circuit=require('./circuits.js').find(c=>c.id==='de-20832');
 const profile=require('./data/elevation/de-20832-dgm1.json');
 const track=require('./race-engine.js').buildTrack(circuit);
 const env=require('./track-environment-data.js')[circuit.id];
 const relief=Relief.compile(env,z=>z,track), sections=env.metadata.terrainCrossSections;
 assert.equal(track.elevationProfile.id,profile.metadata.id);
 assert.equal(track.elevationResolutionM,1);
 assert.ok(track.elevationMax-track.elevationMin>290);
 for (const source of profile.processing.bridgeDeckEstimates) {
  const deck=track.points.filter(p=>p.s>=source.fromM&&p.s<=source.toM);
  assert.ok(deck.length>=3);
  assert.ok(deck.every(p=>Math.abs(p.grade)<.2&&Number.isFinite(p.demZ)),'smooth deck and retained coarse DEM for '+source.wayId);
 }
 assert.ok(relief.hasCrossSections);
 const deltas=[];
 for (let i=0;i<sections.stationCount;i+=19) {
  const [x,y,rx,ry]=sections.frames[i], road=relief.sample(x,y);
  for (let j=0;j<sections.offsetsM.length;j++) {
   const offset=sections.offsetsM[j], expected=sections.heightsAMSL[i*sections.offsetsM.length+j];
   assert.ok(Math.abs(relief.sample(x+rx*offset,y+ry*offset)-expected)<1e-5,'preserve each sampled hillside elevation');
   deltas.push(expected-road);
  }
 }
 assert.ok(Math.min(...deltas)<-40&&Math.max(...deltas)>40);
 const invalid=Relief.compile({...env,metadata:{...env.metadata,terrainCrossSections:{...sections,frames:[]}}});
 assert.equal(invalid.hasCrossSections,false);
 assert.ok(Number.isFinite(invalid.sample(0,0)));
});
