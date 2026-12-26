/* Kits are made from a team's colours. Home wears its colour, visitors wear white, and each libero wears the reverse. */
import * as THREE from 'three';
const lum = (c) => {
  const k = new THREE.Color(c);
  return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b;
};
const ink = (bg, a, b) => (Math.abs(lum(bg) - lum(a)) > Math.abs(lum(bg) - lum(b)) ? a : b);
const dark = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
export const COLORS = { A: { main: '#b8112b', second: '#13264f' }, B: { main: '#1f5c4a', second: '#c8a85a' } };
export function kitsOf(teams) {
  const out = {};
  for (const t of ['A', 'B']) {
    const { main, second } = { ...COLORS[t], ...(teams[t].colors || {}) };
    const word = (teams[t].word || teams[t].name || '').toUpperCase();
    const home = t === 'A';
    const mainInk = ink(main, '#ffffff', '#15171c');
    const deep = lum(main) < lum(second) ? main : second;
    const onWhite = lum(main) < 0.35 ? main : lum(second) < 0.35 ? second : '#1b1a1c';
    const base = { word, pads: '#17181b', socks: '#f2f2f0' };
    const colour = {
      ...base,
      shirt: main,
      panel: second,
      trim: home ? '#ffffff' : second,
      ink: mainInk,
      outline: home ? second : dark(main, 0.55),
      shorts: home ? second : '#1b1a1c',
      shoe: deep,
      shoeAccent: main,
      tie: '#ffffff',
      band: second,
    };
    const white = {
      ...base,
      shirt: '#f0efeb',
      panel: home ? '#d7dbe2' : onWhite,
      trim: home ? main : second,
      ink: home ? deep : onWhite,
      outline: home ? '#ffffff' : lum(second) > 0.3 ? second : '#ffffff',
      shorts: home ? second : '#1b1a1c',
      shoe: home ? deep : '#2a2226',
      shoeAccent: main,
      tie: onWhite,
      band: onWhite,
    };
    if (home) {
      out.A = colour;
      out.AL = white;
    } else {
      out.B = white;
      out.BL = colour;
    }
  }
  return out;
}
