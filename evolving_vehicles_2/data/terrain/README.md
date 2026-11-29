# Nordschleife terrain mesh

`de-20832-mesh.js` stores the static ground prepared for the 20.832 km course. The browser reads this file directly. It contains no triangulation library.

Run `npm ci` and `npm run build` in this directory after rebuilding the circuit and elevation data. The development dependency is [cdt2d](https://github.com/mikolalysenko/cdt2d), released under the MIT license.

The builder retains each outer road and kerb edge as a constraint. The adjoining ground shares those vertices at 0.07 m below the driving surface. Inside the footprint, the triangles follow the rendered pavement and both kerb strips. Bridge decks use the road profile, which includes the [documented DGM1 bridge corrections](../elevation/de-20832-dgm1.json).

The tourist return lane and the three ticket lanes use 29 surveyed longitudinal and transverse DGM1 sections. Ground chains follow the width of the access pavement, blend into the verge and meet the fixed kerb at the main straight.

Beyond the footprint the ground follows the 80 m DGM1 grid and selected points from the denser trackside transects. Sampling is densest on the shoulder, with wider spacing along and across the track farther away. Each interior edge has exactly two adjacent triangles. The builder rejects a seam, an unsupported index count or a degenerate face.

Positions contain x, y and elevation in metres as little-endian float64 triples. The little-endian uint16 indices use counterclockwise winding in the simulator's east/south plane. Consecutive face groups identify context ground, bank and road underlay. SHA-256 values identify the relief source file, compiled road edge coordinates and decoded mesh payload.

The packaged mesh contains 40,314 vertices and 80,252 triangles. Run `node --test de-20832-mesh.test.cjs` in this directory to check the source hashes, winding, full grid coverage, closed road seams and clearance under both banked concrete sections. The comparison against the original 1 m DGM1 tiles used 13,608 sample locations at six lateral offsets. The table gives absolute errors in metres for the 2,218 locations at each offset outside the corrected bridge crossings.

| Distance outside the kerb | Mean absolute error | 95th percentile |
| --- | ---: | ---: |
| 2 m | 0.14 | 0.47 |
| 8 m | 0.51 | 1.46 |
| 20 m | 0.55 | 1.84 |
| 40 m | 0.52 | 1.84 |
| 80 m | 0.75 | 2.61 |

Elevation and surrounding terrain derive from Rheinland-Pfalz DGM1. © GeoBasis-DE / LVermGeoRP 2026, dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]. [DGM1 product](https://geoshop.rlp.de/opendata-dgm1.html) · [Licence](https://www.govdata.de/dl-de/by-2-0) · [Local source and sampling metadata](../environment/overseas/de-20832-relief.json)

The road footprint derives from © OpenStreetMap contributors, ODbL 1.0. [Nordschleife relation](https://www.openstreetmap.org/relation/38566) · [Licence](https://opendatacommons.org/licenses/odbl/1-0/)
