# 노르트슐라이페 연석과 자갈밭 판독 기록

[포르쉐의 2022년 온보드 30컷](NORDSCHLEIFE-ONBOARD.md)으로 코너와 좌우를 식별한 뒤 [라인란트팔츠 주 측량청 DOP20](https://www.geoportal.rlp.de/mapbender/php/mod_showMetadata.php?id=61675&languageCode=en&layout=tabs&resource=layer)을 주행 방향으로 펼쳐 확인했다. 사진의 위쪽은 운전자 왼쪽, 오른쪽은 진행 방향이다. 거리는 T13을 0 m로 한 EV2 중심선 거리다.

| 현장 단서 | 반영한 내용 |
| --- | --- |
| T13 피트 출입부 | 왼쪽 적백 연석 사이 159.3–175.6 m의 포장 연결부에서 적백 블록을 끊었다. |
| [아렘베르크 1:23](https://newstv.porsche.com/porschevideos/226767_en_3000000.mp4#t=83) | 약 3.91 km에서 오른쪽 안쪽 연석과 왼쪽의 넓은 자갈밭을 함께 볼 수 있다. 자갈밭은 3.837–4.047 km에 걸쳐 코너를 따라가며 가장 넓은 곳에서 도로 가장자리 밖으로 약 15 m 뻗는다. [정사영상](https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=rp_dop20&STYLES=&SRS=EPSG%3A4326&BBOX=6.91907544281986%2C50.35651411020054%2C6.921985987604718%2C50.35920154865559&WIDTH=459&HEIGHT=665&FORMAT=image%2Fjpeg)에서 경계를 판독해 원래 지형에 입혔다. |
| [브륀헨 4:59–5:00](https://newstv.porsche.com/porschevideos/226767_en_3000000.mp4#t=299) | 차가 첫 우회전에서 나와 왼쪽 적백 연석을 따라간다. 왼쪽 연석은 14.322–14.439 km, 다음 오른쪽 연석은 약 14.445 km에서 시작한다. 관람터와 그 너머의 왼쪽 나무가 1초 사이에 가까워지므로 두 시점은 구별했다. |
| 되팅어 회에 직선 | 해당 직선의 근경은 사진에서 흰 가장자리 선이 보인다. 새 적백 연석을 이 구간에 추가하지 않았다. |

기존 적백 도색 구간 90개에서 적색 성분이 주변 회색 아스팔트와 흰색 블록보다 강하게 반복되는지 비교했다. T13의 틈을 나눈 뒤 총 91개 연석 구간 중 82곳, 세부 구간 98곳에 각각의 블록 길이와 첫 적색 블록 위치를 기록했다. 측정값은 실제 연석의 곡선 길이를 EV2 중심선 거리로 환산한 근사다. 짙은 수관 그림자나 불규칙한 도색으로 길이와 위상이 분명하지 않은 곳은 기존 2 m 근사를 유지했다. 실제 연석 단면의 높이와 요철은 이 자료에서 측정하지 않았다.

[구간별 원본 수치](overseas/de-20832-features.json)의 `roadEdges[].paintSections`와 [대조용 정사영상 추출 도구](inspect-nordschleife-dop20.py)로 확인할 수 있다. 아래 명령은 브륀헨 구간의 좌우 11 m를 20 cm 간격으로 펼친다.

```powershell
python evolving_vehicles_2/data/environment/inspect-nordschleife-dop20.py 14310 14455 bruennchen.png --radius 11 --step .2
```

DOP20 정사영상 자료 ©GeoBasis-DE / LVermGeoRP (2026), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0). EV2 중심선에 재투영해 판독했다. 포르쉐 영상 촬영 이후 재포장이나 재도색으로 표면이 달라졌을 수 있다.
