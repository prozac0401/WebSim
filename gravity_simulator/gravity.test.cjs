'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const html=fs.readFileSync(require.resolve('./gravity_simulator.html'),'utf8');
const source=html.match(/<script>([\s\S]+?)<\/script>/)[1];

// Run the page's actual physics and input handlers; only drawing and the DOM are stubbed.
function createLab() {
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(o,k)=>o[k]??(()=>{})});
  const nodes=new Map();
  function node(id) {
    if(!nodes.has(id)) nodes.set(id,{style:{},getContext:()=>ctx,setAttribute(){},
      addEventListener(type,fn){this['on'+type]=fn;}});
    return nodes.get(id);
  }
  for(const m of html.matchAll(/<input [^>]*id="([^"]+)"[^>]*value="([^"]+)"/g)) node(m[1]).value=m[2];
  const dims=html.match(/<canvas id="sim-canvas"[^>]*width="([0-9]+)" height="([0-9]+)"/);
  node('sim-canvas').width=Number(dims[1]);
  node('sim-canvas').height=Number(dims[2]);
  node('predict').checked=false;
  const scope=vm.createContext({
    document:{getElementById:node,createElement:()=>({getContext:()=>ctx})},
    window:{addEventListener(){}},requestAnimationFrame(){},performance:{now:()=>1}
  });
  vm.runInContext(source,scope);
  return {
    node, run:code=>vm.runInContext(code,scope),
    read:()=>JSON.parse(scope.window.render_game_to_text()),
    advance:ms=>scope.window.advanceTime(ms)
  };
}

test('eight reproducible scenes stay paused until an explicit step',()=>{
  const lab=createLab();
  assert.equal(lab.read().preset,'rosette');
  for(const [name,n,sources] of [
    ['circle',1,1],['rings',4,1],['petals',5,1],['binary',4,2],
    ['rosette',12,1],['spiral',14,1],['twins',12,2],['triangle',15,3]
  ]) {
    lab.run('loadOrbitPreset("'+name+'")');
    const start=lab.read();
    assert.equal(start.running,false);
    assert.equal(start.time,0);
    assert.equal(start.satellites.length,n);
    assert.equal(start.planets.length,sources);
    lab.run('stepSim()');
    assert.ok(Math.abs(lab.read().time-.1)<1e-10);
    lab.run('resetScene()');
    assert.deepEqual(lab.read(),start);
  }
});

test('adjusting a scene retains user settings on reset; defaults restore its initial state',()=>{
  const lab=createLab(),initial=lab.read();
  for (const [key,value] of [['count',18],['factor',65],['angle',345]]) {
    const input=lab.node('pattern-'+key);
    input.value=String(value);input.oninput();
  }
  const custom=lab.read();
  assert.equal(custom.satellites.length,18);
  assert.notDeepEqual(custom.satellites[0],initial.satellites[0]);
  lab.node('skip-orbit').onclick();
  const after=lab.read();
  assert.ok(Math.abs(after.time-30)<1e-9);
  assert.ok(after.satellites.every(s=>Object.values(s).every(Number.isFinite)));
  assert.equal(after.satellites.length+after.escaped+after.captured,18);
  lab.run('resetScene()');
  assert.deepEqual(lab.read(),custom);
  lab.node('pattern-defaults').onclick();
  assert.deepEqual(lab.read(),initial);
});

test('cached forecast and light/dark modes leave model state untouched; predicted points match live integration',()=>{
  const lab=createLab();
  lab.run('orbitExample()');
  const before=lab.read();
  lab.node('predict').checked=true;
  lab.run('draw(); const cached=predictionLayer; draw();');
  assert.ok(lab.run('cached && predictionLayer===cached'));
  assert.deepEqual(lab.read().satellites,before.satellites);
  lab.node('night-view').onclick();
  lab.run('draw()');
  assert.equal(lab.read().night,false);
  assert.ok(lab.run('predictionLayer!==cached'));
  const expected=lab.run('predictPath(satellites[0],10,16).points.at(-1)');
  lab.advance(10000);
  const actual=lab.read().satellites[0];
  assert.equal(actual.x,expected.x);
  assert.equal(actual.y,expected.y);
  assert.ok(Math.abs(Math.hypot(actual.x-350,actual.y-350)-180)<.001);
});

test('manual launches honor the capture boundary and the outer cutoff in both forecast and playback',()=>{
  const lab=createLab();
  for(const [x,end,expected,field] of [[383,180,'포획 예상','captured'],[650,1250,'화면 이탈 예상','escaped']]) {
    lab.run('orbitExample(); clearSatellites();');
    const args='{x:'+x+',y:350},{x:'+end+',y:350}';
    assert.equal(lab.run('forecast('+args+').outcome'),expected);
    lab.run('launchSatellite('+args+')');
    lab.advance(10000);
    assert.equal(lab.read()[field],1);
    assert.equal(lab.read().satellites.length,0);
  }
});

test('preview follows the numerical controls and a launch can be undone without changing the preset',()=>{
  const lab=createLab(),start=lab.read();
  lab.node('preview-launch').onclick();
  const first=lab.read().forecast;
  lab.node('launch-angle').value='175';
  lab.node('launch-angle').oninput();
  lab.run('draw()');
  assert.notDeepEqual(lab.read().forecast,first);
  lab.node('launch-input').onclick();
  assert.equal(lab.read().satellites.length,start.satellites.length+1);
  assert.equal(lab.read().canRemoveLaunch,true);
  lab.node('undo-launch').onclick();
  assert.deepEqual(lab.read(),start);
});

test('stepping, clearing and closing the launch editor dismiss an uncommitted forecast',()=>{
  const lab=createLab();
  for (const action of [()=>lab.advance(100),()=>lab.node('launch-panel').ontoggle({currentTarget:{open:false}}),()=>lab.run('clearSatellites()')]) {
    lab.node('preview-launch').onclick();
    assert.ok(lab.read().forecast.length);
    action();
    assert.equal(lab.run('draft'),false);
    assert.equal(lab.read().forecast.length,0);
  }
});
