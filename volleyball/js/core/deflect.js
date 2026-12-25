/*
 * Where the ball goes off the block when it is not a stuff. A ball somebody played has its spot in the stats file. One that fell
 * untouched often does not: many files keep only the line the swing was on, so its end is where the ball was headed, not where it
 * came down. Those count as unknown until a coach marks them on film (`offBlock` on the attack, in the attack frame). Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const T = VB.touches;
  const G = VB.geo;
  // kept: the block's own side played it on. beaten: it cost the point. covered: it went back and the hitters played it.
  const FATES = [{ id: 'kept', label: 'Kept up' }, { id: 'beaten', label: 'Lost the point' }, { id: 'covered', label: 'Back to the hitters' }];
  const BEND = 8; // degrees: a line that turns this much at the block was drawn to where the ball ended up

  const out = ([x, y]) => x < 0 || x > 9 || y > 9;
  function real(hit) {
    if (!hit.to) return false;
    if (out(hit.to)) return true;
    if (!hit.at || !hit.mid) return false;
    const way = (p, q) => Math.atan2(q[0] - p[0], q[1] - p[1]);
    const turn = Math.abs(way(hit.at, hit.mid) - way(hit.mid, hit.to)) * (180 / Math.PI);
    return Math.min(turn, 360 - turn) >= BEND;
  }
  /*
   * { at, how } in the block's own court: x 0 to 9 facing the net, y below 0 on their side and above 0 on the hitters'. how: 'file' or
   * 'film'. Null when nobody has said. attack: the saved attack, which holds the coach's mark.
   */
  function spot(r, attack) {
    if (attack && attack.offBlock) return { at: T.flip(attack.offBlock), how: 'film' };
    const n = r.next && r.next.hit;
    if (n) { const p = T.ownSpot(n) || n.at; return p ? { at: r.next.team === r.team ? p : T.flip(p), how: 'file' } : null; }
    const swing = r.prev && r.prev.kind === 'A' ? r.prev.hit : null;
    return swing && real(swing) ? { at: T.flip(swing.to), how: 'file' } : null;
  }

  const ZONES = [{ id: 'front', label: 'Short, inside the 10-foot line' }, { id: 'mid', label: 'Middle of the court' }, { id: 'back', label: 'Deep' }, { id: 'out', label: 'Past the lines' }];
  const zoneOf = ([x, y]) => (y >= 0 ? null : x < 0 || x > 9 || y < -9 ? 'out' : y > -3 ? 'front' : y > -6 ? 'mid' : 'back');
  const FRONTS = [{ id: 'left', label: 'Left front' }, { id: 'middle', label: 'Middle front' }, { id: 'right', label: 'Right front' }];
  const frontOf = (p) => (!p ? null : p[0] < 3 ? 'left' : p[0] > 6 ? 'right' : 'middle');

  /*
   * Block touches that were not a stuff or a fault, with spot, how, zone, front (where the block stood), attack (the saved one behind
   * it), and off: meters between where the swing was headed and where it was played. attackAt(row): the saved attack, or nothing.
   */
  function list(blocks, attackAt = () => null) {
    return blocks.filter((r) => FATES.some((f) => f.id === r.fate)).map((r) => {
      const attack = attackAt(r) || null;
      const s = spot(r, attack);
      const aim = r.prev && r.prev.kind === 'A' && r.prev.hit.to ? T.flip(r.prev.hit.to) : null;
      return { ...r, attack, spot: s && s.at, how: s && s.how, zone: s && zoneOf(s.at), front: frontOf(r.hit.at), off: s && aim && r.fate !== 'covered' && !(s.how === 'file' && !r.next) ? G.dist(s.at, aim) : null };
    });
  }

  VB.deflect = { FATES, ZONES, FRONTS, zoneOf, frontOf, real, spot, list };
})(typeof window !== 'undefined' ? window : globalThis);
