(() => {
  'use strict';
  const script = document.currentScript;
  if (!script) return;
  const base = new URL('../', script.src);
  const current = new URL(location.href);
  const folder = current.pathname.split('/').filter(Boolean).slice(-2, -1)[0];
  const labs = [
    ['weekend_season2', '주말 계획표 시즌2', '생활·도구', '다른 이의 삶', '자동으로 만난 가상 인물의 일상을 따라가고 중요한 순간을 선택합니다.'],
    ['weekend_recovery_simulator', '주말 회복 플래너', '생활·도구', '계획 비교', '활동과 휴식의 배치를 바꾸고, 같은 가정 안에서 주말 계획의 여유를 비교하세요.'],
    ['qr_generator', 'QR 코드 만들기', '생활·도구', '정보 부호화', '글과 웹주소를 스캔할 수 있는 그림으로 바꿉니다. 입력한 내용, 보정 수준, 저장 크기를 함께 확인하세요.'],
    ['conway-game-of-life', '생명 게임', '패턴·성장', '세포 자동자', '살아 있는 이웃의 수만으로 다음 세대를 정합니다. 작은 시작 무늬가 어떻게 반복하고 이동하는지 관찰하세요.'],
    ['aco_simulator', '개미의 길 찾기', '무리·사회', '확률적 최적화', '개미의 탐색과 페로몬 갱신으로 경로를 개선합니다. 같은 도시 배치에서 설정에 따른 탐색 결과를 비교하세요.'],
    ['boids_simulation', '새 떼의 움직임', '무리·사회', '개체 기반 모형', '피하기, 방향 맞추기, 모이기. 개별 개체의 작은 규칙이 전체 무리의 움직임을 만드는 과정을 살펴보세요.'],
    ['cosmic-simulator-single-div', '클릭으로 만드는 우주', '우주·물리', '합체·분열 실험', '천체를 만들고 합체와 분열을 관찰하세요. 단순한 입자 규칙으로 만든 상호작용 실험입니다.'],
    ['gravity_simulator', '중력과 위성의 궤도', '우주·물리', '뉴턴식 중력', '발사 속도와 방향을 바꿔 여러 위성의 궤도가 어떻게 달라지는지 살펴보세요.'],
    ['langtons_ant_simulator', '랭턴의 개미', '패턴·성장', '격자 위의 규칙', '칸의 색에 따라 회전하고, 색을 바꾼 뒤 한 칸 이동합니다. 두 규칙이 남기는 복잡한 발자취를 따라가세요.'],
    ['ulam_spiral', '울람 나선과 소수', '패턴·성장', '수학 시각화', '정수를 나선으로 배치하고 소수의 위치를 표시합니다. 배치 방식에 따라 드러나는 대각선 무늬를 살펴보세요.'],
    ['fractal_tree_simulator', '반복해서 만드는 나무와 무늬', '패턴·성장', 'L-System', '규칙과 회전 수, 색을 조합해 나만의 무늬를 그리거나 번호로 같은 그림을 다시 만들어 보세요.'],
    ['dla_simulator', '입자 모양 성장 실험', '패턴·성장', '확산 제한 응집', '무작위로 움직이는 입자가 접촉하며 가지를 만듭니다. 붙을 확률과 이웃 판정이 성장 모양에 미치는 영향을 관찰하세요.'],
    ['predator_prey_simulator', '포식자와 먹이의 관계', '생태·순환', '개체 기반 생태 모형', '식물, 초식동물, 육식동물의 먹이 관계를 관찰합니다. 개체 수와 자원이 시간에 따라 함께 변하는 모습을 비교하세요.'],
    ['ant_nitrogen_cycle_simulator', '개미와 땅속 양분', '생태·순환', '양분 이동과 순환', '양분을 옮기는 개미와 식물의 변화를 관찰하세요. 어디로 이동하고 얼마나 남는지 함께 읽을 수 있습니다.'],
    ['schelling_segregation_simulator', '이웃 선호와 주거 분리', '무리·사회', 'Schelling 모형', '개별 주민의 이웃 선호가 전체 배치에 미치는 영향을 살펴보세요. 조건 충족 비율과 같은 집단의 이웃 비율을 구분해 읽습니다.'],
    ['vicsek_boids_simulator', '무리가 방향을 맞추는 두 방식', '무리·사회', 'Vicsek / Boids', '이웃의 방향을 따라가는 방식과 세 힘을 조합하는 방식을 비교합니다. 국소 규칙과 전체 정렬의 관계를 관찰하세요.'],
    ["ink_time_machine","잉크 타임머신","우주·물리", '가역 흐름과 확산', '색과 모양을 고르고 잉크를 섞은 뒤 흐름을 되돌려 보세요. 처음 그림과 얼마나 닮았나요?'],
    ["sound_maze","소리 미로","우주·물리", '파동의 간섭과 회절', '두 음원과 벽을 배치해 보세요. 진폭과 간섭 지도를 바꿔 가며 소리가 줄어드는 곳을 찾을 수 있어요.'],
    ["evolving_vehicles","진화하는 탈것","패턴·성장","물리와 유전 알고리즘","서로 다른 탈것을 경주시켜 다음 세대를 만들어 보세요. 지형과 돌연변이에 따라 몸체와 바퀴가 어떻게 달라지는지 관찰합니다."],
    ["evolving_vehicles_2","진화하는 탈것 2","우주·물리","원메이크 레이스와 튜닝 진화","실제 서킷과 고도를 3D로 관찰하세요. 한 차종의 다양한 출고 사양으로 레이싱 라인을 달리며, 예산 안에서 빠른 튜닝을 세대별로 찾습니다."],
    ["evolving_drift","진화하는 드리프트","우주·물리","운전 조작의 진화","실제 대회 구간을 재구성한 코스에서 같은 순정 후륜 차량의 진입·카운터·가속 조작을 진화시키고 리플레이로 비교합니다."],
    ["shadow_sculpture","그림자 조각 공방","우주·물리","입체와 그림자","하나의 입체 조각에서 서로 다른 두 그림자를 만들어 보세요. 그림자를 유지하며 블록을 줄이고 나만의 조각을 만듭니다."],
    ["auxetic_workshop","늘리면 넓어지는 구조물","우주·물리", '11가지 구조', '회전판부터 가위살 고리까지, 구조를 펼치며 폭과 높이, 연결점의 이동을 관찰하세요.'],
    ["rolling_shutter","이상한 카메라","생활·도구","시간차 촬영","줄마다 다른 순간을 찍으면 움직이는 물체는 어떻게 보일까요? 촬영 시간과 움직임을 조절해 이상한 사진을 재현해 보세요."],
    ["braess_city","지름길을 닫아라","무리·사회","혼잡과 경로 선택","도로를 열고 닫으며, 각자의 빠른 선택이 도시 전체의 통근 시간을 어떻게 바꾸는지 비교합니다."],
    ["treasure_lab","보물지도 연구소","무리·사회", '집단 탐색과 정보 공유', '발견한 정보를 언제 나눌까요? 같은 지도를 탐색하며 세 가지 공유 방식의 수확을 비교하세요.'],
    ["microbial_commons","배양접시의 배신자","생태·순환","집단 성장과 협력","접시를 나누고 균을 옮기며, 각 접시와 전체에서 협력균의 비율이 어떻게 달라지는지 살펴봅니다."],
    ["reef_market","산호초 청소 가게","생태·순환","생물학적 시장과 학습","손님 물고기의 이동과 관찰 조건을 바꾸고, 청소 가게의 서비스와 선택이 달라지는 과정을 살펴봅니다."],
    ["music_worlds","인기곡의 평행우주","무리·사회","사회적 영향과 인기","같은 곡으로 여러 음악 시장을 시작하고, 인기 정보와 추천 노출이 서로 다른 성공을 만드는지 비교합니다."],
    ["information_cascade","줄 선 쪽이 정답일까?","무리·사회","비공개 신호와 정보 연쇄","나만의 힌트와 앞사람의 선택으로 답을 고른 뒤, 숨은 정보를 공개하고 순서를 바꿔 다시 실험합니다."],
    ['stopped_saturday', '멈춘 토요일', '생활·도구', '선택형 이야기', '깁스를 한 채 맞는 토요일을 열두 번의 선택으로 보내 봅니다.'],
    ['routine_bot', '루틴봇: 집으로 가는 코드', '패턴·성장', '명령 블록 퍼즐', '명령을 조합해 로봇을 집으로 보내고 반복, 조건, 함수를 발견하세요.']
  ];
  const index = labs.findIndex(lab => lab[0] === folder);
  if (index < 0 || document.querySelector('.lab-topbar')) return;
  const [id, title, category, model, description] = labs[index];
  // A bundled experiment may contain an older CSS snapshot. Load the current
  // shared stylesheet as well so published labs always follow the site theme.
  const styleUrl = new URL('assets/simulator.css', base).href;
  if (![...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === styleUrl)) {
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = styleUrl;
    const bundledTheme = document.querySelector('style[data-websim-theme-snapshot]');
    if (bundledTheme) stylesheet.addEventListener('load', () => {
      if (bundledTheme.sheet) bundledTheme.sheet.disabled = true;
    });
    document.head.append(stylesheet);
  }
  document.body.classList.add('websim-page', 'lab-page');
  document.body.dataset.lab = id;
  document.documentElement.lang = 'ko';
  document.title = `${title} · WebSim`;

  // Embedded experiments retain their compact layout and omit site navigation.
  if (window.self !== window.top && !window.frameElement?.hasAttribute('data-websim-full-page')) {
    document.body.classList.add('lab-embedded');
    return;
  }
  const helpUrl = new URL(`${id}/${id}_doc.html`, base).href;
  const homeUrl = new URL('index.html#catalog', base).href;
  const logo = new URL('assets/favicon.svg', base).href;
  const header = document.createElement('header');
  header.className = 'websim-nav lab-topbar';
  header.innerHTML = `<div class="lab-topbar-inner">
    <a class="lab-brand websim-home" href="${homeUrl}" aria-label="WebSim 전체 도구 목록"><img src="${logo}" width="34" height="34" alt="">WebSim</a>
    <div class="lab-topbar-right">
      <details class="lab-switcher"><summary>다른 실험 <span aria-hidden="true">⌄</span></summary><div class="lab-switcher-menu"><p>시뮬레이터 둘러보기</p><nav aria-label="${labs.length}개 도구 목록">${labs.map(([slug, name, group]) => `<a href="${new URL(`${slug}/${slug === 'dla_simulator' ? 'standalone' : slug === 'weekend_season2' ? 'index' : slug}.html`, base).href}"${slug === id ? ' aria-current="page"' : ''}><span>${name}</span><small>${group}</small></a>`).join('')}</nav><a class="lab-all-tools" href="${homeUrl}">전체 도구 목록 보기 <span aria-hidden="true">↗</span></a></div></details>
      <a class="lab-help-link" href="${helpUrl}">사용법 <span aria-hidden="true">↗</span></a>
    </div>
  </div>`;
  const heading = document.createElement('section');
  heading.className = 'lab-heading';
  heading.setAttribute('aria-labelledby', 'lab-title');
  heading.innerHTML = `<div class="lab-heading-row">
    <div class="lab-titles"><div class="lab-breadcrumb"><a href="${homeUrl}">전체 실험</a><span aria-hidden="true">/</span><a href="${new URL('index.html?category=' + encodeURIComponent(category) + '#catalog', base).href}">${category}</a></div>
      <h1 id="lab-title">${title}</h1>
    </div>
  </div>
  <p class="lab-description">${description}</p>`;
  const skip = document.createElement('a');
  skip.className = 'lab-skip-link';
  skip.href = '#lab-experiment';
  skip.textContent = '실험 화면으로 건너뛰기';
  const app = document.querySelector('.sim-app') || document.querySelector('main') || document.body.querySelector('div');
  if (app) {
    app.id ||= 'lab-experiment';
    skip.href = '#' + app.id;
    if (!app.hasAttribute('tabindex')) app.setAttribute('tabindex', '-1');
  }
  document.body.prepend(skip, header, heading);
  const footer = document.createElement('footer');
  footer.className = 'lab-footer';
  footer.innerHTML = `<span>WebSim <span aria-hidden="true">/</span> ${model}</span><a href="${helpUrl}">이 실험의 규칙과 근거 읽기 <span aria-hidden="true">↗</span></a>`;
  document.body.append(footer);
  const appearance = document.createElement('div');
  appearance.className = 'lab-appearance';
  const focusButton = document.createElement('button');
  focusButton.type = 'button';
  focusButton.setAttribute('aria-label', '집중 보기');
  focusButton.title = '집중 보기';
  focusButton.className = 'lab-focus-toggle';
  focusButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/></svg>집중 보기';
  focusButton.setAttribute('aria-pressed', 'false');
  const focusExit = document.createElement('button');
  focusExit.type = 'button';
  focusExit.className = 'lab-focus-exit';
  focusExit.textContent = '집중 보기 종료 · Esc';
  focusExit.hidden = true;
  let priorScroll = 0;
  function focusView(value) {
    if (value) priorScroll = window.scrollY;
    document.body.classList.toggle('lab-focus', value);
    focusButton.setAttribute('aria-pressed', String(value));
    focusExit.hidden = !value;
    if (value) { window.scrollTo(0, 0); focusExit.focus({ preventScroll: true }); }
    else { window.scrollTo(0, priorScroll); focusButton.focus({ preventScroll: true }); }
    window.dispatchEvent(new Event('resize'));
  }
  focusButton.addEventListener('click', () => focusView(true));
  focusExit.addEventListener('click', () => focusView(false));
  appearance.append(focusButton);
  heading.querySelector('.lab-heading-row').append(appearance);
  document.body.prepend(focusExit);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.body.classList.contains('lab-focus')) focusView(false);
  });
  if (![...document.scripts].some(item => item.src === new URL('assets/ambient.js', base).href)) {
    const ambient = document.createElement('script');
    ambient.src = new URL('assets/ambient.js', base).href;
    document.head.append(ambient);
  }
  // Link the live panels without duplicating inputs or restarting a running lab.
  // Three labs already move their previews into the settings pane on phones.
  const root = app?.shadowRoot || app;
  const stage = root?.querySelector('.sim-stage-panel');
  const controls = root?.querySelector('.sim-controls-panel');
  if (stage && controls) {
    const jumps = document.createElement('nav');
    jumps.className = 'lab-jumps';
    jumps.setAttribute('aria-label', '실험 영역 이동');
    if (['music_worlds','rolling_shutter','treasure_lab'].includes(id)) jumps.classList.add('with-preview');
    for (const [label, panel] of [[id === 'qr_generator' ? '결과 보기' : '실험 화면', stage],
      [id === 'qr_generator' ? '내용 입력' : '설정 조절', controls]]) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.textContent = label;
      jump.addEventListener('click', () => {
        if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
        panel.focus({preventScroll: true});
        panel.scrollIntoView({block: 'start'});
      });
      jumps.append(jump);
    }
    app.before(jumps);
  }
  const switcher = header.querySelector('.lab-switcher');
  document.addEventListener('click', event => { if (!switcher.contains(event.target)) switcher.open = false; });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && switcher.open) { switcher.open = false; switcher.querySelector('summary').focus(); }
  });
  document.querySelectorAll('input[id],select[id],textarea[id]').forEach(control => {
    if (control.labels?.length || control.hasAttribute('aria-label') || control.hasAttribute('aria-labelledby')) return;
    const sibling = control.previousElementSibling;
    if (sibling?.tagName === 'LABEL' && !sibling.htmlFor) sibling.htmlFor = control.id;
  });
})();
