/*
 * How the pages look and answer, in Chromium: the banner that folds into a slim bar, the Filter button and its tags, route maps as
 * bands, one job for each color, and everyone on one line on the Averages page.
 *   node volleyball/test/look.cjs            everything
 *   node volleyball/test/look.cjs slim       one part: slim, filter, bands, color, dots
 * Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { make } = require('./library.cjs');

const URL_ = 'file://' + path.join(__dirname, '../index.html');
const errors = [];
const eq = (got, want, what) => { assert.deepEqual(got, want, what); console.log('ok  ' + what); };
const ok = (is, what, got) => { assert.ok(is, `${what}: ${JSON.stringify(got)}`); console.log('ok  ' + what); };

async function open(b, hash, { width = 1300, height = 700, lib = null } = {}) {
  const p = await b.newPage({ viewport: { width, height } });
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(`${hash}: ${e.message}`));
  await p.goto(URL_ + '#/film');
  await p.waitForSelector('.match');
  if (lib) {
    const teams = await p.evaluate(() => VB.conf.CONFERENCES.slice(0, 2).flatMap((c) => c.teams.slice(0, 8)));
    const { backup } = make({ teams, matches: lib, seed: 4, bestOf: 3 });
    await p.addScriptTag({ content: `window.LIB = ${JSON.stringify(backup)}` });
    await p.evaluate(async () => { await VB.store.restore(window.LIB); VB.app.setScope({ wsId: 'lib', teamId: 'lib-t0', matchIds: null }); });
  } else await p.evaluate(() => { const m = VB.store.data.matches.get('sample-m1'); VB.app.setScope({ teamId: m.teamA, matchIds: [m.id] }); });
  await p.evaluate(() => { const w = VB.watch; VB.watch = (rows, title) => { window.SEEN = rows; return w(rows, title); }; });
  await go(p, hash);
  return p;
}
async function go(p, hash) {
  await p.evaluate((x) => { location.hash = x; }, hash);
  await p.waitForFunction((x) => location.hash === x && document.querySelector('main h1'), hash);
  await p.waitForTimeout(150);
}
const down = async (p, y) => { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(80); };
const slimmed = (p) => p.evaluate(() => !!document.querySelector('.page-head.slim'));

async function slim(b) {
  const p = await open(b, '#/attackers/11');
  const look = () => p.evaluate(() => { const c = document.querySelector('.page-head').getBoundingClientRect(); return { slim: !!document.querySelector('.page-head.slim'), below: Math.round(c.bottom), tall: Math.round(c.height), doc: document.documentElement.scrollHeight, maps: Math.round(document.querySelector('.maps').getBoundingClientRect().top + scrollY) }; });
  const top = await look();
  ok(!top.slim && top.below > 150, 'the banner is open at the top of a page', top);
  const seen = [];
  for (const y of [60, 120, 160, 200, 300, 900]) { await down(p, y); seen.push(await look()); }
  const last = seen[seen.length - 1];
  eq([last.slim, last.below], [true, 52], 'further down it is a bar of 52 pixels');
  ok(seen.every((s) => s.doc === top.doc && s.maps === top.maps && s.tall === top.tall), 'and nothing on the page moves when it folds', [top, ...seen]);
  const bar = await p.evaluate(() => [...document.querySelectorAll('.page-head.slim > *')].flatMap((e) => (e.matches('.head-text') ? [...e.children] : [e])).filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, r.top >= 0 && r.bottom <= 52 && r.left >= 0 && r.right <= innerWidth]; }));
  ok(bar.length >= 5 && bar.every((x) => x[1]), 'everything in the bar is whole and inside it', bar);

  // To another page of the group, and the open banner again.
  await p.locator('.slim-page').click();
  eq((await p.locator('.menu button').allTextContents()).slice(0, 3), ['Attackers', 'Tendencies', 'Setter'], 'its page button lists the pages of the group');
  await p.locator('.menu button', { hasText: 'Setter' }).click();
  await p.waitForFunction(() => location.hash.startsWith('#/setter') && scrollY === 0);
  eq(await slimmed(p), false, 'another page starts at its top with the banner open');
  await down(p, 700);
  eq((await p.locator('.slim-page').textContent()).trim(), 'Setter', 'and the bar names it');

  // A picker in the bar changes the page and leaves it where it was.
  await go(p, '#/serve');
  await down(p, 450);
  const pick = p.locator('.page-head select').last();
  const other = await pick.evaluate((s) => [...s.options].find((o) => o.value !== s.value).value);
  await pick.focus();
  await pick.selectOption(other);
  await p.waitForTimeout(200);
  eq(await p.evaluate(() => [scrollY, document.activeElement.tagName, !!document.querySelector('.page-head.slim')]), [450, 'SELECT', true], 'a picker in the bar changes the page without moving it, and keeps the keyboard');
  await p.locator('.slim-top').click();
  await p.waitForFunction(() => scrollY === 0 && !document.querySelector('.page-head.slim'));
  ok(await p.evaluate(() => !!document.activeElement.closest('.topbar, .team-row, .team-pick')), 'the arrow goes back to the top', await p.evaluate(() => document.activeElement.className));

  // What the keyboard moves to is not under the bar.
  await go(p, '#/attackers/11');
  await down(p, 900);
  const hidden = await p.evaluate(() => { const bad = []; const list = [...document.querySelectorAll('main :is(a, button, select):not(.page-head *)')].filter((e) => e.getClientRects().length && !e.closest('.sidelist, table')); for (const e of list.reverse()) { e.focus(); const r = e.getBoundingClientRect(); if (r.top < 50) bad.push([e.textContent, r.top]); } return [list.length > 10, bad]; });
  eq(hidden, [true, []], 'the bar never covers what the keyboard is on');

  await go(p, '#/film');
  await down(p, 600);
  eq(await p.locator('.slim-page').count(), 0, 'the match list has no banner and gets no bar');
  await p.close();

  // Every page with a banner, at two widths: the bar fits.
  for (const width of [390, 1000]) {
    const q = await open(b, '#/attackers', { width, height: 700, lib: 30 });
    const bad = [];
    let n = 0;
    for (const page of await q.evaluate(() => VB.pages.filter((x) => !['room', 'statcheck', 'practice'].includes(x)))) {
      await go(q, '#/' + page);
      await down(q, 500);
      const r = await q.evaluate(() => { const c = document.querySelector('.page-head.slim'); if (!c) return null; return [...c.querySelectorAll('button, select, h1, .head-logo')].filter((e) => e.getClientRects().length && getComputedStyle(e.closest('.head-text') || e).position !== 'absolute').map((e) => { const k = e.getBoundingClientRect(); return [e.className || e.tagName, Math.round(k.left), Math.round(k.right), Math.round(k.top), Math.round(k.bottom), k.width]; }).filter((k) => k[1] < 0 || k[2] > innerWidth || k[3] < 0 || k[4] > 52 || k[5] < 20); });
      if (r) { n++; if (r.length) bad.push([page, r]); }
    }
    ok(n >= 12 && !bad.length, `the bar fits ${width} pixels on ${n} pages`, bad);
    await q.close();
  }
}

async function filter(b) {
  const p = await open(b, '#/attackers/11');
  const chip = (line, i) => p.locator(`.filter-panel [aria-label="${line}"] .chip`).nth(i);
  const count = () => p.evaluate(() => +document.querySelector('.main-head .muted').textContent.match(/\d+/)[0]);
  eq([await p.locator('.filters select').count(), await p.locator('.filter-btn').count(), await p.locator('.filters > .chip').count()], [0, 1, 0], 'one Filter button and no dropdowns');
  const want = await p.evaluate(() => { const l = VB.app.rows().filter((r) => r.num === '11'); return { all: l.length, one: l.filter((r) => r.rot === 1).length, two: l.filter((r) => [1, 6].includes(r.rot)).length, kills: l.filter((r) => [1, 6].includes(r.rot) && r.result === 'kill').length }; });
  await p.locator('.filter-btn').click();
  eq((await chip('Rotation', 0).textContent()).trim(), `1${want.one}`, 'each choice says how many it leaves');
  await chip('Rotation', 0).click();
  eq(await count(), want.one, 'picking one filters the page');
  await chip('Rotation', 1).click();
  eq([await count(), await p.locator('.filter-panel').count()], [want.two, 1], 'the panel stays open, and two in one line mean either');
  await p.locator('.filter-panel [aria-label="Result"] .chip', { hasText: 'Kill' }).click();
  eq(await count(), want.kills, 'two lines mean both');
  ok(await p.evaluate(() => /Kill/.test(document.activeElement.textContent) && !!document.activeElement.closest('.filter-panel')), 'the keyboard stays on what was picked');
  await p.keyboard.press('Escape');
  eq(await p.evaluate(() => [document.querySelectorAll('.filter-panel').length, document.activeElement.className]), [0, 'btn filter-btn'], 'Escape closes it and goes back to the button');
  eq((await p.locator('.filters > .chip').allTextContents()).map((x) => x.trim()), ['Rotation 1', 'Rotation 6', 'Kill'], 'a tag for each filter that is on');
  await p.locator('.filters > .chip').nth(2).click();
  eq([await count(), await p.locator('.filters > .chip').count()], [want.two, 2], 'a click on a tag takes it out');

  // The same filters from the slim bar.
  await down(p, 600);
  eq((await p.locator('.slim-filter').getAttribute('aria-label')), 'Filter, 2 on', 'the slim bar says how many are on');
  await p.locator('.slim-filter').click();
  await chip('Rotation', 1).click();
  await p.waitForTimeout(150);
  eq([await p.evaluate(() => scrollY), await count(), await p.locator('.page-head > .filter-panel').count(), await p.locator('.slim-filter').getAttribute('aria-label')], [600, want.one, 1, 'Filter, 1 on'], 'filters picked there leave the page in place');
  await p.mouse.click(300, 600);
  eq(await p.locator('.filter-panel').count(), 0, 'a click beside it closes it');
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForFunction(() => !document.querySelector('.page-head.slim'));
  await p.locator('.filters > .linkbtn').click();
  eq([await count(), await p.locator('.filters > .chip').count()], [want.all, 0], 'Clear takes all of them out');

  await go(p, '#/rallies');
  const found = () => p.evaluate(() => +document.querySelector('.filter-foot span').textContent.match(/\d+/)[0]);
  await p.locator('.filter-btn').click();
  const line = p.locator('.filter-panel .filter-line', { hasText: 'Rotation' }).first();
  const n = await line.locator('.chip small').allTextContents();
  await line.locator('.chip').nth(0).click();
  const [one] = [await found()];
  await line.locator('.chip').nth(1).click();
  eq([one, await found()], [+n[0], +n[0] + +n[1]], 'Find rallies has the same button, and two rotations find either');
  await p.keyboard.press('Escape');
  await down(p, 400);
  ok(await p.locator('.slim-filter').isVisible(), 'in its slim bar too');
  await p.close();
}

async function bands(b) {
  const p = await open(b, '#/attackers/11');
  const want = await p.evaluate(() => { const m = VB.bands.bundle(VB.app.rows().filter((r) => r.num === '11')); return { bands: m.bands.map((x) => x.n), total: m.singles.length + m.misses.length + m.bands.reduce((n, x) => n + x.n, 0) }; });
  eq([await p.locator('.maps .band').count(), await p.locator('.maps .bd-kill').count() > 0], [want.bands.length, true], `the route map is ${want.bands.length} bands with kills inside`);
  const wide = await p.evaluate(() => [...document.querySelectorAll('.maps .band')].map((e) => e.getAttribute('aria-label')));
  ok(wide.every((x) => /^From .* toward zone \d/.test(x)), 'each band says what it is', wide);
  const played = [];
  for (let i = 0; i < want.bands.length; i++) {
    await p.locator('.maps .band').nth(i).focus();
    await p.keyboard.press('Enter');
    await p.waitForSelector('dialog.watch');
    played.push(await p.evaluate(() => window.SEEN.length));
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog.watch', { state: 'detached' });
  }
  eq(played.sort((x, y) => y - x), want.bands, 'a click on a band plays exactly its swings');
  await p.getByRole('button', { name: 'Every swing', exact: true }).click();
  eq([await p.locator('.maps .route').count(), await p.locator('.maps .band').count()], [want.total, 0], 'one click brings every single line back');
  await go(p, '#/setter');
  await go(p, '#/attackers/11');
  eq(await p.locator('.maps .band').count(), 0, 'and the choice is kept');
  await p.close();
}

async function color(b) {
  // In a red kit, so that a number in the team's color would look like "worse".
  const p = await open(b, '#/attackers/11');
  await p.evaluate(async () => { const t = VB.app.team(); await VB.store.put('teams', { ...t, colors: { main: '#c4122f', second: '#14284b' } }); VB.app.render(); });
  const tone = (sel) => p.evaluate((q) => { const at = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; }; return [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e); return { text: at(s.color), fill: at(s.fill === 'none' ? s.backgroundColor : s.fill), cls: String(e.closest('[class]').className.baseVal ?? e.closest('[class]').className) }; }); }, sel);
  const red = ([r, g, bl]) => r > 1.35 * g && r > 1.35 * bl;
  const band = await p.evaluate(() => VB.tone.team(VB.app.team().colors).band);
  ok(red([1, 3, 5].map((i) => parseInt(band.slice(i, i + 2), 16))), 'the team wears red', band);
  for (const page of ['#/attackers/11', '#/serve', '#/defense', '#/season', '#/rotations']) {
    await go(p, page);
    const bad = (await tone('main .kpi:not([class*="good"]):not([class*="bad"]) strong')).filter((x) => red(x.text));
    eq(bad, [], `no big number is red without meaning worse on ${page.slice(2)}`);
  }
  await go(p, '#/attackers/11');
  const cells = await tone('.maps .hz-cell');
  ok(cells.length >= 6 && !cells.some((x) => red(x.fill)), 'the busiest zones are navy, not red', cells);
  await p.close();
}

async function dots(b) {
  const p = await open(b, '#/averages', { lib: 34 });
  await p.waitForSelector('.dots-box');
  const want = await p.evaluate(() => { const g = VB.library.league(); return VB.league.POS.map((pos) => { const l = VB.league.ranked(g.people, 'hit', pos, 25); return [l.length, l.filter((q) => q.p.teamId === 'lib-t0').map((q) => [q.p.num, q.place])]; }).filter((x) => x[1].length && x[0] >= 6); });
  const lines = await p.evaluate(() => [...document.querySelectorAll('.dots-line')].map((l) => [l.querySelectorAll('.dt').length + l.querySelectorAll('.dt-mine').length, [...l.querySelectorAll('.dots-say span, .dots-say b')].length]));
  eq(lines.map((x) => x[0]), want.map((x) => x[0]), 'every player with enough swings is one dot on the line of their position');
  const right = await p.evaluate(() => { const l = document.querySelector('.dots-line'); return [...l.querySelectorAll('.dt-mine')].map((e) => [e.textContent, +e.querySelector('circle').getAttribute('cx')]).sort((a, c) => c[1] - a[1]).map((x) => x[0]); });
  eq(right, want[0][1].slice().sort((a, c) => a[1] - c[1]).map((x) => x[0]), 'the better player of the team stands further right');
  const table = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.league-vs tbody tr')].slice(1).map((r) => [r.querySelector('.num, th').textContent.match(/\d+/)[0], r.lastElementChild.textContent])));
  for (const [n, mine] of want) for (const [num, place] of mine) assert.match(table[num], new RegExp(`^${place}(st|nd|rd|th) of ${n}$`));
  console.log('ok  and the table has the same places');

  const num = want[0][1][0][0];
  await p.locator('.dt-mine', { hasText: num }).first().focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('dialog.watch');
  eq(await p.evaluate(() => [...new Set(window.SEEN.map((r) => r.num))]), [num], 'a click on a dot plays that player');
  await p.keyboard.press('Escape');
  await p.waitForSelector('dialog.watch', { state: 'detached' });
  // One of the others: the nearest dot answers.
  const first = p.locator('.dots-line').first().locator('.dt').last();
  await first.scrollIntoViewIfNeeded();
  const box = await first.boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const tip = await p.locator('.tip').textContent();
  ok(/^#\d+.*on \d+ swings, \d+(st|nd|rd|th) of \d+ outsides/.test(tip), 'any other dot says who it is and where they stand', tip);
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForSelector('dialog.watch');
  const [who, team] = await p.evaluate(() => [window.SEEN[0].num, new Set(window.SEEN.map((r) => r.num)).size]);
  eq([tip.startsWith(`#${who} `), team], [true, 1], 'and plays their clips');
  await p.keyboard.press('Escape');
  await p.waitForSelector('dialog.watch', { state: 'detached' });

  // Lower is better for what a serve allows, so the axis turns round.
  await p.locator('.segmented button', { hasText: 'Serving' }).click();
  await p.waitForFunction(() => /serves in/.test(document.querySelector('.dots-box').textContent));
  const ticks = (await p.locator('.dt-tick').allTextContents()).map(Number);
  ok(ticks.every((v, i) => !i || v < ticks[i - 1]), 'better is always to the right', ticks);
  await p.close();
  const q = await open(b, '#/averages', { lib: 1 });
  await q.waitForSelector('.league-vs');
  ok(await q.evaluate(() => !document.querySelector('.dots-box') && !/Place/.test(document.querySelector('.league-vs').textContent) && /It takes 6 players at a position/.test(document.querySelector('main').textContent)), 'with too few players it says what it needs');
  await q.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const parts = { slim, filter, bands, color, dots };
  const only = process.argv.slice(2).filter((x) => parts[x]);
  for (const x of only.length ? only : Object.keys(parts)) { console.log(`\n${x}`); await parts[x](b); }
  await b.close();
  assert.deepEqual(errors, [], 'no errors on any page');
  console.log('\nNo errors on any page.');
})().catch((e) => { console.error(e); process.exit(1); });
