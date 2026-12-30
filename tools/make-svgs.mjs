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

// Tech stack as an even grid: six groups, six tools each, every cell the same size.
// To change a tool, edit the lists below and keep six per row so the grid stays even.
const STACK = [
  ['Languages', ['Python', 'TypeScript', 'SQL', 'C', 'C++', 'Bash']],
  ['AI & Agentic', ['Agent Framework', 'LangGraph', 'LiveKit Agents', 'MCP', 'Graph RAG', 'LLM-judge evals']],
  ['LLM Platforms', ['Azure AI Foundry', 'Azure OpenAI', 'OpenAI', 'Anthropic Claude', 'AWS Bedrock', 'Vertex AI']],
  ['ML & Data', ['Databricks', 'PySpark', 'MLflow', 'Hugging Face', 'PyTorch', 'LoRA / QLoRA']],
  ['Cloud & DevOps', ['Azure', 'AWS', 'Terraform', 'Docker', 'Kubernetes', 'GitHub Actions']],
  ['Backend & DBs', ['FastAPI', 'NestJS', 'PostgreSQL', 'Neo4j', 'Cosmos DB', 'DynamoDB']],
];
function stack() {
  const W = 1000, pad = 16, labW = 150, gap = 10, rowH = 38, cols = 6, T = 9;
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
      return `<rect x="${r3(x)}" y="${y}" width="${r3(cw)}" height="${rowH}" rx="6" fill="${C.panel}" stroke="${C.edge}">${windows('stroke', C.edge, C.accent, [[a + 0.005, e]], T)}</rect>
<text x="${r3(x + cw / 2)}" y="${y + rowH / 2 + 4.5}" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="500" fill="${C.text}">${esc(t)}</text>`;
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
