/* Optional, source-backed off-road elevation grid. The physics track is never
 * changed. CircuitTerrain protects every road footprint before applying delta. */
(function(root){
 'use strict';
 // Store the measured section samples in map coordinates. Tight return legs can
 // overlap, so interpolate the terrain at its XY location instead of choosing a
 // side of whichever road segment happens to be closest. Interpolate differences
 // from the broad DEM to retain its hillside gradient between transects.
 function sectionField(sections, sources, displayHeight, coarse) {
  if (!sections) return null;
  const { frames, offsetsM, heightsAMSL, stationCount } = sections;
  if (!sources.has(sections.sourceId) || !sections.evidence || !Number.isInteger(stationCount) ||
      stationCount < 2 || !Array.isArray(frames) || frames.length !== stationCount ||
      !Array.isArray(offsetsM) || offsetsM.length < 3 || !offsetsM.every((d,i) => Number.isFinite(d) && (!i || d > offsetsM[i-1])) ||
      !Array.isArray(heightsAMSL) || heightsAMSL.length !== stationCount * offsetsM.length || heightsAMSL.length > 100000) return null;
  const radius = 56, bins = new Map(), key = (i,j) => i+','+j;
  for (let i=0; i<stationCount; i++) {
   const frame=frames[i];
   if (!Array.isArray(frame) || frame.length !== 4 || !frame.every(Number.isFinite)) return null;
   const [cx,cy,rx,ry]=frame;
   if (Math.abs(Math.hypot(rx,ry)-1) > .001) return null;
   for (let j=0; j<offsetsM.length; j++) {
    const h=heightsAMSL[i*offsetsM.length+j];
    if (!Number.isFinite(h) || h < -500 || h > 10000) return null;
    const x=cx+offsetsM[j]*rx, y=cy+offsetsM[j]*ry, residual=displayHeight(h)-coarse(x,y);
    if (!Number.isFinite(residual)) return null;
    const cell=key(Math.floor(x/radius),Math.floor(y/radius));
    if (!bins.has(cell)) bins.set(cell,[]);
    bins.get(cell).push({x,y,residual});
   }
  }
  const radius2=radius*radius;
  return (x,y,base) => {
   const i=Math.floor(x/radius), j=Math.floor(y/radius);
   let weighted=0, total=0, nearest2=radius2;
   for (let ax=i-1; ax<=i+1; ax++) for (let ay=j-1; ay<=j+1; ay++) {
    const samples=bins.get(key(ax,ay));
    if (!samples) continue;
    for (const p of samples) {
     const dx=x-p.x, dy=y-p.y, d2=dx*dx+dy*dy;
     if (d2>=radius2) continue;
     if (d2<1e-8) return base+p.residual;
     const taper=1-d2/radius2, weight=taper*taper/(d2*d2);
     weighted+=weight*p.residual; total+=weight;
     nearest2=Math.min(nearest2,d2);
    }
   }
   if (!total) return base;
   // Fade into the regional DEM at the outer section boundary and in sparse gaps.
   const t=Math.max(0,(Math.sqrt(nearest2)-20)/(radius-20));
   return base+(1-t*t*(3-2*t))*weighted/total;
  };
 }
 function compile(data,displayHeight=value=>value,track){
  const grid=data?.metadata?.terrainReliefGrid,sources=new Set((data?.sources||[]).map(s=>s.id));
  if(!grid)return null;
  const {minX,minY,spacingM,columns,rows,heightsAMSL}=grid;
  if(!sources.has(grid.sourceId)||!grid.evidence||typeof displayHeight!=='function'||
    !Number.isFinite(minX+minY+spacingM)||spacingM<10||spacingM>200||
    !Number.isInteger(columns)||!Number.isInteger(rows)||columns<3||rows<3||columns*rows>10000||
    !Array.isArray(heightsAMSL)||heightsAMSL.length!==columns*rows||
    !heightsAMSL.every(v=>Number.isFinite(v)&&v>=-500&&v<=10000))return null;
  const values=heightsAMSL.map(displayHeight);if(!values.every(Number.isFinite))return null;
  const bounds={minX,minY,maxX:minX+(columns-1)*spacingM,maxY:minY+(rows-1)*spacingM};
  bounds.width=bounds.maxX-minX;bounds.height=bounds.maxY-minY;
  const loop=Array.isArray(track?.points)?track.points:[];
  function inside(x,y){let yes=false;for(let i=0,j=loop.length-1;i<loop.length;j=i++){
   const a=loop[i],b=loop[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)yes=!yes;
  }return yes;}
  function coarse(x,y){
   if(!Number.isFinite(x+y))return null;
   // Clamp only the far render envelope; the source grid remains unmodified.
   const u=Math.max(0,Math.min(columns-1,(x-minX)/spacingM)),v=Math.max(0,Math.min(rows-1,(y-minY)/spacingM));
   const i=Math.min(columns-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v)),a=u-i,b=v-j;
   return values[j*columns+i]*(1-a)*(1-b)+values[j*columns+i+1]*a*(1-b)+values[(j+1)*columns+i]*(1-a)*b+values[(j+1)*columns+i+1]*a*b;
  }
  const sections=sectionField(data.metadata.terrainCrossSections,sources,displayHeight,coarse);
  function sample(x,y) {
   const base=coarse(x,y);
   return sections && base!==null ? sections(x,y,base) : base;
  }
  return {bounds,grid,sourceId:grid.sourceId,hasCrossSections:!!sections,sample,delta(x,y,baseZ){
   if(!Number.isFinite(baseZ))throw new TypeError('Relief base height must be finite.');
   if(grid.outsideTrackOnly&&loop.length>=3&&inside(x,y))return 0;
   const z=sample(x,y);return z===null?0:z-baseZ;
  }};
 }
 const api={compile};root.TrackRelief=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
