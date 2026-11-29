# 서킷 데이터와 재현 범위

이 시뮬레이터는 국내 코스와 독일 노르트슐라이페에 [OpenStreetMap](https://www.openstreetmap.org/copyright), 몬차·실버스톤·스파에 Tomislav Bacinger의 [f1-circuits](https://github.com/bacinger/f1-circuits) 공개 지도 좌표를 사용합니다. 원본의 도로 좌표를 이용하며, 임의로 그린 경로를 실제 서킷 데이터로 표시하지 않습니다. 지도 자료는 비공식이며 운영사나 Formula 1의 인증 측량 데이터가 아닙니다.

## 국내 OpenStreetMap 자료

- 출처와 저작권: © OpenStreetMap contributors
- 데이터 라이선스: [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), 로컬 사본 [data/LICENSE.ODbL-1.0.txt](data/LICENSE.ODbL-1.0.txt)
- 국내 원본: [data/kr-osm/korea-raceways.raw.json](data/kr-osm/korea-raceways.raw.json)
- 쿼리와 취득 정보: [data/kr-osm/acquisition.json](data/kr-osm/acquisition.json)
- 해당 원본에서 추출·연결한 국내 GeoJSON 및 메타데이터는 `data/kr-osm/`에 공개하며, 이 OSM 파생 데이터도 ODbL 1.0으로 제공합니다. 용인 경로는 정확히 일치하는 끝점으로 연결했습니다. 영암 GP 경로의 복귀 접점에는 원본 사이 약 0.98 m 차이가 있어 두 좌표를 모두 보존한 짧은 연결 구간을 추가했습니다. 추출기는 1.5 m보다 큰 차이는 오류로 처리합니다. 해당 처리와 원 좌표는 [kic-derivation.json](data/kr-osm/kic-derivation.json)에 기록했습니다. 피트 레인과 임의의 지름길을 사용하지 않습니다.

국내 범위는 자동차 경주장과 드라이빙 체험 코스를 구분합니다. BMW·HMG는 체험 시설이고, 포천은 자동차 주행·시승 행사에 활용되는 경주장입니다. [AWAK 주최자 기록](https://www.awak.or.kr/article/view/awak202301190001)에서 2023-01-17 실차 테스트 사용을 확인했으며, 이를 현재 정기 개방 시간이나 모든 날의 일반 공개를 보증하는 자료로 확대하지 않습니다. 카트 전용장, 원형 선회 시험장, 일반인 대상이 아닌 차량 시험장 전체, 철거된 임시 도심 코스는 이 자동차 서킷 목록에 포함하지 않습니다. 공개 지도만으로 모든 시설의 이용 조건이나 모든 단축 코스를 보증할 수는 없습니다.

각 코스의 `sourceUrl`과 `sourceWayIds` 또는 `ways`는 원본 OSM 도로를 가리킵니다. `localDataUrl`은 원본 좌표 파일이고, `lengthSourceUrl`은 길이 출처입니다. `lengthKind: "geometry-estimate"`인 코스는 OSM 경로에서 측정한 거리를 표시합니다. 운영사가 공표한 최장 코스와 OSM에 기록된 경로 길이가 다르면 그 차이를 `sourceNote`와 `referenceLengthM`으로 남기며, 일치하지 않는 경로를 공표 길이에 강제로 맞추지 않습니다. 포천의 3.159 km는 개장 당시 현장 취재 기사의 제원이며 현재 운영사의 확인값은 아닙니다.

| 국내 코스 | 주행 거리 | 길이 기준 |
| --- | ---: | --- |
| 용인 에버랜드 스피드웨이 | 4,346 m | KARA 공표 제원 |
| 인제 스피디움 | 3,908 m | KARA 공표 제원 |
| 영암 코리아 인터내셔널 GP | 5,615 m | 운영사 공표 제원 |
| 영암 코리아 인터내셔널 상설 | 3,027 m | OSM 경로 측정, 공표 참고값 3,040 m |
| 태백 스피드웨이 | 2,322 m | OSM 경로 측정, KARA 참고값 2,500 m |
| 인천 BMW 드라이빙 센터 | 2,486 m | OSM 경로 측정, 운영사 최장 코스 참고값 2,600 m |
| 태안 HMG 마른 노면 서킷 | 3,400 m | 운영사 공표 제원, 고속주회로와 별개 |
| 포천 레이스웨이 | 3,159 m | 개장 당시 현장 취재 제원. 주행·시승 행사 활용 코스이며 길이 출처와 행사 사용 근거를 구분 |

## 뉘르부르크링 노르트슐라이페

독일 노르트슐라이페 본선 53개 구간을 OSM 노드 ID가 일치하는 순서로 연결해 시계 방향으로 닫았습니다. 첫 좌표는 지도에 표시된 T13 출발·결승 지점에서 9.56 m 떨어진 본선 노드입니다. 원래 중심선의 수평거리는 20,746.16 m이며 EV2는 운영사가 발표한 풀랩 길이 20,832 m를 적용합니다. [OSM 경로](https://www.openstreetmap.org/relation/38566) · [T13 표지](https://www.openstreetmap.org/node/344795876) · [운영사 기록 기준](https://nuerburgring.de/info/nuerburgring/records?locale=en)

본선 좌표 1,067개와 폐루프 끝점, 구간별 OSM 버전과 폭을 GeoJSON에 보관했습니다. EV2에서 적용한 일정한 폭 8.66 m는 구간별 지도 폭 7–12 m의 거리 가중 평균입니다. 중심선 데이터는 © OpenStreetMap contributors, ODbL 1.0으로 제공합니다. [로컬 GeoJSON](data/osm/de-20832.geojson) · [라이선스](data/LICENSE.ODbL-1.0.txt)

## 해외 f1-circuits 자료

- 고정 버전: `394d8fbe70ef2c0b0c8d23ff7bee61fa09606055`
- 가져온 날짜: 2026-10-14
- 저작권: Copyright (c) 2019-2025 Tomislav Bacinger
- 라이선스: [MIT 원문](https://github.com/bacinger/f1-circuits/blob/394d8fbe70ef2c0b0c8d23ff7bee61fa09606055/LICENSE.md), 로컬 사본: [data/LICENSE.f1-circuits.txt](data/LICENSE.f1-circuits.txt)

| 서킷 | 공표 랩 길이 | 지도 원본 | 길이 확인 |
| --- | ---: | --- | --- |
| 몬차 | 5,793 m | [it-1922.geojson](https://github.com/bacinger/f1-circuits/blob/394d8fbe70ef2c0b0c8d23ff7bee61fa09606055/circuits/it-1922.geojson) | [Formula 1](https://www.formula1.com/en/information/italy-autodromo-nazionalemonza.FiJN1jnQlRLeHqOxIt13m) |
| 실버스톤 | 5,891 m | [gb-1948.geojson](https://github.com/bacinger/f1-circuits/blob/394d8fbe70ef2c0b0c8d23ff7bee61fa09606055/circuits/gb-1948.geojson) | [Formula 1](https://www.formula1.com/en/information/great-britain-silverstone-circuit.2DtFVI1FjkYgLVdGhbAIv0) |
| 스파 프랑코르샹 | 7,004 m | [be-1925.geojson](https://github.com/bacinger/f1-circuits/blob/394d8fbe70ef2c0b0c8d23ff7bee61fa09606055/circuits/be-1925.geojson) | [Formula 1](https://www.formula1.com/en/information/belgium-circuit-de-spa-francorchamps.3LltuYaAXVRU8iezEsjzGw) |

원본 해외 세 GeoJSON은 `data/`에 그대로 보관합니다. 이 MIT 자료의 원래 라이선스는 유지됩니다. OSM 자료는 위의 별도 ODbL 출처와 라이선스를 따릅니다.

## 실제 지형 고도 자료

국내 8개 코스와 해외 4개 서킷의 공통 기초 자료는 **Copernicus DEM 2021 GLO-90**입니다. 고도는 90 m 해상도의 지표면 모델(DSM)이며 EGM2008 지오이드 기준 미터 단위입니다. 자료의 2021은 배포판을 의미하며, 주요 관측은 2011–2015년에 이루어졌습니다. [Open-Meteo Elevation API](https://open-meteo.com/en/docs/elevation-api), [Copernicus 자료 설명](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM), [자료 DOI](https://doi.org/10.5270/ESA-c5d3d65)

- 2026-10-14에 기존 11개 코스의 1,703개 좌표를 조회했고, 2026-11-28에 노르트슐라이페의 1,128개 좌표를 추가했습니다. 전체 고유 조회 좌표는 2,831개입니다.
- 원본 GeoJSON은 그대로 보존합니다. 모든 원본 점을 유지하고 긴 선분에 같은 직선 위의 점을 추가해 조회 간격을 75 m 이하로 줄였습니다. 긴 직선 중간의 지형 변화도 조회하기 위한 처리입니다.
- [data/elevation/acquisition.json](data/elevation/acquisition.json)에 요청·라이선스·변환 정보를 기록합니다. 같은 폴더의 `open-meteo-*.raw.json`은 실제 요청 URL, 좌표, 취득 시각과 API 원 응답을 보존합니다. 코스별 JSON은 각 좌표와 고도 배열, 원본과 보간 좌표의 SHA-256 해시를 포함합니다. 누락된 고도를 생성하거나 다른 값으로 대신하지 않습니다.
- 시뮬레이션은 먼저 좌표와 고도를 같은 비율로 보간합니다. 원본 DEM 셀의 단차가 수 미터 구간의 급경사로 바뀌지 않도록 **고도만 거리 기준 주기 Gaussian σ=90 m, 범위 ±270 m로 평활화**합니다. 경로 평면 좌표는 이 고도 필터로 변하지 않으며, 원 응답도 수정하지 않습니다. 출발선을 가로지르는 구간도 같은 주기 필터를 적용합니다.
- 이 필터는 90 m 자료를 주행에 활용하기 위한 모델 근사입니다. DSM에는 수목·건물·과거 지형이 포함될 수 있으므로 실제 노면 측량, 교량 상판 높이, 캠버나 세부 요철을 재현하지 않습니다. 특히 태백처럼 산지의 경계에 있는 코스는 도로와 주변 지형의 차이가 고저차에 영향을 줄 수 있습니다.

주행에 사용하는 고도에서 경사를 구해 오르막·내리막 중력, 제동 거리와 타이어 수직 하중에 반영합니다. 가로 방향 거리만 코스에 기록된 길이로 보정하며 고도 자체를 확대하지 않습니다. 표시되는 고도 범위·상승량·프로필은 평활화한 모형 값입니다. 3차원 곡선의 미세한 거리 증가, 수직 곡률에 따른 서스펜션 하중, 공기 밀도의 고도 변화는 계산하지 않습니다. 고도 자료가 없는 별도 입력은 ‘고도 자료 없음’으로 남기며 0 m로 표시하지 않습니다.

Open-Meteo 제공 자료는 [CC BY 4.0](https://open-meteo.com/en/licence), Copernicus DEM 원 자료는 해당 무료 이용 라이선스와 출처 표시 조건을 따릅니다. 두 제공자 모두 표시합니다: **Open-Meteo / Copernicus DEM GLO-90 (2021), European Union and ESA**. 가공된 고도에 대한 원 자료 고지문은 다음과 같으며 코스별 메타데이터에도 보존합니다.

> produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved

### 노르트슐라이페의 실측 산지 지형과 주행 고도

라인란트팔츠 측량청의 2025년 DGM1 GeoTIFF 70개에서 1 m 격자 지면 고도를 추출했습니다. 좌표계는 ETRS89/UTM 32N, 높이는 DHHN2016 기준입니다. 중심선은 4 m 간격으로 표본화해 6 m 거리 기준으로 평활화했습니다. 지면만 측정한 교량 5곳은 양 끝 접속부 사이를 보간했습니다. 주행 노면의 높이는 334.85–627.38 m입니다. © GeoBasis-DE / LVermGeoRP 2026, dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]. [DGM1 공개 자료](https://geoshop.rlp.de/opendata-dgm1.html), [이용 조건](https://www.govdata.de/dl-de/by-2-0), [원본 타일·해시·가공 기록](data/elevation/de-20832-dgm1.json)

도로 양쪽 사면은 한 바퀴를 따라 약 10 m마다 채취한 2,084개 단면으로 표현합니다. 각 단면에는 중심과 양옆 5·6.5·8·10·14·20·40·80·160 m 지점이 들어 있습니다. 먼 산과 골짜기는 코스 경계에서 최소 960 m까지 80 m 격자로 표본화했습니다. [주변 지형의 표본과 좌표](data/environment/overseas/de-20832-relief.json)

카루셀 두 곳은 주 측량청의 20 cm 정사영상에서 밝은 콘크리트 판재의 안쪽과 바깥쪽을 식별해 DGM1 높이 차를 계산했습니다. 큰 카루셀에서 가장 가파른 횡단 표본은 바깥쪽이 약 18.1°, 작은 카루셀은 약 13.5° 높습니다. 이는 서로 다른 위치와 시점의 영상·지형 격자를 맞춰 추정한 각도입니다. [판재별 표본 좌표·고도·경사](data/elevation/de-20832-karussell-banking.json)

### 태백 첫 오르막의 추정 노면 조정

2026-10-19부터 태백에는 [taebaek-elevation-profile.js](taebaek-elevation-profile.js)의 별도 노면 조정을 적용합니다. 기존 90m DEM 평활화만으로는 첫 급코너의 중심선 경사가 약23%에 이르렀고, 코너 안쪽을 지나는 차체의 기울기 변화가 증폭됐습니다. 코너 중심선500–590m의 양의 높이 상승을85% 줄이고, 400–500m와590–680m에서 완만하게 연결해 제거한 상승분을50–480m 접근 구간에 분산합니다. 출발 직후0–50m의 고도는 그대로 유지합니다. 전환과 분산 가중치는 양끝의1·2차 미분이0이 되도록 연결합니다.

이것은 **실측 고도를 새로 확보한 보정이 아닌 시뮬레이션용 추정 노면 재구성**입니다. 원본 DEM/평면 경로/총 평면 거리/최저·최고 고도를 보존하고680m 이후 높이도 유지하지만, 조정 구간의 높이는 기존 모형보다 최대 약32.1m 높아집니다. 이전 평활화값은`point.demZ`, 조정 방법·범위·이동 상승량은`track.elevationRefinement`에 남깁니다. 도로·지형·차량 접지·카메라·고도 단면이 이 노면을 공유하고, 중력·제동·주행선 계산에도 적용되므로 태백의 랩타임이 달라질 수 있습니다. 다른 서킷과 스파의 공식 측점은 바꾸지 않습니다.

## 제동 거리 표지

실차 온보드와 경기 사진에서 판독한 거리 표지를 7개 레이아웃에 총 31회 배치했다. 영암 상설 T1과 GP T4는 같은 진입로의 표지 3개를 공유하며 각 레이아웃에서 한 번씩 보인다. 아래의 좌우는 모두 차량 진행 방향 기준이다.

| 코스와 진입부 | 운전자 왼쪽 | 운전자 오른쪽 | 관찰 자료 |
|---|---|---|---|
| 인제 스피디움 T1 | 150, 100, 50 | — | [2025년 아반떼 N 지붕 카메라, 3분 03~07초, 진행 방향](https://www.youtube.com/watch?v=TUGVHMnso1M&t=182s) |
| 용인 에버랜드 스피드웨이 중앙 직선 | 150, 100, 50 | — | [2023년 4월 1일 주행 영상, 1분 35.1초·36.35초·37.3초](https://www.youtube.com/watch?v=l4SqvpMkvYc&t=95s) |
| 용인 에버랜드 스피드웨이 메인 직선 끝 | 150, 100, 50 | — | [같은 영상, 2분 22.75초·23.75초·25초](https://www.youtube.com/watch?v=l4SqvpMkvYc&t=142s) |
| 영암 상설 T1 | 150m, 100m, 50m | — | [2023년 벨로스터 N 주행, 15.2초·16.1초·17.4초](https://www.youtube.com/watch?v=H-sMvl4h4Hw&t=15s) · [운영사 코스도](https://www.koreacircuit.com/Tracks) |
| 영암 GP T1 | 100m, 50m | — | [2025년 래디컬 SR10 풀코스 주행, 6.4초·7.6초](https://www.youtube.com/watch?v=qsxSQ-H7Eus&t=6s) |
| 영암 GP T4 | 150m, 100m, 50m | — | [같은 풀코스 주행, 46.4초·47.4초·48.4초](https://www.youtube.com/watch?v=qsxSQ-H7Eus&t=46s) · [상설 T1과 공유하는 구간의 운영사 코스도](https://www.koreacircuit.com/Tracks) |
| 몬차 T11 알보레토 | 150, 100, 50 | 150, 100, 50 | [2025 FIA F3 몬차 대회 노트 §10.4, PDF 4쪽](https://www.fia.com/system/files/decision-document/2025_monza_event_-_f3_monza_event_notes_2025_v2.pdf#page=4) · [대회 코스도](https://www.fia.com/system/files/decision-document/2025_monza_event_-_circuit_map_-_monza_2025.pdf) |
| 스파 T18 버스 스톱 | 150, 100 | 150, 100, 50 | [2025 FIA F3 스파 대회 노트 §10.4·§19, PDF 4·6쪽](https://www.fia.com/system/files/decision-document/2025_spa_francorchamps_event_-_f3_spa-francorchamps_event_notes_2025_v1.pdf#page=6) · [대회 코스도](https://www.fia.com/system/files/decision-document/2025_spa_francorchamps_event_-_circuit_map_-_spa_2025.pdf) |
| 실버스톤 T1 애비 | 150, 100, 50 | — | [2022 영국 GP 현장 사진](https://cdn-4.motorsport.com/images/mgl/YP3P7qG2/s8/sebastian-vettel-aston-martin--1.jpg) · [2022 FIA 대회 코스도](https://www.fia.com/sites/default/files/doc_5_-_2022_british_grand_prix_-_event_notes_-_circuit_map_v2.pdf) |

국내 구간의 판은 흰색 바탕에 어두운 글자다. 몬차와 스파의 100 표지는 파란 바탕에 흰 글자다. ‘—’는 채택한 자료에서 해당 쪽 표지를 확인하지 못했다는 뜻이다. 펜스에 붙은 세로형 표지는 이 표의 대상에서 제외했다.

용인 중앙 직선에서는 청색과 흰색이 번갈아 나오는 낮은 방호벽 위로 표지가 보인다. EV2 중심선의 80~335m 구간에 재현된 방호벽을 따라 판을 배치했다. 영상에서 가려진 고정부는 판 바깥쪽의 짧은 지지대로 근사했다. [용인 중앙 직선 실차 영상](https://www.youtube.com/watch?v=l4SqvpMkvYc&t=95s)

용인에서는 온보드 미니맵으로 중앙 직선의 180·230m와 메인 직선 끝의 1,745m 위치를 추정하고, 판에 쓰인 거리 차이로 중앙 직선의 280m 및 메인 직선의 1,645·1,695m 위치를 잡았다. 추정 오차는 약 ±30m다. 메인 직선 표지 아래에는 짧은 다리 두 개가 보인다. 다른 구간은 코스도와 EV2 지도 중심선이 굽기 시작하는 위치를 대조해 진입 기준점을 정하고, 거기서 중심선을 따라 표기 거리만큼 거슬러 배치했다. 판의 폭·높이와 도로 바깥 이격은 추정값이다. 실행용 좌표는 각 환경 파일의 `metadata.distanceBoards`에 있으며, `sourceId`로 같은 파일의 `sources`에서 해당 사진이나 영상 시각을 찾을 수 있다. [국내 코스 자료](data/environment/korea) · [해외 코스 자료](data/environment/overseas)

## 재생성과 근사 범위

2026-10-27 스파는 [Dirk Schouten의 2023년 GT3 Cup 온보드](https://www.youtube.com/watch?v=8_0iCbtBJGw)를 [운영사2022년 색상·사진](https://www.spa-francorchamps.be/en/news/275_the-spa-francorchamps-track-is-decked-out-in-new-colours)과 [FIA2022 변경 기록](https://www.fia.com/sites/default/files/doc_39_-_2022_belgian_grand_prix_-_race_directors_event_notes_v2.pdf)에 대조했다. 적황 연석·녹색 및 삼색 포장과 자갈·회색 포장·잔디를 구분하고, 금속 가드레일·사진에서 확인된 Raidillon 좌측 타이어 적층·내부 재질 미확정인 덮개 방호시설을 나눴다. 운영사2024년 기사의 항공사진은 파일명상2023-07-07 자료이며,2024 재포장·2025 국소 보수를 영상 시점과 분리한다. 기존 사진 지표·산림을 보존하고 Kemmel 양측·Paul Frère 이후 우측·Blanchimont 좌측의 관찰된 숲 범위에 추정 수목을 보강한다. 개별 나무의 위치·크기·수형은 실측이 아니며, 별도의 임의 배경 수목은 줄인다. 두 피트 단지와2026 공식 고도18개 측점·보간, 도로·차량 주행 물리는 유지한다. [자료 시점·치수 근사·권리 범위](data/environment/spa-reference-20261027.md)에 한계를 기록하고 원본 영상·사진을 재배포하지 않는다.

2026-10-27 실버스톤은 [FORMULA 1의 2025 영국 GP 실제 폴랩](https://www.youtube.com/watch?v=ooeujTa2-k8)을 [운영사2023년 정비 기록](https://www.silverstone.co.uk/maintaining-race-track)·[FIA2025 변경 기록](https://www.fia.com/system/files/decision-document/2025_british_grand_prix_-_race_directors_event_notes_v2.pdf)과 대조했다. Hamilton/Abbey 자갈 일부의 포장 전환, T1 왼쪽 런오프 연석 제거, T18 출구 자갈 재료 변경을 구분하며 확인되는 흑백 연석과 남은 자갈까지 일괄 제거하지 않는다. 파란색·보라색 포장 구역·녹색 도색·아스팔트·잔디·자갈과2025 행사 광고를 나누고 열린 들판의 임의 배경 나무는 끈다. Wing·National 피트벽은 기존 좌표로 환경 데이터에 옮겨 광고와 한 번만 표시한다. 저장 경로의 National Straight 원점과 F1 Hamilton Straight 출발점은 다르다. [자료 시점·위치 추정·권리 범위](data/environment/silverstone-reference-20261027.md)에 한계를 기록했으며 원본 도로·고도·주행 물리는 유지한다.

2026-10-27 몬차는 [F1 24 게임 가이드 영상](https://www.youtube.com/watch?v=ca5pPA1_Vks)(2025-02-12 업로드)을 [FIA 2024 변경 기록](https://www.fia.com/sites/default/files/decision-document/2024%20Italian%20Grand%20Prix%20-%20Race%20Director%27s%20Event%20Notes%20V4.pdf)과 실제2024 Formula 1 사진에 대조했다. 자갈과 아스팔트 런오프를 구별하고, FIA가 명시한 T2 왼쪽·T4–T5 오른쪽의 폭2.5m 자갈띠를 게임의 기존 자갈 구역과 분리한다. 벽면 광고의 배치·글자는 자료별 시점을 남긴 표시용 근사이며 공식 로고 원본을 재배포하지 않는다. 기존 피트벽은 같은 좌표로 환경 데이터에 옮겨 중복 표시하지 않는다. [자료 시점·치수·권리 범위](data/environment/monza-reference-20261027.md)에 한계를 기록했으며 원본 도로·고도·주행 물리는 유지한다.

2026-10-27 포천은 [MotorKlasse의 2018년 주행 영상](https://www.youtube.com/watch?v=s0QiK0GTXl4)과 [Encar 현장 취재·사진](https://www.encar.com/mg/post.do?method=view&pagetype=news&postid=110235&subid=news1)을 대조했다. 저장 경로와 반대인 영상 방향을 변환해 청백 연석, 키 큰 마른 초본·흙·산림, PVC 가드레일과 콘크리트 안전벽·철망을 구분한다. 기존 피트벽은 환경 데이터로 옮겨 중복 표시하지 않는다. 미니맵 정합은 도식 대응이며 시설 경계를 측량한 것이 아니고, 원본 경로와 다른 북서쪽 돌출부에는 새 근접 시설을 배치하지 않는다. [자료 시점·방향·추정 범위](data/environment/pocheon-reference-20261027.md)에 한계를 기록했다. 기존 도로 XY·길이·방향·고도·물리 계산은 유지한다. 도로 옆 표시 지면은 연속 방호벽을 받치도록 완만하게 연결하고 식생·방호시설을 그 면에 맞춘다. 새 DEM이나 실측 옹벽을 추가한 것이 아니며 도로 밖 표시 지면 높이는 조정될 수 있다.

2026-10-27 HMG 태안은 [2022-11-26 사용자 주행 영상](https://www.youtube.com/watch?v=kg9MqltDL5U)과 [2025 공식 브로슈어](https://drivingexperience.hyundai.co.kr/kr/common/pdf/hmg_driving_experience_center_ko_2025.pdf)를 대조해 마른 노면 코스의 흰 가장자리선·짧은 노란 띠·점선·포장 어깨·금속 가드레일·녹색 덮개 방호시설을 구분했다. 원본 중심선에 코너 순서를 대응한 위치는 약±60m의 근사이며, 실패한 도식 정합은 포장 좌표로 사용하지 않았다. 식생 섬은 기존 지형에 맞추고 임의 배경 숲은 끈다. 별도 고속 오벌과 다른 체험 코스는 포장·연석·방호시설 범위에 섞지 않는다. [자료의 시점·채택 범위·권리](data/environment/hmg-taean-reference-20261027.md)에 한계를 기록했으며 도로·고도·차량 주행 계산과 랩 계측 원점은 유지한다.

2026-10-27 영암 GP와 상설은 [2013 코리아 GP 관람 영상](https://www.youtube.com/watch?v=caVSBA3tmrw)(2022-01-05 업로드), [FIA 2013 범례 지도](https://www.fia.com/sites/default/files/external_archive/node4128/14-korea-circuit-print.pdf)·행사 자료, 운영사 항공사진과 OSM 시설 외곽을 대조했다. 영상은 T3가 아닌 T9–T10 고정 관람 구역이며, 별도 T11 줄무늬는 항공사진 근거다. 포장·자갈·연석·녹색 가장자리·금속 방호시설과 관람석·한옥 교량을 구분하고, 공통 시설은 WGS84를 거쳐 두 코스에 재투영한다. FIA 중심선 정합 RMS 약1.30m는 지표 경계 측량 정확도가 아니며, 줄무늬7m 주기·4.5m 도색·2.5m 간격·위상, 시설 높이와 세부 구조는 추정이다. 열린 내부에는 임의 배경 나무를 생성하지 않는다. [자료의 시점·표현 범위·권리](data/environment/yeongam-reference-20261027.md)에 세부 근거를 남겼으며 도로·고도·주행 계산과 랩 계측 원점은 유지한다.

태백의 주변 산지는 2026-10-27 취득한 Open-Meteo / Copernicus DEM GLO-90의 실제 391점(75m 조회 간격, 원 자료 약90m 해상도)으로 보강했다. OSM 산림 8057853·외곽선 655059092와 영상의 노출 암반을 대조해 지표와 수목을 나눈다. 도로·연석·물리 고도는 유지하며 주변 지형만 연결한다. 개별 나무와 갓길 연결 형상은 표시용 근사이고, [자료·보간·보호 범위](data/environment/taebaek-reference-20261027.md)에 한계를 남겼다.

2026-10-27 태백 스피드웨이는 [사용자 제공 재포장 후 영상](https://www.youtube.com/watch?v=Ji6CW56nQz0)(2025-06-29 게시, 촬영일 미상)과 태백시 2024년 행사 사진을 대조했다. 기존 양측 전체 연석을 없애고 확인된 적백 연석 7구간과 흰 가장자리선을 구분하며, 잔디 뒤 금속 가드레일·검정 덮개벽·직선 콘크리트벽과 철망을 배치한다. [근거·구간·근사 범위](data/environment/taebaek-reference-20261027.md)에 위치 추정과 재질 확인의 한계를 기록했다. 방호시설은 영상 순서에 맞춘 표시용 배치이며 OSM 방호시설 실측선이 아니다. 기존 도로·고도 보정·차량 주행 계산은 유지한다.

2026-10-27 용인 에버랜드 스피드웨이는 [사용자 제공 2023년 온보드 영상](https://www.youtube.com/watch?v=l4SqvpMkvYc), [삼성물산 2024년 공식 행사 사진](https://rnc.samsungcnt.com/pr/news/1225267_15633.html), OSM 숲·수목열·방호시설 좌표를 대조했다. 좌우별 청백 연석과 흰 가장자리선, 잔디 뒤 포장 런오프, 금속 가드레일·덮개벽·타이어 방벽, 수목의 수형과 확인되는 노면 표지를 구분한다. 높이·폭·구간 경계와 그리드 간격 등은 표시용 근사이며, 자료에서 확인되지 않은 모래·자갈이나 수종·바닥 숫자는 단정하지 않는다. [확인·추정 범위와 출처](data/environment/everland-reference-20261027.md)에 세부 한계를 기록했다. 명목 도로 폭·원본 고도·물리 계측 원점은 유지한다.

2026-10-27 인제 스피디움 주변 시설을 [운영사 관람석](https://cc.speedium.co.kr:8443/content/03facility/02_01.jsp), [피트·계시대](https://cc.speedium.co.kr:8443/content/03facility/04_01.jsp), [항공사진·호텔·콘도](https://www.speedium.co.kr/company/content/01_01.jsp)와 OSM 외곽에 맞춰 보강했다. 관람석의 두 좌석 층·은색 지붕·트러스, 계시대, 피트 옥상 설비, 곡선 숙박동과 빈틈 있는 안전 펜스를 입체 기하로 표현한다. 사진은 검토용으로만 보관하며 앱에 포함하지 않는다. 시설 높이·좌석 행·부재 배치·지면은 추정이고, 계시대 위치에는 종방향 약 ±40m 불확실성이 있다. 구체적인 출처·근사 범위와 ODbL 좌표 고지는 [시설 데이터 안내](data/pits/README.md) 및 인제 JSON에 기록한다.

### 원메이크 모드의 주행선과 3D 표시

원본 중심선과 고도는 그대로 보존합니다. 원메이크 모드는 근사 도로 폭 안에서 곡률 에너지를 줄이는 레이싱 라인을 계산합니다. 차량 여유 폭을 두고 경로 이탈을 제한하며 차종·사양·튜닝에 따른 성능별 주행선을 사용합니다. 이는 실측 레코드 랩 궤적이나 검증된 전역 최적해가 아닙니다. 주행 거리·랩 시간은 계산된 선의 실제 평면 길이를 사용하므로 표의 코스 중심선 길이와 조금 다릅니다. 고도는 같은 도로 위치에서 보간합니다. 3D 표시는 노르트슐라이페에서 고저차를 실척으로, 다른 서킷에서 1.75배로 표시하며, 고도·경사 수치와 주행 계산은 화면에서 강조하기 전의 노면 고도를 사용합니다.

회전 가능한 3D 화면의 도로 높이는 이 자료에 근거하며, **스파는 2026 공식 지도에 표시된 거리별 고도 측점으로 보강**했습니다. [사진 기반 주변 환경과 스파 고도 안내](data/environment/README.md)에 원문과 재현 범위가 있습니다. 사진에서 식별한 잔디·숲·런오프에 더해 빈 지면에 기본 지표색과 코스별 설정에 따른 추정 배경 수목을 표시합니다. 배경 식생의 위치와 지표면 높이는 시각적 근사이며 사진으로 확인한 실제 식생과 구분합니다. 차종별 외형 메시와 무게배분·공력·접지 등 모형 가정 및 공식 출고 조합의 출처는 [VARIANTS.md](VARIANTS.md)에 설명합니다.

12개 코스의 피트·서비스 시설은 [사진·도면별 근거](data/pits/README.md)와 개별 JSON의 관찰/추정 기록을 사용합니다. 용인·인제·영암 GP·영암 상설·노르트슐라이페 T13의 OSM 파생 피트 좌표는 **© OpenStreetMap contributors, ODbL 1.0**으로 제공합니다. BMW·HMG의 서비스·대기 구역은 레이스 피트와 구분합니다. 높이·세부 구조·일부 작업 구획은 사진을 참고한 근사이며 실측 피트 지도가 아닙니다. 원본 사진/PDF는 공개 앱에 포함하지 않고, 출처와 시설 좌표를 오프라인 번들로 제공합니다. 이 시설은 주행선이나 피트 정차 전략을 바꾸지 않습니다.

차량 주행선은 주기 3차 B-스플라인을 사용합니다. 급커브의 짧은 회전 강도 진동을 줄이기 위해 2·4·6·10·14·18m 거리 척도의 국소 곡선 맞춤 뒤, 수평 제어점의 3차 차분 에너지와 약한 2차 차분 항을 제한 조건 안에서 줄입니다. 연속 구간 전체의 원래 계산 주행선 대비 차이는 수평 0.70m, 수직 0.025m 이내로 제한하며, 최초 중앙 정렬 합류는 별도 경로입니다. 차체 방향은 위치 곡선의 접선을 사용합니다. 2026-10-28부터 이 곡선의 실제 XY 길이를 계산해 물리 주행·랩 시간·차량·안내 화살표·카메라가 같은 거리 매개변수를 사용합니다. 기존 중심선과 원본 고도 자료는 보존하지만, 새 주행 곡률과 길이에 따라 이전 버전의 랩 기록과 차이가 날 수 있습니다.

첫 랩은 도로 중앙·정면에서 출발해 플라잉 경로의 약50m 지점으로 1·2차 미분이 이어지는 곡선으로 합류합니다. 첫 랩 길이는 이 합류 길이와 남은 경로 길이의 합이며, 이후 랩은 주기 경로의 길이를 사용합니다. 출발선 근처의 모든 후보를 공통 경로에 맞추던 제약을 제거하여, 성능상 유리하면 2랩부터 사선으로 통과할 수 있습니다. 플라잉 경로의 원점은 기존 출발선의 수직 평면과 맞추고, 랩 경계에서 속도·변속·배터리 표시·NGS 상태를 재설정하지 않습니다. 새 세대나 출고 반복 측정은 기존처럼 다시 정지 출발합니다.

차체를 그릴 때 높이·기울기는 표시 도로 위 앞뒤 차축의 접촉 높이를 사용하며, 카메라와 안내 화살표도 같은 표시 노면 높이를 사용합니다. 분할 노면을 유지하는 포천에서는 동일한 3차원 주행 경로에서 실제 축간거리에 맞춘 두 높이로 차체 기울기를 근사합니다. 이 접촉 높이 보정은 표시용이며 원본 고도나 물리 경사 계산을 별도로 바꾸지 않습니다.

도로 중심선도 별도의 연속 곡선으로 표시하고, 도로·연석·지형이 같은 가장자리 정점을 공유합니다. 곡률과 현의 오차에 따라 급커브를 더 촘촘하게 나눕니다. 추정 도로 폭보다 회전 반경이 작은 포천 구간은 경계가 뒤집히지 않도록 기존 도로 표시를 유지합니다. 망원 후방 카메라는 속도에 따라 수직 화각 32~42도를 사용하며, 차량이 지나온 경로상의 거리를 시간 기반으로 보간해 뒤따릅니다. 기본 하향 각도 6도로 낮은 위치에서 수평에 가까운 시선을 유지하며, 일반 화면에서는 차량이 리어뷰와 같은 투영 면적을 갖도록 거리를 맞춥니다. 화면 높이가 폭의 1.8배를 넘으면 기준 투영 면적을 리어뷰의 36%로 줄여 급커브의 차체 여유를 확보합니다. 평지 기본 시점에서는 하늘과 먼 노면을 함께 볼 수 있지만, 경사·급커브와 안전 높이 보정에 따라 실제 하향 각도와 지평선 표시가 달라질 수 있습니다. 급경사에서 차량 주변 노면의 뒷면을 보게 되는 경우에는 높이를 부드럽게 올려 도로 윗면을 확보합니다. 서로 다른 높이의 인접 복귀 도로는 이 보정에서 제외합니다. 리어뷰는 수직 화각 58~64도, 약 14도 내려다보는 기존 거리·방향 보간을 유지합니다. 모든 시점에서 순위표로 선택한 차량 한 대의 차체·그림자·등화·속도 팻말을 그립니다. 전체 참가 차량의 주행과 기록 계산은 계속됩니다.

브라우저용 `circuits.js`는 로컬 GeoJSON 경로와 조회한 고도를 포함하며 네트워크 요청 없이 사용할 수 있습니다. 위·경도를 로컬 평면으로 투영한 뒤 각 코스에 기록된 길이를 기준으로 주행 거리를 계산합니다. 좌표 사이의 보간·도로 폭·노면·커브 장식과 차량 성능은 시뮬레이션용 근사입니다. 고도와 경사는 위 DEM 또는 스파 공식 측점 사이의 추정값이며, 태백 첫 오르막에는 위에 명시한 노면 재구성을 추가 적용합니다. 실측 도로 경계, 정확한 피트 레인, 전체 안전 구역, 공식 레이싱 라인은 포함하지 않습니다. 출발선은 지도 경로상의 모형 기준점이며, 실제 경기 출발선 위치와 일치한다고 보장하지 않습니다. 연결 또는 진행 방향 변경은 각 국내 추출 스크립트와 메타데이터에 기록합니다.

데이터 번들을 재생성하려면 저장소 루트에서 `node evolving_vehicles_2/data/build-circuits.cjs`를 실행합니다. 네트워크 없이 저장된 자료만으로 같은 번들을 생성합니다. [manifest.json](data/manifest.json)은 각 원본 파일과 길이 출처, 코스별 라이선스, 고도 파일을 기록합니다. `RaceCircuits`의 `coordinates`는 `[경도, 위도]` 배열이고 `elevations`는 같은 순서의 고도 배열이며 마지막 좌표·고도는 첫 값과 같습니다. 빌더는 닫히지 않은 원본 경로나 좌표 해시와 맞지 않는 고도 자료를 오류로 처리합니다.

OSM 저장 원본에서 다시 추출할 때는 `node evolving_vehicles_2/data/kr-osm/extract-five.cjs`, `node evolving_vehicles_2/data/kr-osm/extract-kic-pocheon.cjs`, `node evolving_vehicles_2/data/merge-korean-manifest.cjs`를 차례로 실행합니다. 고도 조회는 `node evolving_vehicles_2/data/fetch-elevations.cjs`로 실행하며, 검증된 캐시를 재사용하고 없는 좌표만 최대 100개씩 API에 요청합니다. 각 요청은 25초 제한과 재시도를 사용합니다. 원본 지리가 바뀌면 기존 고도 해시가 일치하지 않으므로 고도를 다시 취득해야 합니다.

검증: `node --test evolving_vehicles_2/race-engine.test.cjs evolving_vehicles_2/data/circuit-data.test.cjs`. 원 응답과 좌표·고도 대응, 원본 점 보존, 닫힌 경로 및 고도 이음매, 경사 중력·제동, 모든 차량의 건조·젖은 노면과 출력 조건을 확인합니다. `node evolving_vehicles_2/data/inspect-elevations.cjs`는 코스별 모형 고도·상승량·경사 진단을 출력합니다.

Formula 1 관련 명칭의 권리는 각 권리자에게 있습니다. 본 프로젝트는 Formula 1 및 서킷 운영사와 제휴하지 않습니다.
