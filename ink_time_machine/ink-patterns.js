(function (root, build) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = build;
  else root.buildInkPattern = build;
})(globalThis, function buildInkPattern(kind, domain, repeats, bend) {
  'use strict';
  if (!['braid', 'lace', 'waves'].includes(kind)) return null;
  const n = Math.min(16, Math.max(3, Math.round(repeats) || 8));
  const b = Math.min(100, Math.max(0, Number(bend) || 0)) / 100;
  const tau = 2 * Math.PI, ring = Boolean(domain.innerRadius);
  // Equal samples for each strand leave 3,880 of 9,000 slots for hand drawing.
  // Geometry is independent of the random stream used for diffusion and brushes.
  const ink = [], samples = 1280;
  for (let c = 0; c < 4; c++) {
    const phase = tau * c / 4;
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1), u = t * tau, a = n * u + phase;
      let x, y;
      if (kind === 'waves' && !ring) {
        // Four interlaced waves spanning the width of the tank.
        x = 1.88 * (t - .5);
        y = .43 * Math.sin(a) + .40 * Math.sin(u + phase + b * Math.cos(a) * .70);
      } else {
        let angle, radial;
        if (kind === 'waves') {
          // On the annulus the same open strands sweep from the hub to the rim.
          angle = phase + u * n / 4 + b * .48 * Math.sin(n * u);
          radial = 2 * t - 1;
        } else if (kind === 'lace') {
          angle = u + (.10 + .33 * b) * Math.sin(a);
          radial = .77 * Math.cos(a) + .20 * Math.cos(2 * a);
        } else {
          angle = u + .16 * b * Math.sin(2 * a);
          radial = .73 * Math.sin(a) + .25 * b * Math.cos((n + 2) * u - phase);
        }
        const radius = ring ? .66 + .288 * radial : .56 + .39 * radial;
        x = radius * Math.cos(angle);
        y = radius * Math.sin(angle);
      }
      x *= domain.halfWidth;
      y *= domain.halfHeight;
      ink.push({ x, y, x0: x, y0: y, c, link: i > 0 });
    }
  }
  return ink;
});
