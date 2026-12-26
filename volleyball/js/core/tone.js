/*
 * Color with a meaning. Better and worse, by how sure the gap is; team colors that stay readable whatever the kit is;
 * and shades that are equally dark for equal amounts in every hue. Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});

  /* ---------- better or worse ---------- */
  // z is the gap in standard errors. Under 1 it says nothing; from 2 on luck alone rarely does it.
  const grade = (z, low) => {
    const a = Math.abs(z);
    return !Number.isFinite(z) || a < 1 ? '' : (z > 0) !== !!low ? (a < 2 ? 'good1' : 'good2') : a < 2 ? 'bad1' : 'bad2';
  };
  // k of n against a usual rate. low: less is better.
  function rate(k, n, usual, low) {
    if (!n || usual == null || usual <= 0 || usual >= 1) return '';
    return grade((k / n - usual) / Math.sqrt((usual * (1 - usual)) / n), low);
  }
  // k of n against another group's j of m.
  function versus(k, n, j, m, low) {
    const p = (k + j) / (n + m);
    if (!n || !m || p <= 0 || p >= 1) return '';
    return grade((k / n - j / m) / Math.sqrt(p * (1 - p) * (1 / n + 1 / m)), low);
  }
  const stats = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return { n: v.length, m, var: v.length > 1 ? v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) : 0 }; };
  // An average of these values against the average of others.
  function mean(values, others, low) {
    if (!values.length || others.length < 2) return '';
    const [a, b] = [stats(values), stats(others)];
    const spread = b.var || a.var; // the larger group says how much single values vary
    return spread ? grade((a.m - b.m) / Math.sqrt(spread * (1 / a.n + 1 / b.n)), low) : '';
  }

  /* ---------- color ---------- */
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gam = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const rgb = (hex) => [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  function toLch(hex) {
    const [r, g, b] = rgb(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
  }
  function fromLch([L, C, H]) {
    for (let c = C; ; c -= 0.004) { // less vivid until a screen can show it
      const [A, B] = [Math.max(0, c) * Math.cos(H), Math.max(0, c) * Math.sin(H)];
      const [l, m, s] = [L + 0.3963377774 * A + 0.2158037573 * B, L - 0.1055613458 * A - 0.0638541728 * B, L - 0.0894841775 * A - 1.291485548 * B].map((x) => x ** 3);
      const out = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      if (c <= 0 || out.every((x) => x > -0.001 && x < 1.001)) return '#' + out.map((x) => Math.round(gam(Math.min(1, Math.max(0, x))) * 255).toString(16).padStart(2, '0')).join('');
    }
  }
  const light = (hex) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const INK = '#1f1a17';
  // White or the page's ink; on a mid shade where neither quite reads, pure black does.
  const inkOn = (hex) => (contrast('#ffffff', hex) >= 4.5 ? '#ffffff' : contrast(INK, hex) >= 4.5 ? INK : '#000000');
  const at = (hex, L, C) => { const [, c, H] = toLch(hex); return fromLch([L, C == null ? c : Math.min(c, C), H]); };

  /* One hue from pale to dark. The same t is the same darkness in every hue, so columns of different colors compare. */
  function shade(hex, t) {
    const [, C, H] = toLch(hex);
    const u = Math.max(0, Math.min(1, t));
    return fromLch([0.955 - 0.535 * u, C < 0.03 ? C : Math.max(C, 0.09) * (0.2 + 0.9 * Math.sqrt(u)), H]);
  }

  /* How often: navy that starts out gray, so its pale end is not taken for the pale blue of better. The same for every team. */
  const often = (t) => { const u = Math.max(0, Math.min(1, t)); return fromLch([0.945 - 0.575 * u, 0.008 + 0.064 * u, 4.46]); };

  /*
   * What a page needs of a kit. band: behind the title, with ink readable on it. stripe: the second color, told apart from
   * the band. deep: for marks and lines on a pale page. Gray, black and white kits fall back on whichever color has a hue.
   */
  const BAR = '#2a2622'; // the menu
  const PLAIN = { main: '#1f3a68', second: '#d0390f' };
  function team(colors) {
    const pick = colors && /^#[0-9a-f]{6}$/i.test(colors.main) ? colors : PLAIN;
    const second = /^#[0-9a-f]{6}$/i.test(pick.second || '') ? pick.second : pick.main;
    const [m, s] = [toLch(pick.main), toLch(second)];
    const swap = m[0] > 0.9 && s[0] <= 0.9;
    const [band, other] = swap ? [second, pick.main] : [pick.main, second];
    const [b, o] = [toLch(band), toLch(other)];
    const near = Math.abs(b[0] - o[0]) < 0.12 && contrast(band, other) < 1.5;
    const hue = b[1] >= 0.04 ? band : o[1] >= 0.04 ? other : '#3d5a80';
    // app: for buttons and marks on the page. lit: the same on black, only as light as it takes to see.
    const paper = '#f5f2ef';
    const app = b[1] >= 0.04 && contrast(band, paper) >= 3 ? band : at(hue, Math.min(0.45, toLch(hue)[0]));
    let lit = [band, other].filter((c) => toLch(c)[1] >= 0.05).sort((p, q) => toLch(q)[0] - toLch(p)[0])[0] || hue;
    for (let L = toLch(lit)[0]; contrast(lit, BAR) < 4 && L < 0.95; L += 0.02) lit = at(lit, L);
    // away: a watermark under text may only move the band away from the text's color.
    return { away: inkOn(band) === '#ffffff' ? 'multiply' : 'screen', app, 'app-ink': inkOn(app), lit, 'lit-ink': inkOn(lit), dark: at(band, Math.max(0.19, Math.min(0.36, b[0] - 0.1))), band, ink: inkOn(band), stripe: near ? fromLch([b[0] > 0.6 ? b[0] - 0.25 : b[0] + 0.25, b[1], b[2]]) : other, deep: at(hue, Math.min(0.45, toLch(hue)[0])), hue };
  }

  /*
   * The two colors a logo is made of, from its pixels (RGBA). White is left out, since most logos have it as a background.
   * main: the color with a hue that covers most. second: the next one that looks clearly different, black and gray included.
   */
  function fromLogo(data) {
    const bins = new Map();
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (Math.min(r, g, b) > 232) continue;
      n++;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const x = bins.get(key) || [0, 0, 0, 0];
      x[0]++; x[1] += r; x[2] += g; x[3] += b;
      bins.set(key, x);
    }
    if (!n) return null;
    const hex = (x) => '#' + x.slice(1).map((v) => Math.round(v / x[0]).toString(16).padStart(2, '0')).join('');
    const list = [...bins.values()].sort((p, q) => q[0] - p[0]).map((x) => ({ share: x[0] / n, hex: hex(x), lch: toLch(hex(x)) }));
    // Neighboring bins are one color: soft edges and compression spread it.
    const far = (p, q) => Math.hypot(p.lch[0] - q.lch[0], p.lch[1] * Math.cos(p.lch[2]) - q.lch[1] * Math.cos(q.lch[2]), p.lch[1] * Math.sin(p.lch[2]) - q.lch[1] * Math.sin(q.lch[2]));
    const real = [];
    for (const c of list) { const same = real.find((r) => far(r, c) < 0.09); if (same) same.share += c.share; else real.push({ ...c }); }
    const main = real.filter((c) => c.lch[1] >= 0.04 && c.share >= 0.12).sort((p, q) => q.share - p.share)[0] || real[0];
    const second = real.filter((c) => c !== main && c.share >= 0.05 && far(c, main) >= 0.15).sort((p, q) => q.share - p.share)[0];
    return { main: main.hex, second: second ? second.hex : '#ffffff' };
  }

  VB.tone = { PLAIN, fromLogo, grade, rate, versus, mean, toLch, fromLch, contrast, inkOn, shade, often, team };
})(typeof window !== 'undefined' ? window : globalThis);
