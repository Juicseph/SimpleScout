/*
 * Drives the newer pages in Chromium on the sample: finding and saving rallies, the team reports, player reels and recruiting videos,
 * a second camera, marking run-ups, and the serve receive planner.
 *   node volleyball/test/pages.cjs           everything
 *   node volleyball/test/pages.cjs reels     one part: matches, board, teams, confs, rallies, slow, reports, reels, recruit, angles, approach, receive, receive3d, statcheck, several, files, beat, spot, next, folder, backup, best, pad, pad3d, cards, routes, blocks, goals, older, habits, deflect, stops, radio, voice, league, helper or tabs
 * Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const SAMPLE = path.join(__dirname, '../sample');
const URL_ = 'file://' + path.join(__dirname, '../index.html');
const errors = [];
const eq = (got, want, what) => { assert.deepEqual(got, want, what); console.log('ok  ' + what); };
const ok = (is, what, got) => { assert.ok(is, `${what}: ${JSON.stringify(got)}`); console.log('ok  ' + what); };

// The app on one page, with the first sample match and its home team in view.
async function open(b, hash) {
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(`${hash}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${hash}: ${m.text()}`));
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  await p.evaluate((to) => { window.showOpenFilePicker = undefined; const m = VB.store.data.matches.get('sample-m1'); VB.app.setScope({ teamId: m.teamA, matchIds: [m.id] }); location.hash = to; }, hash);
  await p.waitForFunction((to) => location.hash === to && document.querySelector('main h1, main h2'), hash);
  return p;
}
const button = (p, name) => p.getByRole('button', { name });

async function rallies(b) {
  const p = await open(b, '#/rallies');
  const all = await p.locator('.found tbody tr').count();
  await p.fill('.find-box', '#11, rotation 1, lost');
  await p.waitForFunction((n) => document.querySelectorAll('.found tbody tr').length < n, all);
  const want = await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); return VB.points.list(VB.app.touches().all, m.teamA).filter((r) => r.rot === 1 && !r.won && r.R.hits.some((x) => x.team === 'A' && x.num === '11')).length; });
  eq(await p.locator('.found tbody tr').count(), want, 'the finder shows the rallies the words ask for');
  await p.locator('.found tbody tr').first().click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count() >= 1, true, 'a found rally plays');
  await p.locator('dialog.watch').getByRole('button', { name: 'Close' }).click();
  // From a clip of one attack to rallies like it.
  await p.evaluate(() => { const r = VB.app.rows().find((x) => x.num === '11' && x.type === '4'); VB.watch([r], 'One'); });
  await button(p, 'Find more like this').click();
  await p.waitForFunction(() => !document.querySelector('dialog.watch') && /Like/i.test(document.querySelector('main').innerText));
  ok(await p.locator('.found tbody tr').count() > 0, 'Find more like this opens the finder with the same kind of rally');
  await p.evaluate(() => { location.hash = '#/film'; });
  await p.locator('.match').filter({ hasText: 'Ridgeline vs Copper' }).getByRole('button', { name: /^More/ }).click();
  await p.locator('.menu button', { hasText: 'Rallies only' }).click();
  await p.waitForSelector('dialog.watch, .found');
  console.log('ok  Rallies only opens from a match');
  await p.close();
}

// The sample film is WebM, which cannot be cut, so this goes through the slower way of saving.
async function slow(b) {
  const p = await open(b, '#/rallies');
  await p.evaluate(() => { VB.reels.SIZES.splice(0, 2, [320, 180]); const m = VB.store.data.matches.get('sample-m1'); const r = VB.points.list(VB.app.touches().all, m.teamA).filter((x) => x.R.hits.length <= 3).slice(0, 1); VB.saveRallies(r, 'One rally'); });
  const [pick] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.cut .btn.primary').click()]);
  await pick.setFiles(path.join(SAMPLE, 'ridgeline-copper-valley.webm'));
  await p.waitForSelector('.cut-job .btn.primary');
  ok(/WebM|copied|MP4/i.test(await p.locator('.cut-job').innerText()), 'a film that cannot be cut says so and offers the other way');
  await p.locator('.cut-job .btn.primary').click();
  const more = p.locator('.reel-save .btn.primary');
  await more.waitFor();
  if (/video/i.test(await more.innerText())) { const wait = p.waitForEvent('filechooser', { timeout: 1500 }).catch(() => null); await more.click(); const c = await wait; if (c) await c.setFiles(path.join(SAMPLE, 'ridgeline-copper-valley.webm')); }
  await p.waitForSelector('.reel-save a[download], .reel-save a.btn', { timeout: 60000 });
  console.log('ok  and saves the rally that way');
  await p.close();
}

async function reports(b) {
  const p = await open(b, '#/story');
  eq(await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); const list = VB.points.list(VB.app.touches().all, m.teamA); return list.length === VB.store.ralliesOf(m.id).rallies.length; }), true, 'every rally is in the match story');
  for (const [hash, sel, what] of [['#/story', 'main svg', 'what decided it'], ['#/oncourt', 'main table tbody tr', 'on and off the court'], ['#/setter', 'main .forecast .lanes, main .forecast p', 'the setter forecast'], ['#/setter/speed/spot', 'main .acc-spread, main [class*="acc-"]', 'setter accuracy'], ['#/attackers/11', '.approach, main table', 'a hitter against the block']]) {
    await p.evaluate((h) => { location.hash = h; }, hash);
    await p.waitForSelector(sel);
    ok(await p.locator(sel).count() > 0, `${what} is drawn`);
  }
  await p.evaluate(() => { location.hash = '#/serve'; });
  await button(p, 'Serve risk').click();
  await p.waitForSelector('main [class*="risk-"]');
  console.log('ok  serve risk is drawn');
  const stray = [];
  for (const hash of ['film', 'rallies', 'reels', 'settracker', 'attackers', 'attackers/11', 'tendencies', 'setter', 'setter/best', 'setter/spot', 'setter/speed/time', 'setter/speed/spot', 'serve', 'defense', 'defense/dig', 'rotations', 'oncourt', 'story', 'beaten', 'season', 'matchup', 'receive', 'playbook', 'report', 'averages', 'wins', 'teamslike', 'playerslike']) {
    await p.evaluate((h) => { location.hash = '#/' + h; }, hash);
    await p.waitForTimeout(250);
    const got = await p.evaluate(() => (document.querySelector('main').innerText.match(/.{0,30}\b(null|undefined|NaN|Infinity)\b.{0,30}/) || [])[0]);
    if (got) stray.push([hash, got]);
  }
  eq(stray, [], 'no page shows a stray null or NaN');
  for (const hash of ['#/story', '#/oncourt', '#/receive', '#/rallies', '#/reels', '#/attackers/11']) {
    await p.setViewportSize({ width: 400, height: 800 });
    await p.evaluate((h) => { location.hash = h; }, hash);
    await p.waitForTimeout(350);
    eq(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${hash} fits a phone`);
  }
  await p.close();
}

async function reels(b) {
  const p = await open(b, '#/reels');
  await button(p, 'Make a reel for every player').click();
  const n = await p.locator('.preels tbody tr').count();
  await button(p, /^Make all/).click();
  await p.waitForFunction((k) => VB.reels.all().length === k, n);
  console.log('ok  every player gets a reel');
  await p.locator('.preels').getByRole('button', { name: /^Open/ }).first().click();
  await p.waitForSelector('.reel-list li');
  const made = await p.evaluate(() => { const r = VB.reels.get(location.hash.split('/')[2]); const at = (t) => r.items.findIndex((x) => x.card && x.card.title === t); const clips = r.items.filter((x) => !x.card); const right = clips.every((x) => { const a = [...VB.store.data.attacks.values()].find((y) => y.matchId === x.matchId && Math.abs(y.t - x.t) < 0.01); return !a || a.num === r.who.num || x.text !== 'Kill'; }); return { best: at('Best plays'), errors: at('Errors') > 0, right, clips: clips.length }; });
  eq([made.best, made.errors, made.right], [0, true, true], 'with a card, then the best plays, then the errors, all by that player');
  const length = () => p.evaluate(() => VB.reels.length(VB.reels.get(location.hash.split('/')[2])));
  const was = await length();
  await p.locator('.reel-list .reel-go').nth(1).click();
  await button(p, 'Before half a second later').click();
  await p.waitForFunction((x) => VB.reels.length(VB.reels.get(location.hash.split('/')[2])) < x - 0.4, was);
  console.log('ok  a clip can be trimmed');
  await p.reload();
  await p.waitForSelector('.reel-list li');
  ok(await length() < was, 'the trim is kept');
  await p.locator('.reel-list .reel-go').nth(1).click();
  await p.locator('.reel-edit').getByRole('button', { name: '3D' }).click();
  await p.waitForFunction(() => /reconstruction/.test(document.querySelector('.reel-edit').innerText));
  eq(/null|undefined/.test(await p.locator('.reel-edit').innerText()), false, 'a clip can be shown in 3D instead');
  const playIcon = () => p.locator('[aria-label="Play or pause"] svg').innerHTML();
  const paused = await playIcon();
  await p.locator('[aria-label="Play or pause"]').click();
  await p.waitForFunction((x) => document.querySelector('[aria-label="Play or pause"] svg').innerHTML !== x, paused);
  await p.evaluate(() => VB.views.recruiting());
  await p.waitForFunction((x) => document.querySelector('[aria-label="Play or pause"] svg').innerHTML === x, paused, { timeout: 60000 });
  eq(await playIcon(), paused, 'a reel stops when a dialog opens over it');
  await p.keyboard.press('Escape');
  // Asking again opens the same one, trims and all.
  const id = await p.evaluate(() => location.hash);
  await p.evaluate(() => { const r = VB.reels.get(location.hash.split('/')[2]); location.hash = '#/film'; return VB.views.playerReel(r.who.num); });
  await p.waitForFunction((x) => location.hash === x, id);
  eq(await p.evaluate(() => VB.reels.all().length), n, 'asking for the same reel again opens the one already made');
  await p.close();
}

async function recruit(b) {
  const p = await open(b, '#/reels');
  await p.evaluate(() => { VB.views.recruiting('11'); });
  const field = (name) => p.locator('dialog').getByLabel(name, { exact: true });
  await field('Height').fill('6′1″');
  await field('Contact').fill('coach@example.com');
  await field('Contact').blur();
  await button(p, 'Make video').click();
  await p.waitForSelector('.reel-list li');
  const R = () => p.evaluate(() => { const r = VB.reels.get(location.hash.split('/')[2]); const f = VB.reels.profile(r); return { kind: r.kind, lines: f.lines, contact: f.contact, pos: f.pos, open: VB.reels.uncircled(r).length, n: r.items.length, secs: VB.reels.length(r), ring: r.items[0].ring }; });
  const a = await R();
  eq([a.kind, a.lines, a.contact, a.pos, a.open], ['recruit', [['Height', '6′1″']], 'coach@example.com', 'Outside hitter', a.n], 'the opening card has what was typed, and nothing that was not');
  await p.locator('.reel-list .reel-go').first().click();
  await p.waitForFunction(() => { const v = document.querySelector('.reel-src video'); return v && v.readyState > 1 && !v.seeking; });
  await p.waitForTimeout(500);
  const box = await p.locator('.reel-stage').boundingBox();
  await p.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await p.waitForTimeout(400);
  if (!(await R()).ring) await p.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5); // the first click may stop the film on its first picture
  await p.waitForFunction(() => VB.reels.get(location.hash.split('/')[2]).items[0].ring);
  const c = await R();
  ok(Math.abs(c.ring.x - 0.4) < 0.01 && Math.abs(c.ring.y - 0.5) < 0.01, 'a click puts the circle where the coach clicked', c.ring);
  ok(Math.abs(c.secs - a.secs - 1.5) < 0.01 && c.open === a.open - 1, 'and the clip gets its still', [a.secs, c.secs]);
  const line = await p.locator('.reel-opts.circle').innerText();
  ok(line.includes(`${a.n - 1} left`), 'it says how many still need one', line);
  // The picture has a circle of the app's orange around that point.
  const orange = await p.evaluate(() => { const g = document.querySelector('.reel-over'); const x = VB.reels.get(location.hash.split('/')[2]).items[0].ring; const v = document.querySelector('.reel-src video'); const at = VB.reels.place(v.videoWidth, v.videoHeight, g.width, g.height); const d = g.getContext('2d').getImageData(Math.round(at.x + x.x * at.w + x.r * at.h), Math.round(at.y + x.y * at.h), 1, 1).data; return [...d]; });
  ok(orange[0] > 200 && orange[1] < 160 && orange[2] < 110, 'the circle is on the picture', orange);
  await p.close();
}

async function angles(b) {
  const p = await open(b, '#/attackers/11');
  const gap = () => p.evaluate(() => { const [x, y] = [document.querySelector('.stage video'), document.querySelector('.pane2 video')]; return y && y.readyState > 1 ? x.currentTime - y.currentTime : null; });
  await p.evaluate(() => VB.watch(VB.app.rows().filter((r) => r.num === '11' && r.set === 1).slice(2, 6), 'Clips'));
  const shift = await p.evaluate(() => { const a = VB.store.data.matches.get('sample-m1').angles[0]; return -VB.angles.fit(a.pairs).shift; });
  await p.waitForSelector('.angle-btn:not([hidden])');
  await p.keyboard.press('v');
  eq(await p.locator('.player.on-second').count(), 1, 'V shows the second film in place of the first');
  await p.keyboard.press('v');
  await p.waitForFunction(() => { const v = document.querySelector('.pane2 video'); return v && v.readyState > 1 && !v.paused; });
  await p.waitForTimeout(1500);
  const run = [];
  for (let i = 0; i < 5; i++) { run.push(Math.abs((await gap()) - shift)); await p.waitForTimeout(150); }
  ok(run.sort((x, y) => x - y)[2] < 0.12, 'both films play in step', run);
  await p.keyboard.press(' ');
  await p.waitForTimeout(500);
  ok(Math.abs((await gap()) - shift) < 0.03, 'and stop on the same moment', await gap());
  await p.keyboard.press('v');
  eq(await p.locator('.pane2').count(), 0, 'V goes back to one film');
  await p.locator('dialog.watch').getByRole('button', { name: 'Close', exact: true }).click();
  // Adding one by hand to the other match.
  await p.evaluate(() => { location.hash = '#/room/sample-m2'; });
  await p.waitForSelector('.room .angle-btn:not([hidden])');
  await p.waitForFunction(() => document.querySelector('.room .stage video').readyState > 1);
  const add = async (file) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.angle-btn').click()]); await c.setFiles(path.join(SAMPLE, file)); };
  await add('ridgeline-copper-valley-sideline.webm');
  await p.waitForFunction(() => { const v = document.querySelector('.pane2 video'); return v && v.readyState > 1; });
  const match = async (x, y) => { await p.evaluate(([m, s]) => { const [q, w] = [document.querySelector('.stage video'), document.querySelector('.pane2 video')]; q.currentTime = m; w.currentTime = s; }, [x, y]); await p.waitForTimeout(500); await button(p, 'Same moment').click(); await p.waitForTimeout(250); };
  await match(40, 25);
  const pairs = () => p.evaluate(() => VB.store.data.matches.get('sample-m2').angles[0].pairs);
  eq(await pairs(), [[40, 25]], 'one matched moment lines the films up');
  await p.locator('.angle-btn').click();
  await p.getByRole('menuitem', { name: 'Line up again' }).click();
  await match(300, 290); // five seconds out over four minutes: no camera drifts that much
  ok(/do not agree/.test(await p.locator('.angle-line').innerText()), 'two moments that cannot both be right are called out');
  await match(300, 285.1);
  eq(await p.locator('.angle-line').count(), 0, 'and matching one again settles it');
  await p.locator('.angle-btn').click();
  await p.getByRole('menuitem', { name: 'Take off' }).click();
  await p.locator('dialog').last().getByRole('button', { name: 'Take off' }).click();
  await p.waitForFunction(() => !VB.store.data.matches.get('sample-m2').angles.length && !document.querySelector('.pane2'));
  console.log('ok  the second film can be taken off');
  await p.close();
}

async function approach(b) {
  const p = await open(b, '#/attackers/11');
  await p.waitForSelector('.approach .runs');
  const marked = () => p.evaluate(() => VB.store.attacksOf('sample-m1').filter((a) => VB.approach.whole(a)).length);
  const n = await marked();
  eq(await p.locator('.approach .run').count(), n, 'every marked run is drawn');
  await button(p, 'Mark more runs').click();
  await p.waitForFunction(() => { const v = document.querySelector('.marking video'); return v && v.readyState > 1 && !v.seeking; });
  await p.waitForTimeout(400);
  const v = (t) => p.evaluate(async (x) => { const q = document.querySelector('.marking video'); q.currentTime = x; await new Promise((r) => q.addEventListener('seeked', r, { once: true })); }, t);
  const hit = await p.evaluate(() => VB.store.attacksOf('sample-m1').find((a) => a.num === '11' && a.team === 'A' && a.type !== 'Dump' && !a.steps).t);
  const near = await p.evaluate(() => document.querySelector('.marking video').currentTime);
  ok(near < hit && near > hit - 2, 'the film opens near the set', [near, hit]);
  await v(hit - 1.2); await p.keyboard.press('1');
  await p.waitForTimeout(300);
  await v(hit - 1.0); await p.keyboard.press('2');
  await p.waitForTimeout(300);
  await v(hit - 1.1); await p.keyboard.press('3');
  await p.waitForTimeout(200);
  ok(/has to come after/.test(await p.locator('.toast').innerText()), 'moments in an order that cannot happen are refused');
  await v(hit - 0.5); await p.keyboard.press('3');
  await p.waitForTimeout(300);
  await v(hit - 0.3); await p.keyboard.press('4');
  await p.waitForTimeout(300);
  ok(/Left 0\.20 s after the set/.test(await p.locator('.marks-say').innerText()), 'and it says when they left', await p.locator('.marks-say').innerText());
  await p.locator('.marking').getByRole('button', { name: 'Close' }).click();
  await p.waitForFunction((k) => document.querySelectorAll('.approach .run').length === k, n + 1);
  await p.reload();
  await p.waitForSelector('main h1, main h2');
  eq(await marked(), n + 1, 'the marks are kept, and the page has the new run');
  await p.close();
}

async function receive(b) {
  const p = await open(b, '#/receive');
  await p.waitForSelector('.rcv-man');
  const counts = () => p.locator('.rcv-bands tr td:nth-child(2)').allInnerTexts().then((x) => x.map(Number));
  const a = await counts();
  eq(a.reduce((x, y) => x + y, 0), await p.locator('.rcv-ball').count(), 'every serve is counted once');
  const drag = async (z, dx, dy) => { const c = await p.locator(`.rcv-man[data-z="${z}"] circle`).boundingBox(); const [x, y] = [c.x + c.width / 2, c.y + c.height / 2]; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 6 }); await p.mouse.up(); };
  await drag(5, 190, 0);
  await p.waitForSelector('.rcv-rule.bad');
  console.log('ok  an overlap is called out');
  await button(p, 'Run them in 3D').click();
  ok(/overlap/.test(await p.locator('.toast').innerText()), 'and does not run in 3D');
  await button(p, 'Back to the usual').click();
  await p.waitForSelector('.rcv-rule:not(.bad)');
  eq(await counts(), a, 'back to the usual puts everyone back');
  await button(p, 'Fit to these serves').click();
  await p.waitForTimeout(300);
  const c = await counts();
  ok(c[0] >= a[0] && c[3] <= a[3] && !(await p.locator('.rcv-rule.bad').count()), 'the fit gets more serves at a passer and stays legal', [a, c]);
  const kept = await p.evaluate(() => JSON.stringify(VB.store.kv.receive));
  await p.reload();
  await p.waitForSelector('.rcv-man');
  eq(await p.evaluate(() => JSON.stringify(VB.store.kv.receive)), kept, 'the formation is kept');
  eq(await p.evaluate(async () => { const f = VB.store.backup(); const was = JSON.stringify(VB.store.kv.receive); await VB.store.setKV('receive', {}); await VB.store.restore(f); return JSON.stringify(VB.store.kv.receive) === was; }), true, 'and comes back from a backup');
  await p.close();
}

async function receive3d(b) {
  const p = await open(b, '#/receive');
  await p.waitForSelector('.rcv-man');
  const want = await p.evaluate(() => VB.receive.START[1].spots);
  await button(p, 'Run them in 3D').click();
  const f = await (await p.waitForSelector('dialog.replay iframe')).contentFrame();
  await f.waitForFunction(() => window.APP && APP.D && document.querySelector('#busy').hidden, null, { timeout: 60000 });
  const got = await f.evaluate(() => { const R = APP.rallies[0]; return { six: R.six.A, stand: Object.fromEntries(APP.D.actors.filter((q) => q.side === 'A').map((q) => { const w = q.at(APP.D.T0, 'pelvis'); return [q.p.num, [w.x + 4.5, -w.z]]; })), rec: document.querySelector('#rec').textContent }; });
  ok(got.six.every((n, i) => Math.hypot(got.stand[n][0] - want[i + 1][0], got.stand[n][1] - want[i + 1][1]) < 0.35), 'in 3D everyone starts where they were put', got.stand);
  ok(/not video/.test(got.rec), 'and it says it is not video');
  await p.close();
}

// The list of matches: scores, one main button, film added from the row, and one button for bringing matches in.
async function matches(b) {
  const p = await open(b, '#/film');
  const row = p.locator('.match', { hasText: 'Foothill' });
  eq([await row.locator('strong.match-score').textContent(), await row.locator('.match-sets li').allTextContents()], ['1–1', ['19–25', '25–18']], 'a match shows its sets');
  eq(await p.locator('.match-act .btn').evaluateAll((o) => o.map((x) => x.getAttribute('aria-label'))), ['Watch in 3D', 'Open film', 'More for Ridgeline vs Copper Valley', 'Watch in 3D', 'Open film', 'More for Foothill vs Copper Valley, 6 touches to check'], 'two buttons and a menu on each line, which says when there is something to check');
  await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
  await p.waitForSelector('.menu');
  eq(await p.locator('.menu button').allTextContents(), ['Import stats files (.dvw, .xml)', 'Tag film yourself', 'Use a folder for all matches'], 'one button brings matches in, three ways');
  await p.keyboard.press('Escape');
  await p.evaluate(() => { VB.store.data.matches.get('sample-m2').videos = [{ id: 'waiting', name: 'Match video', pending: true }]; VB.app.render(); });
  await row.getByRole('button', { name: /^More/ }).click();
  eq((await p.locator('.menu button').allTextContents()).slice(0, 3), ['Rallies only', 'Check stats6', 'Open without film'], 'the rest is in the menu');
  await p.keyboard.press('Escape');
  const [pick] = await Promise.all([p.waitForEvent('filechooser'), row.getByRole('button', { name: 'Add video' }).click()]);
  await pick.setFiles(path.join(SAMPLE, 'foothill-copper-valley.webm'));
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 0);
  eq(await p.evaluate(() => VB.store.data.matches.get('sample-m2').videos.map((v) => [v.id, v.name, !!v.pending])), [['waiting', 'foothill-copper-valley.webm', false]], 'film added from the row takes the place the stats file kept for it');
  await p.close();
}

// Teams by logo: put on the list with a picture, picked from the row, renamed, backed up, and taken off again.
async function teams(b) {
  const p = await open(b, '#/attackers');
  const row = () => p.locator('.team-pick').evaluateAll((o) => o.map((x) => x.title));
  eq(await row(), ['Ridgeline', 'Copper Valley'], 'the row has the teams with film, my own first');
  await p.locator('.team-pick[title="Copper Valley"]').click();
  eq(await p.evaluate(() => [VB.app.team().name, document.activeElement.title]), ['Copper Valley', 'Copper Valley'], 'a click changes the team, and the highlight stays on it');
  ok(/^copper valley/i.test(await p.locator('.page-head h1').textContent()) && /^(2 matches on film, \d won and \d lost|2 matches on film)$/.test(await p.locator('.page-head p').textContent()), 'the heading says who and how it went', await p.locator('.page-head p').textContent());
  // A made-up logo: a green disk with a gold bar, on nothing, with wide clear edges.
  const logo = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#0a6b3c'; g.beginPath(); g.arc(450, 300, 200, 0, 7); g.fill(); g.fillStyle = '#e0b030'; g.fillRect(300, 270, 300, 60); return c.toDataURL().split(',')[1]; }), 'base64');
  await p.locator('.teams-edit').click();
  await p.locator('.dialog .btn', { hasText: 'Add a team' }).click();
  const line = p.locator('.team-line').last();
  await line.locator('input').first().fill('Granite Hill');
  await line.locator('input').nth(1).fill('North Valley, 3rd');
  const [pick] = await Promise.all([p.waitForEvent('filechooser'), line.locator('.team-face').click()]);
  await pick.setFiles({ name: 'granite.png', mimeType: 'image/png', buffer: logo });
  await line.locator('img.logo').waitFor();
  await p.locator('.dialog-foot .primary').click();
  await p.waitForSelector('.team-pick[title="Granite Hill, no film yet"] img');
  const kept = await p.evaluate(async () => { const t = [...VB.store.data.teams.values()].find((x) => x.name === 'Granite Hill'); const i = new Image(); i.src = t.logo; await i.decode(); return [t.colors, i.width, i.height, t.note]; });
  eq(kept, [{ main: '#0a6b3c', second: '#e0b030' }, 320, 320, 'North Valley, 3rd'], 'a logo is trimmed and made small, and gives the team its colors');
  // On the page: nothing behind it, a white line around its shape, clear beyond that.
  await p.waitForFunction(() => { const i = document.querySelector('.team-pick img.logo'); return i.naturalWidth > 320; });
  const edge = await p.evaluate(() => {
    const i = document.querySelector('.team-pick img.logo');
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const at = (x, y) => [...g.getImageData(x, y, 1, 1).data];
    const e = (c.width - 320) / 2;
    return [at(2, 2)[3], at(e + 160, Math.round(e / 2)), getComputedStyle(i.parentElement).backgroundColor, getComputedStyle(i).backgroundColor];
  });
  eq(edge, [0, [255, 255, 255, 255], 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'], 'a logo has a white outline and no white background');
  await p.locator('.team-pick', { has: p.locator('img') }).click();
  eq([await p.locator('.page-head p').textContent(), await p.locator('.blank-state h2').textContent()], ['North Valley, 3rd · No film yet', 'No film of Granite Hill yet'], 'a team without film opens, and says so');
  eq([await p.locator('.page-head .watermark img').count(), await p.locator('.blank-state .watermark img').count(), await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app').trim())], [1, 1, '#0a6b3c'], 'its logo is behind the heading, and its color runs the buttons');
  for (const x of ['tendencies', 'setter', 'setter/best', 'setter/spot', 'setter/speed', 'rotations', 'serve', 'defense', 'defense/dig', 'rallies', 'oncourt', 'story', 'beaten', 'stops', 'season', 'report']) {
    await p.evaluate((to) => { location.hash = '#/' + to; }, x);
    await p.waitForFunction((to) => document.querySelector('main').classList.contains(to), x.split('/')[0]);
    assert.equal(await p.locator('.blank-state h2').textContent(), 'No film of Granite Hill yet', x);
  }
  ok(true, 'so does every other report');
  // A new name, and a name that is taken.
  await p.locator('.teams-edit').click();
  const first = p.locator('.team-line').first().locator('input').first();
  await first.fill('ridgeline');
  await p.locator('.dialog-foot .primary').click();
  ok(/twice/.test(await p.locator('.dialog .form-err').textContent()), 'two teams cannot have one name');
  await first.fill('Copper Hills');
  await p.locator('.dialog-foot .primary').click();
  await p.waitForSelector('.team-pick[title="Copper Hills"]');
  eq(await p.evaluate(() => [...VB.store.data.matches.values()].map((m) => m.title).sort()), ['Foothill vs Copper Hills', 'Ridgeline vs Copper Hills'], 'matches follow a new team name');
  // Out to a backup and back, and a picture from the web is never fetched.
  const asked = [];
  p.on('request', (r) => /^http/.test(r.url()) && asked.push(r.url()));
  eq(await p.evaluate(async () => {
    const file = JSON.parse(JSON.stringify(VB.store.backup()));
    const t = file.teams.find((x) => x.name === 'Granite Hill');
    await VB.store.del('teams', t.id);
    file.teams.find((x) => x.name === 'Ridgeline').logo = 'https://example.com/a.png';
    await VB.store.restore(file);
    VB.app.render();
    return [VB.store.data.teams.get(t.id).logo === t.logo, document.querySelectorAll('.team-pick img').length];
  }), [true, 1], 'a backup brings logos back');
  eq(asked, [], 'a logo is never loaded from the web');
  await p.locator('.teams-edit').click();
  await p.locator('.team-line', { has: p.locator('[aria-label="More for Granite Hill"]') }).getByRole('button', { name: /^More/ }).click();
  await p.locator('.menu button', { hasText: 'Remove team' }).click();
  await p.locator('.dialog-foot .primary').click();
  await p.waitForFunction(() => document.querySelectorAll('.team-pick').length && ![...document.querySelectorAll('.team-pick')].some((x) => /Granite/.test(x.title)));
  eq(await p.evaluate(() => [...VB.store.data.teams.values()].some((t) => t.name === 'Granite Hill')), false, 'a team without film can be taken off the list');
  await p.close();
}

// Many teams at once: sorted into conferences by the names in their stats files, chosen and found, and moved where the list is wrong.
async function confs(b) {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  const start = async () => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(`confs: ${e.message}`));
    await p.goto(URL_ + '#/film');
    await p.waitForSelector('.match');
    return p;
  };
  // Matches made up between real schools, under the full names of a stats file, as an earlier version of the app kept them.
  const LONG = ['Utah State University', 'Boise State University', 'Gonzaga University', 'Oregon State University', 'University of California, Los Angeles', 'The Ohio State University', 'University of Nebraska-Lincoln', 'Stanford University', 'University of Miami', 'Miami University', 'University of Texas at Austin', 'Louisiana State University', 'Granite Hill College'];
  let p = await start();
  await p.evaluate(async (long) => {
    const src = VB.store.data.matches.get('sample-m2');
    const early = (n) => n.replace(/^California State University,?\s+/i, 'Cal State ').replace(/^(The )?University of /i, '').replace(/ University$/i, '').trim();
    const teams = long.map((n, i) => ({ id: 'ct' + i, wsId: 'cw', name: early(n), roster: [{ num: '1', name: '', pos: 'S' }], fileNames: [n] }));
    teams.push({ id: 'ct-b', wsId: 'cw', name: 'Boise St.', roster: [{ num: '7', name: '', pos: 'OH' }], fileNames: ['Boise St.'], note: '3rd' }); // the same school again, under the name of another file
    teams[4].name = 'Bruins'; // typed by the coach
    const played = [...long.slice(1).map((n, i) => [0, i + 1]), ...long.slice(2).map((n, i) => [1, i + 2]), ['-b', 5], ...Array.from({ length: 32 }, (_, i) => [i % 4 + 2, i % 5 + 6])];
    await VB.store.put('workspaces', { id: 'cw', name: 'Utah State' });
    await VB.store.put('teams', ...teams);
    await VB.store.put('matches', ...played.map(([x, y], i) => { const [A, B] = ['ct' + x, 'ct' + y].map((id) => teams.find((t) => t.id === id)); return { id: 'cm' + i, wsId: 'cw', teamA: A.id, teamB: B.id, title: `${A.name} vs ${B.name}`, date: `2026-09-${String(1 + i % 28).padStart(2, '0')}`, bestOf: src.bestOf, videos: [] }; }));
    await VB.store.setKV('scope', { wsId: 'cw', teamId: null, matchIds: null });
  }, LONG);
  await p.close();
  p = await start();
  await p.waitForSelector('.toast');
  eq(await p.locator('.toast').innerText(), '12 teams sorted into 5 conferences. 1 team here under two names is now one.', 'an older library is sorted when it opens, and it says so');
  const at = () => p.evaluate(() => Object.fromEntries([...VB.store.data.teams.values()].filter((t) => t.wsId === 'cw').map((t) => [t.name, VB.conf.label(VB.conf.of(t))])));
  eq(await at(), { 'Utah State': 'Pac-12', 'Boise State': 'Pac-12', Gonzaga: 'Pac-12', 'Oregon State': 'Pac-12', Bruins: 'Big Ten', 'Ohio State': 'Big Ten', Nebraska: 'Big Ten', Stanford: 'ACC', Miami: 'ACC', 'Miami (OH)': 'MAC', Texas: 'SEC', LSU: 'SEC', 'Granite Hill College': 'No conference' }, 'each school has its short name and conference, and a name the coach typed stays');
  eq(await p.evaluate(() => { const t = VB.store.data.teams.get('ct1'); return [t.roster.map((x) => x.num), t.note, t.fileNames, VB.store.data.matches.get('cm23').teamA, VB.store.data.matches.get('cm23').title, VB.store.data.matches.get('cm0').title]; }), [['1', '7'], '3rd', ['Boise State University', 'Boise St.'], 'ct1', 'Boise State vs Ohio State', 'Utah State vs Boise State'], 'a school that was here twice is one team with the film, players and notes of both');
  eq(await p.evaluate(async () => {
    const was = [...VB.store.data.teams.values()].filter((t) => t.mixed).length;
    await VB.store.put('workspaces', { id: 'cw2', name: 'Other' });
    await VB.store.put('teams', { id: 'cx', wsId: 'cw2', name: 'Miami', roster: [], fileNames: ['University of Miami', 'Miami University'] });
    await VB.schools.tidy();
    const t = VB.store.data.teams.get('cx');
    return [was, t.name, t.mixed, t.fileNames, VB.schools.called('Miami University', (x) => x.wsId === 'cw2')];
  }), [0, 'Miami', ['Miami (OH)'], ['University of Miami'], null], 'two schools an earlier version took for one are marked, and kept apart from here on');
  // The list of matches.
  const n = await p.evaluate(() => VB.store.matchesOf('cw').length);
  const shown = () => p.locator('.match h3').allInnerTexts();
  const own = await p.evaluate(() => VB.store.matchesOf('cw').filter((m) => [m.teamA, m.teamB].includes('ct0')).length);
  eq([await p.locator('.my-matches .match').count(), (await shown()).length, await p.locator('.matches-sift [role=status]').innerText()], [5, 45, `${n} matches`], 'five of my own team, then forty matches at a time');
  await button(p, `Show all ${own}`).click();
  eq(await p.locator('.my-matches .match').count(), own, 'and all of my own on a click');
  await button(p, `Show ${n - own - 40} more`).click();
  eq([(await shown()).length, await p.locator('.matches-more button').count()], [n, 0], 'and then the rest');
  await p.locator('.matches-sift select').first().selectOption({ label: 'ACC (' + await p.evaluate(() => VB.teams.matchesIn([...VB.store.data.teams.values()].filter((t) => VB.conf.of(t) === 'acc' && t.wsId === 'cw')).length) + ')' });
  ok((await shown()).length > 3 && (await shown()).every((x) => /Stanford|Miami(?! \()/.test(x)), 'a conference leaves the matches of its teams', await shown());
  await p.locator('.matches-sift input').fill('stanf');
  ok((await shown()).length > 1 && (await shown()).every((x) => /Stanford/.test(x)), 'and a name those of one team', await shown());
  await p.locator('.matches-sift input').fill('gonz');
  ok(/No matches of “gonz” in the ACC/.test(await p.locator('.matches-none').innerText()), 'a team of another conference is not here, and it says why', '');
  // The row of teams.
  await p.evaluate(() => { location.hash = '#/attackers'; });
  await p.waitForSelector('.team-pick');
  const row = () => p.locator('.team-pick:not(.mine)').evaluateAll((o) => o.map((x) => x.title.replace(', no film yet', '')));
  const view = async () => [await p.locator('.conf-pick option:checked').innerText(), await row(), await p.evaluate(() => VB.app.team().name)];
  eq([await view(), await p.locator('.team-pick').first().getAttribute('aria-label')], [['Pac-12 (4)', ['Boise State', 'Gonzaga', 'Oregon State'], 'Utah State'], 'My team: Utah State'], 'the row opens on the coach’s own conference, their team in front');
  await p.locator('.conf-pick select').selectOption('b1g');
  eq(await view(), ['Big Ten (3)', ['Bruins', 'Nebraska', 'Ohio State'], 'Utah State'], 'another conference shows its teams, and the reports wait for a team');
  await p.locator('.team-pick[title="Nebraska"]').click();
  eq(await view(), ['Big Ten (3)', ['Bruins', 'Nebraska', 'Ohio State'], 'Nebraska'], 'a team is picked from it');
  await p.locator('.team-find input').pressSequentially('miami');
  eq(await p.locator('.team-hits b').allInnerTexts(), ['Miami', 'Miami (OH)'], 'a search goes through every conference');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  eq(await view(), ['MAC (1)', ['Miami (OH)'], 'Miami (OH)'], 'and the keyboard picks what it finds');
  await p.locator('.team-find input').fill('ucla');
  await p.locator('.team-hits li').first().click();
  eq((await view())[2], 'Bruins', 'a team is found by its school too');
  // Other pages choose from the same groups, one's own first.
  for (const page of ['matchup', 'receive', 'cards', 'playbook']) {
    await p.evaluate((x) => { location.hash = '#/' + x; }, page);
    await p.waitForFunction(() => document.querySelector('main optgroup'));
    ok((await p.locator('main optgroup').first().getAttribute('label')) === 'Pac-12', `${page}: teams are listed under their conferences`, '');
  }
  // Where the list is wrong, or knows nothing.
  await p.evaluate(() => { location.hash = '#/attackers'; });
  await p.locator('.team-find input').fill('granite');
  await p.keyboard.press('Enter');
  eq((await view())[0], 'No conference (1)', 'a team the list does not know has no conference');
  await p.locator('.teams-edit').click();
  await p.locator('.team-line', { has: p.locator('[aria-label="More for Granite Hill College"]') }).getByLabel(/conference/i).selectOption('wcc');
  await p.locator('.dialog-foot .primary').click();
  await p.waitForFunction(() => /WCC/.test(document.querySelector('.conf-pick option:checked').textContent));
  eq((await view())[1], ['Granite Hill College'], 'the coach puts it in one');
  await p.reload();
  await p.waitForSelector('.team-pick');
  eq((await at())['Granite Hill College'], 'WCC', 'and it stays');
  const copy = await p.evaluate(() => JSON.parse(JSON.stringify(VB.store.backup())));
  eq(copy.teams.find((t) => t.name === 'Granite Hill College').conf, 'wcc', 'in the backup as well');
  // A new opening starts at home again.
  await p.close();
  p = await start();
  await p.evaluate(() => { location.hash = '#/attackers'; });
  await p.waitForSelector('.team-pick');
  eq(await view(), ['Pac-12 (4)', ['Boise State', 'Gonzaga', 'Oregon State'], 'Utah State'], 'the next opening starts with the coach’s own team');
  await p.setViewportSize({ width: 390, height: 844 });
  for (const page of ['attackers', 'film']) {
    await p.evaluate((x) => { location.hash = '#/' + x; }, page);
    await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${page} fits a phone`, '');
  }
  await ctx.close();
}

// Slips in a stats file: asked about one at a time, answered on film, and followed by the reports.
async function statcheck(b) {
  const p = await open(b, '#/film');
  await p.locator('.match', { hasText: 'Foothill' }).getByRole('button', { name: /^More.*, 6 touches to check$/ }).click();
  await p.locator('.menu button', { hasText: 'Check stats' }).click();
  await p.waitForFunction(() => document.querySelector('.ck video')?.readyState > 1);
  const ask = () => p.locator('.ck-card h2').textContent();
  const next = async (go) => { const was = await p.locator('.ck-count').textContent(); await go(); await p.waitForFunction((x) => document.querySelector('.ck-count').textContent !== x, was); };
  const kills = () => p.evaluate(() => VB.store.attacksOf('sample-m2').filter((a) => a.result === 'kill').length);
  const k0 = await kills();
  eq([await p.locator('.ck-list li').count(), await ask()], [6, "Did #15's attack end the rally?"], 'six touches to look at, with the first question open');
  ok(await p.evaluate(() => { const v = document.querySelector('.ck video').currentTime; const r = VB.store.ralliesOf('sample-m2').rallies[7]; return v >= r.hits[0].t - 1.6 && v < r.hits[3].t; }), 'its clip starts before the touch');
  await next(() => p.keyboard.press('1'));
  eq(await kills(), k0 - 1, 'an answer changes the attack the reports count');
  await next(() => p.keyboard.press('1'));
  eq(await kills(), k0, 'and gives a kill back where the file missed one');
  await next(() => p.keyboard.press('1'));
  await next(() => p.locator('.ck-who .chip', { hasText: /^6$/ }).click());
  // By hand: another touch of the rally, then back.
  await p.keyboard.press('e');
  await p.locator('.ck-touch').nth(1).click();
  await p.locator('.ck-hand .chip', { hasText: /^Poor$/ }).click();
  await p.waitForFunction(() => /from perfect to poor/.test(document.querySelector('.ck-done').textContent));
  eq(await p.evaluate(() => { const a = VB.store.attacksOf('sample-m2').find((x) => x.rally[0] === 49); return a.pass; }), 1, 'a pass changed by hand changes the pass its attack counts from');
  await p.keyboard.press('e');
  await next(() => p.keyboard.press('0'));
  await next(() => p.keyboard.press('1'));
  eq(await ask(), 'Every question is answered', 'all answered');
  for (let i = 0; i < 7; i++) { await p.keyboard.press('z'); await p.waitForTimeout(60); }
  eq([await p.locator('.ck-list li').count(), await kills()], [6, k0], 'every answer can be undone');
  eq(await p.evaluate(() => { const w = {}; const f = (x) => JSON.stringify(x, (k, v) => (['ok', 'first', 'o', 'mend'].includes(k) ? undefined : v)); return f(VB.store.ralliesOf('sample-m2')) === f(VB.SAMPLE.rallies['sample-m2']); }), true, 'and the match is as it came');
  await p.close();
}

// The app from a server, for what a page opened from disk cannot do in a test.
async function serve() {
  const root = path.join(__dirname, '..');
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webm': 'video/webm', '.woff2': 'font/woff2' };
  const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': type[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(r); });
  await new Promise((go) => server.listen(0, '127.0.0.1', go));
  return { server, url: `http://127.0.0.1:${server.address().port}/index.html` };
}

/* How fast a set beats the block: the line, its two sides and the bars all hold the same clips. */
async function beat(b) {
  const p = await open(b, '#/setter/speed');
  const want = await p.evaluate(() => {
    const m = VB.store.data.matches.get('sample-m1');
    const t = VB.touches.setTimes(VB.store.ralliesOf(m.id), VB.store.attacksOf(m.id));
    const rows = VB.views.withBlock(VB.app.rows().filter((r) => r.type !== 'Dump' && t.has(r.id))).map((r) => ({ ...r, sec: t.get(r.id) }));
    const l = VB.beat.line(rows.filter((r) => r.lane === 'left'));
    return { sure: l.sure, cut: l.cut.toFixed(2), n: l.n, open: l.fast.filter(VB.beat.isOpen).length, fast: l.fast.length };
  });
  ok(want.sure, `the sample has a line on the left at ${want.cut} s`, want);
  const tell = p.locator('.beats .tell', { hasText: 'On the left' });
  ok((await tell.textContent()).includes(`under ${want.cut} s.`) && (await tell.textContent()).includes(`${want.open} of ${want.fast}`), 'the page gives the same line and count', await tell.textContent());
  eq(await p.evaluate(() => [...document.querySelectorAll('.bt-bar')].filter((g) => /^Left/.test(g.getAttribute('aria-label'))).reduce((n, g) => n + +g.querySelector('text').textContent, 0)), want.n, 'every set to the left is in one bar');
  await tell.click();
  await p.waitForSelector('.watch');
  eq(await p.locator('.cliplist li').count(), want.open, 'and it plays those clips');
  await p.keyboard.press('Escape');
  await p.close();
}

