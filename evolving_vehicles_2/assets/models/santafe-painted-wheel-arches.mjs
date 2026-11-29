// SantaFe-2.glb has disconnected paint skins in a single ZGE primitive.
// The wheel openings span the fenders, door ends and bumper corners. The
// ordinary position-only reduction blends the outer face into their returns.
// Face ranges refer to the welded manufacturer mesh, with exclusive ends.
const bodySide = {
  faces: 135708,
  sheets: [
    [[48805, 53204], [135699, 135700]],    // front bumper corner
    [[58841, 61496], [135697, 135698]],    // rear bumper corner
    [[87975, 95466]],                     // front fender
    [[99728, 110043]],                    // rear door
    [[127387, 135684], [135693, 135694]],  // front door
  ],
};

const nodes = new Map([
  ['71122P6000_001', bodySide],
  ['71122P6000_002', bodySide],
  ['71122P6000_001.001', {
    faces: 15506,
    sheets: [[[4714, 13784]]], // quarter panel around the fuel flap
    full: [[1361, 2847], [15504, 15505]], // small, separately stamped flap
  }],
  ['71122P6000_001.003', { faces: 8560, sheets: [[[496, 8560]]] }],
]);

export function refineSantaFePaintedArches(nodeName, primitive, source, reduced, simplifier) {
  const panel = nodes.get(nodeName);
  if (!panel || primitive.getMaterial()?.getName() !== 'ZGE') return reduced;
  if (source.length !== panel.faces * 3) throw new Error('Recheck Santa Fe painted arch source ' + nodeName);

  const positions = primitive.getAttribute('POSITION').getArray();
  const normals = primitive.getAttribute('NORMAL').getArray();
  const selected = new Uint8Array(positions.length / 3);
  const replacements = [];
  function sheetIndices(ranges) {
    const indices = new Uint32Array(ranges.reduce((count, [a, b]) => count + 3 * (b - a), 0));
    let offset = 0;
    for (const [a, b] of ranges) {
      const faces = source.subarray(a * 3, b * 3);
      for (const index of faces) selected[index] = 1;
      indices.set(faces, offset);
      offset += faces.length;
    }
    return indices;
  }
  for (const ranges of panel.sheets) {
    const sheet = sheetIndices(ranges);
    // Keep each panel's actual open edge. Normal-aware error preserves the
    // square shoulders and the original roundover between the faces.
    const target = Math.floor(sheet.length / 3 * .32) * 3;
    const [result] = simplifier.simplifyWithAttributes(sheet, positions, 3, normals, 3,
      [.8, .8, .8], null, target, .00035, ['LockBorder']);
    replacements.push(result);
  }
  if (panel.full) replacements.push(sheetIndices(panel.full));

  const others = [];
  for (let i = 0; i < reduced.length; i += 3) {
    const a = reduced[i], b = reduced[i + 1], c = reduced[i + 2];
    if (selected[a] !== selected[b] || selected[a] !== selected[c])
      throw new Error('Santa Fe painted arch overlaps an adjacent part of ' + nodeName);
    if (!selected[a]) others.push(a, b, c);
  }
  const result = new Uint32Array(replacements.reduce((length, sheet) => length + sheet.length, others.length));
  result.set(others);
  let offset = others.length;
  for (const sheet of replacements) {
    result.set(sheet, offset);
    offset += sheet.length;
  }
  return result;
}
