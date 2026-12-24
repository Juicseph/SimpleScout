/*
 * The rules behind the automatic backup: what each file is called, which old ones may go, and what a backup holds that the app
 * does not. Pure functions; js/backups.js does the reading and writing.
 *
 * Every copy of the app writes under its own mark, so one that was just emptied, or a second computer, never writes over the
 * backup of another.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const DIR = 'Side Out backups';
  const KEEP = 14; // files of one's own, about two weeks of days with changes
  const NAME = /^side-out-(\d{4}-\d\d-\d\d)-([a-z0-9]{4})(?:-(\d+))?\.json$/;

  const name = (day, mark, n = 1) => `side-out-${day}-${mark}${n > 1 ? `-${n}` : ''}.json`;
  const read = (file) => { const m = NAME.exec(file); return m ? { file, day: m[1], mark: m[2], n: +(m[3] || 1) } : null; };
  const newest = (a, b) => (a.day === b.day ? b.n - a.n : a.day < b.day ? 1 : -1);
  const list = (files) => files.map(read).filter(Boolean).sort(newest);

  // Which file of the day to write. One that lost a match or a good many tags since the last save starts a new file, so the fuller one stays.
  function turn(last, day, now) {
    if (!last || last.day !== day) return 1;
    return now.matches < last.matches || now.attacks < last.attacks - 20 ? last.n + 1 : last.n;
  }
  const old = (files, mark) => list(files).filter((f) => f.mark === mark).slice(KEEP).map((f) => f.file);

  const low = (s) => String(s || '').trim().toLowerCase();
  /*
   * After the browser was cleared, or on another computer, the same team has a new id here. Teams are matched by name, and the
   * file's ids are changed to the ones in use, everywhere they appear. have: { workspaces, teams } as arrays.
   */
  function rename(json, have, sample) {
    const swap = new Map();
    for (const w of json.workspaces) {
      if (w.id === sample || have.workspaces.some((x) => x.id === w.id)) continue;
      const hit = have.workspaces.find((x) => x.id !== sample && low(x.name) === low(w.name));
      if (hit) swap.set(w.id, hit.id);
    }
    for (const t of json.teams) {
      if (t.wsId === sample || have.teams.some((x) => x.id === t.id)) continue;
      const hit = have.teams.find((x) => x.wsId === (swap.get(t.wsId) || t.wsId) && low(x.name) === low(t.name));
      if (hit) swap.set(t.id, hit.id);
    }
    if (!swap.size) return json;
    let text = JSON.stringify(json);
    for (const [from, to] of swap) if (/^[\w-]{10,}$/.test(from)) text = text.split(from).join(to);
    return JSON.parse(text);
  }

  const by = (list, key) => { const out = new Map(); for (const x of list) { if (!out.has(x[key])) out.set(x[key], []); out.get(x[key]).push(x); } return out; };
  const whole = (m, attacks, pack) => JSON.stringify([m, [...attacks].sort((a, b) => (a.id < b.id ? -1 : 1)), pack || null]);
  /*
   * One line for each match in the file: new (not here), same (no difference), changed (here, but not alike), or twin (the same
   * stats file was imported here on its own). have: { matches, attacks, rallies(id) }.
   */
  function compare(json, have) {
    const [theirs, mine] = [by(json.attacks, 'matchId'), by(have.attacks, 'matchId')];
    return json.matches.map((m) => {
      const attacks = theirs.get(m.id) || [];
      const here = have.matches.find((x) => x.id === m.id);
      const twin = !here && m.source && have.matches.find((x) => x.source && x.source.key === m.source.key);
      const it = here || twin || null;
      const kind = here ? (whole(m, attacks, (json.rallies || {})[m.id]) === whole(here, mine.get(m.id) || [], have.rallies(m.id)) ? 'same' : 'changed') : twin ? 'twin' : 'new';
      return { m, kind, here: it, n: attacks.length, mine: it ? (mine.get(it.id) || []).length : 0 };
    }).sort((a, b) => ((a.m.date || '') < (b.m.date || '') ? 1 : -1));
  }

  // The file with only some of its matches. Everything that is not a match stays in.
  function only(json, ids) {
    const keep = new Set(ids);
    return { ...json, matches: json.matches.filter((m) => keep.has(m.id)), attacks: json.attacks.filter((a) => keep.has(a.matchId)) };
  }

  VB.backup = { DIR, KEEP, name, read, list, turn, old, rename, compare, only };
})(typeof window !== 'undefined' ? window : globalThis);
