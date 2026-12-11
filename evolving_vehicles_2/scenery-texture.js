/* Four seamless material tiles share the four channels of one data texture.
 * 128 is neutral. Track-specific paint and baked face shading supply the colour. */
(function (root) {
  'use strict';
  const size = 256;
  let cached, asphalt;
  const byte = n => Math.max(0, Math.min(255, Math.round(n)));

  function fields(seed) {
    function noise() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    }
    // Wrap the lattice before interpolation so the first and last texels are neighbours.
    function field(cols, rows) {
      const lattice = Float32Array.from({length: cols * rows}, noise);
      const values = new Float32Array(size * size);
      for (let y = 0; y < size; y++) {
        const gy = (y + .5) * rows / size, row = Math.floor(gy);
        const y0 = row * cols, y1 = ((row + 1) % rows) * cols;
        let fy = gy - row; fy *= fy * (3 - 2 * fy);
        for (let x = 0; x < size; x++) {
          const gx = (x + .5) * cols / size, x0 = Math.floor(gx), x1 = (x0 + 1) % cols;
          let fx = gx - x0; fx *= fx * (3 - 2 * fx);
          const a = lattice[y0 + x0] * (1 - fx) + lattice[y0 + x1] * fx;
          const b = lattice[y1 + x0] * (1 - fx) + lattice[y1 + x1] * fx;
          values[y * size + x] = a * (1 - fy) + b * fy;
        }
      }
      return values;
    }
    return {noise, field};
  }
  function makeTiles() {
    const {noise, field} = fields(0x371c5a91);
    const broad = field(4, 4), patches = field(8, 8), broken = field(16, 16);
    const coarseGrain = field(32, 32), fineGrain = field(64, 64);
    const runoff = field(64, 4), brushed = field(8, 128);
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x, grain = noise();
        // Wide cladding panels with a dark joint and a narrow sunlit lip.
        const row = Math.floor(y / 64), panelX = (x + (row % 2) * 64) % 128, panelY = y % 64;
        const joint = panelX < 2 || panelY < 2 ? -51 : panelX === 2 || panelY === 2 ? 19 : 0;
        const bay = Math.floor((x + (row % 2) * 64) / 128) % 2;
        const panelTone = ((row * 3 + bay * 5) % 7 - 3) * 2.3;
        const cladding = 132 + joint + panelTone + 7 * runoff[i] + 4 * fineGrain[i] + 3 * grain;

        // Broken rock beds interrupt the turf in patches. Fine aggregate adds
        // texture up close, while the larger changes in cover survive minification.
        const rock = Math.max(0, Math.min(1, .40 + .95 * broad[i] + .30 * patches[i]));
        const bed = (2*x + 7*y) / size + .42 * patches[i] + .17 * broken[i];
        const fracture = Math.max(0, 1 - 9 * Math.abs(bed - Math.round(bed)));
        const hillside = 128 + 22 * broad[i] + 20 * patches[i] + 22 * broken[i]
          + 20 * coarseGrain[i] + 16 * fineGrain[i] + 9 * grain + rock * (8 - 37 * fracture);

        // Cast concrete: formwork lines, recessed ties, rain streaks and aggregate.
        const formX = x % 128, formY = y % 128;
        const seam = formX === 0 || formY === 0 ? -35 : formX === 1 || formY === 1 ? 13 : 0;
        const tx = x % 64 - 32, ty = y % 64 - 32, tieDist = tx * tx + ty * ty;
        const tie = tieDist < 3 ? -47 : tieDist < 7 && ty > 0 ? 13 : 0;
        const stain = Math.max(0, 1 - Math.abs(tx) / 3) * Math.max(0, 1 + ty / 17);
        const concrete = 129 + seam + tie - (ty < 0 ? 12 * stain : 0)
          + 11 * broad[i] + 9 * broken[i] + 8 * runoff[i] + 10 * fineGrain[i] + 9 * grain;

        // The Armco profile is already modelled. Only brushing, zinc grain and
        // the narrow overlapping sheet edge belong in the material.
        const lap = x === 0 ? -31 : x === 1 ? 17 : 0;
        const galvanized = 128 + lap + 23 * brushed[i] + 8 * coarseGrain[i] + 11 * fineGrain[i] + 7 * grain;
        const offset = i * 4;
        pixels[offset] = byte(cladding); pixels[offset + 1] = byte(hillside);
        pixels[offset + 2] = byte(concrete); pixels[offset + 3] = byte(galvanized);
      }
    }
    return {size, pixels};
  }

  // The road samples RG only. BA holds two original foliage silhouettes so
  // trees can use depth-tested cutouts in the existing opaque world batch.
  function paintFoliage(pixels) {
    const {noise,field}=fields(0x6b2743b1),leaf=field(62,79),twigs=field(23,32);
    for(let variety=0;variety<2;variety++){
      const lobes=[];
      if(!variety){
        for(let i=0;i<66;i++){
          const t=(noise()+1)*Math.PI,r=Math.sqrt((noise()+1)*.5);
          lobes.push([.5+Math.cos(t)*r*.32,.62+Math.sin(t)*r*.25,.084+.038*noise(),.09+.036*noise(),noise()]);
        }
      }else{
        // Branch fans taper upwards and leave small windows between tiers.
        for(let i=0;i<11;i++){
          const y=.20+i*.067,w=.37*(1-i/13);
          for(let j=-3;j<=3;j++)lobes.push([.49+j*w/3+.016*noise(),y+.045*(1-Math.abs(j)/3)+.012*noise(),.043+w*.18,.047+.015*noise(),noise()]);
        }
      }
      const half=size/2,tones=new Float32Array(size*half).fill(-1),edges=new Float32Array(size*half).fill(-8);
      // Rasterise each lobe only within its bounds, once at atlas creation.
      for(const [cx,cy,rx,ry,shade] of lobes){
        const x0=Math.max(0,Math.floor((cx-rx*1.38)*half)),x1=Math.min(half-1,Math.ceil((cx+rx*1.38)*half));
        const y0=Math.max(0,Math.floor((cy-ry*1.38)*size)),y1=Math.min(size-1,Math.ceil((cy+ry*1.38)*size));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const j=y*half+x,i=y*size+variety*half+x;
          const ax=((x+.5)/half-cx)/rx,ay=((y+.5)/size-cy)/ry;
          const body=1-ax*ax-ay*ay+.22*twigs[i]+.15*leaf[i];
          edges[j]=Math.max(edges[j],body);
          if(body>0)tones[j]=Math.max(tones[j],.43+.14*body-.09*ax+.10*ay+.15*shade);
        }
      }
      for(let y=0;y<size;y++)for(let x=0;x<half;x++){
        const i=y*size+variety*half+x,j=y*half+x,u=(x+.5)/half,v=(y+.5)/size;
        const dx=u-(.5+.022*Math.sin(6*v+variety)*v),trunk=v<.82&&Math.abs(dx)<.028*(1-v*.84);
        const light=tones[j],edge=edges[j];
        const k=i*4;
        // Most shadows retain visible midtone detail at the game's sunset.
        pixels[k+2]=byte((light>=0?light+.14*twigs[i]+.14*leaf[i]+.036*noise():trunk?.235:.37)*255);
        pixels[k+3]=trunk?255:byte(128+edge*550);
      }
    }
  }
  function makeAsphalt() {
    const {noise, field} = fields(0xc09a4af3);
    const binder = field(5, 5), aggregate = field(52, 58), grit = field(116, 109);
    const film = field(4, 5), pools = field(8, 11), patches = field(17, 19);
    const flecks = new Float32Array(size * size), mask = size - 1;
    // A 3–4 m tile resolves occasional exposed stones and small pits. Stamp
    // softened sub-texel edges onto both sides of the periodic boundary.
    for (let n = 0; n < 8800; n++) {
      const cx = (noise() + 1) * size / 2, cy = (noise() + 1) * size / 2;
      const rx = .86 + .43 * noise(), ry = .71 + .33 * noise();
      const tone = noise() < -.20 ? -28 + 8 * noise() : 40 + 13 * noise();
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
          const dx = (x + .5 - cx) / rx, dy = (y + .5 - cy) / ry;
          const coverage = Math.max(0, 1 - dx * dx - dy * dy);
          flecks[(y & mask) * size + (x & mask)] += coverage * tone;
        }
      }
    }
    const pixels = new Uint8Array(size * size * 4);
    let drySum = 0, filmSum = 0;
    for (let i = 0; i < flecks.length; i++) {
      const k = i * 4;
      pixels[k] = byte(128 + 7 * binder[i] + 13 * aggregate[i] + 15 * grit[i] + 13 * noise() + flecks[i]);
      // Film is sampled at a larger world scale than the stone grain. Wide
      // connected damp patches have gradually feathered edges without speckle.
      pixels[k + 1] = byte(128 + 71 * film[i] + 38 * pools[i] + 13 * patches[i]);
      pixels[k + 2] = 128; pixels[k + 3] = 255;
      drySum += pixels[k]; filmSum += pixels[k + 1];
    }
    // Uniform minification converges to the track's authored asphalt colour.
    const dryBias = Math.round(drySum / flecks.length) - 128;
    const filmBias = Math.round(filmSum / flecks.length) - 128;
    for (let k = 0; k < pixels.length; k += 4) {
      pixels[k] = byte(pixels[k] - dryBias);
      pixels[k + 1] = byte(pixels[k + 1] - filmBias);
    }
    paintFoliage(pixels);
    return {size, pixels};
  }
  const api = {
    get() { return cached || (cached = makeTiles()); },
    getAsphalt() { return asphalt || (asphalt = makeAsphalt()); }
  };
  root.SceneryTexture = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
