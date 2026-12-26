/*
 * Builds rally3d.html, the 3D viewer, into one file that opens with no server and no internet.
 *   cd volleyball/tools/3d && npm install && npm run build
 * To look at a match without the app: node build.mjs out.html match.json, with a match shaped like VB.replay.pack() makes it.
 * A file made that way holds real names and stats if the match does, so keep it out of this repository.
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const out = path.resolve(process.argv[2] || path.join(here, '../../rally3d.html'));
const match = process.argv[3];

const code = await build({ entryPoints: [path.join(here, 'src/watch.js')], bundle: true, minify: true, write: false, format: 'iife', legalComments: 'inline', logLevel: 'error' });
const js = code.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const font = fs.readFileSync(path.join(here, '../../fonts/fira-sans-extra-condensed-latin-800-normal.woff2')).toString('base64');
const parts = [
  `<style>@font-face{font-family:"Fira Sans Extra Condensed";font-weight:800;src:url(data:font/woff2;base64,${font}) format("woff2")}</style>`,
  `<script>window.BODY_JSON=${read('body.json')};window.MOTION=${read('motion.json')}</script>`,
  match ? `<script>window.MATCH=${fs.readFileSync(match, 'utf8').replace(/</g, '\\u003c')}</script>` : '',
  `<script>${js}</script>`,
];
fs.writeFileSync(out, read('src/watch.html').replace('<!--APP-->', () => parts.join('')));
if (!process.argv[2]) {
  // The highlight reels write their video in the app, with the same code.
  await build({ entryPoints: [path.join(here, 'src/recorder.js')], outfile: path.join(here, '../../js/recorder.js'), bundle: true, minify: true, format: 'iife', legalComments: 'inline', logLevel: 'error', banner: { js: '/* Built from tools/3d/src/recorder.js by npm run build. Do not edit. */' } });
}
console.log(out, (fs.statSync(out).size / 1e6).toFixed(2), 'MB');
