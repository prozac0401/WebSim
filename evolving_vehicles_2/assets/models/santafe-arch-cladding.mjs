// Welded factory face ranges from the Santa Fe MX5 stock option. Each range is
// half-open. Some islands have a closing triangle at the end of the primitive.
// Preserve the front arch, rear door and quarter arch, their bevels/returns,
// and the short connectors at the bumper and sill. The original split between
// moving and fixed trim is part of the wheel-opening contour.
export const santaFeArchCladding = [
  {
    node: 'Object101', material: 'E_Cladding_Black_A_1.001', sourceFaces: 29125,
    ranges: [
      [13814, 14087], [17066, 17569], [17744, 17883], [18753, 20694],
      [20877, 21056], [23902, 25306], [25645, 25700], [25702, 28589],
      [28745, 28998], [29000, 29005], [29015, 29020], [29022, 29027],
      [29030, 29032], [29042, 29043], [29044, 29047], [29059, 29060],
      [29061, 29062], [29073, 29074]
    ]
  },
  {
    node: 'Object143', material: 'E_Cladding_Black_A_1.001', sourceFaces: 28672,
    ranges: [
      [13361, 13634], [16613, 17116], [17291, 17430], [18300, 20241],
      [20424, 20603], [23449, 24463], [24464, 24465], [24466, 24853],
      [25192, 25247], [25249, 28136], [28292, 28545], [28547, 28552],
      [28562, 28567], [28569, 28574], [28577, 28579], [28589, 28590],
      [28591, 28594], [28606, 28607], [28608, 28609], [28620, 28621]
    ]
  },
  ...['fender_caligraphy_010', 'fender_caligraphy_014'].map(node => ({
    node, material: 'E_Cladding_Black_A_2.001', sourceFaces: 6540,
    ranges: [
      [543, 1202], [3392, 3642], [4006, 4207], [4491, 4577],
      [6525, 6526], [6538, 6539]
    ]
  }))
];
