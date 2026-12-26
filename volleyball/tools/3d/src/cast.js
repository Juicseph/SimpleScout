/* Generic athletes. Looks are dealt out from the shirt number and say nothing about the real player. */
const SKIN = ['#e2b594', '#d3a07c', '#cb9471', '#b67a56', '#96633f', '#7d4f35', '#dcab8b', '#c58d68', '#6f4630', '#d8a37f'];
const HAIR = ['#5a3a22', '#241812', '#8b6238', '#17110d', '#a47a48', '#3a2417', '#6c4526', '#2c1c13'];
export function castOf(team, p) {
  const n = Number(p.num) * 13 + (team === 'A' ? 3 : 41);
  const s = SKIN[(n * 7) % SKIN.length];
  const dark = ['#96633f', '#7d4f35', '#6f4630', '#b67a56'].includes(s);
  const h = dark ? HAIR[[1, 3, 7][n % 3]] : HAIR[(n * 5) % HAIR.length];
  const tall = { MB: 1.03, OPP: 1.012, OH: 1.0, S: 0.985, DS: 0.955 }[p.pos] || 0.99;
  const wob = (((n * 31) % 11) / 11) * 0.03 - 0.015;
  return { face: Number(p.num) + (team === 'A' ? 0 : 53), build: p.lib || p.pos === 'DS' ? 2 : p.pos === 'MB' ? 1 : n % 3, scale: tall + wob, skin: s, hair: h, seed: (n % 23) + 1 };
}
