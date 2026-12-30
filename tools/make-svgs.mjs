// Builds the animated SVG graphics used by README.md and writes them to assets/.
// GitHub shows SVGs as images: CSS and SMIL animation work, JavaScript does not,
// so every motion here is a declarative <animate>/<animateMotion> loop.
//
// Look: GitHub's own colours (Primer), no gradients or glow. The name and logo are painted
// in contribution-graph squares, so they feel native to the profile page.
// Every graphic is written twice: name.svg (light mode) and name-dark.svg (dark mode);
// the README picks the right one with <picture> and prefers-color-scheme.
//
// To change any wording or number: edit it below, then run
//   node tools/make-svgs.mjs
// and commit the regenerated files in assets/.
import fs from 'node:fs';

const OUT = new URL('../assets/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true });

// GitHub's light and dark colours. L is the five-step contribution scale (none → most).
const THEMES = {
  light: {
    bg: '#ffffff', panel: '#f6f8fa', edge: '#d0d7de', node: '#afb8c1', text: '#1f2328', mute: '#59636e',
    accent: '#1a7f37', link: '#0969da', warn: '#9a6700',
    L: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
  },
  dark: {
    bg: '#0d1117', panel: '#161b22', edge: '#30363d', node: '#3d444d', text: '#e6edf3', mute: '#8d96a0',
    accent: '#3fb950', link: '#4493f8', warn: '#d29922',
    L: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
  },
};
// The palette in use while a graphic is drawn (switched per theme at the bottom of the file).
const C = { ...THEMES.light };

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r3 = n => Math.round(n * 1000) / 1000;

// Small seeded random numbers, so the "commit" pattern is the same on every build.
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

// Wraps a body in a complete SVG document with an accessible title.
const svg = (w, h, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" fill="none">
<title>${esc(label)}</title>
${body}
</svg>
`;

// Step-by-step (discrete) animation from a list of [time 0..1, value] pairs.
function steps(attr, list, T) {
  if (list[0][0] !== 0) list = [[0, list[0][1]], ...list];
  return `<animate attributeName="${attr}" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${list.map(p => r3(p[1])).join(';')}" keyTimes="${list.map(p => r3(p[0])).join(';')}"/>`;
}

// Width steps that "type" n characters between t0 and t1, hold, then optionally erase.
function typing(n, cw, t0, t1, erase) {
  const list = [[0, 0]];
  for (let k = 0; k <= n; k++) list.push([t0 + (t1 - t0) * (k / n), k * cw]);
  if (erase) for (let k = n; k >= 0; k--) list.push([erase[0] + (erase[1] - erase[0]) * ((n - k) / n), k * cw]);
  // keyTimes must strictly increase for some browsers: nudge duplicates apart.
  for (let i = 1; i < list.length; i++) if (list[i][0] <= list[i - 1][0]) list[i][0] = list[i - 1][0] + 0.0005;
  return list;
}

// Opacity/colour that switches to `lit` during each [start, end] window of a T-second loop.
function windows(attr, base, lit, wins, T, edge = 0.004) {
  return windowsC(attr, base, wins.map(([s, e]) => [s, e, lit]), T, edge);
}
// Same, with a colour per window: [[start, end, colour], ...].
function windowsC(attr, base, wins, T, edge = 0.004) {
  const kt = [0], v = [base];
  for (const [s, e, c] of wins) { kt.push(s, s + edge, e - edge, e); v.push(base, c, c, base); }
  kt.push(1); v.push(base);
  return `<animate attributeName="${attr}" dur="${T}s" repeatCount="indefinite" values="${v.join(';')}" keyTimes="${kt.map(r3).join(';')}"/>`;
}

// A contribution square that travels along path #id during [s, e] of a T-second loop.
function packet(id, s, e, T, color, back = false, size = 8) {
  const a = r3(s), b = r3(e), kp = back ? '1;1;0;0' : '0;0;1;1';
  return `<rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="2" fill="${color}" opacity="0">
  <animateMotion dur="${T}s" repeatCount="indefinite" calcMode="linear" keyPoints="${kp}" keyTimes="0;${a};${b};1"><mpath href="#${id}" xlink:href="#${id}"/></animateMotion>
  <animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="0;${a};${r3(a + 0.005)};${r3(b - 0.005)};${b};1"/>
</rect>`;
}

// Pixel sprite: a list of strings, each character picks a colour ('.' is empty).
// Pixels of one character become one <path>, so each colour can be animated on its own.
function sprite(rows, x, y, px, colors, anims = {}) {
  const d = {};
  rows.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '.' || !colors[ch]) return;
    (d[ch] ||= []).push(`M${r3(x + c * px)} ${r3(y + r * px)}h${px}v${px}h-${px}z`);
  }));
  return Object.entries(d).map(([ch, p]) => `<path d="${p.join('')}" fill="${colors[ch]}">${anims[ch] || ''}</path>`).join('\n');
}

// Words drawn with a real typeface (Futura Bold), turned into pixel bitmaps by
// tools/name-bitmap.py. Re-run that script and paste its output here to change a word.
const BITMAPS = {
  Krishna: ["...............##.........##.....................", "##...##........##.........##.....................", "##..###...................##.....................", "##.###....................##.....................", "#####....##.##.##...####..#####...#####....###.##", "####.....#####.##..####...######..######..#######", "#####....##....##..##.....##..##..##..##..##..###", "##.##....##....##...###...##..##..##..##..##...##", "##.###...##....##.....##..##..##..##..##..##..###", "##..###..##....##..#####..##..##..##..##..#######", "##...###.##....##..####...##..##..##..##...###.##"],
  Nimmala: ["...........##...................................##.........", "##.....##..##...................................##.........", "###....##.......................................##.........", "####...##.......................................##.........", "#####..##..##..#####..##...#####..##....###.##..##...###.##", "##.###.##..##..##########..##########..#######..##..#######", "##.###.##..##..##..##..##..##..##..##..##..###..##..##..###", "##..#####..##..##..##..##..##..##..##..##...##..##..##...##", "##...####..##..##..##..##..##..##..##..##..###..##..##..###", "##....###..##..##..##..##..##..##..##..#######..##..#######", "##.....##..##..##..##..##..##..##..##...###.##..##...###.##"],
  Eurus: ["######....................................", "######....................................", "###.......................................", "###.....###..###..###.##..###..###...#####", "######..###..###..######..###..###..#####.", "######..###..###..####....###..###..###...", "###.....###..###..###.....###..###..#####.", "###.....###..###..###.....###..###...#####", "###.....###..###..###.....###..###..#..###", "######..########..###.....########..######", "######...######...###......######...#####."],
};

// Words "painted" into a contribution graph: a grid of empty GitHub squares, with the
// letter squares filling in green from left to right when the image loads, like commits landing.
// Letter squares of one column and shade share a <path>, which keeps the file small.
function paintedText(words, x0, y0, pitch, cell, lineGap, seed, gridId, startDelay = 0.2) {
  const rand = rng(seed);
  const maps = words.map(w => BITMAPS[w]);
  const cols = Math.max(...maps.map(m => m[0].length));
  const rows = maps.reduce((n, m) => n + m.length, 0) + lineGap * (maps.length - 1);
  const groups = new Map();
  let top = 0;
  maps.forEach((m, li) => {
    m.forEach((row, r) => [...row].forEach((b, c) => {
      if (b !== '#') return;
      const lvl = rand() < 0.45 ? 4 : 3;
      const key = `${li}:${c}:${lvl}`;
      if (!groups.has(key)) groups.set(key, { li, c, lvl, d: [] });
      groups.get(key).d.push(`M${x0 + c * pitch} ${y0 + (top + r) * pitch}h${cell}v${cell}h-${cell}z`);
    }));
    top += m.length + lineGap;
  });
  const letters = [...groups.values()].map(g => {
    const t = r3(startDelay + g.li * 0.35 + g.c * 0.014 + rand() * 0.08);
    return `<path d="${g.d.join('')}" fill="${C.L[0]}"><animate attributeName="fill" to="${C.L[g.lvl]}" begin="${t}s" dur="0.12s" fill="freeze"/></path>`;
  }).join('');
  const W = cols * pitch, H = rows * pitch;
  return {
    def: `<pattern id="${gridId}" x="${x0}" y="${y0}" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse"><rect width="${cell}" height="${cell}" rx="1" fill="${C.L[0]}"/></pattern>`,
    svg: `<rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="url(#${gridId})"/>${letters}`,
    width: W, height: H,
  };
}

// The hero name as a 3D block of contribution squares. Everything stays on GitHub's square grid;
// the depth comes only from contribution shades: letter faces are one shade, the squares one
// step up and to the right are the extrusion, in fainter shades: one for the tops and another
// for the right-hand sides, like light falling from the top left.
// On load each column drops in with a small bounce; afterwards a ripple runs through the
// letters every few seconds, with a glint on the top squares.
function droppedName(words, x0, y0, pitch, cell, lineGap, gridId, intro = 0.2) {
  const maps = words.map(w => BITMAPS[w]);
  const cols = Math.max(...maps.map(m => m[0].length)) + 1;
  const rows = maps.reduce((n, m) => n + m.length + 1, 0) + lineGap * (maps.length - 1);
  const W = cols * pitch, H = rows * pitch;
  const dark = C.bg === THEMES.dark.bg;
  // Dark mode: bright letter faces with faint extrusion. Light mode: a light top and a dark shadow side.
  const face = dark ? C.L[4] : C.L[3], topC = dark ? C.L[2] : C.L[1], sideC = dark ? C.L[1] : C.L[4], glint = dark ? '#7ee787' : '#40c463';
  const sq = (c, r) => `M${x0 + c * pitch} ${y0 + r * pitch}h${cell}v${cell}h-${cell}z`;
  const out = [];
  let top = 1; // one empty row on top for the extrusion
  maps.forEach((m, li) => {
    const on = (r, c) => r >= 0 && r < m.length && c >= 0 && c < m[r].length && m[r][c] === '#';
    const w = m[0].length + 1;
    for (let c = 0; c < w; c++) {
      const f = [], t = [], sd = [];
      for (let r = -1; r < m.length; r++) {
        if (on(r, c)) f.push(sq(c, top + r));
        else if (on(r + 1, c - 1)) (on(r + 1, c) ? t : sd).push(sq(c, top + r));
      }
      if (!f.length && !t.length && !sd.length) continue;
      const begin = r3(intro + li * 0.3 + c * 0.018);
      const a = r3((c / w) * 0.35 + li * 0.06);
      const glintAnim = base => `<animate attributeName="fill" values="${base};${base};${glint};${base};${base}" keyTimes="0;${a};${r3(a + 0.03)};${r3(a + 0.08)};1" begin="${r3(intro + 2.8)}s" dur="5s" repeatCount="indefinite"/>`;
      out.push(`<g opacity="0">
<animate attributeName="opacity" from="0" to="1" begin="${begin}s" dur="0.12s" fill="freeze"/>
<animateTransform attributeName="transform" type="translate" values="0 -70;0 5;0 0" keyTimes="0;0.72;1" calcMode="spline" keySplines="0.4 0 1 1;0 0 0.4 1" begin="${begin}s" dur="0.55s" fill="freeze"/>
<animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;0 0;0 -${pitch};0 0;0 0" keyTimes="0;${a};${r3(a + 0.03)};${r3(a + 0.07)};1" begin="${r3(intro + 2.8)}s" dur="5s" repeatCount="indefinite"/>
${sd.length ? `<path d="${sd.join('')}" fill="${sideC}"/>` : ''}${f.length ? `<path d="${f.join('')}" fill="${face}"/>` : ''}${t.length ? `<path d="${t.join('')}" fill="${topC}">${glintAnim(topC)}</path>` : ''}
</g>`);
    }
    top += m.length + 1 + lineGap;
  });
  return {
    def: `<pattern id="${gridId}" x="${x0}" y="${y0}" width="${pitch}" height="${pitch}" patternUnits="userSpaceOnUse"><rect width="${cell}" height="${cell}" rx="1.5" fill="${C.L[0]}"/></pattern>`,
    svg: `<rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="url(#${gridId})"/>${out.join('\n')}`,
    width: W, height: H,
  };
}

// 8×8 icons.
const ICONS = {
  search: ['.####...', '#....#..', '#....#..', '#....#..', '.####...', '.....##.', '......##', '.......#'],
  code: ['########', '#......#', '#.#....#', '#..#...#', '#.#.##.#', '#......#', '########', '........'],
  plug: ['..#..#..', '..#..#..', '.######.', '.######.', '.######.', '..####..', '...##...', '...##...'],
  db: ['.######.', '########', '#......#', '########', '#......#', '########', '.######.', '........'],
  bot: ['...##...', '..####..', '.#.##.#.', '.######.', '.#....#.', '.######.', '..#..#..', '..#..#..'],
  globe: ['..####..', '.#.##.#.', '#..##..#', '########', '#..##..#', '.#.##.#.', '..####..', '........'],
  clock: ['..####..', '.#....#.', '#..#...#', '#..#...#', '#..###.#', '#......#', '.#....#.', '..####..'],
  down: ['...##...', '...##...', '...##...', '...##...', '#..##..#', '.#.##.#.', '..####..', '...##...'],
  chart: ['#.......', '#.....#.', '#....#..', '#.#.#...', '#..#....', '#.......', '########', '........'],
  phone: ['##......', '###.....', '###.....', '.##.....', '..##....', '...##.##', '....####', '.....###'],
  person: ['..####..', '.######.', '.#.##.#.', '.######.', '..####..', '...##...', '.######.', '########'],
};

// A plain GitHub-style box (6px corners, 1px border).
const box = (x, y, w, h, extra = '', fill = C.panel) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${fill}" stroke="${C.edge}">${extra}</rect>`;
const card = (W, H) => `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="${C.bg}" stroke="${C.edge}"/>`;

