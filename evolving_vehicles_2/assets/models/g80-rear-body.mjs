// Build-time tangent fields for the MY26 G80's rear wheel openings and the
// recessed, painted face below its rear bumper step. Coordinates are metres
// in the packed model frame (forward, left, up).
const radii = [.403, .423, .434, .439, .445, .455, .475, .500, .535];
const angles = [-.6, -.4, -.2, 0, .2, .4, .6, .8, 1];
// Half-widths in mm sampled on the full-resolution door and quarter skins at
// these polar stations. Sample both sides beside the shut line, excluding the
// narrow rolled returns. The rapid change near radius .44 is the arch pressing.
const widths = [
  [951.56,952.04,952.21,952.13,952.06,951.77,951.26,950.08,947.87],
  [951.60,952.18,952.31,952.04,951.88,951.56,951.02,949.92,947.49],
  [951.55,952.08,952.10,951.90,951.66,951.27,950.74,949.51,947.16],
  [951.44,951.93,951.57,951.10,950.75,950.65,950.20,949.05,946.63],
  [950.80,950.36,949.13,948.68,948.95,949.39,949.38,948.38,945.92],
  [947.95,946.57,944.89,944.59,945.93,947.24,947.86,947.26,944.82],
  [942.32,939.91,937.49,937.46,940.16,943.26,945.25,945.16,942.98],
  [935.87,932.18,929.03,928.82,932.72,938.31,942.21,943.01,940.95],
  [926.62,920.77,915.29,914.45,920.44,929.96,937.60,940.33,938.67]
];

function cubic(knots, values, x) {
  if (x <= knots[0]) return values[0];
  const end = knots.length - 1;
  if (x >= knots[end]) return values[end];
  const b = knots.findIndex(k => k > x), a = b - 1;
  const before = Math.max(0,a-1), after = Math.min(end,b+1);
  const span = knots[b]-knots[a], u = (x-knots[a])/span;
  const m0 = (values[b]-values[before]) / (knots[b]-knots[before]);
  const m1 = (values[after]-values[a]) / (knots[after]-knots[a]);
  return (1-u)*(1-u)*((1+2*u)*values[a]+u*span*m0) +
    u*u*((3-2*u)*values[b]+(u-1)*span*m1);
}

function archWidth(x,z) {
  const dx=x+1.355, dz=z-.355, angle=Math.atan2(dx,dz);
  return .001*cubic(radii,widths.map(row=>cubic(angles,row,angle)),Math.hypot(dx,dz));
}

// Transverse sections through the source inset agree to within half a mm
// through the number plate and the lower strip below the reflectors.
function bumperDepth(y,z) {
  const s=y*y;
  return 2.497279 - s*(.091249+s*(.100204+.087767*s))
    - (z-.445)*(.256286+s*(.073366+.077388*s));
}

function ramp(a,b,value) {
  const t=Math.max(0,Math.min(1,(value-a)/(b-a)));
  return t*t*(3-2*t);
}
const unit=(x,y,z)=>{const l=Math.hypot(x,y,z);return [x/l,y/l,z/l];};

function crownWeight(x,z) {
  const radius=Math.hypot(x+1.355,z-.355), angle=Math.atan2(x+1.355,z-.355);
  return ramp(.404,.425,radius)*(1-ramp(.50,.533,radius)) *
    ramp(-.57,-.36,angle)*(1-ramp(.74,.96,angle))*(1-ramp(.826,.86,z));
}

function archNormal(x,y,z) {
  const h=.0005;
  return unit((archWidth(x-h,z)-archWidth(x+h,z))/(2*h),Math.sign(y),
    (archWidth(x,z-h)-archWidth(x,z+h))/(2*h));
}

function bumperNormal(y,z) {
  const s=y*y;
  return unit(-1,2*y*(.091249+2*.100204*s+3*.087767*s*s+
    (z-.445)*(.073366+2*.077388*s)),.256286+s*(.073366+.077388*s));
}