/* Where the pass leaves the setter: the map, the arrows and the tables count the same sets. */
async function spot(b) {
  const p = await open(b, '#/setter/spot');
  const want = await p.evaluate(() => {
    const m = VB.store.data.matches.get('sample-m1');
    const at = VB.spot.spots(VB.store.ralliesOf(m.id), VB.store.attacksOf(m.id));
    const rows = VB.app.rows().filter((r) => r.type !== 'Dump' && at.has(r.id)).map((r) => ({ ...r, spot: at.get(r.id) }));
    return VB.spot.table(rows).map((a) => ({ id: a.id, label: a.label, n: a.n, left: a.rows.filter((r) => VB.spot.goes(r) === 'left').length }));
  });
  eq(await p.locator('.sp-n').allTextContents(), want.map((a) => String(a.n)), 'every area counts its sets');
  eq(await p.locator('.spot .sp-dot').count(), want.reduce((n, a) => n + a.n, 0), 'and every set is a dot');
  const pick = want.filter((a) => a.left > 2).sort((x, y) => x.n - y.n)[0];
  await p.locator('.sp-cell', { hasText: String(pick.n) }).and(p.locator(`[aria-label^="${pick.label},"]`)).focus();
  await p.keyboard.press('Enter');
  await p.waitForFunction((t) => document.querySelector('.spot-row section:nth-child(2) h2').textContent === t, pick.label);
  await p.locator('.sp-go[aria-label*=", left,"]').focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('.watch');
  eq(await p.locator('.cliplist li').count(), pick.left, 'an arrow plays the balls that went that way');
  await p.keyboard.press('Escape');
  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m2'); VB.store.ralliesOf(m.id).rallies.forEach((r) => r.hits.forEach((x) => { if (x.skill === 'E') x.at = null; })); VB.app.setScope({ teamId: m.teamB, matchIds: [m.id] }); VB.app.render(); });
  ok(/No setting spots in this film/.test(await p.locator('main').textContent()), 'a match without spots says so');
  await p.close();
}

