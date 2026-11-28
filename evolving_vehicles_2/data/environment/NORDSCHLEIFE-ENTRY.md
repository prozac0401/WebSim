# 노르트슐라이페 관광 주행 진입로와 BTG

검토일은 2026-11-29이다. 실제 관광 주행장은 L93 회전교차로에서 전용 차로를 따라 고정 차단기로 진입한다. 다음 회차에는 이동식 차단기나 고정 차단기를 다시 통과할 수 있다. EV2는 고정 차단기를 쓰는 동선을 구현한다. 2025년 추가된 공도 방면 출구는 주행을 마치는 차량용이다. [뉘르부르크링 진출입 안내](https://nuerburgring.de/news/touristenfahrten-neue-zufahrts-und-ausfahrtsregelung?locale=de) · [운영사 2025년 추가 출구 안내](https://www.nuerburgring.de/news/meilenstein-fuer-die-touristenfahrten-zum-saisonstart-2025-nuerburgring-investiert-in-neue-nordschleifen-ausfahrt?locale=en)

## 도로와 시설물

도팅어 회에 본선 오른쪽에서 갈라지는 일방통행 전용차로, 세 매표 차로의 중심선 및 차단기 위치를 OpenStreetMap에서 가져왔다. 중앙 차로로 차단기를 지난 뒤 왼쪽 본선에 합류한다. 첫 출발 지점은 회전교차로를 지난 중앙 차로에서 차단기 28 m 앞에 잡았다. 차로 폭 3.4 m와 접근 속도, 차단기 작동 시간은 시뮬레이션용 설정이다. 외측 두 차로를 따라 매표소 앞 포장면을 만들고, 오른쪽 주차장 외곽은 8개 꼭짓점으로 옮겼다. [본선 분기·합류, way 42746353 v10](https://www.openstreetmap.org/way/42746353/history/10) · [중앙 차로, way 769107219 v2](https://www.openstreetmap.org/way/769107219/history/2) · [오른쪽 차로, way 769107220 v3](https://www.openstreetmap.org/way/769107220/history/3) · [인접 주차장, way 123174921 v5](https://www.openstreetmap.org/way/123174921/history/5) · [현장 차단기 사진, Genesis Track Taxi](https://tracktaxi-nordschleife.genesis.com/cdn/shop/files/mag7-03.jpg?v=1760988295)

## 계측 기준

T13을 원점으로 둔 기존 20.832 km 중심선에서 구조물 축과 중심선의 교점을 구했다. EV2의 BTG 계측 구간은 약 19.097 km이다. 교량과 갠트리의 실제 통과 위치는 차량이 택한 주행선에 따라 달라진다. 현장 관광 주행 중 시간 계측은 운영 규정상 금지되며, 운영사의 공식 20.832 km 기록은 T13에서 잰다. [주행 영상의 BTG 지점](https://www.youtube.com/watch?v=vBsa5MVrsSM) · [주행 기록에서 본 BTG 구간](https://ringbook.app/guides/bridge-to-gantry-btg) · [공식 기록 기준](https://nuerburgring.de/info/nuerburgring/records?locale=en) · [관광 주행 규정](https://www.nuerburgring.de/driving/touristdrives/safety-regulations?locale=de)

| 지점 | 경도 E | 위도 N | T13 기준 중심선 거리 |
|---|---:|---:|---:|
| 도팅어 회에 갠트리, 계측 종료 | 6.9807683 | 50.3517500 | 18,108.0 m |
| 고정 차단기 방향 본선 분기 | 6.9679841 | 50.3467539 | 19,176.5 m |
| 중앙 차단기 | 6.9657153 | 50.3459997 | 전용 도로 위 |
| 본선 합류 | 6.9646876 | 50.3454266 | 19,454.3 m |
| 안토니우스부헤 교량, 계측 시작 | 6.9600803 | 50.3435688 | 19,842.7 m |

교량은 Antoniusweg가 서킷 위를 넘는 지점이다. 도팅어 회에 갠트리는 갈겐코프를 지난 직선 초입의 광고 구조물이다. [교량, way 29898554 v8](https://www.openstreetmap.org/way/29898554/history/8) · [갠트리, way 1391805026 v1](https://www.openstreetmap.org/way/1391805026/history/1) · [도팅어 회에 갠트리 현장 사진](https://oversteer48.com/wp-content/uploads/2022/07/Nurburgring-Audi-Sport-Gantry.jpg)

## 높이와 이용 조건

라인란트팔츠 주의 DOP20 정사영상에서 포장면을 대조하고 DGM1의 1 m 표고 셀에서 지면고를 읽었다. 좌표는 WGS84, 표고 단위는 m이다. 283 m 길이의 회차 도로는 양 끝에서 기존 본선과 위치와 방향을 맞춘다. 게임에 포함된 지형 메시가 노면을 뚫는 구간은 약 4 m 간격으로 높이를 0–0.76 m 보정했다. 회차 도로와 첫 출발 도로는 같은 노면을 공유한다. [DOP20 서비스 메타데이터](https://www.geoportal.rlp.de/mapbender/php/mod_showMetadata.php?id=61675&languageCode=en&layout=tabs&resource=wms) · [DGM1 제품](https://geoshop.rlp.de/opendata-dgm1.html) · [진입로 표고 타일 355/5579](https://geobasis-rlp.de/data/dgm1/current/tif/dgm1_32_355_5579_1_rp_2025.tif)

지도 데이터 © OpenStreetMap contributors, ODbL 1.0. 지형 데이터 © GeoBasis-DE / LVermGeoRP 2026, 데이터 가공(Daten bearbeitet), dl-de/by-2-0. [OSM 이용 조건](https://www.openstreetmap.org/copyright) · [독일 공공 데이터 이용 조건](https://www.govdata.de/dl-de/by-2-0)
