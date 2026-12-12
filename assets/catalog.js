(() => {
  'use strict';
  const one = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const search = one('#search');
  const filters = all('.category-filters button');
  const views = all('[data-view]');
  const modes = all('[data-mode]');
  const grid = one('.tool-grid');
  const empty = one('.empty-state');
  const reset = one('#clear-filters');
  const hero = one('.hero');
  const slides = all('.slide');
  const pick = (items, key, value) => items.find(item => item.dataset[key] === value)?.dataset[key] || items[0].dataset[key];
  const mark = (items, key, value) => items.forEach(item => item.setAttribute('aria-pressed', String(item.dataset[key] === value)));
  const params = new URLSearchParams(location.search);
  let category = pick(filters, 'category', params.get('category'));
  let view = pick(views, 'view', params.get('view'));
  let slide = 0;
  let saved = new Set();
  let mode = 'grid';
  try {
    const ids = JSON.parse(localStorage.getItem('websim.saved') || '[]');
    if (Array.isArray(ids)) saved = new Set(ids);
    mode = pick(modes, 'mode', localStorage.getItem('websim.mode'));
  } catch { /* Private browsing can restrict storage. Keep this tab usable. */ }
  search.value = params.get('q') || '';

  const cards = all('.tool-card').map(card => {
    const id = card.querySelector('.try-link').getAttribute('href');
    const button = card.querySelector('.save');
    button.hidden = false;
    button.setAttribute('aria-pressed', String(saved.has(id)));
    button.addEventListener('click', () => {
      const next = grid.querySelectorAll('.tool-card:not([hidden]) .save');
      const here = [...next].indexOf(button);
      if (saved.has(id)) saved.delete(id);
      else saved.add(id);
      button.setAttribute('aria-pressed', String(saved.has(id)));
      try { localStorage.setItem('websim.saved', JSON.stringify([...saved])); } catch {}
      if (view === 'saved') {
        update(false);
        (next[here + 1] || next[here - 1] || reset).focus();
      }
    });
    const copy = [...card.querySelectorAll('.card-meta, h3, p, .card-tags span')].map(el => el.textContent).join(' ');
    return { card, id, text: normalize(copy + ' ' + card.dataset.keywords) };
  });

  function update(writeUrl = true) {
    const terms = search.value.trim().split(/\s+/).filter(Boolean).map(normalize);
    let visible = 0;
    cards.forEach(({card, id, text}) => {
      const inView = view === 'all' || (view === 'saved' ? saved.has(id) : card.hasAttribute('data-updated'));
      const show = inView && (category === 'all' || card.dataset.category === category) &&
        terms.every(term => text.includes(term));
      card.hidden = !show;
      if (show) visible++;
    });
    mark(filters, 'category', category);
    mark(views, 'view', view);
    one('#catalog-title span').textContent = {all:'시뮬레이터', updated:'최근 업데이트', saved:'즐겨찾기'}[view];
    one('#catalog-title b').textContent = visible;
    one('#result-count').textContent = '전체 ' + cards.length + '개 중 ' + visible + '개 표시';
    hero.hidden = view !== 'all';
    empty.hidden = visible !== 0;
    if (!visible) {
      const noSaved = view === 'saved' && !cards.some(item => saved.has(item.id));
      empty.querySelector('h3').textContent = noSaved ? '아직 즐겨찾기가 없습니다' : '일치하는 시뮬레이터가 없습니다';
      empty.querySelector('p').textContent = noSaved ? '카드의 책갈피를 누르면 이 브라우저에 저장됩니다.' : '검색어나 주제를 바꿔 보세요.';
      reset.textContent = noSaved ? '시뮬레이터 둘러보기' : '검색과 필터 초기화';
    }
    if (writeUrl) {
      const url = new URL(location.href);
      const set = (key, value) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
      set('q', search.value.trim());
      set('category', category === 'all' ? '' : category);
      set('view', view === 'all' ? '' : view);
      try { history.replaceState(null, '', url); } catch {}
    }
  }
  function showView(next) {
    view = next;
    category = 'all';
    search.value = '';
    update();
    window.scrollTo(0, 0);
  }
  function changeMode(next) {
    mode = next;
    grid.classList.toggle('list', mode === 'list');
    mark(modes, 'mode', mode);
  }
  function changeSlide(amount) {
    slide = (slide + amount + slides.length) % slides.length;
    slides.forEach((item, index) => { item.hidden = index !== slide; });
    one('.page-number b').textContent = String(slide + 1).padStart(2, '0');
  }
  all('.slide-controls button').forEach((button, i) => button.addEventListener('click', () => changeSlide(i ? 1 : -1)));
  modes.forEach(button => button.addEventListener('click', () => {
    changeMode(button.dataset.mode);
    try { localStorage.setItem('websim.mode', mode); } catch {}
  }));
  views.forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
  filters.forEach(button => button.addEventListener('click', () => { category = button.dataset.category; update(); }));
  search.addEventListener('input', () => update());
  reset.addEventListener('click', () => {
    const noSaved = view === 'saved' && !cards.some(item => saved.has(item.id));
    showView(noSaved ? 'all' : view);
    search.focus();
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.target.closest('input, textarea, select, [contenteditable]')) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });
  all('.header-inner nav, .catalog-tools, .slide-controls, .search-field').forEach(item => { item.hidden = false; });
  changeMode(mode);
  update(false);
})();