/* What comes next: hitters' next swings and the setter's next ball. */
async function next(b) {
  const p = await open(b, '#/tendencies/next');
  const want = await p.evaluate(() => VB.next.hitters(VB.app.rows().filter((r) => r.type !== 'Dump' && r.num)).map((a) => [a.label, a.n, a.does.off.k]));
  const table = p.locator('.nextswing tbody tr');
  eq(await table.locator('td:nth-child(2)').allTextContents(), want.filter((w) => w[1]).map((w) => String(w[1])), 'a row for every kind of last swing');
  const i = want.findIndex((w) => w[2] > 1);
  await table.nth(i).locator('td:nth-child(4)').click();
  await p.waitForSelector('.watch');
  eq(await p.locator('.cliplist li').count(), want[i][2], 'the tips after it are clips');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.watch', { state: 'detached' });
  await p.getByLabel('Attacker').selectOption({ index: 1 });
  await p.waitForFunction(() => [...document.querySelectorAll('h2')].some((x) => x.textContent === 'Who gets the next set'));
  ok((await p.locator('.nexts tbody tr').count()) >= 4, 'one hitter shows who gets the next set');
  await p.getByRole('link', { name: 'By situation' }).click();
  await p.waitForSelector('.cuts');
  ok(!/next set/.test(await p.locator('main').textContent()), 'and the first tab does not repeat it');
  await p.evaluate(() => { location.hash = '#/setter'; });
  await p.waitForSelector('.page.setter');
  ok(!/Goes back to the same/.test(await p.locator('main').textContent()), 'nor does the setter page');
  await p.close();
}

/* Several stats files chosen at once: which .xml goes with which .dvw, one match or many, and what is already here. */
async function several(b) {
  globalThis.VB = globalThis.VB || {};
  require('../sample/sample-data.js');
  const fixture = require('./fixture.cjs');
  const p = await open(b, '#/film');
  const f = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  const number = (text, n) => text.split('900001').join(n);
  const pick = async (files) => {
    await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
    const [c] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.menu button', { hasText: 'Import stats files' }).click()]);
    ok(c.isMultiple(), 'more than one file can be chosen');
    await c.setFiles(files);
  };
  // The same two teams twice in one day, and nothing in the names of the clip lists to tell them apart.
  const late = { shift: 5000 };
  await pick([
    f('clips B.xml', fixture.xml(VB, 'sample-m1', late)), f('morning.dvw', fixture.dvw(VB, 'sample-m1', {})), f('evening.dvw', number(fixture.dvw(VB, 'sample-m1', late), '900003')),
    f('clips A.xml', fixture.xml(VB, 'sample-m1', {})), f('scout.dvw', number(fixture.dvw(VB, 'sample-m2', {}), '900002')), f('broken.dvw', 'x'),
  ]);
  await p.waitForSelector('.folder-item');
  const rows = await p.evaluate(() => [...document.querySelectorAll('.folder-item')].map((x) => [x.querySelector('strong').textContent, x.querySelector('p').textContent.split(' · ').pop()]).sort((x, y) => (x[1] < y[1] ? -1 : 1)));
  eq(rows, [['Ridgeline vs Copper Valley', 'evening.dvw and clips B.xml'], ['Ridgeline vs Copper Valley', 'morning.dvw and clips A.xml'], ['Foothill vs Copper Valley', 'scout.dvw']], 'six files are three matches, each .dvw with its own .xml');
  const text = await p.locator('dialog').textContent();
  ok(/3 matches in these files/.test(text) && /Could not read broken\.dvw/.test(text) && !/Do not offer/.test(text), 'the list says how many, and names the file it could not read');
  await p.locator('.folder-item').first().getByRole('button', { name: 'Side', exact: true }).click();
  await p.getByRole('button', { name: 'Same for every match' }).click();
  await p.locator('dialog').getByRole('button', { name: 'Add 3 matches' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && /Added 3 matches/.test(document.body.textContent), null, { timeout: 30000 });
  const got = await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source).map((m) => ({ key: m.source.key, cam: m.camera, n: VB.store.attacksOf(m.id).length, exact: VB.store.ralliesOf(m.id).rallies.flatMap((r) => r.hits).filter((h) => h.exact).length > 300 })).sort((x, y) => (x.key < y.key ? -1 : 1)));
  const [n1, n2] = ['sample-m1', 'sample-m2'].map((id) => VB.SAMPLE.attacks.filter((a) => a.matchId === id).length);
  eq(got.map((x) => [x.key, x.cam, x.exact]), [['no:900001', 'side', true], ['no:900002', 'side', false], ['no:900003', 'side', true]], 'all three are in, two with the exact times of their own clip lists, and the camera chosen once');
  ok(got[0].n === n1 && got[2].n === n1 && got[1].n >= n2, 'each with its own attacks');
  // Again, with one of them new: only that one is offered. Then nothing new.
  const on = (text, day) => text.replace('10/17/2026', day);
  await pick([f('morning.dvw', fixture.dvw(VB, 'sample-m1', {})), f('next.dvw', on(number(fixture.dvw(VB, 'sample-m1', { shift: 9000 }), '900004'), '10/31/2026'))]);
  await p.waitForSelector('.folder-item');
  eq([await p.locator('.folder-item').count(), /Already in the app: Ridgeline vs Copper Valley/.test(await p.locator('dialog').textContent())], [1, true], 'a match that is here already is named, not added twice');
  await p.locator('dialog').getByRole('button', { name: 'Not now' }).click();
  await pick([f('morning.dvw', fixture.dvw(VB, 'sample-m1', {})), f('scout.dvw', number(fixture.dvw(VB, 'sample-m2', {}), '900002'))]);
  await p.waitForFunction(() => /All of these are in the app/.test(document.querySelector('dialog')?.textContent));
  await p.locator('dialog .btn.primary').click();
  // One match's two files still open its own form.
  await pick([f('a.dvw', on(number(fixture.dvw(VB, 'sample-m1', late), '900005'), '11/07/2026')), f('b.xml', fixture.xml(VB, 'sample-m1', late))]);
  await p.waitForFunction(() => /Sets in this file/.test(document.querySelector('dialog')?.textContent) && /clip times from the \.xml/.test(document.querySelector('dialog').textContent));
  console.log('ok  the two files of one match still open the form for one match');
  await p.close();
}

