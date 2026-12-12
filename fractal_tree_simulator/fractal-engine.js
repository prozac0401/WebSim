// Pure L-system model shared by the canvas, gallery previews, SVG export and tests.
(function (root) {
  'use strict';
  const MAX_LINES = 60000, MAX_SYMBOLS = 300000, MAX_COPIES = 16;
  const RAD = Math.PI / 180;
  const presets = {
    'Fractal Tree':{name:'가지 나무',axiom:'F',rules:{F:'FF-[-F+F+F]+[+F-F-F]'},angle:25,start:-90,branch:true,note:'[ 는 갈라지는 지점을 기억하고 ] 는 그 지점으로 돌아옵니다.'},
    'Classic Fractal Plant':{name:'양치식물',axiom:'X',rules:{X:'F-[[X]+X]+F[+FX]-X',F:'FF'},angle:25,start:-90,branch:true,note:'X는 다음 단계의 가지를 만드는 기호이며 직접 선을 그리지 않습니다.'},
    'Koch Snowflake':{name:'코흐 눈꽃',axiom:'F++F++F',rules:{F:'F-F++F-F'},angle:60,start:0,note:'한 선이 네 선으로 바뀝니다. 각도를 바꾸면 눈꽃의 닫힌 모양이 달라집니다.'},
    'Sierpinski Triangle':{name:'시어핀스키 삼각형',axiom:'F-G-G',rules:{F:'F-G+F+G-F',G:'GG'},angle:120,start:0,note:'F와 G는 모두 전진해 선을 그리지만 서로 다른 규칙으로 늘어납니다.'},
    'Dragon Curve':{name:'드래곤 곡선',axiom:'FX',rules:{X:'X+YF+',Y:'-FX-Y'},angle:90,start:0,note:'X와 Y는 선을 그리지 않는 치환 기호입니다. 90° 회전이 접힌 듯한 곡선을 만듭니다.'},
    'Levy C-Curve':{name:'레비 C 곡선',axiom:'F',rules:{F:'+F--F+'},angle:45,start:0,note:'한 선이 두 선으로 바뀌며 C 모양의 곡선이 만들어집니다.'},
    'Hilbert Curve':{name:'힐베르트 곡선',axiom:'A',rules:{A:'-BF+AFA+FB-',B:'+AF-BFB-FA+'},angle:90,start:0,note:'A와 B는 치환 기호입니다. 단계 0에는 선이 없고 첫 단계부터 공간을 채우는 경로가 보입니다.'},
    'Gosper':{name:'고스퍼 곡선',axiom:'A',rules:{A:'A-B--B+A++AA+B-',B:'+A-BB--B-A++A+B'},draw:'AB',angle:60,start:0,note:'이 규칙에서는 A와 B가 모두 전진해 선을 그립니다. 60° 회전으로 육각 격자 경로를 만듭니다.'},
    'Willow':{name:'부채나무',axiom:'F',rules:{F:'F[+F][-F][++F][--F]'},angle:24,start:-90,branch:true,note:'줄기 끝에서 네 방향으로 가지를 펴는 창작 규칙입니다. 각도를 늘리면 부채 같은 수관이 넓어지며, 실제 수종의 생장을 예측하지 않습니다.'},
    'Koch Island':{name:'코흐 섬',axiom:'F+F+F+F',rules:{F:'F+F-F-FF+F+F-F'},angle:90,start:0,note:'네모의 변마다 여덟 선을 이어 해안선 같은 굴곡을 만듭니다. 삼각 코흐 눈꽃과 다른 사각 계열 무늬입니다.'},
    'Fivefold Curve':{name:'오각 회전 무늬',axiom:'F++F++F',rules:{F:'F++F--F'},angle:36,start:0,note:'36°를 사용하는 창작 곡선입니다. Penrose의 비주기 타일링을 생성하는 규칙은 아닙니다.'},
    Frost: {
      name:'서리꽃', axiom:'F', rules:{ F:'FF[+F][-F]FF' }, angle:56, start:-90, branch:true,
      copies:6, ratio:.79, level:4, palette:'aurora', bg:'#091b34',
      note:'한 가지를 여섯 방향으로 돌려 놓습니다. 분기 길이를 늘리면 이웃한 결정이 서로 맞닿습니다.'
    },
    Coral: {
      name:'산호 정원', axiom:'X', rules:{ X:'F[-FX]+F[+X][-X]+X', F:'FF' }, angle:26, start:-103, branch:true,
      copies:1, ratio:.78, wind:4.5, level:6, palette:'ember', bg:'#102638',
      note:'왼쪽과 오른쪽에서 갈라지는 위치가 다릅니다. 흔들림을 0으로 줄이고 같은 가지를 비교해 보세요.'
    },
    Lotus: {
      name:'겹연꽃', axiom:'F', rules:{ F:'F[+F[-F]F][-F[+F]F]F' }, angle:38, start:-90, branch:true,
      copies:8, ratio:.65, level:3, palette:'bloom', bg:'#1f1436',
      note:'한 쌍의 작은 가지가 다시 안쪽으로 꺾입니다. 회전 복제 수와 각도를 바꿔 겹치는 꽃잎을 살펴보세요.'
    },
    Mosaic: {
      name:'유리 바람개비', axiom:'F+F+F+F', rules:{ F:'F-F+F+F-F-F+F' }, angle:90, start:0,
      copies:1, level:3, palette:'aurora', bg:'#132348',
      note:'네 변을 일곱 구간씩 접어 작은 굴곡을 쌓습니다. 각도를 90°에서 조금만 벗어나게 해 보세요.'
    }
  };

  // The same number reconstructs the grammar as well as its rendering settings.
  function fromSeed(seed) {
    if (!Number.isInteger(seed) || seed < 1 || seed > 9999) throw new RangeError('1~9999 사이의 정수를 입력하세요.');
    let state = seed;
    function pick(n) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return Math.floor(state * n / 4294967296);
    }
    const arms = ['F', 'FF', 'F+F', 'F-F', 'F[+F]F', 'F[-F]F'];
    const left = arms[pick(arms.length)], right = pick(2) ? left.replace(/[+-]/g, ch => ch === '+' ? '-' : '+') : arms[pick(arms.length)];
    const twist = ['', '+', '-'][pick(3)];
    const rule = 'F[' + '+'.repeat(1 + pick(2)) + left + ']' + twist + 'F[-' + right + ']F';
    const palette = ['aurora', 'ember', 'bloom'][pick(3)];
    return {
      seed, name:'무늬 ' + seed + '번', axiom:'F', rules:{F:rule}, angle:12 + pick(48), start:-90,
      branch:true, copies:3 + pick(10), ratio:(55 + pick(26)) / 100, wind:pick(35) / 10,
      level:3, palette, bg:{aurora:'#10233f', ember:'#1c1830', bloom:'#23163f'}[palette],
      note:'번호가 달라지면 가지의 길이, 꺾임과 좌우 배치, 회전 복제 수, 색을 다시 조합합니다.'
    };
  }

  // Restrict input to turtle commands. Every rewrite must expand but remain balanced.
  function customRule(raw) {
    const rule = raw.replace(/\s/g, '').replace(/−/g, '-').toUpperCase();
    if (!/^[F+\[\]\-]{2,80}$/.test(rule) || rule.split('F').length < 3) {
      throw new Error('F를 두 개 이상 넣고 F, +, −(영문 -), [ ] 기호로 80자 안에 작성하세요.');
    }
    let depth = 0;
    for (const c of rule) {
      if (c === '[') depth++;
      if (c === ']' && --depth < 0) break;
    }
    if (depth !== 0) throw new Error('여는 대괄호 [ 와 닫는 대괄호 ] 의 순서와 개수를 확인하세요.');
    return {
      name:'내가 만든 무늬', axiom:'F', rules:{F:rule}, start:-90, branch:rule.includes('['),
      note:'F 한 개를 입력한 규칙으로 바꿉니다. 다음 단계에서는 새로 생긴 F도 모두 같은 규칙을 따릅니다.'
    };
  }

  function expand(preset, sentence, copies) {
    const chars = preset.draw || 'FG';
    let next = '', count = 0;
    for (const ch of sentence) {
      const part = preset.rules[ch] || ch;
      for (const c of part) if (chars.includes(c)) count++;
      if (count * copies > MAX_LINES || (next.length + part.length) * copies > MAX_SYMBOLS) return null;
      next += part;
    }
    return next;
  }

  function limit(sentence, preset) {
    let lines = 0;
    for (const c of sentence) if ((preset.draw || 'FG').includes(c)) lines++;
    return Math.min(MAX_COPIES, Math.floor(MAX_LINES / Math.max(lines, 1)), Math.floor(MAX_SYMBOLS / sentence.length));
  }

  const stops = {
    aurora: [[67,130,255], [52,238,219], [224,249,255]],
    ember: [[242,77,99], [255,150,76], [255,239,164]],
    bloom: [[122,130,252], [251,106,179], [255,224,205]]
  };

  function colorAt(palette, t, color) {
    if (palette === 'single') return color;
    if (palette === 'depth') return `hsl(${158-117*t},40%,${30+24*t}%)`;
    if (palette === 'order') return `hsl(${175+145*t},43%,${35+10*Math.sin(t*Math.PI)}%)`;
    const i = t < .5 ? 0 : 1, f = t * 2 - i, ramp = stops[palette];
    const rgb = ramp[i].map((v,j) => Math.round(v + (ramp[i+1][j] - v) * f));
    return 'rgb(' + rgb.join(',') + ')';
  }

  function geometry(preset, sentence, { angle, ratio, wind, copies, palette, color }) {
    if (!Number.isInteger(copies) || copies < 1 || copies > limit(sentence, preset)) throw new RangeError('복제 수가 한도를 넘습니다.');
    let x=0, y=0, a=preset.start * RAD, len=1, depth=0, maxDepth=0, index=0;
    const stack=[], path=[], chars=preset.draw || 'FG';
    for (const c of sentence) {
      index++;
      if (chars.includes(c)) {
        const nx=x + Math.cos(a)*len, ny=y + Math.sin(a)*len;
        path.push({x,y,nx,ny,depth});
        x=nx; y=ny; maxDepth=Math.max(maxDepth, depth);
      } else if (c==='+' || c==='-') {
        const wobble = (Math.sin(index*12.9898)*43758.5453 % 1) * wind;
        a += (c==='+' ? 1 : -1)*(angle + wobble)*RAD;
      } else if (c==='[') {
        stack.push({x,y,a,len,depth});
        len*=ratio;
        depth++;
      } else if (c===']') {
        if (!stack.length) throw new Error('분기 규칙 오류');
        ({x,y,a,len,depth}=stack.pop());
      }
    }
    if (stack.length) throw new Error('닫히지 않은 분기');

    // Interleave rotated copies so all arms advance in the same drawing pass.
    const rotations = Array.from({length:copies}, (_,k) => {
      const theta = 2*Math.PI*k/copies;
      return [Math.cos(theta), Math.sin(theta)];
    });
    const segments=[];
    let minX=0, minY=0, maxX=0, maxY=0;
    path.forEach((s,i) => {
      const order=i/Math.max(1,path.length-1);
      const shade = palette === 'depth' && maxDepth ? s.depth/maxDepth :
        stops[palette] && maxDepth ? .65*s.depth/maxDepth + .35*order : order;
      const stroke=colorAt(palette,shade,color);
      const width=preset.branch ? Math.max(.8,4*Math.pow(.72,s.depth)) : 1.5;
      for (const [cos,sin] of rotations) {
        const x=s.x*cos-s.y*sin, y=s.x*sin+s.y*cos, nx=s.nx*cos-s.ny*sin, ny=s.nx*sin+s.ny*cos;
        minX=Math.min(minX,x,nx); maxX=Math.max(maxX,x,nx);
        minY=Math.min(minY,y,ny); maxY=Math.max(maxY,y,ny);
        segments.push({x,y,nx,ny,depth:s.depth,width,color:stroke});
      }
    });
    const scale=Math.min(810/Math.max(maxX-minX,1),610/Math.max(maxY-minY,1));
    const tx=450-(minX+maxX)*scale/2, ty=350-(minY+maxY)*scale/2;
    for (const s of segments) {
      s.x=tx+s.x*scale; s.nx=tx+s.nx*scale;
      s.y=ty+s.y*scale; s.ny=ty+s.ny*scale;
    }
    return segments;
  }

  const api={presets, fromSeed, customRule, expand, limit, geometry, MAX_LINES, MAX_SYMBOLS};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FractalStudio = api;
})(globalThis);
