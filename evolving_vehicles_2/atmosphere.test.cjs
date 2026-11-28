'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Surface = require('./terrain-surfaces.js');
const Renderer = require('./circuit-renderer.js');

test('haze uses the depth of each visible pixel and preserves opacity', () => {
  const points = [{x:0,y:0,depth:40}, {x:64,y:0,depth:900}, {x:64,y:64,depth:900}];
  const hillside = {points,fill:'#405040',depth:600};
  const sample = (img,x,y) => Array.from(img.pixels.slice((y*img.width+x)*4,(y*img.width+x)*4+4));
  const draw = face => Surface.rasterize([face],64,64,1,{hazeStart:90});
  const image = draw(hillside);
  assert.deepEqual(sample(image,4,1),[64,80,64,255]);
  const middle = sample(image,55,4), far = sample(image,63,4);
  assert.ok(middle[0] > 64 && far[0] > middle[0]+35);
  assert.ok(far[0]-64 > far[2]-64);
  assert.deepEqual(sample(image,1,5),[0,0,0,0]);
  const glass = draw({...hillside,fill:'rgba(64,80,64,.5)'});
  assert.equal(sample(glass,63,4)[3],128);
  const beyond = draw({...hillside,points:points.map(p=>({...p,depth:900}))});
  assert.equal(Surface.distantGroundColor(hillside.fill),'rgb('+sample(beyond,4,1).slice(0,3).join(',')+')');
});

test('terrain cameras keep their subject clear and overhead maps disable haze', () => {
  const camera={distance:180}, options=[];
  const getOptions=(...args)=>options.push(args.at(-1));
  const r=Object.assign(Object.create(Renderer.prototype),{
    ctx:{drawImage(){}},race:{surface:'wet'},
    terrainRenderer:{render:getOptions,renderScene:getOptions}
  });
  for(const [mode,expected] of [['follow',195],['follow-classic',195],['pits',195],['eau-rouge',195],['overview',0],['top',0]]){
    r.mode=mode;
    for(const useStatic of [false,true]){
      r._paintWorld([],camera,useStatic);
      assert.equal(options.at(-1).hazeStart,expected);
      assert.equal(options.at(-1).surface,'wet');
    }
  }
});
