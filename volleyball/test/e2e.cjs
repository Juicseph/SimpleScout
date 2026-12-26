/*
 * Drives the real app in Chromium from file://, the way a coach opens it.
 *   node volleyball/test/e2e.cjs path/to/any-video.webm [screenshot-folder]
 * Needs Playwright. The video must be 60 seconds or longer.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const fixture = require('./fixture.cjs');

const [, , VIDEO, SHOTS] = process.argv;
const URL_ = 'file://' + path.join(__dirname, '../index.html');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sideout-'));
const errors = [];
const ok = (m) => console.log('ok  ' + m);

(async () => {
  let ctx = await chromium.launchPersistentContext(profile, { viewport: { width: 1280, height: 800 } });
  // Headless Chromium cannot show the native picker, so use the plain file input path.
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; Object.getPrototypeOf(window).showOpenFilePicker = undefined; });
  let p = ctx.pages()[0];
  const watch = (pg) => { pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errors.push(m.text())); };
  watch(p);
  const shot = (name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(250); };
  const time = () => p.evaluate(() => document.querySelector('.watch video, .room video').currentTime);

  /* Sample data, reports and clips */
  await p.goto(URL_);
  await p.waitForSelector('.match');
  assert.equal(await p.locator('.match').count(), 2);
  await go('#/tendencies');
  const row = p.locator('.cut', { hasText: 'Rotation' }).first().locator('tbody tr').first();
  const want = Number(await row.locator('td').first().textContent());
  await row.locator('th').click();
  await p.waitForSelector('.watch[open]');
  assert.equal(await p.locator('.cliplist li').count(), want);
  await p.waitForFunction(() => { const v = document.querySelector('.watch video'); return !v.paused && v.currentTime > 0.5; });
  const first = await p.evaluate(() => { const r = VB.app.rows().filter((x) => x.rot === 1).sort(VB.stats.order)[0]; return { t: r.a.t, src: r.m.videos[0].src }; });
  assert.ok((await p.evaluate(() => document.querySelector('.watch video').src)).endsWith(first.src));
  const t1 = await time();
  assert.ok(t1 >= first.t - 3.1 && t1 <= first.t + 1.7, `clip at ${t1}, contact at ${first.t}`);
  ok(`a rotation row plays its ${want} clips, starting at the right moment`);
  await p.waitForFunction(() => document.querySelectorAll('.cliplist li')[1].classList.contains('on'), null, { timeout: 15000 });
  ok('play through moves to the next clip by itself');
  await shot('watch');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.watch').count(), 0);

  // It opens on the coach's own team. The rest is about the other one.
  assert.equal(await p.evaluate(() => VB.app.team().name), 'Ridgeline');
  await p.evaluate(() => VB.app.setScope({ teamId: 'sample-copper', matchIds: null }));
  await go('#/attackers/7');
  await p.getByRole('button', { name: 'Every swing', exact: true }).click();
  await p.locator('.maps .route').nth(5).focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('.watch[open]');
  assert.equal(await p.locator('.cliplist li').count(), 1);
  await p.keyboard.press('Escape');
  await p.locator('.maps .hz-cell.clickable').first().click();
  assert.ok(await p.locator('.cliplist li').count() > 0);
  await p.keyboard.press('Escape');
  ok('routes and hit chart zones open their clips');

  /* Every number on screen agrees with a recount from the raw tags */
  const check = await p.evaluate(() => {
    const raw = VB.SAMPLE.attacks.filter((a) => a.num === '7' && a.team === 'B');
    const k = raw.filter((a) => a.result === 'kill').length;
    const e = raw.filter((a) => a.result === 'error' || a.result === 'blocked').length;
    return { eff: ((k - e) / raw.length).toFixed(3).replace(/^0/, ''), shown: document.querySelectorAll('.kpi strong')[1].textContent };
  });
  assert.equal(check.shown, check.eff);
  ok(`efficiency shown (${check.shown}) matches a recount`);

  /* The pages built from every touch, against a recount from the raw rallies */
  const count = await p.evaluate(() => {
    const id = VB.app.team().id;
    const out = { aces: 0, serves: 0, stuffed: 0, faced: 0, secs: [] };
    for (const m of VB.app.scopeMatches()) {
      const us = m.teamA === id ? 'A' : m.teamB === id ? 'B' : null;
      if (!us) continue;
      const { rallies } = VB.SAMPLE.rallies[m.id];
      for (const r of rallies) for (const x of r.hits) if (x.skill === 'S' && x.team === us) { out.serves++; if (x.grade === '#') out.aces++; }
      for (const a of VB.SAMPLE.attacks.filter((y) => y.matchId === m.id)) {
        if (a.team !== us) { out.faced++; if (a.result === 'blocked') out.stuffed++; }
        else if (a.type !== 'Dump') { const h = rallies[a.rally[0]].hits; const set = h[a.rally[1] - 1]; if (set && set.skill === 'E') out.secs.push([a.type, h[a.rally[1]].t - set.t]); }
      }
    }
    return out;
  });
  const lede = () => p.locator('.lede').first().textContent();
  const kpi = () => p.locator('.kpi strong').allTextContents();
  await go('#/setter/speed');
  assert.match(await lede(), new RegExp(`for ${count.secs.length} of `));
  const most = Object.entries(count.secs.reduce((o, [k, v]) => { (o[k] = o[k] || []).push(v); return o; }, {})).sort((x, y) => y[1].length - x[1].length)[0];
  const mean = most[1].reduce((x, y) => x + y, 0) / most[1].length;
  assert.ok(Math.abs(parseFloat((await kpi())[0]) - mean) < 0.006, `${(await kpi())[0]} against ${mean}`);
  await shot('tempo');
  await p.locator('.strip .spot').first().focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('.watch[open]');
  assert.equal(await p.locator('.cliplist li').count(), 1);
  await p.keyboard.press('Escape');
  ok(`set speed page: ${count.secs.length} sets, ${most[0]} averages ${mean.toFixed(2)} s, and each mark plays its clip`);

  await go('#/serve');
  assert.match(await lede(), new RegExp(`^${count.serves} serves`));
  assert.equal((await kpi())[0], String(count.aces));
  await shot('serve');
  await p.locator('.picks button', { hasText: 'Passing' }).click();
  assert.match(await lede(), /\d+ passes/);
  await shot('pass');
  await p.locator('.picks button', { hasText: 'Serving' }).click();
  await go('#/defense');
  assert.match(await lede(), new RegExp(` ${count.faced} attacks`));
  assert.equal((await kpi())[0], String(count.stuffed));
  await shot('defense');
  ok(`serve and pass, block and dig pages match a recount (${count.serves} serves, ${count.aces} aces, ${count.stuffed} stuffs of ${count.faced})`);

  /* Rotations, against a recount from the raw rallies */
  const rot = await p.evaluate(() => {
    const id = VB.app.team().id;
    const o = {};
    for (const m of VB.app.scopeMatches()) {
      const us = m.teamA === id ? 'A' : 'B';
      for (const r of VB.SAMPLE.rallies[m.id].rallies) {
        const q = (o[r['rot' + us]] = o[r['rot' + us]] || { rec: 0, so: 0, srv: 0, pts: 0 });
        if (r.serve === us) { q.srv++; if (r.won === us) q.pts++; } else { q.rec++; if (r.won === us) q.so++; }
      }
    }
    return o;
  });
  await go('#/rotations');
  for (const [i, n] of [1, 6, 5, 4, 3, 2].entries()) {
    const line = p.locator('.rots tbody tr').nth(i);
    assert.deepEqual(await line.locator('.rb-n').allTextContents(), [`${rot[n].so} of ${rot[n].rec}`, `${rot[n].pts} of ${rot[n].srv}`]);
  }
  await p.locator('.rots tbody .linkbtn', { hasText: 'Rotation 4' }).click();
  assert.match(await p.locator('.rot-one h2').textContent(), /Rotation 4/);
  await shot('rotations');
  await p.locator('.rots tbody tr').nth(3).locator('td.rb').first().click();
  await p.waitForSelector('.watch[open]');
  assert.equal(await p.locator('.cliplist li').count(), rot[4].rec);
  assert.match(await p.locator('.clipinfo').textContent(), /Receiving #/);
  await p.keyboard.press('Escape');
  ok(`rotation report matches a recount (rotation 4 won ${rot[4].so} of ${rot[4].rec} receiving) and plays whole rallies`);

  // Season: the dots and the table hold the same clips, and a player's name switches the charts to them.
  await go('#/season');
  assert.equal(await p.locator('.trend').count(), 8);
  const swung = +(await p.locator('.season').first().locator('tbody tr', { hasText: 'Hitting' }).first().locator('td').nth(1).locator('small').textContent());
  await p.locator('.trend-box', { hasText: 'Hitting' }).first().locator('.tr-dot').first().click();
  await p.waitForSelector('.watch[open]');
  assert.equal(await p.locator('.cliplist li').count(), swung);
  await p.keyboard.press('Escape');
  await shot('season');
  const someone = (await p.locator('.season').last().locator('.linkbtn').first().textContent()).trim();
  await p.locator('.season').last().locator('.linkbtn').first().click();
  assert.equal(await p.locator('.sec-head h2').first().textContent(), someone);
  assert.equal(await p.locator('.trend').count(), 7);
  ok(`season page: ${swung} swings behind the hitting dot, and ${someone} has their own charts`);

  /* First ball by who passed, on a hitter's page */
  const split = await p.evaluate(() => {
    const id = VB.app.team().id;
    const n = { own: 0, mate: 0, ownKills: 0 };
    for (const m of VB.app.scopeMatches()) {
      const us = m.teamA === id ? 'A' : 'B';
      for (const r of VB.SAMPLE.rallies[m.id].rallies) {
        const i = r.hits.findIndex((x) => x.skill === 'R');
        if (i < 0 || r.hits[i].team !== us) continue;
        const end = r.hits.findIndex((x, k) => k > i && (x.team !== us || x.skill === 'A'));
        const hit = r.hits[end];
        if (!hit || hit.team !== us || hit.num !== '7') continue;
        if (r.hits[i].num === '7') { n.own++; if (hit.grade === '#') n.ownKills++; } else n.mate++;
      }
    }
    return n;
  });
  await go('#/attackers/7');
  const first7 = p.locator('section', { hasText: 'When they pass the serve themselves' }).last();
  assert.deepEqual(await first7.locator('tbody tr td:nth-child(2)').allTextContents(), [String(split.own), String(split.mate)]);
  await first7.scrollIntoViewIfNeeded();
  await shot('first-ball');
  await first7.locator('.spot').first().focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('.watch[open]');
  assert.equal(await p.locator('.cliplist li').count(), 1);
  await p.keyboard.press('Escape');
  await p.locator('.filter-btn').click();
  await p.locator('.filter-panel .chip', { hasText: 'They passed' }).click();
  assert.match(await p.locator('.main-head .muted').textContent(), new RegExp(`^${split.own} of `));
  await p.keyboard.press('Escape');
  await p.locator('.filters > .linkbtn').click();
  ok(`first ball splits by who passed (#7: ${split.own} after passing it, ${split.mate} after a teammate), and each mark plays its clip`);

  /* Drawing on a paused clip: it stays, and the clip stops on it */
  await go('#/setter/speed');
  await p.locator('table tbody tr').first().click();
  await p.waitForSelector('.watch[open]');
  await p.waitForFunction(() => document.querySelector('.watch video').currentTime > 0);
  await p.waitForTimeout(700);
  await p.keyboard.press('d');
  await p.waitForSelector('.ink-bar');
  const pic = await p.locator('.watch .stage').boundingBox();
  await p.mouse.move(pic.x + pic.width * 0.3, pic.y + pic.height * 0.6);
  await p.mouse.down();
  await p.mouse.move(pic.x + pic.width * 0.6, pic.y + pic.height * 0.4, { steps: 8 });
  await p.mouse.up();
  await p.getByRole('button', { name: 'Done' }).click();
  await p.waitForTimeout(100);
  const drawn = () => p.evaluate(() => [...VB.store.data.matches.values()].flatMap((m) => m.ink || []));
  const [note] = await drawn();
  assert.ok(note && note.marks.length === 1, JSON.stringify(note));
  await shot('draw');
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(200);
  if (await p.evaluate(() => document.querySelector('.watch video').paused)) await p.keyboard.press(' ');
  await p.waitForFunction((t) => { const v = document.querySelector('.watch video'); return v.paused && Math.abs(v.currentTime - t) < 0.05 && document.querySelectorAll('.watch .ink .mk').length === 1; }, note.t, { timeout: 15000 });
  await p.waitForFunction(() => !document.querySelector('.watch video').paused, null, { timeout: 15000 });
  await p.keyboard.press('Escape');
  await p.reload();
  await p.waitForSelector('.page');
  assert.equal((await drawn()).length, 1);
  ok('a drawing on film is saved, and the clip stops on it and then plays on');

  /* A new team and match with the coach's own video */
  await p.locator('.topbar .btn').click();
  await p.locator('.menu button', { hasText: 'Add a team' }).click();
  await p.locator('.dialog input').fill('Northside 15U');
  await p.locator('.dialog-foot .primary').click();
  await p.locator('.blank-state .btn', { hasText: 'Add match' }).click();
  await p.locator('.menu button', { hasText: 'Tag film yourself' }).click();
  await p.locator('.dialog input').nth(1).fill('Lakeview');
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.filelist .btn').click()]);
  await chooser.setFiles(VIDEO);
  await p.waitForFunction(() => document.querySelector('.filelist span').textContent.includes('.'));
  await p.locator('.dialog-foot .primary').click();
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState >= 2);
  ok('own video loads into a new match');

  const key = async (...ks) => { for (const k of ks) { await p.keyboard.press(k); await p.waitForTimeout(25); } };
  const court = async (x, y) => {
    const q = await p.evaluate(([a, b]) => {
      const svg = document.querySelector('.trace'); const from = document.querySelector('.ctx-row:last-child .segmented:last-child .on').textContent;
      const s = VB.geo.toScreen(VB.geo.DIR[from.toLowerCase()], [a, b]); const box = svg.getBoundingClientRect();
      const c = [[-1.8, -9.2], [10.8, 10.7]].map((v) => VB.geo.toScreen(VB.geo.DIR[from.toLowerCase()], v));
      const [L, T] = [Math.min(c[0][0], c[1][0]), Math.min(c[0][1], c[1][1])]; const W = Math.abs(c[0][0] - c[1][0]);
      return [box.left + ((s[0] - L) / W) * box.width, box.top + ((s[1] - T) / W) * box.width];
    }, [x, y]);
    return q;
  };
  const click = async (x, y) => { const q = await court(x, y); await p.mouse.click(q[0], q[1]); await p.waitForTimeout(25); };
  const saved = () => p.evaluate(() => { const id = location.hash.split('/')[2]; return VB.store.attacksOf(id); });
  const live = () => p.evaluate(() => VB.store.data.matches.get(location.hash.split('/')[2]).ctx);

  await p.evaluate(() => { document.querySelector('.room video').currentTime = 12; });
  await p.waitForTimeout(200);
  await p.locator('.score-name').nth(1).click(); // Lakeview serves first
  await key('n', '3', '1', '2', 'o', 'g'); // 3 pass, #12 (new, so asks position), OH, Go
  await click(-0.4, -4); await click(1, -0.8);
  await shot('tagging');
  await click(1, 7);
  await key('l', 'k');
  let list = await saved();
  assert.equal(list.length, 1);
  const a = list[0];
  assert.deepEqual([a.t, a.team, a.pass, a.num, a.pos, a.type, a.shot, a.result, a.setter, a.from], [12, 'A', 3, '12', 'OH', 'Go', 'line', 'kill', 'B', 'near']);
  assert.ok(Math.hypot(a.path[0][0] + 0.4, a.path[0][1] + 4) < 0.1 && Math.hypot(a.land[0] - 1, a.land[1] - 7) < 0.1, JSON.stringify([a.path, a.land]));
  let c = await live();
  assert.deepEqual([c.a, c.b, c.serve, c.rotA, c.team], [1, 0, 'A', 6, 'B']);
  ok('one attack tagged with 9 keys and 3 clicks; score, serve and rotation moved on');

  // Far side attack, with the run drawn as one drag.
  await key('ArrowRight', 'ArrowRight', 'n', '1', '7', 'Enter', 'm', 's');
  const run = [[4, -3.3], [5.8, -2.9], [7.4, -2], [8.3, -0.8]];
  const pts = []; for (const q of run) pts.push(await court(...q));
  await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 8 }); await p.mouse.up();
  await click(8, 7);
  await key('l', 'd');
  list = await saved();
  assert.deepEqual([list[1].team, list[1].from, list[1].type, list[1].result], ['B', 'far', 'Slide', 'dug']);
  assert.ok(list[1].path.length >= 3 && Math.hypot(list[1].path[0][0] - 4, list[1].path[0][1] + 3.3) < 0.15 && Math.hypot(list[1].path.at(-1)[0] - 8.3, list[1].path.at(-1)[1] + 0.8) < 0.15, JSON.stringify(list[1].path));
  c = await live();
  assert.deepEqual([c.a, c.b, c.team], [1, 0, 'A']);
  ok('a dragged run from the far side is stored the right way round');

  await key('q', 'w'); c = await live();
  assert.deepEqual([c.a, c.b, c.serve, c.rotB], [2, 1, 'B', 6]);
  await key('n', '2', '1', '2', '4', 'Enter', 'c', 'b');
  assert.equal((await saved()).length, 3);
  await key('z');
  assert.equal((await saved()).length, 2);
  c = await live(); assert.deepEqual([c.a, c.b], [2, 1]);
  ok('points without an attack, skipping the trace, and undo');

  // Edit a saved tag, then fill a gap between two attacks.
  await p.locator('.room-table tbody tr').first().click();
  await p.locator('.chip', { hasText: 'Cross' }).click();
  assert.equal((await saved())[0].shot, 'cross');
  await key('Escape');
  await p.evaluate(() => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = 13; });
  await p.waitForTimeout(200);
  await key('n', '0');
  const mid = await p.evaluate(() => [...document.querySelectorAll('.score output')].map((x) => x.textContent));
  assert.deepEqual(mid, ['1', '0']);
  await key('Escape');
  c = await live(); assert.deepEqual([c.a, c.b], [2, 1]);
  ok('editing works, and a gap picks up the score from that moment');
  await shot('room-own');

  /* Reopen the browser: tags stay, video asks to be found */
  const hash = await p.evaluate(() => location.hash);
  await ctx.close();
  ctx = await chromium.launchPersistentContext(profile, { viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { Object.getPrototypeOf(window).showOpenFilePicker = undefined; delete window.showOpenFilePicker; });
  p = ctx.pages()[0]; watch(p);
  await p.goto(URL_ + hash);
  await p.waitForSelector('.cover:not([hidden])');
  assert.equal((await saved()).length, 2);
  await shot('relink');
  const [again] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.cover .btn').click()]);
  await again.setFiles(VIDEO);
  await p.waitForFunction(() => document.querySelector('.room video').readyState >= 2 && document.querySelector('.cover').hidden);
  ok('tags survive a restart and the video relinks');

  /* Backup, wipe, restore */
  const n = await p.evaluate(async () => {
    const json = JSON.stringify(VB.store.backup());
    const id = location.hash.split('/')[2];
    await VB.store.deleteMatch(id);
    const gone = VB.store.attacksOf(id).length;
    await VB.store.restore(JSON.parse(json));
    let bad = ''; try { await VB.store.restore({ hello: 1 }); } catch (e) { bad = e.message; }
    return [gone, VB.store.attacksOf(id).length, bad];
  });
  assert.deepEqual(n, [0, 2, 'That file is not a Side Out backup.']);
  ok('backup and restore');

  /* Changing the opponent on one match must not rename that team in other film */
  await p.evaluate(() => VB.app.setScope({ wsId: 'sample-ws', teamId: null, matchIds: null }));
  await go('#/film');
  await p.locator('.match', { hasText: 'Foothill' }).locator('.match-act button[aria-label^="More"]').click();
  await p.locator('.menu button', { hasText: 'Match details' }).click();
  await p.locator('.dialog input').nth(1).fill('Cedar Falls');
  await p.locator('.dialog-foot .primary').click();
  await p.waitForSelector('.dialog', { state: 'detached' });
  assert.deepEqual((await p.locator('.match h3').allTextContents()).sort(), ['Foothill vs Cedar Falls', 'Ridgeline vs Copper Valley']);
  assert.equal(await p.evaluate(() => VB.store.data.teams.get('sample-copper').name), 'Copper Valley');
  ok('changing an opponent touches only that match');

  /*
   * A match from stats files. The files are the sample match written out as .dvw and
   * .xml, on a clock 37 seconds away from the film, with a second setter for team B.
   */
  for (const f of ['const', 'geometry', 'rally', 'stats']) require(`../js/core/${f}.js`);
  require('../sample/sample-data.js');
  const { VB } = globalThis;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  const files = ['dvw', 'xml'].map((x) => { const f = path.join(dir, `2026-10-17_900001_MADE-UP.${x}`); fs.writeFileSync(f, fixture[x](VB, 'sample-m1', { shift: 37, sixTwo: true }), 'latin1'); return f; });
  const film = path.join(__dirname, '../sample/ridgeline-copper-valley.webm');
  const truth = fixture.plan(VB, 'sample-m1', { sixTwo: true }).attacks;
  const choose = async (loc, f) => { const [c2] = await Promise.all([p.waitForEvent('filechooser'), loc.click()]); await c2.setFiles(f); };
  await go('#/film');
  await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
  await choose(p.locator('.menu button', { hasText: 'Import stats files' }), files);
  await p.waitForSelector('.dialog .codes');
  assert.match(await p.locator('.dialog').textContent(), new RegExp(`${truth.length} attacks in 3 sets from the .dvw, with clip times from the .xml`));
  await choose(p.locator('.dialog .filelist .btn'), film);
  await p.waitForFunction(() => document.querySelector('.dialog .filelist span').textContent.includes('ridgeline'));
  await shot('import');
  await p.locator('.dialog-foot .primary').click();
  await p.waitForFunction(() => document.querySelector('.room video')?.readyState >= 2 && !document.querySelector('.linebar').hidden);
  assert.equal((await saved()).length, truth.length);
  assert.ok((await p.evaluate(() => VB.app.ws().id)) !== 'sample-ws');
  ok(`${truth.length} attacks import from a .dvw and .xml pair, outside the sample workspace`);

  // Move the film to the real contact, then move every tag to match.
  await p.locator('.room-table tbody tr').first().click();
  await p.evaluate((x) => { const v = document.querySelector('.room video'); v.pause(); v.currentTime = x; }, truth[0].t);
  await p.waitForTimeout(250);
  await p.locator('.linebar .btn', { hasText: 'Move all tags here' }).click();
  await p.waitForTimeout(150);
  list = await saved();
  assert.ok(list.every((x, i) => Math.abs(x.t - truth[i].t) < 0.05), `off by ${Math.max(...list.map((x, i) => Math.abs(x.t - truth[i].t)))}`);
  await shot('lineup');
  await p.locator('.linebar .btn', { hasText: 'It lines up' }).click();
  assert.equal(await p.locator('.linebar').isHidden(), true);
  await p.locator('.room-table tbody tr').nth(60).click();
  await p.waitForTimeout(250);
  const at60 = await p.evaluate(() => document.querySelector('.room video').currentTime);
  assert.ok(at60 >= truth[60].t - 4.1 && at60 <= truth[60].t + 1.7, `clip at ${at60}, contact at ${truth[60].t}`);
  ok('one move lines every tag up with the film, and clips play at the right moment');

  // First ball or transition, and who set, can both be corrected by key.
  const wasPhase = list[0].phase;
  await p.locator('.room-table tbody tr').first().click();
  await key('e', 't');
  assert.notEqual((await saved())[0].phase, wasPhase);
  await key('t', 's', '4');
  assert.deepEqual([(await saved())[0].phase, (await saved())[0].setterNo], [wasPhase, '4']);
  await key('Escape');
  const both = (l) => [...new Set(l.filter((x) => x.team === 'B' && x.setterNo).map((x) => x.setterNo + x.setter))].sort();
  assert.deepEqual(both(await saved()), ['16B', '3B']);
  await p.locator('.side-tabs button, .tabs button', { hasText: 'Rosters' }).first().click();
  assert.equal(await p.locator('.offense').nth(1).locator('.segmented .on').textContent(), '6-2');
  await p.locator('.side-tabs button, .tabs button', { hasText: 'Tag' }).first().click();
  ok('phase and setter keys work, and the 6-2 has both setters in the back row');

  // Trace a run onto an attack that came with only contact and landing.
  await p.locator('.room-table tbody tr').first().click();
  const hadContact = (await saved())[0].contact;
  const run2 = []; for (const q of [[hadContact[0] - 1, -5], [hadContact[0] - 0.5, -3], [hadContact[0], -1.6]]) run2.push(await court(...q));
  await p.mouse.move(...run2[0]); await p.mouse.down(); for (const q of run2.slice(1)) await p.mouse.move(...q, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(100);
  const traced = (await saved())[0];
  assert.ok(traced.path.length >= 3 && traced.contact === null && Math.hypot(traced.path.at(-1)[0] - hadContact[0], traced.path.at(-1)[1] - hadContact[1]) < 0.01, JSON.stringify(traced.path));
  ok('a run traced by hand joins the contact point from the file');
  await shot('traced');

  // The setter page can show one setter at a time.
  const room = await p.evaluate(() => location.hash);
  await p.evaluate(() => { const m = VB.store.data.matches.get(location.hash.split('/')[2]); VB.app.setScope({ matchIds: [m.id], teamId: m.teamB }); });
  await go('#/setter');
  assert.deepEqual((await p.locator('.cut, section, .page', { hasText: 'Setter by setter' }).last().locator('tbody th').allTextContents()).filter((x) => /^#(3|16)\b/.test(x)).length >= 2, true);
  const sets16 = truth.filter((x) => x.team === 'B' && x.setterNo === '16' && x.type !== 'Dump').length;
  // The forecast is offered only when it passed its own test on this film; either way the page says what was tried.
  const fc = await p.evaluate(() => { const id = VB.app.team().id; const T = VB.forecast.test(VB.app.rowsOf(id)); return { ok: T.ok, few: !!T.few, n: T.n }; });
  await p.waitForSelector('.forecast');
  const said = await p.locator('.forecast').textContent();
  assert.match(said, fc.few ? new RegExp(`Needs 80 sets.*has ${fc.n}\\.`) : fc.ok ? /How good is it\?/ : new RegExp(`No forecast here\\. Tried on ${fc.n} sets`));
  ok(`setter forecast ${fc.few ? 'asks for more film' : fc.ok ? 'is offered with its test' : 'says it found nothing'} (${fc.n} sets)`);
  await p.locator('.page-head select[aria-label*="etter"]').selectOption('16');
  await p.waitForTimeout(150);
  assert.match(await p.locator('.page').textContent(), new RegExp(`\\b${sets16} sets`));
  await shot('setter');
  ok(`the setter page narrows to one setter (${sets16} sets)`);

  // Importing the same match again warns first, and keeps traced runs.
  await go('#/film');
  await p.locator('.page-head .btn', { hasText: 'Add match' }).click();
  await choose(p.locator('.menu button', { hasText: 'Import stats files' }), files);
  await p.waitForFunction(() => document.querySelector('.dialog')?.textContent.includes('already here'));
  await p.locator('.dialog-foot .primary').click();
  await p.waitForSelector('.dialog .codes');
  await p.locator('.dialog-foot .primary').click();
  await p.waitForFunction((h) => location.hash === h && document.querySelector('.room video')?.readyState >= 2, room);
  list = await saved();
  assert.equal(list.length, truth.length);
  assert.deepEqual(list[0].path, traced.path);
  ok('importing the same match again replaces it and keeps traced runs');

  /* One page on Letter and A4 */
  await p.evaluate(() => VB.app.setScope({ wsId: 'sample-ws', teamId: null, matchIds: null }));
  await go('#/report');
  const onePage = async () => { for (const team of await p.locator('.team-pick').evaluateAll((o) => o.map((x) => x.title))) {
    await p.locator(`.team-pick[title="${team}"]`).click();
    for (const format of ['Letter', 'A4']) {
      const pdf = await p.pdf({ format, preferCSSPageSize: false, margin: { top: '.4in', bottom: '.4in', left: '.4in', right: '.4in' } });
      const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      assert.equal(pages, 1, `${team} on ${format}: ${pages} pages`);
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `report-${team}-${format}.pdf`), pdf);
    }
    await p.emulateMedia({ media: 'print' });
    const cut = await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight - s.clientHeight; });
    assert.ok(cut <= 0, `${team}: ${cut}px cut off`);
    await p.emulateMedia({ media: null });
  } };
  await onePage();
  await p.evaluate((id) => VB.app.setScope({ wsId: VB.store.data.matches.get(id).wsId, teamId: null, matchIds: [id] }), room.split('/')[2]);
  await go('#/film'); await go('#/report');
  await onePage();
  ok('every scouting report fits one page, Letter and A4');

  /* Taking the sample away leaves a match the coach made beside it */
  await p.evaluate(async () => {
    await VB.store.put('matches', { ...VB.store.data.matches.get('sample-m1'), id: 'mine', title: 'Kept match', videos: [] });
    VB.app.setScope({ wsId: 'sample-ws', teamId: null, matchIds: null });
  });
  await go('#/film');
  await p.locator('.topbar .btn').click();
  await p.locator('.menu button', { hasText: 'Remove sample data' }).click();
  await p.locator('.dialog-foot button').last().click();
  await p.waitForFunction(() => !['sample-m1', 'sample-m2'].some((id) => VB.store.data.matches.has(id)));
  assert.deepEqual(await p.evaluate(() => [VB.store.data.matches.has('sample-m2'), VB.store.data.matches.has('mine'), VB.store.data.teams.has('sample-ridgeline')]), [false, true, true]);
  ok('removing the sample keeps your own matches');

  assert.deepEqual(errors, []);
  ok('no errors in the console');
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message, errors); process.exit(1); });
