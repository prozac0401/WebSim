// The painted roof surround shares a material primitive with the fenders and
// rear quarters. Rebuild only upper panels whose boundary edges are present in
// both the original and the released mesh, keeping the seam watertight.
export function simplifyRoofSurround(simplifier,source,positions,stride,normals,target,error,flags){
 const [reduced,baseError]=simplifier.simplify(source,positions,stride,target,error,flags);
 const sourceFaces=source.length/3,parent=Int32Array.from({length:sourceFaces+reduced.length/3},(_,i)=>i);
 const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const join=(a,b)=>{parent[root(a)]=root(b);};
 const vertexCount=positions.length/stride,edges=new Map();
 for(const [indices,offset] of [[source,0],[reduced,sourceFaces]]){
  for(let i=0;i<indices.length;i+=3)for(let k=0;k<3;k++){
   const a=indices[i+k],b=indices[i+(k+1)%3],key=Math.min(a,b)*vertexCount+Math.max(a,b);
   let faces=edges.get(key);
   if(!faces){faces=[];edges.set(key,faces);}
   // Sign retains the orientation of this half-edge. Offset by one for face 0.
   faces.push((a<b?1:-1)*(offset+i/3+1));
  }
 }
 for(const faces of edges.values()){
  const shared=faces.some(f=>Math.abs(f)<=sourceFaces)&&faces.some(f=>Math.abs(f)>sourceFaces);
  // A surviving edge joins corresponding faces on its own side across the two
  // meshes. Else its neighbours are part of the same retriangulated patch.
  for(let i=1;i<faces.length;i++)for(let j=0;j<i;j++){
   if(!shared||Math.sign(faces[i])===Math.sign(faces[j]))join(Math.abs(faces[i])-1,Math.abs(faces[j])-1);
  }
 }
 const upper=new Set();
 for(let i=0;i<source.length;i+=3){
  const touchesRoof=source.subarray(i,i+3).every(index=>{
   const k=index*stride;
   // Source-local x spans the car, -y points up, and +z points forward.
   return Math.abs(positions[k])<.73&&positions[k+1]<-.543&&positions[k+2]>-1.48&&positions[k+2]<.14;
  });
  if(touchesRoof)upper.add(root(i/3));
 }
 const selected=[],unchanged=[];
 for(let i=0;i<source.length;i+=3)if(upper.has(root(i/3)))selected.push(source[i],source[i+1],source[i+2]);
 for(let i=0;i<reduced.length;i+=3)if(!upper.has(root(sourceFaces+i/3)))unchanged.push(reduced[i],reduced[i+1],reduced[i+2]);
 const [roof,roofError]=simplifier.simplifyWithAttributes(new Uint32Array(selected),positions,stride,normals,3,
  [.65,.65,.65],null,3*Math.floor(selected.length/3*.30),.0008,['LockBorder']);
 const result=new Uint32Array(unchanged.length+roof.length);
 result.set(unchanged);result.set(roof,unchanged.length);
 return [result,Math.max(baseError,roofError)];
}
