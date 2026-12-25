import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
for (const f of ['rally', 'board']) require(`../js/core/${f}.js`);
const B = globalThis.VB.board;

// Digits as dots, blown up and softened, so no typeface is needed.
const DOTS = ['01110 11011 11011 11011 11011 11011 01110', '00110 01110 11110 00110 00110 00110 00110', '01110 11011 00011 00110 01100 11000 11111', '01110 11011 00011 00110 00011 11011 01110', '00110 01110 11110 10110 11111 00110 00110',
  '11111 11000 11110 00011 00011 11011 01110', '01110 11000 11110 11011 11011 11011 01110', '11111 00011 00110 00110 01100 01100 01100', '01110 11011 11011 01110 11011 11011 01110', '01110 11011 11011 11011 01111 00011 01110'].map((d) => d.split(' '));
const dice = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
function picture(text, { w = 90, h = 44, size = 3.6, gap = 0.9, at = null, ink = [255, 255, 255], panel = [18, 48, 94], lean = 0, rand = null } = {}) {
  const wide = text.length * 5 + (text.length - 1) * gap;
  const x0 = (at == null ? w / 2 : at) - (wide * size) / 2;
  const y0 = h / 2 - 3.5 * size;
  const on = (x, y) => { const v = (y - y0) / size; const u = (x - x0 + lean * (y - h / 2)) / size; const k = Math.floor(u / (5 + gap)); const c = u - k * (5 + gap); return v >= 0 && v < 7 && k >= 0 && k < text.length && c >= 0 && c < 5 && DOTS[+text[k]][Math.floor(v)][Math.floor(c)] === '1'; };
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (const dx of [0.2, 0.5, 0.8]) for (const dy of [0.2, 0.5, 0.8]) a += on(x + dx, y + dy) / 9;
    const n = rand ? (rand() - 0.5) * 24 : 0;
    for (let c = 0; c < 3; c++) rgba[(y * w + x) * 4 + c] = panel[c] + (ink[c] - panel[c]) * a + n;
    rgba[(y * w + x) * 4 + 3] = 255;
  }
  return { w, h, rgba };
}
const book = Array.from({ length: 10 }, (_, d) => { const [q] = B.digits(picture(String(d), { w: 60, size: 4.4 })).list; return { d, g: q.g, r: q.r }; });
const reads = (p) => { const c = B.costs(B.digits(p), book, 0.1); return c ? c.indexOf(Math.min(...c)) : null; };

test('scoreboard: digits are read in any colors, leaning or touching', () => {
  for (let n = 0; n < 40; n++) assert.equal(reads(picture(String(n))), n);
  for (const n of [7, 10, 14, 23, 25, 38]) {
    assert.equal(reads(picture(String(n), { ink: [17, 17, 17], panel: [244, 196, 25] })), n, `${n} dark on yellow`);
    assert.equal(reads(picture(String(n), { lean: 0.2 })), n, `${n} leaning`);
    assert.equal(reads(picture(String(n), { gap: 0, size: 4 })), n, `${n} touching`);
    assert.equal(reads(picture(String(n), { rand: dice(n + 5) })), n, `${n} with noise`);
  }
  const film = picture('', { rand: dice(3) });
  assert.equal(B.digits(film).list.length, 0, 'an empty panel has no digits');
});

// A match with a graphic: when each point was made, and what a look at time t shows. The graphic goes away now and then.
function match(sets, seed, { alone } = {}) {
  const r = dice(seed);
  const pts = [];
  const shows = [{ t: 0, a: 0, b: 0 }];
  const gone = [];
  let t = 20;
  for (let set = 1; set <= sets; set++) {
    let [a, b] = [0, 0];
    while (!(Math.max(a, b) >= 25 && Math.abs(a - b) >= 2)) {
      t += 14 + r() * 16;
      const won = r() < 0.5 ? 'A' : 'B';
      pts.push({ set, a, b, won, t });
      if (won === 'A') a++; else b++;
      shows.push({ t, a, b });
      if (r() < 0.15) gone.push([t - 1, t + 8]);
    }
    gone.push([t + 6, t + 50]);
    t += 60;
    if (set < sets) shows.push({ t: t - 12, a: 0, b: 0 });
  }
  const at = (x) => shows.filter((s) => s.t <= x).pop();
  const look = (x) => {
    const away = gone.some((g) => x >= g[0] && x < g[1]);
    const s = at(x);
    const side = (n, panel) => { const p = away ? picture('', { panel: [180, 130, 80], rand: dice(Math.round(x * 10) + 7) }) : picture(String(n), { panel, rand: dice(Math.round(x * 10) + n) }); return alone ? { ...p, in: alone } : p; };
    return { t: x, A: side(s.a, [18, 48, 94]), B: side(s.b, [120, 20, 40]) };
  };
  return { pts, end: t + 10, look, at };
}
function scan(M, known) {
  const looks = [M.look(known[0].t)];
  for (let t = 0; t < M.end; t += 4) looks.push(M.look(t));
  let R = null;
  for (let turn = 0; turn < 7; turn++) {
    looks.sort((a, b) => a.t - b.t);
    R = B.read(looks, known, book, R);
    const more = B.where(looks, R);
    if (!more.length) break;
    looks.push(...more.map(M.look));
  }
  looks.sort((a, b) => a.t - b.t);
  R = B.read(looks, known, book);
  return { ...B.points(looks, R, known), looks, R };
}

