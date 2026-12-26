/*
 * Drives the film room in Chromium: charting every touch by hand, court lines, two swings side by side,
 * the matchup page, and the playbook.
 *   node volleyball/test/film.cjs            everything
 *   node volleyball/test/film.cjs matchup    one part: chart, quick, lines, floor, shade, scan, fly, compare, matchup, playbook or playbook3d
 * Needs Playwright. Uses the sample match's own film.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const URL_ = 'file://' + path.join(__dirname, '../index.html');
const errors = [];
const eq = (got, want, what) => { assert.deepEqual(got, want, what); console.log('ok  ' + what); };

async function open(b) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return p;
}

async function charting(b) {
  const p = await open(b);
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  await p.evaluate(async () => { const s = VB.store;
  const c = JSON.parse(JSON.stringify(s.data.matches.get('sample-m1')));
  const six = JSON.parse(JSON.stringify(s.ralliesOf('sample-m1').rallies[0].six)); Object.assign(c, { id: 'mine', title: 'Charted by hand', tagging: 'touches', liberos: { A: '8', B: '1' }, ctx: { ...VB.rally.freshCtx('end'), six, rotA: 1, rotB: 2, serve: 'B' } }); c.videos[0].id = 'mine-v';
  await s.put('matches', c);
  await s.saveSettings({ chartSpots: false }); location.hash = '#/room/mine'; });
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  await p.waitForTimeout(300);
  const seek = async (t) => { await p.evaluate((x) => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = x; }, t);
  await p.waitForTimeout(130); };
  const press = async (...k) => { for (const x of k) { await p.keyboard.press(x);
  await p.waitForTimeout(35); } };
  const R = () => p.evaluate(() => (VB.store.ralliesOf('mine') || { rallies: [] }).rallies.map((r) => `${r.a}-${r.b}${r.serve}${r.rotA}${r.rotB} ${r.hits.map((x) => x.skill + x.team + x.num + (x.q ?? '')).join(' ')} >${r.won}`));
  const ctx = () => p.evaluate(() => { const c = VB.store.data.matches.get('mine').ctx; return `${c.a}-${c.b}${c.serve}${c.rotA}${c.rotB} ${c.six.A[0]}/${c.six.B[0]}`; });
  // serve 5, pass 2 (perfect), set guessed, attack 11 go line, kill
  await seek(2.5);
  await press('n');
  await seek(3.8);
  await press('n', '2', 'Enter', '3');
  await seek(5);
  await press('n');
  await seek(5.8);
  await press('n', '1', '1', 'g', 'l', 'k');
  await p.waitForTimeout(100);
  eq(await R(), ['0-0B12 SB5 RA23 EA4 AA11 >A'], 'a rally by keys alone');
  eq(await ctx(), '1-0A62 11/5', 'side-out turns the line-up');
  eq(await p.evaluate(() => VB.store.attacksOf('mine').map((a) => [a.num, a.type, a.shot, a.result, a.pass, a.phase, a.setterNo])), [['11', 'Go', 'line', 'kill', 3, 'first', '4']], 'its attack is in the reports');
  await press('z');
  await p.waitForTimeout(100);
  eq(await ctx(), '0-0B12 4/5', 'undo takes the point back');
  eq(await p.evaluate(() => VB.store.attacksOf('mine').length), 0, 'and the attack');
  await press('e');
  await p.waitForTimeout(80);
  eq(await ctx(), '0-1B12 4/5', 'hitting error instead: point to the servers'); 
  // ace, skipping a rally in between at 8 to 12 s
  await seek(20);
  await press('n', 'k');
  await p.waitForTimeout(100);
  eq(await ctx(), '0-2B12 4/5', 'an ace');
  // go back and fill the missed rally: serve error
  await seek(10);
  await press('n');
  eq((await p.locator('.score output').allInnerTexts()).join('-'), '0-1', 'a rally filled in between starts from the one before it');
  await press('e');
  await p.waitForTimeout(100);
  await press('Escape');
  eq(await R(), ['0-0B12 SB5 RA23 EA4 AA11 >B', '0-1B12 SB5 >A', '1-1B12 SB5 >B'], 'the score after it moves up');
  eq(await ctx(), '1-2B12 4/5', 'and so does the live score');
  eq(await p.locator('.check').count(), 1, 'the wrong server is pointed out');
  // fix it: open the last rally, make A serve it
  await p.locator('tr[data-rally]').nth(2).click();
  await p.waitForTimeout(400);
  await p.locator('.touches button').first().click();
  await press('a');
  await p.waitForTimeout(80);
  eq((await R())[2].slice(0, 11), '1-1A12 SA4 ', 'server changed on a finished rally');
  await press('Escape');
  // sub
  await p.locator('.six.team-A .sixgrid button').nth(1).click();
  await p.locator('.menu button', { hasText: '#8' }).count().then((n) => eq(n, 0, 'the libero is not offered as a sub'));
  await p.keyboard.press('Escape');
  // playing through: N while the film runs, no stop when nothing is asked
  await seek(30);
  await p.evaluate(() => document.querySelector('.room video').play());
  await p.waitForTimeout(200);
  await press('n');
  await p.waitForTimeout(100);
  eq(await p.evaluate(() => document.querySelector('.room video').paused), false, 'the film keeps running when nothing is asked');
  await p.waitForTimeout(500);
  await press('n');
  await p.waitForTimeout(100);
  eq(await p.evaluate(() => document.querySelector('.room video').paused), true, 'and stops for a question');
  await press('8', '2');
  await p.waitForTimeout(150);
  eq(await p.evaluate(() => document.querySelector('.room video').paused), false, 'and goes on after the answer');
  await press('Escape');
  await p.waitForTimeout(100);
  eq((await R()).pop().slice(-4), 'null', 'an unfinished rally is kept'); 
  // attack list with charted attacks
  await p.locator('.tagmode button', { hasText: 'Attacks only' }).click();
  await p.locator('.room-table tbody tr').first().click();
  await p.waitForTimeout(500);
  await p.locator('.chip', { hasText: 'Slide' }).click();
  await p.waitForTimeout(80);
  eq((await p.evaluate(() => VB.store.ralliesOf('mine').rallies[0].hits[3].type)), 'Slide', 'a set type changed in the attack list reaches the rally');
  await p.locator('.field[aria-label="Result"] .chip', { hasText: 'Kill' }).click();
  eq(await p.evaluate(() => VB.store.attacksOf('mine')[0].result), 'error', 'its result is locked there');
  const c = await p.locator('.trace').boundingBox();
  await p.mouse.click(c.x + c.width * 0.3, c.y + c.height * 0.85);
  await p.waitForTimeout(60);
  await p.mouse.click(c.x + c.width * 0.3, c.y + c.height * 0.55);
  await p.waitForTimeout(80);
  eq(await p.evaluate(() => [VB.store.attacksOf('mine')[0].path.length, !!VB.store.ralliesOf('mine').rallies[0].hits[3].at]), [2, true], 'an approach traced on a charted attack is kept');
  await p.reload();
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  eq((await R()).length, 4, 'still there after a reload');
  await p.close();
}

/* Two keys a rally on a film nobody has tagged, then what the rest of the app makes of it. */
async function quick(b) {
  const p = await open(b);
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  await p.evaluate(async () => {
    const s = VB.store;
    const c = JSON.parse(JSON.stringify(s.data.matches.get('sample-m2')));
    Object.assign(c, { id: 'q', title: 'Tagged quickly', tagging: 'attacks', liberos: {}, lineup: [], ctx: { ...VB.rally.freshCtx('side') } });
    await s.put('matches', c);
    location.hash = '#/room/q';
  });
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  await p.locator('.tagmode button', { hasText: 'Quick' }).click();
  const seek = async (t) => { await p.evaluate((x) => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = x; }, t); await p.waitForFunction((x) => { const v = document.querySelector('.room video'); return !v.seeking && Math.abs(v.currentTime - x) < 0.05; }, t); await p.waitForTimeout(60); };
  const press = async (...k) => { for (const x of k) { await p.keyboard.press(x); await p.waitForTimeout(40); } };
  const R = () => p.evaluate(() => (VB.store.ralliesOf('q') || { rallies: [] }).rallies.map((r) => `${r.set}:${r.a}-${r.b}${r.serve}${r.rotA}${r.rotB}>${r.won}${r.quick ? 'q' : ''} ${r.hits.map((x) => x.skill + x.team).join('')}`));
  const ctx = () => p.evaluate(() => { const c = VB.store.data.matches.get('q').ctx; return `${c.a}-${c.b}${c.serve}${c.rotA}${c.rotB}`; });
  const status = () => p.locator('.room .status strong').first().innerText();
  const one = async (from, to, who) => { await seek(from); await press('n'); await seek(to); await press(who); };
  eq(await status(), 'Who serves first?', 'it asks who serves first');
  await press('w');
  await seek(4); await press('n');
  eq(await status(), 'Who won it?', 'one key at the serve');
  await seek(9); await press('q');
  await one(20, 26, 'q'); await one(36, 41, 'w'); await one(50, 58, 'q');
  eq(await R(), ['1:0-0B11>Aq SB', '1:1-0A61>Aq SA', '1:2-0A61>Bq SA', '1:2-1B66>Aq SB'], 'one key for who won: the score, serve and rotations follow');
  eq(await ctx(), '3-1A56', 'and the live score');
  await press('z');
  eq([(await R()).length, await status(), await ctx()], [4, 'Who won it?', '2-1B66'], 'undo goes back to an open rally');
  await press('q');
  // the end of a rally missed: the next serve is marked, then who won the one before
  await seek(70); await press('n');
  await seek(84); await press('n');
  eq(await status(), 'Who won the rally before that serve?', 'a second serve asks who won the one before');
  await press('w');
  eq([await status(), await p.evaluate(() => VB.store.ralliesOf('q').rallies[4].till)], ['Who won it?', 82], 'then the new rally is open already');
  await seek(90); await press('w');
  // the serve missed
  await seek(92); await press('q');
  eq((await R()).length, 6, 'a second press right after a point does nothing');
  await seek(110); await press('q');
  eq(await p.evaluate(() => { const r = VB.store.ralliesOf('q').rallies[6]; return [r.hits[0].t, r.hits[0].guess, r.till, r.won]; }), [102, true, 110, 'A'], 'a missed serve is guessed and marked as a guess');
  eq(await ctx(), '4-3A45', 'seven rallies in');
  eq(await p.locator('.room-table .check').count(), 0, 'no server is out of line');
  // correct an early one: everything after it follows
  await p.locator('tr[data-rally]').nth(1).click();
  await p.waitForTimeout(500);
  await press('w');
  eq(await R(), ['1:0-0B11>Aq SB', '1:1-0A61>Bq SA', '1:1-1B66>Bq SB', '1:1-2B66>Aq SB', '1:2-2A56>Bq SA', '1:2-3B55>Bq SB', '1:2-4B55>Aq SB'], 'a corrected winner moves the score, serve and rotations after it');
  eq(await ctx(), '3-4A45', 'and the live score');
  await press('q');
  eq((await R())[4], '1:3-1A56>Bq SA', 'and back');
  await press('w', 'Escape');
  await p.waitForFunction(() => Math.abs(document.querySelector('.room video').currentTime - 110) < 0.1);
  console.log('ok  closing it takes the film back to where the tagging was');
  await p.locator('tr[data-rally]').nth(6).click();
  await p.waitForTimeout(500);
  await seek(104.5); await press('t');
  eq(await p.evaluate(() => { const x = VB.store.ralliesOf('q').rallies[6].hits[0]; return [x.t, x.guess]; }), [104.5, undefined], 'a guessed serve is put right');
  await press('Escape');
  // the film goes on by itself
  await seek(120);
  await p.evaluate(() => document.querySelector('.room video').play());
  await p.waitForTimeout(250); await press('n'); await p.waitForTimeout(900); await press('q'); await p.waitForTimeout(150);
  eq([await p.evaluate(() => [document.querySelector('.room video').paused, VB.store.ralliesOf('q').rallies[7].hits[0].t > 120])], [[false, true]], 'the film never stops for a question');
  await p.evaluate(() => document.querySelector('.room video').pause());
  // one of them in full
  await p.locator('.tagmode button', { hasText: 'Every touch' }).click();
  await p.locator('tr[data-rally]').nth(2).click();
  await p.waitForTimeout(500);
  await p.evaluate(() => VB.store.saveSettings({ chartSpots: false }));
  await seek(37.2); await press('n', 'Enter', 'Enter', 'Enter');
  await seek(38.4); await press('n', 'Enter');
  await seek(39.2); await press('n', 'Enter', 'Enter', 'Enter');
  eq([(await R())[2], await p.evaluate(() => VB.store.attacksOf('q').length)], ['1:1-1B66>Bq SBRAEAAA', 0], 'touches can be added to a quick rally, and it still counts as won');
  await press('e');
  await p.waitForTimeout(100);
  await press('Escape', 'Escape');
  eq([(await R())[2], await p.evaluate(() => VB.store.attacksOf('q').map((a) => a.result))], ['1:1-1B66>B SBRAEAAA', ['error']], 'once it ends like any other, its attack is in the reports');
  // the pages
  const page = async (hash, sel) => { await p.evaluate((x) => { const m = VB.store.data.matches.get('q'); VB.app.setScope({ teamId: m.teamA, matchIds: ['q'] }); location.hash = x; VB.app.render(); }, hash); await p.waitForSelector(sel); await p.waitForTimeout(120); return p.locator('main').innerText(); };
  const film = await page('#/film', '.match');
  assert.match(film, /Tagged quickly[\s\S]*4–4\s+−1\.000\s+–/); // the set as it stands, and its one swing, an error
  const rot = await page('#/rotations', '.rots');
  assert.match(rot, /8 rallies, 4 won and 4 lost/);
  assert.match(rot, /How they ended is not tagged|Not tagged how/);
  assert.ok(!/#null|undefined|NaN/.test(rot), rot.match(/.{0,40}(#null|undefined|NaN).{0,40}/)?.[0]);
  console.log('ok  points by rotation');
  const found = await page('#/rallies', '.found');
  eq([await p.locator('.found tbody tr').count(), /#null|undefined|NaN/.test(found)], [8, false], 'every rally is in the finder');
  await p.locator('.found tbody tr').first().click();
  await p.waitForSelector('dialog.watch');
  await p.waitForTimeout(300);
  const clip = await p.locator('dialog.watch').innerText();
  assert.ok(!/#null|undefined|NaN/.test(clip), clip);
  eq(await p.locator('dialog.watch').getByRole('button', { name: /3D/ }).count(), 0, 'a rally without touches offers no 3D');
  await p.keyboard.press('Escape');
  for (const [hash, sel] of [['#/story', '.wp'], ['#/season', '.season, .trends'], ['#/serve', 'main h1'], ['#/defense', 'main h1'], ['#/oncourt', 'main h1'], ['#/matchup', 'main h1'], ['#/attackers', 'main h1']]) { const t = await page(hash, sel); assert.ok(!/#null|undefined|NaN/.test(t), hash + ' ' + t.match(/.{0,40}(#null|undefined|NaN).{0,40}/)?.[0]); }
  console.log('ok  the other pages read what there is');
  eq(await p.evaluate(() => { const m = VB.store.data.matches.get('q'); const k = VB.replay.pack(m); return [VB.replay.has(m), k.rallies.length, k.rallies[0].hits.length, VB.replay.at(m, 2)]; }), [true, 1, 4, 0], 'the 3D gets only the rally with its touches');
  // A match with nothing but quick rallies.
  await p.evaluate(async () => {
    const s = VB.store;
    const m = s.data.matches.get('q');
    const pack = JSON.parse(JSON.stringify(s.ralliesOf('q')));
    pack.rallies = pack.rallies.filter((r) => r.quick);
    await s.put('matches', { ...m, id: 'only' });
    await s.saveRallies('only', pack);
    VB.app.setScope({ teamId: m.teamA, matchIds: ['only'] });
    location.hash = '#/season';
    VB.app.render();
  });
  await p.waitForSelector('table.season');
  const year = await p.locator('main').innerText();
  assert.match(year, /side-out and points on serve only/);
  assert.ok(!/Every player|Whole team|undefined|NaN/.test(year), year);
  console.log('ok  the season page has side-out and points on serve, and says that is all');
  if (process.env.SHOTS) { for (const [n, hash, sel] of [['q-rot', '#/rotations', '.rots'], ['q-story', '#/story', '.wp'], ['q-found', '#/rallies', '.found'], ['q-film', '#/film', '.match']]) { await page(hash, sel); await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } await p.evaluate(() => { location.hash = '#/room/q'; }); await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1); await p.locator('.tagmode button', { hasText: 'Quick' }).click(); await p.locator('tr[data-rally]').nth(1).click(); await p.waitForTimeout(700); await p.screenshot({ path: `${process.env.SHOTS}/q-fix.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.screenshot({ path: `${process.env.SHOTS}/q-room.png` }); }
  await p.close();
}

/* The sample film was drawn with a known camera, and its court lines were computed from it: click those spots by hand. */
async function lines(b, id) {
  const p = await open(b);
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  const truth = await p.evaluate(async (x) => {
    const m = VB.store.data.matches.get(x);
    const { marks } = m.videos[0].court[0];
    delete m.videos[0].court;
    await VB.store.put('matches', m);
    location.hash = '#/room/' + x;
    const cam = VB.lens.camOf(m.camera);
    return [...VB.lens.SPOTS[cam], ...VB.lens.NET[cam]].map((q) => [q.label, marks[q.id] || null]);
  }, id);
  await p.waitForFunction(() => { const v = document.querySelector('.room video'); return v && v.readyState > 1; });
  await p.waitForTimeout(300);
  await p.locator('.playbar [aria-label^="Court lines"]').click();
  await p.locator('.floor-panel button', { hasText: 'Set up court lines' }).click();
  for (const [label, q] of truth) {
    assert.match(await p.locator('.floor-say strong').textContent(), new RegExp(label));
    if (!q) { await p.locator('.floor-bar button', { hasText: 'Not in the picture' }).click(); continue; }
    // Where the picture is once it stands still: on a busy computer the page is still settling here.
    let box = null;
    for (let was = ''; ; was = JSON.stringify(box)) { box = await p.locator('.floor-svg').boundingBox(); if (JSON.stringify(box) === was) break; await p.waitForTimeout(80); }
    await p.mouse.click(box.x + q[0] * box.width, box.y + q[1] * box.height);
  }
  await p.locator('.floor-bar button', { hasText: 'Done' }).click();
  const got = await p.evaluate(async (x) => {
    const m = VB.store.data.matches.get(x);
    const [c] = m.videos[0].court;
    const want = VB.SAMPLE.matches.find((y) => y.id === x).videos[0].court[0];
    const [F, G] = [c, want].map((y) => VB.lens.fit(y.marks, m.camera, y.netH, 768 / 432));
    const spots = m.camera === 'side' ? [[-7, 2], [0, 4], [7, 7]] : [[1, -7], [4.5, 0], [8, 6]];
    return Math.max(...spots.map((s) => { const f = F.toFloor(G.toPicture(s)); return Math.hypot(f[0] - s[0], f[1] - s[1]); }));
  }, id);
  assert.ok(got < 0.12, `off by ${got} m`);
  console.log(`ok  court lines clicked on ${id} put the floor within ${Math.ceil(got * 100)} cm`);

  // The arc has to be on the ball: compare with where the film draws its yellow ball, halfway through the sets.
  await p.evaluate(() => VB.store.saveSettings({ film: { lines: false, arc: true, speed: true, spots: false } }));
  const sets = await p.evaluate((x) => { const m = VB.store.data.matches.get(x); return VB.touches.list(m, VB.store.ralliesOf(x), VB.store.attacksOf(x)).filter((r) => r.kind === 'E' && r.next && r.next.kind === 'A').slice(2, 12).map((r) => [r.a.t, r.next.a.t]); }, id);
  const off = [];
  for (const [t0, t1] of sets) {
    await p.evaluate((t) => { document.querySelector('.room video').currentTime = t; }, t0 + (t1 - t0) * 0.5);
    await p.waitForTimeout(220);
    off.push(await p.evaluate(() => {
      const v = document.querySelector('.room video');
      const c = document.querySelector('.fl-ball');
      if (!c) return null;
      const k = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
      const g = k.getContext('2d');
      g.drawImage(v, 0, 0);
      const box = document.querySelector('.floor-svg').viewBox.baseVal;
      const [x, y] = [(+c.getAttribute('cx') / box.width) * k.width, (+c.getAttribute('cy') / box.height) * k.height];
      let d; try { d = g.getImageData(0, 0, k.width, k.height).data; } catch (e) { return 'blocked'; }
      let best = 999;
      for (let j = 0; j < k.height * 0.9; j++) for (let i = 0; i < k.width; i++) { const o = (j * k.width + i) * 4; if (d[o] > 215 && d[o + 1] > 195 && d[o + 2] < 110) best = Math.min(best, Math.hypot(i - x, j - y)); }
      return best;
    }));
  }
  const nums = off.filter((x) => typeof x === 'number').sort((a, c) => a - c);
  console.log(`    ball to arc, in pixels of a 432-line film: ${nums.map((x) => Math.round(x)).join(' ') || off.join(' ')}`);
  assert.equal(await p.locator('.floor-speed').isVisible(), true);

  // Serve speed has a switch of its own, and says what the Serve speed report says.
  await p.locator('.playbar [aria-label^="Court lines"]').click();
  const sw = (name) => p.locator('.floor-panel .switch', { hasText: name });
  await sw('Set speed').click();
  await sw('Serve speed').click();
  assert.deepEqual(await p.evaluate(() => { const f = VB.store.settings().film; return [f.speed, f.serve]; }), [false, true]);
  const want = await p.evaluate((x) => {
    const m = VB.store.data.matches.get(x);
    const rows = VB.pace.timed(VB.touches.serves(VB.touches.list(m, VB.store.ralliesOf(x), VB.store.attacksOf(x)))).filter((r) => r.mph);
    const r = rows[Math.floor(rows.length / 2)];
    const set = r.R.hits.findIndex((h, i) => h.skill === 'E' && r.R.hits[i + 1] && r.R.hits[i + 1].skill === 'A' && i < 4);
    return { t: r.a.t, sec: r.sec, set: set < 0 ? null : r.a.t + r.R.hits[set].t - r.hit.t, text: `${Math.round(r.mph)} mph · ${r.sec.toFixed(2)} s`, num: r.num };
  }, id);
  const card = async (t) => { await p.evaluate((x) => { document.querySelector('.room video').currentTime = x; }, t); await p.waitForTimeout(260); return (await p.locator('.floor-speed').isVisible()) ? p.locator('.floor-speed').innerText() : ''; };
  assert.equal(await card(want.t - 0.5), '', 'nothing before the serve');
  const says = await card(want.t + want.sec * 0.6);
  assert.ok(says.includes(want.text) && says.includes(`#${want.num}`) && says.includes('calculated'), `${says} is not ${want.text}`);
  assert.equal(await card(want.t + want.sec + 1.3), '', 'gone after the pass, with set speed off');
  if (want.set) {
    await sw('Set speed').click();
    assert.match(await card(want.set + 0.3), /hands to hitter/);
  }
  if (process.env.SHOTS) { await card(want.t + want.sec * 0.6); await p.screenshot({ path: `${process.env.SHOTS}/serve-${id}.png` }); }
  await p.keyboard.press('Escape');
  console.log(`ok  serve speed on film: ${want.text}, the same as the report`);
  await p.close();
}

async function compare(b) {
  const p = await open(b);
  await p.goto(URL_ + '#/attackers');
  await p.waitForSelector('.page h1');
  await p.evaluate(() => {
    const m = VB.store.data.matches.get('sample-m1');
    const rows = VB.stats.enrichAll(VB.store.attacksOf('sample-m1'), m, VB.store.settings().setTypes).filter((r) => r.a.num === '11' && r.a.team === 'A' && r.a.type === '4');
    VB.watch(rows, 'two swings');
  });
  await p.waitForFunction(() => document.querySelector('.watch video')?.readyState > 2);
  await p.locator('.watch .btn', { hasText: 'Compare' }).click();
  await p.waitForFunction(() => { const v = [...document.querySelectorAll('.compare video')]; return v.length === 2 && v.every((x) => !x.paused); });
  await p.waitForTimeout(700);
  const drift = await p.evaluate(() => new Promise((ok) => {
    const [x, y] = document.querySelectorAll('.compare video');
    const out = [];
    const go = () => { out.push(x.currentTime - y.currentTime); if (out.length < 40) requestAnimationFrame(go); else ok(Math.max(...out) - Math.min(...out)); };
    go();
  }));
  assert.ok(drift < 0.06, 'drift ' + drift);
  console.log('ok  two swings run together');
  await p.keyboard.press('c');
  await p.waitForTimeout(300);
  await p.locator('[aria-label="Right clip: contact is one frame later"]').click();
  await p.waitForTimeout(200);
  eq(await p.evaluate(() => VB.store.attacksOf('sample-m1').filter((a) => a.contactFix > 0).length), 1, 'a nudged contact is kept with its attack');
  await p.keyboard.press('Escape');
  eq([await p.locator('.compare').count(), await p.locator('.watch[open]').count()], [0, 1], 'closing it goes back to the clips');
  await p.close();
}

async function matchup(b) {
  const p = await open(b);
  await p.goto(URL_ + '#/matchup');
  await p.waitForSelector('.mu-starts');
  const say = () => p.locator('.mu-say').innerText();
  assert.match(await say(), /^Start with your setter in rotation 6\. #14 or #21/);
  eq(await p.locator('.mu-starts tbody tr').count(), 6, 'six starting rotations against theirs');
  await p.locator('[aria-label="Their starting rotation"]').selectOption('1'); // from 2 to 1, one later: so do we
  await p.waitForFunction(() => /rotation 5\./.test(document.querySelector('.mu-say').textContent));
  console.log('ok  if they start one later, so do we');
  await p.locator('.mu-starts .linkbtn', { hasText: 'Rotation 3' }).click();
  await p.waitForFunction(() => /starting in 3/.test(document.body.textContent));
  eq(await p.locator('.mu-turns').first().locator('tbody tr').count(), 6, 'who to serve in all six');
  await p.locator('.mu-line .linkbtn', { hasText: 'Change' }).first().click();
  await p.locator('dialog [data-z="1"]').fill('99');
  await p.locator('dialog .btn.primary').click();
  await p.waitForFunction(() => document.querySelector('.mu-line').textContent.includes('Typed in by you'));
  await p.reload();
  await p.waitForSelector('.mu-starts');
  eq((await p.locator('.mu-line').first().innerText()).includes('99'), true, 'a typed line-up is kept');
  await p.locator('.mu-link.clickable').first().click();
  await p.waitForSelector('.watch[open]');
  console.log('ok  a number on the page plays its clips');
  await p.keyboard.press('Escape');
  await p.locator('.btn', { hasText: 'Face it in 3D' }).first().click();
  const f = p.frameLocator('iframe');
  await f.locator('body.ready').waitFor({ timeout: 45000 });
  eq([await f.locator('[data-cam="eye"]').getAttribute('aria-pressed'), await f.locator('#eyes').isVisible()], ['true', true], 'their play in 3D starts from a defender\u2019s eyes');
  await p.close();
}

async function newPlay(p) {
  await p.goto(URL_ + '#/playbook');
  await p.waitForSelector('.page h1');
  await p.locator('.btn', { hasText: 'New play' }).first().click();
  await p.waitForSelector('.pb-row');
}
const played = (p) => p.evaluate(() => VB.store.kv.plays);

async function playbook(b) {
  const p = await open(b);
  await newPlay(p);
  const [a] = await played(p);
  eq([a.name, a.rot, a.runs.length, a.six[0]], ['Play 1', 1, 4, a.setter], 'a new play has a run for every hitter');
  const mean = await p.evaluate((q) => { const F = VB.app.rowsOf(q.teamId).filter((r) => r.type === q.runs[0].type); const t = new Map(); for (const m of VB.store.matchesOf(q.wsId)) for (const [k, v] of VB.touches.setTimes(VB.store.ralliesOf(m.id), VB.store.attacksOf(m.id))) t.set(k, v); const x = F.filter((r) => t.has(r.id)).map((r) => t.get(r.id)); return x.reduce((n, v) => n + v, 0) / x.length; }, a);
  assert.ok(Math.abs(mean - a.runs[0].sec) < 0.006, `${mean} against ${a.runs[0].sec}`);
  console.log(`ok  it starts at the team’s own set time, ${a.runs[0].sec} s`);

  /* Drag where the first hitter meets the ball, then nudge the pass by key. */
  const mark = p.locator(`.pb-court [data-part="at"][data-num="${a.runs[0].num}"]`);
  const box = await mark.locator('.pb-contact').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + 50, box.y - 4, { steps: 6 });
  await p.mouse.up();
  const [m] = await played(p);
  assert.ok(m.runs[0].at[0] > a.runs[0].at[0] + 0.6, JSON.stringify([a.runs[0].at, m.runs[0].at]));
  await p.locator('.pb-court [data-part="pass"]').focus();
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Shift+ArrowUp');
  const [k] = await played(p);
  eq(k.pass.map((v, i) => Math.round((v - a.pass[i]) * 10) / 10), [0.1, 0.5], 'a run moves by dragging, the pass by arrow keys');

  /* Another set, its speed, who gets the ball, and two runs into each other. */
  const row = (n) => p.locator('.pb-row').nth(n);
  const mb = a.runs.find((r) => r.type === '1').num;
  await p.locator(`[aria-label="Set for #${mb}"]`).selectOption('Slide');
  const right = a.runs.find((r) => r.type === '5').num;
  const slide = (await played(p))[0].runs.find((r) => r.num === mb);
  await p.locator(`[aria-label^="Set time to #${right},"]`).fill(String(Math.round(slide.sec * 20) / 20 + 0.1));
  await p.locator(`[aria-label^="Set time to #${right},"]`).dispatchEvent('change');
  assert.match(await p.locator('.pb-bump').textContent(), /would run into each other/);
  await p.locator(`[aria-label="Set for #${right}"]`).selectOption('');
  assert.equal(await p.locator('.pb-bump').isVisible(), false);
  await p.locator('.pb-row', { has: p.locator(`[aria-label="Set for #${mb}"]`) }).locator('button').click();
  const [z] = await played(p);
  eq([z.to, z.runs.length, z.runs.find((r) => r.num === mb).type], [mb, 3, 'Slide'], 'sets, speeds and who gets the ball are kept, and runs that collide are named');
  assert.equal(await row(0).count(), 1);

  /* Turning, a copy, a backup and back, and the shelf. */
  await p.locator('[aria-label="Rotation"] button', { hasText: '6' }).click();
  const [t] = await played(p);
  eq([t.rot, t.six[5], await p.evaluate((q) => VB.plays.valid(q), t)], [6, t.setter, true], 'the play turns to another rotation');
  await p.locator('.btn', { hasText: 'Make a copy' }).click();
  await p.waitForFunction(() => VB.store.kv.plays.length === 2);
  await p.evaluate(async () => { const s = JSON.parse(JSON.stringify(VB.store.backup())); s.plays.push({ id: 'broken' }); await VB.store.setKV('plays', []); await VB.store.restore(s); });
  await p.goto('about:blank');
  await p.goto(URL_ + '#/playbook');
  await p.waitForSelector('.pb-card');
  eq(await p.locator('.pb-card b').allTextContents(), ['Play 1', 'Play 1 copy'], 'plays survive a restart and a backup, and a broken one is left out');
  await p.close();
}

async function playbook3d(b) {
  const p = await open(b);
  await newPlay(p);
  const [a] = await played(p);
  await p.locator('.btn', { hasText: 'Watch in 3D' }).click();
  await p.waitForTimeout(400);
  const f = p.frames().find((x) => /rally3d/.test(x.url()));
  await f.waitForFunction(() => window.APP && APP.D && document.querySelector('#busy').hidden, null, { timeout: 50000 });
  await f.evaluate(() => document.querySelector('#play').classList.contains('on') && document.querySelector('#play').click());
  eq([await f.locator('#title').textContent(), await f.locator('#rec').textContent(), await f.locator('#sa').isVisible()], [`Play 1: ball to #${a.runs[0].num}`, 'A play drawn up by the coach, not video', false], 'the 3D view says it is a drawn play, with no score');
  eq(await f.evaluate(() => [...document.querySelectorAll('#rows .ds')].map((x) => x.textContent)), a.runs.map((r) => `Ball to #${r.num}`), 'every hitter can get the ball');
  // Everyone jumps on their own set time, at the spot that was drawn.
  const seen = await f.evaluate(() => { const D = APP.D; const E = D.ev.find((e) => e.skill === 'E').t; return D.rally.plan.runs.map((r) => { const q = D.actors.find((x) => x.id === 'A' + r.num); const w = q.at(E + r.sec, 'hand_r'); return { num: r.num, off: Math.hypot(w.x + 4.5 - r.at[0], -w.z - r.at[1]), up: q.at(E + r.sec, 'pelvis').y }; }); });
  assert.ok(seen.every((x) => x.off < 0.35 && x.up > 1.2), JSON.stringify(seen));
  console.log(`ok  all ${seen.length} hitters are in the air at their own time and spot`);
  await f.evaluate(() => document.querySelectorAll('#rows button')[1].click());
  await f.waitForFunction(() => APP.D.rally === APP.rallies[1] && document.querySelector('#busy').hidden, null, { timeout: 30000 });
  eq(await f.locator('#title').textContent(), `Play 1: ball to #${a.runs[1].num}`, 'the next option plays');
  await f.locator('button', { hasText: 'Close' }).last().click({ force: true }).catch(() => {});
  await p.close();
}

/* Marks that lie on the floor: made with the mouse, kept in court metres, still there after the film moves on. */
async function floor(b) {
  const p = await open(b);
  await p.goto(URL_ + '#/room/sample-m1');
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  await p.evaluate(() => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = 20; });
  await p.waitForTimeout(300);
  const at = (q) => p.evaluate((c) => {
    const m = VB.store.data.matches.get('sample-m1');
    const v = document.querySelector('.room video');
    const [x, y] = VB.lens.sheet(m, m.videos[0], v.currentTime, v.videoWidth / v.videoHeight).to(c);
    const r = document.querySelector('.room .ink').getBoundingClientRect();
    return [r.left + r.width / 2 + x * r.height, r.top + r.height / 2 + y * r.height];
  }, q);
  const drag = async (...pts) => { const [a, ...rest] = await Promise.all(pts.map(at)); await p.mouse.move(...a); await p.mouse.down(); for (const q of rest) await p.mouse.move(...q, { steps: 4 }); await p.mouse.up(); };
  await p.locator('[aria-label="Draw on the film"]').click();
  await p.locator('.ink-bar button', { hasText: 'Zone' }).click();
  await drag([1, -7], [4, -4]);
  await p.locator('.ink-bar button', { hasText: 'Player ring' }).click();
  const c = await at([4.5, 6]);
  await p.mouse.click(...c);
  await p.locator('.ink-bar button', { hasText: 'Path' }).click();
  await drag([8, 6], [6, 3], [7, 0.8]);
  await p.locator('.ink-bar .go').click();
  const marks = await p.evaluate(() => VB.store.data.matches.get('sample-m1').ink[0].marks);
  eq(marks.map((m) => m.k), ['zone', 'spot', 'run'], 'a zone, a player ring and a path are kept');
  const far = (a, z) => Math.hypot(a[0] - z[0], a[1] - z[1]);
  const [z, s, r] = marks.map((m) => m.p);
  assert.ok(far(z[0], [1, -7]) < 0.15 && far(z[1], [4, -4]) < 0.15 && far(s[0], [4.5, 6]) < 0.1 && far(r[r.length - 1], [7, 0.8]) < 0.1, JSON.stringify(marks));
  console.log('ok  they are where the mouse was, in metres on the floor');
  assert.ok(await p.locator('.room .ink .mk path').count() >= 6);
  // Played past, the film stops on it, then the floor marks stay a moment and fade.
  await p.evaluate(() => { VB.ink.HOLD = 0.4; const v = document.querySelector('.room video'); v.currentTime = 19.5; });
  await p.waitForTimeout(200);
  await p.locator('[aria-label^="Play or pause"]').click();
  await p.waitForFunction(() => { const v = document.querySelector('.room video'); return !v.paused && v.currentTime > 20.3; });
  const after = await p.evaluate(() => document.querySelectorAll('.room .ink .mk').length);
  await p.waitForFunction(() => document.querySelector('.room video').currentTime > 22.7);
  eq([after, await p.evaluate(() => document.querySelectorAll('.room .ink .mk').length)], [3, 0], 'the film stops on the drawing, plays on, and the marks fade');
  // Without court lines there is no floor to draw on: the app asks for them.
  await p.evaluate(async () => { const v = document.querySelector('.room video'); v.pause(); const m = VB.store.data.matches.get('sample-m1'); delete m.videos[0].court; await VB.store.put('matches', m); });
  await p.waitForTimeout(200);
  await p.locator('[aria-label="Draw on the film"]').click();
  await p.locator('.ink-bar button', { hasText: 'Zone' }).click();
  assert.match(await p.locator('.floor-say strong').textContent(), /^Click the/);
  console.log('ok  with no court lines yet, it asks for them first');
  await p.close();
}

/* From the paused film into 3D: the 3D court has to sit where the film's court is. */
async function fly(b, id, t) {
  const p = await open(b);
  await p.goto(URL_ + '#/room/' + id);
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  await p.evaluate((x) => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = x; }, t);
  await p.waitForTimeout(300);
  await p.locator('.playbar .three').click();
  await p.locator('.menu button', { hasText: 'Fly from the film' }).click();
  const f = await (await p.waitForSelector('.replay iframe')).contentFrame();
  await f.waitForFunction('window.READY', null, { timeout: 60000 });
  await f.waitForFunction(() => APP.shot() === 'free' && !APP.flight, null, { timeout: 30000 });
  const low = await f.evaluate(() => { const c = APP.cam.position; return [c.y, Math.hypot(c.x, c.z)]; });
  assert.ok(low[0] < 4 && low[1] < 12, 'the flight ends close to play: ' + low);
  const film = await p.evaluate((x) => { const m = VB.store.data.matches.get(x); const c = m.videos[0].court[0]; const S = [...VB.lens.SPOTS[VB.lens.camOf(m.camera)].map((s) => [s, 0]), ...VB.lens.NET[VB.lens.camOf(m.camera)].map((s) => [s, c.netH])]; return S.filter(([s]) => c.marks[s.id]).map(([s, up]) => ({ at: [...s.at, up], to: c.marks[s.id] })); }, id);
  const off = await f.evaluate(async (pts) => {
    APP.shot('film');
    APP.draw(APP.t);
    const cam = APP.cam;
    const v = cam.position.clone();
    const end = pts.every((q) => q.at[1] >= -9 && q.at[0] >= 0) && pts.some((q) => q.at[1] < 0);
    // team A may be on any side of this film: one of the quarter turns has to fit
    const turns = end ? [(x, y) => [x - 4.5, y], (x, y) => [4.5 - x, -y]] : [(x, y) => [y - 4.5, -x], (x, y) => [4.5 - y, x]];
    const asp = 768 / 432;
    return Math.min(...turns.map((turn) => Math.max(...pts.map((q) => { const [x, z] = turn(q.at[0], q.at[1]); v.set(x, q.at[2], z).project(cam); const k = Math.min(1, cam.aspect / asp); return Math.hypot((v.x * cam.aspect) / 2 / k - (q.to[0] - 0.5) * asp, -v.y / 2 / k - (q.to[1] - 0.5)); }))));
  }, film);
  assert.ok(off < 0.012, `off by ${off} of the picture`);
  console.log(`ok  ${id}: the 3D court sits on the film's court within ${(off * 100).toFixed(1)}% of the picture, then the camera lifts off`);
  await f.evaluate(() => { const s = document.querySelector('#oview input'); s.value = 40; });
  await p.waitForFunction(() => Math.abs(document.querySelector('.fly-film').style.opacity - 0.6) < 0.01);
  await f.locator('[data-cam="tv"]').click();
  await p.waitForFunction(() => +document.querySelector('.fly-film').style.opacity === 0);
  console.log('ok  the slider goes between film and 3D, and other cameras are 3D only');
  await p.close();
}

/* The block's shadow: clicks at spots worked out from the court lines have to come back as those spots. */
async function shade(b, id) {
  const side = id === 'sample-m2';
  const p = await open(b);
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  const pick = await p.evaluate((mid) => {
    const m = VB.store.data.matches.get(mid);
    const a = VB.store.attacksOf(mid).find((x) => x.result === 'dug' && x.land && x.land[1] > 2 && VB.geo.contactOf(x) && x.videoId === m.videos[0].id && x.t > 20);
    window.shadeOf = a;
    const r = VB.stats.enrichAll(VB.store.attacksOf(mid), m, VB.store.settings().setTypes).filter((x) => x.a.team === a.team && x.a.num === a.num);
    VB.shadow.film(r, { title: 'Test', from: r.find((x) => x.a === a) });
    return { from: a.from, c: VB.geo.contactOf(a) };
  }, id);
  await p.waitForFunction(() => { const v = document.querySelector('.shading video'); return v && v.readyState > 1 && !v.seeking && Math.abs(v.currentTime - shadeOf.t) < 0.1; });
  await p.waitForTimeout(200);
  const click = async (x, y, z = 0) => {
    const at = await p.evaluate(([q, h, mid]) => { const m = VB.store.data.matches.get(mid); const v = document.querySelector('.shading video'); const c = VB.lens.setAt(m.videos[0], v.currentTime) || m.courtAll; const F = VB.lens.fit(c.marks, m.camera, c.netH, v.videoWidth / v.videoHeight);
      const [a, b] = F.toPicture(VB.lens.fromAttack(shadeOf.from, q), h); const r = document.querySelector('.shading .floor-svg').getBoundingClientRect(); return [r.left + a * r.width, r.top + b * r.height]; }, [[x, y], z, id]);
    await p.mouse.click(...at);
    await p.waitForTimeout(60);
  };
  const got = () => p.evaluate(() => JSON.parse(JSON.stringify(shadeOf.shadow || null)));
  const bx = pick.c[0];
  const near = (a, z, d) => a.length === z.length && a.every((v, i) => Math.abs(v - z[i]) <= d);
  const hands = [[bx - 0.2, 2.6], [bx + 0.7, 2.55]].map(([x, z]) => [Math.max(0.4, Math.min(8.6, x)), z]);
  await click(bx, pick.c[1], 2.9);
  assert.ok(near((await got()).ball, [bx, Math.min(-0.1, pick.c[1]), 2.9], 0.12), JSON.stringify([await got(), pick]));
  for (const [x, z] of hands) { await click(x, 0.2, z); if (side) { assert.match(await p.locator('.marks-say').innerText(), /straight under that blocker/); await click(x, 0.5); } }
  const S = await got();
  assert.ok(S.hands.length === 2 && S.hands.every((k, i) => near(k, hands[i], 0.15)), JSON.stringify([S.hands, hands]));
  await p.keyboard.press('Enter');
  const dig = [[hands[0][0], 6], [bx < 4.5 ? 8.2 : 0.8, 4]];
  for (const q of dig) await click(...q);
  assert.ok((await got()).dig.every((q, i) => near(q, dig[i], 0.1)), JSON.stringify(await got()));
  console.log(`ok  ${id}: the ball, hands and feet come back in metres from ${side ? 'the side' : 'behind the end line'}`);
  const say = await p.locator('.marks-say').innerText();
  assert.match(say, /takes away \d+% of the floor a hard ball can reach\. 1 digger in the open, 1 digger in the shadow\./, say);
  eq(await p.locator('.shading .fl-dig.open, .shading .fl-dig.shadow').count(), 2, 'the film shows who stood in the shadow');
  assert.ok(await p.locator('.shading .fl-shade path').count() === 2);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/shade-${id}.png` });
  if (!side) {
    const was = (await got()).ball;
    await p.locator('[aria-label="Farther from the net"]').click();
    assert.ok((await got()).ball[1] < was[1] - 0.05, 'the ball moves off the net');
    await click(...dig[1]);
    eq((await got()).dig.length, 1, 'clicking a mark takes it away');
    await click(...dig[1]);
  }
  await p.locator('.shading [aria-label="Close"]').click();
  // On the film overlay it shows as the film passes.
  await p.evaluate(async (mid) => { await VB.store.saveSettings({ film: { block: true } }); location.hash = `#/room/${mid}/${shadeOf.id}`; }, id);
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState > 1);
  await p.evaluate(() => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = shadeOf.shadow.t + 0.1; });
  await p.waitForFunction(() => document.querySelectorAll('.room .fl-shade path').length === 2);
  await p.evaluate(() => { document.querySelector('.room video').currentTime = shadeOf.shadow.t + 1.5; });
  await p.waitForFunction(() => document.querySelectorAll('.room .fl-shade path').length === 0);
  console.log('ok  the shadow shows on the film as it plays past');
  // And on the Block and dig page of the other team.
  const team = await p.evaluate((mid) => { const m = VB.store.data.matches.get(mid); return shadeOf.team === 'A' ? m.teamB : m.teamA; }, id);
  const rows = await p.evaluate(async ([mid, t]) => { const main = document.createElement('div'); const m = VB.store.data.matches.get(mid); const r = VB.stats.enrichAll(VB.store.attacksOf(mid), m, VB.store.settings().setTypes).filter((x) => (x.a.team === 'A' ? m.teamA : m.teamB) !== t);
    const el = VB.views.blockShadow({ faced: r, team: VB.store.data.teams.get(t), play() {}, again() {} }); main.append(el); return [main.querySelectorAll('.shade-one').length, main.querySelector('.shade-table').innerText.includes('1')]; }, [id, team]);
  eq(rows, [1, true], 'the Block and dig page counts it');
  await p.close();
}

/* The score graphic of the sample film, read off the picture and held against the rallies the film was made from. */
async function scan(b) {
  const p = await open(b);
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  await p.evaluate(async () => {
    const m = JSON.parse(JSON.stringify(VB.store.data.matches.get('sample-m1')));
    await VB.store.put('matches', { id: 'cast', wsId: m.wsId, title: 'Broadcast', date: m.date, teamA: m.teamA, teamB: m.teamB, camera: 'end', bestOf: 3, videos: [{ id: 'cast-film', name: 'broadcast.webm' }] });
    const i = document.createElement('input'); i.type = 'file'; i.id = 'cast-file'; document.body.append(i);
  });
  await p.setInputFiles('#cast-file', path.join(__dirname, '../sample/ridgeline-copper-valley.webm'));
  await p.evaluate(async () => { const i = document.querySelector('#cast-file'); await VB.media.attach('cast-film', { file: i.files[0] }); i.remove(); VB.app.render(); });
  await p.locator('.match', { hasText: 'Broadcast' }).locator('[aria-label^="More for"]').click();
  await p.getByText('Read the scoreboard', { exact: true }).click();
  await p.waitForFunction(() => document.querySelector('.scanning video')?.readyState > 1);
  await p.evaluate(() => { document.querySelector('.scanning video').currentTime = 200; });
  await p.waitForTimeout(500);
  const drag = async ([x0, y0, x1, y1]) => {
    const r = await p.locator('.scan-over').boundingBox();
    await p.mouse.move(r.x + x0 * r.width, r.y + y0 * r.height); await p.mouse.down(); await p.mouse.move(r.x + x1 * r.width, r.y + y1 * r.height, { steps: 4 }); await p.mouse.up();
    await p.waitForTimeout(150);
  };
  assert.ok(await p.getByRole('button', { name: 'Read the whole film' }).isDisabled());
  await drag([0.155, 0.938, 0.186, 0.988]);
  await drag([0.3945, 0.938, 0.426, 0.988]);
  eq(await p.locator('.scan-now input').evaluateAll((l) => l.map((i) => i.value)), ['12', '11'], 'the app reads both boxes back at once');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/scan-box.png` });
  const began = Date.now();
  await p.getByRole('button', { name: 'Read the whole film' }).click();
  if (process.env.SHOTS) { await p.waitForTimeout(6000); await p.screenshot({ path: `${process.env.SHOTS}/scan-read.png` }); }
  await p.waitForSelector('.scan-setrow', { timeout: 200000 });
  console.log(`ok  read ${Math.round((Date.now() - began) / 1000)} s for 15 min of film`);
  eq(await p.locator('.scan-end b').allTextContents(), ['26–24', '15–25', '11–14'], 'the sets as the graphic shows them');
  // Set numbers no match has are not saved: the app says so and counts from 1.
  await p.evaluate(() => { const g = VB.scan.now.got; g.points.forEach((x) => { x.set--; }); g.strays = [{ t: 300, till: 320, a: 1, b: 1 }]; });
  await p.locator('.scan-setrow').first().locator('.scan-serve .segmented button').first().click();
  const save = p.getByRole('button', { name: /^Save \d+ rallies/ });
  eq([await save.isDisabled(), await p.getByText('has no set 0').count(), await p.getByRole('button', { name: '1–1 at 5:00' }).count()], [true, 1, 1], 'wrong set numbers stop the save, and what was left out is named');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/scan-odd.png` });
  await p.getByRole('button', { name: 'Number them from set 1' }).click();
  eq(await p.locator('.scan-end > span').allTextContents(), ['Set 1', 'Set 2', 'Set 3'], 'they can be numbered from set 1');
  await p.evaluate(() => { VB.scan.now.got.strays = []; });
  await p.getByRole('button', { name: /^Add the point for Copper Valley/ }).click(); // the film ends before the graphic shows it
  const first = await p.evaluate(() => { const t = VB.store.ralliesOf('sample-m1').rallies; return [1, 3].map((n) => t.find((r) => r.set === n).serve); });
  for (const [i, n] of [[0, 0], [2, 1]]) await p.locator('.scan-setrow').nth(i).locator('.scan-serve .segmented button').nth(first[n] === 'A' ? 0 : 1).click();
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/scan-check.png` });
  await p.getByRole('button', { name: /^Save \d+ rallies/ }).click();
  await p.waitForSelector('.room');
  const [read, truth] = await p.evaluate(() => { const of = (id) => VB.store.ralliesOf(id).rallies.map((r) => ({ k: `${r.set}: ${r.a}-${r.b} ${r.serve}>${r.won}`, t: r.hits[0].t, end: r.till || r.hits[r.hits.length - 1].t })); return [of('cast'), of('sample-m1')]; });
  eq(read.map((r) => r.k), truth.map((r) => r.k), `every one of ${truth.length} points, who served it and who won it`);
  const off = read.map((r, i) => r.end - truth[i].end).sort((a, z) => a - z);
  assert.ok(off[0] > -1 && off[off.length - 1] < 8, `ends off by ${off[0].toFixed(1)} to ${off[off.length - 1].toFixed(1)} s`);
  console.log(`ok  the rallies end ${off[0].toFixed(1)} to ${off[off.length - 1].toFixed(1)} s after the last touch`);
  if (process.env.SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.SHOTS}/scan-room.png` }); }
  // Nobody knows the rotations of these rallies. Every page has to cope.
  const odd = [];
  for (const page of (await p.evaluate(() => VB.pages)).filter((x) => x !== 'statcheck' && x !== 'room')) {
    await p.goto(URL_ + '#/' + page);
    await p.waitForTimeout(150);
    const text = await p.evaluate(() => document.querySelector('main').innerText);
    if (text.trim().length < 40 || /\b(null|undefined|NaN)\b/.test(text)) odd.push(page);
  }
  eq(odd, [], 'every page opens on it');
  await p.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const only = process.argv[2];
  const parts = { chart: [charting], quick: [quick], lines: [(x) => lines(x, 'sample-m1'), (x) => lines(x, 'sample-m2')], floor: [floor], shade: [(x) => shade(x, 'sample-m1'), (x) => shade(x, 'sample-m2')], scan: [scan], fly: [(x) => fly(x, 'sample-m1', 20), (x) => fly(x, 'sample-m2', 30)], compare: [compare], matchup: [matchup], playbook: [playbook], playbook3d: [playbook3d] };
  for (const [name, list] of Object.entries(parts)) if (!only || only === name) await Promise.all(list.map((f) => f(b)));
  await b.close();
  assert.deepEqual(errors, []);
  console.log('ok  no page errors');
})().catch((e) => { console.error(e); process.exit(1); });
