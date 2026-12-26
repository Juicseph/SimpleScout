/*
 * What a line sounds like, for the app's own radio voice: words to the sound letters the voice model was trained on (the ones of misaki,
 * an open source project). A word comes from the dictionary, a name written the way it sounds is read as written, and a name nobody lists is
 * worked out from its letters. Pure functions.
 *   VB.speech.open(words, rules) -> { sounds(text), word(name) }   words and rules: the two lists of js/voice/words.js, unpacked
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const TENS = ', ,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
  const count = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '') : n < 1000 ? `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ' ' + count(n % 100) : ''}` : [...String(n)].map((d) => ONES[+d]).join(' '));
  const LETTER = { A: 'ˈA', B: 'bˈi', C: 'sˈi', D: 'dˈi', E: 'ˈi', F: 'ˈɛf', G: 'ʤˈi', H: 'ˈAʧ', I: 'ˈI', J: 'ʤˈA', K: 'kˈA', L: 'ˈɛl', M: 'ˈɛm', N: 'ˈɛn', O: 'ˈO', P: 'pˈi', Q: 'kjˈu', R: 'ˈɑɹ', S: 'ˈɛs', T: 'tˈi', U: 'jˈu', V: 'vˈi', W: 'dˈʌbəljˌu', X: 'ˈɛks', Y: 'wˈI', Z: 'zˈi' };
  // Schools and names the dictionary has wrong or not at all.
  const OWN = { uconn: 'jˈukˌɑn', umass: 'jˈumˌæs', ualbany: 'jˌuˈɔlbəni', utep: 'jˈutˌɛp', etsu: 'ˌitˌiˌɛsjˈu', boise: 'bˈYsi', weber: 'wˈibəɹ', canisius: 'kənˈiʃəs', quinnipiac: 'kwˈɪnəpˌiæk', lindenwood: 'lˈɪndənwˌʊd', mercyhurst: 'mˈɜɹsihˌɜɹst', elon: 'ˈilɑn', bellarmine: 'bˈɛləɹmɪn', leilani: 'lAlˈɑni', libero: 'lˈibəɹˌO', liberos: 'lˈibəɹˌOz', 'st.': 'sˈAnt', overpass: 'ˈOvəɹpˌæs' };
  const TAILS = 'line field wood woods stone stones brook brooks ridge view side hill hills house smith water waters bridge town shore crest grove gate rock rocks lake river creek park point stream land beach spring springs'.split(' ');
  const VOWEL = /[AIOWYiuæɑɔəɛɜɪʊʌᵊᵻ]/;

  /* ---------- a name written the way it sounds: leh-GO, kuh-WAHL-skee ---------- */
  const SAID = [['igh', 'I'], ['eye', 'I'], ['air', 'ɛɹ'], ['eer', 'ɪɹ'], ['ear', 'ɪɹ'], ['oor', 'ʊɹ'], ['oar', 'ɔɹ'], ['ore', 'ɔɹ'], ['aw', 'ɔ'], ['au', 'ɔ'], ['ah', 'ɑ'], ['ay', 'A'], ['ai', 'A'], ['ei', 'A'], ['ey', 'A'], ['ee', 'i'], ['ea', 'i'], ['ie', 'i'], ['eh', 'ɛ'], ['ih', 'ɪ'], ['oh', 'O'], ['oa', 'O'], ['ow', 'W'], ['ou', 'W'], ['oo', 'u'], ['uh', 'ʌ'], ['oy', 'Y'], ['oi', 'Y'], ['ew', 'u'], ['ue', 'u'], ['er', 'ɜɹ'], ['ir', 'ɜɹ'], ['ur', 'ɜɹ'], ['or', 'ɔɹ'], ['ar', 'ɑɹ'], ['a', 'æ'], ['e', 'ɛ'], ['i', 'ɪ'], ['o', 'ɑ'], ['u', 'ʌ'], ['y', 'I']];
  const OPEN = { a: 'ɑ', e: 'A', i: 'i', o: 'O', u: 'u', y: 'i' }; // the same letters at the end of a syllable
  const HARD = [['tch', 'ʧ'], ['ch', 'ʧ'], ['sh', 'ʃ'], ['th', 'θ'], ['zh', 'ʒ'], ['ng', 'ŋ'], ['ck', 'k'], ['kh', 'k'], ['ph', 'f'], ['wh', 'w'], ['qu', 'kw'], ['x', 'ks'], ['c', 'k'], ['j', 'ʤ'], ['g', 'ɡ'], ['r', 'ɹ'], ['y', 'j'], ['q', 'k']];
  function syllable(text, strong) {
    let s = text.toLowerCase();
    let out = '';
    let sung = false;
    while (s) {
      const v = (!sung || !/^y/.test(s)) && !(/^y[aeiou]/.test(s)) && SAID.find(([a]) => s.startsWith(a) && /[aeiouy]/.test(a[0]));
      if (v && !sung) {
        sung = true;
        const rest = s.slice(v[0].length);
        const x = v[0].length === 1 && !rest && OPEN[v[0]] ? (v[0] === 'y' && out.length < 3 && strong ? 'I' : OPEN[v[0]]) : v[1];
        out += (strong ? 'ˈ' : '') + (strong ? x : x.replace('ɜɹ', 'əɹ').replace(/^ʌ$/, 'ə'));
        s = rest.replace(/^e$/, '');
        continue;
      }
      const c = HARD.find(([a]) => s.startsWith(a));
      if (c) { out += c[1]; s = s.slice(c[0].length); continue; }
      const one = s[0]; s = s.slice(1);
      if (/[bdfhklmnpstvwz]/.test(one) && out.slice(-1) !== one) out += one;
    }
    return sung ? out : null;
  }
  // Hyphens in small letters, or a syllable in capitals, say that a name is written by ear.
  function byEar(word) {
    const parts = word.split('-').flatMap((x) => x.match(/[A-Z]{2,}(?![a-z])|[A-Z]?[a-z]+|[A-Z]/g) || []);
    const loud = parts.filter((x) => /^[A-Z]{2,}$/.test(x));
    if (parts.length < 2 || !(loud.length ? parts.length > loud.length : /^[a-z]+(-[a-z]+)+$/.test(word))) return null;
    const at = loud.length ? parts.indexOf(loud[0]) : Math.max(0, parts.length - 2);
    const out = parts.map((x, i) => syllable(x, i === at));
    return out.every(Boolean) ? out.join('') : null;
  }

  /* ---------- a name of open syllables: kahananui, tuiasosopo, takeuchi ---------- */
  // Hawaiian, Samoan, Tongan, Japanese and many Spanish and Italian names give each vowel one sound and lean on the last syllable but one.
  const PLAIN = { a: 'ɑ', e: 'ɛ', i: 'i', o: 'O', u: 'u' };
  function openly(word) {
    const w = word.replace(/['’ʻ]/g, '');
    if (!/^(?:(?:[bdfghjklmnprstvwyz]|ch|sh|ts|ng|ky|ry)?[aeiou]+)+n?$/.test(w) || (w.match(/[aeiou]/g) || []).length < 3) return null;
    const bits = w.match(/ch|sh|ts|ng|[a-z]/g);
    const out = [];
    for (const [i, b] of bits.entries()) {
      if (/[aeiou]/.test(b)) {
        if (b === bits[i - 1] && out.length) continue; // a long vowel is one
        out.push({ v: true, s: b === 'e' && i === bits.length - 1 ? 'A' : PLAIN[b] });
      } else out.push({ v: false, s: { ch: 'ʧ', sh: 'ʃ', ts: 'ts', ng: 'ŋ', g: 'ɡ', j: 'ʤ', r: 'ɹ', y: 'j' }[b] || b });
    }
    // Two vowels that run together
    for (let i = 0; i + 1 < out.length; i++) { const two = out[i].s + out[i + 1].s; const one = { ɑi: 'I', ɑu: 'W', ɑO: 'W', ɛi: 'A' }[two]; if (one && out[i].v && out[i + 1].v) out.splice(i, 2, { v: true, s: one }); }
    const sung = out.map((x, i) => (x.v ? i : -1)).filter((i) => i >= 0);
    const strong = sung.length > 1 ? sung[sung.length - (/[IWYA]/.test(out[sung[sung.length - 1]].s) && !/e$/.test(w) || /n$/.test(w) ? 1 : 2)] : sung[0];
    return out.map((x, i) => (i === strong ? 'ˈ' : '') + x.s).join('');
  }

  function open(words, rules) {
    const known = new Map(words.split('\n').map((l) => l.split('\t')));
    const table = new Map(rules.split('\n').map((l) => l.split('\t')));
    const CTX = [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [4, 4]];
    // Letter by letter, each by the longest stretch around it that the list knows.
    function letters(w) {
      const s = `####${w}####`;
      const out = [];
      for (let i = 4; i < s.length - 4; i++) {
        for (let q = CTX.length - 1; q >= 0; q--) {
          const v = table.get(`${q}${s.slice(i - CTX[q][0], i)}|${s[i]}|${s.slice(i + 1, i + 1 + CTX[q][1])}`);
          if (v != null) { if (v) out.push(...v.split(' ')); break; }
        }
      }
      const main = out.findIndex((x) => x[0] === 'ˈ');
      out.forEach((x, i) => { if (x[0] === 'ˈ' && i !== main) out[i] = 'ˌ' + x.slice(1); });
      if (main < 0) { const at = [out.findIndex((x) => x[0] === 'ˌ'), out.findIndex((x) => VOWEL.test(x) && x[0] !== 'ə'), out.findIndex((x) => VOWEL.test(x))].find((i) => i >= 0); if (at != null) out[at] = 'ˈ' + out[at].replace('ˌ', '').replace('ə', 'ʌ'); }
      return out.join('').replace(/([^ˈˌ])\1/g, '$1');
    }
    const ends = (p) => (/[ptkfθ]$/.test(p) ? p + 's' : /[szʃʒʧʤ]$/.test(p) ? p + 'ᵻz' : p + 'z');
    /* One word or name, without a stop. */
    function word(raw) {
      const w = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/’/g, "'");
      if (OWN[w.toLowerCase()]) return OWN[w.toLowerCase()];
      if (/^\d+$/.test(w)) return count(+w).split(' ').map(word).join(' ');
      const plain = w.includes('-') && w === w.toLowerCase() && w.split('-').every((x) => known.has(x)); // cross-court is two words, not a name written by ear
      const heard = !plain && byEar(w);
      if (heard) return heard;
      if (w.includes('-')) return w.split('-').filter(Boolean).map(word).join(' ');
      if (/^[A-Z]\.$/.test(w) || (/^[A-Z]$/.test(w) && w !== 'A' && w !== 'I')) return LETTER[w[0]];
      const low = w.toLowerCase().replace(/[^a-z']/g, '');
      if (!low) return '';
      // Two to five capitals are read out, unless they are a word.
      if (/^[A-Z]{2,5}$/.test(w) && !(w.length > 3 && known.has(low) && /[AEIOUY]/.test(w))) return [...w].map((c) => LETTER[c]).map((x, i, l) => (i === l.length - 1 ? x : x.replace('ˈ', 'ˌ'))).join('');
      if (known.has(low)) return known.get(low);
      const bare = low.replace(/'s$|s'$/, '');
      if (bare !== low && bare) return ends(word(bare));
      const mc = low.match(/^(mc|mac)([a-z]{3,})$/);
      if (mc && /^Ma?c[A-Z]/.test(w)) return 'mək' + word(mc[2]);
      const o = low.match(/^(o|d|de|da|di|la|le|van|von)'([a-z]{3,})$/);
      if (o) return ({ o: 'O', d: 'd' }[o[1]] || word(o[1]).replace('ˈ', '')) + word(o[2]);
      // Ridgeline, Stonebrook: a word and a well known ending, each said as it is. That gets half as many sounds wrong as going by the letters.
      const tail = TAILS.find((x) => low.length > x.length + 2 && low.endsWith(x) && known.has(low.slice(0, -x.length)));
      if (tail) return known.get(low.slice(0, -tail.length)) + (tail === 'land' ? 'lənd' : known.get(tail).replace('ˈ', 'ˌ'));
      return openly(low) || letters(low.replace(/'/g, ''));
    }
    const WEAK = { a: () => 'ɐ', the: (v) => (v ? 'ði' : 'ðə'), to: (v) => (v ? 'tʊ' : 'tə'), and: () => 'ænd', an: () => 'ɐn' };
    /* A whole line: its words, with the stops that give it its tune. */
    function sounds(text) {
      const bits = text.replace(/(\d)\s*[–-]\s*(\d)/g, '$1 $2').replace(/#(\d)/g, 'number $1').replace(/\b([A-Z])&([A-Z])\b/g, '$1. and $2.').replace(/&/g, ' and ').replace(/\bSt\. (?=[A-Z])/g, 'Saint ').replace(/[“”"()]/g, '').match(/[^\s,.!?;:—…]+\.?(?=[A-Z]\.)|[^\s,.!?;:—…]+|[,.!?;:—…]/g) || [];
      const said = [];
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        if (/^[,.!?;:—…]$/.test(b)) { said.unshift(b); continue; }
        const after = said.find((x) => !/^[,.!?;:—…]$/.test(x)) || '';
        const f = WEAK[b.toLowerCase()];
        const p = /^[A-Z]\.$/.test(b) ? word(b) : f && !(b === 'A' && i > 0) ? f(VOWEL.test((after.replace(/[ˈˌ]/g, '') || ' ')[0])) : word(b);
        if (p) said.unshift(p);
      }
      return said.reduce((s, x) => (/^[,.!?;:—…]$/.test(x) ? s.replace(/[,.!?;:—…]$/, '') + x : s ? `${s} ${x}` : x), '');
    }
    return { sounds, word, letters, known };
  }

  VB.speech = { open, byEar, openly, count };
})(typeof window !== 'undefined' ? window : globalThis);
