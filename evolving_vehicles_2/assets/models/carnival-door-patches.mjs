// Build-time restoration of the continuous lower door pressings in Kia's KA4 mesh.
export function restoreLowerDoor(source, reduced, seeds, isLower) {
  // The outer sheet shares its material with the door jamb and window frame.
  const parent = Array.from({length: Math.max(...source) + 1}, (_, i) => i);
  function root(set, i) {
    while (set[i] !== i) {
      set[i] = set[set[i]];
      i = set[i];
    }
    return i;
  }
  for (let i = 0; i < source.length; i += 3) {
    const a = root(parent, source[i]);
    parent[root(parent, source[i + 1])] = a;
    parent[root(parent, source[i + 2])] = a;
  }
  const skins = new Set(seeds.map(t => root(parent, source[t * 3])));
  const onSkin = i => skins.has(root(parent, i));

  // Both triangulations refer to the same original vertex attributes. Where
  // an edge survives, the upper and lower surfaces can meet without seams.
  // Across all other edges we must swap entire connected patches together.
  const offset = source.length / 3;
  const patches = Array.from({length: offset + reduced.length / 3}, (_, i) => i);
  const edges = new Map();
  for (const [mesh, indices] of [source, reduced].entries()) {
    for (let i = 0; i < indices.length; i += 3) {
      if (!onSkin(indices[i])) continue;
      for (let corner = 0; corner < 3; corner++) {
        const a = indices[i + corner], b = indices[i + (corner + 1) % 3];
        const key = Math.min(a, b) * parent.length + Math.max(a, b);
        if (!edges.has(key)) edges.set(key, [[], []]);
        edges.get(key)[mesh].push({face: i / 3 + mesh * offset, forward: a < b});
      }
    }
  }
  for (const [original, simplified] of edges.values()) {
    if (original.length && simplified.length) {
      for (const a of original) for (const b of simplified) {
        if (a.forward === b.forward) patches[root(patches, b.face)] = root(patches, a.face);
      }
    } else {
      const faces = original.length ? original : simplified;
      for (const b of faces.slice(1)) patches[root(patches, b.face)] = root(patches, faces[0].face);
    }
  }
  const restore = new Set();
  for (let i = 0; i < source.length; i += 3) {
    if (onSkin(source[i]) && source.subarray(i, i + 3).some(isLower)) restore.add(root(patches, i / 3));
  }
  const result = [];
  for (let i = 0; i < reduced.length; i += 3) {
    if (!restore.has(root(patches, offset + i / 3))) result.push(...reduced.subarray(i, i + 3));
  }
  for (let i = 0; i < source.length; i += 3) {
    if (restore.has(root(patches, i / 3))) result.push(...source.subarray(i, i + 3));
  }
  return Uint32Array.from(result);
}