// ---------------------------------------------------------------------------
// 1. Hero: name painted in contribution squares on the left; a general agent
//    loop on the right (goal → plan → tool calls → reflect → eval gate → ship).
// ---------------------------------------------------------------------------
function hero() {
  const W = 1200, H = 580, T = 12;
  const cx = 885, cy = 230, R = 140;

  const name = droppedName(['Krishna', 'Nimmala'], 34, 52, 9, 7.5, 2, 'nameGrid');
  const chips = [['Multi-agent systems', 'Tool use & MCP', 'RAG & memory'], ['Voice agents', 'Evals & guardrails']];
  const chipSvg = chips.map((row, ri) => {
    let x = 40;
    return row.map(t => {
      const w = Math.round(t.length * 7.2 + 24), y = 384 + ri * 40;
      const s = `<rect x="${x}" y="${y}" width="${w}" height="28" rx="14" fill="${C.bg}" stroke="${C.edge}"/><text x="${x + w / 2}" y="${y + 18.5}" text-anchor="middle" font-family="${SANS}" font-size="13" fill="${C.text}">${esc(t)}</text>`;
      x += w + 10;
      return s;
    }).join('');
  }).join('\n');
  const tag = '$ plan → act → observe → reflect → ship';
  const cw = 10.8, T2 = 9;
  const ty = typing(tag.length, cw, 0.04, 0.42, [0.88, 0.97]);

  const tools = [
    { a: -90, icon: 'search', label: 'web search', call: 'web.search()' },
    { a: -30, icon: 'code', label: 'code exec', call: 'code.exec()' },
    { a: 30, icon: 'plug', label: 'MCP tools', call: 'mcp.crm.lookup()' },
    { a: 90, icon: 'db', label: 'memory', call: 'memory.recall()' },
    { a: 150, icon: 'bot', label: 'sub-agents', call: 'spawn(sub_agent)' },
    { a: -150, icon: 'globe', label: 'APIs', call: 'api.fetch()' },
  ].map(t => ({ ...t, x: r3(cx + R * Math.cos((t.a * Math.PI) / 180)), y: r3(cy + R * Math.sin((t.a * Math.PI) / 180)) }));

  // Timeline (fractions of the loop).
  const P = { inS: 0.01, inE: 0.06, planS: 0.06, planE: 0.16, toolS: 0.16, w: 0.085 };
  const call = i => { const s = P.toolS + i * P.w, w = P.w; return { s, outE: s + 0.45 * w, litS: s + 0.4 * w, litE: s + 0.73 * w, backS: s + 0.53 * w, backE: s + 0.94 * w, e: s + w }; };
  const refS = P.toolS + tools.length * P.w, refE = refS + 0.1;
  const gateIn = [refE, refE + 0.06], gateLit = [refE + 0.06, 0.975], shipOut = [refE + 0.09, refE + 0.15];

  const unit = t => { const dx = t.x - cx, dy = t.y - cy, l = Math.hypot(dx, dy); return [dx / l, dy / l]; };
  const toolPaths = tools.map((t, i) => {
    const [ux, uy] = unit(t);
    return `<path id="t${i}" d="M${r3(cx + ux * 46)} ${r3(cy + uy * 46)} L${r3(t.x - ux * 26)} ${r3(t.y - uy * 26)}"/>`;
  });
  const flowPaths = [`<path id="gin" d="M686 ${cy} L840 ${cy}"/>`, `<path id="gout" d="M930 ${cy} L1090 ${cy}"/>`, `<path id="ship" d="M1150 ${cy} L1188 ${cy}"/>`];

  // K7, the robot dinosaur from the portfolio site (same 26-wide pixel drawing), standing in as the orchestrator.
  const robot = sprite([
    '.................aa.......',
    '.................aa.......',
    '.................hh.......',
    '..............hhhhhhhhhh..',
    '.............hhhhhhhhhhhh.',
    '.............hhhbbeebbhhh.',
    '.............hhbbbeebbbhh.',
    '.............hhbbbeebbbhh.',
    '.............hhhbbbbbbhhh.',
    '.............hhhhhhhhhhhh.',
    '..............hhhhmmmmmmm.',
    '..........h..hhhhhhhhh....',
    '........hh.hhhhhhhhhhh....',
    '......h.hhhhhhhhhhhh......',
    '.....h.hhhhhhhhhh.........',
    '.....hhhhhhhhhhhhh........',
    '......hhhhhhhhhhhhddd.....',
    '....h.hhhhhhhhhhhh..h.....',
    '...hhhhhhhhhhhhhhh........',
    '..hhhhhhhhhhhhhhhh........',
    '.hhhhhhhhhhhhhhhhd........',
    'hhhhhhhhhhhhhhhhdd........',
    'hhhh...hhhhhhhhdd.........',
    '........hhhhhhdd..........',
    '........ddd..ddd..........',
    '........ddd..ddd..........',
    '........ddd..ddd..........',
    '........ddd..ddd..........',
    '........hhhhhhhhhh........',
  ], cx - 39, cy - 47, 3, { a: C.accent, h: C.text, d: C.mute, b: C.panel, e: C.accent, m: C.mute }, {
    a: `<animate attributeName="opacity" values="1;1;0.25;0.25" keyTimes="0;0.5;0.51;1" dur="1s" repeatCount="indefinite"/>`,
    e: `<animate attributeName="opacity" values="1;1;0;1" keyTimes="0;0.94;0.96;1" dur="3.2s" repeatCount="indefinite"/>`,
    m: windows('fill', C.mute, C.accent, tools.map((_, i) => [call(i).backS, call(i).backE]), T),
  });

  const tileSvg = tools.map((t, i) => {
    const k = call(i);
    return `<g>
  ${box(t.x - 22, t.y - 22, 44, 44, windows('stroke', C.edge, C.accent, [[k.litS, k.litE + 0.015]], T))}
  ${sprite(ICONS[t.icon], t.x - 16, t.y - 16, 4, { '#': C.mute }, { '#': windows('fill', C.mute, C.text, [[k.litS, k.litE + 0.015]], T) })}
  <text x="${t.x}" y="${t.y + 40}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">${esc(t.label)}</text>
</g>`;
  }).join('\n');

  // Status line under the robot: what the agent is doing right now.
  const status = [
    ['› plan: goal → steps', P.planS, P.planE, C.text],
    ...tools.map((t, i) => ['› call ' + t.call, call(i).s, call(i).e, C.text]),
    ['› reflect: verify', refS, refE, C.text],
    ['› evals pass ✓ ship', refE, 0.975, C.accent],
  ].map(([s, a, b, c]) => `<text x="${cx}" y="${cy + 60}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${c}" opacity="0">${esc(s)}${windows('opacity', 0, 1, [[a, b]], T)}</text>`).join('\n');

  // Loop stages strip under the ring.
  const stages = [
    ['plan', [[P.planS, P.planE]]],
    ['act', tools.map((_, i) => [call(i).s, call(i).outE])],
    ['observe', tools.map((_, i) => [call(i).backS, call(i).backE])],
    ['reflect', [[refS, refE]]],
  ];
  const sw = 80, sg = 26, sx0 = cx - (stages.length * sw + (stages.length - 1) * sg) / 2, sy = 440;
  const stageSvg = stages.map(([l, wins], i) => {
    const x = sx0 + i * (sw + sg);
    return `${box(x, sy, sw, 26, windows('stroke', C.edge, C.accent, wins, T))}
<text x="${x + sw / 2}" y="${sy + 17.5}" text-anchor="middle" font-family="${MONO}" font-size="13" fill="${C.mute}">${l}${windows('fill', C.mute, C.accent, wins, T)}</text>
${i < stages.length - 1 ? `<text x="${x + sw + sg / 2}" y="${sy + 18}" text-anchor="middle" font-family="${MONO}" font-size="13" fill="${C.node}">→</text>` : `<text x="${x + sw + 16}" y="${sy + 19}" text-anchor="middle" font-family="${MONO}" font-size="16" fill="${C.node}">↺</text>`}`;
  }).join('\n');

  // Eval gate: a pixel shield whose check mark fills in square by square.
  const shield = ['#########', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '.#.....#.', '..#...#..', '...#.#...', '....#....'];
  const gx = 1093, gy = cy - 30, gpx = 6;
  const checkPx = [[2, 4], [3, 5], [4, 4], [5, 3], [6, 2]];
  const gateSvg = `${sprite(shield, gx, gy, gpx, { '#': C.node }, { '#': windows('fill', C.node, C.accent, [gateLit], T) })}
${checkPx.map(([c, r], i) => `<rect x="${gx + c * gpx}" y="${gy + r * gpx}" width="${gpx}" height="${gpx}" fill="${C.accent}" opacity="0">${windows('opacity', 0, 1, [[gateLit[0] + i * 0.008, gateLit[1]]], T)}</rect>`).join('\n')}
<text x="${gx + 27}" y="${gy + 84}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">eval gate</text>`;

  // Goal: a pixel speech bubble with "typing" dots.
  const bubble = sprite(['############', '#..........#', '#..........#', '#..........#', '#..........#', '#..........#', '############', '..##........', '..#.........'], 624, cy - 22, 5, { '#': C.mute });
  const bubbleDots = [0, 1, 2].map(i => `<rect x="${624 + (3 + i * 2) * 5}" y="${cy - 22 + 15}" width="5" height="5" fill="${C.text}"><animate attributeName="opacity" values="0.2;1;0.2" dur="1.2s" begin="${i * 0.2}s" repeatCount="indefinite"/></rect>`).join('');


  // Live trace of the same run along the bottom, one row per span, in step with the loop.
  const traceSvg = agentTrace([
    ['agent.run', [[P.inS, 0.975]]],
    ['plan', [[P.planS, P.planE]]],
    ['llm', [[P.planS, P.planE - 0.02], ...tools.map((_, i) => [call(i).backE, call(i).e - 0.004]), [refS, refE - 0.02]]],
    ['tool.call', tools.map((_, i) => [call(i).s, call(i).backE])],
    ['reflect', [[refS, refE]]],
    ['eval.gate', [[gateIn[1], gateIn[1] + 0.05]]],
    ['ship', [[shipOut[0], shipOut[1]]]],
  ], T, 150, 1170, 494, 6, 5, 11);

  const body = `<defs>
${name.def}
<clipPath id="card"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6"/></clipPath>
<clipPath id="tagClip"><rect x="38" y="328" height="30" width="0">${steps('width', ty.map(([t, v]) => [t, v + 2]), T2)}</rect></clipPath>
</defs>
${card(W, H)}
<g clip-path="url(#card)">

<!-- Left: name as a 3D block of contribution squares that drops in, tagline, skills -->
<text x="40" y="42" font-family="${MONO}" font-size="15" fill="${C.mute}">Hi, I'm</text>
${name.svg}
<text x="40" y="306" font-family="${SANS}" font-size="21" font-weight="600" fill="${C.text}">AI Engineer <tspan font-weight="400" fill="${C.mute}">· building agentic systems that ship</tspan></text>
<text x="40" y="348" font-family="${MONO}" font-size="18" fill="${C.text}" clip-path="url(#tagClip)" xml:space="preserve"><tspan fill="${C.accent}">$</tspan>${esc(tag.slice(1))}</text>
<rect x="40" y="332" width="10" height="20" fill="${C.accent}">
  ${steps('x', ty.map(([t, v]) => [t, 42 + v]), T2)}
  <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.5;0.51;1" dur="1s" repeatCount="indefinite"/>
</rect>
${chipSvg}

<!-- Right: the agent loop -->
<circle cx="${cx}" cy="${cy}" r="${R}" stroke="${C.edge}" stroke-dasharray="3 7">
  <animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="80s" repeatCount="indefinite"/></circle>
<g stroke="${C.edge}" stroke-dasharray="3 5" fill="none">${toolPaths.join('')}${flowPaths.join('')}</g>
${tileSvg}
${bubble}
${bubbleDots}
<text x="654" y="${cy + 40}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">goal</text>
${[0, 1, 2].map(i => `<rect x="${cx - 15 + i * 12}" y="${cy - 66}" width="6" height="6" rx="1" fill="${C.accent}" opacity="0">${windows('opacity', 0, 1, [[P.planS + 0.005 + i * 0.01, P.planE]], T)}</rect>`).join('')}
${robot}
${status}
${gateSvg}
<text x="1170" y="${cy - 10}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">ship</text>
${stageSvg}

${traceSvg}
<!-- moving work: contribution squares -->
${packet('gin', P.inS, P.inE, T, C.text)}
${tools.map((_, i) => packet(`t${i}`, call(i).s, call(i).outE, T, C.L[3])).join('\n')}
${tools.map((_, i) => packet(`t${i}`, call(i).backS, call(i).backE, T, C.text, true)).join('\n')}
${packet('gout', gateIn[0], gateIn[1], T, C.L[3])}
${packet('ship', shipOut[0], shipOut[1], T, C.accent)}
</g>`;
  return svg(W, H, 'Krishna Nimmala, AI Engineer, written as a 3D block of GitHub contribution squares that drops in column by column. Animation: K7, a pixel robot dinosaur, orchestrator receives a goal, plans, calls web search, code, MCP tools, memory, sub-agents and APIs in turn, reflects, passes an eval gate and ships.', body);
}

// ---------------------------------------------------------------------------
// 2. Terminal that types out who I am and an eval run.
// ---------------------------------------------------------------------------
function terminal() {
  const W = 1000, fs = 16, cw = 9.6, lh = 30, left = 32, top = 84;
  const G = C.accent, M = C.mute, X = C.text, B = C.link;
  // Each line: kind 'cmd' (typed after a $ prompt) or 'out' (appears at once), with coloured segments.
  const L = [
    ['cmd', [['whoami', X]]],
    ['out', [['Krishna Nimmala', X, 1], [' · AI Engineer (GTM) @ Innover Digital · Hyderabad, India', M]]],
    ['cmd', [['cat ~/focus', X]]],
    ['out', [['multi-agent systems · hybrid & graph RAG · voice AI · evals & guardrails', X]]],
    ['cmd', [['cat ~/building', X]]],
    ['out', [['Eurus', B, 1], [' · enterprise AI platform: persona assistants + governed agents', M]]],
    ['cmd', [['cat ~/background', X]]],
    ['out', [['B.Tech EE @ DTU · ex-Research Intern @ IIT Indore · Claude Certified Architect', M]]],
    ['cmd', [['agent eval --suite subpoena-pipeline', X]]],
    ['out', [['  ✓ ', G, 1], ['classification   ', X], ['98.38%', G, 1], ['   28 tiers · 1,191 docs · 16 banks', M]]],
    ['out', [['  ✓ ', G, 1], ['extraction       ', X], ['95.4% ', G, 1], ['   8 extraction tiers', M]]],
    ['out', [['  ✓ ', G, 1], ['reconciliation   ', X], ['92%   ', G, 1], ['   transactions auto-matched', M]]],
    ['out', [['  → ', X, 1], ['turnaround 2 weeks → 20 min · cost −65%', X]]],
    ['cmd', [['ship --only-if evals.pass', X]]],
    ['out', [['  deployed to production ', X], ['✓', G, 1]]],
  ];
  const H = top + L.length * lh + 26;

  let t = 0.6;
  const plan = L.map(([kind, segs]) => {
    const text = segs.map(s => s[0]).join('');
    const p = { kind, segs, n: text.length + (kind === 'cmd' ? 2 : 0) };
    if (kind === 'cmd') { p.t0 = t + 0.35; p.t1 = p.t0 + text.length * 0.055; t = p.t1 + 0.25; }
    else { p.t0 = t; p.t1 = t; t += 0.22; }
    return p;
  });
  const T = r3(t + 5);

  const cursor = [[0, 0, 0]];
  const lines = plan.map((p, i) => {
    const y = top + i * lh;
    let list;
    if (p.kind === 'cmd') {
      const n = p.n - 2;
      list = [[0, 0], [p.t0 / T, 2 * cw]];
      for (let k = 1; k <= n; k++) list.push([(p.t0 + (p.t1 - p.t0) * (k / n)) / T, (k + 2) * cw]);
      list.forEach(([tt, w]) => cursor.push([tt, left + w, i]));
    } else {
      list = [[0, 0], [p.t0 / T, p.n * cw + 8]];
      cursor.push([p.t0 / T, left, i + 1]);
    }
    for (let k = 1; k < list.length; k++) if (list[k][0] <= list[k - 1][0]) list[k][0] = list[k - 1][0] + 0.0005;
    const segs = (p.kind === 'cmd' ? [['$ ', G, 1], ...p.segs] : p.segs)
      .map(([s, c, b]) => `<tspan fill="${c}"${b ? ' font-weight="700"' : ''}>${esc(s)}</tspan>`).join('');
    return `<clipPath id="l${i}"><rect x="${left - 2}" y="${y - lh + 8}" height="${lh}" width="0">${steps('width', list.map(([tt, w]) => [tt, w + 2]), T)}</rect></clipPath>
<text x="${left}" y="${y}" font-family="${MONO}" font-size="${fs}" clip-path="url(#l${i})" xml:space="preserve">${segs}</text>`;
  }).join('\n');

  const last = plan.length;
  cursor.push([(t + 0.1) / T, left + 2 * cw, last]);
  for (let k = 1; k < cursor.length; k++) if (cursor[k][0] <= cursor[k - 1][0]) cursor[k][0] = cursor[k - 1][0] + 0.0005;
  const promptLast = `<text x="${left}" y="${top + last * lh}" font-family="${MONO}" font-size="${fs}" font-weight="700" fill="${G}" opacity="0">$
  <animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="0;1" keyTimes="0;${r3((t + 0.1) / T)}"/></text>`;

  const body = `${card(W, H)}
<path d="M1 7 a6 6 0 0 1 6 -6 H${W - 7} a6 6 0 0 1 6 6 V44 H1 Z" fill="${C.panel}"/>
<line x1="1" y1="44.5" x2="${W - 1}" y2="44.5" stroke="${C.edge}"/>
<circle cx="24" cy="23" r="6" fill="${C.edge}"/><circle cx="44" cy="23" r="6" fill="${C.edge}"/><circle cx="64" cy="23" r="6" fill="${C.edge}"/>
${sprite(ICONS.bot, W / 2 - 92, 15, 2, { '#': C.mute })}
<text x="${W / 2}" y="28" text-anchor="middle" font-family="${MONO}" font-size="13" fill="${M}">krishna@agents: ~</text>
${lines}
${promptLast}
<rect width="10" height="20" fill="${G}" x="${left}" y="${top - 16}">
  ${steps('x', cursor.map(([tt, x]) => [tt, x]), T)}
  ${steps('y', cursor.map(([tt, , row]) => [tt, top + row * lh - 16]), T)}
  <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.5;0.51;1" dur="1s" repeatCount="indefinite"/>
</rect>`;
  return svg(W, H, 'Terminal: whoami → Krishna Nimmala, AI Engineer (GTM) at Innover Digital, Hyderabad. Building Eurus, an enterprise AI platform. B.Tech EE at DTU, former research intern at IIT Indore, Claude Certified Architect. Eval run: classification 98.38%, extraction 95.4%, reconciliation 92%, turnaround 2 weeks to 20 minutes, cost down 65%.', body);
}

// ---------------------------------------------------------------------------
// 3. Impact: headline numbers, and accuracy meters made of contribution squares
//    that fill in square by square when the page loads.
// ---------------------------------------------------------------------------
function metrics() {
  const W = 1000, H = 392;
  const tiles = [
    ['20 min', 'per subpoena (was 2 weeks)', 'clock'],
    ['−65%', 'processing cost', 'down'],
    ['5.1%', 'forecast error (WAPE)', 'chart'],
    ['139', 'agent workflows shipped', 'bot'],
  ];
  const tw = (W - 64 - 3 * 16) / 4;
  const bars = [
    ['Classification', '28 tiers · 1,191 docs · 16 banks', 98.38],
    ['Extraction', '8 extraction tiers', 95.4],
    ['Reconciliation', 'three-tier matching engine', 92],
  ];
  const bx = 280, seg = 29, pitch = 20, cell = 14;
  const tileSvg = tiles.map(([v, l, icon], i) => {
    const x = 32 + i * (tw + 16);
    return `<g opacity="0">
  <animate attributeName="opacity" from="0" to="1" dur="0.5s" begin="${0.1 + i * 0.12}s" fill="freeze"/>
  ${box(x, 80, tw, 116)}
  ${sprite(ICONS[icon], x + 18, 96, 3, { '#': C.accent })}
  <text x="${x + 18}" y="154" font-family="${SANS}" font-size="36" font-weight="600" fill="${C.text}">${esc(v)}</text>
  <text x="${x + 18}" y="180" font-family="${SANS}" font-size="13" fill="${C.mute}">${esc(l)}</text>
</g>`;
  }).join('\n');
  const barSvg = bars.map(([name, sub, pct], i) => {
    const y = 244 + i * 52, begin = 0.7 + i * 0.3, lit = Math.floor((seg * pct) / 100);
    const blocks = Array.from({ length: seg }, (_, k) => {
      const x = bx + k * pitch;
      const empty = `<rect x="${x}" y="${y - 7}" width="${cell}" height="${cell}" rx="2" fill="${C.L[0]}"/>`;
      if (k >= lit) return empty;
      const lvl = 1 + Math.min(3, Math.floor((k / seg) * 4));
      return empty + `<rect x="${x}" y="${y - 7}" width="${cell}" height="${cell}" rx="2" fill="${C.L[lvl]}" opacity="0"><animate attributeName="opacity" from="0" to="1" dur="0.05s" begin="${r3(begin + k * 0.035)}s" fill="freeze"/></rect>`;
    }).join('');
    return `<g>
  <text x="32" y="${y + 4}" font-family="${SANS}" font-size="16" font-weight="600" fill="${C.text}">${esc(name)}</text>
  <text x="32" y="${y + 24}" font-family="${SANS}" font-size="12" fill="${C.mute}">${esc(sub)}</text>
  ${blocks}
  <text x="${W - 32}" y="${y + 6}" text-anchor="end" font-family="${MONO}" font-size="17" font-weight="700" fill="${C.text}" opacity="0">${pct}%
    <animate attributeName="opacity" from="0" to="1" dur="0.3s" begin="${r3(begin + lit * 0.035)}s" fill="freeze"/></text>
</g>`;
  }).join('\n');
  const body = `${card(W, H)}
<text x="32" y="50" font-family="${SANS}" font-size="20" font-weight="600" fill="${C.text}">Production impact</text>
<text x="${W - 32}" y="50" text-anchor="end" font-family="${MONO}" font-size="13" fill="${C.mute}">every release passes the eval gate</text>
${tileSvg}
<text x="32" y="222" font-family="${MONO}" font-size="12" fill="${C.mute}">eval accuracy · bank subpoena pipeline</text>
${barSvg}`;
  return svg(W, H, 'Production impact: subpoena turnaround 20 minutes (was 2 weeks), processing cost down 65%, 5.1% forecast WAPE, 139 agent workflows shipped. Eval accuracy: classification 98.38%, extraction 95.4%, reconciliation 92%.', body);
}

