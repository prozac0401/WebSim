'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const studio=require('./fractal-engine.js');

function scene(preset) {
  let sentence=preset.axiom;
  for (let i=0; i<preset.level; i++) {
    sentence=studio.expand(preset,sentence,preset.copies);
    assert.ok(sentence);
  }
  return studio.geometry(preset,sentence,{ratio:.67,wind:0,...preset});
}

test('gallery scenes stay within the export frame, including all rotated copies',()=>{
  for (const p of Object.values(studio.presets).filter(p=>p.level)) {
    const lines=scene(p);
    assert.ok(lines.length>1000 && lines.length<=studio.MAX_LINES);
    assert.ok(lines.every(s=>s.x>=44 && s.x<=856 && s.y>=44 && s.y<=656 &&
      s.nx>=44 && s.nx<=856 && s.ny>=44 && s.ny<=656 && s.width>0));
    assert.ok(new Set(lines.map(s=>s.color)).size>12);
  }
});

test('numbered scenes are reproducible and have distinct geometry',()=>{
  const first=scene(studio.fromSeed(2027));
  assert.deepEqual(scene(studio.fromSeed(2027)),first);
  assert.notDeepEqual(scene(studio.fromSeed(41)),first);
  assert.throws(()=>studio.fromSeed(0));
  assert.throws(()=>studio.fromSeed(10000));
  assert.throws(()=>studio.fromSeed(1.5));
  for (let seed=1; seed<=9999; seed++) {
    const p=studio.fromSeed(seed);
    let sentence=p.axiom;
    for (let i=0;i<p.level;i++) sentence=studio.expand(p,sentence,p.copies);
    assert.ok(sentence && studio.limit(sentence,p)>=p.copies);
  }
});

test('all standard examples can advance at least once before reaching a finite limit',()=>{
  for (const p of Object.values(studio.presets)) {
    const copies=p.copies||1;
    let sentence=p.axiom, generation=0;
    for (;;) {
      const next=studio.expand(p,sentence,copies);
      if (next===null) break;
      sentence=next; generation++;
      assert.ok(generation<40);
    }
    assert.ok(generation>(p.level||0),p.name);
    assert.ok(sentence.length*copies<=studio.MAX_SYMBOLS);
    const lines=studio.geometry(p,sentence,{copies,wind:0,ratio:.67,palette:'depth',...p});
    assert.ok(lines.length<=studio.MAX_LINES);
    assert.ok(lines.every(s=>Number.isFinite(s.x+s.y+s.nx+s.ny)));
  }
});

test('custom grammar only accepts expanding balanced turtle commands',()=>{
  for (const invalid of ['F','FF[','F][F','[FF','FF]','FF;','FF<script>','F'.repeat(81)]) {
    assert.throws(()=>studio.customRule(invalid));
  }
  const p=studio.customRule(' F[+F]F[-F]F ');
  assert.equal(studio.customRule('f[+f]f[−f]f').rules.F,p.rules.F);
  assert.equal(studio.expand(p,'F',1),'F[+F]F[-F]F');
  assert.equal(studio.expand(p,'F'.repeat(751),16),null);
  const symbols=studio.customRule('FF' + '+'.repeat(78));
  assert.equal(studio.expand(symbols,'F'.repeat(376),10),null);
  assert.throws(()=>studio.geometry(p,'FF',{copies:17}));
});

// Exercise actual UI handlers and the SVG source in a minimal DOM.
function fixture() {
  const src=fs.readFileSync(path.join(__dirname,'fractal_tree_simulator.html'),'utf8');
  const controls=new Map(), captures=[];
  const ctx={beginPath(){},moveTo(){},lineTo(){},stroke(){},fillRect(){},scale(){}};
  const element=()=>({
    dataset:{}, style:{setProperty(){}}, getContext:()=>ctx,
    addEventListener(type,fn){this['on'+type]=fn;},
    setAttribute(key,value){this[key]=value;}, reportValidity:()=>true,click(){}
  });
  for (const [,id,value] of src.matchAll(/<\w+[^>]*?\bid="([^"]+)"([^>]*)>/g)) {
    controls.set(id,{...element(),value:value.match(/value="([^"]+)"/)?.[1]});
  }
  const $=id=>controls.get(id);
  $('palette').value='depth';
  $('playback-speed').value='0.5';
  const buttons=['Frost','Coral','Lotus','Mosaic'].map(key=>({
    ...element(),dataset:{fractal:key},querySelector:()=>element()
  }));
  const window={FractalStudio:studio,WebSimAmbient:{enabled:true},addEventListener(name,fn){this[name]=fn;}};
  const document={getElementById:$,querySelectorAll:()=>buttons,createElement:element};
  const script=src.split('<script>').at(-1).split('</script>')[0];
  vm.runInNewContext(script,{window,document,Blob,requestAnimationFrame(){},setTimeout(){},
    URL:{createObjectURL(blob){captures.push(blob);return 'blob:test';}}});
  return {window,$,buttons,captures,state:()=>JSON.parse(window.render_game_to_text())};
}

test('original tree, custom form, numbered scene, replay and SVG export agree',async()=>{
  const {window,$,buttons,captures,state}=fixture();
  assert.equal(state().generation,2);
  assert.equal(state().lines,64);
  buttons[2].onclick();
  assert.equal(state().lines,4096);
  $('replay').onclick();
  window.advanceTime(800);
  assert.equal(state().visibleLines,2048);
  $('fractal-play').onclick();
  window.advanceTime(1000);
  assert.equal(state().visibleLines,2048);
  $('fractal-play').onclick();
  window.advanceTime(1200);
  assert.equal(state().running,false);
  assert.equal(state().generation,3);
  $('seed-form').onsubmit({preventDefault(){}});
  assert.equal(state().seed,2027);
  $('new-rule').value='FF]';
  $('rule-form').onsubmit({preventDefault(){}});
  assert.equal(state().seed,2027);
  $('new-rule').value='F[+F][-F]';
  $('rule-form').onsubmit({preventDefault(){}});
  assert.equal(state().lines,state().copies*3);
  $('fractal-play').onclick();
  window.advanceTime(300);
  assert.ok(state().visibleLines<state().lines);
  $('export').onclick();
  const svg=await captures[0].text();
  assert.equal((svg.match(/<line /g)||[]).length,state().lines);
  assert.equal(state().visibleLines,state().lines);
  assert.equal(state().running,false);
  window.WebSimAmbient.reducedMotion=true;
  window['websim:ambient-change']();
  assert.equal($('replay').disabled,true);
  $('fractal-play').onclick();
  assert.equal(state().visibleLines,state().lines);
  window.advanceTime(1e6);
  assert.equal(state().completed,true);
  assert.ok(state().lines<=studio.MAX_LINES);
  $('reset').onclick();
  assert.equal(state().generation,0);
  assert.equal(state().completed,false);
});