/* The files of a match: what is missing, adding and replacing one, many at once, and finding all of them. */
async function files(b) {
  globalThis.VB = globalThis.VB || {};
  require('../sample/sample-data.js');
  const fixture = require('./fixture.cjs');
  const p = await open(b, '#/film');
  const f = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  const [DVW, XML] = [fixture.dvw(VB, 'sample-m1', {}), fixture.xml(VB, 'sample-m1', {})];
  const give = async (button, file) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), button.click()]); await c.setFiles(file); };
  const add = async (list) => { await p.locator('.page-head .btn', { hasText: 'Add match' }).click(); await give(p.locator('.menu button', { hasText: 'Import stats files' }), list); };
  const dlg = p.locator('dialog');
  const said = (re) => p.waitForFunction((r) => new RegExp(r).test((document.querySelector('.files-say') || {}).textContent || ''), re.source);
  const state = () => p.evaluate(() => { const m = [...VB.store.data.matches.values()].find((x) => x.source); return { missing: VB.files.missing(m), exact: VB.statfiles.sharp(VB.store.ralliesOf(m.id)), kind: m.source.kind, n: VB.store.attacksOf(m.id).length, ts: VB.store.attacksOf(m.id).map((a) => a.t), ids: VB.store.attacksOf(m.id).map((a) => a.id), lineup: m.lineup, title: m.title }; });
  ok(!(await p.locator('.lacks').count()) && !(await p.getByRole('button', { name: 'Find all missing' }).count()), 'the sample matches never had files, so nothing is said to be missing');

  await add([f('2026-10-17_900001_MADE-UP.dvw', DVW)]);
  await dlg.getByRole('button', { name: 'Import', exact: true }).click();
  await p.waitForSelector('.room');
  await p.evaluate(() => { location.hash = '#/film'; });
  await p.waitForSelector('.match .lacks');
  eq([await p.locator('.match .lacks').textContent(), await p.locator('.page-head .badge').textContent()], ['No .xml', '1'], 'a match from a .dvw alone says it has no .xml, and the page counts it');
  // Lined up with film, by hand.
  await p.evaluate(async () => { const m = [...VB.store.data.matches.values()].find((x) => x.source); const l = VB.store.attacksOf(m.id); for (const a of l) a.t += 30; await VB.store.put('attacks', ...l); m.lineup = []; await VB.store.put('matches', m); });
  await p.locator('.match .lacks').click();
  eq(await p.locator('.file-line').evaluateAll((l) => l.map((x) => [x.querySelector('h3').textContent, x.querySelector('.file-is').textContent, x.querySelector('button').textContent])), [['.dvw', 'In', 'Replace'], ['.xml', 'Missing', 'Add'], ['Video', 'Missing', 'Add video']], 'its files: what is in, what is missing');
  ok(/no set speed and no serve speed/.test(await p.locator('.file-line').nth(1).textContent()) && /900001_MADE-UP\.dvw/.test(await p.locator('.file-line').first().textContent()), 'what the missing one costs, and the name of the one that is in');
  const addXml = dlg.getByRole('button', { name: 'Add the .xml' });
  await give(addXml, f('other.dvw', DVW));
  await said(/not a \.xml file/);
  const swap = XML.replace(/(<code>(?:HOME|AWAY) [^<]*<\/code>)/g, '$1').replace(/Jersey<\/group><text>(\d)(\d)/g, (_, a, c) => `Jersey</group><text>${a}${(+c + 3) % 10}`);
  await give(addXml, f('other.xml', swap));
  await said(/Nothing was changed/);
  eq((await state()).missing, ['xml'], 'a file of another match is turned down, with nothing changed');
  const was = await state();
  await give(addXml, f('clips.xml', XML));
  await said(/clips\.xml is in/);
  const now = await state();
  ok(!now.missing.length && now.exact && now.n === was.n && /set speed and serve speed work/.test(await p.locator('.files-say').textContent()), 'the right one goes in without the .dvw, and set and serve speed start to work');
  ok(now.ts.every((t, i) => Math.abs(t - was.ts[i]) <= 1.5) && now.ts.some((t, i) => t !== was.ts[i]), 'film that was lined up stays lined up');
  await dlg.getByRole('button', { name: 'Undo' }).click();
  await said(/Undone/);
  eq([(await state()).ts, (await state()).missing], [was.ts, ['xml']], 'and it can be taken back');
  await give(addXml, f('clips.xml', XML));
  await said(/clips\.xml is in/);
  await give(dlg.getByRole('button', { name: 'Replace the .xml' }), f('clips.xml', XML));
  await said(/already has/);
  console.log('ok  the same file again changes nothing');

  // A corrected .dvw: asks first, keeps the exact times, the film and the ids.
  const lines = DVW.split('\r\n');
  const at = lines.findIndex((l) => /^[*a]\d\dA/.test(l));
  const fixed = lines.map((l, i) => (i === at ? l.replace(/^([*a]\d\dA.)./, '$1#') : l)).join('\r\n');
  await give(dlg.getByRole('button', { name: 'Replace the .dvw' }), f('fixed.dvw', fixed));
  await said(/in place of the/);
  ok(/Kept: film you lined up/.test(await p.locator('.files-ask').textContent()), 'replacing the .dvw says what stays and what does not');
  await p.locator('.files-ask').getByRole('button', { name: 'Replace the .dvw' }).click();
  await said(/fixed\.dvw is in/);
  const then = await state();
  eq([then.ids, then.exact, then.missing, then.title], [now.ids, true, [], now.title], 'the same attacks, still with exact times');
  ok(then.ts.every((t, i) => Math.abs(t - now.ts[i]) < 0.03), 'in the same place on the film');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await p.waitForFunction(() => !document.querySelector('.lacks'));
  await p.reload();
  await p.waitForSelector('.match');
  ok(!(await p.locator('.lacks').count()), 'after a reload nothing is missing');
  await p.evaluate(() => VB.store.deleteMatch([...VB.store.data.matches.values()].find((x) => x.source).id));

  // From a .dvw, then both files chosen together, with film: only the .xml is news, and the film goes along.
  await add([f('2026-10-17_900001_MADE-UP.dvw', DVW)]);
  await dlg.getByRole('button', { name: 'Import', exact: true }).click();
  await p.waitForSelector('.room');
  await p.evaluate(() => { location.hash = '#/film'; });
  await p.waitForSelector('.match .lacks');
  const before = await state();
  await p.evaluate(([a, b]) => { const g = (n, t, type) => ({ file: new File([t], n, { type }) }); VB.views.importStats([g('x.dvw', a).file, g('x.xml', b).file], [g('film.mp4', 'x', 'video/mp4')]); }, [DVW, XML]);
  await said(/x\.xml is in/);
  const after = await state();
  eq([after.ids, after.missing, after.kind, await p.locator('.file-line').last().locator('.file-is').textContent()], [before.ids, [], 'dvw', 'In'], 'both files for a match that has only one: the missing one goes in, and film with it');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await p.evaluate(() => VB.store.deleteMatch([...VB.store.data.matches.values()].find((x) => x.source).id));

  // An .xml on its own, then its .dvw through the usual import.
  await add([f('2026-10-17_900001_MADE-UP.xml', XML)]);
  await dlg.getByRole('button', { name: 'Import', exact: true }).click();
  await p.waitForSelector('.room');
  await p.evaluate(() => { location.hash = '#/film'; });
  await p.waitForFunction(() => (document.querySelector('.match .lacks') || {}).textContent === 'No .dvw');
  await add([f('scout.dvw', DVW)]);
  await said(/in place of the/);
  await p.locator('.files-ask .btn.primary').click();
  await said(/scout\.dvw is in/);
  const both = await state();
  ok(!both.missing.length && both.exact && both.kind === 'dvw', 'a .dvw chosen on its own finds its match, and keeps the exact times of the .xml');
  await dlg.getByRole('button', { name: 'Done' }).click();

  // Tagged by hand, then its stats file.
  await p.evaluate(async () => {
    const { store } = VB;
    const m = [...store.data.matches.values()].find((x) => x.source);
    const own = store.attacksOf(m.id).filter((_, i) => i % 4 === 0).map(({ src, rally, ...a }, i) => ({ ...a, id: 'own' + i, matchId: 'byhand', videoId: 'v' }));
    await store.put('matches', { id: 'byhand', wsId: m.wsId, teamA: m.teamA, teamB: m.teamB, title: m.title, date: m.date, camera: 'end', focus: 'both', bestOf: 5, videos: [{ id: 'v', name: 'film.mp4', size: 1 }], createdAt: 1 });
    await store.put('attacks', ...own);
    await store.deleteMatch(m.id);
    VB.app.render();
  });
  await p.waitForFunction(() => VB.store.data.matches.has('byhand') && document.querySelectorAll('.match').length === 1);
  ok(!(await p.locator('.lacks').count()) && !(await p.getByRole('button', { name: 'Find all missing' }).count()), 'a match tagged by hand never had a stats file, so it is not called missing');
  await add([f('scout.dvw', DVW)]);
  await dlg.getByRole('button', { name: 'Add to that match' }).click();
  await said(/You tagged \d+ attacks here yourself/);
  await p.locator('.files-ask .btn.primary').click();
  await said(/scout\.dvw is in/);
  const hand = await p.evaluate(() => { const l = VB.store.attacksOf('byhand'); return { n: l.length, own: l.filter((a) => a.id.startsWith('own')).length, src: l.every((a) => a.src === 'dvw'), video: l.every((a) => a.videoId === 'v') }; });
  const total = VB.SAMPLE.attacks.filter((a) => a.matchId === 'sample-m1').length;
  eq(hand, { n: total, own: Math.ceil(total / 4), src: true, video: true }, 'a match tagged by hand takes the file, with no attack in twice');
  await dlg.getByRole('button', { name: 'Undo' }).click();
  await said(/Undone/);
  ok((await p.evaluate(() => VB.store.attacksOf('byhand').length)) === Math.ceil(total / 4), 'and Undo gives the coach’s own tags back');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await p.evaluate(() => VB.store.deleteMatch('byhand'));

  // Many: three matches from their .dvw alone, then every .xml at once, with names that say nothing.
  const day = (text, n, d) => text.split('900001').join(n).replace('10/17/2026', d);
  const M = [[{}, '900011', '10/03/2026'], [{ sixTwo: true, shift: 100 }, '900012', '10/10/2026'], [{ shift: 7 }, '900013', '10/24/2026']];
  await add(M.map(([o, n, d]) => f(`${n}.dvw`, day(fixture.dvw(VB, 'sample-m1', o), n, d))));
  await dlg.getByRole('button', { name: 'Add 3 matches' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && document.querySelectorAll('.lacks').length === 3, null, { timeout: 30000 });
  await p.getByRole('button', { name: 'Find all missing' }).click();
  await p.waitForSelector('.hunt-sum');
  eq(await p.locator('.hunt-sum strong').allTextContents(), ['3'], 'find all missing counts what is missing');
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save as a list' }).click()]);
  const csv = require('fs').readFileSync(await d.path(), 'utf8');
  ok(/^\ufeffDate,Team 1,Team 2,Match number,Missing/.test(csv) && /2026-10-24,Ridgeline,Copper Valley,900013,\.xml video/.test(csv), 'the list has the date, the teams, the match number and what is missing');
  await p.getByRole('button', { name: 'Write a request' }).click();
  ok(/900012: \.xml \(clip list with video times\)/.test(await p.locator('.files-letter').inputValue()), 'the request names every match and file');
  await p.locator('dialog').last().getByRole('button', { name: 'Close' }).last().click();
  // Three different matches need three different clip lists: the same plays on other days, told apart by the date in the name.
  await give(p.getByRole('button', { name: 'Choose files' }), M.slice(0, 2).map(([o, n, x]) => { const [mm, dd, yy] = x.split('/'); return f(`${yy}-${mm}-${dd} list.xml`, fixture.xml(VB, 'sample-m1', o)); }));
  await p.waitForSelector('.hunt-found');
  ok(/2 \.xml/.test(await p.locator('.hunt-found').textContent()), 'two of them are found by their teams, date and plays');
  await p.getByRole('button', { name: 'Attach files to 2 matches' }).click();
  await p.waitForFunction(() => /Attached files for 2 matches/.test(document.querySelector('.hunt-say').textContent), null, { timeout: 20000 });
  eq(await p.locator('.hunt-sum strong').allTextContents(), ['1'], 'and one is still missing');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.lacks').length === 1);
  // The same through Add match, with a new match next to it.
  await add([f('2026-10-24 list.xml', fixture.xml(VB, 'sample-m1', { shift: 7 })), f('new.dvw', day(fixture.dvw(VB, 'sample-m1', {}), '900014', '11/14/2026'))]);
  await dlg.getByRole('button', { name: 'Add 1 match and files for 1 match' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && /Added 1 match and the missing files of 1 match/.test(document.body.textContent), null, { timeout: 20000 });
  eq(await p.locator('.lacks').count(), 1, 'a new match and a missing file go in together');
  await p.close();
}

/*
 * One folder with film and stats files in it. The browser's private folder stands in for one on the computer: it gives the app the
 * same handles, but only to a page from a server, so this part runs from one.
 */
async function folder(b) {
  globalThis.VB = globalThis.VB || {};
  require('../sample/sample-data.js');
  const fixture = require('./fixture.cjs');
  const { server, url } = await serve();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push('folder: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push('folder: ' + m.text()));
  await p.goto(url);
  await p.waitForSelector('.match');
  const put = (files) => p.evaluate(async (list) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Matches', { create: true });
    window.showDirectoryPicker = async () => dir;
    for (const [name, text, src] of list) {
      const at = name.split('/');
      let d = dir;
      for (const x of at.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true });
      const w = await (await d.getFileHandle(at[at.length - 1], { create: true })).createWritable();
      await w.write(src ? await (await fetch(src)).blob() : text);
      await w.close();
    }
  }, files);
  const one = fixture.dvw(VB, 'sample-m1', {});
  const two = fixture.dvw(VB, 'sample-m2', {}).split('900001').join('900002');
  await put([['2026-10-17_900001_MADE-UP.dvw', one], ['2026-10-17_900001_MADE-UP.xml', fixture.xml(VB, 'sample-m1', {})], ['Ridgeline Oct 17.webm', '', 'sample/ridgeline-copper-valley-sideline.webm'], ['Foothill/scout.dvw', two], ['notes.txt', 'x'], ['broken.dvw', 'x'], ['holiday.mp4', 'x']]);
  await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
  await p.locator('.menu button', { hasText: 'Use a folder for all matches' }).click();
  await p.getByRole('button', { name: 'Choose the folder' }).click();
  await p.waitForSelector('.folder-item');
  const rows = await p.evaluate(() => [...document.querySelectorAll('.folder-item')].map((x) => [x.querySelector('strong').textContent, x.querySelector('select').selectedOptions[0].textContent, x.querySelector('small').textContent]));
  eq(rows, [['Foothill vs Copper Valley', 'No film yet', 'No film here looks like this match'], ['Ridgeline vs Copper Valley', 'Ridgeline Oct 17.webm', 'Paired by date and teams']], 'the folder is read, with the .dvw and .xml as one match and its film beside it');
  ok(/Could not read broken\.dvw/.test(await p.locator('dialog').textContent()), 'a file it cannot read is named');
  await p.locator('dialog').getByRole('button', { name: 'Add 2 matches' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && /Added 2 matches/.test(document.body.textContent));
  const got = await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source).map((m) => [m.title, m.videos.map((v) => [v.name, !!v.pending]), VB.store.attacksOf(m.id).length, !!VB.store.ralliesOf(m.id)]).sort());
  eq(got.map((x) => [x[0], x[1]]), [['Foothill vs Copper Valley', [['Match video', true]]], ['Ridgeline vs Copper Valley', [['Ridgeline Oct 17.webm', false]]]], 'both are in, one with its film');
  // The next day: the app opens, looks by itself, and finds film for the match that had none.
  await put([['Foothill/GOPR0007.webm', '', 'sample/foothill-copper-valley.webm']]);
  await p.reload();
  await p.waitForSelector('.folder-line:not([hidden]) .btn.primary');
  eq((await p.locator('.folder-line').textContent()).replace('See what is there', ''), 'film for 1 match in Matches', 'opening the app looks again and says what is new');
  await p.locator('.folder-line .btn').click();
  await p.locator('dialog').getByRole('button', { name: 'Add 1 match' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && document.querySelector('.folder-line')?.hidden !== false);
  await p.evaluate(() => { const m = [...VB.store.data.matches.values()].find((x) => x.source && /Foothill/.test(x.title)); location.hash = '#/room/' + m.id; });
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 0);
  console.log('ok  its film plays, with no other question');
  // A match whose .xml comes later: noticed when the app opens, and by Find all missing as soon as it is in the folder.
  const third = one.split('900001').join('900003').replace('10/17/2026', '10/31/2026');
  await put([['later.dvw', third]]);
  await p.goto(url + '#/film');
  await p.reload();
  await p.locator('.folder-line .btn.primary').click();
  await p.locator('dialog').getByRole('button', { name: 'Add 1 match' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && document.querySelectorAll('.lacks').length === 2);
  await p.getByRole('button', { name: 'Find all missing' }).click();
  await p.getByRole('button', { name: 'Look in Matches' }).click();
  await p.waitForFunction(() => /nothing in there fits/.test((document.querySelector('.hunt-say') || {}).textContent));
  await put([['2026-10-31 clips.xml', fixture.xml(VB, 'sample-m1', {})]]);
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await p.waitForSelector('.hunt-found');
  ok(/Found files for 1 match/.test(await p.locator('.hunt-found').textContent()) && /Not found for 1 match/.test(await p.locator('.hunt').textContent()), 'a file saved into the folder is found when the coach comes back to the app, with no click');
  await p.locator('dialog').getByRole('button', { name: 'Done' }).click();
  await p.reload();
  await p.waitForFunction(() => /missing files for 1 match in Matches/.test((document.querySelector('.folder-line') || {}).textContent));
  await p.locator('.folder-line .btn.primary').click();
  await p.locator('dialog').getByRole('button', { name: 'Add files for 1 match' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && document.querySelectorAll('.lacks').length === 1);
  console.log('ok  and the line about the folder offers it too');
  // A browser that wants a click first, as Chrome does unless told to allow the folder every time.
  await p.addInitScript(() => { FileSystemHandle.prototype.queryPermission = async () => (window.said ? 'granted' : 'prompt'); FileSystemHandle.prototype.requestPermission = async () => { window.said = true; return 'granted'; }; });
  await p.goto(url + '#/film');
  await p.reload();
  await p.getByRole('button', { name: 'Look now' }).click();
  await p.waitForFunction(() => /Every match in Matches is in the app already/.test(document.querySelector('dialog')?.textContent));
  console.log('ok  where the browser asks first, one click looks, and nothing new is said plainly');
  await ctx.close();
  server.close();
}

/*
 * The automatic backup, start to finish: it saves by itself, the browser is cleared, and everything comes back, film included.
 * The browser's private folder stands in for one on the computer; it is not part of what gets cleared here.
 */
async function backup(b) {
  globalThis.VB = globalThis.VB || {};
  require('../sample/sample-data.js');
  const fixture = require('./fixture.cjs');
  const { server, url } = await serve();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Season', { create: true }); });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push('backup: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push('backup: ' + m.text()));
  await p.goto(url);
  await p.waitForSelector('.match');
  await p.evaluate(async ([name, text]) => {
    const dir = await window.showDirectoryPicker();
    for (const [n, data] of [[name, text], ['Ridgeline Oct 17.webm', await (await fetch('sample/ridgeline-copper-valley-sideline.webm')).blob()]]) { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); }
  }, ['2026-10-17_900001_MADE-UP.dvw', fixture.dvw(VB, 'sample-m1', {})]);
  const there = () => p.evaluate(async () => {
    const out = [];
    const dir = await (await window.showDirectoryPicker()).getDirectoryHandle('Side Out backups').catch(() => null);
    if (dir) for await (const x of dir.values()) { const j = JSON.parse(await (await x.getFile()).text()); out.push([x.name.replace(/-\d{4}-\d\d-\d\d-[a-z0-9]{4}/, ''), j.matches.filter((m) => m.source).map((m) => m.title), j.attacks.filter((a) => !/^sample/.test(a.matchId)).length, Object.values(j.notes || {}), j.settings && j.settings.minN]); }
    return out.sort();
  });
  // Put the app away, as when switching to another window: whatever is waiting is saved then.
  const away = () => p.evaluate(async () => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); delete document.visibilityState; await VB.backups.save(); });
  ok(/Had tags in another browser/.test(await p.locator('.backup-line').textContent()), 'an app nobody has worked in asks whether there is a backup');
  eq([await away(), await there()], [undefined, []], 'and saves none of its own');

  await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
  await p.locator('.menu button', { hasText: 'Use a folder for all matches' }).click();
  ok(await p.locator('dialog .check input').isChecked(), 'the match folder takes the backup too, unless the coach says no');
  await p.getByRole('button', { name: 'Choose the folder' }).click();
  await p.locator('dialog').getByRole('button', { name: 'Add 1 match' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && [...VB.store.data.matches.values()].some((m) => m.source));
  await p.evaluate(async () => { const m = [...VB.store.data.matches.values()].find((x) => x.source); await VB.store.setKV('notes:' + m.teamA, 'Serve zone 1'); await VB.store.saveSettings({ minN: 7 }); });
  await away();
  const one = await there();
  eq(one.map((x) => [x[0], x[1], x[2] > 50, x[3], x[4]]), [['side-out.json', ['Ridgeline vs Copper Valley'], true, ['Serve zone 1'], 7]], 'one file holds the match, its tags, the notes and the settings');
  await p.waitForFunction(() => /Tags backed up to Season today at/.test(document.querySelector('.backup-line')?.textContent));
  console.log('ok  the matches page says when it last saved');

  // Clear the browser. Only its database goes: the folder is the coach's.
  await p.goto(url.replace('index.html', 'sample/sample-data.js'));
  await p.evaluate(() => new Promise((yes, no) => { const r = indexedDB.deleteDatabase('side-out-volleyball'); r.onsuccess = yes; r.onerror = no; }));
  await p.goto(url);
  await p.waitForSelector('.match');
  eq(await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source).length), 0, 'the browser is cleared');
  await p.locator('.backup-line .linkbtn').click();
  await p.waitForSelector('dialog .folder-item');
  eq(await p.locator('dialog .folder-item strong').allTextContents(), ['Ridgeline vs Copper Valley'], 'the folder’s backup is offered');
  eq((await there()).length, 1, 'and an empty app has not written over it');
  await p.locator('dialog').getByRole('button', { name: 'Bring back' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && [...VB.store.data.matches.values()].some((m) => m.source));
  await away();
  const two = await there();
  eq([two.length, two[0].slice(1), two[1].slice(1)], [2, one[0].slice(1), one[0].slice(1)], 'all of it is back, and saved again beside the first');
  // The film: the match folder is shown again, and the match knows its film by name and size.
  await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
  await p.locator('.menu button', { hasText: 'Use a folder for all matches' }).click();
  await p.getByRole('button', { name: 'Choose the folder' }).click();
  await p.locator('dialog', { hasText: 'Every match in Season is in the app already' }).getByRole('button', { name: 'Close', exact: true }).last().click();
  await p.evaluate(() => { location.hash = '#/room/' + [...VB.store.data.matches.values()].find((x) => x.source).id; });
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 0);
  console.log('ok  its film is found again by itself');

  // A match deleted by mistake: the fuller file stays, and the match comes back from it.
  await p.evaluate(async () => { location.hash = '#/film'; await VB.store.deleteMatch([...VB.store.data.matches.values()].find((x) => x.source).id); });
  await away();
  eq((await there()).map((x) => [x[0], x[1].length]), [['side-out-2.json', 0], ['side-out.json', 1], ['side-out.json', 1]], 'after a delete the day starts a new file');
  await p.reload();
  await p.waitForSelector('.backup-line:not([hidden])');
  await p.locator('.topbar .btn.dark').click();
  await p.locator('.menu button', { hasText: 'Automatic backup: on' }).click();
  await p.waitForSelector('.backup-list li:nth-child(3)');
  await p.locator('.backup-list li').nth(1).getByRole('button', { name: 'Bring back' }).click();
  await p.locator('dialog', { hasText: 'Not in the app' }).getByRole('button', { name: 'Bring back' }).last().click();
  await p.waitForFunction(() => !document.querySelector('dialog') && [...VB.store.data.matches.values()].some((m) => m.source));
  console.log('ok  an earlier backup brings back a match deleted by mistake');

  // A browser that wants a click first: one click for the match folder and the backup together.
  await p.addInitScript(() => { FileSystemHandle.prototype.queryPermission = async () => (window.said ? 'granted' : 'prompt'); FileSystemHandle.prototype.requestPermission = async (o) => { window.said = true; window.mode = o.mode; return 'granted'; }; });
  await p.reload();
  await p.getByRole('button', { name: 'Look now' }).click();
  await p.waitForFunction(() => VB.backups.state.on === 'ready' && VB.folder.state.on === 'ready');
  eq([await p.evaluate(() => window.mode), await p.locator('.backup-line:not(.quiet):not([hidden])').count()], ['readwrite', 0], 'where the browser asks first, one click turns both back on');
  await p.locator('dialog').getByRole('button', { name: 'Close', exact: true }).last().click();
  // A file from a hand-made backup that differs asks before it replaces anything.
  const asks = await p.evaluate(async () => { const j = JSON.parse(JSON.stringify(VB.store.backup())); const m = j.matches.find((x) => x.source); j.attacks = j.attacks.filter((a, i) => a.matchId !== m.id || i % 2); VB.backups.open(new File([JSON.stringify(j)], 'x.json')); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('dialog')?.textContent || ''; });
  ok(/would replace it/.test(asks), 'a file that would replace a match asks first');
  await p.locator('dialog').getByRole('button', { name: 'Not now' }).click();
  await p.evaluate(() => VB.backups.stop());
  await p.waitForFunction(() => VB.backups.state.on === null);
  eq(await p.locator('.backup-line:not([hidden])').count(), 0, 'turned off, it does not nag');
  await ctx.close();
  server.close();
}

