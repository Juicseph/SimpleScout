/*
 * Turns one real swing into a rally with the defenders where the coach put them. Everything up to the
 * swing is the file's own rally. After it, the nearest defender plays a ball that comes down close by,
 * so there is something to watch; the page says that part is made up.
 */
import '../../../js/core/defense.js';
import { onCourt } from './director.js';

const { defense: DF } = globalThis.VB;
const other = (t) => (t === 'A' ? 'B' : 'A');

/* who fills each spot, from the line-up in the file */
export function fillers(R, team, info) {
  const six = onCourt(R, team, info);
  const who = Object.fromEntries(six.map((p) => [p.job, p.num]));
  return { who, setter: (six.find((p) => p.S) || six[0]).num };
}

export function whatIf(R, swing, lanes, teams) {
  const hi = swing.rally[1];
  const hits = R.hits.slice(0, hi + 1).map((h) => ({ ...h }));
  const a = hits[hi];
  const O = other(a.team);
  const spots = DF.spotsFor(swing, lanes);
  const got = DF.measure(swing, spots);
  Object.assign(a, { grade: '+', mid: null, blockers: Object.values(spots).filter((p) => p[1] > DF.NET).length });
  const cut = { ...R, hits, ink: null };
  const { who, setter } = fillers(cut, O, teams[O]);
  const floor = (p) => (O === 'A' ? p : DF.flip(p)).map((v) => Math.round(v * 100) / 100);
  cut.fix = Object.entries(spots).map(([k, p]) => ({ who: O + who[k], i: hi, dt: -0.2, x: floor(p)[0], y: floor(p)[1] }));
  cut.won = a.team;
  let end = 'floor';
  if (got.d <= DF.FAR) {
    const num = who[got.slot];
    const by = num === setter ? who.R === setter ? who.M : who.R : setter;
    hits.push({ team: O, num, skill: 'D', tempo: 'H', grade: '+', t: null, at: null, mid: null, to: swing.to });
    hits.push({ team: O, num: by, skill: 'E', tempo: 'H', grade: '+', t: null, at: [5.6, -1.6], mid: null, to: null });
    cut.won = O;
    end = 'dig';
  }
  return { ...cut, test: { swing, got, end, hi, who, O } };
}

/* seconds in the air and the arc, by the same rules the rally view uses */
export function arcOf(swing, world, V3) {
  const [f, l] = [swing.from, swing.to];
  const d = Math.hypot(f[0] - l[0], f[1] - l[1]);
  const T = swing.shot === 'tip' ? 0.95 : swing.shot === 'roll' ? Math.max(0.6, Math.min(1.2, d / 8.5)) : Math.max(0.3, Math.min(0.95, d / 17));
  const p = world(...f, f[1] > 5 ? 2.35 : 2.74);
  const q = world(...l, 0.06);
  let g = 9.81;
  const u0 = p.z / (p.z - q.z);
  while (g < 19 && p.y + (q.y - p.y) * u0 + (g / 2) * T * T * u0 * (1 - u0) < 2.4) g += 0.5;
  return (u) => V3(p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u + (g / 2) * T * T * u * (1 - u), p.z + (q.z - p.z) * u);
}