test('scoreboard: two sets come back point for point', () => {
  const M = match(2, 41);
  const k = M.pts[20].t + 5;
  const got = scan(M, [{ t: k, a: M.at(k).a, b: M.at(k).b, set: 1 }]);
  assert.deepEqual(got.points.map((p) => `${p.set} ${p.a}-${p.b} ${p.won}`), M.pts.map((p) => `${p.set} ${p.a}-${p.b} ${p.won}`));
  for (const [i, p] of got.points.entries()) assert.ok(M.pts[i].t <= p.t + 0.01 && M.pts[i].t >= p.from - 0.01, `${p.set} ${p.a}-${p.b}: ${M.pts[i].t} is between ${p.from} and ${p.t}`);
  const ends = B.ends(got.points, 5);
  assert.deepEqual(ends.map((e) => [e.over, e.whole]), [[true, true], [true, true]]);
  assert.equal(B.ends(got.points.slice(0, -1), 5)[1].over, false, 'a set one point short is not over');
});

test('scoreboard: a box drawn around one digit finds room for two', () => {
  const M = match(1, 77, { alone: [33, 57] }); // the coach boxed a single digit in the middle of a wider picture
  const p = M.pts.find((x) => x.a === 4);
  const looks = [];
  for (let t = p.t + 3; t < M.end; t += 9) looks.push(M.look(t));
  const s = M.at(p.t + 3);
  const fit = B.room(looks, { t: p.t + 3, a: s.a, b: s.b }, book);
  assert.ok(fit.A[0] < 28 && fit.A[1] > 62, `A ${fit.A}`);
  assert.equal(reads(B.cols(picture('24'), ...fit.A)), 24);
});

test('scoreboard: a score seen in the break between sets is no set', () => {
  const run = (set, to, sure = true) => { const out = []; let [a, b] = [0, 0]; while (a < to[0] || b < to[1]) { const won = b >= to[1] || (a < to[0] && a <= b) ? 'A' : 'B'; out.push({ set, a, b, won, t: set * 1000 + out.length * 20, sure }); if (won === 'A') a++; else b++; } return out; };
  const list = [...run(0, [25, 19]), ...run(1, [1, 1]), ...run(2, [25, 9]), ...run(3, [1, 1]), ...run(4, [22, 25])];
  const got = B.real(list, [2], 5); // the coach read a score in the set that is truly the second
  assert.deepEqual(B.ends(got.points, 5).map((e) => `${e.set}: ${e.a}-${e.b}`), ['1: 25-19', '2: 25-9', '3: 22-25']);
  assert.deepEqual([got.points.length, got.strays.map((x) => `${x.a}-${x.b}`), [0, 1, 2, 3, 4].map(got.number)], [list.length - 4, ['1-1', '1-1'], [1, null, 2, null, 3]]);
  // The film may stop early in a set. That one is real, unless the match was already won.
  assert.equal(B.real([...run(1, [25, 9]), ...run(2, [2, 1])], [1], 5).strays.length, 0);
  assert.equal(B.real([...run(1, [25, 9]), ...run(2, [25, 9]), ...run(3, [2, 1])], [1], 3).strays.length, 1);
  // A set the coach read a score in always stays, and so does one that was played further.
  assert.equal(B.real([...run(1, [3, 2]), ...run(2, [25, 9])], [1], 5).strays.length, 0);
  assert.equal(B.real([...run(1, [12, 9]), ...run(2, [25, 9])], [2], 5).strays.length, 0);
});

test('scoreboard: points become rallies with a guessed serve', () => {
  let n = 0;
  const list = [['A', 30], ['A', 55], ['B', 80, 9]].map(([won, t, wait = 0.5], i) => ({ set: 1, a: Math.min(i, 2), b: 0, won, t, from: t - wait, wait }));
  list.push({ set: 2, a: 0, b: 0, won: 'A', t: 200, from: 199.5, wait: 0.5 });
  const { list: R, next } = B.rallies(list, { first: { 1: 'B', 2: 'A' }, rots: { 1: { A: 1, B: 4 } }, video: { id: 'v', ix: 0 }, side: 'near', uid: () => `r${n++}` });
  assert.deepEqual(R.map((r) => [r.serve, r.won, r.rotA, r.rotB, r.aSide]), [['B', 'A', 1, 4, 'near'], ['A', 'A', 6, 4, 'near'], ['A', 'B', 6, 4, 'near'], ['A', 'A', null, null, 'far']]);
  assert.deepEqual(R.map((r) => [r.hits[0].t, r.till]), [[16, 30], [41, 55], [58, 72], [185.5 + 0.5, 200]]);
  assert.ok(R.every((r) => r.quick && r.read && r.hits[0].guess && r.hits[0].t < r.till));
  assert.deepEqual([next.set, next.a, next.b, next.serve], [2, 1, 0, 'A']);
});