// Best option: who scored in each rotation on each pass, every number with its clips, and a season long enough to trust it.
async function best(b) {
  const p = await open(b, '#/setter/best');
  await p.waitForSelector('.bests');
  eq(await p.locator('.tabs a.on').textContent(), 'Best option', 'a tab of the Setter page');
  ok(/What happened, not a plan yet/.test(await p.locator('.fc-test').textContent()), 'one match of film is not called a plan');
  // Every cell against the tags themselves.
  const bad = await p.evaluate(() => {
    const rows = VB.app.rows().filter((r) => r.type !== 'Dump');
    const cols = [() => true, (r) => r.pass === 3, (r) => r.pass === 2, (r) => r.pass != null && r.pass < 2];
    const off = [];
    [1, 6, 5, 4, 3, 2].forEach((rot, i) => [...document.querySelectorAll('.bests tbody tr')[i].querySelectorAll('td')].forEach((td, j) => {
      const there = rows.filter((r) => r.rot === rot && cols[j](r));
      for (const line of td.querySelectorAll('.best-top, .best-most')) {
        const num = /#(\d+)/.exec(line.textContent)[1];
        const [, k, n] = /(\d+) of (\d+)/.exec(line.textContent.replace(/#\d+/, ''));
        const mine = there.filter((r) => r.num === num);
        if (mine.length !== +n || mine.filter((r) => r.result === 'kill').length !== +k) off.push([rot, j, line.textContent]);
      }
    }));
    return [off, document.querySelectorAll('.best-top').length > 12];
  });
  eq(bad, [[], true], 'every cell agrees with the tags');
  const first = p.locator('.best-top').first();
  const n = +/of (\d+)/.exec(await first.textContent())[1];
  await first.click();
  await p.waitForSelector('.watch[open]');
  eq(await p.locator('.cliplist li').count(), n, 'a click plays those swings');
  await p.keyboard.press('Escape');
  await p.locator('.best-ask .segmented').first().getByRole('button', { name: '4', exact: true }).click();
  await p.locator('.best-ask').first().locator('.segmented').last().getByRole('button', { name: '3', exact: true }).click();
  eq(await p.evaluate(() => { const rs = VB.app.rows().filter((r) => r.type !== 'Dump' && r.rot === 4 && r.pass === 3); return [...document.querySelectorAll('.best-list tbody tr')].reduce((t, tr) => t + +tr.children[2].textContent, 0) - rs.length; }), 0, 'one spot up close adds up');
  eq(await p.evaluate(() => [...document.querySelectorAll('.best-list tbody tr')].map((tr) => [...tr.children].map((x) => x.textContent)).filter((t) => Math.abs((+t[4] - +t[5]) / +t[2] - +t[6].replace('−', '-')) > 0.001)), [], 'kills less errors make the efficiency in every line');
  // All the film of the other team, then eight made-up matches in which one hitter really is better.
  await p.evaluate(async () => {
    let seed = 5;
    const u = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const from = VB.store.data.matches.get('sample-m1');
    const own = VB.store.attacksOf('sample-m1').filter((a) => a.team === 'B' && a.type !== 'Dump');
    for (let i = 0; i < 8; i++) {
      const id = 'made-up-' + i;
      await VB.store.put('matches', { ...from, id, title: 'Made up ' + i, date: `2026-09-${10 + i}`, source: null });
      await VB.store.put('attacks', ...own.flatMap((a, k) => [0, 1].map((x) => ({ ...a, id: `${id}-${k}-${x}`, matchId: id, rally: null, result: u() < (a.num === '15' ? 0.55 : 0.28) ? 'kill' : 'dug' }))));
    }
    VB.app.setScope({ teamId: from.teamB, matchIds: null });
    VB.app.render();
  });
  await p.waitForFunction(() => /This holds up/.test(document.querySelector('.fc-test').textContent));
  eq(await p.locator('.best-list thead th').last().textContent(), 'Expect', 'with a season of film it says what to expect');
  await p.close();
}

// Wristband cards: filled from film, changed by the coach, and printed at the size asked for.
async function cards(b) {
  const p = await open(b, '#/cards');
  await p.waitForSelector('.wc');
  const say = () => p.evaluate(() => [...document.querySelectorAll('.wb-band .wc-calls li')].map((x) => x.querySelector('b').textContent + ' ' + x.querySelector('span').textContent));
  const first = await say();
  eq(first.slice(0, 3), ['1 #15 in 6', '2 #1 in 5', '3 Deep 1'], 'the card starts with the passers to serve at, then the zones');
  ok(first.some((x) => /^11 .+ to #\d+$/.test(x)), 'and plays start at 11', first);
  const best = await p.evaluate(() => { const M = VB.matchup; const t = [...VB.store.data.teams.values()].find((x) => x.name === 'Copper Valley'); return M.serveAt(M.passers(VB.touches.passes(VB.app.touchesOf(t.id).filter((r) => r.teamId === t.id))), 1).best.num; });
  eq(best, '15', 'the same passer as on the Matchup page');
  await p.locator('.wb-list tr', { hasText: 'passes' }).first().locator('.clickable, [role=button]').first().click();
  await p.waitForSelector('dialog.watch');
  console.log('ok  what is behind a call plays its clips');
  await p.keyboard.press('Escape');

  // The playbook, the coach's words, another number, and mixed-up numbers.
  await p.locator('.wb-zones button', { hasText: '9' }).click();
  await p.getByLabel('Your own call').fill('Double the left side');
  await button(p, 'Add').click();
  await p.getByLabel('Number for Double the left side').fill('1');
  await p.keyboard.press('Tab');
  await p.waitForFunction(() => /^1Double the left side/.test(document.querySelector('.wb-band li').textContent));
  const now = await say();
  eq([now.length, now.filter((x) => / #15 in 6$/.test(x))[0].split(' ')[0] !== '1'], [first.length + 2, true], 'a number typed over another trades places with it');
  await p.getByLabel('Words for 2', { exact: true }).fill('Short on 1');
  await p.keyboard.press('Tab');
  ok(await p.locator('.wb-adds .chip.on', { hasText: '#1 in 5' }).count(), 'a call the coach reworded is still that call');
  await button(p, 'Mix up the numbers').click();
  const mix = await say();
  eq(mix.filter((x) => now.includes(x) && !/Short on 1/.test(x)), [], 'mixed up, no call keeps its number');
  await p.evaluate(() => VB.store.setKV('tick', 1)); // saved after the card, so the card is in too
  await p.reload();
  await p.waitForSelector('.wc');
  eq(await say(), mix, 'and it is kept');

  // On paper.
  await p.evaluate(() => { window.print = () => { window.printed = document.querySelector('.wb-paper').dataset.print; }; });
  await p.getByLabel('Copies').fill('5');
  await p.keyboard.press('Tab');
  await button(p, 'Print the cards').click();
  await p.waitForFunction(() => window.printed === 'cards');
  await p.emulateMedia({ media: 'print' });
  const page = () => p.evaluate(() => ({ cards: [...document.querySelectorAll('.wb-paper .wc')].map((x) => x.getBoundingClientRect()).filter((r) => r.width).map((r) => [+(r.width / 96).toFixed(2), +(r.height / 96).toFixed(2)]), sheet: document.querySelector('.wb-sheet').getBoundingClientRect().height > 0, rest: document.querySelector('.wb-main').getBoundingClientRect().height, cut: [...document.querySelectorAll('.wb-paper .wc-calls li')].filter((x) => x.scrollWidth > x.clientWidth + 1).length }));
  eq(await page(), { cards: Array(5).fill([4.25, 2.5]), sheet: false, rest: 0, cut: 0 }, 'five cards, each 4.25 by 2.5 inches, with nothing cut off');
  await p.emulateMedia({ media: 'screen' });
  await button(p, 'Print your call sheet').click();
  await p.waitForFunction(() => window.printed === 'sheet');
  await p.emulateMedia({ media: 'print' });
  const s = await page();
  ok(s.sheet && !s.cards.length && (await p.locator('.wb-sheet tbody tr').count()) === 6, 'the call sheet prints alone, with a call for each of their rotations');
  await p.emulateMedia({ media: 'screen' });
  const back = await p.evaluate(async () => { const file = VB.store.backup(); await VB.store.setKV('cards', {}); await VB.store.restore(JSON.parse(JSON.stringify(file))); return Object.values(VB.store.kv.cards.pairs)[0].calls.length; });
  eq(back, mix.length, 'a backup carries the cards');
  await p.close();
}

// A made-up controller: the same shape the browser gives, moved by the test.
const PAD = () => {
  const g = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  let on = false;
  navigator.getGamepads = () => (on ? [g] : [null]);
  window.padOn = (id) => { on = true; if (id) g.id = id; dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: g })); };
  const frame = () => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
  const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 };
  window.padDown = (k, v = 1) => { g.buttons[B[k]] = { pressed: v > 0.5, value: v }; return frame(); };
  window.padTap = async (k) => { await padDown(k, 1); await padDown(k, 0); await frame(); };
  window.padStick = (i, v) => { g.axes[i] = v; return frame(); };
};
async function pad(b) {
  const p = await open(b, '#/film');
  await p.evaluate(PAD);
  await p.evaluate(() => { location.hash = '#/room/sample-m1'; });
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  await p.evaluate(() => padOn());
  ok(/Controller on.*Choose.*Tag this contact/.test(await p.locator('.pad-bar').textContent()), 'plugging one in says so, with what the buttons do');
  const v = (q) => p.evaluate((x) => { const e = document.querySelector('.room video'); return x === 'all' ? [e.paused, e.playbackRate, e.currentTime] : e[x]; }, q);
  const tap = (k) => p.evaluate((x) => padTap(x), k);

  await p.evaluate(() => { const e = document.querySelector('.room video'); e.pause(); e.currentTime = 60; });
  await p.waitForTimeout(200);
  await p.evaluate(() => padStick(0, -1));
  await p.waitForFunction(() => document.querySelector('.room video').currentTime < 57);
  await p.evaluate(() => padStick(0, 0));
  ok((await v('paused')) && (await v('playbackRate')) === 1, 'the left stick goes back through the film, and leaves it paused');
  const t0 = await v('currentTime');
  await p.evaluate(() => padStick(0, 0.3));
  await p.waitForTimeout(500);
  await p.evaluate(() => padStick(0, 0));
  const moved = (await v('currentTime')) - t0;
  ok(moved > 0.05 && moved < 0.25, 'a light push goes frame by frame', moved);
  await p.evaluate(() => padDown('lt', 0.8));
  const slow = await v('all');
  await p.evaluate(() => padDown('lt', 0));
  ok(!slow[0] && Math.abs(slow[1] - 0.28) < 0.01, 'the left trigger plays in slow motion', slow);
  eq((await v('all')).slice(0, 2), [true, 1], 'and letting go stops there');
  await tap('x');
  ok(!(await v('paused')), 'X plays');

  // A whole attack without touching the keyboard.
  const n0 = await p.evaluate(() => VB.store.attacksOf('sample-m1').length);
  await tap('y');
  await p.waitForFunction(() => document.querySelector('.field.active') && document.querySelector('.field.active').contains(document.activeElement));
  console.log('ok  Y starts an attack at this moment, with the first question highlighted');
  const label = () => p.evaluate(() => document.querySelector('.field.active')?.getAttribute('aria-label') || (document.querySelector('.courtbox.active') ? 'Court' : null));
  const asked = [];
  for (let i = 0; i < 12; i++) {
    const q = await label();
    if (!q) break;
    asked.push(q);
    if (q === 'Court') {
      ok(await p.evaluate(() => { const [d, c] = ['.pad-dot', '.courtbox.active svg'].map((x) => document.querySelector(x).getBoundingClientRect()); return d.left > c.left && d.right < c.right && d.top > c.top && d.bottom < c.bottom; }), 'at the court question a pointer waits on the court');
      const box = await p.locator('.courtbox svg').boundingBox();
      for (const [x, y] of [[0.3, 0.92], [0.35, 0.58], [0.7, 0.15]]) {
        const to = [box.x + box.width * x, box.y + box.height * y];
        await p.evaluate(async ([tx, ty]) => {
          for (let k = 0; k < 400; k++) {
            const d = document.querySelector('.pad-dot');
            const m = d && /translate\(([-\d.]+)px, ([-\d.]+)px/.exec(d.style.transform);
            const [dx, dy] = m ? [tx - m[1], ty - m[2]] : [100, 0];
            if (Math.hypot(dx, dy) < 7) break;
            const far = Math.min(1, Math.hypot(dx, dy) / 200 + 0.28);
            padStick(2, (dx / Math.hypot(dx, dy)) * far); await padStick(3, (dy / Math.hypot(dx, dy)) * far);
          }
          padStick(2, 0); await padStick(3, 0); await padTap('a');
        }, to);
      }
    } else { if (i % 2) await tap('right'); await tap('a'); }
    await p.waitForTimeout(80);
  }
  const made = await p.evaluate(() => VB.store.attacksOf('sample-m1').filter((a) => !a.id.startsWith('sample')).map((a) => [a.pass != null, !!a.num, !!a.type, !!a.shot, !!a.result, a.path.length, !!a.land]));
  eq([await p.evaluate(() => VB.store.attacksOf('sample-m1').length) - n0, made.slice(-1)[0]], [1, [true, true, true, true, true, 2, true]], `a whole attack tagged from the controller: ${asked.join(', ')}`);
  await tap('view');
  eq(await p.evaluate(() => VB.store.attacksOf('sample-m1').length), n0, 'View takes it back');

  await tap('menu');
  ok(await p.locator('dialog.pad-guide').isVisible(), 'Menu shows what every button does');
  await tap('b');
  eq(await p.locator('dialog[open]').count(), 0, 'B closes it');
  // The rest of the app, by the highlight alone.
  await p.evaluate(() => { document.activeElement.blur(); location.hash = '#/attackers'; });
  await p.waitForSelector('.page.attackers');
  await tap('rb');
  await p.waitForSelector('.page.tendencies');
  for (let i = 0; i < 3; i++) await tap('down');
  ok(await p.evaluate(() => !!document.activeElement.closest('main') && getComputedStyle(document.activeElement).outlineWidth === '3px'), 'on other pages the d-pad moves a highlight, and RB turns the page');
  await p.evaluate(() => { document.querySelector('.page-head select').focus(); return padTap('a'); });
  ok(await p.locator('.menu button').count() >= 2, 'a drop-down opens as a list');
  await tap('b');
  await p.evaluate(() => padOn('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'));
  ok(/✕/.test(await p.locator('.pad-bar').textContent()), 'a PlayStation controller gets its own symbols');

  // Every touch: Y at each contact, A for the answers.
  await p.evaluate(async () => {
    const s = VB.store;
    const c = JSON.parse(JSON.stringify(s.data.matches.get('sample-m1')));
    const six = JSON.parse(JSON.stringify(s.ralliesOf('sample-m1').rallies[0].six));
    Object.assign(c, { id: 'mine', title: 'Charted by hand', tagging: 'touches', liberos: { A: '8', B: '1' }, ctx: { ...VB.rally.freshCtx('end'), six, rotA: 1, rotB: 2, serve: 'B' } });
    c.videos[0].id = 'mine-v';
    await s.put('matches', c);
    await s.saveSettings({ chartSpots: true });
    location.hash = '#/room/mine';
  });
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  const hits = () => p.evaluate(() => ((VB.store.ralliesOf('mine') || { rallies: [] }).rallies[0] || { hits: [] }).hits.map((x) => x.skill + (x.num ? 1 : 0) + (x.q == null ? '' : 'q')).join(' '));
  for (const at of [20, 21.2, 22.4, 23.4]) {
    await p.evaluate((x) => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = x; }, at);
    await p.waitForTimeout(150);
    await tap('y');
    for (let i = 0; i < 6 && (await label()); i++) { await tap('a'); await p.waitForTimeout(60); }
  }
  eq(await hits(), 'S1 R1q E1 A1', 'every touch charted from the controller: serve, pass, set, hit');
  ok(await p.evaluate(() => document.activeElement.textContent.startsWith('Touch')), 'between touches the highlight waits on the next one');
  for (const k of ['down', 'left', 'left', 'a']) await tap(k);
  eq(await p.evaluate(() => { const r = VB.store.ralliesOf('mine').rallies[0]; return [r.won, r.hits.at(-1).end]; }), ['A', 'win'], 'and the d-pad reaches Kill, which ends the rally');

  // Clips, then the same rally in 3D.
  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.watch(VB.stats.enrichAll(VB.store.attacksOf(m.id), m, VB.store.settings().setTypes).filter((r) => r.a.rally && r.a.result === 'kill').slice(0, 3), 'Kills'); });
  await p.waitForFunction(() => document.querySelector('dialog.watch video')?.readyState > 1);
  const n = () => p.evaluate(() => [...document.querySelectorAll('dialog.watch li button')].findIndex((x) => x.closest('.on, [aria-current=true]')));
  await tap('rb');
  await p.waitForTimeout(200);
  eq(await n(), 1, 'RB goes to the next clip');
  await tap('b');
  eq(await p.locator('dialog[open]').count(), 0, 'B closes the clips');
  await p.close();
}

// The same controller in the 3D viewer, which gets its sticks and buttons from the app around it.
async function pad3d(b) {
  const p = await open(b, '#/film');
  await p.evaluate(PAD);
  await p.evaluate(() => { padOn(); VB.replay.open(VB.store.data.matches.get('sample-m1'), 0); });
  const tap = (k) => p.evaluate((x) => padTap(x), k);
  const f = await (await p.waitForSelector('dialog.replay iframe')).contentFrame();
  await f.waitForFunction(() => window.APP && APP.D && document.querySelector('#busy').hidden, null, { timeout: 40000 });
  const see = () => f.evaluate(() => ({ t: APP.t, shot: APP.shot(), a: Math.atan2(APP.cam.position.x - APP.orbit.target.x, APP.cam.position.z - APP.orbit.target.z), on: document.querySelector('#play').classList.contains('on') }));
  if ((await see()).on) await tap('x');
  await f.waitForFunction(() => !document.querySelector('#play').classList.contains('on'));
  const s0 = await see();
  await tap('right');
  await f.waitForFunction((t) => Math.abs(APP.t - t - 1 / 30) < 0.002, s0.t);
  console.log('ok  in 3D the d-pad steps one frame');
  await tap('down');
  await f.waitForFunction((k) => APP.shot() !== k, s0.shot);
  console.log('ok  and changes the camera');
  await p.evaluate(() => padStick(2, 1));
  await f.waitForFunction(() => APP.shot() === 'free');
  const a0 = (await see()).a;
  await p.waitForTimeout(600);
  await p.evaluate(() => padStick(2, 0));
  ok(Math.abs((await see()).a - a0) > 0.1, 'the right stick flies around the court');
  await tap('b');
  await p.waitForFunction(() => !document.querySelector('dialog[open]'));
  console.log('ok  B closes it');
  await p.close();
}

// The middle's route, serve speed and substitutions: the page's numbers are the rallies its clips play.
async function routes(b) {
  const p = await open(b, '#/setter/best');
  await p.waitForSelector('.routes tbody tr');
  const n = await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); const got = VB.middle.routes(VB.store.ralliesOf(m.id), VB.store.attacksOf(m.id)); return VB.app.rows().filter((r) => got.has(r.id) && got.get(r.id) !== VB.middle.NONE && r.type !== 'Dump').length; });
  const cells = await p.locator('.routes tbody tr').evaluateAll((trs) => trs.map((tr) => [tr.querySelector('th').innerText.split('\n')[0].trim(), +tr.querySelector('td').innerText]));
  eq(cells[0][1], n, 'every set with a route is in the first line');
  eq(cells.slice(1).filter(([t]) => !/^No route/.test(t)).reduce((k, x) => k + x[1], 0), n, 'and once among the routes');
  await p.locator('.routes tbody tr').first().locator('th').click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), n, 'its clips are those sets');
  await p.keyboard.press('Escape');
  await p.locator('main [data-part=middle] .segmented button', { hasText: /^3$/ }).click();
  ok(await p.evaluate((k) => +document.querySelector('.routes tbody td').innerText < k, n), 'the pass filter leaves fewer');
  await p.evaluate(() => { VB.app.setScope({ matchIds: ['sample-m2'], teamId: VB.store.data.matches.get('sample-m2').teamB }); VB.app.render(); });
  ok(/No routes in this film/.test(await p.locator('main').innerText()), 'a match without routes says so');

  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.app.setScope({ teamId: m.teamA, matchIds: [m.id] }); location.hash = '#/serve'; });
  await button(p, 'Serve speed').click();
  await p.waitForSelector('main .set-strip, main .strip, main svg');
  const t = await p.locator('main').innerText();
  const timed = await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); return VB.pace.timed(VB.touches.serves(VB.app.touches(true).all).filter((r) => r.teamId === m.teamA)).length; });
  ok(new RegExp(`\\b${timed} of `).test(t) && /not from radar/.test(t), 'serve speed says how many serves are timed and that it is not radar', t.slice(0, 500));
  ok(!/undefined|NaN|null/.test(t), 'and has no holes');

  await p.evaluate(() => { location.hash = '#/oncourt'; });
  await button(p, 'Substitutions').click();
  await p.waitForSelector('.subs-map .sub-bar');
  const x = await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); const g = VB.subs.patterns(VB.points.list(VB.app.touches().all, m.teamA)); return { bars: g.swaps.reduce((k, s) => k + s.stints.length, 0), first: g.swaps[0].stints[0].rows.length }; });
  eq(await p.locator('.subs-map .sub-bar').count(), x.bars, 'a bar for every time someone came in');
  await p.locator('.subs-map .sub-bar').first().click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), x.first, 'which plays the rallies they were in for');
  await p.close();
}

async function blocks(b) {
  const p = await open(b, '#/defense');
  await p.waitForSelector('.blocktime .st-zone');
  const marks = () => p.evaluate(() => VB.store.attacksOf('sample-m1').filter((a) => a.type !== 'Dump').reduce((n, a) => n + Object.keys((a.blockAt || { by: {} }).by).length, 0));
  const n = await marks();
  const jumps = () => p.locator('.blocktime-table tbody tr td:nth-child(2)').allInnerTexts().then((x) => x.reduce((a, c) => a + +c, 0));
  eq(await jumps(), n, 'every marked jump is in the table');
  await button(p, 'Mark more blocks').click();
  await p.waitForFunction(() => { const v = document.querySelector('.marking video'); return v && v.readyState > 1 && !v.seeking; });
  await p.waitForTimeout(400);
  // The first attack nobody marked, found by the number of the hitter's contact on this film.
  const now = await p.evaluate(() => { const v = document.querySelector('.marking video').currentTime; const a = VB.store.attacksOf('sample-m1').filter((x) => x.team === 'B' && !x.blockAt).sort((x, y) => Math.abs(x.t - 0.5 - v) - Math.abs(y.t - 0.5 - v))[0]; return { id: a.id, t: a.t, v, six: VB.store.ralliesOf('sample-m1').rallies[a.rally[0]].six.A }; });
  ok(Math.abs(now.t - 0.5 - now.v) < 0.1, 'the film opens half a second before contact', now);
  const labels = await p.locator('.mark-set b').allInnerTexts();
  eq(labels, [now.six[3], now.six[2], now.six[1]].map((x) => `#${x} jumps`).concat('Contact'), 'the front row, left to right, and the contact');
  const go = (t) => p.evaluate(async (x) => { const q = document.querySelector('.marking video'); q.currentTime = x; await new Promise((r) => q.addEventListener('seeked', r, { once: true })); }, t);
  await go(now.t - 0.3); await p.keyboard.press('1'); await p.waitForTimeout(200);
  await go(now.t - 0.1); await p.keyboard.press('2'); await p.waitForTimeout(200);
  const said = await p.locator('.marks-say').innerText();
  ok(said.includes(`#${now.six[3]} on time, #${now.six[2]} late`), 'it says who was on time and who was late', said);
  await go(now.t - 1.35); await p.keyboard.press('3'); await p.waitForTimeout(200);
  ok(/more than a second/.test(await p.locator('.toast').last().innerText()), 'a jump far from contact is refused');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  ok(await p.evaluate((id) => Object.keys(VB.store.data.attacks.get(id).blockAt.by).length === 2, now.id), 'both marks are saved, and Enter goes on');
  await p.locator('.marking').getByRole('button', { name: 'Close' }).click();
  await p.waitForFunction((k) => [...document.querySelectorAll('.blocktime-table tbody tr td:nth-child(2)')].reduce((a, c) => a + +c.innerText, 0) === k, n + 2);
  await p.reload();
  await p.waitForSelector('.blocktime .st-zone');
  eq(await jumps(), n + 2, 'and they are still there after a reload');
  await p.close();
}

