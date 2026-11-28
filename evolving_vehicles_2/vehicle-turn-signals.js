/* Amber indicators in the metric vehicle frame (+X forward, +Y right).
 * Anchor to the model's own front/rear lamp and project the illuminated strip
 * onto its outer skin. The simulation owns the blink clock on the car. */
(function(root){
  'use strict';
  const cache=new WeakMap();
  function triangles(mesh,asset,visit,lightsOnly){
    if(asset){
      for(const p of mesh.manufacturer.primitives){
        if(p.wheel || (lightsOnly&&!p.drl&&!p.brakeLight))continue;
        const v=p.vertices,ix=p.indices,n=ix?ix.length:v.length/8;
        for(let i=0;i<n;i+=3){
          const a=8*(ix?ix[i]:i),b=8*(ix?ix[i+1]:i+1),c=8*(ix?ix[i+2]:i+2);
          visit(v[a],v[a+1],v[a+2],v[b],v[b+1],v[b+2],v[c],v[c+1],v[c+2],p);
        }
      }
    }else{
      for(const p of mesh.faces){
        if(p.wheel||!p.fill||(lightsOnly&&!p.drl&&!p.brakeLight&&p.material!=='light'))continue;
        const a=p.vertices[0];
        for(let i=1;i<p.vertices.length-1;i++){
          const b=p.vertices[i],c=p.vertices[i+1];
          visit(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,p);
        }
      }
    }
  }
  function fit(mesh,side,asset){
    const scale=asset?mesh.modelScale:[1,1,1],offset=asset?mesh.modelOffset:[0,0,0];
    const ends=[-1,1].map(end=>({end,y:side*mesh.width*.355,z:mesh.height*(end<0?.52:.48),score:Infinity}));
    triangles(mesh,asset,(ax,ay,az,bx,by,bz,cx,cy,cz,p)=>{
      const x=((ax+bx+cx)/3+offset[0])*scale[0],y=((ay+by+cy)/3+offset[1])*scale[1],z=((az+bz+cz)/3+offset[2])*scale[2];
      const lamp=ends[x<0?0:1];
      if(x*lamp.end<mesh.length*.33||y*side<mesh.width*.21||z<mesh.height*.18||
        (p.brakeLight&&lamp.end>0)||(p.drl&&lamp.end<0))return;
      const score=(y-side*mesh.width*.36)**2+(.55*(z-mesh.height*(lamp.end<0?.53:.48)))**2;
      if(score<lamp.score)Object.assign(lamp,{y,z,score});
    },true);
    // Probe through transparent headlamp covers too. Each vertex is fitted in
    // source coordinates; reflected manufacturer assets retain the chosen side.
    const samples=[];
    for(const lamp of ends){
      for(const dy of [-.095,0,.095])for(const dz of [-.029,.029]){
        const y=lamp.y+dy,z=lamp.z+dz;
        samples.push({lamp,y,z,u:y/scale[1]-offset[1],v:z/scale[2]-offset[2],x:-Infinity});
      }
    }
    const minY=Math.min(...samples.map(q=>q.u)),maxY=Math.max(...samples.map(q=>q.u)),
      minZ=Math.min(...samples.map(q=>q.v)),maxZ=Math.max(...samples.map(q=>q.v));
    triangles(mesh,asset,(ax,ay,az,bx,by,bz,cx,cy,cz)=>{
      const lo=Math.min(ay,by,cy),hi=Math.max(ay,by,cy),bottom=Math.min(az,bz,cz),top=Math.max(az,bz,cz);
      if(hi<minY||lo>maxY||top<minZ||bottom>maxZ)return;
      const dy=by-ay,dz=bz-az,ey=cy-ay,ez=cz-az,den=dy*ez-ey*dz;
      if(Math.abs(den)<1e-12)return;
      for(const q of samples){
        if(q.u<lo||q.u>hi||q.v<bottom||q.v>top)continue;
        const u=((q.u-ay)*ez-(q.v-az)*ey)/den,v=(dy*(q.v-az)-dz*(q.u-ay))/den;
        if(u<0||v<0||u+v>1)continue;
        const x=(ax+u*(bx-ax)+v*(cx-ax)+offset[0])*scale[0]*q.lamp.end;
        if(x>mesh.length*.25&&x>q.x)q.x=x;
      }
    },false);
    const faces=[];
    for(const lamp of ends){
      const strip=samples.filter(q=>q.lamp===lamp);
      const valid=strip.filter(q=>Number.isFinite(q.x));
      if(!valid.length)continue;
      const vertices=strip.map(q=>{
        let x=q.x;
        if(!Number.isFinite(x))x=valid.reduce((a,b)=>Math.hypot(a.y-q.y,a.z-q.z)<Math.hypot(b.y-q.y,b.z-q.z)?a:b).x;
        return {x:(x+.014)*lamp.end,y:q.y,z:q.z};
      });
      for(let i=0;i<4;i+=2)faces.push({vertices:[vertices[i],vertices[i+2],vertices[i+3],vertices[i+1]],
        fill:'#ffad18',material:'light',flat:true,part:lamp.end<0?'rear-indicator':'front-indicator'});
    }
    return {faces,length:mesh.length,width:mesh.width,height:mesh.height};
  }
  function create(car,mesh,useAsset){
    const e=car.entry;
    if(!e?.indicatorOn||(e.indicator!=='left'&&e.indicator!=='right'))return null;
    const asset=!!(useAsset&&mesh.manufacturer),key=(asset?'asset-':'shell-')+e.indicator;
    let row=cache.get(mesh);if(!row){row={};cache.set(mesh,row);}
    return row[key]||(row[key]=fit(mesh,e.indicator==='left'?-1:1,asset));
  }
  const api={create};root.VehicleTurnSignals=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
