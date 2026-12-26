/*
 * NCAA Division 1 women's volleyball: which conference each school plays in, 2026 season.
 * Stats files write a school's full name ("University of California, Los Angeles"), coaches the short one ("UCLA"),
 * so each school is listed by its short name, then "=", then the other names it goes by. "University", "of", "at", "the",
 * "and" and punctuation do not count, so those are left out. A name is only taken when all of it matches: a school that is
 * not on the list belongs to no conference until the coach picks one.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const SEASON = 2026;
  const TABLE = [
    ['acc', 'ACC', 'Boston College; California = California Berkeley, UC Berkeley, Cal; Clemson; Duke; Florida State; Georgia Tech = Georgia Institute Technology; Louisville; Miami = Miami Florida, Miami FL; NC State = North Carolina State, North Carolina State Raleigh; North Carolina = North Carolina Chapel Hill, UNC, UNC Chapel Hill; Notre Dame; Pitt = Pittsburgh, Pittsburgh Pittsburgh; SMU = Southern Methodist; Stanford; Syracuse; Virginia; Virginia Tech = Virginia Polytechnic Institute State, Virginia Polytechnic Institute; Wake Forest'],
    ['ae', 'America East', 'Binghamton = SUNY Binghamton, State New York Binghamton, Binghamton State New York; Bryant; New Hampshire; NJIT = New Jersey Institute Technology; UAlbany = Albany, SUNY Albany, State New York Albany, Albany State New York, Albany NY; UMBC = Maryland Baltimore County'],
    ['aac', 'American', 'Charlotte = North Carolina Charlotte, UNC Charlotte; East Carolina; Florida Atlantic = FAU; Memphis; North Texas; Rice; South Florida; Temple; Tulane = Tulane Louisiana; Tulsa; UAB = Alabama Birmingham; UTSA = Texas San Antonio, UT San Antonio; Wichita State'],
    ['asun', 'ASUN', 'Bellarmine; FGCU = Florida Gulf Coast; Jacksonville; Lipscomb; North Florida; Queens = Queens Charlotte, Queens NC, Queens North Carolina; Stetson; West Florida'],
    ['a10', 'Atlantic 10', 'Davidson = Davidson College; Dayton; Duquesne = Duquesne Holy Spirit; Fordham; George Mason; George Washington; Loyola Chicago; Rhode Island; Saint Louis; VCU = Virginia Commonwealth'],
    ['b12', 'Big 12', 'Arizona; Arizona State = Arizona State Tempe; Baylor; BYU = Brigham Young, Brigham Young Provo, Brigham Young Utah; Cincinnati; Colorado = Colorado Boulder; Houston; Iowa State; Kansas; Kansas State; TCU = Texas Christian; Texas Tech; UCF = Central Florida; Utah; West Virginia'],
    ['bige', 'Big East', 'Butler; Creighton; DePaul; Georgetown; Marquette; Providence = Providence College; Seton Hall; St. John’s = St Johns New York, St Johns NY; UConn = Connecticut; Villanova; Xavier = Xavier Ohio'],
    ['bsky', 'Big Sky', 'Eastern Washington; Idaho; Idaho State; Montana; Montana State = Montana State Bozeman; Northern Arizona; Northern Colorado; Portland State; Southern Utah; Utah Tech = Dixie State; Weber State'],
    ['bsouth', 'Big South', 'Charleston Southern; Gardner-Webb; High Point; Presbyterian = Presbyterian College; Radford; UNC Asheville = North Carolina Asheville; USC Upstate = South Carolina Upstate; Winthrop'],
    ['b1g', 'Big Ten', 'Illinois = Illinois Urbana Champaign, Illinois Champaign, Illinois Urbana; Indiana = Indiana Bloomington; Iowa; Maryland = Maryland College Park; Michigan = Michigan Ann Arbor; Michigan State; Minnesota = Minnesota Twin Cities, Minnesota Minneapolis; Nebraska = Nebraska Lincoln; Northwestern; Ohio State; Oregon; Penn State = Pennsylvania State; Purdue = Purdue West Lafayette; Rutgers = Rutgers New Brunswick, Rutgers State New Jersey, Rutgers State New Jersey New Brunswick, Rutgers New Jersey; UCLA = California Los Angeles; USC = Southern California; Washington = Washington Seattle; Wisconsin = Wisconsin Madison'],
    ['bigwest', 'Big West', 'Cal Poly = California Polytechnic State, California Polytechnic State San Luis Obispo, Cal Poly San Luis Obispo, Cal Poly SLO; Cal State Bakersfield; Cal State Fullerton; California Baptist = Cal Baptist; CSUN = Cal State Northridge; Long Beach State = Cal State Long Beach; Sacramento State = Cal State Sacramento; UC Irvine = California Irvine; UC Riverside = California Riverside; UC San Diego = California San Diego, UCSD; UC Santa Barbara = California Santa Barbara, UCSB; Utah Valley = Utah Valley State'],
    ['caa', 'CAA', 'Campbell; Charleston = College Charleston, College Charleston South Carolina, Charleston South Carolina, Charleston SC; Elon; Hampton; Hofstra; North Carolina A&T = North Carolina A&T State, North Carolina Agricultural Technical State; Northeastern; Stony Brook = SUNY Stony Brook, State New York Stony Brook, Stony Brook State New York; Towson; UNCW = North Carolina Wilmington, UNC Wilmington; William & Mary = College William Mary'],
    ['cusa', 'Conference USA', 'Delaware; FIU = Florida International; Jacksonville State; Kennesaw State; Liberty; Middle Tennessee = Middle Tennessee State; Missouri State = Missouri State Springfield, Southwest Missouri State; New Mexico State = New Mexico State Las Cruces; Sam Houston = Sam Houston State; Western Kentucky = WKU'],
    ['horizon', 'Horizon', 'Cleveland State; Green Bay = Wisconsin Green Bay; IU Indy = Indiana Indianapolis, Indiana Purdue Indianapolis, IUPUI, IU Indianapolis; Milwaukee = Wisconsin Milwaukee; Northern Illinois; Northern Kentucky; Oakland = Oakland Michigan; Purdue Fort Wayne = Indiana Purdue Fort Wayne, IPFW; Robert Morris = Robert Morris Pennsylvania; Wright State; Youngstown State'],
    ['ivy', 'Ivy League', 'Brown; Columbia = Columbia Barnard, Columbia Barnard College, Columbia City New York; Cornell; Dartmouth = Dartmouth College; Harvard; Penn = Pennsylvania; Princeton; Yale'],
    ['mac', 'MAC', 'Akron; Ball State; Bowling Green = Bowling Green State; Buffalo = SUNY Buffalo, State New York Buffalo, Buffalo State New York; Central Michigan; Eastern Michigan; Kent State = Kent State Kent, Kent; Miami (OH) = Miami University, Miami Ohio, Miami University Ohio, Miami Oxford, Miami University Oxford, Miami University Oxford Ohio; Ohio; Toledo; Western Michigan'],
    ['meac', 'MEAC', 'Coppin State; Delaware State; Howard; Maryland Eastern Shore = UMES; Morgan State; Norfolk State; North Carolina Central = NC Central; South Carolina State = SC State'],
    ['metro', 'Metro', 'Canisius = Canisius College; Fairfield; Iona = Iona College; Manhattan = Manhattan College; Marist = Marist College; Merrimack = Merrimack College; Niagara; Quinnipiac; Rider; Sacred Heart; Saint Peter’s = St Peters College; Siena = Siena College'],
    ['mvc', 'Missouri Valley', 'Belmont; Bradley; Drake; Evansville; Illinois State; Indiana State; Murray State; Northern Iowa = UNI; Southern Illinois = Southern Illinois Carbondale; UIC = Illinois Chicago; Valparaiso = Valpo'],
    ['mw', 'Mountain West', 'Air Force = United States Air Force Academy, US Air Force Academy, Air Force Academy; Grand Canyon; Hawai‘i = Hawaii Manoa; Nevada = Nevada Reno; New Mexico; San José State; UC Davis = California Davis; UNLV = Nevada Las Vegas; UTEP = Texas El Paso, UT El Paso; Wyoming'],
    ['nec', 'NEC', 'Central Connecticut = Central Connecticut State; Chicago State; FDU = Fairleigh Dickinson, Fairleigh Dickinson Metropolitan, Fairleigh Dickinson Teaneck; Le Moyne = Le Moyne College; LIU = Long Island, LIU Brooklyn, Long Island Brooklyn; Mercyhurst; New Haven; Stonehill = Stonehill College'],
    ['ovc', 'OVC', 'Eastern Illinois; Lindenwood = Lindenwood Missouri; Morehead State; SIUE = Southern Illinois Edwardsville, SIU Edwardsville; Southeast Missouri = Southeast Missouri State; Southern Indiana; Tennessee State; UT Martin = Tennessee Martin; Western Illinois'],
    ['pac12', 'Pac-12', 'Boise State; Colorado State = Colorado State Fort Collins; Fresno State = Cal State Fresno; Gonzaga; Oregon State; San Diego State; Texas State = Texas State San Marcos; Utah State; Washington State'],
    ['patriot', 'Patriot League', 'American = American DC; Army West Point = Army, United States Military Academy, US Military Academy, United States Military Academy West Point; Bucknell; Colgate; Holy Cross = College Holy Cross; Lafayette = Lafayette College; Lehigh; Loyola Maryland; Navy = United States Naval Academy, US Naval Academy, Naval Academy'],
    ['sec', 'SEC', 'Alabama = Alabama Tuscaloosa; Arkansas = Arkansas Fayetteville; Auburn; Florida; Georgia; Kentucky; LSU = Louisiana State, Louisiana State Baton Rouge, Louisiana State Agricultural Mechanical College; Mississippi State; Missouri = Missouri Columbia; Oklahoma = Oklahoma Norman; Ole Miss = Mississippi; South Carolina = South Carolina Columbia; Tennessee = Tennessee Knoxville; Texas = Texas Austin; Texas A&M = Texas A&M College Station; Vanderbilt'],
    ['socon', 'SoCon', 'Chattanooga = Tennessee Chattanooga; ETSU = East Tennessee State; Furman; Mercer; Samford; Tennessee Tech = Tennessee Technological; The Citadel = Citadel Military College South Carolina; UNC Greensboro = North Carolina Greensboro, UNCG; Western Carolina; Wofford = Wofford College'],
    ['slc', 'Southland', 'East Texas A&M = Texas A&M Commerce; Houston Christian = Houston Baptist, HCU; Incarnate Word = UIW; Lamar; LSU New Orleans = New Orleans, Louisiana State New Orleans; McNeese = McNeese State; Nicholls = Nicholls State; Northwestern State = Northwestern State Louisiana; Southeastern Louisiana; Stephen F. Austin = Stephen F Austin State, SFA; Texas A&M-Corpus Christi; UTRGV = Texas Rio Grande Valley, UT Rio Grande Valley, Texas Pan American'],
    ['summit', 'Summit League', 'Kansas City = Missouri Kansas City, UMKC; North Dakota; North Dakota State; Omaha = Nebraska Omaha; Oral Roberts; South Dakota; South Dakota State; St. Thomas = St Thomas Minnesota, St Thomas MN, St Thomas St Paul'],
    ['sbc', 'Sun Belt', 'App State = Appalachian State; Arkansas State = Arkansas State Jonesboro; Coastal Carolina; Georgia Southern; Georgia State; James Madison; Louisiana = Louisiana Lafayette, UL Lafayette; Louisiana Tech = Louisiana Technical; Marshall; Old Dominion; South Alabama; Southern Miss = Southern Mississippi; Troy = Troy State; ULM = Louisiana Monroe, UL Monroe'],
    ['swac', 'SWAC', 'Alabama A&M; Alabama State; Alcorn State; Arkansas-Pine Bluff; Bethune-Cookman; Florida A&M = Florida Agricultural Mechanical; Grambling State = Grambling; Jackson State; Mississippi Valley State; Prairie View A&M; Southern = Southern Baton Rouge, Southern A&M College, Southern A&M; Texas Southern'],
    ['uac', 'United Athletic', 'Abilene Christian; Austin Peay = Austin Peay State; Central Arkansas; Eastern Kentucky; Little Rock = Arkansas Little Rock; North Alabama; Tarleton State; UT Arlington = Texas Arlington; West Georgia'],
    ['wcc', 'WCC', 'Denver; LMU = Loyola Marymount; Pacific; Pepperdine; Portland; Saint Mary’s = St Marys College California, St Marys California, St Marys CA, St Marys College; San Diego; San Francisco; Santa Clara; Seattle U = Seattle'],
  ];
  // Other schools whose names read like one of the above once "University" is left out.
  const OTHERS = ['Washington University', 'University of Charleston', 'Pacific University', 'St Marys University', 'University of Northwestern', 'St Thomas University'];

  /* A name down to the words that tell schools apart. */
  function words(name) {
    const w = String(name || '').normalize('NFD').replace(/[\u0300-\u036f'’‘ʻ`.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
      .filter((x) => !['the', 'of', 'at', 'in', 'and'].includes(x)).map((x) => (x === 'saint' ? 'st' : x));
    const t = w.map((x, i) => (x === 'st' && i && w[i - 1] !== 'mount' && (i === w.length - 1 || w[i + 1] === 'university') ? 'state' : x)).join(' ');
    return t.replace(/^(california state|csu) (?=university|\w)/, 'cal state ').replace(/( main)? campus$/, '');
  }
  const bare = (t) => t.split(' ').filter((x) => x !== 'university').join(' ');

  const CONFERENCES = TABLE.map(([id, name, teams]) => ({ id, name, teams: teams.split(';').map((t) => t.split('=')[0].trim()) }));
  const byId = new Map(CONFERENCES.map((c) => [c.id, c]));
  const known = new Map(OTHERS.map((n) => [words(n), null]));
  for (const [conf, , teams] of TABLE) {
    for (const t of teams.split(';')) {
      const [name, also] = t.split('=').map((x) => x.trim());
      const school = { name, conf };
      for (const n of [name, ...(also ? also.split(',') : [])]) {
        const k = words(n);
        if (known.has(k) && known.get(k) !== school) throw new Error(`Two schools go by ${n}`);
        known.set(k, school);
      }
    }
  }
  const seen = new Map();
  /* The school a name stands for, or null. */
  function school(name) {
    if (!seen.has(name)) { const k = words(name); seen.set(name, (known.has(k) ? known.get(k) : known.get(bare(k))) || null); }
    return seen.get(name);
  }

  /* What the files called a team says more than the name on screen, which may have lost a word. */
  const schoolsOf = (team) => { const files = (team.fileNames || []).map(school).filter(Boolean); return [...new Set(files.length ? files : [school(team.name)].filter(Boolean))]; };
  const schoolOf = (team) => schoolsOf(team)[0] || null;
  /* A team's conference: the coach's choice, or the list's. '' is none. */
  const of = (team) => (team.conf != null ? (byId.has(team.conf) ? team.conf : '') : (schoolOf(team) || { conf: '' }).conf);
  const NONE = 'No conference';
  const label = (id) => (byId.has(id) ? byId.get(id).name : NONE);

  /* Teams in their conferences: `first` leads, the rest by name, and those without one come last. */
  function group(teams, first) {
    const g = new Map();
    for (const t of teams) { const id = of(t); if (!g.has(id)) g.set(id, []); g.get(id).push(t); }
    return [...g].map(([id, list]) => ({ id, name: label(id), teams: list.sort((a, b) => a.name.localeCompare(b.name)) }))
      .sort((a, b) => (!a.id) - (!b.id) || (b.id === first) - (a.id === first) || a.name.localeCompare(b.name));
  }

  /* Typed letters against a team: its name, and every name it is known by. The best fit comes first. */
  function find(teams, typed) {
    const q = words(typed);
    if (!q) return [];
    const also = (t) => { const s = schoolOf(t); return s ? [s.name, ...[...known].filter(([, x]) => x === s).map(([k]) => k)] : []; };
    const fit = (t) => {
      const names = [t.name, ...(t.fileNames || []), ...also(t)].map(words);
      const caps = [t.name, ...(t.fileNames || [])].map((n) => n.replace(/[^\p{L} ]/gu, '').split(/ +/).filter((x) => /^\p{Lu}/u.test(x)).map((x) => x[0]).join('').toLowerCase());
      const own = words(t.name);
      if (own === q || names.includes(q)) return 0;
      if (own.startsWith(q)) return 1;
      if (names.some((n) => n.startsWith(q)) || caps.includes(q)) return 2;
      const parts = q.split(' ');
      return names.some((n) => parts.every((p) => n.split(' ').some((x) => x.startsWith(p)))) ? 3 : null;
    };
    return teams.map((t) => ({ t, k: fit(t) })).filter((x) => x.k != null).sort((a, b) => a.k - b.k || a.t.name.localeCompare(b.t.name)).map((x) => x.t);
  }

  VB.conf = { SEASON, CONFERENCES, NONE, school, schoolOf, schoolsOf, of, label, group, find, words };
})(typeof window !== 'undefined' ? window : globalThis);