async function goals(b) {
  const p = await open(b, '#/season');
  await button(p, 'Player goals').click();
  await p.waitForSelector('.goal-form');
  eq(await p.locator('.trend-box.goal').count(), 5, 'the sample has five goals');
  await p.selectOption('.goal-form select[aria-label="Player"]', '2');
  await p.selectOption('.goal-form select[aria-label="What to improve"]', 'kill');
  await p.fill('.goal-in', 'lots');
  await p.keyboard.press('Enter');
  ok(/percentage, like 35/.test(await p.locator('.form-err').innerText()), 'a target that is not a number is refused');
  await p.fill('.goal-in', '45');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelectorAll('.trend-box.goal').length === 6);
  const box = p.locator('.goal-player').filter({ hasText: 'Ames' });
  const want = await p.evaluate(() => { const rs = VB.app.rows().filter((r) => r.num === '2'); const k = rs.filter((r) => r.result === 'kill').length; return { pct: Math.round((k / rs.length) * 100) + '%', n: rs.length, lacks: Math.ceil(0.45 * rs.length - k - 1e-6) }; });
  const text = await box.innerText();
  ok(text.includes(want.pct) && text.includes(`on ${want.n} swings`), 'the card has their number so far', text);
  ok(want.lacks > 0 ? text.includes(`${want.lacks} more kill`) : /Reached in the last match/.test(text), 'and what the last match lacked', [want, text]);
  await box.locator('.goal-now b').click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), want.n, 'their number plays those swings');
  await p.keyboard.press('Escape');
  await box.locator('[aria-haspopup="menu"]').click();
  await p.locator('.menu button', { hasText: 'Change goal' }).click();
  await p.fill('.goal-in', '10'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => /There\./.test([...document.querySelectorAll('.goal-player')].find((x) => /Ames/.test(x.innerText)).innerText));
  console.log('ok  a changed target counts at once');
  await button(p, 'Match by match').click();
  await p.locator('main select[aria-label="Whole team or one player"]').selectOption('2');
  await p.evaluate(() => { VB.app.setScope({ matchIds: null }); VB.app.render(); });
  const saved = await p.evaluate(() => JSON.parse(JSON.stringify(VB.store.backup())).goals['sample-ridgeline']['2']);
  eq(saved, { kill: 0.1 }, 'goals are in a backup');
  await p.evaluate(async () => { const file = JSON.parse(JSON.stringify(VB.store.backup())); await VB.store.setKV('goals', {}); await VB.store.restore(file); });
  eq(await p.evaluate(() => VB.store.kv.goals['sample-ridgeline']['2']), { kill: 0.1 }, 'and come back from one');
  await p.evaluate(() => VB.app.render());
  await button(p, 'Player goals').click();
  await p.locator('.goal-player').filter({ hasText: 'Ames' }).locator('[aria-haspopup="menu"]').click();
  await p.locator('.menu button', { hasText: 'Remove goal' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.trend-box.goal').length === 5);
  await p.locator('.toast button', { hasText: 'Undo' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.trend-box.goal').length === 6);
  console.log('ok  a removed goal comes back with undo');
  await p.close();
}

// Someone who has had the app for a while: their sample gets the routes, subs, times and marks, and keeps what they corrected.
async function older(b) {
  const p = await open(b, '#/setter');
  const was = await p.evaluate(async () => {
    const s = VB.store;
    const pack = JSON.parse(JSON.stringify(s.ralliesOf('sample-m1')));
    pack.rallies.forEach((r) => r.hits.forEach((x) => { delete x.code; if (x.skill === 'S') x.t = Math.round((x.t + 0.2) * 100) / 100; }));
    const own = pack.rallies.findIndex((r) => r.hits.length > 4);
    delete pack.v; // samples did not say which one they were
    // and had no blocks that were kept up, no stops and no challenges
    const at = new Map(s.attacksOf('sample-m1').map((a) => [a.rally.join(':'), a]));
    pack.rallies.forEach((r, ri) => { const had = r.hits.slice(); r.hits = had.filter((x) => x.skill !== 'B' || x.grade !== '+'); had.forEach((x, hi) => { const a = at.get(`${ri}:${hi}`); if (a) a.rally = [ri, r.hits.indexOf(x)]; }); });
    const m = s.data.matches.get('sample-m1'); delete m.stops; delete m.challenges; await s.put('matches', m);
    pack.rallies[own].first = 'corrected';
    pack.rallies[own].hits[0].num = '99';
    await s.saveRallies('sample-m1', pack);
    await s.put('attacks', ...s.attacksOf('sample-m1').map((a) => { const c = { ...a }; delete c.blockAt; return c; }));
    const t = s.data.teams.get('sample-ridgeline');
    await s.put('teams', { ...t, roster: t.roster.filter((x) => x.num !== '17').map((x) => (x.num === '11' ? { ...x, name: 'My name for them' } : x)) });
    await s.setKV('goals', { 'sample-ridgeline': { 11: { hit: 0.4 } } });
    return own;
  });
  await p.reload();
  await p.waitForSelector('main h1');
  const now = await p.evaluate((own) => {
    const s = VB.store;
    const [a, f] = [s.ralliesOf('sample-m1'), VB.SAMPLE.rallies['sample-m1']];
    const t = s.data.teams.get('sample-ridgeline').roster;
    return { same: a.rallies.filter((r, i) => i !== own && JSON.stringify([r.hits, r.six]) === JSON.stringify([f.rallies[i].hits, f.rallies[i].six])).length === f.rallies.length - 1, kept: a.rallies[own].hits[0].num, marks: s.attacksOf('sample-m1').filter((x) => x.blockAt).length === VB.SAMPLE.attacks.filter((x) => x.blockAt).length, places: s.attacksOf('sample-m1').every((x) => { const f0 = VB.SAMPLE.attacks.find((y) => y.id === x.id); return x.rally[0] === own || String(x.rally) === String(f0.rally); }), calls: [s.data.matches.get('sample-m1').stops.length > 5, s.data.matches.get('sample-m1').challenges.length], sub: t.some((x) => x.num === '17'), name: t.find((x) => x.num === '11').name, goals: s.kv.goals['sample-ridgeline'] };
  }, was);
  eq(now, { same: true, kept: '99', marks: true, places: true, calls: [true, 4], sub: true, name: 'My name for them', goals: { 11: { hit: 0.4 } } }, 'an older sample is brought up to date, and corrections, names and goals stay');
  await p.close();
}

/* ---------- what servers and passers give away ---------- */
async function habits(b) {
  const p = await open(b, '#/serve');
  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.app.setScope({ teamId: m.teamB, matchIds: [m.id] }); VB.app.render(); });
  await button(p, 'Server habits').click();
  const want = await p.evaluate(() => { const t = VB.app.team().id; const l = VB.habits.feet(VB.touches.serves(VB.app.touches(true).all).filter((r) => r.teamId === t)); return { servers: l.length, six: l.find((x) => x.num === '6').n }; });
  eq(await p.locator('table.feet tbody tr').count(), want.servers, 'a line for every server');
  ok(/^#6/.test(await p.locator('.tells .tell').first().innerText()), 'the server who gives it away stands out first', await p.locator('.tells').first().innerText());
  eq(await p.locator('.serves .serve').count(), want.six, 'and every serve of theirs is on the court');
  await p.locator('.serves .serve-end').last().click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), 1, 'a click on a serve plays it');
  await p.locator('dialog.watch').getByRole('button', { name: 'Close' }).click();
  await p.getByLabel('Server in the picture').selectOption('10');
  const say = await p.locator('.habit-row').innerText();
  ok(/nothing to read|too few to compare|compared with where/.test(say) && !/NaN|undefined/.test(say), 'another server can be looked at', say.slice(0, 300));
  // The wait before the serve: the sample's film goes straight from rally to rally, so it says there is nothing to time.
  const wait = p.locator('section', { has: p.locator('h2', { hasText: 'The wait before the serve' }) });
  ok(/waiting between rallies cut out/.test(await wait.innerText()) && !(await wait.locator('.wait-dot').count()), 'film without the waiting says so', await wait.innerText());
  const timed = await p.evaluate(async () => {
    const pack = VB.store.ralliesOf('sample-m1'); const as = VB.store.attacksOf('sample-m1');
    const late = (i) => i * 17 + ((i * 7) % 11) * 0.35; // seconds of waiting put back, a little different each time
    pack.rallies.forEach((R, i) => R.hits.forEach((x) => { x.t += late(i); }));
    as.forEach((a) => { a.t += late(a.rally[0]); });
    await VB.store.saveRallies('sample-m1', pack); await VB.store.put('attacks', ...as); VB.app.render();
    const all = VB.app.touches(true).all; const t = VB.app.team().id;
    const C = VB.habits.clock(VB.habits.turns(VB.touches.serves(all)).filter((r) => r.teamId === t), VB.habits.waits(VB.points.list(all, t)).at);
    return { dots: C.rows.length, lines: C.lines.length, n: C.err.quick.n + C.err.slow.n };
  });
  ok(timed.dots > 30 && timed.dots === timed.n, 'whole film is timed', timed);
  eq([await wait.locator('.wait-dot').count(), await wait.locator('table tbody tr').count()], [timed.dots, timed.lines], 'every timed serve is on its server’s line, and every server in the table');
  ok(!/NaN|undefined|\[object/.test(await wait.innerText()), 'with a number everywhere', await wait.innerText());
  await wait.locator('.wait-dot').first().focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), 1, 'a serve on the line plays');
  await p.locator('dialog.watch').getByRole('button', { name: 'Close' }).click();
  await button(p, 'Passer habits').click();
  const drags = await p.evaluate(() => { const t = VB.app.team().id; const D = VB.habits.drags(VB.touches.passes(VB.app.touches(true).all).filter((r) => r.teamId === t)); return D.rows.filter((r) => r.from).length; });
  ok(await p.locator('.drags figure').count() >= 2 && await p.locator('.drags .aim').count() >= 2, 'a small court for each passer', drags);
  ok(!/NaN|undefined|\[object/.test(await p.locator('main').innerText()), 'and nothing is missing a number', '');
  await p.setViewportSize({ width: 400, height: 800 });
  eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'the six tabs fit on a phone');
  await p.close();
}

/* ---------- where block touches go ---------- */
async function deflect(b) {
  const p = await open(b, '#/defense');
  const count = () => p.evaluate(() => { const at = new Map(VB.store.attacksOf('sample-m1').map((a) => [a.rally.join(':'), a])); const l = VB.deflect.list(VB.touches.blocks(VB.app.touches(true).all).filter((r) => r.teamId === VB.app.team().id), (r) => at.get(`${r.ri}:${r.hi - 1}`)); return [l.length, l.filter((r) => r.spot).length, l.filter((r) => r.how === 'film').length]; });
  const [all, known] = await count();
  ok(all > 5 && known > 5, 'the sample has block touches', [all, known]);
  eq(await p.locator('.offblock .serve').count(), known, 'every one with a spot is on the court');
  // As a stats file has them: the line stops where the swing was headed.
  const blind = await p.evaluate(async () => {
    const pack = VB.store.ralliesOf('sample-m1'); let n = 0;
    pack.rallies.forEach((R) => R.hits.forEach((x, i) => { const y = R.hits[i + 1]; if (x.skill === 'A' && y && y.skill === 'B' && y.team === 'A' && y.grade === '=') { x.mid = null; x.to = [5, 6]; n++; } }));
    await VB.store.saveRallies('sample-m1', pack); VB.app.render(); return n;
  });
  ok(blind > 1, 'some of them end the rally', blind);
  eq(await p.locator('.offblock .serve').count(), known - blind, 'without a spot in the file they are left off the map');
  ok(new RegExp(`${blind} of the ${blind} lost ones are not on the map`).test(await p.locator('.offblock .note-line').innerText()), 'and the page says so', await p.locator('.offblock .note-line').innerText());
  await button(p, 'Mark the rest on film').click();
  await p.waitForSelector('dialog.spotting svg.court');
  const box = await p.locator('.spot-side svg.court').boundingBox();
  await p.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.7);
  await p.waitForFunction((n) => document.querySelector('.spotting .watch-head .muted').textContent === `1 of ${n} marked`, blind);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog.spotting'));
  eq((await count()).slice(1), [known - blind + 1, 1], 'one click on the court puts it on the map');
  eq(await p.locator('.offblock .serve').count(), known - blind + 1, 'and the page shows it at once');
  await p.locator('.offblock').getByRole('button', { name: 'Left front', exact: true }).click();
  ok(await p.locator('.offblock .serve').count() < known, 'the map can be cut by where the block was', '');
  await p.close();
}

/* ---------- timeouts and challenges ---------- */
async function stops(b) {
  const p = await open(b, '#/stops');
  const n = await p.evaluate(() => VB.store.data.matches.get('sample-m1').stops.length);
  eq(await p.locator('.stoplist tbody tr').count(), n, 'the stops the coach wrote down are listed');
  ok(/cut out/.test(await p.locator('.note-line').innerText()), 'and the page says this film has no waiting in it', '');
  ok(!/NaN|undefined/.test(await p.locator('main').innerText()), 'every number is there', await p.locator('table.worth').first().innerText());
  await button(p, 'Add a stop').click();
  await p.locator('dialog').getByRole('button', { name: 'Add', exact: true }).click();
  await p.waitForFunction((k) => document.querySelectorAll('.stoplist tbody tr').length === k, n + 1);
  await p.locator('.stoplist select').first().selectOption('forget');
  await p.waitForFunction((k) => document.querySelectorAll('.stoplist tbody tr').length === k, n);
  console.log('ok  a stop can be added by hand and taken away');
  // Film with the waiting left in: the stop is found, and stays a guess until it is kept.
  await p.evaluate(async () => {
    const m = VB.store.data.matches.get('sample-m1'); const pack = VB.store.ralliesOf(m.id); m.stops = [];
    const i = pack.rallies.findIndex((R, k) => k > 4 && R.set === 1 && [1, 2].every((j) => pack.rallies[k - j].won === R.serve && pack.rallies[k - j].serve === R.serve));
    const late = new Map(VB.store.attacksOf(m.id).map((a) => [a, 0]));
    pack.rallies.forEach((R, k) => { const add = k * 16 + (k >= i ? 90 : 0); R.hits.forEach((x) => { x.t += add; }); for (const a of late.keys()) if (a.rally[0] === k) late.set(a, add); });
    for (const [a, add] of late) a.t += add;
    await VB.store.saveRallies(m.id, pack); VB.app.render();
  });
  eq([await p.locator('.stoplist tbody tr').count(), await p.locator('.stoplist .flag').count()], [1, 1], 'a long wait on film is found and called a guess');
  ok(/^timeout [AB]$/.test(await p.locator('.stoplist select').inputValue()), 'a timeout by the team that was losing points', await p.locator('.stoplist select').inputValue());
  await button(p, 'Keep the guess').click();
  await p.waitForFunction(() => !document.querySelector('.stoplist .flag'));
  eq(await p.evaluate(() => VB.store.data.matches.get('sample-m1').stops.length), 1, 'one click keeps it');
  await p.locator('.stoplist select').selectOption('challenge');
  await p.waitForSelector('dialog h2:has-text("Log a challenge")');
  await p.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
  // The log.
  await p.getByRole('link', { name: 'Challenges', exact: true }).click();
  await p.waitForFunction(() => document.querySelectorAll('.stoplist tbody tr').length === 4);
  await button(p, 'Log a challenge').click();
  await p.locator('dialog').getByLabel('The call').selectOption('net');
  await p.locator('dialog').getByLabel(/^Who saw it/).fill('Libero');
  await p.locator('dialog').getByRole('button', { name: 'Call stood' }).click();
  await p.locator('dialog').getByRole('button', { name: 'Save' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.stoplist tbody tr').length === 5);
  ok(/Net fault\s+1\s+0 of 1/.test(await p.locator('table.calls').first().innerText()), 'a logged challenge counts under its call', await p.locator('table.calls').first().innerText());
  ok(/Libero\s+1\s+0 of 1\s+1/.test(await p.locator('table.calls').nth(1).innerText()), 'and under who saw it', await p.locator('table.calls').nth(1).innerText());
  await button(p, 'Watch all').click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), 5, 'each keeps its clip');
  await p.locator('dialog.watch').getByRole('button', { name: 'Close' }).click();
  await p.locator('.stoplist tbody tr').first().getByRole('button', { name: /^Change or remove/ }).click();
  await p.locator('.menu button', { hasText: 'Remove' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.stoplist tbody tr').length === 4);
  await button(p, 'Undo').click();
  await p.waitForFunction(() => document.querySelectorAll('.stoplist tbody tr').length === 5);
  console.log('ok  a challenge can be removed and brought back');
  // From the film room, at the moment on screen.
  await p.evaluate(() => { location.hash = '#/room/sample-m1'; });
  await p.waitForFunction(() => { const v = document.querySelector('.room video'); return v && v.readyState > 1; });
  await p.evaluate(() => { document.querySelector('.room video').currentTime = 40; });
  await p.waitForTimeout(300);
  await p.locator('.room-head').getByRole('button', { name: 'More' }).click();
  await p.locator('.menu button', { hasText: 'Log a challenge here' }).click();
  await p.locator('dialog').getByRole('button', { name: 'Save' }).click();
  await p.waitForFunction(() => VB.store.data.matches.get('sample-m1').challenges.length === 6);
  const logged = await p.evaluate(() => VB.store.data.matches.get('sample-m1').challenges.map((c) => c.t));
  ok(logged.some((t) => Math.abs(t - 40) < 0.5), 'the film room logs the moment on screen', logged);
  await p.close();
}

/* ---------- the matches as a scoreboard, and my team ---------- */
async function board(b) {
  const { make } = require('./library.cjs');
  const p = await open(b, '#/film');
  await p.setViewportSize({ width: 1440, height: 900 });
  const NAMES = await p.evaluate(() => VB.conf.CONFERENCES.slice(0, 2).flatMap((c) => c.teams.slice(0, 8)));
  const { backup } = make({ teams: NAMES, matches: 48, seed: 6, bestOf: 5 });
  await p.addScriptTag({ content: `window.LIB = ${JSON.stringify(backup)}` });
  const ready = () => p.waitForFunction(() => window.VB && VB.app && document.querySelector('main h1'));
  await p.evaluate(async () => { await VB.store.restore(window.LIB); VB.app.setScope({ wsId: 'lib', teamId: null, matchIds: null }); VB.app.go('#/film'); VB.app.render(); });
  // The workspace is not named after any of them, so there is no team to put first yet.
  await p.evaluate(async () => { const w = VB.app.ws(); w.name = 'Film library'; await VB.store.put('workspaces', w); VB.app.render(); });
  eq(await p.locator('.my-matches').count(), 0, 'nobody is put first until the app knows whose it is');
  await button(p, 'Choose my team').click();
  await p.getByRole('combobox', { name: 'My team' }).selectOption({ label: NAMES[3] });
  await p.locator('.dialog-foot .primary').click();
  await p.waitForSelector('.my-matches');
  eq([await p.locator('.mine-band h2').innerText(), await p.evaluate(() => VB.app.team().name)].map((x) => x.toLowerCase()), [NAMES[3], NAMES[3]].map((x) => x.toLowerCase()), 'my team is chosen from a list');

  // Every line against a count of the same match made here.
  const want = (m, side) => {
    const other = side === 'A' ? 'B' : 'A';
    const worth = { kill: 1, error: -1, blocked: -1, dug: 0 };
    const last = new Map();
    for (const r of backup.rallies[m.id].rallies) last.set(r.set, { A: r.a + (r.won === 'A' ? 1 : 0), B: r.b + (r.won === 'B' ? 1 : 0) });
    const sets = [...last.values()];
    const won = (t, o) => sets.filter((x) => x[t] > x[o]).length;
    const eff = (t) => { const l = backup.attacks.filter((a) => a.matchId === m.id && a.team === t); const v = l.reduce((n, a) => n + worth[a.result], 0) / l.length; return (v.toFixed(3) < 0 ? '−' : '') + Math.abs(v).toFixed(3).replace(/^0/, ''); };
    const pass = (t) => { const l = backup.rallies[m.id].rallies.flatMap((r) => r.hits.filter((x) => x.skill === 'R' && x.team === t)).map((x) => ({ '#': 3, '+': 2, '!': 2, '-': 1 }[x.grade] || 0)); return (l.reduce((n, x) => n + x, 0) / l.length).toFixed(2); };
    return { score: `${won(side, other)}–${won(other, side)}`, sets: sets.map((x) => `${x[side]}–${x[other]}`), hit: [eff(side), eff(other)], pass: [pass(side), pass(other)] };
  };
  const got = (l) => l.evaluateAll((o) => o.map((x) => ({ title: x.querySelector('h3').textContent, score: x.querySelector('strong').textContent, sets: [...x.querySelectorAll('.match-sets li')].map((y) => y.textContent), hit: [...x.querySelectorAll('.match-pair')].map((y) => [...y.children].map((z) => z.textContent))[0], pass: [...x.querySelectorAll('.match-pair')].map((y) => [...y.children].map((z) => z.textContent))[1], res: (x.querySelector('.res') || {}).textContent, names: [...x.querySelectorAll('.match-team')].map((y) => [y.textContent, y.classList.contains('won')]) })));
  const byTitle = (t, list) => list.filter((m) => m.title === t);
  const mineId = backup.teams.find((t) => t.name === NAMES[3]).id;
  const all = await got(p.locator('.match:not(.of-mine)'));
  const fits = (x, side) => byTitle(x.title, backup.matches).some((m) => { const w = want(m, side(m)); return ['score', 'sets', 'hit', 'pass'].every((k) => JSON.stringify(w[k]) === JSON.stringify(x[k])); });
  eq([all.length > 30, all.filter((x) => !fits(x, () => 'A')).length], [true, 0], 'scores, sets, hitting and passing are right on every line');
  ok(all.every((x) => { const [i, j] = x.score.split('–').map(Number); return x.names[0][1] === i > j && x.names[1][1] === j > i; }), 'the winner stands out');
  const mine = await got(p.locator('.of-mine'));
  const at = (m) => (m.teamA === mineId ? 'A' : 'B');
  ok(mine.length && mine.every((x) => fits(x, at) && x.names.length === 1 && x.names[0][0] !== NAMES[3] && x.res === (+x.score[0] > +x.score[2] ? 'Won' : 'Lost')), 'my own matches name the opponent and put my numbers first', mine);
  ok(mine.some((x) => byTitle(x.title, backup.matches).some((m) => at(m) === 'B')), 'also where my team was the second one');
  // The last few come on a click, and with them the oldest week.
  await p.locator('.matches-more button').click();
  const weeks = await p.locator('.week').allInnerTexts();
  ok(weeks.length > 2 && weeks.every((x) => /^[A-Z][a-z]{2} \d+ – .*\d{4}\s+\d+ match/.test(x)), 'the rest is under its weeks', weeks);
  eq(weeks.reduce((n, x) => n + +x.match(/(\d+) match/)[1], 0), backup.matches.filter((m) => ![m.teamA, m.teamB].includes(mineId)).length, 'and each week says how many it has');
  const tall = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.match')].map((r) => r.getBoundingClientRect().height)));
  ok(tall <= 40, 'each match is one slim line', tall);

  // Every number plays what it is made of.
  await p.evaluate(() => { VB.watch = (rows, title) => { window.SEEN = { n: rows.length, title, sets: [...new Set(rows.map((r) => r.set))] }; }; });
  const first = p.locator('.match:not(.of-mine)').first();
  const m0 = byTitle(all[0].title, backup.matches).find((m) => want(m, 'A').sets.join() === all[0].sets.join());
  await first.locator('.match-pair button').nth(1).click();
  eq((await p.evaluate(() => SEEN)).n, backup.attacks.filter((a) => a.matchId === m0.id && a.team === 'B').length, 'hitting plays the swings of that team');
  await first.locator('.match-pair').nth(1).locator('button').first().click();
  eq((await p.evaluate(() => SEEN)).n, backup.rallies[m0.id].rallies.flatMap((r) => r.hits.filter((x) => x.skill === 'R' && x.team === 'A')).length, 'passing its passes');
  await first.locator('.match-sets button').nth(1).click();
  eq(await p.evaluate(() => [SEEN.sets, SEEN.n]), [[2], backup.rallies[m0.id].rallies.filter((r) => r.set === 2).length], 'and a set its rallies');

  // Every report is about my team until another is picked.
  const on = () => p.evaluate(() => VB.app.team().name);
  const menu = async (group, page) => { await p.locator('.topbar nav a', { hasText: group }).click(); if (page) await p.locator('.subbar a', { hasText: page }).click(); };
  await menu('Offense', 'Attackers');
  eq(await on(), NAMES[3], 'a report opens on my team');
  await p.locator(`.team-pick[title="${NAMES[5]}"]`).click();
  await menu('Serve and defense', 'Serve and pass');
  eq([await on(), await p.locator('.visiting').count()], [NAMES[5], 0], 'another one, picked from the row, stays from page to page');
  await p.locator('.team-pick.mine').click();
  eq(await on(), NAMES[3], 'my team is always first in the row, one click away');
  // A link to another team is only a visit.
  await menu('League', 'Similar teams and players');
  await p.locator('.alikes, .alike, main table').first().waitFor();
  await p.evaluate((id) => { VB.app.visit({ teamId: id, matchIds: null }); VB.app.go('#/beaten'); }, backup.teams.find((t) => t.name === NAMES[9]).id);
  await p.waitForSelector('.visiting');
  eq([await on(), (await p.locator('.visiting').innerText()).trim()], [NAMES[9], `The menu goes back to ${NAMES[3]}. Stay with ${NAMES[9]}`], 'a link to another team says where the menu leads');
  await menu('Team', 'Rotations');
  eq([await on(), await p.locator('.visiting').count()], [NAMES[3], 0], 'and it does');
  await p.evaluate((id) => { VB.app.visit({ teamId: id, matchIds: null }); VB.app.go('#/beaten'); }, backup.teams.find((t) => t.name === NAMES[9]).id);
  await button(p, `Stay with ${NAMES[9]}`).click();
  await menu('Team', 'Rotations');
  eq(await on(), NAMES[9], 'unless the coach stays');
  // Loaded afresh it stays; opened anew it is back to my team.
  await p.reload();
  await ready();
  eq(await on(), NAMES[9], 'a reload changes nothing');
  await p.evaluate(() => sessionStorage.clear());
  await p.reload();
  await ready();
  eq(await on(), NAMES[3], 'the next opening is about my team again');
  ok((await p.evaluate(() => VB.store.backup().workspaces.find((w) => w.id === 'lib').home)) === mineId, 'and the choice is in the backup');
  for (const width of [1240, 1100, 900, 390]) {
    await p.setViewportSize({ width, height: 844 });
    await p.evaluate(() => { VB.app.go('#/film'); });
    await p.waitForSelector('.match');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.match-act .btn, .match-score, .match-sets')].every((x) => { const r = x.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; })), `the list fits ${width} pixels`);
  }
  await p.close();
}

/* ---------- the radio call on film ---------- */
async function radio(b) {
  const start = async (kind) => {
    const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(`radio: ${e.message}`));
    await p.addInitScript(require('./voice.cjs'), kind);
    await p.goto(URL_ + '#/film');
    await p.waitForSelector('.match');
    return p;
  };
  const choose = async (p, what) => { await button(p, 'Radio call').click(); await p.locator('.menu button', { hasText: what }).click(); };
  const watch = (p, n) => p.evaluate((k) => { const m = VB.store.data.matches.get('sample-m1'); const l = VB.points.list(VB.touches.list(m, VB.store.ralliesOf(m.id), VB.store.attacksOf(m.id)), m.teamA).filter((r) => r.R.hits.length > 5); VB.watch([l[k]], 'One rally'); return { end: VB.points.ending(l[k].R).k, num: VB.points.ending(l[k].R).by.num, t: l[k].span }; }, n);
  const p = await start('local');
  const R = await watch(p, 1);
  await p.waitForFunction(() => { const v = document.querySelector('.watch video'); return v && !v.paused && v.readyState > 2; });
  eq(await p.evaluate(() => SAID.length), 0, 'nothing is called until a coach turns it on');
  eq(await button(p, 'Radio call').getAttribute('aria-pressed'), 'false', 'the button is off');
  await choose(p, 'Say it out loud');
  await choose(p, 'Show the words');
  eq(await button(p, 'Radio call').getAttribute('aria-pressed'), 'true', 'and shows when it is on');
  await p.evaluate(() => { SAID.length = 0; const x = [...VB.players].pop(); x.seek(x.clip.start); x.play(); });
  await p.waitForFunction(() => !document.querySelector('.watch .radio-line').hidden);
  const quieter = await p.waitForFunction(() => document.querySelector('.watch video').volume < 1).then(() => true);
  ok(quieter, 'the film is turned down while the voice speaks');
  await p.waitForFunction(() => { const end = [...VB.players].pop().radio.plan.find((x) => x.kind === 'end'); return end && SAID.some((x) => x.text === end.text); }, null, { timeout: 25000 });
  const said = await p.evaluate(() => ({ said: SAID.slice(), plan: [...VB.players].pop().radio.plan.map((x) => x.text) }));
  ok(said.said.every((x) => x.voice === 'Test voice' && !x.over), 'only the voice of this computer is used, one line at a time', said.said);
  ok(/ (to serve|again|back there)( for .+)?$/.test(said.said[0].text), 'it starts with who serves', said.said);
  ok(said.said.every((x) => said.plan.includes(x.text)) && said.said.length >= said.plan.length - 2, 'and says what was planned, in time', said);
  // Stopping the film stops the voice.
  await p.evaluate(() => { const x = [...VB.players].pop(); x.seek(x.clip.start); x.play(); });
  await p.waitForFunction((n) => SAID.length > n, await p.evaluate(() => SAID.length));
  await p.evaluate(() => [...VB.players].pop().video.pause());
  await p.waitForFunction(() => SAID[SAID.length - 1].cut && document.querySelector('.watch video').volume === 1);
  console.log('ok  stopping the film stops the voice');
  // How a name sounds.
  await choose(p, 'Voice and names');
  const who = await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); const x = VB.store.data.teams.get(m.teamA).roster.find((q) => q.num === '11'); return x.name; });
  ok(who, 'the sample has names');
  eq(await p.locator('.radio-dialog select option').allTextContents(), ['Test voice'], 'voices on the internet and in other languages are not offered');
  await p.locator('.radio-names input[aria-label^="How #11 "]').first().fill('Keem-ah');
  await p.locator('dialog.radio-dialog').getByRole('button', { name: 'Hear #11' }).first().click();
  await p.waitForFunction(() => SAID[SAID.length - 1].text === 'Keem-ah');
  await p.locator('dialog.radio-dialog').getByRole('button', { name: 'Done' }).click();
  ok(await p.evaluate(() => VB.call.onFilm(VB.store.data.matches.get('sample-m1'), VB.store.data.matches.get('sample-m1').videos[0].id).some((r) => r.lines.some((l) => /Keem-ah/.test(l.text)))), 'a name is said the way the coach wrote it');
  await p.reload();
  await p.waitForSelector('.match');
  eq(await p.evaluate(() => [VB.call.on(), VB.store.data.teams.get(VB.store.data.matches.get('sample-m1').teamA).roster.find((q) => q.num === '11').say]), [true, 'Keem-ah'], 'both are kept');
  await p.close();
  // Only voices on the internet: the names stay here, and the words still work.
  const q = await start('cloud');
  await watch(q, 1);
  await q.waitForFunction(() => { const v = document.querySelector('.watch video'); return v && v.readyState > 2; });
  await choose(q, 'Say it out loud');
  ok(/no English voice stored/.test(await q.locator('.toast').innerText()) && !(await q.evaluate(() => VB.call.on())), 'a voice on the internet is never used', '');
  await choose(q, 'Show the words');
  await q.evaluate(() => { const x = [...VB.players].pop(); x.seek(x.clip.start); x.play(); });
  await q.waitForFunction(() => !document.querySelector('.watch .radio-line').hidden);
  eq(await q.evaluate(() => SAID.length), 0, 'and the words show without one');
  await q.close();
}

