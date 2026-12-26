/* Vocabulary: every tag a coach can pick, with its keyboard key. */
(function (root) {
  const VB = (root.VB = root.VB || {});

  VB.APP_NAME = 'Side Out';

  VB.SHOTS = [
    { id: 'line', label: 'Line', key: 'l' },
    { id: 'cross', label: 'Cross', key: 'c' },
    { id: 'tip', label: 'Tip', key: 't' },
    { id: 'roll', label: 'Roll', key: 'r' },
    { id: 'tool', label: 'Tool', key: 'o' },
    // Only from stats files: a hard ball whose direction the file does not settle.
    { id: 'hard', label: 'Hard', fromFile: true, name: 'Hard hit, direction not known' },
  ];

  // Tips and rolls are charted together as off-speed; tables still list them apart.
  VB.SHOT_GROUPS = [
    { id: 'line', label: 'Line', color: '#2f6fb5', shots: ['line'] },
    { id: 'cross', label: 'Cross', color: '#d99a00', shots: ['cross'] },
    { id: 'off', label: 'Off-speed', color: '#1f9e86', shots: ['tip', 'roll'] },
    { id: 'tool', label: 'Tool', color: '#a8447f', shots: ['tool'] },
    { id: 'hard', label: 'Hard, no direction', color: '#a39b94', shots: ['hard'] },
  ];

  VB.RESULTS = [
    { id: 'kill', label: 'Kill', key: 'k' },
    { id: 'error', label: 'Error', key: 'e' },
    { id: 'blocked', label: 'Blocked', key: 'b' },
    { id: 'dug', label: 'Dug', key: 'd' },
  ];

  VB.PASSES = [
    { id: 3, label: '3', key: '3', name: 'Perfect pass' },
    { id: 2, label: '2', key: '2', name: 'Good pass' },
    { id: 1, label: '1', key: '1', name: 'Poor pass' },
    { id: 0, label: '0', key: '0', name: 'Overpass or scramble' },
  ];

  VB.SETTER_ROWS = [
    { id: 'F', label: 'Front', key: 'f' },
    { id: 'B', label: 'Back', key: 'b' },
  ];

  VB.PHASES = [
    { id: 'first', label: 'First ball', short: '1st', name: 'The attack straight off serve receive' },
    { id: 'trans', label: 'Transition', short: 'Tr', name: 'Any attack after that' },
  ];

  VB.POSITIONS = [
    { id: 'OH', label: 'OH', key: 'o', name: 'Outside', plural: 'Outsides' },
    { id: 'MB', label: 'MB', key: 'm', name: 'Middle', plural: 'Middles' },
    { id: 'OPP', label: 'OPP', key: 'p', name: 'Opposite', plural: 'Opposites' },
    { id: 'S', label: 'S', key: 's', name: 'Setter', plural: 'Setters' },
    { id: 'DS', label: 'DS/L', key: 'd', name: 'Back row', plural: 'Back row' },
  ];

  // One color each, wherever a lane or the players who hit there show up. Picked so they stay apart for color-blind readers too.
  VB.LANES = [
    { id: 'left', label: 'Left', color: '#009c82' },
    { id: 'middle', label: 'Middle', color: '#6a45c2' },
    { id: 'right', label: 'Right', color: '#d99a00' },
    { id: 'back', label: 'Back row', color: '#b83280' },
  ];
  VB.NO_LANE = '#7d746c';
  VB.laneColor = (id) => (VB.LANES.find((l) => l.id === id) || { color: VB.NO_LANE }).color;
  VB.posColor = (pos) => VB.laneColor({ OH: 'left', MB: 'middle', OPP: 'right', DS: 'back', L: 'back' }[pos]);

  VB.DEFAULT_SET_TYPES = [
    { id: '4', key: '4', name: 'High outside', lane: 'left' },
    { id: 'Go', key: 'g', name: 'Fast outside', lane: 'left' },
    { id: '1', key: '1', name: 'Quick middle', lane: 'middle' },
    { id: '31', key: '3', name: 'Gap quick', lane: 'middle' },
    { id: 'Slide', key: 's', name: 'Slide behind setter', lane: 'right' },
    { id: 'Pipe', key: 'p', name: 'Back row middle', lane: 'back' },
    { id: 'D', key: 'd', name: 'Back row right', lane: 'back' },
    { id: '5', key: '5', name: 'High right side', lane: 'right' },
    { id: 'Dump', key: 'u', name: 'Setter attack', lane: 'middle' },
    { id: 'Other', key: 'o', name: 'Free swing, broken play', lane: '' },
  ];

  VB.DEFAULT_SETTINGS = {
    setTypes: VB.DEFAULT_SET_TYPES,
    minN: 10, // below this many attempts a rate is flagged as a small sample
    pre: 4, // seconds of video before contact in a clip
    post: 2.5, // seconds after contact
    pauseOnTag: true,
    autoRotate: true,
  };

  // How a set is said in a sentence or a table: "1 set", "Go set", but just "Pipe".
  VB.setName = (id) => (/^(\d+|Go|X|D|Left|Right|Back 1)$/.test(id) ? `${id} set` : id);
  VB.byId = (list, id) => list.find((x) => x.id === id) || null;
  VB.label = (list, id) => (VB.byId(list, id) || { label: id == null ? '' : String(id) }).label;
})(typeof window !== 'undefined' ? window : globalThis);
