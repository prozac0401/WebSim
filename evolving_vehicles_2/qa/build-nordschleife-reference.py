"""Build the distributable EV2-only contact sheet and station viewer from a local QA run."""
import html
import json
from pathlib import Path
import re
import sys
from PIL import Image

qa = Path(__file__).resolve().parent
env = qa.parent / 'data/environment'
frames = Path(sys.argv[1]) if len(sys.argv) > 1 else qa.parent.parent / 'output/environment-references/nordschleife-onboard/ev2'
stations = {x['timeS']: x['estimatedStationM'] for x in json.loads((env/'nordschleife-onboard-stations.json').read_text(encoding='utf-8'))['frames']}
pattern = r'^\| ([^|]+?) \| \[([\d:]+)\]\((https:[^)]+#t=(\d+))\) \| [\d.]+ \| (.+?) \|'
rows = re.findall(pattern, (env/'NORDSCHLEIFE-ONBOARD.md').read_text(encoding='utf-8'), re.M)
assert len(rows) == 30 and len(stations) == 30
w,h = 560,352
sheet = Image.new('RGB',(5*w,6*h))
opts = []
for i,(name,clock,video,sec,note) in enumerate(rows):
    sec=int(sec)
    with Image.open(frames/f'{sec}-driver.webp') as frame:
        sheet.paste(frame.convert('RGB').resize((w,h), Image.Resampling.LANCZOS),((i%5)*w,(i//5)*h))
    opts.append('<option data-video="{}" data-note="{}" data-clock="{}">{} · {:.2f} km</option>'.format(
        html.escape(video,quote=True),html.escape(note,quote=True),clock,html.escape(name),stations[sec]/1000))
sheet.save(qa/'nordschleife-game-stations.webp', quality=83,method=5)
first_url=html.escape(rows[0][2],quote=True)
page = '''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>노르트슐라이페 온보드 30구간 | EV2</title><style>
*{box-sizing:border-box}body{margin:0;background:#f3f3ed;color:#1b3028;font:16px/1.65 system-ui,sans-serif}main{max-width:1010px;margin:0 auto;padding:28px clamp(16px,4vw,46px) 44px}
a{color:#265f48}header small,.eyebrow{color:#42684e;font-weight:700;font-size:13px}h1{font-size:clamp(26px,4vw,46px);letter-spacing:-.05em;line-height:1.12;margin:.36em 0}p{margin:.65em 0 1.15em}
nav{display:flex;gap:7px;align-items:center;margin:18px 0 8px}select,button{font:inherit;background:#fff;color:#19382a;padding:5px 8px;border:1px solid #9dae9f;border-radius:5px}select{max-width:80%;flex:1}button:disabled{opacity:.4}
figure{margin:10px 0}#frame{border-radius:5px;aspect-ratio:560/352;background:#32463c url(nordschleife-game-stations.webp) left top / 500% 600% no-repeat}
figcaption{font-size:14px;color:#415847}#note{min-height:1.6em}footer{margin-top:26px;border-top:1px solid #bcc9bd;padding-top:10px;font-size:14px}footer a{display:inline-block;margin:.3em .85em .3em 0}</style>
<main><header><small>EV2 / NÜRBURGRING NORDSCHLEIFE</small><h1>온보드로 보는 30구간</h1><p>구간을 고르면 해당 위치의 게임 화면과 실차에서 보이는 풍경을 확인할 수 있습니다. 영상 링크는 포르쉐의 2022년 911 GT3 RS 주행에서 같은 구간을 엽니다.</p></header>
<nav aria-label="구간 선택"><button type="button" id="prev" aria-label="이전 구간">←</button><select id="place" aria-label="주행 구간">OPTIONS</select><button type="button" id="next" aria-label="다음 구간">→</button></nav>
<figure><div id="frame" role="img" aria-label="T13 게임 화면"></div><figcaption id="caption">EV2 · 운전자 눈높이</figcaption></figure>
<div aria-live="polite"><span class="eyebrow">실차 영상에서 보이는 풍경</span><p id="note">FIRSTNOTE</p></div><a href="FIRSTURL" id="source">포르쉐 원본 영상에서 보기 ↗</a>
<footer>거리는 영상 속 속도계로 추정했습니다. 게임 비교 시점은 높이 1.2 m, 수평 화각 82°입니다. 수목과 도색은 촬영 시점에 따라 달라질 수 있습니다.<br>
<a href="nordschleife-landscape-comparison.webp">게임 수정 전후 비교</a><a href="nordschleife-road-paint-reference.webp">정사영상과 팬페인팅 비교</a><a href="../data/environment/NORDSCHLEIFE-ONBOARD.md">출처와 구간 기록</a></footer></main>
<script>
const get=id=>document.getElementById(id),place=get('place');
function show(i){
  i=Math.max(0,Math.min(place.options.length-1,i));place.selectedIndex=i;
  const o=place.options[i],f=get('frame');
  f.style.backgroundPosition=(i%5*25)+'% '+(Math.floor(i/5)*20)+'%';
  f.setAttribute('aria-label',o.text+' 게임 화면');get('caption').textContent='EV2 · 운전자 눈높이 · '+o.text;
  get('note').textContent=o.dataset.note;get('source').href=o.dataset.video;
  get('source').textContent='포르쉐 원본 '+o.dataset.clock+'에서 보기 ↗';
  get('prev').disabled=i===0;get('next').disabled=i===place.length-1;
}
place.onchange=()=>show(place.selectedIndex);get('prev').onclick=()=>show(place.selectedIndex-1);get('next').onclick=()=>show(place.selectedIndex+1);show(0);
</script></html>'''
(qa/'nordschleife-reference.html').write_text(page.replace('OPTIONS','\n'.join(opts)).replace('FIRSTURL',first_url).replace('FIRSTNOTE',html.escape(rows[0][4])),encoding='utf-8')