/* ---------- the app's own radio voice, with a tiny model that hums in place of the real one ---------- */
async function voice(b) {
  const tiny = require('./tiny-voice.cjs');
  const sha = require('crypto').createHash('sha256').update(tiny).digest('hex');
  const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(`voice: ${e.message}`));
  await p.addInitScript(require('./voice.cjs'), 'cloud');
  const seen = [];
  let answer = 503;
  await p.route(/^https:/, (r) => { seen.push({ url: r.request().url(), body: r.request().postData() }); return answer === 200 ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: tiny }) : r.fulfill({ status: answer, headers: { 'access-control-allow-origin': '*' }, body: 'no' }); });
  const real = fs.readFileSync(path.join(__dirname, '../js/voice.js'), 'utf8');
  const small = real.replace(/size: \d+, sha: '[0-9a-f]+'/, `size: ${tiny.length}, sha: '${sha}'`);
  ok(small !== real, 'the test model takes the place of the real one', '');
  await p.route('**/js/voice.js', (r) => r.fulfill({ contentType: 'text/javascript', body: small }));
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  await p.evaluate(() => { // what is played, and when
    window.HEARD = [];
    const { start, stop } = AudioBufferSourceNode.prototype;
    const cut = new WeakMap(); // the end of a rally cuts in on the line before, which then fades within a tenth of a second
    AudioBufferSourceNode.prototype.stop = function (...a) { if (cut.has(this)) cut.get(this).on = false; return stop.apply(this, a); };
    AudioBufferSourceNode.prototype.start = function (at) { const now = performance.now() + Math.max(0, at - this.context.currentTime) * 1000; const secs = this.buffer.duration / this.playbackRate.value; const x = { secs, on: true, till: now + secs * 1000, over: HEARD.some((y) => y.on && now < y.till - 60) }; HEARD.push(x); cut.set(this, x); return start.call(this, at); };
  });
  const dialog = () => p.evaluate(() => { document.querySelectorAll('dialog').forEach((d) => d.remove()); VB.call.dialog(VB.store.data.matches.get('sample-m1')); });
  const box = p.locator('dialog.radio-dialog');
  await dialog();
  ok(!seen.length, 'nothing is fetched until a coach asks for it', seen);
  await box.getByRole('button', { name: /^Get the voice/ }).click();
  await box.getByRole('alert').waitFor();
  ok(/did not work/.test(await box.getByRole('alert').innerText()) && await box.getByRole('link').getAttribute('href') === seen[0].url, 'when the download fails there is a way to do it by hand', [await box.getByRole('alert').innerText(), await box.getByRole('link').getAttribute('href'), seen]);
  const choose = async (body) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), box.getByRole('button', { name: 'choose it here' }).click()]); await c.setFiles({ name: 'model_quantized.onnx', mimeType: 'application/octet-stream', buffer: body }); };
  await choose(Buffer.from('something else'));
  await p.waitForFunction(() => /not the right file/.test(document.querySelector('.radio-own [role=alert]').textContent));
  const broken = Buffer.from(tiny); broken[40] ^= 1;
  await choose(broken);
  await p.waitForFunction(() => /arrived damaged/.test(document.querySelector('.radio-own [role=alert]').textContent));
  ok(!(await p.evaluate(() => VB.voice.has())), 'a wrong or damaged file is not taken', '');
  answer = 200;
  await box.getByRole('button', { name: 'Try again' }).click();
  await box.getByRole('combobox', { name: 'Voice' }).waitFor();
  eq(await box.locator('select option').allTextContents(), ['Michael (man)', 'Onyx (man, deep)', 'Fenrir (man, lively)', 'Heart (woman)', 'Bella (woman)'], 'the app\'s own voices are there, the ones on the internet are not');
  ok(seen.every((x) => x.url === seen[0].url && !x.body), 'only the model was fetched, and nothing was sent', seen);
  await box.getByRole('button', { name: 'Hear it' }).click();
  await p.waitForFunction(() => HEARD.length === 2); // two sentences
  ok(await p.evaluate(() => HEARD.every((x) => x.secs > 0.3 && x.secs < 20 && !x.over) && !SAID.length), 'and it speaks by itself', '');
  await box.getByRole('button', { name: 'Hear #11' }).first().click();
  await p.waitForFunction(() => HEARD.length === 3);
  // The whole match ahead of time.
  await box.getByRole('button', { name: 'Make them all now' }).click();
  await p.waitForFunction(() => /^All \d+ lines are ready$/.test(document.querySelector('.radio-dialog .radio-set:last-of-type')?.parentNode.innerText.match(/All \d+ lines are ready/)?.[0] || ''), null, { timeout: 40000 });
  console.log('ok  every line of a match can be made ahead of time');
  eq(await p.evaluate(() => ['12–10, St. Ridge. K. Kim to serve', '8 all', 'Kim to Hart'].map((text) => VB.voice.pieces({ text, kind: 'serve' }))), [['12–10,', 'St. Ridge.', 'K. Kim to serve.'], ['8 all.'], ['Kim to Hart.']], 'a score, a team and a sentence are made once and used again');
  // More lines than fit in memory: each is made once, and then it stops.
  const many = await p.evaluate(async () => { const lines = Array.from({ length: 640 }, (_, i) => ({ text: `Number ${i}`, kind: 'pass' })); VB.voice.want('many', lines, 2); await new Promise((ok) => { const f = () => { if (VB.voice.progress(lines).done === 640) { VB.voice.heard.delete(f); ok(); } }; VB.voice.heard.add(f); }); await new Promise((f) => setTimeout(f, 300)); let more = 0; const n = () => more++; VB.voice.heard.add(n); await new Promise((f) => setTimeout(f, 700)); VB.voice.heard.delete(n); VB.voice.want('many', null); return more; });
  eq(many, 0, 'a long match is made once, not over and over');
  await box.getByRole('button', { name: 'Done' }).click();
  // On film: said by the voice, on time, one at a time, and the words stay away.
  await p.evaluate(() => { HEARD.length = 0; const m = VB.store.data.matches.get('sample-m1'); const l = VB.points.list(VB.touches.list(m, VB.store.ralliesOf(m.id), VB.store.attacksOf(m.id)), m.teamA).filter((r) => r.R.hits.length > 5); VB.watch([l[1], l[2]], 'Two rallies'); window.WORDS = 0; const w = document.querySelector('.watch .radio-line'); new MutationObserver(() => { if (!w.hidden) window.WORDS++; }).observe(w, { attributes: true, childList: true }); });
  await p.waitForFunction(() => { const v = document.querySelector('.watch video'); return v && !v.paused && v.readyState > 2 && v.volume < 1; });
  await p.waitForFunction(() => { const x = [...VB.players].pop(); const end = x.radio.plan.find((l) => l.kind === 'end'); return end && x.video.currentTime > end.at + 0.4; }, null, { timeout: 30000 });
  const did = await p.evaluate(() => ({ n: HEARD.length, over: HEARD.filter((x) => x.over).length, plan: [...VB.players].pop().radio.plan.length, words: WORDS, cloud: SAID.length }));
  ok(did.n >= did.plan - 3 && did.n > 2 && !did.over && !did.words && !did.cloud, 'a rally is called by the app\'s own voice, one line at a time', did);
  await p.evaluate(() => [...VB.players].pop().video.pause());
  // A line that is not made yet shows instead.
  await p.evaluate(() => { VB.voice.want = () => {}; const c = VB.store.kv.radio; VB.store.setKV('radio', { ...c, name: 'own:am_onyx' }); HEARD.length = 0; const x = [...VB.players].pop(); x.seek(x.clip.start); x.play(); });
  await p.waitForFunction(() => WORDS > 0);
  ok(await p.evaluate(() => !HEARD.length), 'a line that is not ready in time shows as words', '');
  // Kept, apart from the matches, and removed again.
  await p.reload();
  await p.waitForSelector('.match');
  await p.evaluate(() => VB.voice.opened);
  ok(await p.evaluate(() => VB.voice.has() && VB.call.cfg().name === 'own:am_onyx'), 'the voice is still there the next time', '');
  eq(await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort()), ['side-out-voice', 'side-out-volleyball'], 'and is kept apart from the matches, so no backup carries it');
  await dialog();
  await box.getByRole('button', { name: /^Remove the app/ }).click();
  await box.getByRole('button', { name: /^Get the voice/ }).waitFor();
  eq(await p.evaluate(() => [VB.voice.has(), VB.call.cfg().name]), [false, ''], 'it can be taken off the computer');
  await p.close();
}

/*
 * The pages that read every match: averages by position, adjusted for opponent, what wins sets, how they got beat, and who is alike.
 * On a made-up library where one team plays just like another.
 */
async function league(b) {
  const { make } = require('./library.cjs');
  const p = await open(b, '#/film');
  const NAMES = await p.evaluate(() => VB.conf.CONFERENCES.slice(0, 2).flatMap((c) => c.teams.slice(0, 8)));
  const { backup } = make({ teams: NAMES, matches: 34, seed: 4, twin: true, bestOf: 3 });
  await p.addScriptTag({ content: `window.LIB = ${JSON.stringify(backup)}` });
  await p.evaluate(async () => { await VB.store.restore(window.LIB); VB.app.setScope({ wsId: 'lib', teamId: 'lib-t0', matchIds: null }); });
  const go = async (hash) => { await p.evaluate((x) => { location.hash = x; }, hash); await p.waitForFunction((x) => location.hash === x && document.querySelector('main section, main .alikes, main .blank-state'), hash); };
  await p.evaluate(() => { const w = VB.watch; VB.watch = (rows, title) => { window.SEEN = rows; return w(rows, title); }; });
  const seen = (f) => p.evaluate(`(${f})(window.SEEN)`);
  const heads = (l) => l.evaluateAll((x) => x.map((e) => e.textContent.trim()));

  await go('#/averages');
  const worth = { kill: 1, error: -1, blocked: -1, dug: 0 };
  const eff = (l) => { const v = l.reduce((n, a) => n + worth[a.result], 0) / l.length; return (v < 0 ? '−' : '') + Math.abs(v).toFixed(3).replace(/^0/, ''); };
  const row = async (n) => heads(p.locator('.league-avg tbody tr').nth(n).locator('th, td'));
  eq([(await row(1)).slice(0, 3), (await row(2)).slice(0, 3)], [['Outsides', String(NAMES.length * 2), eff(backup.attacks.filter((a) => a.pos === 'OH'))], ['Middles', String(NAMES.length * 2), eff(backup.attacks.filter((a) => a.pos === 'MB'))]], 'the average at each position is worked out from every match');
  const pass = Object.values(backup.rallies).flatMap((x) => x.rallies.flatMap((r) => r.hits.filter((y) => y.skill === 'R'))).map((x) => ({ '#': 3, '+': 2, '-': 1 }[x.grade] || 0));
  eq((await heads(p.locator('main .kpi strong, main .kpi b')))[0], (pass.reduce((a, c) => a + c, 0) / pass.length).toFixed(2), 'with a pass average');
  await p.getByRole('combobox', { name: 'Conference' }).last().selectOption({ index: 1 });
  await p.waitForFunction(() => document.querySelector('.league-avg tbody tr:nth-child(2) td').textContent === '16');
  ok(/in the /.test(await p.locator('.lede').textContent()), 'a conference has averages of its own');
  await p.getByRole('radio', { name: 'Passing' }).or(p.getByRole('button', { name: 'Passing' })).first().click();
  await p.waitForFunction(() => /Passes/.test(document.querySelector('.league-vs thead').textContent));
  eq(await p.locator('.league-vs tbody tr').count(), 4, 'every passer of the team is held against their position');
  await p.locator('.league-vs tbody tr').nth(1).locator('.linkbtn').click();
  ok(await p.locator('dialog tbody tr').count() >= 1, 'a click on who they faced lists the opponents');
  await p.locator('dialog').getByRole('button', { name: 'Close' }).last().click();
  await p.locator('.league-vs tbody tr').nth(1).locator('th').click();
  await p.waitForSelector('dialog.watch');
  const n = +(await p.locator('.league-vs tbody tr').nth(1).locator('td').first().textContent());
  eq(await seen((l) => [l.length, new Set(l.map((x) => x.num)).size]), [n, 1], 'a click on a player plays every pass behind the number');
  await p.keyboard.press('Escape');

  // The same average under the numbers on the other pages, by the position of the player on view.
  await go('#/attackers/7');
  await p.waitForFunction(() => /^Outside average \./.test((document.querySelectorAll('.kpi-avg')[1] || {}).textContent || ''));
  eq((await heads(p.locator('.kpi-avg')))[1], `Outside average ${eff(backup.attacks.filter((a) => a.pos === 'OH'))}`, 'a hitter’s page says the average for the position');
  await p.locator('.filter-btn').click();
  await p.locator('.filter-panel .chip').first().click();
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => ![...document.querySelectorAll('.kpi-avg')].some((x) => x.textContent));
  console.log('ok  and leaves it out when only some swings are on view');
  await go('#/serve');
  await p.waitForFunction(() => /^All teams /.test((document.querySelector('.kpi-avg') || {}).textContent || ''));
  console.log('ok  serving and passing say the average of all teams');

  await go('#/wins');
  const first = await heads(p.locator('table.wins tbody tr').first().locator('th, td'));
  ok(first[0] === 'Hit for a better number' && parseInt(first[1], 10) > 80, 'hitting better goes with winning most of the time', first);
  const said = /Won (\d+) of (\d+)/.exec(first[first.length - 2]);
  await p.locator('table.wins tbody tr').first().locator('.linkbtn').first().click();
  await p.waitForSelector('dialog.watch');
  eq(await seen((l) => new Set(l.map((x) => `${x.m.id}|${x.set}`)).size), +said[2], 'and the sets behind a count can be watched');
  await p.keyboard.press('Escape');
  const bars = (await heads(p.locator('.rung-bar b'))).map((x) => parseInt(x, 10));
  ok(bars.length >= 3 && bars[bars.length - 1] > bars[0] + 30, 'the higher the hitting, the more sets won', bars);
  eq(await p.locator('.rung.here').count(), 1, 'with the team on view marked');

  await go('#/teamslike');
  eq(await p.locator('.alikes .alike-who b').first().textContent(), NAMES[1], 'the team that plays the same way comes first');
  await p.locator('.alikes .btn').first().click();
  ok(await p.locator('.alike-all tbody tr').count() >= 8, 'compared trait by trait');
  await p.getByRole('button', { name: `See how ${NAMES[1]} got beat` }).click();
  await p.waitForSelector('.lostsets li, .blank-state');
  eq(await p.evaluate(() => [location.hash, VB.app.team().id]), ['#/beaten', 'lib-t1'], 'and one click leads to how that team got beat');

  await p.evaluate(() => { VB.app.setScope({ teamId: 'lib-t0', matchIds: null }); VB.app.render(); });
  await p.waitForSelector('.lostsets li');
  const lost = await p.evaluate(() => { const t = 'lib-t0'; return VB.store.matchesOf('lib').filter((m) => m.teamA === t || m.teamB === t).flatMap((m) => VB.points.sets(VB.store.ralliesOf(m.id), 3).filter((s) => s.over && (m.teamA === t ? s.a < s.b : s.b < s.a)).map((s) => `${m.id}|${s.set}`)); });
  await p.waitForFunction((n) => new RegExp(`lost ${n} of \\d+ finished sets`).test((document.querySelector('.lede') || {}).textContent || ''), lost.length);
  console.log('ok  every lost set is counted');
  const card = p.locator('.lostsets li.lostset').first();
  const gone = parseInt(await card.locator('.btn').textContent(), 10);
  await card.locator('.btn').click();
  await p.waitForSelector('dialog.watch');
  ok(gone >= 15 && await seen((l) => l.length && l.every((x) => !x.won)) && await seen((l) => l.length) === gone, 'and the points lost in it play', gone);
  await p.keyboard.press('Escape');

  await p.evaluate(() => { location.hash = '#/playerslike/3'; }); // the address goes back to the plain one
  await p.waitForSelector('.alikes');
  ok(/^#?3/.test((await p.locator('.main-head h2').textContent()).trim()) && await p.locator('.alikes li').count() >= 3, 'players like the one asked for');
  await p.getByRole('button', { name: 'Serving' }).or(p.getByRole('radio', { name: 'Serving' })).first().click();
  await p.locator('.alikes .btn, .blank-line').first().waitFor();
  console.log('ok  by one part of the game');
  // A page over the sample, with too few matches, says so.
  await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.app.setScope({ wsId: m.wsId, teamId: m.teamA, matchIds: null }); });
  await go('#/teamslike');
  ok(/at least 6 teams/.test(await p.locator('.blank-state').innerText()), 'with too few teams it says what it needs');
  await go('#/averages');
  ok(await p.locator('.league-avg tbody tr').count() === 6, 'the sample has averages too');
  await p.close();
}

