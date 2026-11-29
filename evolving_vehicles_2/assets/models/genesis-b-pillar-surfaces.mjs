// Metric y(x,z) crowns fitted to the visible B-pillar skins in the original
// G70 artist mesh and G80 manufacturer assembly. x,z are measured from
// (-0.23,1.12). Each fit uses >13,000 samples and excludes the folded edges.
const profiles = {
  g70: {top: 1.29408, centerY: .00075, crown: [.72789,-.00419,-.51196,-.05362,.10346,-.39085,-.52057]},
  g80: {top: 1.39208, centerY: .000003, crown: [.77762,.01413,-.37695,-.01819,.00090,-.47232,-.18555]}
};

function decode(text, Type) {
  const bytes = Buffer.from(text, 'base64');
  return new Type(bytes.buffer, bytes.byteOffset, bytes.length / Type.BYTES_PER_ELEMENT);
}
const encode = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');

// In the artist source the rear B-pillar appliques are mirrored about y=.00077.
// The very low reduction collapsed nearly two thirds of the left skin. Its
// right-hand counterpart retains the complete profile and both folded returns.
function restoreLowG70Cover(part) {
  const v=decode(part.vertices,Float32Array), ix=decode(part.indices,Uint16Array);
  const values=[], bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
  for (const side of [1,-1]) for (let i=0;i<ix.length;i+=3) {
    if (v[ix[i]*8+1] < 0) continue;
    const face=side>0 ? [ix[i],ix[i+1],ix[i+2]] : [ix[i],ix[i+2],ix[i+1]];
    for (const index of face) {
      const corner=Array.from(v.subarray(index*8,index*8+8));
      if (side<0) {
        corner[1]=Math.fround(.00154-corner[1]);
        corner[4]=-corner[4];
      }
      for (let k=0;k<3;k++) {
        bounds.min[k]=Math.min(bounds.min[k],corner[k]);
        bounds.max[k]=Math.max(bounds.max[k],corner[k]);
      }
      values.push(...corner);
    }
  }
  const indices=Uint16Array.from({length:values.length/8},(_,i)=>i);
  return {...part,bounds,triangles:indices.length/3,vertices:encode(Float32Array.from(values)),indices:encode(indices)};
}

export function refineGenesisBPillar(id, part) {
  const selected = id === 'g70' ? part.exteriorRole === 'b-pillar'
    : id === 'g80' && part.name === '82250T1000_1' && part.materialName === 'S_GARNISH_923';
  if (!selected) return part;
  if (id === 'g70' && part.name === 'Object_39' && part.triangles === 198 && part.bounds.max[2] < 1.285)
    part = restoreLowG70Cover(part);
  const profile = profiles[id], [a,b,c,d,e,f,g] = profile.crown;
  const v = decode(part.vertices, Float32Array);
  const ix = decode(part.indices, part.indexType === 2 ? Uint16Array : Uint32Array);
  // The G70 fallback is mounted on a different ground plane and its longer
  // triangles span a wider arc of the same skin.
  const mount = profile.top - part.bounds.max[2], coarse = id === 'g70' && mount > .01;
  const samples = Array.from({length: v.length / 8}, (_, index) => {
    const i = index * 8;
    if (v[i] < -.38 || v[i] > -.065) return null; // Exclude quarter dividers and mirror sails.
    const x = v[i] + .23, z = v[i+2] + mount - 1.12;
    const y = v[i+1] - profile.centerY;
    const depth = a+b*x+c*z+d*x*x+e*x*z+f*z*z+g*z*z*z;
    if (Math.abs(Math.abs(y)-depth) > (coarse ? .012 : .0035)) return null;
    const nx = -(b+2*d*x+e*z), nz = -(c+e*x+2*f*z+3*g*z*z);
    const length = Math.hypot(nx,1,nz);
    return [nx/length, Math.sign(y)/length, nz/length];
  });

  // Classify by winding and geometric tangent, independently of the damaged
  // shading normals. The narrow bevels and the back of the panel keep their normals.
  const outside = new Uint8Array(ix.length / 3), usedByReturn = new Uint8Array(samples.length);
  for (let i = 0; i < ix.length; i += 3) {
    const ia = ix[i], ib = ix[i+1], ic = ix[i+2];
    if (samples[ia] && samples[ib] && samples[ic]) {
      const A = ia*8, B = ib*8, C = ic*8;
      const x1=v[B]-v[A], y1=v[B+1]-v[A+1], z1=v[B+2]-v[A+2];
      const x2=v[C]-v[A], y2=v[C+1]-v[A+1], z2=v[C+2]-v[A+2];
      const nx=y1*z2-z1*y2, ny=z1*x2-x1*z2, nz=x1*y2-y1*x2;
      const tangent = samples[ia].map((n,k) => n+samples[ib][k]+samples[ic][k]);
      const dot = nx*tangent[0]+ny*tangent[1]+nz*tangent[2];
      outside[i/3] = dot > (coarse ? .93 : .98)*Math.hypot(nx,ny,nz)*Math.hypot(...tangent);
    }
    if (!outside[i/3]) usedByReturn[ia] = usedByReturn[ib] = usedByReturn[ic] = 1;
  }

  const vertices = Array.from(v), corrected = new Map();
  const faces = new Uint32Array(ix);
  for (let i = 0; i < faces.length; i++) {
    if (!outside[Math.floor(i/3)]) continue;
    const index = ix[i];
    if (!corrected.has(index)) {
      let target = index;
      if (usedByReturn[index]) {
        target = vertices.length / 8;
        vertices.push(...v.subarray(index*8, index*8+8));
      }
      corrected.set(index, target);
      for (let k=0; k<3; k++) vertices[target*8+3+k] = samples[index][k];
    }
    faces[i] = corrected.get(index);
  }
  const Index = vertices.length/8 < 65536 ? Uint16Array : Uint32Array;
  return {...part, vertices: encode(Float32Array.from(vertices)), indices: encode(Index.from(faces)), indexType: Index.BYTES_PER_ELEMENT};
}
