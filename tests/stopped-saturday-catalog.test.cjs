const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cards = [...home.matchAll(/<article class="tool-card"[\s\S]*?<\/article>/g)].map(match => match[0]);
const saturday = cards.find(card => card.includes('<h3>멈춘 토요일</h3>'));
const legacyLaunches = [
  'evolving_vehicles_2/evolving_vehicles_2.html', 'weekend_season2/index.html',
  'routine_bot/routine_bot.html', 'braess_city/braess_city.html', 'treasure_lab/treasure_lab.html',
  'microbial_commons/microbial_commons.html', 'reef_market/reef_market.html',
  'music_worlds/music_worlds.html', 'information_cascade/information_cascade.html',
  'shadow_sculpture/shadow_sculpture.html', 'auxetic_workshop/auxetic_workshop.html',
  'rolling_shutter/rolling_shutter.html', 'ink_time_machine/ink_time_machine.html',
  'sound_maze/sound_maze.html', 'evolving_vehicles/evolving_vehicles.html',
  'weekend_recovery_simulator/weekend_recovery_simulator.html', 'qr_generator/qr_generator.html',
  'conway-game-of-life/conway-game-of-life.html', 'aco_simulator/aco_simulator.html',
  'boids_simulation/boids_simulation.html', 'cosmic-simulator-single-div/cosmic-simulator-single-div.html',
  'gravity_simulator/gravity_simulator.html', 'langtons_ant_simulator/langtons_ant_simulator.html',
  'ulam_spiral/ulam_spiral.html', 'fractal_tree_simulator/fractal_tree_simulator.html',
  'dla_simulator/standalone.html', 'predator_prey_simulator/predator_prey_simulator.html',
  'ant_nitrogen_cycle_simulator/ant_nitrogen_cycle_simulator.html',
  'schelling_segregation_simulator/schelling_segregation_simulator.html',
  'vicsek_boids_simulator/vicsek_boids_simulator.html'
];

test('catalog counts agree with all 32 unique cards and retain the season 2 feature', () => {
  assert.equal(cards.length, 32);
  const titles = cards.map(card => card.match(/<h3>(.*?)<\/h3>/)[1]);
  assert.equal(new Set(titles).size, cards.length);
  assert.match(home, /<title>WebSim · 32가지 생활·과학 시뮬레이터<\/title>/);
  assert.match(home, /생활·사회·물리 등 32개 WebSim 도구/);
  assert.match(home, />32개 도구 둘러보기 /);
  assert.match(home, />전체 32개 도구<\/p>/);
  assert.match(home, /data-category="all" aria-pressed="true">.*전체<\/button>/);
  assert.match(home, /class="hero-link" href="weekend_season2\/index.html"/);
  assert.match(home, /class="hero-link" href="gravity_simulator\/gravity_simulator.html"/);
  assert.match(home, /class="hero-link" href="ink_time_machine\/ink_time_machine.html"/);
  assert.match(fs.readFileSync(path.join(root, 'README.md'), 'utf8'), /시뮬레이터와 도구 32개/);
});

test('new card exposes the requested category, exact description, tags, and every search keyword', () => {
  assert.ok(saturday);
  assert.match(saturday, /data-category="생활·도구"/);
  assert.ok(saturday.includes('깁스를 하고 처음 맞는 주말. 열두 번의 선택에 따라 시간과 몸의 상태가 달라지는 하루를 경험해보세요.'));
  for (const tag of ['선택형 이야기', '일상의 발견']) assert.ok(saturday.includes(`<span>${tag}</span>`));
  const keywords = saturday.match(/data-keywords="([^"]+)"/)[1];
  for (const keyword of ['주말', '토요일', '선택', '이야기', '무료함', '몰입', '접근성', '이동 제약', '경험', 'saturday', 'interactive story']) {
    assert.ok(keywords.includes(keyword), `Missing keyword: ${keyword}`);
  }
  assert.match(saturday, /class="try-link" href="stopped_saturday\/stopped_saturday.html"/);
  assert.match(saturday, /href="stopped_saturday\/stopped_saturday_doc.html"/);
});

test('all 30 previous launches remain registered and every catalog local page still exists', () => {
  const launches = cards.map(card => card.match(/class="try-link" href="([^"]+)"/)[1]);
  assert.deepEqual([...launches].sort(), [...legacyLaunches, 'stopped_saturday/stopped_saturday.html', 'evolving_drift/evolving_drift.html'].sort());
  assert.ok(launches.includes('evolving_drift/evolving_drift.html'));
  const links = cards.flatMap(card => [...card.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(match => match[1]));
  const localLinks = links.filter(href => !/^(?:https?:|#)/.test(href));
  assert.equal(localLinks.length, 64);
  for (const href of localLinks) assert.ok(fs.existsSync(path.join(root, href.split(/[?#]/)[0])), `Missing catalog destination: ${href}`);
});

test('guide uses the shared documentation shell and preserves local navigation', () => {
  const guidePath = path.join(root, 'stopped_saturday/stopped_saturday_doc.html');
  const guide = fs.readFileSync(guidePath, 'utf8');
  assert.match(guide, /href="\.\.\/assets\/docs.css"/);
  assert.match(guide, /src="\.\.\/assets\/docs.js"/);
  for (const href of ['../index.html', '../index.html#catalog', 'stopped_saturday.html']) {
    assert.ok(guide.includes(`href="${href}"`));
    assert.ok(fs.existsSync(path.resolve(path.dirname(guidePath), href.split('#')[0])));
  }
  for (const name of ['취미에 푹 빠진 토요일', '누군가에게 말을 건 토요일', '외출 방법을 알아본 토요일', '쉬면서 보낸 토요일', '주변을 둘러본 토요일', '새로운 일을 시작한 토요일']) {
    assert.ok(guide.includes(name));
  }
  assert.ok(guide.includes('의료적 판단이나 조언을 제공하지 않습니다.'));
  assert.ok(guide.includes('개인정보나 플레이 결과를 서버에 전송하지 않으며'));
});

test('all tools have a unique WebP preview, a switcher entry and an optional bookmark', () => {
  const images = new Set();
  const shared = fs.readFileSync(path.join(root, 'assets/simulator.js'), 'utf8');
  const upgraded = [];
  for (const card of cards) {
    const slug = card.match(/class="try-link" href="([^/]+)\//)[1];
    const src = card.match(/<img src="([^"]+\.webp)"/)[1];
    assert.equal(src, 'assets/photos/' + slug + '.webp');
    const data = fs.readFileSync(path.join(root, src));
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert.ok(data.length < 120000, src);
    images.add(src);
    assert.ok(shared.includes("['" + slug + "'") || shared.includes('["' + slug + '"'), slug);
    assert.match(card, /class="save"[^>]+aria-pressed="false"/);
    if (card.includes('data-updated')) upgraded.push(slug);
  }
  assert.equal(images.size, 32);
  assert.deepEqual(upgraded.sort(), ['auxetic_workshop','fractal_tree_simulator','gravity_simulator','ink_time_machine','sound_maze','treasure_lab']);
});