/*
 * The menu: seven groups, old addresses that still work, one home for the tells, and gray entries exactly where a page has nothing
 * on it.
 */
async function tabs(b) {
  const { make } = require('./library.cjs');
  const p = await open(b, '#/film');
  const go = async (to) => { await p.evaluate((h) => { location.hash = h; }, to); await p.waitForFunction(() => !document.querySelector('.reading')); await p.waitForTimeout(120); };
  const MENU = {
    Film: ['Matches', 'Find rallies', 'Reels'], Offense: ['Attackers', 'Tendencies', 'Setter'], 'Serve and defense': ['Serve and pass', 'Block and dig'],
    Team: ['Season', 'Rotations', 'Lineups', 'Why they win and lose', 'Timeouts'], Plan: ['Scouting report', 'Matchup', 'Passing formations', 'Playbook', 'Wristbands'],
    League: ['Averages', 'What wins sets', 'Similar teams and players'], Practice: ['Practice replay', 'Set tracker'],
  };
  const top = p.locator('.topbar nav a');
  eq(await top.allTextContents(), Object.keys(MENU), 'seven groups on the top line');
  const seen = {};
  const wrong = [];
  for (const group of Object.keys(MENU)) {
    await top.filter({ hasText: new RegExp(`^${group}$`) }).click();
    await p.waitForFunction((x) => document.querySelector('.topbar nav .on').textContent === x, group);
    seen[group] = await p.locator('.subbar a').allTextContents();
    for (const page of seen[group]) {
      await p.locator('.subbar a', { hasText: page }).click();
      await p.waitForFunction((x) => document.querySelector('.subbar .on').textContent === x, page);
      const [title, h1] = await p.evaluate(() => [document.title, document.querySelector('main h1').textContent]);
      if (title !== `${page} – Side Out` || !h1.endsWith(page)) wrong.push([page, title, h1]);
    }
  }
  eq(seen, MENU, 'with their pages');
  eq(wrong, [], 'and every page is headed by the name it has in the menu');

  const HREF = { 'Who gets it': '#/setter', 'Best option': '#/setter/best', 'Setting spot': '#/setter/spot', 'Speed and accuracy': '#/setter/speed' };
  await go('#/setter');
  eq(await p.locator('main .tabs a').evaluateAll((l) => Object.fromEntries(l.map((a) => [a.textContent, a.getAttribute('href')]))), HREF, 'four tabs on the Setter page');
  // Addresses a coach may have saved. Each opens the page the old one went into, with that part of it just below the slim bar.
  const at = () => p.evaluate(() => { const part = [...document.querySelectorAll('main [data-part]')].find((x) => { const { top } = x.getBoundingClientRect(); return top > 50 && top < 100; }); return [location.hash, document.querySelector('.subbar .on').textContent, (document.querySelector('main .tabs .on') || {}).textContent, (document.querySelector('main .picks .on') || {}).textContent || (part && part.dataset.part) || '']; });
  for (const [from, want] of [['#/tempo', ['#/setter/speed', 'Setter', 'Speed and accuracy', 'Speed']], ['#/setter/accuracy', ['#/setter/speed', 'Setter', 'Speed and accuracy', 'Accuracy']], ['#/setter/forecast', ['#/setter', 'Setter', 'Who gets it', 'forecast']],
    ['#/setter/middle', ['#/setter/best', 'Setter', 'Best option', 'middle']], ['#/story', ['#/story', 'Why they win and lose', 'One match', '']], ['#/beaten', ['#/beaten', 'Why they win and lose', 'Lost sets', '']], ['#/teamslike', ['#/teamslike', 'Similar teams and players', 'Teams', '']],
    ['#/playerslike/11', ['#/playerslike', 'Similar teams and players', 'Players', '']], ['#/stops/challenges', ['#/stops/challenges', 'Timeouts', 'Challenges', '']]]) {
    await go('#/film');
    await go(from);
    assert.deepEqual(await at(), want, from);
  }
  ok(true, 'old addresses open the page they went into, at the right part');
  await p.goBack();
  ok(await p.evaluate(() => location.hash === '#/film'), 'and Back does not get stuck on one');

  // The tells: on Tendencies and the scouting report, and linked to from the others.
  const home = [];
  for (const x of await p.evaluate(() => VB.pages.filter((id) => !['room', 'statcheck', 'practice'].includes(id)).concat('attackers/11', 'setter/best', 'defense/dig'))) {
    await go('#/' + x);
    if (await p.evaluate(() => [...document.querySelectorAll('main h2, main h3')].some((e) => e.textContent === 'Strongest tells'))) home.push(x);
  }
  eq(home.sort(), ['report', 'tendencies'], 'Strongest tells is on Tendencies and the scouting report only');
  await go('#/attackers/11');
  await p.getByRole('link', { name: 'Strongest tells' }).click();
  await p.waitForSelector('main.tendencies .tells');
  const tell = () => p.locator('main .tells .tell').evaluateAll((l) => l.map((e) => e.querySelector('.tell-n').textContent));
  eq([await p.getByLabel('Attacker').inputValue(), await tell()], ['11', await p.evaluate(() => VB.stats.attackerTells(VB.app.rows(), '11', '').filter((t) => t.z >= 1).slice(0, 6).map((t) => `${t.k} of ${t.n}`))], 'a hitter’s page leads to that hitter’s tells');
  // Changing the filter after a link stays where it is, and the link does not come back.
  await p.evaluate(() => scrollTo(0, 260));
  await p.getByLabel('Attacker').selectOption('2');
  eq(await p.evaluate(() => [location.hash, Math.round(scrollY), document.querySelector('main select[aria-label=Attacker]').value]), ['#/tendencies', 260, '2'], 'another hitter can be picked there, and the page stays put');
  await go('#/setter');
  await p.getByRole('link', { name: 'the setter’s strongest tells' }).click();
  await p.waitForSelector('main.tendencies .tells');
  const theirs = await p.evaluate(() => { const had = new Set(); return VB.stats.setterTells(VB.app.rows().filter((r) => r.type !== 'Dump'), VB.app.who).filter((t) => t.z >= 1.3 && !had.has(t.condId) && had.add(t.condId)).slice(0, 6).map((t) => `${t.k} of ${t.n}`); });
  ok(theirs.length > 1, 'the sample’s setter has tells', theirs);
  eq([await p.locator('.segmented[aria-label="Whose tells"] .on').textContent(), await tell()], ['Setter', theirs], 'and the Setter page to the setter’s');
  await p.locator('main .tells .tell').first().click();
  await p.waitForSelector('dialog.watch');
  eq(await p.locator('.cliplist li').count(), +theirs[0].split(' ')[0], 'with its clips');
  await p.keyboard.press('Escape');

  // Block and dig: nothing is on both tabs, and nothing went missing.
  const parts = async (to) => { await go(to); return p.locator('main h2').allTextContents(); };
  const [block, dig] = [await parts('#/defense'), await parts('#/defense/dig')];
  eq([block, dig], [['Blockers', 'Where block touches go', 'Block timing', 'Block shadow'], ['Where they dig', 'Where untouched kills land', 'Diggers', 'What gets through']], 'block and dig share the old page between them');

  /* Gray exactly where there is nothing: on the sample, on hand-tagged and quickly tagged film, on a library of many matches, and with no match at all. */
  const FILL = ['film', 'reels', 'playbook', 'cards', 'receive', 'practice', 'settracker', 'stops/challenges']; // filled in on the page itself
  const check = async (what) => {
    const off = [];
    const gray = [];
    for (const [id, to] of await p.evaluate(() => VB.pages.filter((x) => !['room', 'statcheck'].includes(x)).map((x) => [x, x]).concat([['setter/spot', 'setter/spot'], ['defense', 'defense/dig'], ['timeouts', 'stops']]))) {
      if (FILL.includes(to)) continue;
      await go('#/' + to);
      const [why, bare] = await p.evaluate((x) => { const m = document.querySelector('main'); const line = m.querySelector('.blank-line'); return [VB.ready.why(x), !!m.querySelector('.blank-state') || (!!line && !m.querySelector('table, svg.court, .kpis, .wp'))]; }, id);
      if (!!why !== bare && !(id === 'stops' && to === 'stops')) off.push([to, why, bare]);
      if (why) gray.push(id);
    }
    eq(off, [], `${what}: a page is gray when, and only when, it has nothing on it`);
    return gray;
  };
  eq(await check('the sample'), ['wins', 'teamslike', 'playerslike'], 'two matches are too few for three of them');
  await go('#/averages');
  const idle = p.locator('.subbar a.idle');
  eq(await idle.evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('aria-description')])), [['What wins sets', 'Needs 10 finished sets with every touch. There are 5.'], ['Similar teams and players', 'Needs 6 teams with 40 swings each. There are 2.']], 'with the reason');
  await idle.first().hover();
  await p.waitForSelector('.tip', { state: 'visible' });
  eq(await p.locator('.tip').textContent(), 'Needs 10 finished sets with every touch. There are 5.', 'shown under the pointer');
  await idle.first().focus();
  await p.keyboard.press('Enter');
  ok(/at least 10 finished sets/.test(await p.locator('.blank-state').innerText()), 'it still opens, and the page says what to do');
  // Swings tagged by hand only.
  await p.evaluate(async () => {
    const S = VB.store; const m = S.data.matches.get('sample-m1');
    await S.put('matches', { ...m, id: 'byhand', title: 'By hand', challenges: [], stops: [] });
    for (const a of S.attacksOf('sample-m1')) { const { rally, ...x } = a; await S.put('attacks', { ...x, id: 'h' + a.id, matchId: 'byhand' }); }
    VB.app.setScope({ teamId: m.teamA, matchIds: ['byhand'] }); VB.app.render();
  });
  const hand = await check('swings without rallies');
  ok(['serve', 'defense', 'rotations', 'oncourt', 'story', 'beaten', 'rallies', 'stops', 'setter/spot'].every((x) => hand.includes(x)) && !['attackers', 'tendencies', 'setter', 'season', 'report'].some((x) => hand.includes(x)), 'attack pages are lit, pages about rallies are not', hand);
  // Who served and who won, tagged with two keys a rally, with the line-ups.
  await p.evaluate(async () => {
    const S = VB.store; const m = S.data.matches.get('sample-m1'); const pack = JSON.parse(JSON.stringify(S.ralliesOf('sample-m1'))); const { videoId, fileIx } = S.attacksOf('sample-m1')[0];
    await S.put('matches', { ...m, id: 'twokeys', title: 'Two keys', challenges: [], stops: [] });
    pack.rallies.forEach((R) => { const l = R.hits[R.hits.length - 1]; const s = R.hits[0]; Object.assign(R, { quick: true, till: l.t, videoId, fileIx, hits: [{ ...s, num: null, at: null, to: null, mid: null, grade: '' }] }); });
    await S.saveRallies('twokeys', { ...pack, matchId: 'twokeys' });
    VB.app.setScope({ teamId: m.teamA, matchIds: ['twokeys'] }); VB.app.render();
  });
  const two = await check('film tagged with two keys a rally');
  ok(!['season', 'rotations', 'oncourt', 'story', 'rallies'].some((x) => two.includes(x)) && ['attackers', 'tendencies', 'setter', 'serve', 'defense', 'report'].every((x) => two.includes(x)), 'pages about points are lit, pages about touches are not', two);
  // A whole season, then the same coach with a new team and no match.
  const lib = make({ teams: ['Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir', 'Hazel', 'Juniper'], matches: 24, seed: 4, bestOf: 5 });
  await p.addScriptTag({ content: `window.LIB = ${JSON.stringify(lib.backup)}` });
  await p.evaluate(async () => { await VB.store.restore(window.LIB); VB.app.setScope({ wsId: 'lib', teamId: 'lib-t0', matchIds: null }); VB.app.render(); });
  eq((await check('a season of matches')).filter((x) => !['stops', 'timeouts', 'setter/spot'].includes(x)), [], 'with many matches the league pages light up');
  await p.evaluate(async () => { await VB.store.put('workspaces', { id: 'new', name: 'Juniors' }); VB.app.setScope({ wsId: 'new', teamId: null, matchIds: null }); location.hash = '#/film'; });
  await p.waitForFunction(() => /Juniors/.test(document.querySelector('.topbar .btn').textContent));
  eq(await p.locator('.topbar nav a.idle').evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('aria-description')])), ['Offense', 'Serve and defense', 'Team', 'Plan', 'League'].map((x) => [x, 'Add a match first']), 'a team without a match has Film and Practice, and the rest is gray');
  for (const x of await p.evaluate(() => VB.pages.filter((id) => id !== 'room' && id !== 'statcheck'))) await go('#/' + x);
  ok(true, 'and every page still opens');
  await p.setViewportSize({ width: 390, height: 800 });
  await p.evaluate(() => { VB.app.setScope({ wsId: 'lib', teamId: 'lib-t0', matchIds: null }); VB.app.render(); });
  for (const x of ['setter', 'setter/best', 'setter/speed', 'defense', 'defense/dig', 'beaten', 'playerslike', 'practice']) {
    await go('#/' + x);
    assert.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('nav .on')].every((e) => { const r = e.getBoundingClientRect(); return r.left > -20 && r.right < innerWidth + 20; })]), [true, true], x);
  }
  ok(true, 'the merged pages fit a phone, with the open tab in view');
  await p.close();
}

/*
 * The download helper: a small window on top that says which match is next, and puts each file in its match as it lands in the
 * folder. The browser's private folder stands in for the download folder.
 */
async function helper(b) {
  globalThis.VB = globalThis.VB || {};
  require('../sample/sample-data.js');
  const fixture = require('./fixture.cjs');
  const { server, url } = await serve();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Saved here', { create: true }); });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push('helper: ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push('helper: ' + m.text()));
  await p.goto(url);
  await p.waitForSelector('.match');
  const day = (text, n, d = '10/17/2026') => text.split('900001').join(n).replace('10/17/2026', d);
  // A second match with plays of its own: every player has another number.
  const turn = (_, a, c, d) => `${a}${c}${(+d + 3) % 10}`;
  const D = [fixture.dvw(VB, 'sample-m1', {}), fixture.dvw(VB, 'sample-m1', { shift: 40 }).replace(/^([*a])(\d)(\d)(?=[SREABDF])/gm, turn)];
  const X = [fixture.xml(VB, 'sample-m1', {}), fixture.xml(VB, 'sample-m1', { shift: 40 }).replace(/(Jersey<\/group><text>)(\d)(\d)/g, turn)];
  await p.evaluate((list) => { VB.views.importStats(list.map(([n, t]) => new File([t], n))); }, [['900012.dvw', day(D[0], '900012', '10/10/2026')], ['900013.dvw', day(D[1], '900013', '10/24/2026')]]);
  await p.locator('dialog').getByRole('button', { name: 'Add 2 matches' }).click();
  await p.waitForFunction(() => !document.querySelector('dialog') && document.querySelectorAll('.lacks').length === 2, null, { timeout: 30000 });
  const save = (name, text) => p.evaluate(async ([n, t]) => { const d = await window.showDirectoryPicker(); const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); }, [name, text]);
  await save('old notes.txt', 'x');
  await p.getByRole('button', { name: 'Find all missing' }).click();
  await p.getByRole('button', { name: 'Open the download helper' }).click();
  await p.getByRole('button', { name: 'Choose the folder' }).click();
  await p.waitForFunction(() => /Saved here/.test(document.querySelector('.helper-set').textContent));
  // The address of one page: its number is found, and one without it is turned down.
  const link = p.getByRole('textbox', { name: 'The address of one match’s page' });
  await link.fill('https://example.com/schedule');
  await p.getByRole('button', { name: 'Use it' }).click();
  await p.waitForFunction(() => /None of your match numbers/.test(document.querySelector('.helper-set .form-err').textContent));
  await link.fill('https://example.com/match/900012/files?of=900012');
  await p.getByRole('button', { name: 'Use it' }).click();
  await p.waitForFunction(() => /has a button that opens/.test(document.querySelector('.helper-set').textContent));
  eq(await p.evaluate(() => VB.store.kv.helperPage), 'https://example.com/match/{match}/files?of={match}', 'one address shows where every match’s page is, with the number in it twice');
  const [w] = await Promise.all([ctx.waitForEvent('page'), p.getByRole('button', { name: 'Open the small window' }).click()]);
  await w.waitForSelector('.helper-next h1');
  const text = () => w.locator('.helper-box').innerText();
  // Looked for by the clock: a window in the background is not always drawn.
  const says = (re) => w.waitForFunction((r) => new RegExp(r).test(document.body.innerText), re, { polling: 150, timeout: 10000 });
  ok(/0 of 2 done/.test(await text()) && /Oct 24, 2026, match 900013/.test(await text()) && /save the \.xml/.test(await text()), 'the window says which match is next and which file it needs', await text());
  await w.getByRole('button', { name: 'Skip' }).click();
  ok(/match 900012/.test(await text()), 'Skip goes on to the next');
  // A stand-in for the site, so nothing leaves this computer.
  await ctx.route('https://example.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Match page</title>' }));
  const had = ctx.pages().length;
  const [site] = await Promise.all([ctx.waitForEvent('page'), w.getByRole('button', { name: 'Open its page' }).click()]);
  await site.waitForURL('https://example.com/match/900012/files?of=900012');
  ok(ctx.pages().length === had + 1, 'and its page opens on a click');

  await w.getByRole('button', { name: 'Skip' }).click();
  ok(/match 900013/.test(await text()), 'and round again');
  eq(ctx.pages().length, had + 1, 'no page opens without a click');
  await w.getByRole('button', { name: 'Open its page' }).click();
  await site.waitForURL('https://example.com/match/900013/files?of=900013');
  eq(ctx.pages().length, had + 1, 'the next one opens in the same tab');

  // Saved in the browser: not the match it asked for, and with a name that says nothing. It goes in by itself.
  await save('download (3).xml', X[0]);
  await says('1 of 2 done[^]*In: ');
  eq(await p.evaluate(() => [...VB.store.data.matches.values()].filter((m) => m.source && !VB.files.missing(m).length).map((m) => m.date)), ['2026-10-10'], 'a file that lands in the folder goes into the match its plays are from');
  await p.waitForFunction(() => /^1/.test((document.querySelector('.hunt-sum strong') || {}).textContent || ''));
  console.log('ok  and Find all missing counts along');
  await save('broken.xml', '<file>');
  await says('Could not read broken\\.xml');
  // Not there: off the list, and back again.
  await w.getByRole('button', { name: 'They don’t have it' }).click();
  await says('That is all they have');
  await w.getByRole('button', { name: 'Undo' }).click();
  await says('match 900013');
  // The last one is dropped on the window. A match that is not here yet waits for the end.
  const drop = (name, t) => w.evaluate(([n, x]) => { const d = new DataTransfer(); d.items.add(new File([x], n)); document.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, [name, t]);
  await drop('new.dvw', day(fixture.dvw(VB, 'sample-m2', {}), '900020').replace(/\d\d\/\d\d\/2026/g, '11/20/2026'));
  await says('not in the app yet');
  await drop('last.xml', X[1]);
  await says('Every match has its files');
  console.log('ok  files dropped on the window go in too');
  await w.evaluate(() => { setTimeout(() => window.close()); });
  await p.waitForFunction(() => [...document.querySelectorAll('dialog')].some((x) => /^Import match/.test(x.textContent)), null, { timeout: 10000 });
  console.log('ok  and a match that was not here yet is offered when the window closes');
  await ctx.close();
  server.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const parts = { matches, board, teams, confs, rallies, slow, reports, reels, recruit, angles, approach, receive, receive3d, statcheck, several, files, beat, spot, next, folder, backup, best, pad, pad3d, cards, routes, blocks, goals, older, habits, deflect, stops, radio, voice, league, helper, tabs };
  const only = process.argv.slice(2);
  // One part can go wrong without hiding the others.
  const bad = [];
  for (const [name, part] of Object.entries(parts)) if (!only.length || only.includes(name)) await part(b).catch((e) => { bad.push(name); console.log(`FAIL ${name}: ${e.message.slice(0, 600)}`); });
  await b.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(bad, []);
  console.log('ok  no page errors');
})().catch((e) => { console.error(e.message); process.exit(1); });