// ---------------------------------------------------------------------------
// 4. Project card: voice agent with a pixel waveform and a typed transcript.
// ---------------------------------------------------------------------------
function voice() {
  const W = 520, H = 240, T = 9, cy = 92;
  const n = 20, x0 = 120, gap = 14;
  const heights = [10, 34, 18, 46, 24, 40, 12, 30, 50, 20, 38, 14, 44, 26, 36, 16, 42, 22, 30, 12];
  const bars = Array.from({ length: n }, (_, i) => {
    const h = heights[i], seq = [8, h, h * 0.4, h * 0.8, 8].map(v => Math.round(v / 4) * 4);
    const x = x0 + i * gap, d = r3(1.1 + (i % 5) * 0.12);
    return `<rect x="${x}" y="${cy - 4}" width="8" height="8" rx="2" fill="${C.L[2 + (i % 3)]}">
  <animate attributeName="height" values="${seq.join(';')}" dur="${d}s" begin="-${r3(i * 0.09)}s" repeatCount="indefinite" calcMode="discrete"/>
  <animate attributeName="y" values="${seq.map(v => cy - v / 2).join(';')}" dur="${d}s" begin="-${r3(i * 0.09)}s" repeatCount="indefinite" calcMode="discrete"/>
</rect>`;
  }).join('\n');
  const l1 = 'caller › "Can I move my booking to Friday?"';
  const l2 = 'agent  › verified ✓ · intent: booking.reschedule';
  const cw = 7.8;
  const t1 = typing(l1.length, cw, 0.05, 0.38, [0.9, 0.97]);
  const t2 = typing(l2.length, cw, 0.45, 0.78, [0.9, 0.97]);
  const body = `<defs>
<clipPath id="v1"><rect x="22" y="160" height="24" width="0">${steps('width', t1.map(([t, v]) => [t, v + 2]), T)}</rect></clipPath>
<clipPath id="v2"><rect x="22" y="188" height="24" width="0">${steps('width', t2.map(([t, v]) => [t, v + 2]), T)}</rect></clipPath></defs>
${card(W, H)}
${box(40, cy - 26, 52, 52)}
${sprite(ICONS.phone, 50, cy - 16, 4, { '#': C.text })}
<text x="66" y="142" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">SIP / PSTN</text>
${bars}
<rect x="432" y="${cy - 26}" width="52" height="52" rx="6" stroke="${C.accent}" opacity="0">
  <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite"/>
  <animate attributeName="x" values="432;424" dur="1.8s" repeatCount="indefinite"/>
  <animate attributeName="y" values="${cy - 26};${cy - 34}" dur="1.8s" repeatCount="indefinite"/>
  <animate attributeName="width" values="52;68" dur="1.8s" repeatCount="indefinite"/>
  <animate attributeName="height" values="52;68" dur="1.8s" repeatCount="indefinite"/>
</rect>
${box(432, cy - 26, 52, 52)}
${sprite(ICONS.bot, 442, cy - 16, 4, { '#': C.accent })}
<text x="458" y="142" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">LiveKit agent</text>
<line x1="20" y1="156.5" x2="${W - 20}" y2="156.5" stroke="${C.edge}"/>
<text x="24" y="178" font-family="${MONO}" font-size="13" fill="${C.text}" clip-path="url(#v1)" xml:space="preserve">${esc(l1)}</text>
<text x="24" y="206" font-family="${MONO}" font-size="13" fill="${C.accent}" clip-path="url(#v2)" xml:space="preserve">${esc(l2)}</text>`;
  return svg(W, H, 'Voice agent: a caller on SIP talks to a LiveKit AI agent; animated pixel waveform and live transcript with intent detection.', body);
}

// ---------------------------------------------------------------------------
// 5. Eurus: the enterprise AI platform I'm building. Personas send requests
//    into one governed core; one request comes back as a cited answer, the
//    other runs an agentic workflow that waits for human approval.
// ---------------------------------------------------------------------------
function eurus() {
  const W = 1000, H = 400, T = 14;
  const personas = ['Support agent', 'IT help desk', 'HR policy', 'Analyst'].map((l, i) => ({ l, y: 128 + i * 58 }));

  // Timeline: request A (IT help desk → cited answer), request B (support → workflow).
  const A = { inS: 0.02, inE: 0.08, guard: [0.08, 0.12], rag: [0.12, 0.17], gw: [0.17, 0.22], out: [0.22, 0.27], type: [0.27, 0.4] };
  const B = { inS: 0.42, inE: 0.48, guard: [0.48, 0.52], gw: [0.52, 0.57], out: [0.57, 0.62], cls: [0.62, 0.67], route: [0.67, 0.72], ask: [0.72, 0.8], ok: [0.8, 0.975], ticket: [0.85, 0.975] };
  const END = 0.975;

  const paths = [
    ...personas.map((p, i) => `<path id="p${i}" d="M196 ${p.y} C260 ${p.y} 270 210 330 210"/>`),
    `<path id="ca" d="M560 176 C600 176 600 144 640 144"/>`,
    `<path id="cg" d="M560 244 C600 244 600 285 640 285"/>`,
  ];

  const personaSvg = personas.map((p, i) => {
    const sending = i === 1 ? [[0.015, 0.09]] : i === 0 ? [[0.415, 0.49]] : [];
    return `${box(32, p.y - 22, 40, 40, sending.length ? windows('stroke', C.edge, C.accent, sending, T) : '')}
${sprite(ICONS.person, 36, p.y - 18, 4, { '#': C.mute }, sending.length ? { '#': windows('fill', C.mute, C.text, sending, T) } : {})}
<text x="84" y="${p.y + 4}" font-family="${MONO}" font-size="13" fill="${C.text}">${esc(p.l)}</text>`;
  }).join('\n');

  const rows = [
    ['guardrails', [[...A.guard], [...B.guard]]],
    ['hybrid RAG + graph', [[...A.rag]]],
    ['model gateway', [[...A.gw], [...B.gw]]],
  ];
  const coreSvg = `${box(330, 96, 230, 214)}
<text x="346" y="122" font-family="${MONO}" font-size="13" font-weight="700" fill="${C.text}">eurus core</text>
<text x="544" y="122" text-anchor="end" font-family="${MONO}" font-size="11" fill="${C.mute}">one platform</text>
${rows.map(([l, wins], i) => {
    const y = 140 + i * 50;
    return `${box(346, y, 198, 36, windows('stroke', C.edge, C.accent, wins, T), C.bg)}
<rect x="358" y="${y + 14}" width="8" height="8" rx="2" fill="${C.L[0]}">${windows('fill', C.L[0], C.L[3], wins, T)}</rect>
<text x="376" y="${y + 23}" font-family="${MONO}" font-size="13" fill="${C.text}">${esc(l)}</text>`;
  }).join('\n')}`;

  // Hash-chained audit log: a row of squares; each request appends one.
  const audit = Array.from({ length: 10 }, (_, k) => {
    const x = 412 + k * 14;
    if (k < 8) return `<rect x="${x}" y="330" width="10" height="10" rx="2" fill="${C.L[1 + (k % 3)]}"/>`;
    const t0 = k === 8 ? A.out[0] : B.out[0];
    return `<rect x="${x}" y="330" width="10" height="10" rx="2" fill="${C.L[0]}">${windows('fill', C.L[0], C.L[4], [[t0, END]], T)}</rect>`;
  }).join('');

  // Conversational lane: question, then a typed answer with citations (link blue, like hyperlinks).
  const ans = 'Reset it in Settings → Network. ';
  const cite = '[1][2]';
  const tyA = typing(ans.length + cite.length, 7.8, A.type[0], A.type[1], [END, END + 0.01]);
  const convSvg = `${box(640, 96, 328, 96, windows('stroke', C.edge, C.accent, [[A.out[1], END]], T))}
<text x="656" y="116" font-family="${MONO}" font-size="11" fill="${C.mute}">conversational</text>
<text x="656" y="142" font-family="${MONO}" font-size="13" fill="${C.mute}" opacity="0">› how do I reset my VPN?${windows('opacity', 0, 1, [[A.out[0], END]], T)}</text>
<clipPath id="ansClip"><rect x="654" y="154" height="24" width="0">${steps('width', tyA.map(([t, v]) => [t, v + 2]), T)}</rect></clipPath>
<text x="656" y="172" font-family="${MONO}" font-size="13" clip-path="url(#ansClip)" xml:space="preserve"><tspan fill="${C.text}">${esc(ans)}</tspan><tspan fill="${C.link}">${cite}</tspan></text>`;

  // Agentic lane: classify → route → approve (human) → ticket.
  const nodes = [
    ['classify', [[...B.cls, C.accent]], 'billing', [B.cls[1], END], C.mute],
    ['route', [[...B.route, C.accent]], '→ finance', [B.route[1], END], C.mute],
    ['approve', [[...B.ask, C.warn], [B.ok[0], END, C.accent]], null, null, null],
    ['ticket', [[B.ticket[0], END, C.accent]], 'created ✓', [B.ticket[0], END], C.accent],
  ];
  const agentSvg = `${box(640, 212, 328, 122, windows('stroke', C.edge, C.accent, [[B.out[1], END]], T))}
<text x="656" y="232" font-family="${MONO}" font-size="11" fill="${C.mute}">agentic workflow</text>
<text x="656" y="256" font-family="${MONO}" font-size="13" fill="${C.mute}" opacity="0">› refund order #4821${windows('opacity', 0, 1, [[B.out[0], END]], T)}</text>
${nodes.map(([l, wins, note, noteWin, noteColor], i) => {
    const x = 654 + i * 78;
    const arrow = i ? `<text x="${x - 6}" y="292" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.node}">›</text>` : '';
    const noteSvg = note ? `<text x="${x + 33}" y="322" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${noteColor}" opacity="0">${esc(note)}${windows('opacity', 0, 1, [noteWin], T)}</text>` : '';
    return `${arrow}${box(x, 268, 66, 34, windowsC('stroke', C.edge, wins, T), C.bg)}
<text x="${x + 33}" y="290" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.text}">${l}</text>${noteSvg}`;
  }).join('\n')}
<text x="${654 + 2 * 78 + 33}" y="322" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${C.warn}" opacity="0">needs human${windows('opacity', 0, 1, [B.ask], T)}</text>
<text x="${654 + 2 * 78 + 33}" y="322" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${C.accent}" opacity="0">approved ✓${windows('opacity', 0, 1, [[B.ok[0], END]], T)}</text>`;

  // Model gateway: any vendor behind one interface.
  const vendors = ['GPT', 'Claude', 'Gemini', 'Llama'], T3 = 8;
  const vendorSvg = vendors.map((v, i) => `<text x="852" y="51" font-family="${MONO}" font-size="13" font-weight="700" fill="${C.text}" opacity="0">${v}${windows('opacity', 0, 1, [[i / 4 + 0.01, (i + 1) / 4 - 0.01]], T3)}</text>`).join('');

  const logo = paintedText(['Eurus'], 32, 24, 4, 3, 0, 11, 'logoGrid', 0.1);
  const body = `<defs>${logo.def}</defs>
${card(W, H)}
${logo.svg}
<text x="${32 + logo.width + 18}" y="54" font-family="${SANS}" font-size="17" font-weight="600" fill="${C.text}">enterprise AI platform <tspan font-weight="400" fill="${C.mute}">· building now</tspan></text>
${box(704, 32, 264, 28)}
<text x="716" y="51" font-family="${MONO}" font-size="12" fill="${C.mute}">model gateway ›</text>
${vendorSvg}
<text x="32" y="92" font-family="${MONO}" font-size="11" fill="${C.mute}">personas</text>
<g stroke="${C.edge}" stroke-dasharray="3 5" fill="none">${paths.join('')}</g>
${personaSvg}
${coreSvg}
<text x="330" y="339" font-family="${MONO}" font-size="11" fill="${C.mute}">audit log</text>
${audit}
${convSvg}
${agentSvg}
${packet('p1', A.inS, A.inE, T, C.L[3])}
${packet('ca', A.out[0], A.out[1], T, C.L[3])}
${packet('p0', B.inS, B.inE, T, C.L[3])}
${packet('cg', B.out[0], B.out[1], T, C.L[3])}
<text x="${W / 2}" y="376" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${C.mute}">personas · cited answers · governed workflows · human approval · any model · cloud → air-gapped</text>`;
  return svg(W, H, 'Eurus, the enterprise AI platform I am building: persona assistants send requests through one core (guardrails, hybrid RAG and graph, model gateway). One request returns a cited answer; another runs an agentic workflow (classify, route, human approval, ticket created). Every request is written to a hash-chained audit log.', body);
}

// ---------------------------------------------------------------------------
// Live agent trace along the bottom of the hero: the robot's current run drawn like an
// observability trace (one row per span), in contribution squares. A playhead sweeps in
// step with the robot's loop and lights each span's squares as it passes.
// ---------------------------------------------------------------------------
function agentTrace(spans, T, x0, x1, y0, pitch, cell, rowGap) {
  const cols = Math.floor((x1 - x0) / pitch);
  const out = [], labels = [];
  // Every column becomes one group of squares (all rows) that switches on when the playhead arrives.
  const colSq = Array.from({ length: cols }, () => ({ 3: [], 4: [] }));
  const footprint = [];
  spans.forEach(([name, wins], i) => {
    const y = y0 + i * rowGap;
    labels.push(`<text x="${x0 - 12}" y="${y + cell}" text-anchor="end" font-family="${MONO}" font-size="10" fill="${C.mute}">${esc(name)}</text>`);
    for (let c = 0; c < cols; c++) {
      const t = (c + 0.5) / cols;
      if (!wins.some(([a, b]) => t >= a && t <= b)) continue;
      const d = `M${x0 + c * pitch} ${y}h${cell}v${cell}h-${cell}z`;
      footprint.push(d);
      colSq[c][i === 0 ? 3 : 4].push(d);
    }
  });
  colSq.forEach((g, c) => {
    const t = r3(Math.max(0.001, c / cols));
    for (const [lvl, d] of Object.entries(g)) if (d.length)
      out.push(`<path d="${d.join('')}" fill="${C.L[lvl]}" opacity="0"><animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0" keyTimes="0;${t};0.985"/></path>`);
  });
  const H = spans.length * rowGap;
  const head = `<g><animateTransform attributeName="transform" type="translate" values="0 0;${x1 - x0} 0" dur="${T}s" repeatCount="indefinite"/>
<rect x="${x0}" y="${y0 - 8}" width="1" height="${H + 6}" fill="${C.text}" opacity="0.7"/><path d="M${x0 - 3} ${y0 - 10}h7l-3.5 4z" fill="${C.text}"/></g>`;
  return `<g>
<text x="${x0 - 12}" y="${y0 - 14}" text-anchor="end" font-family="${MONO}" font-size="10" fill="${C.mute}">trace</text>
<text x="${x1}" y="${y0 - 14}" text-anchor="end" font-family="${MONO}" font-size="10" fill="${C.mute}">agent run · ${T.toFixed(1)}s · live · evals ✓</text>
${labels.join('')}
<path d="${footprint.join('')}" fill="${C.L[0]}"/>
${out.join('')}
${head}</g>`;
}

