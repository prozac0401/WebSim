const test=require('node:test'),assert=require('node:assert/strict');
const Surface=require('./terrain-surfaces.js');
const Renderer=require('./circuit-renderer.js');
const face=(fill,depths)=>({fill,depth:depths.reduce((a,b)=>a+b)/3,points:[{x:0,y:0,depth:depths[0]},{x:12,y:0,depth:depths[1]},{x:0,y:12,depth:depths[2]}]});
const pixel=(image,x,y)=>Array.from(image.pixels.slice((y*image.width+x)*4,(y*image.width+x)*4+4));
test('a separately composited car passes behind and in front of the same gate',()=>{
  const quad=(x0,x1,left,right,fill)=>({fill,points:[{x:x0,y:0,depth:left},{x:x1,y:0,depth:right},{x:x1,y:16,depth:right},{x:x0,y:16,depth:left}],depth:(left+right)/2});
  const car=quad(0,32,6,6,'#ffffff');
  for(const [left,right] of [[4,10],[10,4]]){
    const gate=quad(0,32,left,right,'#ff0000'),world=Surface.rasterize([gate],32,16);
    const body=Surface.rasterize([car],32,16,1,{},world.depths);
    assert.equal(pixel(body,2,8)[3],left<6?0:255);
    assert.equal(pixel(body,29,8)[3],right<6?0:255);
  }
  const openGate=quad(0,5,4,4,'#ff0000'),world=Surface.rasterize([openGate],32,16);
  const body=Surface.rasterize([car],32,16,1,{},world.depths);
  assert.equal(pixel(body,2,8)[3],0);
  assert.equal(pixel(body,16,8)[3],255);
});
test('a nearer bank occludes asphalt independently of scene submission order',()=>{
  const road=face('#465250',[12,12,12]),bank=face('#829569',[4,4,4]);
  for(const queue of [[road,bank],[bank,road]])assert.deepEqual(pixel(Surface.rasterize(queue,12,12),3,3),[130,149,105,255]);
});
test('crossing surfaces use per-pixel perspective depth rather than mean face depth',()=>{
  const slope=face('#00ff00',[2,20,2]),road=face('#ff0000',[5,5,5]);
  const image=Surface.rasterize([slope,road],12,12);
  assert.deepEqual(pixel(image,1,1),[0,255,0,255]);
  assert.deepEqual(pixel(image,10,0),[255,0,0,255]);
  assert.deepEqual(Surface.rasterize([road,slope],12,12).pixels,image.pixels);
});
test('transparent guidance is blocked behind a hill and blends above visible road',()=>{
  const road=face('#202020',[8,8,8]),arrow=face('rgba(0,255,0,0.5)',[7,7,7]),bank=face('#829569',[3,3,3]);
  assert.deepEqual(pixel(Surface.rasterize([arrow,road],12,12),2,2),[16,144,16,255]);
  assert.deepEqual(pixel(Surface.rasterize([road,bank,arrow],12,12),2,2),[130,149,105,255]);
});
test('asphalt top faces are invisible below their plane, while a bank remains two-sided',()=>{
  const r=Object.assign(Object.create(Renderer.prototype),{width:400,height:400});
  const vertices=[{x:-4,y:-4,z:10},{x:4,y:-4,z:10},{x:4,y:4,z:10},{x:-4,y:4,z:10}];
  for(const reverse of [false,true]){
    const f={vertices:reverse?vertices.slice().reverse():vertices,fill:'#465250',road:true};
    const below=r._createCamera({x:0,y:0,z:0},20,0,.2,100,200,200),above=r._createCamera({x:0,y:0,z:10},20,0,.8,100,200,200);
    const hidden=[],shown=[],bank=[];r._queue(f,below,hidden);r._queue(f,above,shown);r._queue({...f,road:false},below,bank);
    assert.equal(hidden.length,0);assert.equal(shown.length,1);assert.equal(bank.length,1);
  }
});
test('a transparent polygon is composited once along its triangulation diagonal',()=>{
  const quad={fill:'rgba(0,255,0,0.5)',depth:5,points:[{x:0,y:0,depth:5},{x:16,y:0,depth:5},{x:16,y:16,depth:5},{x:0,y:16,depth:5}]};
  const image=Surface.rasterize([quad],16,16);
  assert.deepEqual(pixel(image,5,5),[0,255,0,128]);
  assert.deepEqual(pixel(image,6,5),pixel(image,5,5));
});

test('software materials select one data channel, preserve face alpha and filter distant detail',()=>{
  const old=global.SceneryTexture;
  try{
    const size=16,pixels=new Uint8Array(size*size*4);
    for(let i=0;i<size*size;i++)pixels.set([32,80,160,240],4*i);
    let tile={size,pixels};global.SceneryTexture={get:()=>tile};
    const base=face('rgba(120,120,120,.5)',[2,2,2]);
    for(const material of [1,2,3,4]){
      const mapped={...base,material,points:base.points.map(p=>({...p,u:p.x/20,v:p.y/20}))};
      const expected=Math.round(120*(1+.85*([32,80,160,240][material-1]/255-.5)));
      assert.deepEqual(pixel(Surface.rasterize([mapped],12,12),2,2),[expected,expected,expected,128]);
    }
    const checker=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)checker[4*(y*size+x)]=(x+y)%2?255:0;
    tile={size,pixels:checker};
    const distant={...base,material:1,points:base.points.map(p=>({...p,u:p.x*10,v:p.y*10}))};
    assert.deepEqual(pixel(Surface.rasterize([distant],12,12),2,2),[120,120,120,128]);
  }finally{global.SceneryTexture=old;}
});

test('software texture coordinates follow perspective across a receding face',()=>{
  const old=global.SceneryTexture;
  try{
    const size=64,pixels=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)pixels[(y*size+x)*4]=Math.round((x+.5)*255/size);
    const tile={size,pixels};global.SceneryTexture={get:()=>tile};
    const points=[{x:0,y:0,depth:1,u:0,v:0},{x:200,y:0,depth:8,u:1,v:0},{x:0,y:200,depth:1,u:0,v:1}];
    const image=Surface.rasterize([{fill:'#808080',points,material:1}],200,200);
    const fraction=100.5/200,perspectiveU=(fraction/8)/(1-fraction+fraction/8);
    const expected=128*(1+.85*(perspectiveU-.5));
    assert.ok(Math.abs(pixel(image,100,30)[0]-expected)<1);
  }finally{global.SceneryTexture=old;}
});

test('a vertical terrain bank retains fine material variation along its elevation',()=>{
  const materials=require('./scenery-materials.js');require('./scenery-texture.js');
  const world={kind:'terrain-bank',fill:'#808080',vertices:[{x:0,y:0,z:0},{x:12,y:0,z:0},{x:12,y:0,z:30},{x:0,y:0,z:30}]};
  const points=world.vertices.map(p=>({x:p.x*3,y:p.z*3,depth:10}));
  const projected=Surface.attachMapping({points,fill:world.fill},world.vertices,materials.mappingFor(world));
  assert.equal(points[0].u,points[3].u);assert.equal(points[0].v,points[3].v);assert.notEqual(points[0].tileHeight,points[3].tileHeight);
  const image=Surface.rasterize([projected],36,90);
  const strip=Array.from({length:78},(_,y)=>pixel(image,17,y+5)[0]);
  assert.ok(Math.max(...strip)-Math.min(...strip)>6,'an XY-only projection would smear an entire column to one colour');
});
