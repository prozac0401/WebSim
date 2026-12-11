/* Depth-tested terrain, roads and scenery on an offscreen surface. The visible
 * game remains one canvas. Software rasterization retains the same occlusion
 * when WebGL is unavailable; no scene layer is unconditionally on top. */
(function(root){
  'use strict';
  const colors=new Map();
  function color(fill){
    if(colors.has(fill))return colors.get(fill);
    const s=String(fill||'#000000'),hex=s.match(/^#([\da-f]{3}|[\da-f]{6})$/i),rgba=s.match(/^rgba?\(([^)]+)\)$/);
    let c;
    if(hex){const h=hex[1].length===3?[...hex[1]].map(x=>x+x).join(''):hex[1];c=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).concat(1);}
    else if(rgba){const v=rgba[1].split(',').map(Number);c=[v[0]/255,v[1]/255,v[2]/255,v[3]??1];}
    else c=[.5,.5,.5,1];
    colors.set(fill,c);return c;
  }
  function ordered(queue){
    const opaque=[],transparent=[];
    for(const face of queue){if(!face.fill||face.points.length<3)continue;(color(face.fill)[3]>=.999?opaque:transparent).push(face);}
    transparent.sort((a,b)=>b.depth-a.depth||a.priority-b.priority);
    return {opaque,transparent};
  }
  const GAIN=.85, mipsByTile=new WeakMap();
  function attachMapping(projected,world,mapping){
    if(mapping){
      projected.material=mapping.material;
      for(let i=0;i<world.length;i++){
        const p=world[i],out=projected.points[i];
        out.u=p.x*mapping.ux+p.y*mapping.uy+p.z*mapping.uz+(mapping.u0||0);
        out.v=p.x*mapping.vx+p.y*mapping.vy+p.z*mapping.vz+(mapping.v0||0);
        if(mapping.hz)out.tileHeight=p.z*mapping.hz;
      }
    }
    return projected;
  }
  function mipLevels(tile){
    let levels=mipsByTile.get(tile);
    if(levels)return levels;
    levels=[tile];
    for(let source=tile;source.size>1;){
      const size=source.size>>1,pixels=new Uint8Array(size*size*4);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const input=(2*y*source.size+2*x)*4,below=input+source.size*4,output=(y*size+x)*4;
        for(let c=0;c<4;c++)pixels[output+c]=(source.pixels[input+c]+source.pixels[input+4+c]+source.pixels[below+c]+source.pixels[below+4+c]+2)>>2;
      }
      source={size,pixels};levels.push(source);
    }
    mipsByTile.set(tile,levels);return levels;
  }
  function texel(mip,u,v,channel){
    const {size,pixels}=mip,mask=size-1,tx=u*size-.5,ty=v*size-.5,ix=Math.floor(tx),iy=Math.floor(ty);
    const a=(ix&mask)*4+channel,b=((ix+1)&mask)*4+channel,top=(iy&mask)*size*4,bottom=((iy+1)&mask)*size*4;
    const fx=tx-ix,fy=ty-iy;
    return (1-fy)*(pixels[top+a]+fx*(pixels[top+b]-pixels[top+a]))+fy*(pixels[bottom+a]+fx*(pixels[bottom+b]-pixels[bottom+a]));
  }
  function chooseMip(levels,footprint){
    return levels[Math.min(levels.length-1,Math.round(Math.log2(Math.max(1,footprint))))];
  }
  // Match the pavement's world-coordinate scale. The low sun reflected about
  // a level film of water points away from the sun in the horizontal plane.
  function wetLighting(surface,camera,sun){
    if(surface!=='wet')return null;
    const scale=1/(root.SceneryMaterials?.asphaltTileMeters||4);
    const eye=camera?eyeAt(camera):{x:0,y:0,z:0};
    const norm=camera&&sun?Math.hypot(sun.x,sun.y,sun.z):0;
    return {x:eye.x*scale,y:eye.y*scale,z:eye.z*scale,
      rx:norm?-sun.x/norm:0,ry:norm?-sun.y/norm:0,rz:norm?sun.z/norm:0};
  }
  function roadReflection(light,u,v,h){
    const x=light.x-u,y=light.y-v,z=light.z-h;
    const cosine=Math.max(0,(x*light.rx+y*light.ry+z*light.rz)/Math.sqrt(x*x+y*y+z*z+.000001));
    const r2=cosine*cosine,r4=r2*r2,r8=r4*r4;
    return r8*r8*r8;
  }
  // Distant surfaces pick up the peach of the lower sky. Distances are view
  // metres, so the transition stays on the circuit as the driver moves.
  const AIR_COLOR=[235,193,172], AIR_RANGE=730, AIR_OPACITY=.47;
  function distantGroundColor(fill){
    const c=color(fill);
    const channels=AIR_COLOR.map((sky,i)=>Math.round(255*c[i]*(1-AIR_OPACITY)+sky*AIR_OPACITY));
    return 'rgb('+channels.join(',')+')';
  }
  function airAmount(depth,start){
    const t=Math.max(0,Math.min(1,(depth-start)/AIR_RANGE));
    return AIR_OPACITY*t*t*(3-2*t);
  }
  function rasterize(queue,width,height,scale=1,{surface,camera,sun,hazeStart=0}={},worldDepth){
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    const pixels=new Uint8ClampedArray(w*h*4),words=new Uint32Array(pixels.buffer),depths=worldDepth||new Float32Array(w*h),groups=ordered(queue);
    const packedColor=new Uint8ClampedArray(4),packedWord=new Uint32Array(packedColor.buffer);
    const wet=wetLighting(surface,camera,sun);
    const alphaSeen=groups.transparent.length?new Uint32Array(w*h):null;let faceId=0;
    for(const faces of [groups.opaque,groups.transparent])for(const face of faces){
      const wire=face.material===9,foliage=face.material===6||face.material===7,asphalt=face.material===5,c=color(face.fill),alpha=c[3];
      const tile=(asphalt||foliage)?root.SceneryTexture?.getAsphalt?.():face.material&&root.SceneryTexture?.get(),levels=tile&&mipLevels(tile);faceId++;
      if(!levels&&alpha>=.999){packedColor[0]=c[0]*255;packedColor[1]=c[1]*255;packedColor[2]=c[2]*255;packedColor[3]=255;}
      for(let t=1;t<face.points.length-1;t++){
        const corners=[face.points[0],face.points[t],face.points[t+1]];
        const hazy=hazeStart>0&&corners.some(p=>p.depth>hazeStart);
        const v=corners.map(p=>({x:p.x*scale,y:p.y*scale,z:1/p.depth}));
        const [a,b,d]=v,area=(b.y-d.y)*(a.x-d.x)+(d.x-b.x)*(a.y-d.y);if(Math.abs(area)<1e-9)continue;
        const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,d.x))),x1=Math.min(w-1,Math.ceil(Math.max(a.x,b.x,d.x)));
        const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,d.y))),y1=Math.min(h-1,Math.ceil(Math.max(a.y,b.y,d.y)));
        // Kerbs and other opaque flat surfaces take the original
        // depth-only loop, writing four constant channels in a single store.
        if(!levels&&!hazy&&alpha>=.999){
          const solid=packedWord[0];
          for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
            const u=((b.y-d.y)*(x+.5-d.x)+(d.x-b.x)*(y+.5-d.y))/area;
            const v=((d.y-a.y)*(x+.5-d.x)+(a.x-d.x)*(y+.5-d.y))/area,w0=1-u-v;
            if(u<0||v<0||w0<0)continue;
            const reciprocal=u*a.z+v*b.z+w0*d.z,i=y*w+x;
            if(reciprocal>=depths[i]-1e-8){depths[i]=reciprocal;words[i]=solid;}
          }
          continue;
        }
        // U/depth, V/depth and 1/depth vary linearly in screen space. Estimate
        // their pixel footprint once per eight-pixel span to suppress distance shimmer.
        const ground=face.material===2;
        let uq,vq,sq,tq,hq,dzx,dzy,dux,duy,dvx,dvy,dsx,dsy,dtx,dty,span=-1,mip,coarseMip;
        let wetTone=1,glint=0;
        if(levels){
          uq=corners.map((p,i)=>(p.u+(ground ? .64*(p.tileHeight||0) : 0))*v[i].z);
          vq=corners.map((p,i)=>(p.v+(ground ? .40*(p.tileHeight||0) : 0))*v[i].z);
          if(asphalt&&wet)hq=corners.map((p,i)=>(p.tileHeight||0)*v[i].z);
          const dx=values=>((b.y-d.y)*(values[0]-values[2])+(d.y-a.y)*(values[1]-values[2]))/area;
          const dy=values=>((d.x-b.x)*(values[0]-values[2])+(a.x-d.x)*(values[1]-values[2]))/area;
          const q=[a.z,b.z,d.z];dzx=dx(q);dzy=dy(q);dux=dx(uq);duy=dy(uq);dvx=dx(vq);dvy=dy(vq);
          if(ground){
            sq=corners.map((p,i)=>(.52*p.u-.38*p.v-.54*(p.tileHeight||0))*v[i].z);
            tq=corners.map((p,i)=>(.38*p.u+.52*p.v+.47*(p.tileHeight||0))*v[i].z);
            dsx=dx(sq);dsy=dy(sq);dtx=dx(tq);dty=dy(tq);
          }
        }
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const u=((b.y-d.y)*(x+.5-d.x)+(d.x-b.x)*(y+.5-d.y))/area;
          const v=((d.y-a.y)*(x+.5-d.x)+(a.x-d.x)*(y+.5-d.y))/area,w0=1-u-v;
          if(u<0||v<0||w0<0)continue;
          const reciprocal=u*a.z+v*b.z+w0*d.z,i=y*w+x;if(reciprocal<depths[i]-1e-8)continue;
          // A fan's shared diagonal belongs to one polygon. Blend it once,
          // matching GPU edge ownership instead of drawing a dark alpha seam.
          if(alpha<.999){if(alphaSeen[i]===faceId)continue;alphaSeen[i]=faceId;}
          const k=i*4;
          let brightness=255;
          if(levels){
            const depth=1/reciprocal,tu=(u*uq[0]+v*uq[1]+w0*uq[2])*depth,tv=(u*vq[0]+v*vq[1]+w0*vq[2])*depth;
            const ts=ground?(u*sq[0]+v*sq[1]+w0*sq[2])*depth:0,tt=ground?(u*tq[0]+v*tq[1]+w0*tq[2])*depth:0;
            const block=y*w+(x>>3);
            if(block!==span){
              span=block;
              const scale=tile.size*depth;
              const footprint=scale*Math.max(Math.abs(dux-tu*dzx),Math.abs(duy-tu*dzy),Math.abs(dvx-tv*dzx),Math.abs(dvy-tv*dzy));
              mip=chooseMip(levels,footprint);
              if(asphalt&&wet){
                const film=texel(chooseMip(levels,footprint*.125),tu*.125,tv*.125,1)/255;
                wetTone=.64+.07*film;
                glint=255*roadReflection(wet,tu,tv,(u*hq[0]+v*hq[1]+w0*hq[2])*depth)*(.57+.43*film);
              }
              if(ground)coarseMip=chooseMip(levels,scale*Math.max(Math.abs(dsx-ts*dzx),Math.abs(dsy-ts*dzy),Math.abs(dtx-tt*dzx),Math.abs(dty-tt*dzy)));
            }
            const rail=face.material===8;
            if(wire){
              const dist=n=>Math.abs(n-Math.round(n)),y=tv*2.75;
              const post=dist(tu/3.6)*3.6<.036,bar=Math.min(Math.abs(tv-.975),Math.abs(tv-.53))<.009;
              const mesh=depth<95&&Math.min(dist((tu+y)*4),dist((tu-y)*4))<.055;
              if(!post&&!bar&&!mesh)continue;
            }
            let detail=wire?127.5:texel(mip,tu,tv,rail?3:foliage?2:asphalt?0:face.material-1);
            if(foliage){
              const a=texel(mip,tu,tv,3);
              if(face.material===6){if(a<92)continue;}
              else{
                // Recessed crowns overlap the foremost row in the same sheet.
                // Keep a darker understorey under gaps at the foot of the bank.
                const bu=tu*1.09+.28,bv=Math.min(.997,.05+tv*1.15);
                const b=texel(mip,bu,bv,3);
                if(a<92){
                  if(b>=92)detail=.80*texel(mip,bu,bv,2);
                  else if(tv>.33)continue;
                  else detail=35+.40*texel(mip,tu*.74+.17,.49+.18*tv,2);
                }
              }
            }
            if(ground)detail=.57*detail+.43*texel(coarseMip,ts,tt,1);
            brightness=foliage?255*(.52+1.00*detail/255):asphalt?wetTone*(255+(wet ? .32 : .88)*(detail-127.5)):255+GAIN*(detail-127.5);
            if(rail){
              const near=Math.max(0,Math.min(1,(105-depth)/75));
              if(tv<.17 && tu*.66-Math.floor(tu*.66)>.042)continue;
              const h=(tv-.17)/.83,phase=h*3-Math.floor(h*3);
              if(near>.60 && phase>.93 && tv<.95)continue;
              brightness*=tv<.17?.55:1+near*(.26*Math.cos(phase*2*Math.PI-1.25)-.055);
            }
          }
          const air=hazy?airAmount(1/reciprocal,hazeStart):0,transmission=1-air;
          const red=(c[0]*brightness+.34*glint)*transmission+AIR_COLOR[0]*air;
          const green=(c[1]*brightness+.23*glint)*transmission+AIR_COLOR[1]*air;
          const blue=(c[2]*brightness+.14*glint)*transmission+AIR_COLOR[2]*air;
          if(alpha>=.999){depths[i]=reciprocal;pixels[k]=red;pixels[k+1]=green;pixels[k+2]=blue;pixels[k+3]=255;}
          else{
            const behind=pixels[k+3]/255*(1-alpha),out=alpha+behind;
            pixels[k]=(red*alpha+pixels[k]*behind)/out;pixels[k+1]=(green*alpha+pixels[k+1]*behind)/out;
            pixels[k+2]=(blue*alpha+pixels[k+2]*behind)/out;pixels[k+3]=out*255;
          }
        }
      }
    }
    return {pixels,depths,width:w,height:h};
  }
  function depthAt(p,c){return c.distance+(p.x-c.target.x)*c.sinYaw*c.cosPitch-(p.y-c.target.y)*c.cosYaw*c.cosPitch-(p.z-c.target.z)*c.sinPitch;}
  function eyeAt(c){return {x:c.target.x-c.sinYaw*c.cosPitch*c.distance,y:c.target.y+c.cosYaw*c.cosPitch*c.distance,z:c.target.z+c.sinPitch*c.distance};}
  function facePlane(face,origin={x:0,y:0,z:0}){
    if(!face.road&&!face.topSurface)return [0,0,0,-1];
    const [a,b,c]=face.vertices,ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const scale=(nz<0?-1:1)/(Math.hypot(nx,ny,nz)||1);nx*=scale;ny*=scale;nz*=scale;
    return [nx,ny,nz,nx*(a.x-origin.x)+ny*(a.y-origin.y)+nz*(a.z-origin.z)];
  }
  // Column-major matrix acting on world minus camera.target. DPR affects only
  // the viewport; all projection coefficients use logical canvas dimensions.
  function cameraMatrix(c,width,height,near,far){
    const D=[c.sinYaw*c.cosPitch,-c.cosYaw*c.cosPitch,-c.sinPitch],R=[c.cosYaw,c.sinYaw,0],V=[-c.sinYaw*c.sinPitch,c.cosYaw*c.sinPitch,-c.cosPitch];
    const x=2*c.f/width,ox=2*c.cx/width-1,y=-2*c.f/height,oy=1-2*c.cy/height,z=(far+near)/(far-near),oz=-2*far*near/(far-near);
    const rows=[R.map((v,i)=>x*v+ox*D[i]).concat(ox*c.distance),V.map((v,i)=>y*v+oy*D[i]).concat(oy*c.distance),D.map(v=>z*v).concat(z*c.distance+oz),D.concat(c.distance)];
    return new Float32Array(Array.from({length:16},(_,i)=>rows[i%4][Math.floor(i/4)]));
  }
  function projectFace(face,c,width,height){
    if(!face.fill||!face.vertices||face.vertices.length<3)return null;
    const plane=facePlane(face),eye=eyeAt(c);
    if(plane[0]*eye.x+plane[1]*eye.y+plane[2]*eye.z-plane[3]<=0)return null;
    const near=Math.max(.3,c.distance*.018)+.001,clipped=[];
    for(let i=0;i<face.vertices.length;i++){
      const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length],da=depthAt(a,c),db=depthAt(b,c);
      if(da>=near)clipped.push(a);
      if((da>=near)!==(db>=near)){const t=(near-da)/(db-da);clipped.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});}
    }
    if(clipped.length<3)return null;
    const points=clipped.map(p=>{const dx=p.x-c.target.x,dy=p.y-c.target.y,dz=p.z-c.target.z,depth=depthAt(p,c);return {x:c.cx+(dx*c.cosYaw+dy*c.sinYaw)*c.f/depth,y:c.cy+((-dx*c.sinYaw+dy*c.cosYaw)*c.sinPitch-dz*c.cosPitch)*c.f/depth,depth};});
    if(points.every(p=>p.x<-20)||points.every(p=>p.x>width+20)||points.every(p=>p.y<-20)||points.every(p=>p.y>height+20))return null;
    const projected={points,depth:points.reduce((sum,p)=>sum+p.depth,0)/points.length,fill:face.fill,stroke:face.stroke,width:face.width||.5,priority:face.priority||0};
    return attachMapping(projected,clipped,root.SceneryMaterials?.mappingFor(face));
  }
  const SceneLod=root.CircuitSceneLod || (typeof require==='function' && require('./circuit-scene-lod.js'));
  function prepareScene(scene,useMaterials=true){
    if(!Array.isArray(scene?.faces))throw new TypeError('A static world scene requires immutable faces.');
    const opaque=[],decals=[],transparent=[],bounds={minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
    const mappings=new Map(),mappingFor=useMaterials&&root.SceneryMaterials?.mappingFor;
    let vertices=0;
    for(const face of scene.faces){
      if(!face.fill||!Array.isArray(face.vertices)||face.vertices.length<3)continue;
      if(face.vertices.some(p=>![p.x,p.y,p.z].every(Number.isFinite)))throw new TypeError('Static world vertices must be finite.');
      for(const p of face.vertices){bounds.minX=Math.min(bounds.minX,p.x);bounds.minY=Math.min(bounds.minY,p.y);bounds.minZ=Math.min(bounds.minZ,p.z);bounds.maxX=Math.max(bounds.maxX,p.x);bounds.maxY=Math.max(bounds.maxY,p.y);bounds.maxZ=Math.max(bounds.maxZ,p.z);}
      const c=color(face.fill),blackDecal=face.kind==='road-skidmark'&&face.road&&c[0]===0&&c[1]===0&&c[2]===0&&c[3]>0&&c[3]<1;
      if(mappingFor){const mapping=mappingFor(face);if(mapping)mappings.set(face,mapping);}
      (c[3]>=.999?opaque:blackDecal?decals:transparent).push(face);vertices+=(face.vertices.length-2)*3;
    }
    const origin=vertices?{x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2,z:(bounds.minZ+bounds.maxZ)/2}:{x:0,y:0,z:0};
    const lod=scene.spatialLOD?SceneLod.build(scene):null;
    const phases=[opaque,decals,transparent].map((faces,i)=>lod?lod.batch(faces,i===0):[{faces}]);
    const fullVertices=vertices, spans=[[],[]];
    for(const batch of phases[0])if(batch.kind==='coarse')for(const face of batch.faces){
      vertices+=(face.vertices.length-2)*3;
      const m=mappingFor && mappingFor(face);if(m)mappings.set(face,m);
    }
    const stride=mappings.size?15:11,data=new Float32Array(vertices*stride),alphaBatches=[],ranges=[];
    const alphaOrder=new Map(transparent.map((face,i)=>[face,i]));
    let cursor=0;
    for(const [phase,batches] of phases.entries())for(const batch of batches){
      const first=cursor/stride;
      const firstRange=ranges.length;
      for(const face of batch.faces){
        const start=cursor/stride,c=color(face.fill),plane=facePlane(face,origin),m=mappings.get(face);
        for(let i=1;i<face.vertices.length-1;i++)for(const p of [face.vertices[0],face.vertices[i],face.vertices[i+1]]){
          data.set([p.x-origin.x,p.y-origin.y,p.z-origin.z,...c,...plane],cursor);
          if(m){data[cursor+11]=p.x*m.ux+p.y*m.uy+p.z*m.uz+(m.u0||0);data[cursor+12]=p.x*m.vx+p.y*m.vy+p.z*m.vz+(m.v0||0);data[cursor+13]=m.material;data[cursor+14]=p.z*(m.hz||0);}
          cursor+=stride;
        }
        if(phase===2){
          const center={x:0,y:0,z:0},n=face.vertices.length;
          for(const v of face.vertices){center.x+=v.x;center.y+=v.y;center.z+=v.z;}
          center.x/=n;center.y/=n;center.z/=n;
          ranges.push({face,start,count:cursor/stride-start,center,order:alphaOrder.get(face),
            plane:face.road||face.topSurface?facePlane(face):null,priority:face.priority||0,depth:0});
        }
      }
      if(phase!==2)spans[phase].push({batch,start:first,count:cursor/stride-first});
      else alphaBatches.push({batch,first:firstRange,end:ranges.length});
    }
    const maxRanges=Math.max(spans[0].length,spans[1].length,ranges.length);
    return {scene,data,stride,origin,bounds:vertices?bounds:null,opaqueCount:opaque.reduce((n,f)=>n+(f.vertices.length-2)*3,0),decalCount:decals.reduce((n,f)=>n+(f.vertices.length-2)*3,0),decalFaces:decals.length,alphaBatches,transparent:ranges,
      drawStarts:new Int32Array(maxRanges),drawCounts:new Int32Array(maxRanges),vertices,fullVertices,spans,lod};
  }
  function sceneRange(cache,c,queue){
    const near=Math.max(.3,c.distance*.018)+.001,D=[c.sinYaw*c.cosPitch,-c.cosYaw*c.cosPitch,-c.sinPitch],b=cache.bounds;
    let far=near+1;
    if(b)far=Math.max(far,depthAt({x:D[0]>=0?b.maxX:b.minX,y:D[1]>=0?b.maxY:b.minY,z:D[2]>=0?b.maxZ:b.minZ},c)+1);
    for(const f of queue)for(const p of f.points)far=Math.max(far,p.depth+1);
    return {near,far};
  }
  function materialShaders(declarations,projection,textured){
    const detailVarying=textured?`#ifdef GL_FRAGMENT_PRECISION_HIGH
      varying highp vec3 vDetail;
      varying highp vec2 vGround;
      #else
      varying mediump vec3 vDetail;
      varying mediump vec2 vGround;
      #endif
      `:'';
    const varyings=detailVarying+'varying mediump vec4 vColor;';
    // Both screen and world vertices provide clip W = camera depth, so the
    // normal GPU varying interpolation stays perspective correct for both.
    const vertex=`attribute vec3 aPoint; attribute vec4 aColor;
      ${declarations}
      ${textured?'attribute vec4 aDetail;':''}
      ${varyings}
      void main(){${projection} vColor=aColor;
        ${textured?`vDetail=vec3(aDetail.xy+vec2(.64,.40)*aDetail.w,aDetail.z);
          vGround=mat2(.52,.38,-.38,.52)*aDetail.xy+vec2(-.54,.47)*aDetail.w;
          if(aDetail.z>4.5){vDetail.xy=aDetail.xy;vGround.x=aDetail.w;}`:''}
      }
    `;
    const precision='#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
    const atmosphere=`uniform vec4 uHaze;
      vec4 aerialPerspective(vec4 surface){
        if(uHaze.w>0.0){
          float amount=${AIR_OPACITY}*smoothstep(uHaze.w,uHaze.w+${AIR_RANGE}.0,1.0/gl_FragCoord.w);
          surface.rgb=mix(surface.rgb,uHaze.rgb,amount);
        }
        return surface;
      }`;
    const common=precision+varyings+atmosphere;
    if(!textured)return {vertex,fragment:common+'void main(){gl_FragColor=aerialPerspective(vColor);}'};
    const fragment=common+`uniform sampler2D uDetail, uAsphalt;
      uniform vec4 uRoadEye, uReflection;
      void main(){
        vec4 base=vColor;
        if(vDetail.z>8.5){
          float u=vDetail.x,v=vDetail.y,y=v*2.75;
          float post=abs(fract(u/3.6+.5)-.5)*3.6;
          float rail=min(abs(v-.975),abs(v-.53));
          float grid=min(abs(fract((u+y)*4.0+.5)-.5),abs(fract((u-y)*4.0+.5)-.5));
          if(post>.036 && rail>.009 && (1.0/gl_FragCoord.w>95.0 || grid>.055))discard;
        }else if(vDetail.z>7.5 && vDetail.z<8.5){
          float railHeight=(vDetail.y-.17)/.83,phase=fract(railHeight*3.0), nearRail=clamp((105.0-1.0/gl_FragCoord.w)/75.0,0.0,1.0);
          if(vDetail.y<.17 && fract(vDetail.x*.66)>.042)discard;
          if(nearRail>.60 && phase>.93 && vDetail.y<.95)discard;
          float zinc=texture2D(uDetail,vDetail.xy).a-.5;
          base.rgb*=(1.0+.85*zinc)*(vDetail.y<.17?.55:1.0+nearRail*(.26*cos(phase*6.283185-1.25)-.055));
        }else if(vDetail.z>5.5){
          vec4 leaf=texture2D(uAsphalt,vDetail.xy);
          if(leaf.a<.36){
            if(vDetail.z<6.5)discard;
            vec4 behind=texture2D(uAsphalt,vec2(vDetail.x*1.09+.28,min(.997,.05+vDetail.y*1.15)));
            if(behind.a>=.36)leaf.b=.80*behind.b;
            else if(vDetail.y>.33)discard;
            else leaf.b=.137+.40*texture2D(uAsphalt,vec2(vDetail.x*.74+.17,.49+.18*vDetail.y)).b;
          }
          base.rgb*=.52+leaf.b;
        }else if(vDetail.z>4.5){
          float granules=texture2D(uAsphalt,vDetail.xy).r-.5;
          if(uRoadEye.w>.5){
            float film=texture2D(uAsphalt,vDetail.xy*.125).g;
            vec3 eye=uRoadEye.xyz-vec3(vDetail.xy,vGround.x);
            float a=max(0.0,dot(eye,uReflection.xyz)*inversesqrt(max(dot(eye,eye),.000001)));
            float a2=a*a,a4=a2*a2,a8=a4*a4;
            base.rgb*= (.64+.07*film)*(1.0+.32*granules);
            base.rgb+=vec3(.34,.23,.14)*(a8*a8*a8)*(.57+.43*film);
          }else base.rgb*=1.0+.88*granules;
        }else if(vDetail.z>0.5){
          vec4 tile=texture2D(uDetail,vDetail.xy);
          float detail=tile.r;
          if(vDetail.z>1.5 && vDetail.z<2.5){
            detail=mix(tile.g,texture2D(uDetail,vGround).g,.43);
          }else if(vDetail.z>2.5)detail=vDetail.z>3.5?tile.a:tile.b;
          base.rgb*=1.0+${GAIN}*(detail-.5);
        }
        gl_FragColor=aerialPerspective(base);
      }`;
    return {vertex,fragment};
  }
  function worldProgram(gl,textured){
    const {vertex,fragment}=materialShaders('attribute vec4 aPlane; uniform mat4 uMatrix; uniform vec4 uTarget; uniform vec4 uEye;',
      'gl_Position=uMatrix*vec4(aPoint-uTarget.xyz,1.0); if(dot(aPlane.xyz,uEye.xyz)-aPlane.w<=0.0)gl_Position=vec4(0.0,0.0,2.0,1.0);',textured);
    const program=gl.createProgram(),shaders=[];
    try{
      if(!program)throw new Error('Static world program allocation failed.');
      for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
        const shader=gl.createShader(kind);if(!shader)throw new Error('Static world shader allocation failed.');shaders.push(shader);
        gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));gl.attachShader(program,shader);
      }
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
      return {program,point:gl.getAttribLocation(program,'aPoint'),color:gl.getAttribLocation(program,'aColor'),plane:gl.getAttribLocation(program,'aPlane'),detail:textured?gl.getAttribLocation(program,'aDetail'):-1,matrix:gl.getUniformLocation(program,'uMatrix'),target:gl.getUniformLocation(program,'uTarget'),eye:gl.getUniformLocation(program,'uEye'),road:roadUniforms(gl,program,textured),haze:gl.getUniformLocation(program,'uHaze')};
    }catch(error){if(program)gl.deleteProgram(program);throw error;}
    finally{for(const shader of shaders)gl.deleteShader(shader);}
  }
  function roadUniforms(gl,program,textured){
    if(!textured)return null;
    gl.useProgram(program);gl.uniform1i(gl.getUniformLocation(program,'uAsphalt'),1);
    return {eye:gl.getUniformLocation(program,'uRoadEye'),reflection:gl.getUniformLocation(program,'uReflection')};
  }
  function setRoadLighting(gl,uniforms,wet){
    if(!uniforms)return;
    gl.uniform4f(uniforms.eye,wet?.x||0,wet?.y||0,wet?.z||0,wet?1:0);
    if(wet)gl.uniform4f(uniforms.reflection,wet.rx,wet.ry,wet.rz,0);
  }
  function setHaze(gl,location,start){
    gl.uniform4f(location,AIR_COLOR[0]/255,AIR_COLOR[1]/255,AIR_COLOR[2]/255,start||0);
  }
  function uploadDetail(gl,tile){
    if(!tile||!gl.createTexture)return null;
    const texture=gl.createTexture();
    if(!texture)return null;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,tile.size,tile.size,0,gl.RGBA,gl.UNSIGNED_BYTE,tile.pixels);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }
  class TerrainSurfaces{
    constructor(){
      this.canvas=root.document.createElement('canvas');this.available=false;this.kind='software-depth';
      try{
        const gl=this.canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});if(!gl)throw new Error('WebGL unavailable');this.gl=gl;
        this.multiDraw=gl.getExtension?.('WEBGL_multi_draw');
        const shader=(kind,source)=>{const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;};
        this.detailTexture=uploadDetail(gl,root.SceneryTexture?.get());
        if(this.detailTexture){
          gl.activeTexture(gl.TEXTURE1);this.asphaltTexture=uploadDetail(gl,root.SceneryTexture?.getAsphalt());
          gl.activeTexture(gl.TEXTURE0);
        }
        const {vertex,fragment}=materialShaders('uniform vec4 uView;',
          'float d=aPoint.z; gl_Position=vec4((aPoint.x/uView.x*2.0-1.0)*d,(1.0-aPoint.y/uView.y*2.0)*d,((uView.w+uView.z)*d-2.0*uView.w*uView.z)/(uView.w-uView.z),d);',this.detailTexture);
        this.program=gl.createProgram();gl.attachShader(this.program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(this.program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(this.program));
        this.buffer=gl.createBuffer();this.point=gl.getAttribLocation(this.program,'aPoint');this.color=gl.getAttribLocation(this.program,'aColor');this.view=gl.getUniformLocation(this.program,'uView');this.available=true;this.kind='webgl-depth';
        this.detail=this.detailTexture?gl.getAttribLocation(this.program,'aDetail'):-1;
        this.road=roadUniforms(gl,this.program,this.detailTexture);
        this.haze=gl.getUniformLocation(this.program,'uHaze');
        this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.available=false;this.kind='software-depth';});
      }catch(_error){this.available=false;}
    }
    render(queue,width,height,dpr=1,options={},softwareScene=null){
      if(this._softwareScene && this._softwareScene!==softwareScene)this._releaseSoftwareScene();
      this._releaseScene();
      this.sceneStats=null;
      if(!this.available){
        if(!this.software){this.software=root.document.createElement('canvas');this.context=this.software.getContext('2d');}
        // Bound CPU work on high-density/mobile displays. Geometry and reciprocal
        // depth are unchanged; only the fallback image resolution is reduced.
        const scale=Math.min(1,800/Math.max(width,height)),data=rasterize(queue,width,height,scale,options);
        this.frameDepth={camera:options.camera,scale,depths:data.depths};
        return this._softwareLayer(data);
      }
      const gl=this.gl,w=Math.round(width*dpr),h=Math.round(height*dpr);
      if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.useProgram(this.program);
      setRoadLighting(gl,this.road,wetLighting(options.surface,options.camera,options.sun));
      setHaze(gl,this.haze,options.hazeStart);
      let near=Infinity,far=1;for(const f of queue)for(const p of f.points){near=Math.min(near,p.depth);far=Math.max(far,p.depth);}
      // Include the space above the nearest visible road and foreground car.
      near=options.camera?Math.max(.3,options.camera.distance*.018):Number.isFinite(near)?Math.max(.01,near*.99):.01;
      far=Math.max(far+1,options.subjectFar||0,near+1);
      this.frameDepth={camera:options.camera,near,far};
      gl.uniform4f(this.view,width,height,near,far);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      const groups=ordered(queue);
      for(const [faces,transparent]of [[groups.opaque,false],[groups.transparent,true]]){
        if(!faces.length)continue;
        gl.depthMask(!transparent);if(transparent){gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);}else gl.disable(gl.BLEND);
        this._drawScreen(faces);
      }
      gl.depthMask(true);gl.disable(gl.BLEND);return this.canvas;
    }
    _softwareLayer(data){
      if(this.software.width!==data.width||this.software.height!==data.height){this.software.width=data.width;this.software.height=data.height;}
      const image=this.context.createImageData(data.width,data.height);image.data.set(data.pixels);
      this.context.putImageData(image,0,0);return this.software;
    }
    releaseWorldAttributes(){
      this._disableWorldAttributes();
      for(const a of [this.point,this.color,this.detail])if(a>=0)this.gl.disableVertexAttribArray(a);
    }
    restoreWorldTextures(){
      if(!this.detailTexture)return;
      const gl=this.gl;
      // Disabled attributes still have a current value. A vehicle colour at
      // the same attribute location must not become a terrain material index.
      if(this.detail>=0)gl.vertexAttrib4f(this.detail,0,0,0,1);
      if(this._worldProgram?.detail>=0)gl.vertexAttrib4f(this._worldProgram.detail,0,0,0,1);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.asphaltTexture);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.detailTexture);
    }
    // A sharp vehicle layer is composited after road motion blur. Clear only
    // colour: its fragments still test against the exact world pixels.
    renderVehicleFaces(queue,width,height){
      const {depths,scale,near,far}=this.frameDepth;
      if(depths)return this._softwareLayer(rasterize(queue,width,height,scale,{},depths));
      const gl=this.gl;
      this.releaseWorldAttributes();gl.useProgram(this.program);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform4f(this.view,width,height,near,far);setHaze(gl,this.haze,0);
      const {opaque,transparent}=ordered(queue);
      gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.disable(gl.BLEND);this._drawScreen(opaque);
      if(transparent.length){
        gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        this._drawScreen(transparent);gl.depthMask(true);gl.disable(gl.BLEND);
      }
      return this.canvas;
    }
    _drawScreen(faces){
      const gl=this.gl;
      let vertices=0,hasMaterial=false;
      for(const face of faces){vertices+=(face.points.length-2)*3;if(face.material)hasMaterial=true;}
      if(!vertices)return;
      const textured=this.detail>=0&&hasMaterial,stride=textured?11:7,length=vertices*stride;
      if(!this._screenData||this._screenData.length<length){
        this._screenData=new Float32Array(2**Math.ceil(Math.log2(length)));
      }
      const data=this._screenData;let cursor=0;
      for(const f of faces){
        const points=f.points,c=color(f.fill),material=f.material||0;
        for(let i=1;i<points.length-1;i++)for(let corner=0;corner<3;corner++){
          const p=points[corner===0?0:i+corner-1];
          data[cursor]=p.x;data[cursor+1]=p.y;data[cursor+2]=p.depth;
          data[cursor+3]=c[0];data[cursor+4]=c[1];data[cursor+5]=c[2];data[cursor+6]=c[3];
          if(textured){
            data[cursor+9]=material;
            // The fragment shader bypasses UV sampling on plain triangles.
            if(material){data[cursor+7]=p.u||0;data[cursor+8]=p.v||0;data[cursor+10]=p.tileHeight||0;}
          }
          cursor+=stride;
        }
      }
      gl.enableVertexAttribArray(this.point);gl.vertexAttribPointer(this.point,3,gl.FLOAT,false,stride*4,0);
      gl.enableVertexAttribArray(this.color);gl.vertexAttribPointer(this.color,4,gl.FLOAT,false,stride*4,12);
      if(textured){gl.enableVertexAttribArray(this.detail);gl.vertexAttribPointer(this.detail,4,gl.FLOAT,false,stride*4,28);}
      else if(this.detail>=0)gl.disableVertexAttribArray(this.detail);
      gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,length),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,vertices);
    }
    _disableWorldAttributes(){
      const p=this._worldProgram;
      if(p)for(const a of [p.point,p.color,p.plane,p.detail])if(a>=0)this.gl.disableVertexAttribArray(a);
    }
    _releaseScene(){if(this._sceneCache?.buffer){this._disableWorldAttributes();this.gl.deleteBuffer(this._sceneCache.buffer);}this._sceneCache=null;}
    _releaseSoftwareScene(){this._softwareScene=null;this._softwareLod=null;this._softwareBatches=null;}
    renderScene(scene,camera,dynamicQueue,width,height,dpr=1,options={}){
      if(this.available && this._softwareScene)this._releaseSoftwareScene();
      const {showShadows=true,surface,sun}=options,wet=wetLighting(surface,camera,sun);
      const fallback=()=>{
        let batches, visibility, visited=0;
        if(scene.spatialLOD){
          if(this._softwareScene!==scene){
            this._softwareScene=scene;this._softwareLod=SceneLod.build(scene);
            this._softwareBatches=this._softwareLod.batch(scene.faces,true);
          }
          visibility=this._softwareLod.update(camera,width,height,dpr);
          batches=this._softwareBatches.filter(SceneLod.active);
        }else batches=[{faces:scene.faces}];
        const queue=[];for(const batch of batches)for(const f of batch.faces){if(!showShadows&&f.kind==='tree-shadow')continue;visited++;const p=projectFace(f,camera,width,height);if(p)queue.push(p);}
        const canvas=this.render(queue.concat(dynamicQueue),width,height,dpr,{...options,camera},scene.spatialLOD?scene:null);
        this.sceneStats={faces:scene.faces.length,cpuProjectedFaces:visited,software:true,staticUploads:this._sceneUploads||0,...visibility};
        return canvas;
      };
      if(!this.available)return fallback();
      try{
        const gl=this.gl;
        if(!this._worldProgram)this._worldProgram=worldProgram(gl,this.detailTexture);
        if(this._sceneCache?.scene!==scene){
          this._releaseScene();const cache=prepareScene(scene,!!this.detailTexture);this._sceneCache=cache;
          cache.buffer=gl.createBuffer();if(!cache.buffer)throw new Error('Static world buffer allocation failed.');
          gl.bindBuffer(gl.ARRAY_BUFFER,cache.buffer);gl.bufferData(gl.ARRAY_BUFFER,cache.data,gl.STATIC_DRAW);
          if(gl.getError&&gl.getError()!==gl.NO_ERROR)throw new Error('Static world buffer upload failed.');
          this._sceneUploads=(this._sceneUploads||0)+1;
          cache.data=null; // The GPU owns the immutable vertex copy after upload.
        }
        const cache=this._sceneCache,program=this._worldProgram,w=Math.round(width*dpr),h=Math.round(height*dpr);
        if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
        const range=sceneRange(cache,camera,dynamicQueue);
        range.far=Math.max(range.far,options.subjectFar||0);
        this.frameDepth={camera,...range};
        const matrix=cameraMatrix(camera,width,height,range.near,range.far),eye=eyeAt(camera),origin=cache.origin;
        gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
        let active=null;
        const world=()=>{
          if(active==='world')return;active='world';gl.useProgram(program.program);gl.bindBuffer(gl.ARRAY_BUFFER,cache.buffer);
          setHaze(gl,program.haze,options.hazeStart);
          setRoadLighting(gl,program.road,wet);
          gl.disableVertexAttribArray(this.point);gl.disableVertexAttribArray(this.color);
          if(this.detail>=0)gl.disableVertexAttribArray(this.detail);
          for(const [location,size,offset]of [[program.point,3,0],[program.color,4,12],[program.plane,4,28]]){gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,cache.stride*4,offset);}
          if(cache.stride>11){gl.enableVertexAttribArray(program.detail);gl.vertexAttribPointer(program.detail,4,gl.FLOAT,false,cache.stride*4,44);}
          else if(program.detail>=0)gl.disableVertexAttribArray(program.detail);
          gl.uniformMatrix4fv(program.matrix,false,matrix);gl.uniform4f(program.target,camera.target.x-origin.x,camera.target.y-origin.y,camera.target.z-origin.z,0);gl.uniform4f(program.eye,eye.x-origin.x,eye.y-origin.y,eye.z-origin.z,0);
        };
        const screen=faces=>{
          if(!faces.length)return;
          if(active!=='screen'){
            active='screen';gl.useProgram(this.program);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.uniform4f(this.view,width,height,range.near,range.far);
            setHaze(gl,this.haze,options.hazeStart);
            setRoadLighting(gl,this.road,wet);
            // Attributes from the world program can remain enabled at unrelated
            // locations; disable its plane before binding the small screen buffer.
            this._disableWorldAttributes();
          }
          this._drawScreen(faces);
        };
        const visibility=cache.lod?.update(camera,width,height,dpr);
        const starts=cache.drawStarts,counts=cache.drawCounts;
        let submitted=0,staticDrawCalls=0,rangeCount=0;
        const addRange=(start,count)=>{
          if(rangeCount && starts[rangeCount-1]+counts[rangeCount-1]===start)counts[rangeCount-1]+=count;
          else{starts[rangeCount]=start;counts[rangeCount]=count;rangeCount++;}
          submitted+=count;
        };
        // These faces already share the shader, buffer and blend state. Keep
        // their order, including translucent faces split by a dynamic overlay.
        const flushRanges=()=>{
          if(!rangeCount)return 0;
          world();
          let calls=rangeCount;
          if(this.multiDraw && rangeCount>1){
            this.multiDraw.multiDrawArraysWEBGL(gl.TRIANGLES,starts,0,counts,0,rangeCount);calls=1;
          }else for(let i=0;i<rangeCount;i++)gl.drawArrays(gl.TRIANGLES,starts[i],counts[i]);
          staticDrawCalls+=calls;rangeCount=0;
          return calls;
        };
        const drawPhase=phase=>{
          for(const span of cache.spans[phase]){
            if(!span.count || (cache.lod && !SceneLod.active(span.batch)))continue;
            addRange(span.start,span.count);
          }
          return flushRanges();
        };
        drawPhase(0);
        // Black tyre traces have commutative source-over blending, even where
        // many old curves overlap. Keep their immutable mesh in one GPU draw;
        // depth testing still hides it behind higher roads, earth and barriers.
        let decalDraws=0;
        if(cache.decalCount){gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);decalDraws=drawPhase(1);gl.depthMask(true);gl.disable(gl.BLEND);}
        const dynamic=ordered(dynamicQueue);screen(dynamic.opaque);
        const alpha=[];let cpuProjectedFaces=0;
        for(const group of cache.alphaBatches){
          if(cache.lod&&!SceneLod.active(group.batch))continue;
          for(let i=group.first;i<group.end;i++){
            const item=cache.transparent[i];
            if(!showShadows&&item.face.kind==='tree-shadow')continue;
            if(group.batch.chunk?.contained){
              // For unclipped faces mean vertex depth equals centroid depth.
              const p=item.plane;
              if(p&&p[0]*eye.x+p[1]*eye.y+p[2]*eye.z-p[3]<=0)continue;
              item.depth=depthAt(item.center,camera);
            }else{
              cpuProjectedFaces++;
              const projected=projectFace(item.face,camera,width,height);
              if(!projected)continue;
              item.depth=projected.depth;
            }
            alpha.push(item);
          }
        }
        let order=cache.transparent.length;
        for(const face of dynamic.transparent)alpha.push({projected:face,depth:face.depth,priority:face.priority||0,order:order++});
        alpha.sort((a,b)=>b.depth-a.depth||a.priority-b.priority||a.order-b.order);
        gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        let pending=[];
        for(const item of alpha){
          if(item.projected){flushRanges();pending.push(item.projected);continue;}
          if(pending.length){screen(pending);pending=[];}
          addRange(item.start,item.count);
        }
        flushRanges();
        if(pending.length)screen(pending);
        gl.depthMask(true);gl.disable(gl.BLEND);
        this.sceneStats={faces:scene.faces.length,vertices:cache.vertices,staticBytes:cache.vertices*cache.stride*4,staticUploads:this._sceneUploads,staticDrawCalls,groundDecalFaces:cache.decalFaces,groundDecalDraws:decalDraws,transparentFaces:alpha.length,cpuProjectedFaces,near:range.near,far:range.far,...visibility,fullTriangles:cache.fullVertices/3,submittedTriangles:submitted/3};
        return this.canvas;
      }catch(error){this.failure=String(error.message||error);this.available=false;this.kind='software-depth';return fallback();}
    }
    dispose(){this._releaseScene();this._releaseSoftwareScene();if(this.gl){this.gl.deleteBuffer(this.buffer);this.gl.deleteProgram(this.program);if(this._worldProgram)this.gl.deleteProgram(this._worldProgram.program);if(this.detailTexture)this.gl.deleteTexture(this.detailTexture);if(this.asphaltTexture)this.gl.deleteTexture(this.asphaltTexture);}this._screenData=null;this._worldProgram=null;this.available=false;}
  }
  TerrainSurfaces.distantGroundColor=distantGroundColor;
  TerrainSurfaces.attachMapping=attachMapping;TerrainSurfaces.rasterize=rasterize;TerrainSurfaces.cameraMatrix=cameraMatrix;TerrainSurfaces.projectFace=projectFace;TerrainSurfaces.prepareScene=prepareScene;TerrainSurfaces.sceneRange=sceneRange;root.TerrainSurfaces=TerrainSurfaces;
  if(typeof module!=='undefined'&&module.exports)module.exports=TerrainSurfaces;
})(typeof window!=='undefined'?window:globalThis);