// ---------------------------------------------------------------------------
// Bento grid "at a glance": who I am, headline numbers and background in one panel of
// cards of different sizes. Each card has a small live detail drawn in contribution squares.
// ---------------------------------------------------------------------------
// Two panels share this grid code: 'who' is the $ whoami panel (terminal, focus, background);
// 'nums' is the results panel (the measured numbers, plus a card for the Pam voice agent).
function bento(kind = 'who') {
  const who = kind === 'who';
  const W = 1000, pad = 16, gap = 14;
  const cw = (W - 2 * pad - 3 * gap) / 4;
  const rowsH = who ? [168, 168] : [168, 168, 132];
  const H = 2 * pad + rowsH.reduce((a, b) => a + b, 0) + (rowsH.length - 1) * gap;
  const cellAt = (c, r, cs = 1, rs = 1) => ({
    x: pad + c * (cw + gap), y: pad + rowsH.slice(0, r).reduce((a, b) => a + b, 0) + r * gap,
    w: cs * cw + (cs - 1) * gap, h: rowsH.slice(r, r + rs).reduce((a, b) => a + b, 0) + (rs - 1) * gap,
  });
  let n = 0;
  const cardBox = (b, inner) => `<g opacity="0"><animate attributeName="opacity" from="0" to="1" dur="0.5s" begin="${r3(0.1 + n++ * 0.07)}s" fill="freeze"/>
<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="${C.panel}" stroke="${C.edge}"/>${inner}</g>`;
  const label = (b, t) => `<text x="${b.x + 18}" y="${b.y + 28}" font-family="${MONO}" font-size="11" fill="${C.mute}">${esc(t)}</text>`;
  const big = (b, t, y = 72) => `<text x="${b.x + 18}" y="${b.y + y}" font-family="${SANS}" font-size="34" font-weight="600" fill="${C.text}">${esc(t)}</text>`;
  const sub = (b, t, y = 94) => `<text x="${b.x + 18}" y="${b.y + y}" font-family="${SANS}" font-size="12.5" fill="${C.mute}">${esc(t)}</text>`;
  const icon = (b, name) => sprite(ICONS[name], b.x + b.w - 18 - 24, b.y + 16, 3, { '#': C.accent });
  const sqr = (x, y, s, fill, extra = '') => `<rect x="${r3(x)}" y="${r3(y)}" width="${s}" height="${s}" rx="2" fill="${fill}">${extra}</rect>`;
  const cards = [];

  // 1. whoami terminal (2×2).
  if (who) {
    const b = cellAt(0, 0, 2, 2);
    const G = C.accent, M = C.mute, X = C.text, B = C.link;
    const L = [
      ['cmd', [['whoami', X]]],
      ['out', [['Krishna Nimmala', X, 1], [' · AI Engineer (GTM)', M]]],
      ['out', [['Innover Digital · Hyderabad, India', M]]],
      ['cmd', [['cat ~/building', X]]],
      ['out', [['Eurus', B, 1], [' · enterprise AI platform', M]]],
      ['cmd', [['ls ~/shipped', X]]],
      ['out', [['subpoena-pipeline/  workflow-platform/', X]]],
      ['out', [['genie-agents/  pam-voice-agent/', X]]],
      ['cmd', [['ship --only-if evals.pass', X]]],
      ['out', [[' deployed to production ', X], ['✓', G, 1]]],
    ];
    const fs = 13, cw2 = 7.8, lh = 24, left = b.x + 20, top = b.y + 70;
    let t = 0.8;
    const plan = L.map(([kind, segs]) => {
      const text = segs.map(s => s[0]).join('');
      const p = { kind, segs, n: text.length };
      if (kind === 'cmd') { p.t0 = t + 0.3; p.t1 = p.t0 + text.length * 0.05; t = p.t1 + 0.2; } else { p.t0 = t; t += 0.18; }
      return p;
    });
    const T = r3(t + 6);
    const lines = plan.map((p, i) => {
      const y = top + i * lh;
      let list;
      if (p.kind === 'cmd') {
        list = [[0, 0], [p.t0 / T, 2 * cw2]];
        for (let k = 1; k <= p.n; k++) list.push([(p.t0 + (p.t1 - p.t0) * (k / p.n)) / T, (k + 2) * cw2]);
      } else list = [[0, 0], [p.t0 / T, (p.n + 2) * cw2]];
      for (let k = 1; k < list.length; k++) if (list[k][0] <= list[k - 1][0]) list[k][0] = list[k - 1][0] + 0.0005;
      const segs = (p.kind === 'cmd' ? [['$ ', G, 1], ...p.segs] : p.segs).map(([s, c, bo]) => `<tspan fill="${c}"${bo ? ' font-weight="700"' : ''}>${esc(s)}</tspan>`).join('');
      return `<clipPath id="bl${i}"><rect x="${left - 2}" y="${y - lh + 7}" height="${lh}" width="0">${steps('width', list.map(([tt, w]) => [tt, w + 12]), T)}</rect></clipPath>
<text x="${left}" y="${y}" font-family="${MONO}" font-size="${fs}" clip-path="url(#bl${i})" xml:space="preserve">${segs}</text>`;
    }).join('');
    const cur = `<rect x="${left}" y="${top + L.length * lh - 13}" width="8" height="16" fill="${G}" opacity="0"><animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="0;1;0;1;0" keyTimes="0;${r3(t / T)};${r3((t + 0.5) / T)};${r3((t + 1) / T)};${r3((t + 1.5) / T)}"/></rect>`;
    cards.push(cardBox(b, `
<path d="M${b.x + 0.5} ${b.y + 40}H${b.x + b.w - 0.5}" stroke="${C.edge}"/>
<circle cx="${b.x + 20}" cy="${b.y + 20}" r="5" fill="${C.edge}"/><circle cx="${b.x + 36}" cy="${b.y + 20}" r="5" fill="${C.edge}"/><circle cx="${b.x + 52}" cy="${b.y + 20}" r="5" fill="${C.edge}"/>
<text x="${b.x + b.w / 2}" y="${b.y + 24}" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${C.mute}">krishna@agents: ~</text>
${lines}${cur}`));
  }

  // 2. Turnaround: two weeks of day-squares collapse into one.
  if (!who) {
    const b = cellAt(0, 0), T = 6, s = 10, p = 13, x = b.x + 18, y = b.y + b.h - 34;
    const days = Array.from({ length: 14 }, (_, i) => {
      if (i === 0) return sqr(x, y, s, C.L[2], `<animate attributeName="fill" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[2]};${C.L[4]};${C.L[2]}" keyTimes="0;0.55;0.95"/>`);
      const t = r3(0.25 + ((14 - i) / 14) * 0.3);
      return sqr(x + i * p, y, s, C.L[2], `<animate attributeName="opacity" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="1;0;1" keyTimes="0;${t};0.95"/>`);
    }).join('');
    cards.push(cardBox(b, `${label(b, 'turnaround')}${icon(b, 'clock')}${big(b, '20 min')}${sub(b, 'per subpoena · was 2 weeks')}${days}
<text x="${x}" y="${y + 26}" font-family="${MONO}" font-size="10" fill="${C.mute}">14 days → 1</text>`));
  }

  // 3. Classification: 28 tiers fill in, all pass.
  if (!who) {
    const b = cellAt(1, 0), T = 6, s = 10, p = 13, x = b.x + 18, y = b.y + b.h - 44;
    const tiers = Array.from({ length: 28 }, (_, i) => {
      const t = r3(0.05 + (i / 28) * 0.45), lvl = i % 5 === 0 ? 4 : 3;
      return sqr(x + (i % 14) * p, y + Math.floor(i / 14) * p, s, C.L[0], `<animate attributeName="fill" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[0]};${C.L[lvl]};${C.L[0]}" keyTimes="0;${t};0.95"/>`);
    }).join('');
    cards.push(cardBox(b, `${label(b, 'classification')}${icon(b, 'chart')}${big(b, '98.38%')}${sub(b, '28 tiers · 1,191 docs · 16 banks')}${tiers}`));
  }

  // 3b. Extraction: 8 tiers fill in.
  if (!who) {
    const b = cellAt(2, 0), T = 6, s = 10, p = 13, x = b.x + 18, y = b.y + b.h - 34;
    const tiers = Array.from({ length: 8 }, (_, i) => {
      const t = r3(0.1 + (i / 8) * 0.4);
      return sqr(x + i * p, y, s, C.L[0], `<animate attributeName="fill" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[0]};${C.L[3]};${C.L[0]}" keyTimes="0;${t};0.95"/>`);
    }).join('');
    cards.push(cardBox(b, `${label(b, 'extraction')}${big(b, '~95.4%')}${sub(b, 'across 8 extraction tiers')}${tiers}`));
  }

  // 4. Workflows shipped: a contribution calendar fills up to 139 squares.
  if (!who) {
    const b = cellAt(2, 1, 2, 1), T = 8, s = 9, p = 12, cols = 20;
    const gx = b.x + b.w - 18 - cols * p + (p - s), gy = b.y + 44;
    const rand = rng(139);
    const cells = Array.from({ length: cols * 7 }, (_, i) => {
      const c = Math.floor(i / 7), r = i % 7, x = gx + c * p, y = gy + r * p;
      if (i >= 139) return sqr(x, y, s, C.L[0]);
      const lvl = 1 + Math.floor(rand() * 4), t = r3(0.05 + (i / 139) * 0.6);
      return sqr(x, y, s, C.L[0], `<animate attributeName="fill" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[0]};${C.L[lvl]};${C.L[0]}" keyTimes="0;${t};0.96"/>`);
    }).join('');
    cards.push(cardBox(b, `${label(b, 'agent workflows shipped')}${big(b, '139', 82)}${sub(b, 'finance · logistics · insurance', 106)}
<text x="${b.x + 18}" y="${b.y + 126}" font-family="${SANS}" font-size="12.5" fill="${C.mute}">evaluation-gated releases</text>${cells}`));
  }

  // 5. Focus: skills as pills; one lights up at a time.
  if (who) {
    const b = cellAt(2, 0, 2, 1), T = 9;
    const pills = ['Multi-agent systems', 'Tool use & MCP', 'Hybrid & graph RAG', 'Voice agents · SIP', 'Evals & guardrails', 'Agent observability'];
    let x = b.x + 18, y = b.y + 62;
    const out = pills.map((t, i) => {
      const w = Math.round(t.length * 6.5 + 20);
      if (x + w > b.x + b.w - 18) { x = b.x + 18; y += 38; }
      const a = i / pills.length, e = (i + 1) / pills.length;
      const s = `<rect x="${x}" y="${y}" width="${w}" height="26" rx="13" fill="${C.bg}" stroke="${C.edge}">${windows('stroke', C.edge, C.accent, [[a + 0.005, e - 0.005]], T)}</rect><text x="${x + w / 2}" y="${y + 17.5}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${C.text}">${esc(t)}</text>`;
      x += w + 8;
      return s;
    }).join('');
    cards.push(cardBox(b, `${label(b, 'focus')}${out}`));
  }

  // 6. Processing cost: a row of squares shrinks from 15 to 5 (−65%).
  if (!who) {
    const b = cellAt(0, 1), T = 6, s = 9, p = 12, x = b.x + 18, y = b.y + b.h - 30;
    const row = Array.from({ length: 15 }, (_, i) => {
      if (i < 5) return sqr(x + i * p, y, s, C.L[3]);
      const t = r3(0.25 + ((15 - i) / 10) * 0.3);
      return sqr(x + i * p, y, s, C.L[3], `<animate attributeName="fill" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[3]};${C.L[0]};${C.L[3]}" keyTimes="0;${t};0.95"/>`);
    }).join('');
    cards.push(cardBox(b, `${label(b, 'processing cost')}${icon(b, 'down')}${big(b, '−65%')}${sub(b, 'per subpoena package')}${row}`));
  }

  // 8. Forecast error.
  if (!who) {
    const b = cellAt(1, 1), s = 9, p = 12, x = b.x + 18, base = b.y + b.h - 22;
    const hs = [2, 3, 3, 5, 4, 6, 5, 7, 6, 8, 7, 9, 8, 10, 9];
    const bars = hs.map((h, i) => Array.from({ length: Math.ceil(h / 3) }, (_, k) => sqr(x + i * p, base - (k + 1) * (s + 2), s, k === Math.ceil(h / 3) - 1 ? C.L[4] : C.L[2])).join('')).join('');
    cards.push(cardBox(b, `${label(b, 'forecast error · WAPE')}${big(b, '5.1%')}${sub(b, 'ticket-volume forecasting')}${bars}`));
  }

  // 9. Reconciliation: 23 of 25 squares matched (92%).
  if (!who) {
    const b = cellAt(3, 0), T = 6, s = 9, p = 12, x = b.x + b.w - 18 - 5 * p + (p - s), y = b.y + 40;
    const grid = Array.from({ length: 25 }, (_, i) => {
      const gx = x + (i % 5) * p, gy = y + Math.floor(i / 5) * p;
      if (i >= 23) return sqr(gx, gy, s, C.L[0]);
      const t = r3(0.05 + (i / 23) * 0.4);
      return sqr(gx, gy, s, C.L[0], `<animate attributeName="fill" dur="${T}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[0]};${C.L[3]};${C.L[0]}" keyTimes="0;${t};0.95"/>`);
    }).join('');
    cards.push(cardBox(b, `${label(b, 'reconciliation')}${big(b, '92%', 100)}${sub(b, 'of transactions auto-matched', 122)}${grid}`));
  }

  // 10. Background: education and certifications.
  if (who) {
    const b = cellAt(2, 1, 2, 1);
    const items = [['B.Tech, Electrical Eng.', 'Delhi Technological University'], ['Research Intern', 'IIT Indore · vision-language'], ['Claude Certified Architect', 'Anthropic'], ['Azure Data Scientist', 'Microsoft Certified']];
    const out = items.map(([a, bb], i) => {
      const x = b.x + 18 + (i % 2) * (b.w / 2), y = b.y + 66 + Math.floor(i / 2) * 52;
      return `${sqr(x, y - 9, 8, C.L[3])}<text x="${x + 16}" y="${y}" font-family="${SANS}" font-size="13" font-weight="600" fill="${C.text}">${esc(a)}</text><text x="${x + 16}" y="${y + 17}" font-family="${SANS}" font-size="12" fill="${C.mute}">${esc(bb)}</text>`;
    }).join('');
    cards.push(cardBox(b, `${label(b, 'background')}${out}`));
  }

  // 11. Pam, the voice agent: no headline number yet, so it says what the agent does on a call.
  if (!who) {
    const b = cellAt(0, 2, 4, 1), T = 8;
    const pills = ['Inbound + outbound SIP', 'Caller verification', 'IVR / DTMF', 'Bookings · billing · payments', 'SIP REFER handoff + summary', 'Speech-model failover', 'RBAC + step-up auth', 'PII-safe logs'];
    const x0 = b.x + 330; let x = x0, y = b.y + 24;
    const out = pills.map((t, i) => {
      const w = Math.round(t.length * 6.5 + 20);
      if (x + w > b.x + b.w - 18) { x = x0; y += 34; }
      const a = i / pills.length, e = (i + 1) / pills.length;
      const s = `<rect x="${x}" y="${y}" width="${w}" height="26" rx="13" fill="${C.bg}" stroke="${C.edge}">${windows('stroke', C.edge, C.accent, [[a + 0.005, e - 0.005]], T)}</rect><text x="${x + w / 2}" y="${y + 17.5}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${C.text}">${esc(t)}</text>`;
      x += w + 8;
      return s;
    }).join('');
    // a small voice waveform made of squares
    const hs = [1, 2, 3, 2, 1, 2, 3, 3, 2, 1, 1, 2, 3, 2, 1, 2, 1], wx = b.x + 96, wy = b.y + 62;
    const wave = hs.map((h, i) => Array.from({ length: h }, (_, k) => sqr(wx + i * 9, wy - k * 9, 7, C.L[2], `<animate attributeName="fill" dur="1.6s" begin="${r3(i * 0.09)}s" repeatCount="indefinite" calcMode="discrete" values="${C.L[2]};${C.L[4]};${C.L[2]}" keyTimes="0;0.4;0.7"/>`)).join('')).join('');
    cards.push(cardBox(b, `${label(b, 'pam · voice agent')}${big(b, 'Pam')}${wave}${sub(b, 'A multi-tenant voice agent on LiveKit that')}${sub(b, 'takes the call, does the task and hands off.', 112)}${out}`));
  }

  const body = `<rect width="${W}" height="${H}" fill="${C.bg}"/>${cards.join('\n')}`;
  const alt = who
    ? 'At a glance: Krishna Nimmala, AI Engineer (GTM) at Innover Digital, Hyderabad, building Eurus. Focus: multi-agent systems, tool use and MCP, hybrid and graph RAG, voice agents, evals and guardrails, agent observability. Background: B.Tech in Electrical Engineering from Delhi Technological University, research intern at IIT Indore, Claude Certified Architect, Microsoft Certified Azure Data Scientist.'
    : 'Results: subpoena turnaround 20 minutes (was 2 weeks); classification 98.38% across 28 tiers, 1,191 documents, 16 banks; extraction about 95.4% across 8 tiers; 92% of transactions auto-reconciled; processing cost down 65%; forecast error 5.1% WAPE; 139 agent workflows shipped. Pam, a multi-tenant LiveKit voice agent: inbound and outbound SIP, caller verification, IVR/DTMF, bookings, billing and payments, SIP REFER handoff with summary, speech-model failover, RBAC and step-up auth, PII-safe logs.';
  return svg(W, H, alt, body);
}

