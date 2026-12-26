// What a line sounds like, with the word list that comes with the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import '../js/core/speech.js';

const file = readFileSync(new URL('../js/voice/words.js', import.meta.url), 'utf8');
const part = (name) => inflateRawSync(Buffer.from(file.match(new RegExp(`VB_VOICE\\.${name} = '([^']+)'`))[1], 'base64')).toString('utf8');
const { byEar, open } = globalThis.VB.speech;
const S = open(part('words'), part('rules'));
const styles = readFileSync(new URL('../js/voice/styles.js', import.meta.url), 'utf8');
const letters = JSON.parse(styles.match(/VB_VOICE\.letters = (\{.*\});/)[1]);

test('numbers, scores and stops', () => {
  assert.equal(S.sounds('12–10, Ridgeline.').split(',')[0], `${S.word('twelve')} ${S.word('ten')}`);
  assert.equal(S.word('21'), `${S.word('twenty')} ${S.word('one')}`);
  assert.match(S.sounds('for the kill!'), /!$/);
  assert.match(S.sounds('Hart outside to Kim,'), /,$/);
});

test('a name is read the way a coach wrote it', () => {
  assert.equal(byEar('leh-GO'), 'lɛɡˈO');
  assert.equal(byEar('Kowalski'), null);
  assert.equal(S.word('leh-GO'), 'lɛɡˈO');
});

test('ordinary words with a hyphen are not taken for a name written by ear', () => {
  assert.equal(S.word('cross-court'), `${S.word('cross')} ${S.word('court')}`);
});

test('capitals that are not a word are read letter by letter', () => {
  assert.equal(S.word('UNLV').replace(/[ˈˌ]/g, ''), 'juɛnɛlvi');
  assert.equal(S.word("Kim's"), `${S.word('Kim')}z`);
});

test('a name in no list still gets a vowel and one strong part, in letters the voice knows', () => {
  for (const name of ['Vrbanac', 'Tuimaleali', 'Szczepanik', 'Oyelowokan', 'McAllenby', "O'Dunnagh", 'Xhemajli', 'Ng', 'Björkqvist', 'Þórdís']) {
    const p = S.word(name);
    assert.match(p, /[AIOWYiuæɑɔəɛɜɪʊʌᵊᵻ]/, `${name}: ${p}`);
    assert.equal((p.match(/ˈ/g) || []).length, 1, `${name}: ${p}`);
    for (const c of p) assert.ok(c in letters, `${name}: ${c} is not a letter of the voice`);
  }
});

test('a name made of a word and a well known ending is read as the two', () => {
  assert.equal(S.word('Ridgeline'), `${S.word('ridge')}${S.word('line').replace('ˈ', 'ˌ')}`);
  assert.equal(S.known.has('ridgeline'), false);
});
