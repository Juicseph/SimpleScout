/*
 * Changes the filters of every page in Chromium, on a made-up library of 48 matches, and measures that what was clicked stays where it
 * was on the screen, keeps the keyboard, and that another page still starts at its top.
 *   node volleyball/test/stay.cjs            everything, on a desktop screen
 *   node volleyball/test/stay.cjs 0 3 390    the first of three shares of the pages, 390 pixels wide
 * Needs Playwright.
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { make } = require('./library.cjs');

const [lane, lanes, W] = [0, 1, 1300].map((d, i) => Number(process.argv[2 + i] || d));
const H = W < 500 ? 760 : 640;
const CONTROLS = 'main select, main .segmented button, main input[type=checkbox], main input[type=radio], main button[aria-pressed], main .chip';
const errors = [];

(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('file://' + path.join(__dirname, '../index.html') + '#/film');
  await p.waitForSelector('.match');
  const names = await p.evaluate(() => VB.conf.CONFERENCES.slice(0, 2).flatMap((c) => c.teams.slice(0, 8)));
  const { backup } = make({ teams: names, matches: 48, seed: 6, bestOf: 5 });
  await p.addScriptTag({ content: `window.LIB = ${JSON.stringify(backup)}` });
  await p.evaluate(async () => { await VB.store.restore(window.LIB); VB.app.setScope({ wsId: 'lib', teamId: 'lib-t0', matchIds: null }); VB.app.go('#/attackers'); });
  await p.evaluate((all) => {
    const wait = (ms) => new Promise((f) => setTimeout(f, ms));
    const list = () => [...document.querySelectorAll(all)].filter((e) => e.getClientRects().length && !e.closest('dialog'));
    const key = (e) => [e.tagName, e.getAttribute('aria-label') || '', (e.closest('[role=group]') || e).getAttribute('aria-label') || '', e.matches('select') ? '' : e.textContent.trim().replace(/\d+/g, '#')].join('|');
    const nth = (e) => list().filter((x) => key(x) === key(e)).indexOf(e);
    window.STAY = {
      // At most two of each group of buttons, and not the one already on.
      list() {
        const n = {};
        return list().filter((e) => { const g = [e.tagName, (e.closest('[role=group]') || e).getAttribute('aria-label')].join(); if (e.matches('button.on')) return false; n[g] = (n[g] || 0) + 1; return n[g] <= 2; }).map((e) => [key(e), nth(e)]);
      },
      async open(at) {
        VB.app.setScope({ teamId: 'lib-t0', matchIds: null, visit: null });
        if (location.hash === '#/' + at) VB.app.render(); else location.hash = '#/' + at;
        await wait(90);
        const more = document.querySelector('.filter-btn');
        if (more) more.click(); // the filters in the panel are measured too
      },
      async change([k, n]) {
        const find = () => list().filter((x) => key(x) === k)[n];
        const e = find();
        if (!e || e.disabled) return null;
        scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - innerHeight * 0.55));
        await wait(30);
        const was = { top: e.getBoundingClientRect().top, y: scrollY, hash: location.hash };
        e.focus({ preventScroll: true });
        if (e.matches('select')) {
          const other = [...e.options].find((o) => !o.disabled && o.value !== e.value);
          if (!other) return null;
          e.value = other.value;
          e.dispatchEvent(new Event('change', { bubbles: true }));
        } else e.click();
        await wait(170);
        const open = document.querySelectorAll('dialog[open]');
        if (open.length || location.hash !== was.hash) { open.forEach((d) => d.close()); return null; }
        document.querySelectorAll('.menu').forEach((x) => x.remove());
        const now = find();
        return { moved: now ? now.getBoundingClientRect().top - was.top : scrollY - was.y, there: !!now, kept: now === document.activeElement, scrolled: was.y > 0 };
      },
    };
  }, CONTROLS);

  const pages = (await p.evaluate(() => VB.pages.filter((x) => !['room', 'statcheck', 'practice', 'reels'].includes(x)))).filter((_, i) => i % lanes === lane);
  const jumped = [];
  const dropped = [];
  let n = 0;
  let below = 0;
  for (const page of pages) {
    const todo = [page];
    for (let i = 0; i < todo.length; i++) {
      await p.evaluate((x) => STAY.open(x), todo[i]);
      for (const t of await p.locator('main nav.tabs a').evaluateAll((o) => o.map((a) => a.getAttribute('href').slice(2)))) if (!todo.includes(t)) todo.push(t);
      for (const c of await p.evaluate(() => STAY.list())) {
        const r = await p.evaluate((x) => STAY.change(x), c);
        if (r) {
          n++;
          below += r.scrolled ? 1 : 0;
          if (Math.abs(r.moved) > 3) jumped.push(`${todo[i]} ${c[0]} by ${Math.round(r.moved)}`);
          if (r.there && !r.kept) dropped.push(`${todo[i]} ${c[0]}`);
        }
        await p.evaluate((x) => STAY.open(x), todo[i]);
      }
    }
  }
  assert.ok(below > (lanes > 1 ? 5 : 40), `enough of them were down the page: ${below} of ${n}`);
  assert.deepEqual(jumped, [], 'these moved');
  console.log(`ok  ${n} filters changed, ${below} of them down the page, and each stayed where it was`);
  assert.deepEqual(dropped, [], 'these lost the keyboard');
  console.log('ok  and the keyboard stays on them');

  // Another page, or another team from a link, starts at the top.
  await p.evaluate(() => STAY.open('setter'));
  await p.evaluate(() => scrollTo(0, 600));
  await p.evaluate(() => { location.hash = '#/serve'; });
  await p.waitForFunction(() => /Serve/.test(document.title));
  assert.equal(await p.evaluate(() => Math.round(scrollY)), 0);
  console.log('ok  another page starts at its top');
  await p.evaluate(() => scrollTo(0, 500));
  await p.locator('.topbar nav a', { hasText: 'Serve and defense' }).click();
  await p.evaluate(() => { VB.app.visit({ teamId: 'lib-t5', matchIds: null }); VB.app.render(); });
  assert.equal(await p.evaluate(() => Math.round(scrollY)), 0);
  console.log('ok  so does another team opened from a link');
  assert.deepEqual(errors, []);
  console.log('ok  no page errors');
  await b.close();
})().catch((e) => { console.error(e.message.slice(0, 3000)); process.exit(1); });