// A symbol for every tool in the grid: [brand colour, 24×24 path]. Brand marks are the open Simple Icons set;
// the ones with no brand (null colour) are small drawings of my own and use the accent green.
const LOGOS = {
  "Python": ['#3776AB', "M11.858 0c-.978.005-1.913.088-2.736.234C6.7.662 6.26 1.558 6.26 3.21v2.182h5.725v.727H4.111c-1.664 0-3.121 1-3.577 2.903-.526 2.181-.549 3.542 0 5.82.407 1.694 1.379 2.902 3.043 2.902h1.969v-2.616c0-1.89 1.635-3.557 3.576-3.557h5.72c1.591 0 2.862-1.31 2.862-2.91v-5.45c0-1.553-1.309-2.718-2.863-2.977A18 18 0 0 0 11.858 0M8.762 1.755c.591 0 1.074.491 1.074 1.095 0 .601-.483 1.087-1.074 1.087A1.08 1.08 0 0 1 7.688 2.85c0-.604.48-1.095 1.074-1.095m9.656 4.364v2.543c0 1.971-1.671 3.63-3.577 3.63H9.122c-1.566 0-2.862 1.34-2.862 2.91v5.452c0 1.551 1.349 2.464 2.862 2.91 1.813.532 3.55.628 5.72 0 1.44-.418 2.862-1.258 2.862-2.91V18.47h-5.719v-.727h8.582c1.664 0 2.284-1.16 2.862-2.903.598-1.793.573-3.518 0-5.819-.41-1.656-1.196-2.903-2.862-2.903zm-3.216 13.807a1.08 1.08 0 0 1 1.074 1.088c0 .604-.48 1.094-1.074 1.094-.592 0-1.075-.49-1.075-1.094 0-.601.483-1.088 1.075-1.088"],
  "TypeScript": ['#3178C6', "M1.125 0C.502 0 0 .502 0 1.125v21.75C0 23.498.502 24 1.125 24h21.75c.623 0 1.125-.502 1.125-1.125V1.125C24 .502 23.498 0 22.875 0zm17.363 9.75c.612 0 1.154.037 1.627.111a6.38 6.38 0 0 1 1.306.34v2.458a3.95 3.95 0 0 0-.643-.361 5.093 5.093 0 0 0-.717-.26 5.453 5.453 0 0 0-1.426-.2c-.3 0-.573.028-.819.086a2.1 2.1 0 0 0-.623.242c-.17.104-.3.229-.393.374a.888.888 0 0 0-.14.49c0 .196.053.373.156.529.104.156.252.304.443.444s.423.276.696.41c.273.135.582.274.926.416.47.197.892.407 1.266.628.374.222.695.473.963.753.268.279.472.598.614.957.142.359.214.776.214 1.253 0 .657-.125 1.21-.373 1.656a3.033 3.033 0 0 1-1.012 1.085 4.38 4.38 0 0 1-1.487.596c-.566.12-1.163.18-1.79.18a9.916 9.916 0 0 1-1.84-.164 5.544 5.544 0 0 1-1.512-.493v-2.63a5.033 5.033 0 0 0 3.237 1.2c.333 0 .624-.03.872-.09.249-.06.456-.144.623-.25.166-.108.29-.234.373-.38a1.023 1.023 0 0 0-.074-1.089 2.12 2.12 0 0 0-.537-.5 5.597 5.597 0 0 0-.807-.444 27.72 27.72 0 0 0-1.007-.436c-.918-.383-1.602-.852-2.053-1.405-.45-.553-.676-1.222-.676-2.005 0-.614.123-1.141.369-1.582.246-.441.58-.804 1.004-1.089a4.494 4.494 0 0 1 1.47-.629 7.536 7.536 0 0 1 1.77-.201zm-15.113.188h9.563v2.166H9.506v9.646H6.789v-9.646H3.375z"],
  "SQL": [null, "M12 3c4.4 0 8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3V6c0-1.7 3.6-3 8-3zm0 2C8.400 5 6 5.900 6 6s2.400 1 6 1 6-.9 6-1-2.400-1-6-1zM6 8.700V12c0 .1 2.400 1 6 1s6-.9 6-1V8.700C16.500 9.500 14.300 10 12 10s-4.500-.5-6-1.300zm0 6V18c0 .1 2.400 1 6 1s6-.9 6-1v-3.300c-1.500.8-3.700 1.300-6 1.300s-4.500-.5-6-1.300z"],
  "C": ['#A8B9CC', "M16.5921 9.1962s-.354-3.298-3.627-3.39c-3.2741-.09-4.9552 2.474-4.9552 6.14 0 3.6651 1.858 6.5972 5.0451 6.5972 3.184 0 3.5381-3.665 3.5381-3.665l6.1041.365s.36 3.31-2.196 5.836c-2.552 2.5241-5.6901 2.9371-7.8762 2.9201-2.19-.017-5.2261.034-8.1602-2.97-2.938-3.0101-3.436-5.9302-3.436-8.8002 0-2.8701.556-6.6702 4.047-9.5502C7.444.72 9.849 0 12.254 0c10.0422 0 10.7172 9.2602 10.7172 9.2602z"],
  "C++": ['#00599C', "M22.394 6c-.167-.29-.398-.543-.652-.69L12.926.22c-.509-.294-1.34-.294-1.848 0L2.26 5.31c-.508.293-.923 1.013-.923 1.6v10.18c0 .294.104.62.271.91.167.29.398.543.652.69l8.816 5.09c.508.293 1.34.293 1.848 0l8.816-5.09c.254-.147.485-.4.652-.69.167-.29.27-.616.27-.91V6.91c.003-.294-.1-.62-.268-.91zM12 19.11c-3.92 0-7.109-3.19-7.109-7.11 0-3.92 3.19-7.11 7.11-7.11a7.133 7.133 0 016.156 3.553l-3.076 1.78a3.567 3.567 0 00-3.08-1.78A3.56 3.56 0 008.444 12 3.56 3.56 0 0012 15.555a3.57 3.57 0 003.08-1.778l3.078 1.78A7.135 7.135 0 0112 19.11zm7.11-6.715h-.79v.79h-.79v-.79h-.79v-.79h.79v-.79h.79v.79h.79zm2.962 0h-.79v.79h-.79v-.79h-.79v-.79h.79v-.79h.79v.79h.79z"],
  "Bash": ['#4EAA25', "M21.038,4.9l-7.577-4.498C13.009,0.134,12.505,0,12,0c-0.505,0-1.009,0.134-1.462,0.403L2.961,4.9 C2.057,5.437,1.5,6.429,1.5,7.503v8.995c0,1.073,0.557,2.066,1.462,2.603l7.577,4.497C10.991,23.866,11.495,24,12,24 c0.505,0,1.009-0.134,1.461-0.402l7.577-4.497c0.904-0.537,1.462-1.529,1.462-2.603V7.503C22.5,6.429,21.943,5.437,21.038,4.9z M15.17,18.946l0.013,0.646c0.001,0.078-0.05,0.167-0.111,0.198l-0.383,0.22c-0.061,0.031-0.111-0.007-0.112-0.085L14.57,19.29 c-0.328,0.136-0.66,0.169-0.872,0.084c-0.04-0.016-0.057-0.075-0.041-0.142l0.139-0.584c0.011-0.046,0.036-0.092,0.069-0.121 c0.012-0.011,0.024-0.02,0.036-0.026c0.022-0.011,0.043-0.014,0.062-0.006c0.229,0.077,0.521,0.041,0.802-0.101 c0.357-0.181,0.596-0.545,0.592-0.907c-0.003-0.328-0.181-0.465-0.613-0.468c-0.55,0.001-1.064-0.107-1.072-0.917 c-0.007-0.667,0.34-1.361,0.889-1.8l-0.007-0.652c-0.001-0.08,0.048-0.168,0.111-0.2l0.37-0.236 c0.061-0.031,0.111,0.007,0.112,0.087l0.006,0.653c0.273-0.109,0.511-0.138,0.726-0.088c0.047,0.012,0.067,0.076,0.048,0.151 l-0.144,0.578c-0.011,0.044-0.036,0.088-0.065,0.116c-0.012,0.012-0.025,0.021-0.038,0.028c-0.019,0.01-0.038,0.013-0.057,0.009 c-0.098-0.022-0.332-0.073-0.699,0.113c-0.385,0.195-0.52,0.53-0.517,0.778c0.003,0.297,0.155,0.387,0.681,0.396 c0.7,0.012,1.003,0.318,1.01,1.023C16.105,17.747,15.736,18.491,15.17,18.946z M19.143,17.859c0,0.06-0.008,0.116-0.058,0.145 l-1.916,1.164c-0.05,0.029-0.09,0.004-0.09-0.056v-0.494c0-0.06,0.037-0.093,0.087-0.122l1.887-1.129 c0.05-0.029,0.09-0.004,0.09,0.056V17.859z M20.459,6.797l-7.168,4.427c-0.894,0.523-1.553,1.109-1.553,2.187v8.833 c0,0.645,0.26,1.063,0.66,1.184c-0.131,0.023-0.264,0.039-0.398,0.039c-0.42,0-0.833-0.114-1.197-0.33L3.226,18.64 c-0.741-0.44-1.201-1.261-1.201-2.142V7.503c0-0.881,0.46-1.702,1.201-2.142l7.577-4.498c0.363-0.216,0.777-0.33,1.197-0.33 c0.419,0,0.833,0.114,1.197,0.33l7.577,4.498c0.624,0.371,1.046,1.013,1.164,1.732C21.686,6.557,21.12,6.411,20.459,6.797z"],
  "Agent Framework": ['#5E5E5E', "M0 0v11.408h11.408V0zm12.594 0v11.408H24V0zM0 12.594V24h11.408V12.594zm12.594 0V24H24V12.594z"],
  "LangGraph": ['#1C3C3C', "M5 19H10A5 5 0 115 14ZM19 14A5 5 0 1114 19H19ZM10 5A5 5 0 105 10V5ZM19 5V10A5 5 0 1014 5Z"],
  "LiveKit Agents": ['#FFFFFF', "M0 0v24h14.4v-4.799h4.8V24H24v-4.8h-4.799v-4.8h-4.8v4.8H4.8V0H0zm14.4 14.4V9.602h4.801V4.8H24V0h-4.8v4.8h-4.8v4.8H9.6v4.8h4.8z"],
  "MCP": ['#000000', "M13.85 0a4.16 4.16 0 0 0-2.95 1.217L1.456 10.66a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l9.442-9.442a2.49 2.49 0 0 1 3.541 0 2.49 2.49 0 0 1 0 3.541L8.59 12.97l-.1.1a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l.1-.098 7.03-7.034a2.49 2.49 0 0 1 3.542 0l.049.05a2.49 2.49 0 0 1 0 3.54l-8.54 8.54a1.96 1.96 0 0 0 0 2.755l1.753 1.753a.835.835 0 0 0 1.18 0 .835.835 0 0 0 0-1.18l-1.753-1.753a.266.266 0 0 1 0-.394l8.54-8.54a4.185 4.185 0 0 0 0-5.9l-.05-.05a4.16 4.16 0 0 0-2.95-1.218c-.2 0-.401.02-.6.048a4.17 4.17 0 0 0-1.17-3.552A4.16 4.16 0 0 0 13.85 0m0 3.333a.84.84 0 0 0-.59.245L6.275 10.56a4.186 4.186 0 0 0 0 5.902 4.186 4.186 0 0 0 5.902 0L19.16 9.48a.835.835 0 0 0 0-1.18.835.835 0 0 0-1.18 0l-6.985 6.984a2.49 2.49 0 0 1-3.54 0 2.49 2.49 0 0 1 0-3.54l6.983-6.985a.835.835 0 0 0 0-1.18.84.84 0 0 0-.59-.245"],
  "Graph RAG": [null, "M5 3a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zm14 0a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM12 16a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7 4.9h10v1.2H7zM6.6 7.4l4.6 8.4-1 .6-4.7-8.4zm10.8 0 1 .6-4.6 8.4-1-.6z"],
  "LLM-judge evals": [null, "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.6 14.6-4.2-4.2 1.4-1.4 2.8 2.8 6-6 1.4 1.4z"],
  "Azure AI Foundry": ['#0078D4', "M22.379 23.343a1.62 1.62 0 0 0 1.536-2.14v.002L17.35 1.76A1.62 1.62 0 0 0 15.816.657H8.184A1.62 1.62 0 0 0 6.65 1.76L.086 21.204a1.62 1.62 0 0 0 1.536 2.139h4.741a1.62 1.62 0 0 0 1.535-1.103l.977-2.892 4.947 3.675c.28.208.618.32.966.32m-3.084-12.531 3.624 10.739a.54.54 0 0 1-.51.713v-.001h-.03a.54.54 0 0 1-.322-.106l-9.287-6.9h4.853m6.313 7.006c.116-.326.13-.694.007-1.058L9.79 1.76a1.722 1.722 0 0 0-.007-.02h6.034a.54.54 0 0 1 .512.366l6.562 19.445a.54.54 0 0 1-.338.684"],
  "Azure OpenAI": ['#412991', "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"],
  "OpenAI": ['#412991', "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"],
  "Anthropic Claude": ['#D97757', "m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"],
  "AWS Bedrock": ['#FF9900', "M6.763 10.036c0 .296.032.535.088.71.064.176.144.368.256.576.04.063.056.127.056.183 0 .08-.048.16-.152.24l-.503.335a.383.383 0 0 1-.208.072c-.08 0-.16-.04-.239-.112a2.47 2.47 0 0 1-.287-.375 6.18 6.18 0 0 1-.248-.471c-.622.734-1.405 1.101-2.347 1.101-.67 0-1.205-.191-1.596-.574-.391-.384-.59-.894-.59-1.533 0-.678.239-1.23.726-1.644.487-.415 1.133-.623 1.955-.623.272 0 .551.024.846.064.296.04.6.104.918.176v-.583c0-.607-.127-1.03-.375-1.277-.255-.248-.686-.367-1.3-.367-.28 0-.568.031-.863.103-.295.072-.583.16-.862.272a2.287 2.287 0 0 1-.28.104.488.488 0 0 1-.127.023c-.112 0-.168-.08-.168-.247v-.391c0-.128.016-.224.056-.28a.597.597 0 0 1 .224-.167c.279-.144.614-.264 1.005-.36a4.84 4.84 0 0 1 1.246-.151c.95 0 1.644.216 2.091.647.439.43.662 1.085.662 1.963v2.586zm-3.24 1.214c.263 0 .534-.048.822-.144.287-.096.543-.271.758-.51.128-.152.224-.32.272-.512.047-.191.08-.423.08-.694v-.335a6.66 6.66 0 0 0-.735-.136 6.02 6.02 0 0 0-.75-.048c-.535 0-.926.104-1.19.32-.263.215-.39.518-.39.917 0 .375.095.655.295.846.191.2.47.296.838.296zm6.41.862c-.144 0-.24-.024-.304-.08-.064-.048-.12-.16-.168-.311L7.586 5.55a1.398 1.398 0 0 1-.072-.32c0-.128.064-.2.191-.2h.783c.151 0 .255.025.31.08.065.048.113.16.16.312l1.342 5.284 1.245-5.284c.04-.16.088-.264.151-.312a.549.549 0 0 1 .32-.08h.638c.152 0 .256.025.32.08.063.048.12.16.151.312l1.261 5.348 1.381-5.348c.048-.16.104-.264.16-.312a.52.52 0 0 1 .311-.08h.743c.127 0 .2.065.2.2 0 .04-.009.08-.017.128a1.137 1.137 0 0 1-.056.2l-1.923 6.17c-.048.16-.104.263-.168.311a.51.51 0 0 1-.303.08h-.687c-.151 0-.255-.024-.32-.08-.063-.056-.119-.16-.15-.32l-1.238-5.148-1.23 5.14c-.04.16-.087.264-.15.32-.065.056-.177.08-.32.08zm10.256.215c-.415 0-.83-.048-1.229-.143-.399-.096-.71-.2-.918-.32-.128-.071-.215-.151-.247-.223a.563.563 0 0 1-.048-.224v-.407c0-.167.064-.247.183-.247.048 0 .096.008.144.024.048.016.12.048.2.08.271.12.566.215.878.279.319.064.63.096.95.096.502 0 .894-.088 1.165-.264a.86.86 0 0 0 .415-.758.777.777 0 0 0-.215-.559c-.144-.151-.416-.287-.807-.415l-1.157-.36c-.583-.183-1.014-.454-1.277-.813a1.902 1.902 0 0 1-.4-1.158c0-.335.073-.63.216-.886.144-.255.335-.479.575-.654.24-.184.51-.32.83-.415.32-.096.655-.136 1.006-.136.175 0 .359.008.535.032.183.024.35.056.518.088.16.04.312.08.455.127.144.048.256.096.336.144a.69.69 0 0 1 .24.2.43.43 0 0 1 .071.263v.375c0 .168-.064.256-.184.256a.83.83 0 0 1-.303-.096 3.652 3.652 0 0 0-1.532-.311c-.455 0-.815.071-1.062.223-.248.152-.375.383-.375.71 0 .224.08.416.24.567.159.152.454.304.877.44l1.134.358c.574.184.99.44 1.237.767.247.327.367.702.367 1.117 0 .343-.072.655-.207.926-.144.272-.336.511-.583.703-.248.2-.543.343-.886.447-.36.111-.734.167-1.142.167zM21.698 16.207c-2.626 1.94-6.442 2.969-9.722 2.969-4.598 0-8.74-1.7-11.87-4.526-.247-.223-.024-.527.272-.351 3.384 1.963 7.559 3.153 11.877 3.153 2.914 0 6.114-.607 9.06-1.852.439-.2.814.287.383.607zM22.792 14.961c-.336-.43-2.22-.207-3.074-.103-.255.032-.295-.192-.063-.36 1.5-1.053 3.967-.75 4.254-.399.287.36-.08 2.826-1.485 4.007-.215.184-.423.088-.327-.151.32-.79 1.03-2.57.695-2.994z"],
  "Vertex AI": ['#4285F4', "M12.19 2.38a9.344 9.344 0 0 0-9.234 6.893c.053-.02-.055.013 0 0-3.875 2.551-3.922 8.11-.247 10.941l.006-.007-.007.03a6.717 6.717 0 0 0 4.077 1.356h5.173l.03.03h5.192c6.687.053 9.376-8.605 3.835-12.35a9.365 9.365 0 0 0-2.821-4.552l-.043.043.006-.05A9.344 9.344 0 0 0 12.19 2.38zm-.358 4.146c1.244-.04 2.518.368 3.486 1.15a5.186 5.186 0 0 1 1.862 4.078v.518c3.53-.07 3.53 5.262 0 5.193h-5.193l-.008.009v-.04H6.785a2.59 2.59 0 0 1-1.067-.23h.001a2.597 2.597 0 1 1 3.437-3.437l3.013-3.012A6.747 6.747 0 0 0 8.11 8.24c.018-.01.04-.026.054-.023a5.186 5.186 0 0 1 3.67-1.69z"],
  "Databricks": ['#FF3621', "M.95 14.184L12 20.403l9.919-5.55v2.21L12 22.662l-10.484-5.96-.565.308v.77L12 24l11.05-6.218v-4.317l-.515-.309L12 19.118l-9.867-5.653v-2.21L12 16.805l11.05-6.218V6.32l-.515-.308L12 11.974 2.647 6.681 12 1.388l7.76 4.368.668-.411v-.566L12 0 .95 6.27v.72L12 13.207l9.919-5.55v2.26L12 15.52 1.516 9.56l-.565.308Z"],
  "PySpark": ['#E25A1C', "M10.812 0c-.425.013-.845.215-1.196.605a3.593 3.593 0 00-.493.722c-.355.667-.425 1.415-.556 2.143a551.9 551.9 0 00-.726 4.087c-.027.16-.096.227-.244.273C5.83 8.386 4.06 8.94 2.3 9.514c-.387.125-.773.289-1.114.506-1.042.665-1.196 1.753-.415 2.71.346.422.79.715 1.284.936 1.1.49 2.202.976 3.3 1.47.019.01.036.013.053.019h-.004l1.306.535c0 .023.002.045 0 .073-.2 2.03-.39 4.063-.58 6.095-.04.419-.012.831.134 1.23.317.87 1.065 1.148 1.881.701.372-.204.666-.497.937-.818 1.372-1.623 2.746-3.244 4.113-4.872.111-.133.205-.15.363-.098.349.117.697.231 1.045.347h.001c.02.012.045.02.073.03l.142.042c1.248.416 2.68.775 3.929 1.19.4.132.622.164 1.045.098.311-.048.592-.062.828-.236.602-.33.995-.957.988-1.682-.005-.427-.154-.813-.35-1.186-.82-1.556-1.637-3.113-2.461-4.666-.078-.148-.076-.243.037-.375 1.381-1.615 2.756-3.236 4.133-4.855.272-.32.513-.658.653-1.058.308-.878-.09-1.57-1-1.741a2.783 2.783 0 00-1.235.069c-1.974.521-3.947 1.041-5.918 1.57-.175.047-.26.015-.355-.144a353.08 353.08 0 00-2.421-4.018 4.61 4.61 0 00-.652-.849c-.371-.37-.802-.549-1.227-.536zm.172 3.703a.592.592 0 01.189.211c.87 1.446 1.742 2.89 2.609 4.338.07.118.135.16.277.121 1.525-.41 3.052-.813 4.579-1.217.367-.098.735-.193 1.103-.289a.399.399 0 01-.1.2c-1.259 1.48-2.516 2.962-3.779 4.438-.11.13-.12.22-.04.37.937 1.803 1.768 3.309 2.498 4.76l-3.696-1.019c-.538-.18-1.077-.358-1.615-.539-.163-.055-.25-.03-.36.1-1.248 1.488-2.504 2.97-3.759 4.454a.398.398 0 01-.18.132c.035-.378.068-.757.104-1.136.149-1.572.297-3.144.451-4.716-.03-.318.117-.405-.322-.545-1.493-.593-3.346-1.321-4.816-1.905a.595.595 0 01.24-.134c1.797-.57 3.595-1.14 5.394-1.705.127-.04.199-.092.211-.233.013-.148.05-.294.076-.441.241-1.363.483-2.726.726-4.088.068-.386.14-.771.21-1.157z"],
  "MLflow": ['#0194E2', "M11.883.002a12.044 12.044 0 0 0-9.326 19.463l3.668-2.694A7.573 7.573 0 0 1 12.043 4.45v2.867l6.908-5.14A12.012 12.012 0 0 0 11.883.002zm9.562 4.533L17.777 7.23a7.573 7.573 0 0 1-5.818 12.322v-2.867l-6.908 5.14a12.046 12.046 0 0 0 16.394-17.29z"],
  "Hugging Face": ['#FFD21E', "M12.025 1.13c-5.77 0-10.449 4.647-10.449 10.378 0 1.112.178 2.181.503 3.185.064-.222.203-.444.416-.577a.96.96 0 0 1 .524-.15c.293 0 .584.124.84.284.278.173.48.408.71.694.226.282.458.611.684.951v-.014c.017-.324.106-.622.264-.874s.403-.487.762-.543c.3-.047.596.06.787.203s.31.313.4.467c.15.257.212.468.233.542.01.026.653 1.552 1.657 2.54.616.605 1.01 1.223 1.082 1.912.055.537-.096 1.059-.38 1.572.637.121 1.294.187 1.967.187.657 0 1.298-.063 1.921-.178-.287-.517-.44-1.041-.384-1.581.07-.69.465-1.307 1.081-1.913 1.004-.987 1.647-2.513 1.657-2.539.021-.074.083-.285.233-.542.09-.154.208-.323.4-.467a1.08 1.08 0 0 1 .787-.203c.359.056.604.29.762.543s.247.55.265.874v.015c.225-.34.457-.67.683-.952.23-.286.432-.52.71-.694.257-.16.547-.284.84-.285a.97.97 0 0 1 .524.151c.228.143.373.388.43.625l.006.04a10.3 10.3 0 0 0 .534-3.273c0-5.731-4.678-10.378-10.449-10.378M8.327 6.583a1.5 1.5 0 0 1 .713.174 1.487 1.487 0 0 1 .617 2.013c-.183.343-.762-.214-1.102-.094-.38.134-.532.914-.917.71a1.487 1.487 0 0 1 .69-2.803m7.486 0a1.487 1.487 0 0 1 .689 2.803c-.385.204-.536-.576-.916-.71-.34-.12-.92.437-1.103.094a1.487 1.487 0 0 1 .617-2.013 1.5 1.5 0 0 1 .713-.174m-10.68 1.55a.96.96 0 1 1 0 1.921.96.96 0 0 1 0-1.92m13.838 0a.96.96 0 1 1 0 1.92.96.96 0 0 1 0-1.92M8.489 11.458c.588.01 1.965 1.157 3.572 1.164 1.607-.007 2.984-1.155 3.572-1.164.196-.003.305.12.305.454 0 .886-.424 2.328-1.563 3.202-.22-.756-1.396-1.366-1.63-1.32q-.011.001-.02.006l-.044.026-.01.008-.03.024q-.018.017-.035.036l-.032.04a1 1 0 0 0-.058.09l-.014.025q-.049.088-.11.19a1 1 0 0 1-.083.116 1.2 1.2 0 0 1-.173.18q-.035.029-.075.058a1.3 1.3 0 0 1-.251-.243 1 1 0 0 1-.076-.107c-.124-.193-.177-.363-.337-.444-.034-.016-.104-.008-.2.022q-.094.03-.216.087-.06.028-.125.063l-.13.074q-.067.04-.136.086a3 3 0 0 0-.135.096 3 3 0 0 0-.26.219 2 2 0 0 0-.12.121 2 2 0 0 0-.106.128l-.002.002a2 2 0 0 0-.09.132l-.001.001a1.2 1.2 0 0 0-.105.212q-.013.036-.024.073c-1.139-.875-1.563-2.317-1.563-3.203 0-.334.109-.457.305-.454m.836 10.354c.824-1.19.766-2.082-.365-3.194-1.13-1.112-1.789-2.738-1.789-2.738s-.246-.945-.806-.858-.97 1.499.202 2.362c1.173.864-.233 1.45-.685.64-.45-.812-1.683-2.896-2.322-3.295s-1.089-.175-.938.647 2.822 2.813 2.562 3.244-1.176-.506-1.176-.506-2.866-2.567-3.49-1.898.473 1.23 2.037 2.16c1.564.932 1.686 1.178 1.464 1.53s-3.675-2.511-4-1.297c-.323 1.214 3.524 1.567 3.287 2.405-.238.839-2.71-1.587-3.216-.642-.506.946 3.49 2.056 3.522 2.064 1.29.33 4.568 1.028 5.713-.624m5.349 0c-.824-1.19-.766-2.082.365-3.194 1.13-1.112 1.789-2.738 1.789-2.738s.246-.945.806-.858.97 1.499-.202 2.362c-1.173.864.233 1.45.685.64.451-.812 1.683-2.896 2.322-3.295s1.089-.175.938.647-2.822 2.813-2.562 3.244 1.176-.506 1.176-.506 2.866-2.567 3.49-1.898-.473 1.23-2.037 2.16c-1.564.932-1.686 1.178-1.464 1.53s3.675-2.511 4-1.297c.323 1.214-3.524 1.567-3.287 2.405.238.839 2.71-1.587 3.216-.642.506.946-3.49 2.056-3.522 2.064-1.29.33-4.568 1.028-5.713-.624"],
  "PyTorch": ['#EE4C2C', "M12.005 0L4.952 7.053a9.865 9.865 0 000 14.022 9.866 9.866 0 0014.022 0c3.984-3.9 3.986-10.205.085-14.023l-1.744 1.743c2.904 2.905 2.904 7.634 0 10.538s-7.634 2.904-10.538 0-2.904-7.634 0-10.538l4.647-4.646.582-.665zm3.568 3.899a1.327 1.327 0 00-1.327 1.327 1.327 1.327 0 001.327 1.328A1.327 1.327 0 0016.9 5.226 1.327 1.327 0 0015.573 3.9z"],
  "LoRA / QLoRA": [null, "M12 2 2 7l10 5 10-5zM2 12l10 5 10-5-2.2-1.1L12 14.8 4.2 10.9zM2 17l10 5 10-5-2.2-1.1L12 19.8 4.2 15.9z"],
  "Azure": ['#0078D4', "M22.379 23.343a1.62 1.62 0 0 0 1.536-2.14v.002L17.35 1.76A1.62 1.62 0 0 0 15.816.657H8.184A1.62 1.62 0 0 0 6.65 1.76L.086 21.204a1.62 1.62 0 0 0 1.536 2.139h4.741a1.62 1.62 0 0 0 1.535-1.103l.977-2.892 4.947 3.675c.28.208.618.32.966.32m-3.084-12.531 3.624 10.739a.54.54 0 0 1-.51.713v-.001h-.03a.54.54 0 0 1-.322-.106l-9.287-6.9h4.853m6.313 7.006c.116-.326.13-.694.007-1.058L9.79 1.76a1.722 1.722 0 0 0-.007-.02h6.034a.54.54 0 0 1 .512.366l6.562 19.445a.54.54 0 0 1-.338.684"],
  "AWS": ['#FF9900', "M6.763 10.036c0 .296.032.535.088.71.064.176.144.368.256.576.04.063.056.127.056.183 0 .08-.048.16-.152.24l-.503.335a.383.383 0 0 1-.208.072c-.08 0-.16-.04-.239-.112a2.47 2.47 0 0 1-.287-.375 6.18 6.18 0 0 1-.248-.471c-.622.734-1.405 1.101-2.347 1.101-.67 0-1.205-.191-1.596-.574-.391-.384-.59-.894-.59-1.533 0-.678.239-1.23.726-1.644.487-.415 1.133-.623 1.955-.623.272 0 .551.024.846.064.296.04.6.104.918.176v-.583c0-.607-.127-1.03-.375-1.277-.255-.248-.686-.367-1.3-.367-.28 0-.568.031-.863.103-.295.072-.583.16-.862.272a2.287 2.287 0 0 1-.28.104.488.488 0 0 1-.127.023c-.112 0-.168-.08-.168-.247v-.391c0-.128.016-.224.056-.28a.597.597 0 0 1 .224-.167c.279-.144.614-.264 1.005-.36a4.84 4.84 0 0 1 1.246-.151c.95 0 1.644.216 2.091.647.439.43.662 1.085.662 1.963v2.586zm-3.24 1.214c.263 0 .534-.048.822-.144.287-.096.543-.271.758-.51.128-.152.224-.32.272-.512.047-.191.08-.423.08-.694v-.335a6.66 6.66 0 0 0-.735-.136 6.02 6.02 0 0 0-.75-.048c-.535 0-.926.104-1.19.32-.263.215-.39.518-.39.917 0 .375.095.655.295.846.191.2.47.296.838.296zm6.41.862c-.144 0-.24-.024-.304-.08-.064-.048-.12-.16-.168-.311L7.586 5.55a1.398 1.398 0 0 1-.072-.32c0-.128.064-.2.191-.2h.783c.151 0 .255.025.31.08.065.048.113.16.16.312l1.342 5.284 1.245-5.284c.04-.16.088-.264.151-.312a.549.549 0 0 1 .32-.08h.638c.152 0 .256.025.32.08.063.048.12.16.151.312l1.261 5.348 1.381-5.348c.048-.16.104-.264.16-.312a.52.52 0 0 1 .311-.08h.743c.127 0 .2.065.2.2 0 .04-.009.08-.017.128a1.137 1.137 0 0 1-.056.2l-1.923 6.17c-.048.16-.104.263-.168.311a.51.51 0 0 1-.303.08h-.687c-.151 0-.255-.024-.32-.08-.063-.056-.119-.16-.15-.32l-1.238-5.148-1.23 5.14c-.04.16-.087.264-.15.32-.065.056-.177.08-.32.08zm10.256.215c-.415 0-.83-.048-1.229-.143-.399-.096-.71-.2-.918-.32-.128-.071-.215-.151-.247-.223a.563.563 0 0 1-.048-.224v-.407c0-.167.064-.247.183-.247.048 0 .096.008.144.024.048.016.12.048.2.08.271.12.566.215.878.279.319.064.63.096.95.096.502 0 .894-.088 1.165-.264a.86.86 0 0 0 .415-.758.777.777 0 0 0-.215-.559c-.144-.151-.416-.287-.807-.415l-1.157-.36c-.583-.183-1.014-.454-1.277-.813a1.902 1.902 0 0 1-.4-1.158c0-.335.073-.63.216-.886.144-.255.335-.479.575-.654.24-.184.51-.32.83-.415.32-.096.655-.136 1.006-.136.175 0 .359.008.535.032.183.024.35.056.518.088.16.04.312.08.455.127.144.048.256.096.336.144a.69.69 0 0 1 .24.2.43.43 0 0 1 .071.263v.375c0 .168-.064.256-.184.256a.83.83 0 0 1-.303-.096 3.652 3.652 0 0 0-1.532-.311c-.455 0-.815.071-1.062.223-.248.152-.375.383-.375.71 0 .224.08.416.24.567.159.152.454.304.877.44l1.134.358c.574.184.99.44 1.237.767.247.327.367.702.367 1.117 0 .343-.072.655-.207.926-.144.272-.336.511-.583.703-.248.2-.543.343-.886.447-.36.111-.734.167-1.142.167zM21.698 16.207c-2.626 1.94-6.442 2.969-9.722 2.969-4.598 0-8.74-1.7-11.87-4.526-.247-.223-.024-.527.272-.351 3.384 1.963 7.559 3.153 11.877 3.153 2.914 0 6.114-.607 9.06-1.852.439-.2.814.287.383.607zM22.792 14.961c-.336-.43-2.22-.207-3.074-.103-.255.032-.295-.192-.063-.36 1.5-1.053 3.967-.75 4.254-.399.287.36-.08 2.826-1.485 4.007-.215.184-.423.088-.327-.151.32-.79 1.03-2.57.695-2.994z"],
  "Terraform": ['#844FBA', "M1.44 0v7.575l6.561 3.79V3.787zm21.12 4.227l-6.561 3.791v7.574l6.56-3.787zM8.72 4.23v7.575l6.561 3.787V8.018zm0 8.405v7.575L15.28 24v-7.578z"],
  "Docker": ['#2496ED', "M20.5 5A2.5 2.5 0 0 0 18 7.5 2.5 2.5 0 0 0 15.5 5H12v2a3 3 0 0 0 3 3h1.5v1.5H15A4.5 4.5 0 0 1 10.5 7V5H4a4 4 0 0 0-4 4v6a4 4 0 0 0 4 4h11a4 4 0 0 0 4-4v-5h2a3 3 0 0 0 3-3V5Z"],
  "Kubernetes": ['#326CE5', "M10.204 14.35l.007.01-.999 2.413a5.171 5.171 0 0 1-2.075-2.597l2.578-.437.004.005a.44.44 0 0 1 .484.606zm-.833-2.129a.44.44 0 0 0 .173-.756l.002-.011L7.585 9.7a5.143 5.143 0 0 0-.73 3.255l2.514-.725.002-.009zm1.145-1.98a.44.44 0 0 0 .699-.337l.01-.005.15-2.62a5.144 5.144 0 0 0-3.01 1.442l2.147 1.523.004-.002zm.76 2.75l.723.349.722-.347.18-.78-.5-.623h-.804l-.5.623.179.779zm1.5-3.095a.44.44 0 0 0 .7.336l.008.003 2.134-1.513a5.188 5.188 0 0 0-2.992-1.442l.148 2.615.002.001zm10.876 5.97l-5.773 7.181a1.6 1.6 0 0 1-1.248.594l-9.261.003a1.6 1.6 0 0 1-1.247-.596l-5.776-7.18a1.583 1.583 0 0 1-.307-1.34L2.1 5.573c.108-.47.425-.864.863-1.073L11.305.513a1.606 1.606 0 0 1 1.385 0l8.345 3.985c.438.209.755.604.863 1.073l2.062 8.955c.108.47-.005.963-.308 1.34zm-3.289-2.057c-.042-.01-.103-.026-.145-.034-.174-.033-.315-.025-.479-.038-.35-.037-.638-.067-.895-.148-.105-.04-.18-.165-.216-.216l-.201-.059a6.45 6.45 0 0 0-.105-2.332 6.465 6.465 0 0 0-.936-2.163c.052-.047.15-.133.177-.159.008-.09.001-.183.094-.282.197-.185.444-.338.743-.522.142-.084.273-.137.415-.242.032-.024.076-.062.11-.089.24-.191.295-.52.123-.736-.172-.216-.506-.236-.745-.045-.034.027-.08.062-.111.088-.134.116-.217.23-.33.35-.246.25-.45.458-.673.609-.097.056-.239.037-.303.033l-.19.135a6.545 6.545 0 0 0-4.146-2.003l-.012-.223c-.065-.062-.143-.115-.163-.25-.022-.268.015-.557.057-.905.023-.163.061-.298.068-.475.001-.04-.001-.099-.001-.142 0-.306-.224-.555-.5-.555-.275 0-.499.249-.499.555l.001.014c0 .041-.002.092 0 .128.006.177.044.312.067.475.042.348.078.637.056.906a.545.545 0 0 1-.162.258l-.012.211a6.424 6.424 0 0 0-4.166 2.003 8.373 8.373 0 0 1-.18-.128c-.09.012-.18.04-.297-.029-.223-.15-.427-.358-.673-.608-.113-.12-.195-.234-.329-.349-.03-.026-.077-.062-.111-.088a.594.594 0 0 0-.348-.132.481.481 0 0 0-.398.176c-.172.216-.117.546.123.737l.007.005.104.083c.142.105.272.159.414.242.299.185.546.338.743.522.076.082.09.226.1.288l.16.143a6.462 6.462 0 0 0-1.02 4.506l-.208.06c-.055.072-.133.184-.215.217-.257.081-.546.11-.895.147-.164.014-.305.006-.48.039-.037.007-.09.02-.133.03l-.004.002-.007.002c-.295.071-.484.342-.423.608.061.267.349.429.645.365l.007-.001.01-.003.129-.029c.17-.046.294-.113.448-.172.33-.118.604-.217.87-.256.112-.009.23.069.288.101l.217-.037a6.5 6.5 0 0 0 2.88 3.596l-.09.218c.033.084.069.199.044.282-.097.252-.263.517-.452.813-.091.136-.185.242-.268.399-.02.037-.045.095-.064.134-.128.275-.034.591.213.71.248.12.556-.007.69-.282v-.002c.02-.039.046-.09.062-.127.07-.162.094-.301.144-.458.132-.332.205-.68.387-.897.05-.06.13-.082.215-.105l.113-.205a6.453 6.453 0 0 0 4.609.012l.106.192c.086.028.18.042.256.155.136.232.229.507.342.84.05.156.074.295.145.457.016.037.043.09.062.129.133.276.442.402.69.282.247-.118.341-.435.213-.71-.02-.039-.045-.096-.065-.134-.083-.156-.177-.261-.268-.398-.19-.296-.346-.541-.443-.793-.04-.13.007-.21.038-.294-.018-.022-.059-.144-.083-.202a6.499 6.499 0 0 0 2.88-3.622c.064.01.176.03.213.038.075-.05.144-.114.28-.104.266.039.54.138.87.256.154.06.277.128.448.173.036.01.088.019.13.028l.009.003.007.001c.297.064.584-.098.645-.365.06-.266-.128-.537-.423-.608zM16.4 9.701l-1.95 1.746v.005a.44.44 0 0 0 .173.757l.003.01 2.526.728a5.199 5.199 0 0 0-.108-1.674A5.208 5.208 0 0 0 16.4 9.7zm-4.013 5.325a.437.437 0 0 0-.404-.232.44.44 0 0 0-.372.233h-.002l-1.268 2.292a5.164 5.164 0 0 0 3.326.003l-1.27-2.296h-.01zm1.888-1.293a.44.44 0 0 0-.27.036.44.44 0 0 0-.214.572l-.003.004 1.01 2.438a5.15 5.15 0 0 0 2.081-2.615l-2.6-.44-.004.005z"],
  "GitHub Actions": ['#2088FF', "M10.984 13.836a.5.5 0 0 1-.353-.146l-.745-.743a.5.5 0 1 1 .706-.708l.392.391 1.181-1.18a.5.5 0 0 1 .708.707l-1.535 1.533a.504.504 0 0 1-.354.146zm9.353-.147l1.534-1.532a.5.5 0 0 0-.707-.707l-1.181 1.18-.392-.391a.5.5 0 1 0-.706.708l.746.743a.497.497 0 0 0 .706-.001zM4.527 7.452l2.557-1.585A1 1 0 0 0 7.09 4.17L4.533 2.56A1 1 0 0 0 3 3.406v3.196a1.001 1.001 0 0 0 1.527.85zm2.03-2.436L4 6.602V3.406l2.557 1.61zM24 12.5c0 1.93-1.57 3.5-3.5 3.5a3.503 3.503 0 0 1-3.46-3h-2.08a3.503 3.503 0 0 1-3.46 3 3.502 3.502 0 0 1-3.46-3h-.558c-.972 0-1.85-.399-2.482-1.042V17c0 1.654 1.346 3 3 3h.04c.244-1.693 1.7-3 3.46-3 1.93 0 3.5 1.57 3.5 3.5S13.43 24 11.5 24a3.502 3.502 0 0 1-3.46-3H8c-2.206 0-4-1.794-4-4V9.899A5.008 5.008 0 0 1 0 5c0-2.757 2.243-5 5-5s5 2.243 5 5a5.005 5.005 0 0 1-4.952 4.998A2.482 2.482 0 0 0 7.482 12h.558c.244-1.693 1.7-3 3.46-3a3.502 3.502 0 0 1 3.46 3h2.08a3.503 3.503 0 0 1 3.46-3c1.93 0 3.5 1.57 3.5 3.5zm-15 8c0 1.378 1.122 2.5 2.5 2.5s2.5-1.122 2.5-2.5-1.122-2.5-2.5-2.5S9 19.122 9 20.5zM5 9c2.206 0 4-1.794 4-4S7.206 1 5 1 1 2.794 1 5s1.794 4 4 4zm9 3.5c0-1.378-1.122-2.5-2.5-2.5S9 11.122 9 12.5s1.122 2.5 2.5 2.5 2.5-1.122 2.5-2.5zm9 0c0-1.378-1.122-2.5-2.5-2.5S18 11.122 18 12.5s1.122 2.5 2.5 2.5 2.5-1.122 2.5-2.5zm-13 8a.5.5 0 1 0 1 0 .5.5 0 0 0-1 0zm2 0a.5.5 0 1 0 1 0 .5.5 0 0 0-1 0zm12 0c0 1.93-1.57 3.5-3.5 3.5a3.503 3.503 0 0 1-3.46-3.002c-.007.001-.013.005-.021.005l-.506.017h-.017a.5.5 0 0 1-.016-.999l.506-.017c.018-.002.035.006.052.007A3.503 3.503 0 0 1 20.5 17c1.93 0 3.5 1.57 3.5 3.5zm-1 0c0-1.378-1.122-2.5-2.5-2.5S18 19.122 18 20.5s1.122 2.5 2.5 2.5 2.5-1.122 2.5-2.5z"],
  "FastAPI": ['#009688', "M12 .0387C5.3729.0384.0003 5.3931 0 11.9988c-.001 6.6066 5.372 11.9628 12 11.9625 6.628.0003 12.001-5.3559 12-11.9625-.0003-6.6057-5.3729-11.9604-12-11.96m-.829 5.4153h7.55l-7.5805 5.3284h5.1828L5.279 18.5436q2.9466-6.5444 5.892-13.0896"],
  "NestJS": ['#E0234E', "M14.131.047c-.173 0-.334.037-.483.087.316.21.49.49.576.806.007.043.019.074.025.117a.681.681 0 0 1 .013.112c.024.545-.143.614-.26.936-.18.415-.13.861.086 1.22a.74.74 0 0 0 .074.137c-.235-1.568 1.073-1.803 1.314-2.293.019-.428-.334-.713-.613-.911a1.37 1.37 0 0 0-.732-.21zM16.102.4c-.024.143-.006.106-.012.18-.006.05-.006.112-.012.161-.013.05-.025.1-.044.149-.012.05-.03.1-.05.149l-.067.142c-.02.025-.031.05-.05.075l-.037.055a2.152 2.152 0 0 1-.093.124c-.037.038-.068.081-.112.112v.006c-.037.031-.074.068-.118.1-.13.099-.278.173-.415.266-.043.03-.087.056-.124.093a.906.906 0 0 0-.118.099c-.043.037-.074.074-.111.118-.031.037-.068.08-.093.124a1.582 1.582 0 0 0-.087.13c-.025.05-.043.093-.068.142-.019.05-.037.093-.05.143a2.007 2.007 0 0 0-.043.155c-.006.025-.006.056-.012.08-.007.025-.007.05-.013.075 0 .05-.006.105-.006.155 0 .037 0 .074.006.111 0 .05.006.1.019.155.006.05.018.1.03.15.02.049.032.098.05.148.013.03.031.062.044.087l-1.426-.552c-.241-.068-.477-.13-.719-.186l-.39-.093c-.372-.074-.75-.13-1.128-.167-.013 0-.019-.006-.031-.006A11.082 11.082 0 0 0 8.9 2.855c-.378.025-.756.074-1.134.136a12.45 12.45 0 0 0-.837.174l-.279.074c-.092.037-.18.08-.266.118l-.205.093c-.012.006-.024.006-.03.012-.063.031-.118.056-.174.087a2.738 2.738 0 0 0-.236.118c-.043.018-.086.043-.124.062a.559.559 0 0 1-.055.03c-.056.032-.112.063-.162.094a1.56 1.56 0 0 0-.148.093c-.044.03-.087.055-.124.086-.006.007-.013.007-.019.013-.037.025-.08.056-.118.087l-.012.012-.093.074c-.012.007-.025.019-.037.025-.031.025-.062.056-.093.08-.006.013-.019.02-.025.025-.037.038-.074.069-.111.106-.007 0-.007.006-.013.012a1.742 1.742 0 0 0-.111.106c-.007.006-.007.012-.013.012a1.454 1.454 0 0 0-.093.1c-.012.012-.03.024-.043.036a1.374 1.374 0 0 1-.106.112c-.006.012-.018.019-.024.03-.05.05-.093.1-.143.15l-.018.018c-.1.106-.205.211-.317.304-.111.1-.229.192-.347.273a3.777 3.777 0 0 1-.762.421c-.13.056-.267.106-.403.149-.26.056-.527.161-.756.18-.05 0-.105.012-.155.018l-.155.037-.149.056c-.05.019-.099.044-.148.068-.044.031-.093.056-.137.087a1.011 1.011 0 0 0-.124.106c-.043.03-.087.074-.124.111-.037.043-.074.08-.105.124-.031.05-.068.093-.093.143a1.092 1.092 0 0 0-.087.142c-.025.056-.05.106-.068.161-.019.05-.037.106-.056.161-.012.05-.025.1-.03.15 0 .005-.007.012-.007.018-.012.056-.012.13-.019.167C.006 7.95 0 7.986 0 8.03a.657.657 0 0 0 .074.31v.006c.019.037.044.075.069.112.024.037.05.074.08.111.031.031.068.069.106.1a.906.906 0 0 0 .117.099c.149.13.186.173.378.272.031.019.062.031.1.05.006 0 .012.006.018.006 0 .013 0 .019.006.031a1.272 1.272 0 0 0 .08.298c.02.037.032.074.05.111.007.013.013.025.02.031.024.05.049.093.073.137l.093.13c.031.037.069.08.106.118.037.037.074.068.118.105 0 0 .006.006.012.006.037.031.074.062.112.087a.986.986 0 0 0 .136.08c.043.025.093.05.142.069a.73.73 0 0 0 .124.043c.007.006.013.006.025.012.025.007.056.013.08.019-.018.335-.024.65.026.762.055.124.328-.254.6-.688-.036.428-.061.93 0 1.079.069.155.44-.329.763-.862 4.395-1.016 8.405 2.02 8.826 6.31-.08-.67-.905-1.041-1.283-.948-.186.458-.502 1.047-1.01 1.413.043-.41.025-.83-.062-1.24a4.009 4.009 0 0 1-.769 1.562c-.588.043-1.177-.242-1.487-.67-.025-.018-.031-.055-.05-.08-.018-.043-.037-.087-.05-.13a.515.515 0 0 1-.037-.13c-.006-.044-.006-.087-.006-.137v-.093a.992.992 0 0 1 .031-.13c.013-.043.025-.086.044-.13.024-.043.043-.087.074-.13.105-.298.105-.54-.087-.682a.706.706 0 0 0-.118-.062c-.024-.006-.055-.018-.08-.025l-.05-.018a.847.847 0 0 0-.13-.031.472.472 0 0 0-.13-.019 1.01 1.01 0 0 0-.136-.012c-.031 0-.062.006-.093.006a.484.484 0 0 0-.137.019c-.043.006-.086.012-.13.024a1.068 1.068 0 0 0-.13.044c-.043.018-.08.037-.124.056-.037.018-.074.043-.118.062-1.444.942-.582 3.148.403 3.787-.372.068-.75.148-.855.229l-.013.012c.267.161.546.298.837.416.397.13.818.247 1.004.297v.006a5.996 5.996 0 0 0 1.562.112c2.746-.192 4.996-2.281 5.405-5.033l.037.161c.019.112.043.23.056.347v.006c.012.056.018.112.025.162v.024c.006.056.012.112.012.162.006.068.012.136.012.204v.1c0 .03.007.067.007.098 0 .038-.007.075-.007.112v.087c0 .043-.006.08-.006.124 0 .025 0 .05-.006.08 0 .044-.006.087-.006.137-.006.018-.006.037-.006.055l-.02.143c0 .019 0 .037-.005.056-.007.062-.019.118-.025.18v.012l-.037.174v.018l-.037.167c0 .007-.007.02-.007.025a1.663 1.663 0 0 1-.043.168v.018c-.019.062-.037.118-.05.174-.006.006-.006.012-.006.012l-.056.186c-.024.062-.043.118-.068.18-.025.062-.043.124-.068.18-.025.062-.05.117-.074.18h-.007c-.024.055-.05.117-.08.173a.302.302 0 0 1-.019.043c-.006.006-.006.013-.012.019a5.867 5.867 0 0 1-1.742 2.082c-.05.031-.099.069-.149.106-.012.012-.03.018-.043.03a2.603 2.603 0 0 1-.136.094l.018.037h.007l.26-.037h.006c.161-.025.322-.056.483-.087.044-.006.093-.019.137-.031l.087-.019c.043-.006.086-.018.13-.024.037-.013.074-.02.111-.031.62-.15 1.221-.354 1.798-.595a9.926 9.926 0 0 1-3.85 3.142c.714-.05 1.426-.167 2.114-.366a9.903 9.903 0 0 0 5.857-4.68 9.893 9.893 0 0 1-1.667 3.986 9.758 9.758 0 0 0 1.655-1.376 9.824 9.824 0 0 0 2.61-5.268c.21.98.272 1.99.18 2.987 4.474-6.241.371-12.712-1.346-14.416-.006-.013-.012-.019-.012-.031-.006.006-.006.006-.006.012 0-.006 0-.006-.007-.012 0 .074-.006.148-.012.223a8.34 8.34 0 0 1-.062.415c-.03.136-.068.273-.105.41-.044.13-.093.266-.15.396a5.322 5.322 0 0 1-.185.378 4.735 4.735 0 0 1-.477.688c-.093.111-.192.21-.292.31a3.994 3.994 0 0 1-.18.155l-.142.124a3.459 3.459 0 0 1-.347.241 4.295 4.295 0 0 1-.366.211c-.13.062-.26.118-.39.174a4.364 4.364 0 0 1-.818.223c-.143.025-.285.037-.422.05a4.914 4.914 0 0 1-.297.012 4.66 4.66 0 0 1-.422-.025 3.137 3.137 0 0 1-.421-.062 3.136 3.136 0 0 1-.415-.105h-.007c.137-.013.273-.025.41-.05a4.493 4.493 0 0 0 .818-.223c.136-.05.266-.112.39-.174.13-.062.248-.13.372-.204.118-.08.235-.161.347-.248.112-.087.217-.18.316-.279.105-.093.198-.198.291-.304.093-.111.18-.223.26-.334.013-.019.026-.044.038-.062.062-.1.124-.199.18-.298a4.272 4.272 0 0 0 .334-.775c.044-.13.075-.266.106-.403.025-.142.05-.278.062-.415.012-.142.025-.285.025-.421 0-.1-.007-.199-.013-.298a6.726 6.726 0 0 0-.05-.415 4.493 4.493 0 0 0-.092-.415c-.044-.13-.087-.267-.137-.397-.05-.13-.111-.26-.173-.384-.069-.124-.137-.248-.211-.366a6.843 6.843 0 0 0-.248-.34c-.093-.106-.186-.212-.285-.317a3.878 3.878 0 0 0-.161-.155c-.28-.217-.57-.421-.862-.607a1.154 1.154 0 0 0-.124-.062 2.415 2.415 0 0 0-.589-.26Z"],
  "PostgreSQL": ['#4169E1', "M23.5594 14.7228a.5269.5269 0 0 0-.0563-.1191c-.139-.2632-.4768-.3418-1.0074-.2321-1.6533.3411-2.2935.1312-2.5256-.0191 1.342-2.0482 2.445-4.522 3.0411-6.8297.2714-1.0507.7982-3.5237.1222-4.7316a1.5641 1.5641 0 0 0-.1509-.235C21.6931.9086 19.8007.0248 17.5099.0005c-1.4947-.0158-2.7705.3461-3.1161.4794a9.449 9.449 0 0 0-.5159-.0816 8.044 8.044 0 0 0-1.3114-.1278c-1.1822-.0184-2.2038.2642-3.0498.8406-.8573-.3211-4.7888-1.645-7.2219.0788C.9359 2.1526.3086 3.8733.4302 6.3043c.0409.818.5069 3.334 1.2423 5.7436.4598 1.5065.9387 2.7019 1.4334 3.582.553.9942 1.1259 1.5933 1.7143 1.7895.4474.1491 1.1327.1441 1.8581-.7279.8012-.9635 1.5903-1.8258 1.9446-2.2069.4351.2355.9064.3625 1.39.3772a.0569.0569 0 0 0 .0004.0041 11.0312 11.0312 0 0 0-.2472.3054c-.3389.4302-.4094.5197-1.5002.7443-.3102.064-1.1344.2339-1.1464.8115-.0025.1224.0329.2309.0919.3268.2269.4231.9216.6097 1.015.6331 1.3345.3335 2.5044.092 3.3714-.6787-.017 2.231.0775 4.4174.3454 5.0874.2212.5529.7618 1.9045 2.4692 1.9043.2505 0 .5263-.0291.8296-.0941 1.7819-.3821 2.5557-1.1696 2.855-2.9059.1503-.8707.4016-2.8753.5388-4.1012.0169-.0703.0357-.1207.057-.1362.0007-.0005.0697-.0471.4272.0307a.3673.3673 0 0 0 .0443.0068l.2539.0223.0149.001c.8468.0384 1.9114-.1426 2.5312-.4308.6438-.2988 1.8057-1.0323 1.5951-1.6698zM2.371 11.8765c-.7435-2.4358-1.1779-4.8851-1.2123-5.5719-.1086-2.1714.4171-3.6829 1.5623-4.4927 1.8367-1.2986 4.8398-.5408 6.108-.13-.0032.0032-.0066.0061-.0098.0094-2.0238 2.044-1.9758 5.536-1.9708 5.7495-.0002.0823.0066.1989.0162.3593.0348.5873.0996 1.6804-.0735 2.9184-.1609 1.1504.1937 2.2764.9728 3.0892.0806.0841.1648.1631.2518.2374-.3468.3714-1.1004 1.1926-1.9025 2.1576-.5677.6825-.9597.5517-1.0886.5087-.3919-.1307-.813-.5871-1.2381-1.3223-.4796-.839-.9635-2.0317-1.4155-3.5126zm6.0072 5.0871c-.1711-.0428-.3271-.1132-.4322-.1772.0889-.0394.2374-.0902.4833-.1409 1.2833-.2641 1.4815-.4506 1.9143-1.0002.0992-.126.2116-.2687.3673-.4426a.3549.3549 0 0 0 .0737-.1298c.1708-.1513.2724-.1099.4369-.0417.156.0646.3078.26.3695.4752.0291.1016.0619.2945-.0452.4444-.9043 1.2658-2.2216 1.2494-3.1676 1.0128zm2.094-3.988-.0525.141c-.133.3566-.2567.6881-.3334 1.003-.6674-.0021-1.3168-.2872-1.8105-.8024-.6279-.6551-.9131-1.5664-.7825-2.5004.1828-1.3079.1153-2.4468.079-3.0586-.005-.0857-.0095-.1607-.0122-.2199.2957-.2621 1.6659-.9962 2.6429-.7724.4459.1022.7176.4057.8305.928.5846 2.7038.0774 3.8307-.3302 4.7363-.084.1866-.1633.3629-.2311.5454zm7.3637 4.5725c-.0169.1768-.0358.376-.0618.5959l-.146.4383a.3547.3547 0 0 0-.0182.1077c-.0059.4747-.054.6489-.115.8693-.0634.2292-.1353.4891-.1794 1.0575-.11 1.4143-.8782 2.2267-2.4172 2.5565-1.5155.3251-1.7843-.4968-2.0212-1.2217a6.5824 6.5824 0 0 0-.0769-.2266c-.2154-.5858-.1911-1.4119-.1574-2.5551.0165-.5612-.0249-1.9013-.3302-2.6462.0044-.2932.0106-.5909.019-.8918a.3529.3529 0 0 0-.0153-.1126 1.4927 1.4927 0 0 0-.0439-.208c-.1226-.4283-.4213-.7866-.7797-.9351-.1424-.059-.4038-.1672-.7178-.0869.067-.276.1831-.5875.309-.9249l.0529-.142c.0595-.16.134-.3257.213-.5012.4265-.9476 1.0106-2.2453.3766-5.1772-.2374-1.0981-1.0304-1.6343-2.2324-1.5098-.7207.0746-1.3799.3654-1.7088.5321a5.6716 5.6716 0 0 0-.1958.1041c.0918-1.1064.4386-3.1741 1.7357-4.4823a4.0306 4.0306 0 0 1 .3033-.276.3532.3532 0 0 0 .1447-.0644c.7524-.5706 1.6945-.8506 2.802-.8325.4091.0067.8017.0339 1.1742.081 1.939.3544 3.2439 1.4468 4.0359 2.3827.8143.9623 1.2552 1.9315 1.4312 2.4543-1.3232-.1346-2.2234.1268-2.6797.779-.9926 1.4189.543 4.1729 1.2811 5.4964.1353.2426.2522.4522.2889.5413.2403.5825.5515.9713.7787 1.2552.0696.087.1372.1714.1885.245-.4008.1155-1.1208.3825-1.0552 1.717-.0123.1563-.0423.4469-.0834.8148-.0461.2077-.0702.4603-.0994.7662zm.8905-1.6211c-.0405-.8316.2691-.9185.5967-1.0105a2.8566 2.8566 0 0 0 .135-.0406 1.202 1.202 0 0 0 .1342.103c.5703.3765 1.5823.4213 3.0068.1344-.2016.1769-.5189.3994-.9533.6011-.4098.1903-1.0957.333-1.7473.3636-.7197.0336-1.0859-.0807-1.1721-.151zm.5695-9.2712c-.0059.3508-.0542.6692-.1054 1.0017-.055.3576-.112.7274-.1264 1.1762-.0142.4368.0404.8909.0932 1.3301.1066.887.216 1.8003-.2075 2.7014a3.5272 3.5272 0 0 1-.1876-.3856c-.0527-.1276-.1669-.3326-.3251-.6162-.6156-1.1041-2.0574-3.6896-1.3193-4.7446.3795-.5427 1.3408-.5661 2.1781-.463zm.2284 7.0137a12.3762 12.3762 0 0 0-.0853-.1074l-.0355-.0444c.7262-1.1995.5842-2.3862.4578-3.4385-.0519-.4318-.1009-.8396-.0885-1.2226.0129-.4061.0666-.7543.1185-1.0911.0639-.415.1288-.8443.1109-1.3505.0134-.0531.0188-.1158.0118-.1902-.0457-.4855-.5999-1.938-1.7294-3.253-.6076-.7073-1.4896-1.4972-2.6889-2.0395.5251-.1066 1.2328-.2035 2.0244-.1859 2.0515.0456 3.6746.8135 4.8242 2.2824a.908.908 0 0 1 .0667.1002c.7231 1.3556-.2762 6.2751-2.9867 10.5405zm-8.8166-6.1162c-.025.1794-.3089.4225-.6211.4225a.5821.5821 0 0 1-.0809-.0056c-.1873-.026-.3765-.144-.5059-.3156-.0458-.0605-.1203-.178-.1055-.2844.0055-.0401.0261-.0985.0925-.1488.1182-.0894.3518-.1226.6096-.0867.3163.0441.6426.1938.6113.4186zm7.9305-.4114c.0111.0792-.049.201-.1531.3102-.0683.0717-.212.1961-.4079.2232a.5456.5456 0 0 1-.075.0052c-.2935 0-.5414-.2344-.5607-.3717-.024-.1765.2641-.3106.5611-.352.297-.0414.6111.0088.6356.1851z"],
  "Neo4j": ['#4581C3', "M9.629 13.227c-.593 0-1.139.2-1.58.533l-2.892-1.976a2.61 2.61 0 0 0 .101-.711 2.633 2.633 0 0 0-2.629-2.629A2.632 2.632 0 0 0 0 11.073a2.632 2.632 0 0 0 2.629 2.629c.593 0 1.139-.2 1.579-.533L7.1 15.145c-.063.226-.1.465-.1.711 0 .247.037.484.1.711l-2.892 1.976a2.608 2.608 0 0 0-1.579-.533A2.632 2.632 0 0 0 0 20.639a2.632 2.632 0 0 0 2.629 2.629 2.632 2.632 0 0 0 2.629-2.629c0-.247-.037-.485-.101-.711l2.892-1.976c.441.333.987.533 1.58.533a2.633 2.633 0 0 0 2.629-2.629c0-1.45-1.18-2.629-2.629-2.629ZM16.112.732c-4.72 0-7.888 2.748-7.888 8.082v3.802a3.525 3.525 0 0 1 3.071.008v-3.81c0-3.459 1.907-5.237 4.817-5.237s4.817 1.778 4.817 5.237v8.309H24V8.814C24 3.448 20.832.732 16.112.732Z"],
  "Cosmos DB": ['#0078D4', "M22.379 23.343a1.62 1.62 0 0 0 1.536-2.14v.002L17.35 1.76A1.62 1.62 0 0 0 15.816.657H8.184A1.62 1.62 0 0 0 6.65 1.76L.086 21.204a1.62 1.62 0 0 0 1.536 2.139h4.741a1.62 1.62 0 0 0 1.535-1.103l.977-2.892 4.947 3.675c.28.208.618.32.966.32m-3.084-12.531 3.624 10.739a.54.54 0 0 1-.51.713v-.001h-.03a.54.54 0 0 1-.322-.106l-9.287-6.9h4.853m6.313 7.006c.116-.326.13-.694.007-1.058L9.79 1.76a1.722 1.722 0 0 0-.007-.02h6.034a.54.54 0 0 1 .512.366l6.562 19.445a.54.54 0 0 1-.338.684"],
  "DynamoDB": ['#4053D6', "M16.606 20.705v-2.371c-1.263 1.082-3.884 1.795-7.066 1.795-3.184 0-5.805-.714-7.068-1.797v2.369c0 1.168 2.903 2.47 7.068 2.47 4.16 0 7.06-1.3 7.066-2.466zm.001-6.765l.817-.005v.005c0 .517-.258.998-.75 1.441.601.54.75 1.071.75 1.449a1661.7 1661.7 0 0 0 0 3.87c0 1.881-3.389 3.3-7.884 3.3-4.471 0-7.846-1.404-7.88-3.27a583.119 583.119 0 0 1-.003-3.909c.001-.375.15-.9.745-1.437-.592-.538-.743-1.062-.746-1.435v-3.892c.002-.377.153-.903.747-1.438-.593-.54-.744-1.062-.747-1.435 0-1.357-.002-2.735.002-3.897C1.674 1.412 5.056 0 9.54 0c2.159 0 4.233.356 5.689.974l-.315.766c-1.36-.58-3.319-.91-5.374-.91-4.165 0-7.067 1.3-7.067 2.47 0 1.168 2.902 2.47 7.067 2.47.115 0 .222 0 .334-.005l.033.828c-.122.006-.245.006-.367.006-3.184 0-5.805-.714-7.068-1.798v2.38c.005.45.45.843.821 1.093 1.116.736 3.114 1.239 5.34 1.342l-.037.829c-2.254-.105-4.23-.59-5.5-1.332-.318.245-.623.573-.623.952 0 1.168 2.902 2.47 7.067 2.47.411 0 .812-.014 1.203-.042l.06.826c-.41.03-.833.045-1.263.045-3.184 0-5.805-.713-7.068-1.797v2.368c.005.462.449.855.821 1.104 1.275.842 3.67 1.366 6.247 1.366h.182v.83H9.54c-2.62 0-4.99-.507-6.444-1.359-.317.245-.623.574-.623.954 0 1.168 2.902 2.47 7.067 2.47 4.159 0 7.058-1.298 7.066-2.465v-.007c0-.377-.303-.705-.62-.948a5.732 5.732 0 0 1-.662.336l-.316-.764c.3-.128.56-.266.776-.412.376-.254.823-.651.823-1.1zm4.377-6.915h-2.717a.406.406 0 0 1-.332-.173.42.42 0 0 1-.055-.375l1.204-3.597h-5.403l-2.583 4.974h2.623c.128 0 .248.06.325.164a.418.418 0 0 1 .069.36l-2.249 8.365zm1.249-.128l-10.89 11.608a.408.408 0 0 1-.498.075.418.418 0 0 1-.192-.471l2.534-9.426h-2.766a.407.407 0 0 1-.349-.2.418.418 0 0 1-.012-.407l3.014-5.804a.408.408 0 0 1 .36-.222h6.22c.132 0 .256.065.332.174a.422.422 0 0 1 .055.374l-1.204 3.598h3.1c.164 0 .31.099.375.251a.422.422 0 0 1-.08.45zM3.085 20.723a8.107 8.107 0 0 0 1.72.72l.233-.794a7.32 7.32 0 0 1-1.546-.645zm1.72-5.984l.233-.795a7.262 7.262 0 0 1-1.546-.646l-.407.72a8.051 8.051 0 0 0 1.72.72zm-1.72-7.427l.407-.719c.418.244.939.462 1.546.646l-.232.794a8.046 8.046 0 0 1-1.72-.72Z"],
};
// Contrast between two hex colours, so a brand colour too close to the card colour falls back to the text colour.
const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// Tech stack as an even grid: six groups, six tools each, every cell the same size,
// with the tool's symbol above its name.
// To change a tool, edit the lists below (and LOGOS above) and keep six per row so the grid stays even.
const STACK = [
  ['Languages', ['Python', 'TypeScript', 'SQL', 'C', 'C++', 'Bash']],
  ['AI & Agentic', ['Agent Framework', 'LangGraph', 'LiveKit Agents', 'MCP', 'Graph RAG', 'LLM-judge evals']],
  ['LLM Platforms', ['Azure AI Foundry', 'Azure OpenAI', 'OpenAI', 'Anthropic Claude', 'AWS Bedrock', 'Vertex AI']],
  ['ML & Data', ['Databricks', 'PySpark', 'MLflow', 'Hugging Face', 'PyTorch', 'LoRA / QLoRA']],
  ['Cloud & DevOps', ['Azure', 'AWS', 'Terraform', 'Docker', 'Kubernetes', 'GitHub Actions']],
  ['Backend & DBs', ['FastAPI', 'NestJS', 'PostgreSQL', 'Neo4j', 'Cosmos DB', 'DynamoDB']],
];
function stack() {
  const W = 1000, pad = 16, labW = 150, gap = 10, rowH = 64, cols = 6, T = 9, ic = 20;
  const cw = (W - 2 * pad - labW - cols * gap) / cols;
  const H = 2 * pad + STACK.length * rowH + (STACK.length - 1) * gap;
  const rows = STACK.map(([name, tools], r) => {
    const y = pad + r * (rowH + gap);
    // the group label sits in its own cell, with one contribution square as a marker
    const lab = `<rect x="${pad}" y="${y}" width="${labW}" height="${rowH}" rx="6" fill="${C.bg}" stroke="${C.edge}"/>
<rect x="${pad + 14}" y="${y + rowH / 2 - 5}" width="10" height="10" rx="2" fill="${C.L[3]}"/>
<text x="${pad + 34}" y="${y + rowH / 2 + 4.5}" font-family="${MONO}" font-size="12" fill="${C.text}">${esc(name)}</text>`;
    const cells = tools.map((t, c) => {
      const x = pad + labW + gap + c * (cw + gap);
      // a soft highlight sweeps across the grid, one diagonal at a time
      const a = ((r + c) / (STACK.length + cols)) * 0.8, e = a + 0.09;
      const [brand, d] = LOGOS[t];
      const fill = !brand ? C.accent : contrast(brand, C.panel) >= 2.2 ? brand : C.text;
      return `<rect x="${r3(x)}" y="${y}" width="${r3(cw)}" height="${rowH}" rx="6" fill="${C.panel}" stroke="${C.edge}">${windows('stroke', C.edge, C.accent, [[a + 0.005, e]], T)}</rect>
<path transform="translate(${r3(x + cw / 2 - ic / 2)} ${y + 11}) scale(${r3(ic / 24)})" fill="${fill}" fill-rule="evenodd" d="${d}"/>
<text x="${r3(x + cw / 2)}" y="${y + rowH - 13}" text-anchor="middle" font-family="${SANS}" font-size="12" font-weight="500" fill="${C.text}">${esc(t)}</text>`;
    }).join('\n');
    return lab + '\n' + cells;
  }).join('\n');
  return svg(W, H, 'Tech stack. ' + STACK.map(([n, t]) => `${n}: ${t.join(', ')}`).join('. ') + '.', `<rect width="${W}" height="${H}" fill="${C.bg}"/>${rows}`);
}

// Draw everything twice: light (name.svg) and dark (name-dark.svg).
for (const [mode, theme] of Object.entries(THEMES)) {
  Object.assign(C, theme);
  const suffix = mode === 'dark' ? '-dark' : '';
  const files = { hero: hero(), stack: stack(), bento: bento('who'), numbers: bento('nums'), eurus: eurus(), 'voice-agent': voice() };
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(new URL(`${name}${suffix}.svg`, OUT), content);
    console.log(`wrote assets/${name}${suffix}.svg (${(content.length / 1024).toFixed(1)} KB)`);
  }
}
