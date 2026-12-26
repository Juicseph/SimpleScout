/*
 * Makes a copy of the app that opens on a real match, from its .dvw file (and .xml, if there is one).
 *   node volleyball/tools/make-starter.cjs --out ../my-copy --home "Ridgeline" --away "Copper Valley" match.dvw match.xml
 * Options: --camera end|side, --side near|far|left|right (where the home team starts set 1),
 *          --home-colors "#b8112b,#13264f" and --away-colors (main and second color, for the 3D view),
 *          --teams teams.json: teams to list with their logos, as
 *          [{ "name": "Mesa", "note": "West", "colors": "#1c5732,#c0b260", "logo": "mesa.png" }] with logo paths next to the .json.
 *          "was" names the colors an earlier copy packed, to be replaced if the coach has not changed them.
 *          --logos logos.json: logos for the schools the app knows by name (js/core/conferences.js), given to a team when it
 *          first comes in, as { "teams": { "Boise State": { "logo": "data:image/png;base64,…", "colors": { "main": "#0033a1",
 *          "second": "#fa4515" } } }, "conferences": { "pac12": "data:image/png;base64,…" } }.
 * The copy holds real names and stats, so it is written outside this folder and should not be committed.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP = path.join(__dirname, '..');
const opt = { camera: 'end', side: 'near' };
const files = [];
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) opt[a.slice(2)] = process.argv[++i]; else files.push(a);
}
if (!opt.out || !opt.home || !opt.away || !files.length) { console.error('Needs --out, --home, --away and a .dvw file.'); process.exit(1); }
const out = path.resolve(opt.out);
if (!path.relative(path.resolve(APP), out).startsWith('..')) { console.error('Choose an --out folder outside the app folder, so real match data is not committed by accident.'); process.exit(1); }
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`${out} is not empty.`); process.exit(1); }

const window = { VB: {} };
const ctx = vm.createContext({ window, VB: window.VB, TextDecoder, DOMParser: undefined, console });
for (const f of ['const', 'geometry', 'rally', 'stats', 'importer']) vm.runInContext(fs.readFileSync(path.join(APP, `js/core/${f}.js`), 'utf8'), ctx, { filename: f });
const { importer } = window.VB;
const match = importer.parse(files.map((f) => { const b = fs.readFileSync(f); return { name: path.basename(f), text: importer.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }; }));

fs.cpSync(APP, out, { recursive: true, filter: (f) => !['test', 'tools'].includes(path.relative(APP, f).split(path.sep)[0]) });
const starter = { home: opt.home, away: opt.away, camera: opt.camera, side: opt.side, match };
const colors = (v) => { if (!v) return undefined; const [main, second] = v.split(','); if (![main, second].every((c) => /^#[0-9a-f]{6}$/i.test(c || ''))) throw new Error(`Colors look like "#b8112b,#13264f", not "${v}".`); return { main, second }; };
starter.colors = { A: colors(opt['home-colors']), B: colors(opt['away-colors']) };
if (opt.teams) {
  const dir = path.dirname(path.resolve(opt.teams));
  starter.teams = JSON.parse(fs.readFileSync(opt.teams, 'utf8')).map(({ name, note, colors: c, was, logo }) => {
    if (!name) throw new Error('Every team in --teams needs a name.');
    const kind = logo && { '.png': 'png', '.webp': 'webp', '.jpg': 'jpeg', '.jpeg': 'jpeg' }[path.extname(logo).toLowerCase()];
    if (logo && !kind) throw new Error(`The logo of ${name} must be a PNG, JPG or WebP picture.`);
    return { name, note, colors: colors(c), was: colors(was), logo: logo && `data:image/${kind};base64,${fs.readFileSync(path.resolve(dir, logo)).toString('base64')}` };
  });
  starter.teamsKey = require('node:crypto').createHash('sha1').update(JSON.stringify(starter.teams)).digest('hex').slice(0, 12);
}
fs.writeFileSync(path.join(out, 'sample/starter-match.js'), `VB.STARTER = ${JSON.stringify(starter)};\n`);
let scripts = '<script src="sample/starter-match.js"></script>';
if (opt.logos) {
  const { teams = {}, conferences = {} } = JSON.parse(fs.readFileSync(opt.logos, 'utf8'));
  for (const f of ['conferences']) vm.runInContext(fs.readFileSync(path.join(APP, `js/core/${f}.js`), 'utf8'), ctx, { filename: f });
  const { conf } = window.VB;
  const picture = (x) => /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/=]+$/i.test(x || '');
  const odd = [...Object.entries(teams).filter(([n, t]) => (conf.school(n) || {}).name !== n || !picture(t.logo)).map(([n]) => n), ...Object.entries(conferences).filter(([id, x]) => conf.label(id) === conf.NONE || !picture(x)).map(([id]) => id)];
  if (odd.length) throw new Error(`Not a school or conference of the list, or no picture: ${odd.join(', ')}`);
  fs.writeFileSync(path.join(out, 'sample/school-logos.js'), `VB.LOGOS = ${JSON.stringify({ teams, conferences })};\n`);
  scripts += '\n  <script src="sample/school-logos.js"></script>';
}
const index = path.join(out, 'index.html');
const tag = '<script src="sample/sample-data.js"></script>';
const html = fs.readFileSync(index, 'utf8');
if (!html.includes(tag)) throw new Error('index.html has changed: could not add the starter match.');
fs.writeFileSync(index, html.replace(tag, `${tag}\n  ${scripts}`));
console.log(`${out}: ${match.attacks.length} attacks, ${match.rallies.length} rallies, ${match.sets} sets, ${match.date}`);
