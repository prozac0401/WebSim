/* Passive F87 rear corner reflectors fitted to the stock bumper recesses. */
(function(root){
  'use strict';
  // Height, lateral centre, and half-width along the taper of each recess (m).
  const profile=[
    [.380,.755,.010],[.389,.758,.018],[.404,.762,.022],[.455,.768,.023],
    [.510,.771,.024],[.570,.771,.023],[.629,.770,.021],[.644,.769,.018],[.651,.769,.010]
  ];
  const cross=[-1,-.73,0,.73,1];

  function bumperTriangles(parts){
    const triangles=[];
    for(const p of parts){
      if(!p.paint)continue;
      const v=p.vertices,idx=p.indices;
      for(let i=0;i<idx.length;i+=3){
        const a=idx[i]*8,b=idx[i+1]*8,c=idx[i+2]*8;
        if(Math.min(v[a],v[b],v[c])> -1.75||Math.min(v[a+2],v[b+2],v[c+2])>.66||
           Math.max(v[a+2],v[b+2],v[c+2])<.37||Math.max(Math.abs(v[a+1]),Math.abs(v[b+1]),Math.abs(v[c+1]))<.70)continue;
        const dy=v[b+1]-v[a+1],dz=v[b+2]-v[a+2],ey=v[c+1]-v[a+1],ez=v[c+2]-v[a+2],det=dy*ez-ey*dz;
        if(Math.abs(det)>1e-10)triangles.push([v[a],v[a+1],v[a+2],v[b]-v[a],dy,dz,v[c]-v[a],ey,ez,det]);
      }
    }
    return triangles;
  }

  function rearSurface(triangles,y,z){
    let back=Infinity;
    for(const [x0,y0,z0,dx,dy,dz,ex,ey,ez,det] of triangles){
      const u=((y-y0)*ez-(z-z0)*ey)/det,t=(dy*(z-z0)-dz*(y-y0))/det;
      if(u>=0&&t>=0&&u+t<=1)back=Math.min(back,x0+u*dx+t*ex);
    }
    return back;
  }

  function reflectors(parts){
    if(parts.some(p=>p.bumperReflector))return parts;
    const triangles=bumperTriangles(parts);
    if(!triangles.length)return parts;
    const rim=[],red=[];
    // Fit each LOD and each side independently, including the asymmetry of
    // the paint mesh. Both strips sit a few millimetres above the molding.
    for(const side of [-1,1]){
      const grid=profile.map(([z,center,width])=>cross.map(t=>{
        const y=side*(center+t*width),surface=rearSurface(triangles,y,z);
        return [surface-.0025-.002*(1-Math.abs(t)),y,z];
      }));
      if(grid.some(row=>row.some(v=>!Number.isFinite(v[0]))))continue;
      for(let i=0;i<grid.length-1;i++)for(let j=0;j<cross.length-1;j++){
        const a=grid[i][j],b=grid[i][j+1],c=grid[i+1][j],d=grid[i+1][j+1];
        const dst=i>0&&i<grid.length-2&&j>0&&j<cross.length-2?red:rim;
        dst.push([a,b,c],[c,b,d]);
      }
    }
    function surface(faces,kind,color){
      const vertices=[],indices=[];
      for(const [a,b,c] of faces){
        const u=b.map((v,i)=>v-a[i]),v=c.map((x,i)=>x-a[i]);
        let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        const order=n[0]<0?[a,b,c]:[a,c,b],scale=(n[0]<0?1:-1)/(Math.hypot(...n)||1);
        n=n.map(x=>x*scale);
        for(const point of order){indices.push(vertices.length/8);vertices.push(...point,...n,0,0);}
      }
      const bounds={min:[0,1,2].map(k=>Math.min(...faces.flat().map(v=>v[k]))),max:[0,1,2].map(k=>Math.max(...faces.flat().map(v=>v[k])))};
      return {name:'F87 rear reflector '+kind,bumperReflector:kind,material:2,paint:false,color,alpha:1,
        vertices:new Float32Array(vertices),indices:new Uint16Array(indices),indexType:2,triangles:indices.length/3,bounds};
    }
    return red.length?[...parts,surface(rim,'seal',[.085,.087,.089]),surface(red,'lens',[.66,.038,.055])]:parts;
  }

  // Each pair of stock tips shares a single scalloped opening. Trace the
  // molded diffuser lip at each lateral station so the upper seam joins the
  // actual edge in both LODs. The folded return masks the long pipe barrels.
  function attachDiffuser(parts){
    if(parts.some(p=>p.diffuserReturn))return parts;
    const stock=parts.filter(p=>p.stockExhaustPart==='apronEdge'||p.stockExhaustPart==='apronRecess');
    if(!stock.length)return parts;
    function seam(y){
      let best=null;
      for(const p of stock){
        const v=p.vertices,idx=p.indices;
        for(let i=0;i<idx.length;i+=3)for(let j=0;j<3;j++){
          const a=8*idx[i+j],b=8*idx[i+(j+1)%3];
          if((v[a+1]>y)===(v[b+1]>y))continue;
          const t=(y-v[a+1])/(v[b+1]-v[a+1]),x=v[a]+(v[b]-v[a])*t;
          if(!best||x<best[0])best=[x,y,v[a+2]+(v[b+2]-v[a+2])*t];
        }
      }
      return best;
    }
    // Measured origin and mouth positions preserve the native tilt across
    // the rear. The depth and width of the added lining are a photo fit.
    const throat=[
      [.152,null],[.178,.290],[.203,.270],[.229,.244],[.251,.239],[.259,.248],[.263,.281],
      [.270,.309],[.283,.328],[.300,.339],[.315,.343],[.419,.343],
      [.437,.339],[.454,.328],[.462,.309],[.469,.280],[.477,.247],
      [.490,.235],[.512,.236],[.540,.250],[.550,null]
    ];
    const vertices=[],indices=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    function quad(a,b,c,d){
      const u=b.map((x,k)=>x-a[k]),v=d.map((x,k)=>x-a[k]);
      const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const l=Math.hypot(...n);
      if(l<1e-10)return;
      const first=vertices.length/8;
      for(const pt of [a,b,c,d]){
        vertices.push(...pt,n[0]/l,n[1]/l,n[2]/l,0,0);
        for(let k=0;k<3;k++){bounds.min[k]=Math.min(bounds.min[k],pt[k]);bounds.max[k]=Math.max(bounds.max[k],pt[k]);}
      }
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    for(const side of [-1,1]){
      let previous=null;
      for(const [r,height] of throat){
        const y=.006+side*r,top=seam(y);
        if(!top)return parts;
        const z=height===null?top[2]-.004:height+.014*y;
        const mouth=Math.min(1,Math.max(0,(r-.228)/.031),Math.max(0,(.54-r)/.047));
        const outsideX=top[0]+.008,lipX=outsideX*(1-mouth)-2.193*mouth;
        const row=[[top[0]+.001,y,top[2]+.002],[lipX,y,z+.004],
          [lipX+.005,y,z],[-1.915,y,z+.016]];
        if(previous)for(let k=0;k<row.length-1;k++){
          if(side>0)quad(previous[k],row[k],row[k+1],previous[k+1]);
          else quad(row[k],previous[k],previous[k+1],row[k+1]);
        }
        previous=row;
      }
    }
    return [...parts,{name:'F87 rear diffuser outlet returns',diffuserReturn:true,material:2,paint:false,
      alpha:1,color:[.124,.130,.134],vertices:new Float32Array(vertices),indices:new Uint16Array(indices),
      triangles:indices.length/3,indexType:2,bounds}];
  }

  function prepare(data){
    if(data?.id!=='bmw_m2')return data;
    return {...data,primitives:attachDiffuser(reflectors(data.primitives)),
      ...(data.fallbackPrimitives?{fallbackPrimitives:attachDiffuser(reflectors(data.fallbackPrimitives))}:{})};
  }
  const api={prepare};root.BmwM2Bumpers=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
