# 노르트슐라이페 진입로와 T13·BTG 계측

검토일은 2026-11-29이다. 실제 관광 주행장은 L93 회전교차로에서 전용 차로를 따라 고정 차단기로 진입한다. 다음 회차에는 이동식 차단기나 고정 차단기를 다시 통과할 수 있다. EV2의 기본 T13 풀랩에서는 첫 진입에 고정 차단기를 통과하고, 관광주행 BTG를 선택하면 다음 회차에도 고정 차단기를 통과한다. 2025년 추가된 공도 방면 출구는 주행을 마치는 차량용이다. [뉘르부르크링 진출입 안내](https://nuerburgring.de/news/touristenfahrten-neue-zufahrts-und-ausfahrtsregelung?locale=de) · [운영사 2025년 추가 출구 안내](https://www.nuerburgring.de/news/meilenstein-fuer-die-touristenfahrten-zum-saisonstart-2025-nuerburgring-investiert-in-neue-nordschleifen-ausfahrt?locale=en)

## 도로와 시설물

도팅어 회에 본선 오른쪽에서 갈라지는 일방통행 전용차로, 세 매표 차로의 중심선 및 차단기 위치를 OpenStreetMap에서 가져왔다. 회전교차로를 지나 선택한 차로의 차단기 28 m 앞에서 출발한다. 왼쪽·가운데·오른쪽 차로는 지도에 있는 개별 차단기를 지난다. 광장 안에서는 항공사진의 흰선을 따라 운행하고, 선이 끝난 뒤 공용 진입로에서 모여 왼쪽 본선에 합류한다. 본선에서 다시 진입해 한 바퀴를 더 도는 경우에도 실제 일방통행 연결로에서 세 차로에 접근할 수 있다. 본선 분기에서 다시 본선에 합류하기까지의 거리는 왼쪽 280.3 m, 가운데 281.6 m, 오른쪽 283.7 m이다. 차로 폭 3.4 m와 차단기 바로 앞의 서행 속도, 차단기 작동 시간은 시뮬레이션용 설정이다. 항공사진에서 판독한 광장 외곽을 따라 포장면을 만들고, 오른쪽 주차장 외곽은 8개 꼭짓점으로 옮겼다. [본선 분기·합류, way 42746353 v10](https://www.openstreetmap.org/way/42746353/history/10) · [중앙 차로, way 769107219 v2](https://www.openstreetmap.org/way/769107219/history/2) · [오른쪽 차로, way 769107220 v3](https://www.openstreetmap.org/way/769107220/history/3) · [인접 주차장, way 123174921 v5](https://www.openstreetmap.org/way/123174921/history/5) · [현장 차단기 사진, Genesis Track Taxi](https://tracktaxi-nordschleife.genesis.com/cdn/shop/files/mag7-03.jpg?v=1760988295)

관광 주행 참가자의 현장 기록에는 차단기를 지난 뒤 임시 라바콘 사이로 주행하는 구간이 나온다. EV2에서는 본선 쪽 철망이 끝나는 곳부터 진입로의 왼쪽 가장자리에 주황색 라바콘을 약 4.5 m 간격으로 표시했다. 차량은 라바콘 오른쪽으로 합류한다. 본선과 진입로 포장이 겹치기 시작하면 조향을 풀어, 지도에 표시된 합류점에서도 차 중심이 본선 중앙보다 오른쪽으로 1.6 m 떨어져 있다. 거기서 72 m에 걸쳐 해당 차량의 본선 주행선에 맞춘다. 콘의 수와 간격은 게임의 진입로 폭에 맞춰 정했다. [관광 주행 참가 기록과 사진](https://derekmack.com/features/nurburgring)

### 차단기 이후 속도 구간

2025년 10월 현장 취재 사진과 별도의 운전자 영상에서 차단기 기둥의 **30 km/h**, 양쪽 위 화살표가 있는 **300 m**, **Lärmschutz**(소음 보호) 문구를 확인했다. 2026년 3월 영상에서는 차가 라바콘을 따라 합류한 뒤 직선에 올라선다. 표지의 300 m는 운행 방향으로 제한이 적용되는 거리다. EV2는 첫 출발과 BTG 재진입 때 모두 선택한 차단기부터 실제 주행거리를 재며, 본선에 올라선 뒤에도 300 m가 끝날 때까지 30 km/h를 넘지 않는다. 순항 중에는 운전자가 페달을 조금씩 조절하는 모습을 반영해 약 28.5~30 km/h 사이에서 속도가 변한다. [차단기 현장 사진, Zbigniew Mazar](https://images.autozeitung.de/cupra-leon-sportstourer-nuerburgring-nordschleife-reportage-02jpg,id=e2d8a056,b=autozeitung,w=1920,rm=sk.webp) · [2025년 차내 영상](https://www.youtube.com/watch?v=QeWluVvw3W0&t=1s) · [2026년 합류 영상](https://www.youtube.com/watch?v=6TuJgiiVnCo&t=11s)

화면에는 30 km/h 제한이 끝나기까지 남은 거리를 표시한다. 그다음 약 80 m에서 30→60 km/h로 올리는 방식은 시뮬레이션의 운전자 설정이다. 현장 자료에서 이 위치의 별도 60 km/h 표지는 확인되지 않았다. BTG 방식의 유단 자동변속기(AT·DCT)는 완만한 가속 후반에 본격적인 가속에 쓸 단수를 미리 고른다.

### T13 플라잉 스타트

첫 진입에서는 60 km/h를 넘어서도 완만하게 가속해 100 km/h 이내로 순항한다. 준비 주행 중 유단 변속기는 차종별 기어비와 종감속비, 엔진 회전수와 필요한 구동력을 고려해 가능한 한 높은 단수를 고른다. 짧은 오르막에서는 속도가 조금 떨어져도 고단을 유지한다.

계측선 550 m 전부터는 순항을 끝내고 주행선과 제동 거리를 고려한 목표 속도의 78%에서 100%까지 점차 페이스를 올린다. 이때 저출력 차량이 순항을 끝내자마자 감속하지 않도록, 코스와 차가 허용하면 가속 목표를 최소 100 km/h로 잡는다. 330 m 전부터는 마지막 코너의 진입·정점·탈출에서 각각 제동 시 뒷바퀴 하중, 지속 가능한 횡접지력, 가속 시 앞바퀴 하중을 고려한다. 연속 랩에서도 이 구간에 같은 접지 조건을 사용한다. 순항 속도와 페이스를 올리는 거리·비율은 게임의 운전자 설정이다.

관찰 차량의 물리 상태를 복제해 T13 통과 시점을 예측한다. 첫 계측선 통과 6초·4초·2초 전에 3·2·1이 차례로 뜬다. 2배속으로 재생하면 실제 시간으로는 3초·2초·1초 전이다. GO는 실제 계측이 시작되는 순간에 뜬다. 신호마다 주행 화면이 살짝 밝아지고 글자는 중앙에서 커지면서 사라진다. 다음 랩과 BTG에는 이 카운트다운이 없다.

자동변속기가 가속을 위해 저단으로 바뀌면 바퀴는 노면에 붙어 있고 차체 뒤쪽이 살짝 내려앉는다. 추적 카메라는 잠시 뒤로 밀렸다가 돌아온다. 연속 변속 중에는 이 움직임이 이어진다. 기기의 동작 줄이기 설정을 켜면 차체와 카메라의 킥다운 효과, 출발 신호의 확대·점멸을 생략한다.

### 왼쪽 차로와 전광판

현장 사진에는 세 차로 각각에 카드 판독기와 차단봉이 보인다. 운전자 기준 맨 왼쪽 분리섬에는 승용차와 우하향 화살표가, 그 옆 분리섬에는 승용차와 양쪽 화살표가 표시되어 있다. 두 섬 사이가 맨 왼쪽 차량 통로다. 이 차로는 지도에도 일방통행 유료 진입로로 등록되어 있다. 운영사는 현장의 개별 차로 개방 일정을 공개된 진출입 안내에서 따로 지정하지 않는다. [현장 사진](https://tracktaxi-nordschleife.genesis.com/cdn/shop/files/mag7-03.jpg?v=1760988295) · [왼쪽 차로](https://www.openstreetmap.org/way/42746353/history/10) · [왼쪽 차단기](https://www.openstreetmap.org/node/370475173) · [운영사의 진출입 안내](https://nuerburgring.de/news/touristenfahrten-neue-zufahrts-und-ausfahrtsregelung?locale=de)

검은 전광판은 사진에서 차단기 뒤쪽의 본선 측 철망을 따라 세운 단독 기둥 위에 있다. 사진 촬영 시 화면은 꺼져 있다. 전광판의 정확한 기둥 위치를 측량한 자료가 없어, 게임에서는 지도에 있는 철망의 세 꼭짓점을 옮기고 차단기에서 진행 방향으로 약 7 m 떨어진 철망 구간을 설치 기준으로 삼았다. 이 구간의 철망은 중앙 차로 중심선보다 약 8.5 m 왼쪽에 있다. [철망, way 437726498 v1](https://www.openstreetmap.org/way/437726498/history/1) · [차단기와 전광판 사진](https://tracktaxi-nordschleife.genesis.com/cdn/shop/files/mag7-03.jpg?v=1760988295)

차단기 앞 분리섬의 승용차·통행 방향 표시, 보행자와 이륜차 제한 도안, 기둥 상단의 CCTV 그림과 30 km/h 표지, 철망의 경고판은 서로 다른 각도의 사진을 대조해 그렸다. 사진에서 판독하기 어려운 작은 보조 문구는 축약했다. [제네시스 트랙 택시 현장 사진](https://tracktaxi-nordschleife.genesis.com/cdn/shop/files/mag7-03.jpg?v=1760988295) · [차로 이용 안내와 현장 사진](https://oversteer48.com/nurburgring-entrance/)

### 차선과 차단기 옆 광장

차단기로 접근하는 방향에서 두 내부 백색 실선은 중앙 차단기 약 35 m와 33 m 앞에서 각각 시작한다. 약 8 m 앞에서 각 실선이 Y자로 갈라져 분리섬 앞 양쪽 연석과 만나고, 섬을 지난 뒤 다시 한 줄로 모인다. 왼쪽 내부 실선은 차단기 뒤 약 28 m, 오른쪽은 약 26 m까지 이어진다. 게임의 도색은 현장 사진과 주 측량청의 지상 해상도 20 cm 정사영상을 대조해 재구성했다. 차량에 가려진 구간과 정확한 페인트 폭은 근사했다. [차단기 주행 방향 사진](https://oversteer48.com/wp-content/uploads/2022/08/Nurburgring-ticket-barriers.jpg) · [주 측량청 정사영상](https://www.geoportal.rlp.de/mapbender/php/mod_showMetadata.php?id=61675&languageCode=en&layout=tabs&resource=layer)

오른쪽 빨간 건물의 지도 평면은 약 13.6 × 7.6 m다. 이름이나 용도가 확인되지 않아 위치와 외관을 기준으로 재현했다. 2026년 11월 28일 운영사 파노라마와 현장 사진에서 낮은 은회색 곡면 지붕, 붉은 외벽, 셔터와 창, 보도 모서리, 광장 시설 배치를 확인했다. 모형의 건물 높이와 작은 시설물 위치는 사진을 기준으로 추정했다. 블록 보도와 진입로 옆 포장을 기존 주차장과 접속도로에 이어 붙였다. 흰 보도 말뚝은 근접 사진을 참고했으며, 11월 28일 파노라마에서는 같은 위치에 있는지 식별하기 어렵다. [건물 외곽](https://www.openstreetmap.org/way/68276584/history/1) · [주차장 외곽](https://www.openstreetmap.org/way/123174921/history/5) · [운영사 입구 파노라마](https://panorama.nuerburgring.de/nordschleife-start?t=2026-11-28_12-34-24)

광장에서 두 주차장과 식당 앞을 지나 L93 회전교차로까지 이어지는 도로는 지도와 정사영상을 대조해 포장 경계를 그렸다. 회전교차로의 중앙 녹지와 건물 앞 잔디섬은 포장 경계 안쪽에 따로 남겼다. [회전교차로](https://www.openstreetmap.org/way/31009144/history/20) · [진입로](https://www.openstreetmap.org/way/31010413/history/10) · [L93 동쪽 구간](https://www.openstreetmap.org/way/43217385/history/9) · [EV2 광장 전체 화면](../../qa/nordschleife-entry-plaza.webp)

## 계측 기준

기본 T13 풀랩은 입구 차단기를 지나 본선에 합류한 뒤 T13의 흰 횡단선을 처음 통과할 때부터 계측한다. 같은 선을 다시 통과하면 풀랩을 기록한다. 정사영상에서 판독한 횡단선은 기존 지도 원점 약 6 m 전(중심선 측점 20,826 m)에 있다. 3·5랩에서는 첫 준비 주행만 제외하고 본선에서 연속으로 계측한다.

선택 가능한 관광주행 BTG 방식은 교량·갠트리의 축과 차량별 주행선의 교점에서 계측한다. EV2의 BTG 계측 구간은 약 19.097 km이다. 교량과 갠트리의 실제 통과 위치는 차량이 택한 주행선에 따라 달라진다. 현장 관광 주행 중 시간 계측은 운영 규정상 금지되며, 운영사의 공식 20.832 km 기록은 T13에서 잰다. [주행 영상의 BTG 지점](https://www.youtube.com/watch?v=vBsa5MVrsSM) · [주행 기록에서 본 BTG 구간](https://ringbook.app/guides/bridge-to-gantry-btg) · [공식 기록 기준](https://nuerburgring.de/info/nuerburgring/records?locale=en) · [관광 주행 규정](https://www.nuerburgring.de/driving/touristdrives/safety-regulations?locale=de)

| 지점 | 경도 E | 위도 N | T13 기준 중심선 거리 |
|---|---:|---:|---:|
| 도팅어 회에 갠트리, 계측 종료 | 6.9807683 | 50.3517500 | 18,108.0 m |
| 고정 차단기 방향 본선 분기 | 6.9679841 | 50.3467539 | 19,176.5 m |
| 중앙 차단기 | 6.9657153 | 50.3459997 | 전용 도로 위 |
| 본선 합류 | 6.9646876 | 50.3454266 | 19,454.3 m |
| 안토니우스부헤 교량, 계측 시작 | 6.9600803 | 50.3435688 | 19,842.7 m |

교량은 Antoniusweg가 서킷 위를 넘는 지점이다. 도팅어 회에 갠트리는 갈겐코프를 지난 직선 초입의 광고 구조물이다. [교량, way 29898554 v8](https://www.openstreetmap.org/way/29898554/history/8) · [갠트리, way 1391805026 v1](https://www.openstreetmap.org/way/1391805026/history/1) · [도팅어 회에 갠트리 현장 사진](https://oversteer48.com/wp-content/uploads/2022/07/Nurburgring-Audi-Sport-Gantry.jpg)

## 높이와 이용 조건

라인란트팔츠 주의 DOP20 정사영상에서 포장면을 대조하고 DGM1의 1 m 표고 셀에서 지면고를 읽었다. 좌표는 WGS84, 표고 단위는 m이다. 세 갈래의 회차 도로는 양 끝에서 기존 본선과 위치와 방향을 맞춘다. 중앙 회차로를 28등분한 29개 단면에서 DGM1 중앙 표고와 좌우 1.15 m 표고를 읽었다. 이 표고와 횡경사를 세 차로와 지형 메시가 공유하며, 양쪽 본선 접합부는 기존 포장 높이까지 완만하게 이어진다. 회차 도로와 첫 출발 도로는 같은 노면을 공유한다. [DOP20 서비스 메타데이터](https://www.geoportal.rlp.de/mapbender/php/mod_showMetadata.php?id=61675&languageCode=en&layout=tabs&resource=wms) · [DGM1 제품](https://geoshop.rlp.de/opendata-dgm1.html) · [진입로 표고 타일 355/5579](https://geobasis-rlp.de/data/dgm1/current/tif/dgm1_32_355_5579_1_rp_2025.tif)

지도 데이터 © OpenStreetMap contributors, ODbL 1.0. 지형 데이터 © GeoBasis-DE / LVermGeoRP 2026, 데이터 가공(Daten bearbeitet), dl-de/by-2-0. [OSM 이용 조건](https://www.openstreetmap.org/copyright) · [독일 공공 데이터 이용 조건](https://www.govdata.de/dl-de/by-2-0)
