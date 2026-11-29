/* Production A90 quarter window termination and right-hand fuel flap.
 * The native exterior, window surround and hatch share vertices along this
 * opening. Transform the corresponding surfaces together in either LOD. */
(function(root){
  'use strict';
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  function tipOffset(x,y,z){
    const lateral=smooth((Math.abs(y)-.59)/.045);
    const along=smooth((x+1.24)/.14)*smooth((-.86-x)/.13);
    // Straight upper and descending lower edges meet in a small rounded tip.
    const dz=z-1.061;
    const tip=Math.max(0,1-Math.sqrt(dz*dz+.000003)/(dz<0?.082:.055));
    return -.046*lateral*along*tip;
  }
  function shapeTip(p){
    if(!['body.012','headlight.007','mat_mt','Glass.013'].includes(p.materialName))return p;
    let vertices;
    for(let i=0;i<p.vertices.length;i+=8){
      const v=p.vertices,x=v[i],y=v[i+1],z=v[i+2];
      if(p.materialName==='mat_mt'&&x<-.95&&x> -1.7&&z>.97&&z<1.21&&Math.abs(y)>.43){
        // The cabin lining has much longer triangles than the outer pillar.
        // Seat it inside the bent panel so its corners cannot poke through.
        const inset=.011*smooth((-.95-x)/.07)*smooth((x+1.7)/.12)*smooth((z-.97)/.05)*smooth((1.21-z)/.05);
        vertices||=v.slice();vertices[i+1]=y-Math.sign(y)*inset;
      }
      if(x<=-1.24||x>=-.86||Math.abs(y)<=.59||z<.978||z>1.116)continue;
      const dx=tipOffset(x,y,z);if(!dx)continue;
      vertices||=v.slice();vertices[i]=x+dx;
      // Transform the original normal with the inverse-transposed Jacobian
      // of the same local deformation, including the neighbouring paint.
      const e=.0001,fx=(tipOffset(x+e,y,z)-tipOffset(x-e,y,z))/(2*e);
      const fy=(tipOffset(x,y+e,z)-tipOffset(x,y-e,z))/(2*e);
      const fz=(tipOffset(x,y,z+e)-tipOffset(x,y,z-e))/(2*e);
      const nx=v[i+3]/(1+fx),ny=v[i+4]-nx*fy,nz=v[i+5]-nx*fz,length=Math.hypot(nx,ny,nz);
      vertices.set([nx/length,ny/length,nz/length],i+3);
    }
    return vertices?{...p,vertices}:p;
  }

  function sideGlass(p){
    const groups={other:[],door:[],quarter:[]},v=p.vertices,ix=p.indices;
    for(let i=0;i<ix.length;i+=3){
      const tri=[ix[i],ix[i+1],ix[i+2]],at=tri.map(index=>8*index);
      const side=at.every(k=>Math.abs(v[k+1])>.62&&v[k]>-1.2&&v[k]<.34&&v[k+2]>.85);
      const quarter=side&&at.every(k=>v[k]<-.70);
      groups[side?(quarter?'quarter':'door'):'other'].push(...tri);
    }
    return groups;
  }
  function piece(name,materialName,material,color,vertices,indices){
    const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    for(let i=0;i<vertices.length;i+=8)for(let a=0;a<3;a++){
      bounds.min[a]=Math.min(bounds.min[a],vertices[i+a]);bounds.max[a]=Math.max(bounds.max[a],vertices[i+a]);
    }
    return {name,materialName,material,color,bounds,alpha:1,paint:false,texture:null,vertices:new Float32Array(vertices),
      indices:new Uint16Array(indices),indexType:2,triangles:indices.length/3};
  }
  function windowParts(glass){
    const groups=sideGlass(glass);
    if(groups.quarter.length!==12||!groups.door.length)return null;
    const parts=[];
    for(const kind of ['door','quarter']){
      const indices=groups[kind],vertices=[];
      for(const i of indices)vertices.push(...glass.vertices.subarray(8*i,8*i+8));
      parts.push(piece('Supra '+kind+' panes',glass.materialName,1,kind==='quarter'?[.043,.061,.072]:glass.color,vertices,indices.map((_,i)=>i)));
    }
    // Take the B-division endpoints directly from each triangular quarter
    // pane. The 18 mm packing strip lies on the forward edge of this glass.
    const rubber=[],indices=[],v=glass.vertices;
    for(const side of [-1,1]){
      const front=Array.from(new Set(groups.quarter)).map(i=>Array.from(v.subarray(8*i,8*i+8))).filter(q=>q[1]*side>0&&q[0]>-.87);
      if(front.length<2)continue;
      front.sort((a,b)=>a[2]-b[2]);const low=front[0],high=front.at(-1),start=rubber.length/8;
      for(const [q,dx] of [[low,0],[high,0],[high,-.018],[low,-.018]]){
        const y=q[1]+.0008*side-dx*q[3]/q[4];
        rubber.push(q[0]+dx,y,q[2],q[3],q[4],q[5],0,0);
      }
      indices.push(start,start+1,start+2,start,start+2,start+3);
    }
    if(indices.length)parts.push(piece('Supra quarter window division','quarter-window rubber',2,[.020,.024,.027],rubber,indices));
    return parts;
  }

  function fuelSeam(body,side){
    const v=body.vertices,ix=body.indices,triangles=[];
    const cx=-1.113,cz=.803,rx=.106,rz=.083;
    for(let i=0;i<ix.length;i+=3){
      const a=8*ix[i],b=8*ix[i+1],c=8*ix[i+2];
      if(Math.max(v[a+1]*side,v[b+1]*side,v[c+1]*side)<.72||Math.max(v[a],v[b],v[c])<cx-rx||Math.min(v[a],v[b],v[c])>cx+rx||
        Math.max(v[a+2],v[b+2],v[c+2])<cz-rz||Math.min(v[a+2],v[b+2],v[c+2])>cz+rz)continue;
      const bx=v[b]-v[a],bz=v[b+2]-v[a+2],ex=v[c]-v[a],ez=v[c+2]-v[a+2],den=bx*ez-bz*ex;
      if(Math.abs(den)>1e-10)triangles.push({a,b,c,bx,bz,ex,ez,den});
    }
    const vertices=[],indices=[],count=48;
    for(let j=0;j<count;j++){
      const angle=2*Math.PI*j/count;
      for(const gap of [0,.0038]){
        const x=cx+(rx-gap)*Math.cos(angle),z=cz+(rz-gap*.80)*Math.sin(angle);
        let outer=-Infinity;
        for(const {a,b,c,bx,bz,ex,ez,den} of triangles){
          const dx=x-v[a],dz=z-v[a+2],u=(dx*ez-dz*ex)/den,t=(bx*dz-bz*dx)/den;
          if(u>=-1e-6&&t>=-1e-6&&u+t<=1.000001)outer=Math.max(outer,side*(v[a+1]+u*(v[b+1]-v[a+1])+t*(v[c+1]-v[a+1])));
        }
        if(!Number.isFinite(outer))return null;
        vertices.push(x,side*(outer+.0008),z,0,side,0,0,0);
      }
      const a=2*j,b=2*((j+1)%count);indices.push(a,b,a+1,a+1,b,b+1);
    }
    return piece('Supra right fuel flap seam','fuel flap gap',2,[.070,.067,.063],vertices,indices);
  }
  function prepare(data,right=-1){
    if(data?.id!=='supra'||data.primitives.some(p=>p.name==='Supra right fuel flap seam'))return data;
    const full=data.primitives.map(shapeTip),cabin=p=>p.name==='Object_19 | Object_20'&&p.materialName==='Glass.013';
    const glass=full.find(cabin),panes=glass&&windowParts(glass);
    function fit(parts){
      const result=parts.flatMap(p=>{
        if(!panes||!cabin(p))return [p];
        const rest=sideGlass(p).other,indices=new p.indices.constructor(rest);
        return [{...p,indices,triangles:indices.length/3},...panes];
      });
      const body=parts.find(p=>p.paint&&p.materialName==='body.012'),seam=body&&fuelSeam(body,right);
      return seam?[...result,seam]:result;
    }
    return {...data,primitives:fit(full),...(data.fallbackPrimitives?{fallbackPrimitives:fit(data.fallbackPrimitives.map(shapeTip))}:{})};
  }
  const api={prepare};root.SupraQuarterPanels=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
