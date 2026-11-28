'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Surface = require('./terrain-surfaces.js');
const Renderer = require('./circuit-renderer.js');
const Materials = require('./scenery-materials.js');
require('./scenery-texture.js');

const size = 48;
function patch(repeats = 1) {
  const corners = [[0,0],[1,0],[1,1],[0,1]];
  return {material:5, fill:'#63686a', points:corners.map(([x,y]) => ({
    x:x*size,y:y*size,depth:4,u:x*repeats,v:y*repeats,tileHeight:0
  }))};
}
function mean(image) {
  const channels = [0,0,0];
  for (let i = 0; i < image.pixels.length; i += 4) {
    for (let k = 0; k < 3; k++) channels[k] += image.pixels[i+k] / (size*size);
  }
  return channels;
}
const draw = (road, options) => Surface.rasterize([road], size, size, 1, options);

test('road, runoff asphalt and pits share world grain while curbs, striping and rubber retain their finishes', () => {
  const vertices = [{x:-16,y:5,z:2},{x:0,y:8,z:2.5},{x:0,y:0,z:2}];
  const kinds = ['road-asphalt','road-asphalt-edge','asphalt','pit-lane','pit-apron'];
  const mappings = kinds.map(kind => Materials.mappingFor({vertices,kind}));
  assert.ok(mappings.every(m => m === mappings[0] && m.material === 5));
  const face={fill:'#53585a',points:vertices.map(() => ({}))};
  Surface.attachMapping(face,vertices,mappings[0]);
  for(const [i,p] of vertices.entries()) {
    const {u,v,tileHeight} = face.points[i];
    assert.deepEqual([u,v,tileHeight].map(t => t*Materials.asphaltTileMeters),[p.x,p.y,p.z]);
  }
  for(const kind of ['road-marking','road-skidmark','painted-runoff','pit-marking','kerb'])
    assert.equal(Materials.mappingFor({vertices,kind}),null);
});

test('dry aggregate is visible at the tyre and converges to the venue base colour in the distance', () => {
  const near = draw(patch(.07)), far = draw(patch(25));
  const values = image => Array.from(image.pixels.filter((_,i) => i%4===0));
  const spread = image => Math.max(...values(image))-Math.min(...values(image));
  assert.ok(spread(near)>12,'nearby stones and bitumen have distinct tones');
  assert.ok(spread(far)<=1,'distant grains no longer shimmer');
  assert.ok(Math.abs(mean(far)[0]-99)<1);
});

test('wet bitumen darkens away from the sun while the warm reflection follows the viewing direction', () => {
  const road=patch(.25), sun={x:1,y:0,z:.12};
  const at = x => Renderer.prototype._createCamera({x,y:0,z:10},1,0,0,50,24,24);
  const dry=mean(draw(road,{surface:'dry',camera:at(-80),sun}));
  const dark=mean(draw(road,{surface:'wet',camera:at(80),sun}));
  const lit=mean(draw(road,{surface:'wet',camera:at(-80),sun}));
  const turned=mean(draw(road,{surface:'wet',camera:at(-80),sun:{...sun,x:-1}}));
  assert.ok(dark.every((v,i) => v < dry[i]*.75));
  assert.ok(lit[0]-dark[0] > 40 && lit[0]-dark[0] > 2*(lit[2]-dark[2]));
  assert.deepEqual(turned,dark);
});
