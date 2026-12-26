/*
 * Which film goes with which stats file, going by names, dates and folders. Pure functions.
 *   stats: { path, name, number, date: '2026-11-20', a, b }  team names as the file writes them
 *   film:  { path, name, day }                               day: when the file was last changed, or null
 * Nothing here opens the film. The coach sees the reason for each pair and can change it.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // Words that say nothing about who played.
  const PLAIN = new Set(('set sets match game games film video vball volleyball women womens girls the and vs ver versus at of univ university college state st high school club team full final finals semi pool court end endline side sideline cam camera angle '
    + 'practice scrimmage day mp mov mp4 m4v webm mkv avi hd raw export copy part home away dvw xml').split(' '));
  const pad = (n) => String(n).padStart(2, '0');
  const bare = (name) => name.replace(/\.[a-z0-9]{2,4}$/i, '');
  const words = (text) => bare(text).toLowerCase().replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(/[^a-z0-9]+/).filter(Boolean);

  /* Dates in a name. year is null when only the month and day are there. */
  function dates(text) {
    const out = [];
    const add = (y, m, d) => { if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ year: y ? String(y).length === 2 ? 2000 + +y : +y : null, md: `${pad(m)}-${pad(d)}` }); };
    let t = ` ${bare(text)} `;
    const take = (re, fn) => { t = t.replace(re, (...g) => { fn(...g); return ' | '; }); };
    take(/(?<!\d)(20\d\d)[-_. ]?([01]\d)[-_. ]?([0-3]\d)(?!\d)/g, (_, y, m, d) => add(y, +m, +d));
    take(/(?<!\d)(\d{1,2})[-_./](\d{1,2})[-_./](20\d\d|\d\d)(?!\d)/g, (_, m, d, y) => (+m > 12 ? add(y, +d, +m) : add(y, +m, +d)));
    const mon = `(${MONTHS.join('|')})[a-z]*`;
    take(new RegExp(`(?<![a-z])${mon}[-_. ]*(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:[-_., ]+(20\\d\\d))?`, 'gi'), (_, m, d, y) => add(y, MONTHS.indexOf(m.toLowerCase()) + 1, +d));
    take(new RegExp(`(?<!\\d)(\\d{1,2})[-_. ]*${mon}(?:[-_., ]+(20\\d\\d))?`, 'gi'), (_, d, m, y) => add(y, MONTHS.indexOf(m.toLowerCase()) + 1, +d));
    take(/(?<![\d])(\d{1,2})[-_.](\d{1,2})(?![\d])/g, (_, m, d) => add(null, +m, +d));
    return out;
  }
  const numbers = (text) => bare(text).match(/(?<!\d)\d{5,}(?!\d)/g) || [];

  // How surely a name mentions a team: 2 for one of its own words, 1 for something that looks like its short form.
  function mentions(list, team) {
    const all = words(team);
    const own = all.filter((w) => w.length > 2 && !PLAIN.has(w));
    const joined = all.join('');
    const initials = all.map((w) => w[0]).join('');
    let best = 0;
    for (const w of list) {
      if (/^\d+$/.test(w) || w.length < 2) continue;
      if (own.some((o) => o === w || (w.length >= 4 && o.startsWith(w)) || (o.length >= 4 && w.startsWith(o)))) return 2;
      if (PLAIN.has(w)) continue;
      if (w.length >= 3 && own.some((o) => o.startsWith(w))) best = 1;
      if (initials.length >= 3 && w === initials) best = 1;
      if (w.length >= 3 && w.length <= 6 && w[0] === joined[0] && [...w].reduce((at, c) => (at < 0 ? -1 : joined.indexOf(c, at) + 1 || -1), 0) > 0) best = 1; // txst, frsno
    }
    return best;
  }

  /* Which set a film is of, when its name says so. */
  function setOf(name) {
    const m = /(?:^|[^a-z])(?:set|game|s|g)[ _-]?([1-5])(?![0-9])/i.exec(bare(name));
    return m ? +m[1] : null;
  }
  const folderOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

  function score(film, m, alone) {
    const why = [];
    let n = 0;
    const list = words(film.path.replace(/\//g, ' '));
    if (m.number && numbers(film.path).includes(String(m.number))) { n += 6; why.push('match number'); }
    if (words(m.name).join(' ') === words(film.name).join(' ')) { n += 5; why.push('same name'); }
    const D = dates(film.path.replace(/\//g, ' | '));
    if (D.length && m.date) {
      const hit = D.find((d) => d.md === m.date.slice(5) && (!d.year || d.year === +m.date.slice(0, 4)));
      if (hit) { n += hit.year ? 4 : 3; why.push('date'); } else if (D.some((d) => d.year)) n -= 8;
    } else if (film.day && m.date) {
      const gap = (Date.parse(film.day) - Date.parse(m.date)) / 864e5;
      if (gap >= 0 && gap <= 1) { n += 1; why.push('the day it was filmed'); }
    }
    const teams = mentions(list, m.a) + mentions(list, m.b);
    if (teams) { n += teams; why.push('teams'); }
    const dir = folderOf(film.path);
    if (dir && dir === folderOf(m.path) && alone.get(dir) === 1) { n += 5; why.push('same folder'); }
    return { n, why };
  }

  /*
   * -> { pairs: [{ stats, films, sets, why }], spare: [film] }
   * sets: the films are one per set, in order. A film goes with a match only when it fits that one clearly better than any other.
   */
  function pair(stats, films) {
    const alone = new Map();
    for (const m of stats) alone.set(folderOf(m.path), (alone.get(folderOf(m.path)) || 0) + 1);
    const got = new Map(stats.map((m) => [m, []]));
    const spare = [];
    for (const f of films) {
      const ranks = stats.map((m) => ({ m, ...score(f, m, alone) })).sort((x, y) => y.n - x.n);
      const [one, two] = ranks;
      if (one && one.n >= 3 && (!two || one.n - two.n >= 2)) got.get(one.m).push({ f, ...one }); else spare.push(f);
    }
    const pairs = stats.map((m) => {
      const list = got.get(m);
      const bySet = list.filter((x) => setOf(x.f.name)).sort((x, y) => setOf(x.f.name) - setOf(y.f.name));
      const inOrder = bySet.length > 1 && bySet.every((x, i) => setOf(x.f.name) === i + 1);
      const take = inOrder ? bySet : list.sort((x, y) => y.n - x.n).slice(0, 1);
      list.filter((x) => !take.includes(x)).forEach((x) => spare.push(x.f));
      return { stats: m, films: take.map((x) => x.f), sets: inOrder, why: take.length ? take[0].why : [] };
    });
    return { pairs, spare };
  }

  VB.pairing = { pair, dates, numbers, mentions, setOf, words };
})(typeof window !== 'undefined' ? window : globalThis);
