// Keep the manufacturer's complete faces, UVs and normals for selected
// disconnected panels. Other faces retain the ordinary simplifier's indices.
export function preservePanelIndices(source, reduced, panelRanges) {
  const panels = [], vertices = new Set();
  for (const [first, end] of panelRanges) {
    if (!Number.isInteger(first) || !Number.isInteger(end) || first < 0 || end <= first || end * 3 > source.length)
      throw new RangeError('Factory panel face range is outside its source mesh.');
    for (const i of source.subarray(first * 3, end * 3)) {
      panels.push(i);
      vertices.add(i);
    }
  }
  const other = [];
  for (let t = 0; t < reduced.length; t += 3) {
    const a = reduced[t], b = reduced[t + 1], c = reduced[t + 2], panel = vertices.has(a);
    if (panel !== vertices.has(b) || panel !== vertices.has(c))
      throw new Error('Factory panel selection overlaps a neighbouring triangle.');
    if (!panel) other.push(a, b, c);
  }
  const joined = new Uint32Array(other.length + panels.length);
  joined.set(other);
  joined.set(panels, other.length);
  return joined;
}