// Across the arch pressing a long flat triangle can interpolate two accurate
// vertex normals to a wrong reflection in its middle. Sample the tangent again
// inside these faces. Midpoints stay on their original edge, including the
// door gap, and both incident triangles use the same split.
function sampleArchTriangles(vertices, indices, archFaces) {
  const points = Array.from(vertices);
  let faces = indices, active = archFaces;
  for (let pass = 0; pass < 3; pass++) {
    const midpoints = new Map(), stride = points.length / 8;
    const edgeKey = (a,b) => Math.min(a,b)*stride + Math.max(a,b);
    function sampleEdge(a,b) {
      const key = edgeKey(a,b);
      if (midpoints.has(key)) return;
      const start = a*8, end = b*8;
      const dx = points[start]-points[end], dz = points[start+2]-points[end+2];
      if (dx*dx + dz*dz <= .014*.014) return;
      const mid = Array.from({length:8}, (_,k) => (points[start+k]+points[end+k])/2);
      const [x,y,z] = mid, weight = crownWeight(x,z);
      if (weight < .02) return;
      const target = archNormal(x,y,z);
      const normal = unit(...target.map((n,i) => (1-weight)*mid[i+3] + weight*n));
      midpoints.set(key,points.length/8);
      points.push(x,y,z,...normal,mid[6],mid[7]);
    }
    for (const i of active) {
      const a=faces[i], b=faces[i+1], c=faces[i+2];
      sampleEdge(a,b); sampleEdge(b,c); sampleEdge(c,a);
    }
    if (!midpoints.size) break;
    const next = [], nextActive = new Set();
    for (let i=0; i<faces.length; i+=3) {
      const a=faces[i], b=faces[i+1], c=faces[i+2];
      const ab=midpoints.get(edgeKey(a,b)), bc=midpoints.get(edgeKey(b,c)), ca=midpoints.get(edgeKey(c,a));
      const first = next.length;
      if (ab && bc && ca) next.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
      else if (ab && bc) next.push(ab,b,bc, a,ab,bc, a,bc,c);
      else if (bc && ca) next.push(bc,c,ca, b,bc,ca, b,ca,a);
      else if (ca && ab) next.push(ca,a,ab, c,ca,ab, c,ab,b);
      else if (ab) next.push(a,ab,c, ab,b,c);
      else if (bc) next.push(b,bc,a, bc,c,a);
      else if (ca) next.push(c,ca,b, ca,a,b);
      else next.push(a,b,c);
      if (active.has(i)) for (let j=first; j<next.length; j+=3) nextActive.add(j);
    }
    faces = next; active = nextActive;
  }
  return {vertices:Float32Array.from(points), indices:Uint32Array.from(faces)};
}

export function refineG80RearBody(part) {
  const raw=Buffer.from(part.vertices,'base64'), order=Buffer.from(part.indices,'base64');
  const v=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4);
  const Index=part.indexType===2?Uint16Array:Uint32Array;
  const ix=new Index(order.buffer,order.byteOffset,order.length/part.indexType);
  const out=Uint32Array.from(ix), extra=[], splits=new Map(), archFaces=new Set();
  for(let t=0;t<ix.length;t+=3){
    const a=ix[t]*8,b=ix[t+1]*8,c=ix[t+2]*8;
    const x=(v[a]+v[b]+v[c])/3,y=(v[a+1]+v[b+1]+v[c+1])/3,z=(v[a+2]+v[b+2]+v[c+2])/3;
    const arch=x>-1.7 && x<-.89 && Math.abs(y)>.85 && z>.60 && z<.865;
    const inset=x<-2.38 && Math.abs(y)<.72 && z>.412 && z<.601;
    if(!arch&&!inset)continue;
    const field=arch?archWidth(x,z):bumperDepth(y,z);
    if(Math.abs(field-(arch?Math.abs(y):-x))>(arch?.0035:.0022))continue;
    if(arch&&crownWeight(x,z)===0)continue;
    // Select by geometric face direction. At each roll the narrow return keeps
    // its own shading, even where the export used one vertex for both faces.
    const ex=v[b]-v[a],ey=v[b+1]-v[a+1],ez=v[b+2]-v[a+2];
    const fx=v[c]-v[a],fy=v[c+1]-v[a+1],fz=v[c+2]-v[a+2];
    const n=unit(ey*fz-ez*fy,ez*fx-ex*fz,ex*fy-ey*fx);
    const expected=arch?archNormal(x,y,z):bumperNormal(y,z);
    if(!(Math.abs(n[0]*expected[0]+n[1]*expected[1]+n[2]*expected[2])>=.96))continue;
    if(arch)archFaces.add(t);
    for(let k=t;k<t+3;k++){
      const old=ix[k],p=old*8,px=v[p],py=v[p+1],pz=v[p+2];
      const w=arch?crownWeight(px,pz):(1-ramp(.64,.715,Math.abs(py)));
      if(w<.001)continue;
      if(!splits.has(old)){
        const f=arch?archNormal(px,py,pz):bumperNormal(py,pz);
        const m=unit((1-w)*v[p+3]+w*f[0],(1-w)*v[p+4]+w*f[1],(1-w)*v[p+5]+w*f[2]);
        splits.set(old,(v.length+extra.length)/8);
        extra.push(px,py,pz,...m,v[p+6],v[p+7]);
      }
      out[k]=splits.get(old);
    }
  }
  if(!extra.length)throw Error('G80 rear exterior sheets were not found.');
  const all=new Float32Array(v.length+extra.length);all.set(v);all.set(extra,v.length);
  const sampled=sampleArchTriangles(all,out,archFaces);
  return {...part,triangles:sampled.indices.length/3,indexType:sampled.indices.BYTES_PER_ELEMENT,
    vertices:Buffer.from(sampled.vertices.buffer).toString('base64'),
    indices:Buffer.from(sampled.indices.buffer).toString('base64')};
}
