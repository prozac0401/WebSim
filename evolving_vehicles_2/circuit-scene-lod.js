/* Spatial batches for large circuits. Keep the road, terrain boundaries and
 * landmark silhouettes at every distance. Only replace complete ground tiles. */
(function (root) {
  'use strict';
  const Visibility = root.WorldFaceBatches || (typeof require === 'function' && require('./world-face-batches.js'));
  const PATCH = 6;

  // A fan through the original perimeter cannot open a crack against a detailed
  // neighbour. Reject patches containing a road cut, paint or subdivided edge.
  function simplifyGround(faces, x0, y0, cell) {
    if (faces.length !== PATCH * PATCH * 2 || faces.some(f => f.landCover !== faces[0].landCover)) return null;
    const side = PATCH + 1, points = Array(side * side), cells = new Uint8Array(PATCH * PATCH);
    for (const face of faces) {
      let minI = PATCH, minJ = PATCH, maxI = 0, maxJ = 0;
      if (face.vertices.length !== 3) return null;
      for (const p of face.vertices) {
        const u = (p.x - x0) / cell, v = (p.y - y0) / cell, i = Math.round(u), j = Math.round(v);
        if (Math.abs(i-u) + Math.abs(j-v) > 1e-6 || i < 0 || i > PATCH || j < 0 || j > PATCH) return null;
        minI = Math.min(minI,i); minJ = Math.min(minJ,j); maxI = Math.max(maxI,i); maxJ = Math.max(maxJ,j);
        points[j*side+i] = p;
      }
      if (maxI-minI !== 1 || maxJ-minJ !== 1) return null;
      cells[minJ*PATCH+minI]++;
    }
    if (!cells.every(n => n===2)) return null;
    const ring = [];
    for (let i=0;i<PATCH;i++) ring.push(points[i]);
    for (let j=0;j<PATCH;j++) ring.push(points[j*side+PATCH]);
    for (let i=PATCH;i>0;i--) ring.push(points[PATCH*side+i]);
    for (let j=PATCH;j>0;j--) ring.push(points[j*side]);
    const center = points[(side*side-1)/2], coarse = [];
    let errorM = 0;
    for (let k=0;k<ring.length;k++) {
      const a=ring[k], b=ring[(k+1)%ring.length];
      const ax=a.x-center.x, ay=a.y-center.y, bx=b.x-center.x, by=b.y-center.y, det=ax*by-ay*bx;
      const height = (x,y) => {
        const dx=x-center.x, dy=y-center.y;
        const u=(dx*by-dy*bx)/det, v=(ax*dy-ay*dx)/det;
        return u >= -1e-8 && v >= -1e-8 && u+v <= 1+1e-8 ? center.z+u*(a.z-center.z)+v*(b.z-center.z) : null;
      };
      for (const p of points) { const z=height(p.x,p.y); if(z !== null) errorM=Math.max(errorM,Math.abs(z-p.z)); }
      const sample=faces.find(f=>height(f.center.x,f.center.y)!==null) || faces[0];
      coarse.push({...sample, vertices:[center,a,b], center:{x:(center.x+a.x+b.x)/3,y:(center.y+a.y+b.y)/3}});
    }
    return {faces:coarse,errorM};
  }
  function fineDetail(f) {
    return f.kind==='tree-trunk' || f.kind==='tree-shadow' || f.detail===1 || f.kind==='tall-grass' ||
      f.barrierPart==='post' || f.barrierPart==='corrugation' || f.fencePart==='wire' ||
      f.fencePart==='mesh' || f.kind==='road-skidmark';
  }
  function build(scene) {
    const grid=scene.terrainGrid, cell=grid?.cell||48, size=cell*PATCH, ox=grid?.minX||0, oy=grid?.minY||0;
    const chunks=new Map(), membership=new Map(), foundationTiles=new Set();
    for (const f of scene.faces) {
      if (!f.vertices?.length) continue;
      let loX=Infinity, loY=Infinity, loZ=Infinity, hiX=-Infinity, hiY=-Infinity, hiZ=-Infinity;
      for(const p of f.vertices) {
        loX=Math.min(loX,p.x); loY=Math.min(loY,p.y); loZ=Math.min(loZ,p.z);
        hiX=Math.max(hiX,p.x); hiY=Math.max(hiY,p.y); hiZ=Math.max(hiZ,p.z);
      }
      const i=Math.floor(((loX+hiX)/2-ox)/size),j=Math.floor(((loY+hiY)/2-oy)/size),key=i+','+j;
      if(grid && (f.kind==='pit-building'||f.kind==='grandstand-slab'||f.plazaPart==='white-kiosk')){
        // A flat roof may span two tiles. Preserve the measured hillside
        // beneath the full wall, including the tile opposite its midpoint.
        for(let col=Math.floor((loX-ox)/size);col<=Math.floor((hiX-ox)/size);col++)
          for(let row=Math.floor((loY-oy)/size);row<=Math.floor((hiY-oy)/size);row++)foundationTiles.add(col+','+row);
      }
      let g=chunks.get(key);
      if(!g) {g={i,j,loX,loY,loZ,hiX,hiY,hiZ,ground:[],visible:true};chunks.set(key,g);}
      g.loX=Math.min(g.loX,loX);g.loY=Math.min(g.loY,loY);g.loZ=Math.min(g.loZ,loZ);
      g.hiX=Math.max(g.hiX,hiX);g.hiY=Math.max(g.hiY,hiY);g.hiZ=Math.max(g.hiZ,hiZ);
      if(grid && f.kind==='context-ground') g.ground.push(f);
      membership.set(f,g);
    }
    for (const g of chunks.values()) {
      g.x=(g.loX+g.hiX)/2;g.y=(g.loY+g.hiY)/2;g.z=(g.loZ+g.hiZ)/2;
      g.ex=(g.hiX-g.loX)/2;g.ey=(g.hiY-g.loY)/2;g.ez=(g.hiZ-g.loZ)/2;
      g.coarse=foundationTiles.has(g.i+','+g.j)?null:simplifyGround(g.ground,ox+g.i*size,oy+g.j*size,cell);
      delete g.ground;
    }
    function batch(list, includeCoarse=false) {
      const byChunk=new Map();
      for (const face of list) {
        const g=membership.get(face); if(!g) continue;
        let kinds=byChunk.get(g);if(!kinds){kinds=new Map();byChunk.set(g,kinds);}
        const kind=includeCoarse && g.coarse && face.kind==='context-ground'?'ground':fineDetail(face)?'detail':'always';
        if(!kinds.has(kind)) kinds.set(kind,[]);
        kinds.get(kind).push(face);
      }
      const batches=[];
      for (const [chunk,kinds] of byChunk) {
        for(const [kind,faces] of kinds) batches.push({chunk,kind,faces});
        if(includeCoarse && kinds.has('ground')) batches.push({chunk,kind:'coarse',faces:chunk.coarse.faces});
      }
      return batches;
    }
    function update(camera,width,height,dpr=1) {
      const planes=Visibility.frustumPlanes(camera,width,height);
      let visible=0,coarse=0;
      for(const g of chunks.values()){
        const coverage=Visibility.classifyFrustum(g,camera.target,planes);
        g.visible=coverage>=0;
        g.contained=coverage===1;
        if(!g.visible)continue;
        visible++;
        const depth=camera.distance+(g.x-camera.target.x)*camera.sinYaw*camera.cosPitch-(g.y-camera.target.y)*camera.cosYaw*camera.cosPitch-(g.z-camera.target.z)*camera.sinPitch;
        const extent=Math.abs(camera.sinYaw*camera.cosPitch)*g.ex+Math.abs(camera.cosYaw*camera.cosPitch)*g.ey+Math.abs(camera.sinPitch)*g.ez;
        const pixelM=Math.max(0,depth-extent)/(camera.f*dpr);
        // Full detail within the cell containing the eye. Hysteresis prevents
        // alternating versions as a tracking camera moves along a threshold.
        g.detail=pixelM<(g.detail === false ? .65 : .85);
        g.low=!!g.coarse && pixelM>Math.max(1,g.coarse.errorM/(g.low?2.5:2));
        if(g.low)coarse++;
      }
      return {chunks:chunks.size,visibleChunks:visible,coarseTerrainChunks:coarse};
    }
    return {batch,update};
  }
  function active(b) {
    return b.chunk.visible && (b.kind==='always'||(b.kind==='detail' && b.chunk.detail)||
      (b.kind==='ground' && !b.chunk.low)||(b.kind==='coarse' && b.chunk.low));
  }
  const api={build,active};root.CircuitSceneLod=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
