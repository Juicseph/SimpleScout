/*
 * Score, serve and rotation bookkeeping, so the coach does not retype them for
 * every attack. This follows the rules of the game from what was tagged; it
 * does not look at the video.
 *
 * Rotation is the zone the setter is standing in (1, 6, 5, 4, 3, 2 in order).
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const other = (t) => (t === 'A' ? 'B' : 'A');
  const NEXT_ROT = { 1: 6, 6: 5, 5: 4, 4: 3, 3: 2, 2: 1 };

  const freshCtx = (camera) => ({
    set: 1, a: 0, b: 0, rotA: 1, rotB: 1, serve: null, team: 'A',
    aSide: camera === 'side' ? 'left' : 'near',
  });

  const setterRow = (rot) => ([2, 3, 4].includes(rot) ? 'F' : 'B');
  const flipSide = (s) => ({ near: 'far', far: 'near', left: 'right', right: 'left' })[s];
  const sideOf = (ctx, team) => (team === 'A' ? ctx.aSide : flipSide(ctx.aSide));

  // `team` wins a rally. A side-out also rotates them, once we know who served.
  function point(ctx, team, autoRotate = true) {
    const c = { ...ctx };
    if (team === 'A') c.a += 1;
    else c.b += 1;
    if (autoRotate && c.serve && c.serve !== team) {
      const k = team === 'A' ? 'rotA' : 'rotB';
      c[k] = NEXT_ROT[c[k]];
    }
    c.serve = team;
    return c;
  }

  // What the next rally or swing looks like once this attack is finished.
  function afterAttack(ctx, attack, focus, autoRotate = true) {
    let c = { ...ctx };
    if (attack.result === 'kill') c = point(c, attack.team, autoRotate);
    else if (attack.result === 'error' || attack.result === 'blocked') c = point(c, other(attack.team), autoRotate);
    if (focus === 'both') {
      if (attack.result === 'dug') c.team = other(attack.team);
      else if (attack.result) c.team = other(c.serve); // receivers usually swing first
    } else c.team = focus;
    return c;
  }

  function nextSet(ctx) {
    return { ...ctx, set: ctx.set + 1, a: 0, b: 0, rotA: 1, rotB: 1, serve: null, aSide: flipSide(ctx.aSide) };
  }

  const setTarget = (set, bestOf) => (set === bestOf ? 15 : 25);
  function setIsOver(ctx, bestOf) {
    const hi = Math.max(ctx.a, ctx.b);
    return hi >= setTarget(ctx.set, bestOf) && Math.abs(ctx.a - ctx.b) >= 2;
  }

  // Rebuild the context just after a stored attack, for filling a gap mid-match.
  function ctxFromAttack(attack, live, focus, autoRotate) {
    const c = {
      ...live,
      set: attack.set, a: attack.scoreA, b: attack.scoreB, team: attack.team,
      serve: attack.serve || null,
      aSide: attack.team === 'A' ? attack.from : flipSide(attack.from),
      rotA: attack.rotA || live.rotA, rotB: attack.rotB || live.rotB,
    };
    return afterAttack(c, attack, focus, autoRotate);
  }

  VB.rally = { other, NEXT_ROT, freshCtx, setterRow, flipSide, sideOf, point, afterAttack, nextSet, setTarget, setIsOver, ctxFromAttack };
})(typeof window !== 'undefined' ? window : globalThis);
