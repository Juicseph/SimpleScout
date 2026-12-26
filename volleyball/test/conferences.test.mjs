import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('../js/core/conferences.js');
const { conf: C } = globalThis.VB;
const at = (n) => { const s = C.school(n); return s ? `${s.name} / ${C.label(s.conf)}` : null; };

test('the list holds every conference and school once', () => {
  const all = C.CONFERENCES.flatMap((c) => c.teams);
  assert.deepEqual([C.SEASON, C.CONFERENCES.length, all.length, new Set(all).size], [2026, 32, 348, 348]);
  const n = Object.fromEntries(C.CONFERENCES.map((c) => [c.name, c.teams.length]));
  assert.deepEqual([n['Pac-12'], n['Mountain West'], n['Big Ten'], n.ACC, n.SEC, n['Big 12'], n['Big West']], [9, 10, 18, 18, 16, 15, 12]);
  for (const c of C.CONFERENCES) for (const t of c.teams) assert.deepEqual(C.school(t), { name: t, conf: c.id });
});

test('a school is known by the full name a stats file writes', () => {
  for (const [n, want] of [
    ['California State University, Fullerton', 'Cal State Fullerton / Big West'], ['University of California, Los Angeles', 'UCLA / Big Ten'], ['University of Nebraska-Lincoln', 'Nebraska / Big Ten'],
    ['The Ohio State University', 'Ohio State / Big Ten'], ['Ohio University', 'Ohio / MAC'], ['University of Wisconsin-Madison', 'Wisconsin / Big Ten'], ['University of Wisconsin-Green Bay', 'Green Bay / Horizon'],
    ['Texas A&M University, College Station', 'Texas A&M / SEC'], ['Texas A & M University-Corpus Christi', 'Texas A&M-Corpus Christi / Southland'], ['University of Texas at Austin', 'Texas / SEC'],
    ['Louisiana State University', 'LSU / SEC'], ['University of Louisiana at Lafayette', 'Louisiana / Sun Belt'], ['California Polytechnic State University, San Luis Obispo', 'Cal Poly / Big West'],
    ['Brigham Young University', 'BYU / Big 12'], ['University of Hawaiʻi at Mānoa', 'Hawai‘i / Mountain West'], ['San Jose State University', 'San José State / Mountain West'], ['St. John\'s University (New York)', 'St. John’s / Big East'],
    ['Saint Mary\'s College of California', 'Saint Mary’s / WCC'], ['Loyola Marymount University', 'LMU / WCC'], ['United States Military Academy', 'Army West Point / Patriot League'], ['University at Buffalo, the State University of New York', 'Buffalo / MAC'],
    ['Queens University of Charlotte', 'Queens / ASUN'], ['University of North Carolina at Charlotte', 'Charlotte / American'], ['College of William & Mary', 'William & Mary / CAA'],
  ]) assert.equal(at(n), want, n);
});

test('and by the ways a coach types it', () => {
  for (const [n, want] of [['boise st.', 'Boise State'], ['CSU Bakersfield', 'Cal State Bakersfield'], ['SAN DIEGO ST', 'San Diego State'], ['Cal State Northridge', 'CSUN'], ['Saint Johns', 'St. John’s'], ['st marys', 'Saint Mary’s'], ['Hawaii', 'Hawai‘i'], ['Wm & Mary', undefined], ['Southern Cal', undefined]]) assert.equal((C.school(n) || {}).name, want, n);
});

test('schools that only sound alike stay apart', () => {
  assert.deepEqual(['University of Miami', 'Miami University', 'Miami', 'Miami (Ohio)'].map(at), ['Miami / ACC', 'Miami (OH) / MAC', 'Miami / ACC', 'Miami (OH) / MAC']);
  assert.deepEqual(['University of San Diego', 'San Diego State University', 'University of California, San Diego'].map(at), ['San Diego / WCC', 'San Diego State / Pac-12', 'UC San Diego / Big West']);
  assert.deepEqual(['Southern University', 'Texas Southern University', 'Georgia Southern University'].map(at), ['Southern / SWAC', 'Texas Southern / SWAC', 'Georgia Southern / Sun Belt']);
  // Not in Division 1, or not this one.
  for (const n of ['Washington University in St. Louis', 'Washington University', 'University of Charleston', 'Pacific University', 'Notre Dame College', 'California State University, San Marcos', 'California University of Pennsylvania', 'Columbia College', 'Indiana University of Pennsylvania', 'Brigham Young University-Hawaii', 'Buffalo State', 'Ridgeline', 'Copper Valley', 'Foothill State', 'Nevada 15 Blue', '', undefined, null]) assert.equal(C.school(n), null, String(n));
});

test('the coach’s choice comes first, and the file’s name before the one on screen', () => {
  assert.equal(C.of({ name: 'Utah' }), 'b12');
  assert.equal(C.of({ name: 'Utah', conf: 'wcc' }), 'wcc');
  assert.equal(C.of({ name: 'Utah', conf: '' }), '', 'none, on purpose');
  assert.equal(C.of({ name: 'Utah', conf: 'gone' }), '', 'a conference that is not on the list');
  assert.equal(C.of({ name: 'Miami', fileNames: ['Miami University'] }), 'mac');
  assert.equal(C.of({ name: 'Bruins', fileNames: ['University of California, Los Angeles'] }), 'b1g');
  assert.equal(C.of({ name: 'Mesa' }), '');
  // One team made of two schools, against one whose short name is that of another.
  assert.deepEqual(C.schoolsOf({ name: 'Miami', fileNames: ['Miami University', 'University of Miami'] }).map((s) => s.name), ['Miami (OH)', 'Miami']);
  assert.deepEqual(C.schoolsOf({ name: 'Miami', fileNames: ['Miami University'] }).map((s) => s.name), ['Miami (OH)']);
});

test('teams in their conferences: one’s own first, those without one last', () => {
  const g = C.group(['Mesa', 'Utah State', 'Boise State', 'Texas', 'Florida', 'Clemson'].map((name) => ({ name })), 'pac12');
  assert.deepEqual(g.map((x) => [x.name, x.teams.map((t) => t.name)]), [['Pac-12', ['Boise State', 'Utah State']], ['ACC', ['Clemson']], ['SEC', ['Florida', 'Texas']], ['No conference', ['Mesa']]]);
});

test('a few letters find a team by any of its names', () => {
  const list = ['UCLA', 'Utah', 'Utah State', 'Washington', 'Washington State', 'Ole Miss', 'Mesa', 'San Diego State'].map((name) => ({ name }));
  const find = (q) => C.find(list, q).map((t) => t.name);
  assert.deepEqual(find('utah'), ['Utah', 'Utah State']);
  assert.deepEqual(find('los angeles'), ['UCLA']);
  assert.deepEqual(find('california los'), ['UCLA']);
  assert.deepEqual(find('mississippi'), ['Ole Miss']);
  assert.deepEqual(find('sds'), ['San Diego State']);
  assert.deepEqual(find('state'), ['San Diego State', 'Utah State', 'Washington State']);
  assert.deepEqual(find('st wash'), ['Washington State']);
  assert.deepEqual([find('zz'), find(''), find('   ')], [[], [], []]);
});
