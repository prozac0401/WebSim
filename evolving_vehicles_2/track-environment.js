/* Cited scenery footprints plus explicitly illustrative background vegetation.
 * Off-road elevation, individual trees and wall heights are estimates.
 * Background trees never replace an observed surface or a mapped pit facility. */
(function (root) {
  'use strict';
  const CELL = 96, ROAD_CELL = 64, EPS = 1e-7;
  const PAINT_ORDER = Symbol('terrain-paint-order');
  const COLORS = { grass: '#6c8050', forest: '#526749', rock: '#858a7c', gravel: '#b5a98b', sand: '#c8b384', asphalt: '#686c68', 'painted-runoff': '#327960', 'colored-surface': '#4f785b' };
  // Generic 5x7 lettering, not sponsor artwork or a reproduction of a brand's
  // proprietary typography. Adjacent lit cells in each row become one quad.
  const WALL_FONT = {
    A:['01110','10001','10001','11111','10001','10001','10001'], B:['11110','10001','10001','11110','10001','10001','11110'],
    C:['01111','10000','10000','10000','10000','10000','01111'], D:['11110','10001','10001','10001','10001','10001','11110'],
    E:['11111','10000','10000','11110','10000','10000','11111'], F:['11111','10000','10000','11110','10000','10000','10000'],
    G:['01111','10000','10000','10111','10001','10001','01111'], H:['10001','10001','10001','11111','10001','10001','10001'],
    I:['11111','00100','00100','00100','00100','00100','11111'], J:['00111','00010','00010','00010','10010','10010','01100'],
    K:['10001','10010','10100','11000','10100','10010','10001'], L:['10000','10000','10000','10000','10000','10000','11111'],
    M:['10001','11011','10101','10101','10001','10001','10001'], N:['10001','11001','10101','10011','10001','10001','10001'],
    O:['01110','10001','10001','10001','10001','10001','01110'], P:['11110','10001','10001','11110','10000','10000','10000'],
    Q:['01110','10001','10001','10001','10101','10010','01101'], R:['11110','10001','10001','11110','10100','10010','10001'],
    S:['01111','10000','10000','01110','00001','00001','11110'], T:['11111','00100','00100','00100','00100','00100','00100'],
    U:['10001','10001','10001','10001','10001','10001','01110'], V:['10001','10001','10001','10001','10001','01010','00100'],
    W:['10001','10001','10001','10101','10101','10101','01010'], X:['10001','10001','01010','00100','01010','10001','10001'],
    Y:['10001','10001','01010','00100','00100','00100','00100'], Z:['11111','00001','00010','00100','01000','10000','11111'],
    '0':['01110','10001','10011','10101','11001','10001','01110'], '1':['00100','01100','00100','00100','00100','00100','01110'],
    '2':['01110','10001','00001','00010','00100','01000','11111'], '3':['11110','00001','00001','01110','00001','00001','11110'],
    '4':['00010','00110','01010','10010','11111','00010','00010'], '5':['11111','10000','10000','11110','00001','00001','11110'],
    '6':['01111','10000','10000','11110','10001','10001','01110'], '7':['11111','00001','00010','00100','01000','01000','01000'],
    '8':['01110','10001','10001','01110','10001','10001','01110'], '9':['01110','10001','10001','01111','00001','00001','11110'],
    '.':['00000','00000','00000','00000','00000','00110','00110'], ' ':['00000','00000','00000','00000','00000','00000','00000']
  };
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const cross = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const point = (x,y,z=0) => ({x,y,z});
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  function seeded(seed) { let s=2166136261; for(const c of String(seed)) s=Math.imul(s^c.charCodeAt(0),16777619); return () => {s=(s+0x6D2B79F5)|0; let t=Math.imul(s^s>>>15,1|s); t^=t+Math.imul(t^t>>>7,61|t); return ((t^t>>>14)>>>0)/4294967296;}; }
  const GROWTH_FORMS = new Set(['rounded','tufted','conical','columnar']);
  function selectGrowthForm(properties,rng) {
    if(GROWTH_FORMS.has(properties.growthForm))return properties.growthForm;
    const choices=(Array.isArray(properties.growthForms)?properties.growthForms:[])
      .map(p=>typeof p==='string'?{form:p,weight:1}:p)
      .filter(p=>p&&GROWTH_FORMS.has(p.form)&&Number.isFinite(p.weight)&&p.weight>0);
    const sum=choices.reduce((s,p)=>s+p.weight,0);if(!sum)return null;
    let target=rng()*sum;for(const p of choices){target-=p.weight;if(target<0)return p.form;}
    return choices.at(-1).form;
  }
  function nearestOn(a,b,p) { const dx=b.x-a.x,dy=b.y-a.y,t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1); return {x:a.x+t*dx,y:a.y+t*dy,z:a.z+t*(b.z-a.z),distance:Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)}; }
  function inside(p,ring) { let v=false; for(let i=0,j=ring.length-1;i<ring.length;j=i++) {const a=ring[i],b=ring[j]; if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)v=!v;} return v; }
  function inTriangle(p,a,b,c) { const d=[cross(a,b,p),cross(b,c,p),cross(c,a,p)]; return d.every(n=>n>=-EPS)||d.every(n=>n<=EPS); }
  function intersects(a,b,c,d) { const v=[cross(a,b,c),cross(a,b,d),cross(c,d,a),cross(c,d,b)]; return v[0]*v[1]<=0&&v[2]*v[3]<=0&&Math.max(a.x,b.x)+EPS>=Math.min(c.x,d.x)&&Math.max(c.x,d.x)+EPS>=Math.min(a.x,b.x)&&Math.max(a.y,b.y)+EPS>=Math.min(c.y,d.y)&&Math.max(c.y,d.y)+EPS>=Math.min(a.y,b.y); }
  function segmentDistance(a,b,c,d) { if(intersects(a,b,c,d))return 0; return Math.min(nearestOn(a,b,c).distance,nearestOn(a,b,d).distance,nearestOn(c,d,a).distance,nearestOn(c,d,b).distance); }
  function bounds(points) {return points.reduce((b,p)=>({minX:Math.min(b.minX,p.x),maxX:Math.max(b.maxX,p.x),minY:Math.min(b.minY,p.y),maxY:Math.max(b.maxY,p.y)}),{minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity});}
  function triangulate(ring) {
    const pts=ring.slice(); if(pts.length>2&&distance(pts[0],pts[pts.length-1])<EPS)pts.pop();
    if(pts.length<3)return [];
    const area=pts.reduce((s,p,i)=>s+p.x*pts[(i+1)%pts.length].y-pts[(i+1)%pts.length].x*p.y,0); if(area<0)pts.reverse();
    const ids=pts.map((_,i)=>i),out=[]; let guard=ids.length*ids.length;
    while(ids.length>3&&guard-->0) {let cut=false; for(let i=0;i<ids.length;i++) {const a=pts[ids[(i+ids.length-1)%ids.length]],b=pts[ids[i]],c=pts[ids[(i+1)%ids.length]]; if(cross(a,b,c)<=EPS)continue; if(ids.some((id,j)=>j!==i&&j!==(i+1)%ids.length&&j!==(i+ids.length-1)%ids.length&&inTriangle(pts[id],a,b,c)))continue; out.push([a,b,c]);ids.splice(i,1);cut=true;break;} if(!cut)break; }
    if(ids.length===3)out.push(ids.map(i=>pts[i])); return out;
  }
  // Longest-edge refinement creates hanging nodes: a coarse edge A--B can
  // border A--M--B. Sampling an undulating height at M then opens an actual
  // 3D crack even though both faces cover the same XY region. Collect every
  // boundary sample first, insert it in BOTH incident edges, and only then
  // triangulate each resulting convex boundary around an interior point.
  // No edge height is flattened, and the original XY footprints are kept.
  function conformTerrain(triangles, heightAt) {
    const GRID = 16, TOLERANCE = 1e-5, vertices = [], byPosition = new Map(), grid = new Map();
    const positionKey = p => Math.round(p.x * 1e6) + ',' + Math.round(p.y * 1e6);
    const cellKey = (x, y) => x + ',' + y;
    function vertex(p) {
      const key = positionKey(p);
      if (byPosition.has(key)) return byPosition.get(key);
      const id = vertices.length, v = point(p.x, p.y, heightAt(p.x, p.y));
      vertices.push(v); byPosition.set(key, id);
      const cell = cellKey(Math.floor(v.x / GRID), Math.floor(v.y / GRID));
      if (!grid.has(cell)) grid.set(cell, []);
      grid.get(cell).push(id);
      return id;
    }
    const indexed = triangles.map(t => ({ ...t, ids: t.vertices.map(vertex) }));
    const edgeCache = new Map();
    function edge(aId, bId) {
      const lo = Math.min(aId, bId), hi = Math.max(aId, bId), key = lo + ':' + hi;
      if (!edgeCache.has(key)) {
        const a = vertices[lo], b = vertices[hi], dx = b.x - a.x, dy = b.y - a.y;
        const length2 = dx * dx + dy * dy, length = Math.sqrt(length2), interior = [];
        const minX = Math.floor((Math.min(a.x, b.x) - TOLERANCE) / GRID);
        const maxX = Math.floor((Math.max(a.x, b.x) + TOLERANCE) / GRID);
        const minY = Math.floor((Math.min(a.y, b.y) - TOLERANCE) / GRID);
        const maxY = Math.floor((Math.max(a.y, b.y) + TOLERANCE) / GRID);
        for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
          for (const id of grid.get(cellKey(x, y)) || []) {
            if (id === lo || id === hi) continue;
            const p = vertices[id], t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2;
            if (t * length <= TOLERANCE || (1 - t) * length <= TOLERANCE) continue;
            if (Math.abs(dx * (p.y - a.y) - dy * (p.x - a.x)) <= TOLERANCE * length)
              interior.push({ id, t });
          }
        }
        interior.sort((a, b) => a.t - b.t || a.id - b.id);
        edgeCache.set(key, [lo, ...interior.map(p => p.id), hi]);
      }
      const list = edgeCache.get(key);
      return aId === lo ? list : list.slice().reverse();
    }
    const faces = [];
    let insertedBoundaryVertices = 0;
    for (const t of indexed) {
      const boundary = [];
      for (let i = 0; i < 3; i++) boundary.push(...edge(t.ids[i], t.ids[(i + 1) % 3]).slice(0, -1));
      const metadata = { fill: t.fill, kind: t.kind, featureId: t.featureId, priority: t.priority };
      if(t[PAINT_ORDER]!==undefined)metadata[PAINT_ORDER]=t[PAINT_ORDER];
      if (boundary.length === 3) {
        faces.push({ ...metadata, vertices: boundary.map(id => vertices[id]) });
        continue;
      }
      insertedBoundaryVertices += boundary.length - 3;
      const original = t.ids.map(id => vertices[id]);
      const x = original.reduce((s, p) => s + p.x / 3, 0), y = original.reduce((s, p) => s + p.y / 3, 0);
      const center = point(x, y, heightAt(x, y));
      for (let i = 0; i < boundary.length; i++)
        faces.push({ ...metadata, vertices: [vertices[boundary[i]], vertices[boundary[(i + 1) % boundary.length]], center] });
    }
    return { faces, sourceTriangles: triangles.length, insertedBoundaryVertices, sharedVertices: vertices.length };
  }
  function build(track,circuitOrId,data,options={}) {
    if(!track||!Array.isArray(track.points)||track.points.length<3)throw new TypeError('TrackEnvironment requires a built track.');
    const id=typeof circuitOrId==='string'?circuitOrId:circuitOrId&&circuitOrId.id||track.id;
    data=data||(root.TrackEnvironmentData||{})[id]||{features:[],sources:[]};
    const projection=track.projection, geographic=(data.coordinateSystem||'wgs84')==='wgs84';
    if(geographic&&data.features&&data.features.length&&!projection)throw new TypeError('Geographic environment data requires track.projection.');
    const project=c=>{ if(!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1]))throw new TypeError('Invalid environment coordinate.'); return geographic?point(((c[0]-projection.origin[0])*projection.metresPerDegree*Math.cos(projection.latitudeRad)-projection.offset.x)*projection.scale,(-(c[1]-projection.origin[1])*projection.metresPerDegree-projection.offset.y)*projection.scale):point(c[0],c[1]); };
    const segments=track.points.map((a,i)=>({a,b:track.points[(i+1)%track.points.length]})),roadGrid=new Map();
    const key=(x,y)=>x+','+y;
    segments.forEach((s,i)=>{const b=bounds([s.a,s.b]);for(let x=Math.floor(b.minX/ROAD_CELL);x<=Math.floor(b.maxX/ROAD_CELL);x++)for(let y=Math.floor(b.minY/ROAD_CELL);y<=Math.floor(b.maxY/ROAD_CELL);y++){const k=key(x,y);if(!roadGrid.has(k))roadGrid.set(k,[]);roadGrid.get(k).push(i);}});
    function candidates(b,margin=0) {const out=new Set();for(let x=Math.floor((b.minX-margin)/ROAD_CELL);x<=Math.floor((b.maxX+margin)/ROAD_CELL);x++)for(let y=Math.floor((b.minY-margin)/ROAD_CELL);y<=Math.floor((b.maxY+margin)/ROAD_CELL);y++)for(const i of roadGrid.get(key(x,y))||[])out.add(i);return [...out].map(i=>segments[i]);}
    function nearest(x,y) {const p=point(x,y),b={minX:x,maxX:x,minY:y,maxY:y};let best=null; for(let r=64;r<=4096;r*=2) {for(const s of candidates(b,r)){const q=nearestOn(s.a,s.b,p);if(!best||q.distance<best.distance)best=q;}if(best&&best.distance<=r)return best;}for(const s of segments){const q=nearestOn(s.a,s.b,p);if(!best||q.distance<best.distance)best=q;}return best;}
    if(options.groundHeight!=null&&typeof options.groundHeight!=='function')throw new TypeError('TrackEnvironment groundHeight must be a function.');
    const suppliedGround=typeof options.groundHeight==='function';
    // The optional sampler is the rendered terrain surface in display metres,
    // already road-constrained. Do not apply the legacy offset or height gain
    // again. The caller owns any finite fallback outside the terrain extent.
    const groundHeight=suppliedGround?(x,y)=>{
      const z=options.groundHeight(x,y);
      if(!Number.isFinite(z))throw new TypeError('TrackEnvironment groundHeight must return a finite height.');
      return z;
    }:(x,y)=>nearest(x,y).z-.07;
    const clearance=track.width*.5+Math.min(1.1,track.width*.065)+.35;
    function clearTriangle(t,margin=clearance) { for(const s of candidates(bounds(t),margin)){if(inTriangle(s.a,...t)||inTriangle(s.b,...t))return false;for(let i=0;i<3;i++)if(segmentDistance(t[i],t[(i+1)%3],s.a,s.b)<margin)return false;}return true; }
    // Reserve every cited polygon before placing trees, including polygons that
    // appear later in the input. A crown must not overlap a paved/gravel surface;
    // illustrative vegetation additionally stays outside all observed areas.
    const observedRegions=[],regionGrid=new Map();
    let hasTerrainTint=false;
    for(const f of data.features||[])if(f.properties?.sourceId&&f.geometry?.type==='Polygon'){
      const rings=f.geometry.coordinates.map(r=>r.map(project));if(!rings[0]?.length)continue;
      const region={kind:f.properties.kind,outer:rings[0],holes:rings.slice(1),bounds:bounds(rings[0])},i=observedRegions.push(region)-1,b=region.bounds;
      if(f.properties.tintBaseTerrain===true&&/^#[0-9a-f]{6}$/i.test(f.properties.color)){
        region.terrainColor=f.properties.color;hasTerrainTint=true;
      }
      for(let x=Math.floor(b.minX/CELL);x<=Math.floor(b.maxX/CELL);x++)for(let y=Math.floor(b.minY/CELL);y<=Math.floor(b.maxY/CELL);y++){const k=key(x,y);if(!regionGrid.has(k))regionGrid.set(k,[]);regionGrid.get(k).push(i);}
    }
    function baseTerrainColor(x,y){
      const local=regionGrid.get(key(Math.floor(x/CELL),Math.floor(y/CELL)))||[];
      const sample={x,y};
      for(let i=local.length-1;i>=0;i--){
        const region=observedRegions[local[i]];
        if(region.terrainColor&&inside(sample,region.outer)&&!region.holes.some(ring=>inside(sample,ring)))return region.terrainColor;
      }
      return null;
    }
    function reservedSurface(p,r,allObserved=false,forReeds=false){
      const ids=new Set();for(let x=Math.floor((p.x-r)/CELL);x<=Math.floor((p.x+r)/CELL);x++)for(let y=Math.floor((p.y-r)/CELL);y<=Math.floor((p.y+r)/CELL);y++)for(const i of regionGrid.get(key(x,y))||[])ids.add(i);
      const touches=ring=>ring.some((a,i)=>nearestOn(a,ring[(i+1)%ring.length],p).distance<=r);
      for(const i of ids){const region=observedRegions[i];if(!allObserved&&(region.kind==='grass'||region.kind==='tall-grass'||region.kind==='forest'&&!forReeds))continue;
        if(inside(p,region.outer)){const hole=region.holes.find(ring=>inside(p,ring));if(!hole||touches(hole))return true;}
        else if(touches(region.outer))return true;
      }return false;
    }
    const drapedFeatures=new Set((data.features||[]).filter(f=>f.properties?.drapeOnTerrain===true).map(f=>f.id));
    const groupsMap=new Map(),faces=[],objects=[],terrain=[],paintMasks=[],stats={features:0,rejected:0,faces:0,trees:0,sourceTrees:0,backgroundTrees:0,backgroundPlacementCandidates:0,illustrativeVegetation:false,kinds:{},approximateVerticalGeometry:true};
    const tint=(hex,f)=>'#'+[1,3,5].map(i=>clamp(Math.round(parseInt(hex.slice(i,i+2),16)*f),0,255).toString(16).padStart(2,'0')).join('');
    function addFace(vertices,fill,kind,featureId,extra={}) {
      if(faces.length>=50000&&!Object.hasOwn(COLORS,kind))return; const center=vertices.reduce((p,v)=>point(p.x+v.x/vertices.length,p.y+v.y/vertices.length,p.z+v.z/vertices.length),point(0,0));
      const k=key(Math.floor(center.x/CELL),Math.floor(center.y/CELL));if(!groupsMap.has(k))groupsMap.set(k,{id:k,faces:[],objects:[],bounds:{minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity}});
      const g=groupsMap.get(k),f={vertices,fill,kind,featureId,...extra,...(drapedFeatures.has(featureId)&&Object.hasOwn(COLORS,kind)?{terrainDrape:true}:{})};g.faces.push(f);faces.push(f);
      for(const v of vertices){g.bounds.minX=Math.min(g.bounds.minX,v.x);g.bounds.maxX=Math.max(g.bounds.maxX,v.x);g.bounds.minY=Math.min(g.bounds.minY,v.y);g.bounds.maxY=Math.max(g.bounds.maxY,v.y);}stats.kinds[kind]=(stats.kinds[kind]||0)+1;
    }
    function tree(p,properties,featureId,rng) {
      const h=clamp(properties.height||9+rng()*8,3,32),r=clamp(properties.crownRadius||h*.24,1.3,6);
      const illustrative=properties.illustrativeVegetation===true;
      if(nearest(p.x,p.y).distance<clearance+r+3||reservedSurface(p,r+1,illustrative)||options.excludeTree?.(p.x,p.y,r+1))return false;
      // Shape changes must not consume the forest-placement RNG. Background
      // trees historically consumed 13 extra draws; retain that exact cadence.
      const shapeRng=seeded(id+':'+featureId+':'+p.x.toFixed(6)+','+p.y.toFixed(6)+':growth');
      const form=selectGrowthForm(properties,shapeRng),crownRng=form?shapeRng:rng;
      if(form&&illustrative)for(let i=0;i<13;i++)rng();
      const z=groundHeight(p.x,p.y),o={kind:'tree',x:p.x,y:p.y,z,height:h,radius:r,featureId,individualPositionEstimated:properties.kind==='forest'||illustrative,illustrativeVegetation:illustrative};objects.push(o);stats.trees++;
      if(form){o.growthForm=form;o.growthFormEstimated=true;}
      if(illustrative){stats.backgroundTrees++;stats.illustrativeVegetation=true;}else stats.sourceTrees++;
      const n=6,ring=Array.from({length:n},(_,i)=>{const a=i*Math.PI*2/n;return point(p.x+Math.cos(a)*r,p.y+Math.sin(a)*r,z+h*.61);}),tip=point(p.x+.12*r,p.y-.08*r,z+h),bottom=point(p.x,p.y,z+h*.35);
      if(properties.castShadow!==false){
        const shadow=ring.map(q=>{const x=q.x+h*.20,y=q.y+h*.13;return point(x,y,(suppliedGround?groundHeight(x,y):z)+.025);});
        if(shadow.slice(1,-1).every((q,i)=>clearTriangle([shadow[0],q,shadow[i+2]]))){
          if(suppliedGround){
            // A centre-sampled fan follows slope changes better than a flat
            // polygon while adding only five faces per tree, independently of
            // terrain density. Every sampled vertex touches the actual surface.
            const x=p.x+h*.20,y=p.y+h*.13,center=point(x,y,groundHeight(x,y)+.025);
            for(let i=0;i<n;i++)addFace([center,shadow[i],shadow[(i+1)%n]],'rgba(26,42,22,.20)','tree-shadow',featureId,{detail:1});
          }else addFace(shadow,'rgba(26,42,22,.20)','tree-shadow',featureId,{detail:1});
        }
      }
      if(form==='tufted'||form==='columnar'){
        const color=/^#[0-9a-f]{6}$/i.test(properties.crownColor||'')?properties.crownColor:'#526d45';
        const extra={growthForm:form,...(illustrative?{illustrativeVegetation:true}:{})};
        const add=(vertices,factor,kind='tree')=>addFace(vertices,tint(kind==='tree'?color:'#665947',factor),kind,featureId,extra);
        const phase=crownRng()*Math.PI*2;
        if(form==='columnar'){
          // A narrow layered crown is a growth-form estimate, not a species or
          // seasonal claim. Four rings retain a tall exposed straight trunk.
          const rings=[[.42,.45],[.60,1],[.81,.65],[.98,.18]].map(([level,scale])=>Array.from({length:n},(_,i)=>{
            const a=phase+i*Math.PI*2/n,rr=r*scale*(.90+crownRng()*.1);
            return point(p.x+Math.cos(a)*rr,p.y+Math.sin(a)*rr,z+h*level);
          }));
          for(let level=1;level<rings.length;level++)for(let i=0;i<n;i++){const j=(i+1)%n;add([rings[level-1][i],rings[level-1][j],rings[level][j],rings[level][i]],.79+i*.035+level*.025);}
          add(rings[0].slice().reverse(),.72);add(rings.at(-1),1.04);
        }else{
          // Three flattened, offset crowns with visible connecting branches:
          // no tall triangular cone, at most 35 faces including trunk/shadow.
          for(let k=0;k<3;k++){
            const a=phase+k*Math.PI*2/3,cx=p.x+Math.cos(a)*r*.28,cy=p.y+Math.sin(a)*r*.28;
            const low=[.55,.69,.82][k],high=[.70,.85,1][k],rr=r*(.60+crownRng()*.08);
            const lower=Array.from({length:n},(_,i)=>{const angle=phase+i*Math.PI*2/n,rad=rr*(.88+crownRng()*.12);return point(cx+Math.cos(angle)*rad,cy+Math.sin(angle)*rad*.86,z+h*low);});
            const upper=lower.map(q=>point(cx+(q.x-cx)*.78,cy+(q.y-cy)*.78,z+h*high));
            for(let i=0;i<n;i++){const j=(i+1)%n;add([lower[i],lower[j],upper[j],upper[i]],.80+i*.035);}
            add(lower.slice().reverse(),.70);add(upper,1.02);
            const start=point(p.x,p.y,z+h*(low-.06)),end=point(cx,cy,z+h*(low+.02)),w=h*.007;
            add([point(start.x-w,start.y,start.z),point(end.x-w,end.y,end.z),point(end.x+w,end.y,end.z),point(start.x+w,start.y,start.z)],.9,'tree-trunk');
            add([point(start.x,start.y-w,start.z),point(end.x,end.y-w,end.z),point(end.x,end.y+w,end.z),point(start.x,start.y+w,start.z)],.8,'tree-trunk');
          }
        }
      }else if(form==='rounded'||(!form&&illustrative)){
        // Two irregular crown rings produce broad, rounded silhouettes instead
        // of repeating the same pointed conifer on a regular planting grid.
        const phase=crownRng()*Math.PI*2,upperRadius=properties.crownShape==='spreading'?.80:.62,color=properties.crownColor||'#5b7546';
        const lower=Array.from({length:n},(_,i)=>{const a=phase+i*Math.PI*2/n,rr=r*(.82+crownRng()*.18);return point(p.x+Math.cos(a)*rr,p.y+Math.sin(a)*rr,z+h*(.53+crownRng()*.06));});
        const upper=lower.map((q,i)=>point(p.x+(q.x-p.x)*upperRadius+.08*r,p.y+(q.y-p.y)*upperRadius,z+h*(.81+(i%2)*.04)));
        const extra=illustrative?{illustrativeVegetation:true}:{growthForm:form};
        for(let i=0;i<n;i++){const j=(i+1)%n;addFace([lower[i],lower[j],upper[j],upper[i]],tint(color,.82+i*.035),'tree',featureId,extra);addFace([upper[i],upper[j],tip],tint(color,.94+i*.025),'tree',featureId,extra);addFace([lower[j],lower[i],bottom],tint(color,.72+i*.025),'tree',featureId,{detail:1,...extra});}
      }else for(let i=0;i<n;i++){addFace([ring[i],ring[(i+1)%n],tip],tint('#496642',.81+i*.055),'tree',featureId);addFace([ring[(i+1)%n],ring[i],bottom],tint('#3f5738',.82+i*.035),'tree',featureId,{detail:1});}
      const tr=h*(form==='tufted'?.012:.019),trunkHeight=form==='tufted'?.89:form==='columnar'?.64:.58;for(let i=0;i<4;i++){const a=i*Math.PI/2,b=(i+1)*Math.PI/2,ax=p.x+Math.cos(a)*tr,ay=p.y+Math.sin(a)*tr,bx=p.x+Math.cos(b)*tr,by=p.y+Math.sin(b)*tr;addFace([point(ax,ay,suppliedGround?groundHeight(ax,ay):z),point(bx,by,suppliedGround?groundHeight(bx,by):z),point(bx,by,z+h*trunkHeight),point(ax,ay,z+h*trunkHeight)],tint('#665947',.8+i*.08),'tree-trunk',featureId,{detail:1});}
      const group=groupsMap.get(key(Math.floor(p.x/CELL),Math.floor(p.y/CELL)));if(group)group.objects.push(o);
      return true;
    }
    function tallGrass(rings,p,featureId,rng) {
      const number=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
      const outer=rings[0],holes=rings.slice(1),b=bounds(outer);
      const h=clamp(number(p.height,1.65),.6,2.5),radius=clamp(number(p.clumpRadius,.6),.2,1.4);
      const maxDistance=clamp(number(p.maxRoadDistance,70),15,70),maximum=Math.round(clamp(number(p.maxClumps,250),0,400));
      stats.tallGrassClumps=stats.tallGrassClumps||0;stats.tallGrassCandidates=stats.tallGrassCandidates||0;
      const available=Math.max(0,Math.min(maximum,800-stats.tallGrassClumps));if(!available)return;
      let spacing=clamp(number(p.clumpSpacing,4),2,8);
      while(Math.ceil((b.maxX-b.minX)/spacing)*Math.ceil((b.maxY-b.minY)/spacing)>12000)spacing*=1.05;
      const choices=[],touches=(q,ring)=>ring.some((a,i)=>nearestOn(a,ring[(i+1)%ring.length],q).distance<=radius+.05);
      for(let x=b.minX+spacing*.5;x<b.maxX;x+=spacing)for(let y=b.minY+spacing*.5;y<b.maxY;y+=spacing){
        const q=point(x+(rng()-.5)*spacing*.65,y+(rng()-.5)*spacing*.65),rank=rng();stats.tallGrassCandidates++;
        if(!inside(q,outer)||touches(q,outer)||holes.some(r=>inside(q,r)||touches(q,r)))continue;
        const road=nearest(q.x,q.y).distance;
        if(road<clearance+radius+.1||road>maxDistance||reservedSurface(q,radius+.1,false,true)||options.excludeTree?.(q.x,q.y,radius+.1))continue;
        choices.push({q,rank});
      }
      // Rank the whole field, rather than truncating a scan at one corner.
      // Shape randomness is independent of placement and all existing trees.
      choices.sort((a,b)=>a.rank-b.rank);
      const color=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value||'')?value:fallback;
      const stem=color(p.stemColor,'#a8915f'),plume=color(p.plumeColor,'#c5b581'),leaf=color(p.leafColor,'#9f9367');
      for(const {q} of choices.slice(0,available)){
        // Atomic clumps: the scenery cap must never leave a floating plume.
        if(faces.length+39>50000){stats.tallGrassLimitReached=true;break;}
        const shape=seeded(id+':'+featureId+':'+q.x.toFixed(6)+','+q.y.toFixed(6)+':reed-shape'),phase=shape()*Math.PI*2,parts=[];
        const add=(vertices,fill,part)=>parts.push({vertices,fill,part});
        for(let stalk=0;stalk<3;stalk++){
          const angle=phase+stalk*Math.PI*2/3+(shape()-.5)*.2,offset=radius*(.12+shape()*.18);
          const x=q.x+Math.cos(angle)*offset,y=q.y+Math.sin(angle)*offset,z=groundHeight(x,y),height=h*(.74+shape()*.26);
          const leanAngle=phase+(shape()-.5)*.8,dx=Math.cos(leanAngle)*radius*.2,dy=Math.sin(leanAngle)*radius*.2;
          const at=t=>point(x+dx*t,y+dy*t,z+height*t),neck=at(.74),middle=at(.87),tip=at(1),stemRadius=clamp(height*.004,.004,.009);
          const bottom=Array.from({length:3},(_,i)=>{const a=angle+i*Math.PI*2/3,px=x+Math.cos(a)*stemRadius,py=y+Math.sin(a)*stemRadius;return point(px,py,groundHeight(px,py));});
          const top=bottom.map(v=>point(neck.x+v.x-x,neck.y+v.y-y,neck.z));
          for(let i=0;i<3;i++)add([bottom[i],bottom[(i+1)%3],top[(i+1)%3],top[i]],tint(stem,.86+i*.08),'stem');
          const plumeRadius=radius*(.105+shape()*.025),ring=Array.from({length:4},(_,i)=>{const a=angle+i*Math.PI/2;return point(middle.x+Math.cos(a)*plumeRadius,middle.y+Math.sin(a)*plumeRadius,middle.z);});
          for(let i=0;i<4;i++){const j=(i+1)%4;add([neck,ring[j],ring[i]],tint(plume,.84+i*.04),'plume');add([ring[i],ring[j],tip],tint(plume,.96+i*.025),'plume');}
          const leafBase=at(.39),leafMid=at(.46),leafTip=at(.43),lx=Math.cos(angle),ly=Math.sin(angle),w=radius*.045;
          leafMid.x+=lx*radius*.30;leafMid.y+=ly*radius*.30;leafTip.x+=lx*radius*.48;leafTip.y+=ly*radius*.48;
          add([leafBase,point(leafMid.x-ly*w,leafMid.y+lx*w,leafMid.z-.025),leafTip],leaf,'leaf');
          add([leafBase,leafTip,point(leafMid.x+ly*w,leafMid.y-lx*w,leafMid.z-.025)],tint(leaf,.88),'leaf');
        }
        for(const f of parts)addFace(f.vertices,f.fill,'tall-grass',featureId,{growthForm:'reed-like',vegetationPart:f.part,geometryApproximation:'three-stalk-reed-like-clump'});
        objects.push({kind:'tall-grass',x:q.x,y:q.y,z:groundHeight(q.x,q.y),height:h,radius,featureId,growthForm:'reed-like',individualPositionEstimated:true,growthFormEstimated:true});
        stats.tallGrassClumps++;
      }
    }
    function lineStations(line,spacing,side=1) {
      const parts=[],nodes=[];let total=0;
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i],length=distance(a,b);if(length<EPS)continue;
        parts.push({a,b,length,start:total});total+=length;
      }
      if(!parts.length)return nodes;
      const count=Math.ceil(total/spacing);let cursor=0;
      for(let i=0;i<=count;i++){
        const s=Math.min(total,i*spacing);while(cursor<parts.length-1&&s>parts[cursor].start+parts[cursor].length)cursor++;
        const part=parts[cursor],t=clamp((s-part.start)/part.length,0,1);
        nodes.push(point(part.a.x+(part.b.x-part.a.x)*t,part.a.y+(part.b.y-part.a.y)*t));
      }
      for(let i=0;i<nodes.length;i++){
        const node=nodes[i],a=nodes[Math.max(0,i-1)],b=nodes[Math.min(nodes.length-1,i+1)],length=distance(a,b)||1;
        node.z=groundHeight(node.x,node.y);node.nx=-(b.y-a.y)/length*side;node.ny=(b.x-a.x)/length*side;
      }
      return nodes;
    }
    function armco(line,p,featureId) {
      const numeric=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
      const height=clamp(numeric(p.height,.8),.8,1.1),rails=Math.round(clamp(numeric(p.rails,1),1,3));
      const spacing=clamp(numeric(p.postSpacing,3),3,6),side=p.side==='left'?-1:1;
      const fill=/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:'#a7b0b2',nodes=lineStations(line,spacing,side);
      const at=(node,offset,z)=>point(node.x+node.nx*offset,node.y+node.ny*offset,node.z+z);
      const add=(vertices,shade,part,extra={})=>addFace(vertices,tint(fill,shade),'guardrail',featureId,{railProfile:'armco',barrierPart:part,...extra});
      const posts=new Set();
      function post(index){
        if(posts.has(index))return;posts.add(index);
        const q=nodes[index],low=[[-.035,-.17],[.035,-.17],[.035,-.07],[-.035,-.07]].map(([u,v])=>{
          const center=at(q,v,0),x=center.x+q.ny*u,y=center.y-q.nx*u;return point(x,y,groundHeight(x,y));
        }),top=low.map(v=>point(v.x,v.y,v.z+height-.03));
        for(let i=0;i<4;i++)add([low[i],low[(i+1)%4],top[(i+1)%4],top[i]],.71+i*.035,'post');
        add(top,.91,'post');
      }
      // Display-only estimated metal profile: two outward ribs and a valley,
      // with real empty space below and between beams. No opaque wall backing.
      const beamHeight=rails===1?.30:rails===2?.24:.20,profile=[[0,0],[.07,.25],[-.025,.5],[.07,.75],[0,1]];
      for(let i=1;i<nodes.length;i++){
        const a=nodes[i-1],b=nodes[i],margin=clearance+.20;
        // The full W profile AND rear posts stay outside every nearby road leg.
        // Unit normals bound corners without unbounded miter extensions.
        if(distance(a,b)<EPS||candidates(bounds([a,b]),margin).some(s=>segmentDistance(a,b,s.a,s.b)<margin))continue;
        post(i-1);post(i);
        for(let rail=0;rail<rails;rail++){
          const bottom=height-beamHeight-rail*(beamHeight+.04);
          for(let j=1;j<profile.length;j++){
            const [offset0,z0]=profile[j-1],[offset1,z1]=profile[j];
            add([at(a,offset0,bottom+z0*beamHeight),at(b,offset0,bottom+z0*beamHeight),at(b,offset1,bottom+z1*beamHeight),at(a,offset1,bottom+z1*beamHeight)],j%2?.92:1.08,'beam',{railIndex:rail});
          }
        }
      }
    }
    function wallAdvertisement(p,material) {
      if(p.advertisement===undefined)return null;
      const state=stats.advertisements||(stats.advertisements={requested:0,walls:0,repeatAttempts:0,repeats:0,faces:0,rejectedUnsourced:0,rejectedInvalid:0,rejectedClearance:0,truncatedRepeats:0,font:'generic-5x7',wordmarkApproximation:true});
      state.requested++;
      const hasText=v=>typeof v==='string'&&v.trim().length>0;
      if(!hasText(p.sourceId)||!(hasText(p.evidence)||Array.isArray(p.evidence)&&p.evidence.some(hasText))){state.rejectedUnsourced++;return null;}
      const a=p.advertisement,repeatLength=a?.repeatLength??12;
      if(!a||Array.isArray(a)||typeof a.text!=='string'||!(/^[A-Za-z0-9 .]+$/).test(a.text)||!(/[A-Za-z0-9]/).test(a.text)||a.text.trim().length>24||
        !(/^#[0-9a-f]{6}$/i).test(a.color||'')||(a.side!==1&&a.side!==-1)||!Number.isFinite(repeatLength)||repeatLength<2||repeatLength>80||['tire-stack','pvc-corrugated'].includes(material)){
        state.rejectedInvalid++;return null;
      }
      const text=a.text.trim().toUpperCase(),runs=[];
      for(let index=0;index<text.length;index++)for(let row=0;row<7;row++){
        const bits=WALL_FONT[text[index]][row];let column=0;
        while(column<5){if(bits[column]!=='1'){column++;continue;}const start=column;while(column<5&&bits[column]==='1')column++;
          runs.push({index,row,from:index*6+start,to:index*6+column});}
      }
      return{text,runs,color:a.color,side:a.side,repeatLength,columns:text.length*6-1,state};
    }
    function advertiseWall(segments,total,height,p,featureId,ad) {
      if(!ad||!segments.length||total<EPS)return;
      const state=ad.state,count=Math.ceil(total/ad.repeatLength),firstRepeat=state.repeats;
      function firstSegment(s){let lo=0,hi=segments.length;while(lo<hi){const mid=(lo+hi)>>1;if(segments[mid].to<=s+EPS)lo=mid+1;else hi=mid;}return lo;}
      for(let repeat=0;repeat<count;repeat++){
        if(state.repeatAttempts>=128){state.truncatedRepeats+=count-repeat;break;}state.repeatAttempts++;
        const start=repeat*ad.repeatLength,length=Math.min(ad.repeatLength,total-start);if(length<.5)continue;
        const cell=Math.min(height*.65/7,length*.82/ad.columns),textWidth=cell*ad.columns,center=start+length/2,from=center-textWidth/2,to=center+textWidth/2;
        let covered=from;
        for(let i=firstSegment(from);i<segments.length&&covered<to-EPS;i++){
          const s=segments[i];if(s.from>covered+EPS)break;covered=Math.min(to,s.to);
        }
        if(covered<to-EPS){state.rejectedClearance++;continue;}
        const local=[],textTop=height/2+cell*3.5;
        for(const run of ad.runs){
          // The renderer uses +Y south: from +normal, screen-right advances
          // with chainage; from -normal it advances against it. This controls
          // the bitmap, independently of the outward-facing polygon winding.
          const a=ad.side===-1?to-run.to*cell:from+run.from*cell,b=ad.side===-1?to-run.from*cell:from+run.to*cell;
          const high=textTop-run.row*cell,low=high-cell;
          for(let i=firstSegment(a);i<segments.length&&segments[i].from<b-EPS;i++){
            const s=segments[i],left=Math.max(a,s.from),right=Math.min(b,s.to);if(right-left<EPS)continue;
            const pointAt=(chainage,z)=>{const u=(chainage-s.from)/(s.to-s.from);return point(s.a.x+(s.b.x-s.a.x)*u+s.nx*.01,s.a.y+(s.b.y-s.a.y)*u+s.ny*.01,s.a.z+(s.b.z-s.a.z)*u+z);};
            let vertices=[pointAt(left,low),pointAt(right,low),pointAt(right,high),pointAt(left,high)];if(ad.side===1)vertices=vertices.reverse();
            local.push({vertices,sectionIndex:s.index,characterIndex:run.index,glyphRow:run.row});
          }
        }
        // Commit complete repeated labels only; a cap must not publish a
        // partial word. The scene-wide non-material cap remains authoritative.
        if(state.faces+local.length>12000||faces.length+local.length>50000){state.truncatedRepeats+=count-repeat;break;}
        for(const f of local)addFace(f.vertices,ad.color,'wall-advertisement',featureId,{barrierPart:'lettering',sourceId:p.sourceId,advertisementText:ad.text,
          advertisementSide:ad.side,wordmarkApproximation:true,font:'generic-5x7',repeatIndex:repeat,sectionIndex:f.sectionIndex,characterIndex:f.characterIndex,glyphRow:f.glyphRow});
        state.repeats++;state.faces+=local.length;
      }
      if(state.repeats>firstRepeat)state.walls++;
    }
    function safetyWall(line,p,featureId) {
      const numeric=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
      const height=clamp(numeric(p.height,1),.3,2),width=clamp(numeric(p.width,.45),.2,1.5);
      const spacing=clamp(numeric(p.sectionLength,5),2,12);
      const valid=color=>/^#[0-9a-f]{6}$/i.test(color||'');
      const material=typeof p.material==='string'&&p.material.trim()?p.material:'concrete';
      const advertisement=wallAdvertisement(p,material),advertisingSegments=[];
      const colors=valid(p.color)?[p.color]:(Array.isArray(p.colors)?p.colors:[]).filter(valid);
      if(!colors.length)colors.push(...(material==='tire-stack'?['#343736']:material==='pvc-corrugated'?['#e3e3db']:['#3f80a7','#e5e8dc']));
      if(material==='tire-stack'){
        // Estimated low-poly tire envelopes, not individual scanned tires.
        // Short observed impact zones use 33 faces/stack and at most 512 stacks.
        const diameter=clamp(numeric(p.diameter,.8),.6,.8),radius=diameter*.5,nodes=lineStations(line,diameter);
        for(let i=1;i<nodes.length&&i<=512;i++){
          const a=nodes[i-1],b=nodes[i],x=(a.x+b.x)/2,y=(a.y+b.y)/2;
          if(nearest(x,y).distance<clearance+radius+.01)continue;
          const z=groundHeight(x,y),phase=Math.atan2(b.y-a.y,b.x-a.x),fill=colors[Math.floor((i-.5)*diameter/spacing)%colors.length];
          const ring=(r,height,ground=false)=>Array.from({length:6},(_,j)=>{
            const angle=phase+j*Math.PI/3,px=x+Math.cos(angle)*r,py=y+Math.sin(angle)*r;
            return point(px,py,ground?groundHeight(px,py):z+height);
          });
          const add=(vertices,color,part,layer)=>addFace(vertices,color,'safety-wall',featureId,{barrierMaterial:material,
            geometryApproximation:'three-layer-hexagonal-tires',barrierPart:part,stackIndex:i-1,layerIndex:layer});
          for(let layer=0;layer<3;layer++){
            const bottom=ring(radius*.94,height*layer/3,layer===0),top=ring(radius,height*(layer+1)/3);
            for(let j=0;j<6;j++)add([bottom[j],bottom[(j+1)%6],top[(j+1)%6],top[j]],tint(fill,.80+j*.035+layer*.025),'tire-side',layer);
            if(layer<2)add(top,tint(fill,.68),'tire-seam',layer);
            else{
              const inner=ring(radius*.55,height),recess=ring(radius*.55,height-.10);
              for(let j=0;j<6;j++){
                const k=(j+1)%6;
                add([top[j],top[k],inner[k],inner[j]],'#3b403e','tire-rim',layer);
                add([inner[j],inner[k],recess[k],recess[j]],'#252a28','tire-cavity',layer);
              }
              add(recess,'#171c1a','tire-cavity',layer);
            }
          }
        }
        return;
      }
      const nodes=lineStations(line,spacing),ribDepth=material==='pvc-corrugated'?.035:0;
      const striped=p.hazardStripes===true&&!ribDepth,stripeWidth=clamp(numeric(p.hazardStripeWidth,1),.5,2);
      const total=striped||advertisement?line.slice(1).reduce((sum,q,i)=>sum+distance(line[i],q),0):0;
      const edge=(q,side)=>{const x=q.x+q.nx*width*.5*side,y=q.y+q.ny*width*.5*side;return point(x,y,groundHeight(x,y));};
      function stripedSide(a,b,start,end,extra){
        // Clip the vertical side itself into diagonal bands: no coplanar decals
        // and no new elevation. The same arc-length phase continues at joints.
        const value=q=>start+(end-start)*q.u+height*q.v;
        const clip=(poly,limit,above)=>{
          const out=[];for(let i=0;i<poly.length;i++){
            const a=poly[i],b=poly[(i+1)%poly.length],av=value(a)-limit,bv=value(b)-limit,ain=above?av>=0:av<=0,bin=above?bv>=0:bv<=0;
            if(ain)out.push(a);if(ain!==bin){const t=av/(av-bv);out.push({u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t});}
          }return out.filter((q,i)=>{const a=out[(i+out.length-1)%out.length];return Math.hypot(q.u-a.u,q.v-a.v)>1e-10;});
        };
        const lo=Math.floor(Math.min(start,end)/stripeWidth),hi=Math.ceil((Math.max(start,end)+height)/stripeWidth);
        for(let band=lo;band<hi;band++){
          const poly=clip(clip([{u:0,v:0},{u:1,v:0},{u:1,v:1},{u:0,v:1}],band*stripeWidth,true),(band+1)*stripeWidth,false);
          const area=Math.abs(poly.reduce((sum,q,i)=>{const r=poly[(i+1)%poly.length];return sum+q.u*r.v-q.v*r.u;},0))/2;if(area<1e-10)continue;
          addFace(poly.map(q=>point(a.x+(b.x-a.x)*q.u,a.y+(b.y-a.y)*q.u,a.z+(b.z-a.z)*q.u+height*q.v)),band%2?'#2d3030':'#d8b337','safety-wall',featureId,{...extra,barrierPart:'hazard-stripe',stripeIndex:band});
        }
      }
      for(let i=1;i<nodes.length;i++){
        const a=nodes[i-1],b=nodes[i],margin=clearance+width*.5+ribDepth+.01;
        if(distance(a,b)<EPS||candidates(bounds([a,b]),margin).some(s=>segmentDistance(a,b,s.a,s.b)<margin))continue;
        const low=[edge(a,1),edge(b,1),edge(b,-1),edge(a,-1)],top=low.map(q=>point(q.x,q.y,q.z+height));
        if(advertisement){
          const A=advertisement.side===1?low[0]:low[3],B=advertisement.side===1?low[1]:low[2],d=distance(A,B);
          if(d>EPS)advertisingSegments.push({a:A,b:B,from:(i-1)*spacing,to:Math.min(total,i*spacing),nx:-(B.y-A.y)/d*advertisement.side,ny:(B.x-A.x)/d*advertisement.side,index:i-1});
        }
        const fill=colors[(i-1)%colors.length],extra={barrierMaterial:material,geometryApproximation:ribDepth?'closed-pvc-corrugated-envelope':'solid-barrier-envelope',sectionIndex:i-1};
        for(let j=0;j<4;j++){
          if(striped&&(j===0||j===2)){
            const start=(i-1)*spacing,end=Math.min(total,i*spacing);
            stripedSide(low[j],low[(j+1)%4],j===0?start:end,j===0?end:start,extra);
          }else addFace([low[j],low[(j+1)%4],top[(j+1)%4],top[j]],fill,'safety-wall',featureId,extra);
        }
        addFace(top,tint(fill,1.06),'safety-wall',featureId,extra);
        if(ribDepth)for(const side of [-1,1])for(const level of [.22,.52,.82]){
          const section=q=>{const base=edge(q,side);return [point(base.x,base.y,base.z+height*(level-.075)),point(base.x+q.nx*side*ribDepth,base.y+q.ny*side*ribDepth,base.z+height*level),point(base.x,base.y,base.z+height*(level+.075))];};
          const u=section(a),v=section(b),detail={...extra,barrierPart:'corrugation',corrugationLevel:level};
          addFace([u[0],v[0],v[1],u[1]],tint(fill,.92),'safety-wall',featureId,detail);
          addFace([u[1],v[1],v[2],u[2]],tint(fill,1.04),'safety-wall',featureId,detail);
          addFace(u,fill,'safety-wall',featureId,detail);addFace(v.slice().reverse(),fill,'safety-wall',featureId,detail);
        }
      }
      advertiseWall(advertisingSegments,total,height,p,featureId,advertisement);
    }
    function catchFence(line,p,featureId) {
      const number=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
      const height=clamp(number(p.height,3.5),1,6),spacing=clamp(number(p.postSpacing,6),4,12),lean=clamp(number(p.lean,.45),0,1.2);
      const fill=/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:'#74818a',side=p.side==='left'?-1:1,postWidth=.07;
      const nodes=[],parts=[];let total=0;
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i],length=distance(a,b);if(length<EPS)continue;
        parts.push({a,b,length,start:total});total+=length;
      }
      if(!parts.length)return;
      // A dense source polyline must not turn every map vertex into a post.
      // Resample by physical distance; each resulting bay is still road-checked.
      const count=Math.ceil(total/spacing);let cursor=0;
      for(let i=0;i<=count;i++){
        const s=total*i/count;while(cursor<parts.length-1&&s>parts[cursor].start+parts[cursor].length)cursor++;
        const part=parts[cursor],t=clamp((s-part.start)/part.length,0,1);
        nodes.push(point(part.a.x+(part.b.x-part.a.x)*t,part.a.y+(part.b.y-part.a.y)*t));
      }
      for(let i=0;i<nodes.length;i++){
        const node=nodes[i],a=nodes[Math.max(0,i-1)],b=nodes[Math.min(nodes.length-1,i+1)],length=distance(a,b)||1;
        node.z=groundHeight(node.x,node.y);node.nx=-(b.y-a.y)/length*side;node.ny=(b.x-a.x)/length*side;
      }
      const at=(node,z)=>{const offset=lean*clamp((z/height-.8)/.2,0,1);return point(node.x+node.nx*offset,node.y+node.ny*offset,node.z+z);};
      function rod(a,b,width,part,solid=false){
        const delta=[b.x-a.x,b.y-a.y,b.z-a.z],length=Math.hypot(...delta);if(length<EPS)return;
        const d=delta.map(v=>v/length),axis=Math.abs(d[2])>.9?[1,0,0]:[0,0,1];
        const u=[d[1]*axis[2]-d[2]*axis[1],d[2]*axis[0]-d[0]*axis[2],d[0]*axis[1]-d[1]*axis[0]],norm=Math.hypot(...u);
        for(let i=0;i<3;i++)u[i]*=width/(2*norm);
        const v=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];
        const shift=(q,s,t)=>point(q.x+u[0]*s+v[0]*t,q.y+u[1]*s+v[1]*t,q.z+u[2]*s+v[2]*t);
        const add=vertices=>addFace(vertices,fill,'catch-fence',featureId,{fencePart:part});
        if(solid){
          const corners=[[1,1],[-1,1],[-1,-1],[1,-1]],low=corners.map(([s,t])=>shift(a,s,t)),high=corners.map(([s,t])=>shift(b,s,t));
          if(suppliedGround&&part==='post')for(const q of low)q.z=groundHeight(q.x,q.y);
          for(let i=0;i<4;i++)add([low[i],low[(i+1)%4],high[(i+1)%4],high[i]]);
          add(low);add(high);
        }else{
          // Crossed thin strips remain visible from either side without making
          // an opaque fence sheet. Empty cells remain actual geometry gaps.
          add([shift(a,1,0),shift(b,1,0),shift(b,-1,0),shift(a,-1,0)]);
          add([shift(a,0,1),shift(b,0,1),shift(b,0,-1),shift(a,0,-1)]);
        }
      }
      const posts=new Set(),post=i=>{if(posts.has(i))return;posts.add(i);const node=nodes[i],elbow=at(node,height*(lean ? .8 : 1));rod(at(node,0),elbow,postWidth,'post',true);if(lean)rod(elbow,at(node,height),postWidth,'arm',true);};
      for(let i=1;i<nodes.length;i++){
        const a=nodes[i-1],b=nodes[i],margin=clearance+lean+postWidth;
        // Check every nearby road leg, including the leaning arm's footprint.
        if(candidates(bounds([a,b]),margin).some(s=>segmentDistance(a,b,s.a,s.b)<margin))continue;
        post(i-1);post(i);
        for(const level of [.12,.30,.48,.66,.8,1])rod(at(a,height*level),at(b,height*level),.012,'wire');
        rod(at(a,height*.12),at(b,height*.8),.009,'mesh');rod(at(a,height*.8),at(b,height*.12),.009,'mesh');
      }
    }
    // A full lap has roughly forty kilometres of mapped Armco. Each sheet
    // uses the renderer's height-relative metal ribs and cutouts.
    // Existing short, detailed Armco installations on other circuits stay as-is.
    if (data.guardrails && options.guardrailGeometry !== false) {
      const rails = { ways:new Set(), panels:0, lengthM:0 };
      const grades=data.railGrades, starts=new Map();let chain=0;
      for(const seg of segments){starts.set(seg,chain);chain+=distance(seg.a,seg.b);}
      function groundPoint(x,y,line){
        let best=null,station=0;
        for(const seg of candidates({minX:x,minY:y,maxX:x,maxY:y},32)){
          const q=nearestOn(seg.a,seg.b,{x,y});
          if(!best||q.distance<best.distance){best=q;station=starts.get(seg)+distance(seg.a,q);}
        }
        const soil=groundHeight(x,y);
        if(!grades||!best)return {...point(x,y,soil),soil};
        const pos=station/grades.spacingM,ii=Math.floor(pos),u=pos-ii,h=grades[line.side],n=h.length;
        const z=best.z+.01*(h[ii%n]*(1-u)+h[(ii+1)%n]*u);
        return {...point(x,y,z),soil,road:best,s:station,bridge:grades.bridges?.some(([lo,hi])=>station>=lo&&station<=hi)};
      }
      function emitRail(a,b,featureId,line,depth=0) {
        const length=distance(a,b);
        if(length<.02)return;
        const margin=clearance+.10,mid=groundPoint((a.x+b.x)*.5,(a.y+b.y)*.5,line);
        const blocked=candidates(bounds([a,b]),margin).some(s=>segmentDistance(a,b,s.a,s.b)<margin);
        // A sphere enclosing the segment conservatively tests pit/apron and
        // tourist merge footprints. Split only near those exclusions.
        const reserved=options.excludeTree?.(mid.x,mid.y,length*.5+.12);
        if((blocked||reserved)&&length<=2.5)return;
        if(depth<10&&(length>26 || blocked || reserved ||
          length>4 && (Math.abs(mid.z-(a.z+b.z)*.5)>.09||a.bridge!==b.bridge))) {
          emitRail(a,mid,featureId,line,depth+1);emitRail(mid,b,featureId,line,depth+1);return;
        }
        if(blocked||reserved)return;
        const padded=line.finish==='padded',lo=padded?.025:0,hi=padded?.98:.84;
        addFace([point(a.x,a.y,a.z+lo),point(b.x,b.y,b.z+lo),
          point(b.x,b.y,b.z+hi),point(a.x,a.y,a.z+hi)],line.color||'#abb8bf','guardrail',featureId,
          {railProfile:'ribbon',railFinish:padded?'padded':'folded',barrierPart:'beam'});
        // Fixed bridge abutments refer to the carried road. Give its barriers
        // an actual deck edge over the void. Elsewhere a graded grass shoulder
        // seats the feet where the coarse ground falls below the installation.
        if(a.road&&b.road&&(mid.bridge||Math.max(a.z-a.soil,b.z-b.soil,mid.z-mid.soil)>.13)){
          function footing(q){
            const d=q.road.distance,dx=(q.x-q.road.x)/d,dy=(q.y-q.road.y)/d;
            const radius=Math.min(d-.02,track.width*.5+Math.min(1.1,track.width*.065)+.025);
            const outer=point(q.x+.16*dx,q.y+.16*dy,q.z-.025);
            const inner=point(q.road.x+dx*radius,q.road.y+dy*radius,q.road.z-.055);
            const toeX=q.x+.90*dx,toeY=q.y+.90*dy;
            const toe=mid.bridge?point(outer.x,outer.y,outer.z-.48):point(toeX,toeY,Math.min(outer.z-.015,groundHeight(toeX,toeY)-.035));
            return {inner,outer,toe};
          }
          const a0=footing(a),b0=footing(b);
          addFace([a0.inner,b0.inner,b0.outer,a0.outer],mid.bridge?'#918c7e':'#829569','rail-footing',featureId,{footing:mid.bridge?'deck':'verge'});
          addFace([a0.outer,b0.outer,b0.toe,a0.toe],mid.bridge?'#787a74':'#829569','rail-footing',featureId,{footing:mid.bridge?'deck-edge':'verge-slope'});
        }
        rails.panels++;rails.lengthM+=length;
      }
      for(const line of data.guardrails) {
        const id='rail-'+line.way+'-'+line.part,linePoints=line.coordinates.map(project).map(q=>groundPoint(q.x,q.y,line));
        const before=rails.panels;
        for(let i=1;i<linePoints.length;i++)emitRail(linePoints[i-1],linePoints[i],id,line);
        if(rails.panels>before)rails.ways.add(line.way);
      }
      stats.mappedGuardrails={ways:rails.ways.size,panels:rails.panels,lengthM:rails.lengthM};
    }
    let featureOrder=0;
    for(const feature of data.features||[]) {
      const order=featureOrder++;
      const p=feature.properties||{},g=feature.geometry,featureId=feature.id||'feature-'+stats.features;
      if(!g||!p.sourceId||!p.kind){stats.rejected++;continue;}stats.features++;
      const rng=seeded(id+':'+featureId),kind=p.kind;
      if(g.type==='Point'&&kind==='tree'){tree(project(g.coordinates),p,featureId,rng);continue;}
      if(g.type==='Polygon'&&kind==='vegetation-exclusion')continue;
      if(g.type==='Polygon'&&kind==='tall-grass'){
        if(p.growthForm!=='reed-like'||typeof p.evidence!=='string'||!p.evidence.trim()){stats.features--;stats.rejected++;continue;}
        tallGrass(g.coordinates.map(r=>r.map(project)),p,featureId,rng);continue;
      }
      // A cited grass reserve can use the matching base ground material. Its
      // footprint still excludes trees, without a redundant intersecting sheet.
      if(g.type==='Polygon'&&kind==='grass'&&p.baseMaterial===true)continue;
      if(g.type==='Polygon'&&Object.hasOwn(COLORS,kind)) {
        const rings=g.coordinates.map(r=>r.map(project)),outer=rings[0],holes=rings.slice(1),b=bounds(outer);
        // These opt-in XY masks are painted onto the existing terrain, whose
        // road cutouts and triangle planes already provide the exact clipping.
        // Refining them against the road first creates redundant internal cuts.
        // Holes, forests and unavailable painters retain the legacy path.
        if(p.terrainPaintOnly===true&&p.drapeOnTerrain===true&&kind!=='forest'&&!holes.length&&typeof root.CircuitTerrain?.paintSurface==='function'){
          const fill=tint(/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:COLORS[kind],1);
          for(const vertices of triangulate(outer))paintMasks.push({order,face:{vertices,fill,kind,featureId,priority:-2,terrainDrape:true}});
          continue;
        }
        const surfaceClearance=p.drapeOnTerrain&&p.edgeContact?track.width*.5+Math.min(1.1,track.width*.065)+.01:clearance;
        function renderTriangle(t,depth=0) {
          const edges=[distance(t[0],t[1]),distance(t[1],t[2]),distance(t[2],t[0])],long=Math.max(...edges),center=point((t[0].x+t[1].x+t[2].x)/3,(t[0].y+t[1].y+t[2].y)/3),clear=clearTriangle(t,surfaceClearance);
          const holeHit=holes.some(r=>t.some(q=>inside(q,r))||r.some(q=>inTriangle(q,...t))||t.some((a,i)=>r.some((c,j)=>intersects(a,t[(i+1)%3],c,r[(j+1)%r.length]))));
          if((!clear||holeHit||long>(kind==='forest'?42:25))&&long>2&&depth<18){const i=edges.indexOf(long),a=t[i],b=t[(i+1)%3],c=t[(i+2)%3],m=point((a.x+b.x)/2,(a.y+b.y)/2);renderTriangle([a,m,c],depth+1);renderTriangle([m,b,c],depth+1);return;}
          if(!clear||holeHit||Math.abs(cross(...t))<.04)return;
          const color=/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:COLORS[kind];
          // A forest or meadow is one material, not a visible patchwork of
          // triangulation cells. Keep tiny variation only for loose gravel.
          const grain=kind==='painted-runoff'?1:.965+rng()*.07;
          terrain.push({vertices:t,fill:tint(color,kind==='gravel'?grain:1),kind,featureId,priority:-2,[PAINT_ORDER]:order});
        }
        if(!(kind==='forest'&&p.baseMaterial===true))for(const t of triangulate(outer))renderTriangle(t);
        if(kind==='forest'&&p.trees!==false&&!data.forestMesh) {
          const spacing=clamp(p.treeSpacing||19,12,35);let count=0;
          for(let x=b.minX+spacing*.5;x<b.maxX&&count<650;x+=spacing)for(let y=b.minY+spacing*.5;y<b.maxY&&count<650;y+=spacing){const q=point(x+(rng()-.5)*spacing*.65,y+(rng()-.5)*spacing*.65);if(inside(q,outer)&&!holes.some(r=>inside(q,r))){tree(q,p,featureId,rng);count++;}}
        }
      } else if(g.type==='LineString'&&kind==='catch-fence') {
        catchFence(g.coordinates.map(project),p,featureId);
      } else if(g.type==='LineString'&&kind==='guardrail'&&p.profile==='armco') {
        // The source collection retains the original eight survey samples.
        // The full OSM set above includes those same ways at their real extent.
        if(!data.guardrails)armco(g.coordinates.map(project),p,featureId);
      } else if(g.type==='LineString'&&kind==='safety-wall') {
        safetyWall(g.coordinates.map(project),p,featureId);
      } else if(g.type==='LineString'&&['retaining-wall','guardrail'].includes(kind)) {
        const line=g.coordinates.map(project),height=clamp(p.height||(kind==='guardrail'?.8:2.1),.3,8),width=kind==='guardrail'?.18:.55;
        for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],length=distance(a,b),n=Math.ceil(length/9);if(length<EPS)continue;for(let j=0;j<n;j++){const u=point(a.x+(b.x-a.x)*j/n,a.y+(b.y-a.y)*j/n),v=point(a.x+(b.x-a.x)*(j+1)/n,a.y+(b.y-a.y)*(j+1)/n);if(candidates(bounds([u,v]),clearance+width).some(s=>segmentDistance(u,v,s.a,s.b)<clearance+width))continue;const nx=-(b.y-a.y)/length*width*.5,ny=(b.x-a.x)/length*width*.5;
          const base=(q,side)=>{const x=q.x+nx*side,y=q.y+ny*side;return point(x,y,suppliedGround?groundHeight(x,y):groundHeight(q.x,q.y));};
          const verts=[base(u,1),base(v,1),base(v,-1),base(u,-1)],top=verts.map(q=>point(q.x,q.y,q.z+height));for(let k=0;k<4;k++)addFace([verts[k],verts[(k+1)%4],top[(k+1)%4],top[k]],kind==='guardrail'?'#9caaa9':k%2?'#77796c':'#939285',kind,featureId);addFace(top,kind==='guardrail'?'#b4c0bd':'#aba99b',kind,featureId);}}
      }
    }
    if(options.backgroundVegetation!==false){
      const requested=Number.isFinite(options.backgroundTreeLimit)?options.backgroundTreeLimit:Number.isFinite(data.metadata?.backgroundTreeLimit)?data.metadata.backgroundTreeLimit:400;
      const length=track.centerlineLength||segments.reduce((s,q)=>s+distance(q.a,q.b),0),budget=Math.floor(clamp(Math.min(requested,Math.max(260,length/10)),0,400));
      const rng=seeded(id+':illustrative-background-v1'),treeGrid=new Map(),TREE_CELL=16;
      function indexTree(o){const k=key(Math.floor(o.x/TREE_CELL),Math.floor(o.y/TREE_CELL));if(!treeGrid.has(k))treeGrid.set(k,[]);treeGrid.get(k).push(o);}
      objects.forEach(indexTree);
      function occupied(p,r){const reach=r+8;for(let x=Math.floor((p.x-reach)/TREE_CELL);x<=Math.floor((p.x+reach)/TREE_CELL);x++)for(let y=Math.floor((p.y-reach)/TREE_CELL);y<=Math.floor((p.y+reach)/TREE_CELL);y++)for(const o of treeGrid.get(key(x,y))||[])if(Math.hypot(p.x-o.x,p.y-o.y)<r+o.radius+2)return true;return false;}
      // Seed small elliptical clusters beside random road locations. Every
      // candidate is checked against ALL road legs, not only its seed segment.
      // Fixed attempt/geometry caps also bound work on densely reserved venues.
      for(let cluster=0;cluster<budget*3&&stats.backgroundTrees<budget;cluster++){
        const s=segments[Math.floor(rng()*segments.length)],d=distance(s.a,s.b);if(d<EPS)continue;
        const t=rng(),side=rng()<.5?-1:1,offset=60+rng()*90;
        const center=point(s.a.x+(s.b.x-s.a.x)*t+(s.b.y-s.a.y)/d*offset*side,s.a.y+(s.b.y-s.a.y)*t-(s.b.x-s.a.x)/d*offset*side);
        const rotation=rng()*Math.PI*2,major=14+rng()*20,minor=8+rng()*12,count=5+Math.floor(rng()*8);
        for(let j=0;j<count&&stats.backgroundTrees<budget;j++){
          stats.backgroundPlacementCandidates++;
          const a=rng()*Math.PI*2,rad=Math.sqrt(rng()),u=Math.cos(a)*major*rad,v=Math.sin(a)*minor*rad;
          const p=point(center.x+u*Math.cos(rotation)-v*Math.sin(rotation),center.y+u*Math.sin(rotation)+v*Math.cos(rotation));
          const r=1.9+rng()*2.2,road=nearest(p.x,p.y).distance;
          if(road<45+r||road>180-r||occupied(p,r)||reservedSurface(p,r+1,true)||options.excludeTree?.(p.x,p.y,r+1))continue;
          const spreading=rng()<.42,properties={illustrativeVegetation:true,height:(spreading?5.5:7)+rng()*6,crownRadius:r,crownShape:spreading?'spreading':'rounded',crownColor:['#607b49','#536e44','#6e8350','#587547'][Math.floor(rng()*4)],growthForms:options.backgroundGrowthForms??data.metadata?.backgroundGrowthForms};
          if(tree(p,properties,'illustrative-background-'+id+'-'+cluster,rng))indexTree(objects.at(-1));
        }
      }
    }
    if(data.tracksideFences){
      const visibleWays=new Set();let panels=0,total=0;
      for(const f of data.tracksideFences){
        const line=f.coords.map(project);let chain=0;
        for(let i=1;i<line.length;i++){
          const a=line[i-1],b=line[i],len=distance(a,b);
          if(len<.01)continue;
          const n=Math.ceil(len/9),h=clamp(f.height,1.4,4);
          for(let j=0;j<n;j++){
            const at=k=>point(a.x+(b.x-a.x)*k/n,a.y+(b.y-a.y)*k/n);
            const u=at(j),v=at(j+1);
            if(candidates(bounds([u,v]),clearance+.35).some(s=>segmentDistance(u,v,s.a,s.b)<clearance+.35))continue;
            u.z=groundHeight(u.x,u.y)-.08;v.z=groundHeight(v.x,v.y)-.08;
            addFace([u,v,point(v.x,v.y,v.z+h),point(u.x,u.y,u.z+h)],'#6c7876','catch-fence',f.id,
              {fencePart:'mesh',wireMesh:true,wireOrigin:chain+j*len/n,detail:1});
            visibleWays.add(f.way);panels++;total+=len/n;
          }
          chain+=len;
        }
      }
      stats.tracksideFences={ways:visibleWays.size,panels,lengthM:total};
    }
    if(data.forestMesh && options.forestGeometry!==false) {
      const mesh=data.forestMesh, id='mapped-woodland-'+track.id;
      const rng=seeded(id), start=faces.length;
      const heights=[], crown=mesh.vertices.map(([x,y])=>{
        const z=groundHeight(x,y);
        // Tall stands vary over tens of metres. Adjacent triangles and walls
        // share the same vertex including its crown height on sloping ground.
        const h=16.5+2.7*Math.sin(x*.036+y*.022)+1.8*Math.sin(y*.071-x*.015)+rng()*3.8;
        heights.push(z);return point(x,y,z+h*.32);
      });
      for(let i=0;i<mesh.triangles.length;i+=3){
        const a=crown[mesh.triangles[i]],b=crown[mesh.triangles[i+1]],c=crown[mesh.triangles[i+2]];
        const x=(a.x+b.x+c.x)/3,y=(a.y+b.y+c.y)/3;
        addFace([a,b,c],tint('#446643',.97+.05*Math.sin(x*.021+y*.017)+.025*Math.sin(y*.09)),'forest-canopy',id);
      }
      for(let i=0;i<mesh.boundary.length;i+=2){
        const u=mesh.boundary[i],v=mesh.boundary[i+1],a=crown[u],b=crown[v];
        // Sink the skirt below intermediate ground samples to cover convex
        // terrain between stations. The taller cutout fringe hides the roof.
        const mid=groundHeight((a.x+b.x)/2,(a.y+b.y)/2);
        const sink=1.2+Math.max(0,(heights[u]+heights[v])/2-mid);
        const baseA=point(a.x,a.y,heights[u]-sink),baseB=point(b.x,b.y,heights[v]-sink);
        const h=15+.9*Math.sin(a.x*.031)+1.8*Math.sin(a.y*.021);
        addFace([baseA,baseB,point(b.x,b.y,baseB.z+h+sink),point(a.x,a.y,baseA.z+h+sink)],
          tint('#476744',.98+.09*Math.sin(a.x*.035+a.y*.023)),'forest-edge',id,{foliage:7});
      }
      function standTree(x,y,roadside=false,low=false,maxRadius=Infinity,bankHeight=0){
        const phase=rng()*Math.PI*2,r=bankHeight?maxRadius:Math.min(maxRadius,low?2.8+rng()*1.3:3.7+rng()*1.8),
          h=bankHeight||(low?3.5+2*rng():roadside?9+5*rng():11+9*rng());
        if(options.excludeTree?.(x,y,r+1))return;
        const z=groundHeight(x,y),color=['#516a43','#60764a','#435e3b','#657546','#50683e'][Math.floor(rng()*5)];
        // Two fixed crossed sheets, with depth-tested foliage and trunk
        // silhouettes in the shared atlas, use four triangles per tree.
        const slot=!roadside&&rng()<.25?1:0;
        for(let i=0;i<2;i++){
          const dx=Math.cos(phase+i*Math.PI/2)*r,dy=Math.sin(phase+i*Math.PI/2)*r;
          const a=point(x-dx,y-dy,z-.18),b=point(x+dx,y+dy,z-.18);
          addFace([a,b,point(b.x,b.y,z+h),point(a.x,a.y,z+h)],bankHeight?tint(color,.68):color,'tree',id,{foliage:6,atlasSlot:slot});
        }
        const o={kind:'tree',x,y,z,height:h,radius:r,featureId:id,individualPositionEstimated:true,illustrativeVegetation:false,...(roadside?{sourceId:mesh.rowSurvey.sourceId}: {}),...(bankHeight?{section:'exmuhle-bank'}:{})};
        objects.push(o);groupsMap.get(key(Math.floor(x/CELL),Math.floor(y/CELL)))?.objects.push(o);
        stats.trees++;stats.sourceTrees++;
      }
      for(const [x,y] of mesh.trees)standTree(x,y);
      for(const [x,y,low,room] of mesh.roadsideRow||[])standTree(x,y,true,low,room);
      for(const [x,y,r,h] of mesh.exmuhleBank||[])standTree(x,y,true,false,r,h);
      stats.forestMesh={roofTriangles:mesh.triangles.length/3,edgePanels:mesh.boundary.length/2,faces:faces.length-start};
    }
    const conforming=conformTerrain(terrain,groundHeight);
    stats.terrain={sourceTriangles:conforming.sourceTriangles,conformingTriangles:conforming.faces.length,insertedBoundaryVertices:conforming.insertedBoundaryVertices,sharedVertices:conforming.sharedVertices};
    const orderedOverlays=[];
    for(const f of conforming.faces){
      addFace(f.vertices,f.fill,f.kind,f.featureId,{priority:f.priority});
      if(paintMasks.length&&faces.at(-1).terrainDrape)orderedOverlays.push({order:f[PAINT_ORDER],face:faces.at(-1)});
    }
    const terrainOverlays=paintMasks.length?[...orderedOverlays,...paintMasks].sort((a,b)=>a.order-b.order).map(item=>item.face):faces.filter(f=>f.terrainDrape);
    if(paintMasks.length)stats.terrainPaintMasks=paintMasks.length;
    const groups=[...groupsMap.values()];for(const g of groups){g.center=point((g.bounds.minX+g.bounds.maxX)/2,(g.bounds.minY+g.bounds.maxY)/2);g.radius=Math.hypot(g.bounds.maxX-g.bounds.minX,g.bounds.maxY-g.bounds.minY)/2;}
    stats.faces=faces.length;
    const worldBounds=faces.length?bounds(faces.flatMap(f=>f.vertices)):{...track.bounds};
    function query(x,y,radius=320) { if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius)||radius<0)return [];return groups.filter(g=>Math.hypot(Math.max(g.bounds.minX-x,0,x-g.bounds.maxX),Math.max(g.bounds.minY-y,0,y-g.bounds.maxY))<=radius); }
    return {id,groups,faces,terrainOverlays,objects,bounds:worldBounds,stats,sources:data.sources||[],source:data.metadata||null,query,groundHeight,baseTerrainColor:hasTerrainTint?baseTerrainColor:null,roadDistance:(x,y)=>nearest(x,y).distance,clearanceM:clearance,illustrativeVegetation:{enabled:options.backgroundVegetation!==false,trees:stats.backgroundTrees,classification:'illustrative vegetation in unclassified areas; not photo-confirmed trees',roadDistanceRangeM:[45,180],maximumTrees:400},verticalGeometry:suppliedGround?'sampled from supplied display terrain; individual trees and unclassified background vegetation are illustrative':'estimated from adjacent track elevations; individual trees and unclassified background vegetation are illustrative'};
  }
  const api={build,conformTerrain};root.TrackEnvironment=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
