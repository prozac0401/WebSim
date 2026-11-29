/* The stock F87 rear apron and rolled chrome tailpipes are in the source
 * mechanical atlas. Partition its existing triangles once at decode time. */
(function(root){
  'use strict';
  const finishes={
    lip:{material:3.4,color:[.84,.86,.87]},
    barrel:{material:3.36,color:[.23,.245,.25]},
    bore:{material:2,color:[.041,.038,.036]},
    apronEdge:{material:2,color:[.205,.215,.220]},
    apronRecess:{material:2,color:[.130,.138,.143]}
  };
  // Mouth centres measured at the four original outlets. The source pipes
  // are staggered in Z across the car, including within each pair.
  const outlets=[[-.41366,.28084],[-.31593,.28220],[.32799,.29119],[.42572,.29256]];

  function finishOf(p,source,at){
    if(source==='Side_radiator'||source==='Big_radiator')return 'radiator';
    if(source!=='Muffler'&&source!=='hood_hole')return null;
    const v=p.vertices,i=p.indices,a=i[at]*8,b=i[at+1]*8,c=i[at+2]*8;
    const x=(v[a]+v[b]+v[c])/3;
    if(source==='hood_hole'){
      if(x> -2.0)return null; // the other components are in the front bumper
      const nz=v[a+5]+v[b+5]+v[c+5];
      return nz>0?'apronEdge':'apronRecess';
    }
    // The silver lip extends only around the rolled edge. The first bend
    // 20 cm behind the mouth is visible through the centre of the open tube.
    if(Math.min(v[a],v[b],v[c])> -2.01)return 'bore';
    const y=(v[a+1]+v[b+1]+v[c+1])/3,z=(v[a+2]+v[b+2]+v[c+2])/3;
    const [cy,cz]=y<0?(y<-.365?outlets[0]:outlets[1]):(y<.377?outlets[2]:outlets[3]);
    const dy=y-cy,dz=z-cz;
    if(x< -2.19){
      const nx=(v[a+3]+v[b+3]+v[c+3])/3;
      return dy*dy+dz*dz>.0398*.0398||nx<-.52?'lip':'bore';
    }
    const radial=dy*(v[a+4]+v[b+4]+v[c+4])+dz*(v[a+5]+v[b+5]+v[c+5]);
    return radial>0?'barrel':'bore';
  }

  function compact(p,group,finish){
    const remap=new Map(),vertices=[],indices=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    for(const src of group.indices){
      let dst=remap.get(src);
      if(dst===undefined){
        dst=remap.size;remap.set(src,dst);
        const at=8*src;
        for(let a=0;a<8;a++)vertices.push(p.vertices[at+a]);
        for(let a=0;a<3;a++){bounds.min[a]=Math.min(bounds.min[a],p.vertices[at+a]);bounds.max[a]=Math.max(bounds.max[a],p.vertices[at+a]);}
      }
      indices.push(dst);
    }
    const Index=remap.size<=65535?Uint16Array:Uint32Array;
    const result={...p,vertices:new Float32Array(vertices),indices:new Index(indices),indexType:Index.BYTES_PER_ELEMENT,bounds,triangles:indices.length/3,
      sourceParts:group.sourceParts,name:group.sourceParts.map(s=>s.name).join(' | ')};
    if(finish==='radiator'){
      // The mechanical atlas is shared with the bright grille blades. Only
      // the cooling cores behind the original openings have a charcoal finish.
      result.stockIntakeBacking=true;result.material=2;result.color=p.color.map(c=>c*.24);
    }else if(finish)Object.assign(result,finishes[finish],{stockExhaustPart:finish,texture:null,textureIndex:undefined,paint:false});
    return result;
  }

  function split(p){
    const sources=p.sourceParts;
    if(p.stockIntakeBacking||p.stockExhaustPart||p.materialName!=='MAT_MECHS'||!sources?.some(s=>['Muffler','hood_hole','Side_radiator','Big_radiator'].includes(s.name))||
       sources.reduce((sum,s)=>sum+s.triangles,0)*3!==p.indices.length)return [p];
    const groups=new Map();
    let at=0;
    for(const source of sources){
      const end=at+3*source.triangles,counts=new Map();
      for(;at<end;at+=3){
        const finish=finishOf(p,source.name,at);
        if(!groups.has(finish))groups.set(finish,{indices:[],sourceParts:[]});
        groups.get(finish).indices.push(p.indices[at],p.indices[at+1],p.indices[at+2]);
        counts.set(finish,(counts.get(finish)||0)+1);
      }
      for(const [finish,triangles] of counts)groups.get(finish).sourceParts.push({...source,triangles});
    }
    if(groups.size===1&&groups.has(null))return [p];
    return Array.from(groups,([finish,group])=>compact(p,group,finish));
  }
  function prepare(data){
    if(data?.id!=='bmw_m2')return data;
    const result={...data};
    for(const lod of ['primitives','fallbackPrimitives'])if(data[lod])result[lod]=data[lod].flatMap(split);
    return result;
  }
  const api={prepare};root.BmwM2Exhaust=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
