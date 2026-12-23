/* ==========================================================================
   ECCI-EC site script. No dependencies.
   Every number shown on the site comes from data/ecci.json.
   ========================================================================== */
(() => {
  'use strict';

  /* ---------------------------------------------------------------- utils */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => RM.matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const MINUS = '\u2212';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SVGNS = 'http://www.w3.org/2000/svg';

  const fmt = {
    idx: v => v.toFixed(1),
    s1: v => { const a = Math.abs(v).toFixed(1); return +a === 0 ? '0.0' : (v > 0 ? '+' : MINUS) + a; },
    s2: v => { const a = Math.abs(v).toFixed(2); return +a === 0 ? '0.00' : (v > 0 ? '+' : MINUS) + a; },
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const parts = id => { const [y, m] = id.split('-').map(Number); return { y, m }; };
  const shortLabel = id => { const { y, m } = parts(id); return `${SHORT[m - 1]} ${y}`; };
  /* phones have far less graphics memory: iPhone Safari closed the page ("A problem repeatedly occurred") once the whole shelf was drawn */
  const PHONE = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const longDate = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  /* only the newest month was actually released on D.released; the earlier months were calculated back from that day's data */
  const relLine = (D, m) => m === D.months[D.months.length - 1] ? `Released ${longDate(D.released)}` : `Back-calculated ${longDate(D.released)} from data as of that day`;

  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); }
  function lum(h) { const [r, g, b] = hex(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; }

  /* ---------------------------------------------------------------- theme */
  function initTheme() {
    const opts = $$('[data-theme-opt]');
    if (!opts.length) return;
    const sync = () => {
      const t = document.documentElement.dataset.theme || 'dark';
      opts.forEach(o => o.setAttribute('aria-pressed', o.dataset.themeOpt === t ? 'true' : 'false'));
    };
    const picker = opts[0].closest('.theme-picker');
    // touch: a tap on the closed picker only opens it (the options slid under the finger and picked the wrong one)
    let opening = false;
    picker.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !picker.classList.contains('is-open')) { opening = true; picker.classList.add('is-open'); } });
    picker.addEventListener('click', e => { if (opening) { opening = false; e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener('pointerdown', e => { if (!picker.contains(e.target)) picker.classList.remove('is-open'); });
    opts.forEach(o => o.addEventListener('click', () => {
      picker.classList.remove('is-open');
      const t = o.dataset.themeOpt;
      document.documentElement.dataset.theme = t; wearTint();
      try { localStorage.setItem('ecci-theme-choice', t); } catch (e) { /* private mode */ }
      sync();
      window.dispatchEvent(new Event('ecci-theme'));
    }));
    sync();
  }

  /* ---------------------------------------------------------------- text */
  function headline(m) {
    const v = fmt.idx(m.ecci), pre = m.preliminary ? ' (preliminary)' : '';
    const lead = 'The Emerging Consumer Confidence Index';
    if (+Math.abs(m.change).toFixed(1) === 0) return `${lead} was unchanged at ${v} in ${m.label}${pre}.`;
    return `${lead} ${m.change > 0 ? 'rose' : 'fell'} ${Math.abs(m.change).toFixed(1)} points to ${v} in ${m.label}${pre}.`;
  }
  const SCALE_SENTENCE = 'A reading of 100 equals average conditions in 2018–2019.';
  const releaseTitle = m => `${m.label}: ${fmt.idx(m.ecci)}${m.preliminary ? ' (preliminary)' : ''}`;

  function splitWords(el) {
    if (el.dataset.split) return;
    el.dataset.split = '1';
    const walk = node => {
      Array.from(node.childNodes).forEach(n => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(tok => {
            if (!tok) return;
            if (/^\s+$/.test(tok)) frag.appendChild(document.createTextNode(tok));
            else { const s = document.createElement('span'); s.className = 'w'; s.textContent = tok; frag.appendChild(s); }
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
  }
  function updateFills() {
    const vh = innerHeight;
    $$('.fill-words').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50) return;
      const words = el._w || (el._w = $$('.w', el));
      const start = vh * 0.92, end = vh * 0.42;
      const p = reduced() ? 1 : clamp((start - r.top) / (start - end + r.height * 0.5), 0, 1);
      const lit = Math.round(p * words.length);
      words.forEach((w, i) => w.classList.toggle('on', i < lit));
    });
  }

  /* ---------------------------------------------------------------- section label */
  function updateSectionLabel() {
    const label = $('#section-label');
    if (!label) return;
    let txt = label.dataset.default || label.textContent;
    label.dataset.default = txt;
    const line = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76) + 30;
    $$('[data-label]').forEach(el => { if (el.getBoundingClientRect().top <= line) txt = el.dataset.label; });
    if (window.__stageLabel && window.__stageLabel()) txt = window.__stageLabel();
    if (label._want === txt) return;
    label._want = txt;
    if (reduced() || !label.textContent) { label.textContent = txt; return; }
    label.classList.add('is-swapping');
    clearTimeout(label._t);
    label._t = setTimeout(() => { label.textContent = label._want; label.classList.remove('is-swapping'); }, 160);
  }

  /* ==========================================================================
     BOOK DESIGN · every month is its own book. Fourteen covers carry an old
     print (public domain, Art Institute of Chicago), one is marbled paper and one
     is the index itself, stamped in gold. Prints are stored as ink plates in
     assets/plates and pressed into the cloth here.
       at    where the plate sits: left, top, width (the cover is 300 x 440)
       ink   one colour, or a list from top to bottom
       disc  a second colour printed under the ink: x, y, radius, colour
       sky   colours behind the ink, top to bottom
       type  where the month and reading go; face picks the lettering
     ========================================================================== */
  const DESIGNS = [
    { cloth: '#2b4a9b', foil: '#efe6cf', ink: '#efe6cf', plate: 'tools', at: [32, 14, 232], type: 'foot', face: 'sans', by: 'A. J. Defehrt, engraver’s tools from the Encyclopédie, 1762–77' },
    { cloth: '#d9cfb9', foil: '#231f1a', ink: '#231f1a', plate: 'ship', at: [-8, 78, 316], disc: [212, 160, 64, '#c8402c'], type: 'top', face: 'serif', by: 'Master W with the Key, Ship with Sails Furled, 1475–85' },
    { cloth: '#b23a2c', foil: '#f3dfc0', ink: '#1d1210', plate: 'rhino', at: [-34, 132, 330], type: 'foot', face: 'mono', by: 'Albrecht Dürer, The Rhinoceros, 1515. Dürer drew the animal from a description, without seeing one; this is the month the surveys were not taken' },
    { cloth: '#d3a545', foil: '#221c12', ink: '#221c12', plate: 'insects', at: [-118, 66, 536], type: 'foot', face: 'serif', by: 'Wenceslaus Hollar, Swallow-Tailed Butterfly and Twelve Other Insects, after 1644' },
    { cloth: '#1d4f4c', foil: '#ecdcb0', ink: '#ecdcb0', plate: 'fishes', at: [-96, 66, 446], fade: true, type: 'foot', face: 'serif', by: 'Pieter van der Heyden, Big Fish Eat Little Fish, 1557' },
    { cloth: '#26335a', foil: '#e3bd6c', line: true, type: 'foot', face: 'serif', by: 'The index itself, month by month since 2015, stamped in gold' },
    { cloth: '#a9bb9c', foil: '#1b2c20', ink: '#1b2c20', plate: 'thistle', at: [30, 10, 246], type: 'foot', face: 'italic', by: 'Master E.S., Thistle Ornament with Wild Man, 1450–67' },
    { cloth: '#d0683a', foil: '#f7e6c8', ink: '#20120c', plate: 'horse', at: [-34, 36, 392], type: 'foot', face: 'sans', by: 'Carle Vernet, Wild Horses Fighting, about 1820' },
    { cloth: '#1d1b1a', foil: '#e8d9b8', ink: '#eadfc8', plate: 'shell', at: [-130, 70, 520], fade: true, type: 'foot', face: 'serif', by: 'Rembrandt van Rijn, The Shell, 1650' },
    { cloth: '#e0d6c0', foil: '#262019', ink: '#262019', plate: 'elephant', at: [10, 138, 284], type: 'foot', face: 'sans', by: 'Martin Schongauer, The Elephant, about 1485' },
    { cloth: '#47294c', foil: '#f0d3a8', ink: ['#f3b9a0', '#f6dcae', '#c99bd0'], plate: 'threetrees', at: [-196, 22, 500], fade: true, type: 'foot', face: 'italic', by: 'Rembrandt van Rijn, The Three Trees, 1643' },
    { cloth: '#234a37', foil: '#e6c983', ink: 'foil', plate: 'windmill', at: [6, 80, 400], type: 'foot', face: 'serif', by: 'Rembrandt van Rijn, The Windmill, 1641' },
    { cloth: '#dcb04c', foil: '#241b0e', ink: '#241b0e', plate: 'eggs', at: [42, 4, 234], type: 'foot', face: 'mono', by: 'Hans Sebald Beham, The Market-Woman, about 1542' },
    { cloth: '#1d4159', foil: '#f4e7c8', marble: true, wrap: true, type: 'label', face: 'serif', by: 'Combed marbling, the old endpaper pattern, drawn by computer' },
    { cloth: '#b3a58b', foil: '#1e1912', ink: '#1e1912', plate: 'trees', at: [-24, 98, 400], disc: [214, 106, 44, '#a8452f'], type: 'foot', face: 'serif', by: 'Willem Buytewech, Landscape with Trees, Pond and Sheep, 1621' },
    { cloth: '#1f3558', foil: '#f3e4c4', ink: '#1b2f55', plate: 'wave', at: [-92, 46, 478], sky: ['#f0b48c', '#f4d3a4', '#f3e8cf'], wrap: true, type: 'band', face: 'serif', by: 'Katsushika Hokusai, Under the Wave off Kanagawa, 1830–33' },
  ];
  const design = i => DESIGNS[i % DESIGNS.length];
  /* The circle theme dresses the page in the current book: a deep shade of its cloth, with its light colour as ink.
     Set once per change; css crossfades --bg and --ink towards them. */
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function tintOf(i) {
    const d = design(i), pale = lum(d.cloth) > 0.18, ink = pale ? mix(d.cloth, '#fff6e0', 0.66) : lum(d.foil) > 0.4 ? d.foil : '#f3e6cb';
    let bg = mix(d.cloth, '#0d0b10', pale ? 0.5 : 0.42);
    for (let k = 0; k < 30 && contrast(bg, ink) < 7; k++) bg = mix(bg, '#0d0b10', 0.06);
    return { bg, ink };
  }
  let worn = null;
  function wearTint(i) {
    if (i != null) { worn = tintOf(i); $$('.theme-picker').forEach(e => e.style.setProperty('--book', worn.bg)); }
    const st = document.documentElement.style;
    if (worn && document.documentElement.dataset.theme === 'noon') { st.setProperty('--bg-to', worn.bg); st.setProperty('--ink-to', worn.ink); }
    else { st.removeProperty('--bg-to'); st.removeProperty('--ink-to'); }
  }
  let UID = 0;

  const TEX = {};                 // month index -> { cover, foil, spine, back }
  async function fontsReady() {
    if (!document.fonts) return;
    const want = ['400 40px "Instrument Serif"', 'italic 400 40px "Instrument Serif"', '400 20px Newsreader', '500 12px "Geist Mono"', '400 12px "Geist Mono"', '500 20px Geist'];
    try { await Promise.race([Promise.all(want.map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* fall back to system faces */ }
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  /* ---------- the press: plates are grey images in which white is ink ---------- */
  const PLATES = {};
  async function loadPlates(all) {
    const names = new Set(); all.forEach((_, i) => { const d = design(i); if (d.plate) names.add(d.plate); if (d.marble) { names.add('marble'); names.add('marble-foil'); } });
    await Promise.all([...names].filter(n => !PLATES[n]).map(async n => {
      for (let t = 0; t < 3; t++) {
        const im = new Image(); im.src = `assets/plates/${n}.webp${t ? `?r=${t}` : ''}`;
        try { await im.decode(); } catch (e) { continue; }
        const c = canvas(im.naturalWidth, im.naturalHeight), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
        if (n !== 'marble') { const q = x.getImageData(0, 0, c.width, c.height), v = q.data; for (let k = 0; k < v.length; k += 4) { v[k + 3] = v[k]; v[k] = v[k + 1] = v[k + 2] = 255; } x.putImageData(q, 0, 0); }
        PLATES[n] = c; return;
      }
    }));
  }
  /** Lays a design's picture onto a canvas. x0 is the cover's left edge in canvas px: the spine passes a positive one, so a picture runs round the joint. */
  function printArt(x, w, h, d, S, x0, all, i) {
    const layer = () => { const c = canvas(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; return [c, g]; };
    const weave = (c, a) => { const g = c.getContext('2d'); g.save(); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = a; g.fillStyle = threadPat(g, S); g.fillRect(0, 0, w, h); g.restore(); };   // ink sits a little thinner on the crowns of the threads
    let foil = null;
    if (d.sky) { const g = x.createLinearGradient(0, 0, 0, 330 * S); d.sky.forEach((c, k) => g.addColorStop(k / (d.sky.length - 1), c)); const [c, q] = layer(); q.fillStyle = g; q.fillRect(0, 0, w, h); weave(c, 0.12); x.drawImage(c, 0, 0); }
    if (d.disc) { const [c, g] = layer(); g.fillStyle = d.disc[3]; g.beginPath(); g.arc(x0 + d.disc[0] * S, d.disc[1] * S, d.disc[2] * S, 0, 7); g.fill(); weave(c, 0.3); x.drawImage(c, 0, 0); }
    if (d.marble && PLATES.marble) {
      const M = PLATES.marble, k = 440 * S / M.height * 1.08, off = x0 - 88 * S; x.imageSmoothingQuality = 'high'; x.drawImage(M, off, 0, M.width * k, M.height * k);
      const [c, g] = layer(); g.drawImage(PLATES['marble-foil'], off, 0, M.width * k, M.height * k); foil = c;
      const [r, q] = layer(); q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = foilInk(q, w, h, '#e0a84c'); q.fillRect(0, 0, w, h); x.drawImage(r, 0, 0);
    }
    if (d.plate && PLATES[d.plate]) {
      const M = PLATES[d.plate], [px, py, pw] = d.at, ph = pw * M.height / M.width, [c, g] = layer();
      g.drawImage(M, x0 + px * S, py * S, pw * S, ph * S);
      if (d.fade) { g.globalCompositeOperation = 'destination-in'; const f = g.createLinearGradient(0, py * S, 0, (py + ph) * S); [[0, 0], [0.16, 1], [0.8, 1], [1, 0]].forEach(([p, a]) => f.addColorStop(p, `rgba(0,0,0,${a})`)); g.fillStyle = f; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
      const tint = fill => { const [t, q] = layer(); q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = fill; q.fillRect(0, 0, w, h); return t; };
      let ink = d.ink; const gold = ink === 'foil'; if (gold) { ink = foilInk(x, w, h, d.foil); foil = c; }
      else if (Array.isArray(ink)) { const f = x.createLinearGradient(0, py * S, 0, (py + ph) * S); ink.forEach((v, k) => f.addColorStop(k / (ink.length - 1), v)); ink = f; }
      const pale = !gold && typeof d.ink === 'string' && lum(d.ink) > 0.4;
      x.globalAlpha = pale || gold ? 0.5 : 0.34; x.drawImage(tint(pale || gold ? '#000' : '#fff'), 0.7 * S * (pale || gold ? -1 : 1) * 0.8, 0.8 * S * (pale || gold ? -1 : 1) * 0.8); x.globalAlpha = 1;   // the plate bites: a lip of light, or of shade, along every line
      const t = tint(ink); if (!gold) weave(t, pale ? 0.3 : 0.2); x.drawImage(t, 0, 0);
    }
    if (d.line) {                                           // the index since 2015, as one gold thread from the head of the cover to its foot
      const v = HISTORY.length ? HISTORY : all.map(m => m.ecci), [c, g] = layer(), lo = Math.min(...v), hi = Math.max(...v); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 1.5 * S; g.lineJoin = 'miter';
      const X = q => x0 + (62 + 176 * (q - lo) / (hi - lo)) * S, Y = k => (58 + 262 * k / (v.length - 1)) * S; g.beginPath(); v.forEach((q, k) => { if (!k) g.moveTo(X(q), Y(0)); else { g.lineTo(X(v[k - 1]), Y(k)); g.lineTo(X(q), Y(k)); } }); g.stroke();
      [0, v.length - 1].forEach(k => { g.beginPath(); g.arc(X(v[k]), Y(k), 3 * S, 0, 7); g.fill(); });
      foil = c; const t = f => { const [u, q] = layer(); q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = f; q.fillRect(0, 0, w, h); return u; };
      x.globalAlpha = 0.5; x.drawImage(t('#000'), -0.6 * S, -0.7 * S); x.globalAlpha = 1; x.drawImage(t(foilInk(x, w, h, d.foil)), 0, 0);
    }
    return foil;
  }
  let HISTORY = [];                                         // monthly index since 2015, from data/checks.json

  /* book cloth: threads going over and under, some thicker than others, lit from the upper left */
  let WEAVE = null, THREAD = null;
  function weaveTile() {
    if (WEAVE) return WEAVE;
    const S = 384, T = 4, c = canvas(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), d = img.data, r = rng(4242), n = S / T;
    const mk = () => Array.from({ length: n }, () => ({ v: r() * 22 - 11, p: r() * 6.28, f: 1 + Math.floor(r() * 3), slub: r() > 0.86 ? 10 + r() * 14 : 0 })), warp = mk(), weft = mk();
    const tc = canvas(S, S), tx = tc.getContext('2d'), ti = tx.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let X = 0; X < S; X++) {
      const a = Math.floor(X / T), b = Math.floor(y / T), over = (a + b) & 1, t = over ? warp[a] : weft[b], across = over ? (X % T + 0.5) / T : (y % T + 0.5) / T, along = over ? (y % T + 0.5) / T : (X % T + 0.5) / T;
      const round = Math.cos((across - 0.36) * 2.6), crown = Math.sin(along * Math.PI), wave = Math.sin(((over ? y : X) / S) * 6.283 * t.f + t.p);
      const v = 128 + (round - 0.72) * 78 + (crown - 0.62) * 34 + t.v + Math.max(0, wave) * t.slub + (r() - 0.5) * 14, k = (y * S + X) * 4;
      d[k] = d[k + 1] = d[k + 2] = clamp(v, 0, 255); d[k + 3] = 255; ti.data[k + 3] = clamp((v - 118) * 3.2, 0, 255);
    }
    x.putImageData(img, 0, 0); tx.putImageData(ti, 0, 0); THREAD = tc;
    return (WEAVE = c);
  }
  const patScale = S => Math.max(0.5, S * 0.21);
  function threadPat(g, S) { weaveTile(); const p = g.createPattern(THREAD, 'repeat'); if (p.setTransform) p.setTransform(new DOMMatrix().scale(patScale(S))); return p; }
  function clothFill(x, X, Y, w, h, col, scale) {
    x.fillStyle = col; x.fillRect(X, Y, w, h);
    const pat = x.createPattern(weaveTile(), 'repeat'); if (pat.setTransform) pat.setTransform(new DOMMatrix().scale(patScale(scale)));
    x.save(); x.globalCompositeOperation = lum(col) < 0.04 ? 'soft-light' : 'overlay'; x.globalAlpha = lum(col) > 0.5 ? 0.42 : 0.56; x.fillStyle = pat; x.fillRect(X, Y, w, h); x.restore();
  }
  function foilInk(x, w, h, foil) {
    if (lum(foil) < 0.3) return foil;
    const hi = mix(foil, '#ffffff', 0.28), lo = mix(foil, '#7a5a20', 0.16), g = x.createLinearGradient(0, 0, w, h);
    [[0, hi], [0.3, foil], [0.46, lo], [0.6, hi], [0.8, foil], [1, lo]].forEach(([a, c]) => g.addColorStop(a, c));
    return g;
  }
  /* stamp: white shapes become pressed foil, with a hairline of depth */
  function stamp(x, w, h, draw, foil, S) {
    const m = canvas(w, h), mx = m.getContext('2d'); mx.fillStyle = mx.strokeStyle = '#fff'; draw(mx);
    const tint = col => { const t = canvas(w, h), tx = t.getContext('2d'); tx.drawImage(m, 0, 0); tx.globalCompositeOperation = 'source-in'; tx.fillStyle = col; tx.fillRect(0, 0, w, h); return t; };
    x.drawImage(tint('rgba(0,0,0,.28)'), -0.5 * S, -0.5 * S); x.drawImage(tint('rgba(255,255,255,.2)'), 0.4 * S, 0.5 * S);
    x.drawImage(tint(foilInk(x, w, h, foil)), 0, 0);
    return m;
  }
  /** the series mark: five bars, one per dimension */
  function mark(g, x, y, s) { [0.55, 0.8, 1, 0.7, 0.4].forEach((k, j) => g.fillRect(x + j * s * 0.2125, y + s * (1 - k), s * 0.15, s * k)); }
  const serif = (px, it) => `${it ? 'italic ' : ''}400 ${px}px "Instrument Serif", Georgia, serif`;
  const monoF = (px, w = 400) => `${w} ${px}px "Geist Mono", ui-monospace, monospace`;
  const sans = (px, w = 500) => `${w} ${px}px Geist, system-ui, sans-serif`;
  const FACE = {                                            // [font for words, font for the figure, how big the figure runs]
    serif: [p => serif(p * 1.12), p => serif(p * 1.12)], italic: [p => serif(p * 1.14, true), p => serif(p * 1.14, true)],
    sans: [p => sans(p * 0.88), p => sans(p * 0.88)], mono: [p => monoF(p * 0.74, 500), p => monoF(p * 0.78, 500)],
  };

  function bakeCover(all, i, W) {
    const m = all[i], d = design(i), H = Math.round(W * 440 / 300), S = W / 300, c = canvas(W, H), x = c.getContext('2d'), foil = canvas(W, H), fx = foil.getContext('2d');
    clothFill(x, 0, 0, W, H, d.cloth, S);
    const g0 = printArt(x, W, H, d, S, 0, all, i); if (g0) { fx.globalAlpha = 0.8; fx.drawImage(g0, 0, 0); fx.globalAlpha = 1; }
    const mo = MONTHS[parts(m.month).m - 1], yr = String(parts(m.month).y), v = fmt.idx(m.ecci), [tf, nf] = FACE[d.face];
    if (d.type === 'label') {                               // marbled boards carry a pasted paper label
      const lx = 70 * S, ly = 292 * S, lw = 160 * S, lh = 100 * S;
      x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 3 * S; x.shadowOffsetX = 0.8 * S; x.shadowOffsetY = 1 * S; x.fillStyle = '#f1e6ca'; x.fillRect(lx, ly, lw, lh); x.restore();
      x.save(); x.beginPath(); x.rect(lx, ly, lw, lh); x.clip(); x.globalAlpha = 0.16; x.globalCompositeOperation = 'multiply'; x.fillStyle = x.createPattern(weaveTile(), 'repeat'); x.fillRect(lx, ly, lw, lh); x.restore();
      x.strokeStyle = '#23405a'; x.lineWidth = 0.8 * S; x.strokeRect(lx + 5 * S, ly + 5 * S, lw - 10 * S, lh - 10 * S);
    }
    if (d.type === 'band') { x.save(); x.beginPath(); x.rect(0, 366 * S, W, H); x.clip(); clothFill(x, 0, 366 * S, W, H, d.cloth, S); x.fillStyle = d.foil; x.fillRect(0, 366 * S, W, 1 * S); x.restore(); }
    const ink = d.type === 'label' ? '#1c2f42' : d.type === 'band' ? '#f3e8cf' : d.foil;
    fx.drawImage(stamp(x, W, H, g => {
      g.textBaseline = 'alphabetic';
      const word = (t, X, Y, p, al) => { g.font = tf(p * S); g.textAlign = al || 'left'; g.fillText(t, X * S, Y * S); }, fig = (X, Y, p, al) => { g.font = nf(p * S); g.textAlign = al || 'left'; g.fillText(v, X * S, Y * S); };
      const series = (X, Y, al) => { g.font = `400 ${9.6 * S}px Newsreader, Georgia, serif`; g.textAlign = al || 'left'; g.fillText('Emerging Consumer', X * S, Y * S); g.fillText('Confidence Index', X * S, (Y + 11) * S); };
      const pre = (X, Y, al) => { if (m.preliminary) { g.font = monoF(6.4 * S, 500); g.textAlign = al || 'left'; g.fillText('PRELIMINARY', X * S, Y * S); } };
      if (d.type === 'label') { g.textAlign = 'center'; word(mo, 150, 322, 21, 'center'); word(yr, 150, 341, 17, 'center'); fig(150, 378, 33, 'center'); }
      else if (d.type === 'top') { word(mo, 24, 38, 22); word(yr, 24, 58, 22); fig(24, 94, 32); pre(24, 106); }
      else { word(mo, 24, 396, 22); word(yr, 24, 416, 22); fig(278, 416, 38, 'right'); pre(24, 428); }
      if (d.line) series(24, 34);
    }, ink, S), 0, 0);
    // corner tile with the series mark, flush to the edge
    const tile = d.type === 'label' ? '#f1e6ca' : d.foil; x.fillStyle = tile; x.fillRect(W - 34 * S, 0, 34 * S, 38 * S); x.fillStyle = lum(tile) < 0.3 ? mix(d.cloth, '#ffffff', 0.2) : mix(d.cloth, '#000000', 0.15); mark(x, W - 25.5 * S, 10.5 * S, 17 * S);
    // the hinge: a pressed groove, and boards that turn over at their edges
    const hg = x.createLinearGradient(0, 0, 20 * S, 0);
    [[0, 'rgba(0,0,0,.16)'], [0.12, 'rgba(255,255,255,.10)'], [0.42, 'rgba(255,255,255,.03)'], [0.58, 'rgba(0,0,0,.14)'], [0.7, 'rgba(0,0,0,.34)'], [0.8, 'rgba(0,0,0,.16)'], [0.9, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']].forEach(([p, q]) => hg.addColorStop(p, q));
    x.fillStyle = hg; x.fillRect(0, 0, 20 * S, H);
    const edge = (x0, y0, x1, y1, col, rx, ry, rw, rh) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.fillRect(rx, ry, rw, rh); }, e = 2.6 * S;
    edge(0, 0, 0, e, 'rgba(255,255,255,.28)', 0, 0, W, e); edge(W, 0, W - e, 0, 'rgba(0,0,0,.3)', W - e, 0, e, H); edge(0, H, 0, H - e, 'rgba(0,0,0,.36)', 0, H - e, W, e);
    return { cover: c, foil };
  }

  function bakeSpine(all, i, Hpx, Dpx) {
    const m = all[i], d = design(i), c = canvas(Dpx, Hpx), x = c.getContext('2d'), U = Hpx / 440;
    clothFill(x, 0, 0, Dpx, Hpx, d.cloth, U);
    if (d.wrap) printArt(x, Dpx, Hpx, d, U, Dpx, all, i);
    const t = `${MONTHS[parts(m.month).m - 1]} ${parts(m.month).y}`, [tf] = FACE[d.face], px = Math.min(Dpx * 0.34, 21 * U), busy = d.marble || d.sky;
    if (d.marble) { x.save(); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 2 * U; x.fillStyle = '#f1e6ca'; x.fillRect(Dpx * 0.14, 40 * U, Dpx * 0.72, 168 * U); x.restore(); }
    const ink = d.marble ? '#1c2f42' : d.sky ? '#1b2f55' : d.foil;
    stamp(x, Dpx, Hpx, g => {
      g.save(); g.translate(Dpx / 2, (d.marble ? 52 : 28) * U); g.rotate(Math.PI / 2); g.textBaseline = 'middle'; g.textAlign = 'left';
      g.font = tf(px); g.fillText(d.face === 'mono' ? t.toUpperCase() : t, 0, 0); const w = g.measureText(d.face === 'mono' ? t.toUpperCase() : t).width;
      if (!busy && !d.wrap && w < 178 * U) { g.globalAlpha = 0.85; g.font = `400 ${px * 0.62}px Newsreader, Georgia, serif`; g.fillText(m.preliminary ? 'Preliminary' : 'Confidence Index', 212 * U, 0); }
      g.restore();
    }, ink, U);
    const low = d.sky || d.marble || d.plate === 'threetrees' ? '#f4ead2' : d.foil;
    if (d.sky || d.marble) { const g = x.createLinearGradient(0, 340 * U, 0, 440 * U), [r, b, l] = hex(d.cloth); g.addColorStop(0, `rgba(${r},${b},${l},0)`); g.addColorStop(0.4, `rgba(${r},${b},${l},.9)`); g.addColorStop(1, `rgba(${r},${b},${l},1)`); x.fillStyle = g; x.fillRect(0, 340 * U, Dpx, 100 * U); }
    stamp(x, Dpx, Hpx, g => {
      g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = FACE[d.face][1](Math.min(Dpx * 0.33, 20 * U)); g.fillText(fmt.idx(m.ecci), Dpx / 2, Hpx - 50 * U);
      const s = Math.min(Dpx * 0.32, 19 * U); mark(g, (Dpx - s) / 2, Hpx - 20 * U - s, s);
    }, low, U);
    // a gently rounded back, with the cloth turned in at head and tail
    const g = x.createLinearGradient(0, 0, Dpx, 0);
    [[0, 'rgba(0,0,0,.16)'], [0.05, 'rgba(255,255,255,.16)'], [0.3, 'rgba(255,255,255,.07)'], [0.6, 'rgba(255,255,255,0)'], [0.93, 'rgba(0,0,0,.10)'], [1, 'rgba(0,0,0,.34)']].forEach(([p, q]) => g.addColorStop(p, q));
    x.fillStyle = g; x.fillRect(0, 0, Dpx, Hpx);
    x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(0, 0, Dpx, 1.2 * U); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, Hpx - 1.4 * U, Dpx, 1.4 * U);
    return c;
  }

  function bakeBack(all, i, W) {
    const m = all[i], d = design(i), H = Math.round(W * 440 / 300), S = W / 300, c = canvas(W, H), x = c.getContext('2d');
    clothFill(x, 0, 0, W, H, d.cloth, S);
    stamp(x, W, H, g => { mark(g, 138 * S, 366 * S, 26 * S); g.font = monoF(7.5 * S); g.textAlign = 'center'; g.fillText(`ECCI-EC · ${m.label.toUpperCase()}`, 150 * S, 412 * S); }, d.foil, S);
    return c;
  }

  const toBlob = (c, type = 'image/jpeg', q = 0.93) => new Promise(res => c.toBlob(res, type, q));
  /* finished covers are kept in the browser, so a return visit has nothing to paint */
  const ART_V = 'v8';
  const artStore = () => new Promise((res, rej) => { const q = indexedDB.open('ecci-art', 1); q.onupgradeneeded = () => q.result.createObjectStore('a'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  async function artGet(key) { try { const db = await artStore(); return await new Promise(r => { const q = db.transaction('a').objectStore('a').get(key); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); } catch (e) { return null; } }
  async function artPut(slot, key, v) { try { const db = await artStore(), t = db.transaction('a', 'readwrite').objectStore('a'); t.put({ key, v }, slot); } catch (e) { /* private window: paint again next time */ } }
  /** Paints every month once. q scales resolution (1 = hero quality). */
  async function bakeBooks(all, opts = {}) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const coverW = Math.round((opts.coverW || 380) * dpr), spineH = Math.round((opts.spineH || 440) * dpr);
    const hiRes = new Set(opts.hiRes || []);
    const urls = v => v.map(b => URL.createObjectURL(b)), slot = opts.slot || 'home', key = [ART_V, opts.vintage, coverW, spineH, [...hiRes]].join('|');
    const kept = await artGet(slot);
    if (kept && kept.key === key && kept.v.length === all.length) {
      kept.v.forEach((v, i) => { const [cover, foil, spine, back] = urls(v); TEX[i] = { cover, foil, spine, back, coverW }; });
      opts.onProgress && opts.onProgress(all.length, all.length);
      return decodeArt();
    }
    if (opts.history) HISTORY = opts.history;
    await Promise.all([fontsReady(), loadPlates(all)]);
    const blobs = [];
    for (let i = 0; i < all.length; i++) {
      if (TEX[i] && TEX[i].coverW >= coverW) continue;
      const cw = hiRes.has(i) ? Math.round(coverW * (opts.hiScale || 1.35)) : coverW;
      const { cover, foil } = bakeCover(all, i, cw);
      const depth = 0.12 + rng(i * 31 + 3)() * 0.055;   // the same depth the shelf uses
      const spine = bakeSpine(all, i, spineH, Math.round(spineH * depth * 1.0));
      const back = bakeBack(all, i, Math.round(cw * 0.6));
      blobs[i] = await Promise.all([toBlob(cover), toBlob(foil, 'image/png'), toBlob(spine), toBlob(back)]);
      const [c, f, s, b] = urls(blobs[i]); TEX[i] = { cover: c, foil: f, spine: s, back: b, coverW: cw };
      opts.onProgress && opts.onProgress(i + 1, all.length);
      if (i % 3 === 2 || opts.slot === 'releases') await new Promise(r => setTimeout(r, 0));   // keep the loader breathing
    }
    if (blobs.filter(Boolean).length === all.length && (!document.fonts || document.fonts.check('400 40px "Instrument Serif"'))) artPut(slot, key, blobs);
    return decodeArt();
  }
  function decodeArt() {                                    // decode everything before anything moves
    return Promise.all(Object.values(TEX).flatMap(t => [t.cover, t.foil, t.spine, t.back]).map(u => { const im = new Image(); im.src = u; return im.decode().catch(() => {}); }));
  }

  /* ---------- lighting: a fixed key light, faces shaded by their normals ---------- */
  const LIGHT = (() => { const v = [-0.42, -0.58, 0.7], n = Math.hypot(...v); return v.map(a => a / n); })();
  const HALF = (() => { const v = [LIGHT[0], LIGHT[1], LIGHT[2] + 1], n = Math.hypot(...v); return v.map(a => a / n); })();
  function rot(rx, ry, rz) {
    const a = rx * Math.PI / 180, b = ry * Math.PI / 180, c = rz * Math.PI / 180;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    // CSS: rotateZ(c) rotateX(a) rotateY(b) applied to a vector, right to left
    return v => {
      let [x, y, z] = v;
      [x, z] = [x * cb + z * sb, -x * sb + z * cb];          // Y
      [y, z] = [y * ca - z * sa, y * sa + z * ca];           // X
      [x, y] = [x * cc - y * sc, x * sc + y * cc];           // Z
      return [x, y, z];
    };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Writes per-face shading onto a book for a pose (degrees). */
  function lightBook(bookEl, rx, ry, rz, extra = 0) { applyLight(bookEl, rot(rx, ry, rz), extra); }
  function applyLight(bookEl, R, extra = 0) {
    const face = (n, k = 1) => { const d = Math.max(0, dot(R(n), LIGHT)); return clamp((0.8 - d) * 0.56 * k, 0, 0.6); };
    const nf = R([0, 0, 1]);
    // straight onto the few elements that show it: inherited variables would restyle the whole book every frame
    const L = bookEl._L || (bookEl._L = { f: $$('.s-front', bookEl), s: $$('.s-spine', bookEl), p: $$('.s-pages', bookEl), t: $$('.s-top', bookEl), b: $$('.s-bot', bookEl), k: $$('.s-back', bookEl), g: $$('.b-glint', bookEl), gs: $$('.b-glint > span', bookEl), sh: $$('.sheen', bookEl), was: {} });
    const put = (k, v, fn) => { if (L.was[k] === v) return; L.was[k] = v; for (const e of L[k]) fn(e.style, v); };
    const op = (z, v) => { z.opacity = v; };
    put('f', (face([0, 0, 1], 0.55) + extra).toFixed(3), op);
    put('s', (face([-1, 0, 0]) + 0.05).toFixed(3), op);
    put('p', (face([1, 0, 0], 0.8) + 0.04).toFixed(3), op);
    put('t', face([0, -1, 0], 0.7).toFixed(3), op);
    put('b', face([0, 1, 0], 0.9).toFixed(3), op);
    put('k', face([0, 0, -1]).toFixed(3), op);
    if (nf[2] < 0.04) return;                              // the cover faces away: no glint to place
    // the glint: where the mirror direction crosses the cover
    const gx = (nf[0] - HALF[0]) * 340, gy = (nf[1] - HALF[1]) * 240, spec = Math.pow(Math.max(0, dot(nf, HALF)), 6);
    put('gs', `translate3d(${gx.toFixed(1)}%,${gy.toFixed(1)}%,0)`, (z, v) => { z.transform = v; });
    put('g', clamp(0.35 + spec * 0.9, 0, 1).toFixed(3), op);
    put('sh', clamp(spec * 0.16, 0, 0.16).toFixed(3), (z, v) => { z.opacity = v; z.setProperty('--gx', gx.toFixed(1) + '%'); z.setProperty('--gy', gy.toFixed(1) + '%'); });
  }

  /* ---------- poses: quaternions, slerped like Stripe Press's book stack ----------
     Poses are authored in a y-up scene (three.js convention) and converted to
     CSS (y-down) by conjugating with S = diag(1,-1,1). */
  const D2R = Math.PI / 180;
  const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qAxis = (x, y, z, deg) => { const h = deg * D2R / 2, s = Math.sin(h); return [x * s, y * s, z * s, Math.cos(h)]; };
  const qEulerXYZ = (x, y, z) => qMul(qMul(qAxis(1, 0, 0, x), qAxis(0, 1, 0, y)), qAxis(0, 0, 1, z));
  function qSlerp(a, b, t) {
    let [bx, by, bz, bw] = b, c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
    if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    if (c > 0.9995) { const r = [a[0] + (bx - a[0]) * t, a[1] + (by - a[1]) * t, a[2] + (bz - a[2]) * t, a[3] + (bw - a[3]) * t], n = Math.hypot(...r); return r.map(v => v / n); }
    const th = Math.acos(c), sn = Math.sin(th), wa = Math.sin((1 - t) * th) / sn, wb = Math.sin(t * th) / sn;
    return [a[0] * wa + bx * wb, a[1] * wa + by * wb, a[2] * wa + bz * wb, a[3] * wa + bw * wb];
  }
  /** quaternion (y-up) -> 3x3 rotation in CSS space (y-down), row-major */
  function qToCss(q) {
    const [x, y, z, w] = q;
    const m = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
               [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
               [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
    return [[m[0][0], -m[0][1], m[0][2]], [-m[1][0], m[1][1], -m[1][2]], [m[2][0], -m[2][1], m[2][2]]];
  }
  const m3css = M => `matrix3d(${M[0][0].toFixed(5)},${M[1][0].toFixed(5)},${M[2][0].toFixed(5)},0,${M[0][1].toFixed(5)},${M[1][1].toFixed(5)},${M[2][1].toFixed(5)},0,${M[0][2].toFixed(5)},${M[1][2].toFixed(5)},${M[2][2].toFixed(5)},0,0,0,0,1)`;
  const m3mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const m3rotY = d => { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
  const m3rotX = d => { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
  // Stripe Press's three book poses (rest, arriving from below, leaving upward)
  const POSE_REST = qEulerXYZ(-28, 32, 12);
  const POSE_ENTER = qMul(qAxis(0, 0, 1, 90), qAxis(0, 1, 0, 155));
  const POSE_EXIT = qMul(qAxis(0, 0, 1, 90), qAxis(0, 1, 0, 75));
  const POSE_SPINE = qAxis(0, 1, 0, 90);           // spine square to the viewer, as on the shelf
  const POSE_READ = qEulerXYZ(-16, 5, 1);            // open, almost square to the reader
  const easeInOutQuad = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  /** Stripe's scrollRotationProgress: dead zone ±0.1, full turn by 0.8 (1.2 when leaving) */
  const rotationWeight = d => easeInOutQuad(clamp((Math.abs(d) - 0.1) / ((d > 0 ? 1.2 : 0.8) - 0.1), 0, 1));
  /** shade every face for a CSS-space rotation matrix */
  function lightBookM(bookEl, M) {
    const R = v => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
    applyLight(bookEl, R);
  }
  /** The shadow a book throws on the wall behind it: its 8 corners projected
      along the light, then their convex hull as a blurred polygon. */
  const lamp = { x: 0, y: 0 };                             // where the cursor is, -1 … 1
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = ps => { const o = []; for (const q of ps) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (q[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (q[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
    return [...half(pts), ...half(pts.slice().reverse())];
  }
  function castShadow(el, M, cx, cy, sc, depth, ext = 0, shelf = null) {
    const w = geo0.bw / 2 * sc, h = geo0.bh / 2 * sc, d = depth / 2 * sc, pts = [];
    for (const x of [-w - ext * sc, w]) for (const y of [-h, h]) for (const z of [-d, d]) {
      const X = M[0][0] * x + M[0][1] * y + M[0][2] * z, Y = M[1][0] * x + M[1][1] * y + M[1][2] * z, Z = M[2][0] * x + M[2][1] * y + M[2][2] * z;
      const drop = Z + h * 0.62;                          // distance to the wall
      let sx = cx + X + drop * (0.2 - 0.05 * lamp.x), sy = cy + Y + drop * (0.3 - 0.06 * lamp.y);
      if (shelf) {                                          // on its way to the shelf it bends into the shadow drawWall() throws, so the two agree where they swap
        const zz = Z + shelf.z + 260, k = 2200 / 2460;
        sx = lerp(sx, shelf.ex + (cx + X + (0.223 - 0.058 * lamp.x) * zz - shelf.ex) * k, shelf.e); sy = lerp(sy, shelf.ey + (cy + Y + (0.304 - 0.062 * lamp.y) * zz - shelf.ey) * k, shelf.e);
      }
      pts.push([sx, sy]);
    }
    /* drawn into a small half-resolution canvas around the shadow, blurred by the canvas itself.
       (A CSS blur over a clipped full-screen layer is re-rendered every frame by Safari and made it lag.) */
    const hp = hull(pts); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of hp) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    const blur = el._blur || 9, K = 0.5, PAD = Math.ceil(blur * 3) + 2, Q = 64;
    const bx = Math.floor(x0) - PAD, by = Math.floor(y0) - PAD, bw = Math.ceil((x1 - bx + PAD) / Q) * Q, bh = Math.ceil((y1 - by + PAD) / Q) * Q;
    if (el._w !== bw || el._h !== bh) { el._w = bw; el._h = bh; el.width = bw * K; el.height = bh * K; el.style.width = bw + 'px'; el.style.height = bh + 'px'; el._key = ''; }
    el.style.transform = `translate3d(${bx}px,${by}px,0)`;
    const key = blur + hp.map(q => `${(q[0] - bx).toFixed(1)},${(q[1] - by).toFixed(1)}`).join(' ');
    if (key === el._key) return; el._key = key;
    const c = el._c || (el._c = el.getContext('2d')), off = el.width + 64;
    c.clearRect(0, 0, el.width, el.height);
    c.shadowColor = '#0a0b0a'; c.shadowBlur = 2 * blur * K; c.shadowOffsetX = off; c.shadowOffsetY = 0; c.fillStyle = '#0a0b0a';
    c.beginPath(); hp.forEach((q, i) => { const x = (q[0] - bx) * K - off, y = (q[1] - by) * K; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fill();
  }
  let geo0 = { bw: 0, bh: 0 };
  // critically damped spring (Unity-style SmoothDamp), as Stripe uses for scroll follow
  function smoothDamp(cur, target, st, smoothTime, dt) {
    const o = 2 / Math.max(1e-4, smoothTime), x = o * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const ch = cur - target, tmp = (st.v + o * ch) * dt;
    st.v = (st.v - o * tmp) * e;
    let out = target + (ch + tmp) * e;
    if ((target - cur > 0) === (out > target)) { out = target; st.v = (out - target) / dt; }
    return out;
  }

  /** Builds a CSS 3D book from baked textures. size = {w,h,d} in px. */
  function makeBook(all, i, size, opts = {}) {
    const m = all[i], d = design(i), t = TEX[i] || {};
    const el = document.createElement('div');
    el.className = 'book' + (opts.lite ? ' book--lite' : '');
    el.style.cssText = `--bw:${size.w}px;--bh:${size.h}px;--bd:${size.d}px;--cloth:${d.cloth};--foil:${d.foil};--endpaper:${mix(d.cloth, '#efe8d6', .78)};` +
      `--tex-cover:url(${t.cover || ''});--tex-foil:url(${t.foil || ''});--tex-spine:url(${t.spine || ''});--tex-back:url(${t.back || ''})`;
    const { y } = parts(m.month);
    const inner = opts.lite ? '' : `
      <div class="b-face b-pages-t"><i class="shade s-top"></i></div>
      <div class="b-face b-pages-b"><i class="shade s-bot"></i></div>
      <div class="b-face b-titlepage" aria-hidden="true">
        <div class="tp-kicker">ECCI-EC · Monthly release</div>
        <div><div class="tp-title">${MONTHS[parts(m.month).m - 1]}<br>${y}</div></div>
        <div><div class="tp-val">${fmt.idx(m.ecci)}</div><div class="tp-foot">${m.preliminary ? 'Preliminary · ' : ''}100 = 2018–19 average</div></div>
      </div>
      <div class="b-face b-in"></div><div class="b-face b-edge b-kb"></div><div class="b-face b-edge b-kt"></div><div class="b-face b-edge b-kr"></div>`;
    el.innerHTML = `
      <div class="b-face b-back"><i class="shade s-back"></i></div>
      <div class="b-face b-pages-r"><i class="shade s-pages"></i></div>
      ${inner}
      <div class="b-face b-spine" aria-hidden="true"><i class="shade s-spine"></i><i class="lamp"></i></div>
      <div class="b-front"><div class="b-cover-out"><span class="b-glint"><span></span></span><i class="shade s-front"></i><i class="lamp"></i><i class="sheen"></i></div><div class="b-cover-in"></div>${opts.lite ? '' : '<div class="b-face b-edge b-edge-r"></div><div class="b-face b-edge b-edge-t"></div><div class="b-face b-edge b-edge-b"></div>'}</div>`;
    return el;
  }

  /* ==========================================================================
     PAINTINGS · public-domain landscapes, Art Institute of Chicago (CC0)
     ========================================================================== */
  const PAINTINGS = [
    // the first three sit behind the featured books, newest first, and answer their covers: surf for the wave, dusk trees for the red sun, rippled water for the marbling
    { src: 'assets/paintings/seascape', artist: 'Pierre-Auguste Renoir', title: 'Seascape', year: '1879', pos: '50% 60%' },
    { src: 'assets/paintings/heron', artist: 'George Inness', title: 'The Home of the Heron', year: '1893', pos: '50% 45%' },
    { src: 'assets/paintings/lilies', artist: 'Claude Monet', title: 'Water Lily Pond', year: '1917–19', pos: '50% 50%' },
    { src: 'assets/paintings/catskill', artist: 'George Inness', title: 'Catskill Mountains', year: '1870', pos: '50% 40%' },
    { src: 'assets/paintings/lonely', artist: 'George Inness', title: 'The Lonely Farm, Nantucket', year: '1892', pos: '50% 45%' },
    { src: 'assets/paintings/pourville', artist: 'Claude Monet', title: 'Cliff Walk at Pourville', year: '1882', pos: '50% 50%' },
    { src: 'assets/paintings/bordighera', artist: 'Claude Monet', title: 'Bordighera', year: '1884', pos: '50% 45%' },
  ];

  /* ==========================================================================
     THE OPEN BOOK · real sheets of paper. The page block, the turning leaves and
     their shadows are a small mesh, drawn with the same camera as the CSS book
     behind it, so cover and paper move as one object.
     ========================================================================== */
  const LEAF = (() => {                                     // how a page climbs out of the gutter: steep, then flat
    const n = 48, a0 = 80 * Math.PI / 180, X = [0], Z = [0];
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, a = a0 * (1 - t * t * (3 - 2 * t)); X.push(X[i] + Math.cos(a) / n); Z.push(Z[i] + Math.sin(a) / n); }
    const at = (A, t) => { const f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)); return A[i] + (A[i + 1] - A[i]) * (f - i); };
    return { a0, rise: Z[n], run: X[n], x: t => at(X, t), z: t => at(Z, t), ang: t => t >= 1 ? 0 : a0 * (1 - t * t * (3 - 2 * t)) };
  })();
  function makeReader(cv) {
    const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
      ['aP', 'aN', 'aU', 'aK'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); const u = {}; return { p, u: n => n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n)) }; };
    const main = prog(`in vec3 aP,aN; in vec2 aU; in float aK; uniform mat3 uM; uniform vec4 uC; uniform vec4 uV; out vec3 vP,vN,vS; out vec2 vU; flat out float vK;
      void main(){ vec3 s=uM*aP*uC.z+vec3(uC.xy,0.); vP=aP; vN=uM*aN; vS=s; vU=aU; vK=aK; float w=1.-s.z/uV.w; vec2 q=uV.zz*0.+vec2(uV.x*.5,uV.z)*w+(s.xy-vec2(uV.x*.5,uV.z));
        gl_Position=vec4(q.x/uV.x*2.-w,w-q.y/uV.y*2.,-s.z/uV.w*.9,w); }`,
      `in vec3 vP,vN,vS; in vec2 vU; flat in float vK; out vec4 o; uniform vec4 uV; uniform vec3 uL,uCloth,uA,uB,uD; uniform float uR,uSoft,uSelf; uniform sampler2D uT0,uT1; uniform highp sampler2DShadow uSM;
      float shade(){ if(uSoft<=0.) return 0.; vec3 q=vec3(dot(vP,uA),dot(vP,uB),-dot(vP,uD))/uR*.5+.5; q.z-=.006+uSelf; float w=uSoft*1.6, s=texture(uSM,vec3(q.xy+vec2(-w,-w),q.z))+texture(uSM,vec3(q.xy+vec2(w,-w),q.z))+texture(uSM,vec3(q.xy+vec2(-w,w),q.z))+texture(uSM,vec3(q.xy+vec2(w,w),q.z)); if(s<.001) return 1.; if(s>3.999) return 0.; s=0.; for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) s+=texture(uSM,vec3(q.xy+vec2(i,j)*uSoft*.8,q.z)); return 1.-s/25.; }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ if(vK<.5){ o=vec4(0.); return; }
        vec3 V=normalize(vec3(uV.x*.5,uV.z,uV.w)-vS), n=normalize(vN); bool front=dot(n,V)>0.; vec3 N=front?n:-n; float d=max(dot(N,uL),0.), b=max(dot(-N,uL),0.), sh=shade();
        if(vK<1.5){ o=vec4(uCloth*(.5+.7*d*(1.-.5*sh)),1.); return; }
        if(vK<2.5){ float w=fwidth(vU.y); float l=.5+.5*sin(vU.y*2.6); float fade=1.-smoothstep(.5,1.6,w); vec3 c=vec3(.905,.875,.805)*(1.-.17*l*fade)*(.62+.5*d)*(1.-.22*sh); c*=mix(.78,1.,smoothstep(0.,6.,vU.y)); o=vec4(c,1.); return; }
        vec2 u=vU, m=vec2(1.-vU.x,vU.y); vec3 t,r; if(vK<3.5){ t=texture(uT0,u).rgb; r=texture(uT1,m).rgb; } else if(front){ t=texture(uT0,u).rgb; r=texture(uT1,m).rgb; } else { t=texture(uT1,m).rgb; r=texture(uT0,u).rgb; }
        float g=vK<3.5&&uSelf<0.?1.-vU.x:vU.x;
        t*=mix(vec3(1.),r/vec3(.937,.91,.848),.006+.05*b);
        float lit=.40+.86*d*(1.-.6*sh)+.34*b; float ao=mix(.66,1.,smoothstep(0.,.085,g)); t*=min(lit,1.06)*ao; t+=(h(floor(vU*900.))-.5)*.012; o=vec4(t*mix(vec3(.97,.95,.94),vec3(1.),clamp(lit,0.,1.)),1.); }`);
    const dep = prog('in vec3 aP; uniform vec3 uA,uB,uD; uniform float uR; void main(){ gl_Position=vec4(dot(aP,uA)/uR,dot(aP,uB)/uR,-dot(aP,uD)/uR,1.); }', 'void main(){}');
    const SMS = 768, sm = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, sm); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SMS, SMS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sm, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const vbo = gl.createBuffer(), ibo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    [3, 3, 2, 1].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, [0, 12, 24, 32][i]); });
    gl.enable(gl.DEPTH_TEST);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), tex = [];
    let VB = [], IB = [], runs = [];
    const begin = () => { VB = []; IB = []; runs = []; };
    /** a sheet of nu × nv cells; normals come from the surface itself, flipped to match the side that is "up" */
    function sheet(nu, nv, fn, kind, flip, run) {
      const base = VB.length / 9, W = nu + 1, pts = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(fn(i / nu, j / nv));
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = pts[j * W + Math.max(0, i - 1)], b = pts[j * W + Math.min(nu, i + 1)], c = pts[Math.max(0, j - 1) * W + i], d = pts[Math.min(nv, j + 1) * W + i], p = pts[j * W + i];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = (Math.hypot(x, y, z) || 1) * (flip ? -1 : 1);
        VB.push(p[0], p[1], p[2], x / l, y / l, z / l, p[3], p[4], kind);
      }
      const s = IB.length; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * W + i; IB.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); }
      runs.push({ s, n: IB.length - s, ...run });
    }
    return {
      page(i, c) {
        if (!c) { if (tex[i]) gl.deleteTexture(tex[i]); tex[i] = null; return; }
        const t = tex[i] || (tex[i] = gl.createTexture()); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      },
      /** s: { M, sc, cx, cy, vw, vh, py, bw, bh, bd, bt, a, b, q, T:[…], cloth } */
      draw(s) {
        const { bw, bh, bd, bt, a, b, q, T, sp } = s, dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(s.vw * dpr), H = Math.round(s.vh * dpr);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        const X0 = -bw / 2, ZB = -bd / 2, hb = bh / 2, ph = hb - bt * 1.5, L = bw - bt * 2.5, TT = bd - 2 * bt;
        const R = { o: [X0, ZB], d: [1, 0], n: [0, 1] }, hx = X0 - sp * Math.sin(a), hz = ZB + sp * Math.cos(a);
        const F = { o: [hx, hz], d: [Math.cos(b), Math.sin(b)], n: [Math.sin(b), -Math.cos(b)] }, P = { o: [X0, ZB], d: [-Math.sin(a), Math.cos(a)], n: [Math.cos(a), Math.sin(a)] };
        const at = (f, x, h, y, u, v) => [f.o[0] + f.d[0] * x + f.n[0] * h, y, f.o[1] + f.d[1] * x + f.n[1] * h, u, v];
        const turned = T.reduce((x, t) => { const l = clamp((t - 0.8) / 0.2, 0, 1); return x + l * l * (3 - 2 * l); }, 0), TL = 0.5 + TT * 0.092 * turned, TR = TT - TL, g0 = lerp(bt * 0.6, -sp / 2, q);
        const prof = (h, x) => { const l = h * q / LEAF.rise, h0 = bt + h * (1 - q); if (l < 0.01) return [g0 + x, h0, 0]; const t = x / l; return t < 1 ? [g0 + l * LEAF.x(t), h0 + l * LEAF.z(t), LEAF.ang(t)] : [g0 + l * LEAF.run + x - l, h0 + l * LEAF.rise, 0]; };
        const bend = u => u * u * 0.6 + u * 0.4;            // more cells where the page curves
        begin();
        const box = (f, len, cast) => { const c = [[0, 0, len, 0, 0], [0, bt, len, bt, 1]];
          c.forEach(([x0, h0, x1, h1, k]) => sheet(1, 1, (u, v) => at(f, lerp(x0 - (k ? 0 : 1.5), x1 + (k ? 0 : 1.5), u), h0 - (k ? 0 : 0.4), lerp(-hb, hb, v), u, v), k, false, { k: 'board', cast }));
          sheet(1, 1, (u, v) => at(f, len, u * bt, lerp(-hb, hb, v), u, v), 1, false, { k: 'board' });
          [-hb, hb].forEach(y => sheet(1, 1, (u, v) => at(f, u * len, v * bt, y, u, v), 1, false, { k: 'board' })); };
        box(R, bw, false); box(F, bw, b > 0.02 && b < 3.1); box(P, sp, false);
        const first = T.findIndex(t => t < 0.9995), nT = T.length, topL = first < 0 ? nT : first; let topR = 0; T.forEach((t, k) => { if (t > 0.0005) topR = k + 1; });
        for (const [f, h, side] of [[R, TR, 1], [F, TL, -1]]) {
          sheet(26, 1, (u, v) => { const x = bend(u) * L, p = prof(h, x); return at(f, p[0], p[1], lerp(-ph, ph, v), side > 0 ? x / L : 1 - x / L, v); }, 3, side < 0, side > 0 ? { k: 'page', t0: 2 * topR + 1, t1: Math.min(2 * topR + 2, 2 * nT + 1), side } : { k: 'page', t0: 2 * topL, t1: Math.max(0, 2 * topL - 1), side });
          if (h < 1.2) continue;
          [-ph, ph].forEach(y => sheet(20, 8, (u, v) => { const p = prof(h * v, bend(u) * L); return at(f, p[0], p[1], y, u, h * v); }, 2, false, { k: 'edge' }));
          sheet(8, 1, (u, v) => { const p = prof(h * u, L); return at(f, p[0], p[1], lerp(-ph, ph, v), v, h * u); }, 2, false, { k: 'edge' });
        }
        const NU = 26, NV = 12, G = at(R, g0, bt, 0);
        T.forEach((t, k) => {
          if (t <= 0.0005 || t >= 0.9995) return;
          const lR = Math.max(0.01, (TR + 1) * q / LEAF.rise), lL = Math.max(0.01, (TL + 1) * q / LEAF.rise), rows = [];
          for (let j = 0; j <= NV; j++) {
            const v = j / NV, tv = clamp(t + 0.17 * Math.sin(Math.PI * t) * (0.5 - v), 0, 1), kap = 0.95 * Math.sin(2 * Math.PI * t) * (1.25 - 0.6 * v), r = []; let x = G[0], z = G[2], s0 = 0;
            for (let i = 0; i <= NU; i++) {
              const s1 = bend(i / NU) * L, n = 4; for (let w = 0; w < n && i; w++) { const sm0 = s0 + (s1 - s0) * (w + 0.5) / n, e = sm0 / L, ang = clamp(LEAF.ang(sm0 / lR) * (1 - tv) + (Math.PI - LEAF.ang(sm0 / lL)) * tv + kap * (Math.pow(e, 1.4) - 0.3) * Math.min(1, e * 5), 0, Math.PI); x += Math.cos(ang) * (s1 - s0) / n; z += Math.sin(ang) * (s1 - s0) / n; }
              s0 = s1; r.push([x, lerp(-ph, ph, v), z, s1 / L, v]);
            }
            rows.push(r);
          }
          sheet(NU, NV, (u, v) => rows[Math.round(v * NV)][Math.round(u * NU)], 4, false, { k: 'leaf', t0: 2 * k + 1, t1: 2 * k + 2, cast: true, t });
        });
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(VB), gl.DYNAMIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(IB), gl.DYNAMIC_DRAW);
        // the light, turned into the book's own frame
        const M = s.M, l = LIGHT, D = [0, 1, 2].map(j => M[0][j] * l[0] + M[1][j] * l[1] + M[2][j] * l[2]); let A = [D[2], 0, -D[0]]; const al = Math.hypot(...A); A = A.map(v => v / al);
        const B = [D[1] * A[2] - D[2] * A[1], D[2] * A[0] - D[0] * A[2], D[0] * A[1] - D[1] * A[0]], rad = Math.hypot(bw * 1.6 + bd, bh) * 0.95;
        const lightU = p => { gl.uniform3fv(p.u('uA'), A); gl.uniform3fv(p.u('uB'), B); gl.uniform3fv(p.u('uD'), D); gl.uniform1f(p.u('uR'), rad); };
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SMS, SMS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(dep.p); lightU(dep);
        runs.forEach(r => { if (r.cast) gl.drawElements(gl.TRIANGLES, r.n, gl.UNSIGNED_SHORT, r.s * 2); });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(main.p); lightU(main);
        gl.bindTexture(gl.TEXTURE_2D, sm); gl.uniform1i(main.u('uSM'), 2); gl.uniform1i(main.u('uT0'), 0); gl.uniform1i(main.u('uT1'), 1);
        gl.uniformMatrix3fv(main.u('uM'), true, M.flat()); gl.uniform4f(main.u('uC'), s.cx, s.cy, s.sc, 0); gl.uniform4f(main.u('uV'), s.vw, s.vh, s.py, 2200); gl.uniform3fv(main.u('uL'), LIGHT); gl.uniform3fv(main.u('uCloth'), hex(s.cloth).map(v => v / 255));
        const lift = Math.max(0, ...T.map(t => Math.sin(Math.PI * t))); gl.uniform1f(main.u('uSoft'), runs.some(r => r.cast) ? (1.2 + 2.6 * lift) / SMS : 0);
        runs.forEach(r => {
          if (r.k === 'page' || r.k === 'leaf') { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[r.t0] || null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[r.t1] || null); }
          gl.uniform1f(main.u('uSelf'), r.k === 'leaf' ? 0.03 : r.side < 0 ? -0.001 : 0);
          gl.drawElements(gl.TRIANGLES, r.n, gl.UNSIGNED_SHORT, r.s * 2);
        });
      },
    };
  }
  /** One printed page. Returns the canvas; everything on it is also given to screen readers as text. */
  function printPage(f, W, H, n) {
    const c = canvas(W, H), x = c.getContext('2d'), u = W / 400, L = 46 * u, R = W - 46 * u; x.fillStyle = '#efe8d8'; x.fillRect(0, 0, W, H); x.fillStyle = x.strokeStyle = '#1b1a16'; x.textBaseline = 'alphabetic';
    if (f && f.end) {                                        // endpapers: the series mark, sown small in the cover's own two colors
      const [a, b] = f.end; x.fillStyle = a; x.fillRect(0, 0, W, H); x.fillStyle = b; x.globalAlpha = 0.55;
      for (let j = 0, g = 25 * u; j * g < H + g; j++) for (let i = -1; i * g < W + g; i++) mark(x, i * g + (j % 2) * g / 2, j * g, 8 * u);
      return c;
    }
    if (!f) return c;
    const wrap = (t, font, px, lh, y, w = R - L) => { x.font = font; let line = ''; for (const word of t.split(/\s+/)) { const nx = line ? line + ' ' + word : word; if (x.measureText(nx).width > w && line) { x.fillText(line, L, y); y += lh; line = word; } else line = nx; } x.fillText(line, L, y); return y + lh; };
    const news = px => `400 ${px * u}px Newsreader, Georgia, serif`; let y = 64 * u;
    if (f.cover) { x.font = news(15); x.fillText('Emerging Consumer', L, y); x.fillText('Confidence Index', L, y + 19 * u); x.font = serif(58 * u); x.fillText(f.cover[0], L, H * 0.44); x.fillText(f.cover[1], L, H * 0.44 + 56 * u); x.font = serif(104 * u); x.fillText(f.cover[2], L - 3 * u, H - 92 * u); mark(x, R - 34 * u, 46 * u, 34 * u); if (f.foot) { x.font = news(13); x.fillText(f.foot, L, H - 58 * u); } return c; }
    x.font = serif(34 * u); x.fillText(f.title, L, y + 8 * u); y += 52 * u;
    if (f.text) { let px = 17.5; const tall = () => { x.font = news(px); return f.text.reduce((h, t) => { let n = 1, l = ''; for (const w of t.split(/\s+/)) { const q = l ? l + ' ' + w : w; if (x.measureText(q).width > R - L && l) { n++; l = w; } else l = q; } return h + n * px * 1.48 * u + 12 * u; }, 0); }; while (px > 11 && tall() > H - 70 * u - y) px -= 0.5;
      for (const t of f.text) y = wrap(t, news(px), px, px * 1.48 * u, y) + 12 * u; }
    if (f.rows) { const cols = f.rows[0].length; x.lineWidth = 0.6 * u; const step = Math.min(38 * u, (H - y - 80 * u) / f.rows.length); f.rows.forEach((r, i) => { const on = f.on === i; if (on) { x.fillRect(L - 8 * u, y - step * 0.7, R - L + 16 * u, step); x.fillStyle = '#efe8d8'; } x.font = i === 0 && f.head ? news(12.5) : `${on ? 500 : 400} ${Math.min(16.5, step / u * 0.6) * u}px Newsreader, Georgia, serif`; r.forEach((t, j) => { x.textAlign = j ? 'right' : 'left'; x.fillText(t, j ? R - (cols - 1 - j) * 72 * u : L, y); }); x.fillStyle = '#1b1a16'; x.globalAlpha = 0.35; x.beginPath(); x.moveTo(L, y + step * 0.3); x.lineTo(R, y + step * 0.3); if (!on) x.stroke(); x.globalAlpha = 1; y += step; }); x.textAlign = 'left'; y += 8 * u; }
    if (f.line) { const vs = f.line.v, lo = 65, hi = 105, top = y + 10 * u, bot = H - 190 * u, px = i => L + i * (R - L) / (vs.length - 1), py = v => bot - (v - lo) / (hi - lo) * (bot - top); x.lineWidth = u; x.setLineDash([4 * u, 4 * u]); x.beginPath(); x.moveTo(L, py(100)); x.lineTo(R, py(100)); x.stroke(); x.setLineDash([]); x.font = news(12.5); x.fillText('100 = 2018–19 average', L, py(100) - 8 * u);
      x.lineWidth = 2.2 * u; x.lineJoin = 'round'; x.beginPath(); vs.forEach((v, i) => i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))); x.stroke(); const k = f.line.i; x.beginPath(); x.arc(px(k), py(vs[k]), 5.5 * u, 0, 7); x.fill(); x.font = serif(26 * u); const up = vs[k] >= ((vs[k - 1] ?? vs[k + 1]) + (vs[k + 1] ?? vs[k - 1])) / 2; x.textAlign = k < 2 ? 'left' : k > vs.length - 3 ? 'right' : 'center'; x.fillText(vs[k].toFixed(1), px(k), py(vs[k]) + (up ? -16 : 32) * u); x.font = news(12.5); x.textAlign = 'left'; x.fillText(f.line.a, L, bot + 26 * u); x.textAlign = 'right'; x.fillText(f.line.b, R, bot + 26 * u); x.textAlign = 'left'; }
    if (f.foot) wrap(f.foot, news(13), 13, 18 * u, H - 104 * u);
    x.font = news(12.5); x.textAlign = n % 2 ? 'right' : 'left'; x.fillText(String(n), n % 2 ? R : L, H - 40 * u);
    return c;
  }

  /* ==========================================================================
     CHARTS · inline SVG, drawn from the JSON
     ========================================================================== */
  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(SVGNS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function xLabel(id, i, mobile, n) {
    const { y, m } = parts(id);
    if (mobile) { if (!(i === 0 || m === 1 || i === n - 1 || (m === 7 && i > 0))) return null; }
    return (i === 0 || m === 1) ? `${SHORT[m - 1]} ${y}` : SHORT[m - 1];
  }
  function tooltip(wrap) {
    let t = $('.tooltip', wrap);
    if (!t) { t = document.createElement('div'); t.className = 'tooltip'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); wrap.appendChild(t); }
    return {
      show(html, x, y) {
        t.innerHTML = html; t.classList.add('on');
        const W = wrap.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
        let left = x + 14, top = y - th - 12;
        if (left + tw > W) left = x - tw - 14;
        if (left < 0) left = 0;
        if (top < -10) top = y + 16;
        t.style.left = left + 'px'; t.style.top = top + 'px';
      },
      hide() { t.classList.remove('on'); },
    };
  }

  function lineChart(wrap, D, onPick) {
    const months = D.months, n = months.length;
    const W = Math.max(300, wrap.clientWidth), mobile = W < 600;
    const H = mobile ? 300 : 390;
    const M = { l: mobile ? 32 : 40, r: mobile ? 14 : 132, t: 30, b: 40 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    const vals = months.map(m => m.ecci);
    const vmin = Math.min(...vals), vmax = Math.max(...vals);
    const lo = Math.min(70, Math.floor((vmin - 6) / 5) * 5), hi = Math.max(102, vmax + 2);
    const x = i => M.l + (n === 1 ? iw / 2 : i * iw / (n - 1));
    const y = v => M.t + (hi - v) / (hi - lo) * ih;
    const iMin = vals.indexOf(vmin), iMax = vals.indexOf(vmax), last = months[n - 1];

    wrap.innerHTML = '';
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart', role: 'img',
      'aria-label': `Line chart of the ECCI-EC, ${months[0].label} to ${last.label}. The index ranged from a low of ${fmt.idx(vmin)} in ${months[iMin].label} to a high of ${fmt.idx(vmax)} in ${months[iMax].label}, and stood at ${fmt.idx(last.ecci)} in ${last.label}${last.preliminary ? ' (preliminary)' : ''}. Every reading is below 100, the 2018–19 average. The table of monthly readings below gives every value.` }, wrap);
    const sel = el('rect', { class: 'sel-band', y: M.t, height: ih, width: Math.max(14, iw / (n - 1) * 0.7), rx: 3 }, svg);
    const grid = el('g', { class: 'grid' }, svg);
    for (let v = lo; v <= hi; v += 5) {
      el('line', { x1: M.l, x2: W - M.r + (mobile ? 0 : 20), y1: y(v), y2: y(v) }, grid);
      const t = el('text', { x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg); t.textContent = v;
    }
    const ax = el('g', { class: 'ax' }, svg);
    months.forEach((m, i) => {
      const lab = xLabel(m.month, i, mobile, n); if (!lab) return;
      el('line', { x1: x(i), x2: x(i), y1: H - M.b, y2: H - M.b + 5, stroke: 'currentColor', class: 'tick', style: 'stroke:var(--ink-3)' }, ax);
      const t = el('text', { x: x(i), y: H - M.b + 20, 'text-anchor': i === 0 ? 'start' : (i === n - 1 && mobile ? 'end' : 'middle') }, ax); t.textContent = lab;
    });
    el('line', { class: 'ref', x1: M.l, x2: W - M.r + (mobile ? 0 : 20), y1: y(100), y2: y(100) }, svg);
    const rl = el('text', { class: 'ref-label', x: M.l + 6, y: y(100) - 8 }, svg); rl.textContent = '2018–19 average = 100';

    // line: solid through final months, dashed into preliminary points
    let solid = '', dashed = '';
    months.forEach((m, i) => {
      if (i === 0) { solid = `M${x(0)} ${y(m.ecci)}`; return; }
      const seg = `${x(i)} ${y(m.ecci)}`;
      if (m.preliminary) dashed += `M${x(i - 1)} ${y(months[i - 1].ecci)} L${seg} `;
      else solid += ` L${seg}`;
    });
    el('path', { class: 'line', d: solid }, svg);
    if (dashed) el('path', { class: 'line line--prelim', d: dashed }, svg);

    const cross = el('line', { class: 'crosshair', y1: M.t - 6, y2: H - M.b }, svg);
    const tip = tooltip(wrap);
    const tipHTML = i => {
      const m = months[i];
      return `<div class="tt-k">${esc(m.label)}${m.preliminary ? ' · Preliminary' : ''}</div>
        <div class="tt-v">${fmt.idx(m.ecci)}</div>
        <div class="tt-row"><span class="l">Change from prior month</span><span>${fmt.s1(m.change)}</span></div>
        ${m.note ? `<div class="tt-note">Data note: ${esc(m.note_short)}</div>` : ''}`;
    };
    const show = i => { cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.classList.add('on'); tip.show(tipHTML(i), x(i) * wrap.clientWidth / W, y(months[i].ecci) * wrap.clientWidth / W); };
    const hide = () => { cross.classList.remove('on'); tip.hide(); };

    const pts = months.map((m, i) => {
      const g = el('g', { class: 'pt' + (m.preliminary ? ' is-prelim' : ''), tabindex: 0, role: 'button',
        'aria-label': `${m.label}: ${fmt.idx(m.ecci)}, change ${fmt.s1(m.change)}${m.preliminary ? ', preliminary' : ''}${m.note ? ', data note' : ''}. Press Enter to show this release.` }, svg);
      el('circle', { class: 'ring', cx: x(i), cy: y(m.ecci), r: 9 }, g);
      el('circle', { class: 'mk', cx: x(i), cy: y(m.ecci), r: 4 }, g);
      g.addEventListener('focus', () => show(i));
      g.addEventListener('blur', hide);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick && onPick(i); } });
      return g;
    });
    // direct labels: latest and lowest
    const lx = x(n - 1), ly = y(last.ecci);
    const lt = el('text', mobile ? { class: 'direct-label', x: lx - 4, y: ly - 16, 'text-anchor': 'end' } : { class: 'direct-label', x: lx + 14, y: ly + 4 }, svg);
    lt.textContent = `${fmt.idx(last.ecci)}${last.preliminary ? ', preliminary' : ''}`;
    if (iMin !== n - 1) {
      const t1 = el('text', { class: 'direct-label', x: x(iMin), y: y(vmin) + 24, 'text-anchor': 'middle' }, svg); t1.textContent = fmt.idx(vmin);
      const t2 = el('text', { class: 'direct-label sub', x: x(iMin), y: y(vmin) + 38, 'text-anchor': 'middle' }, svg); t2.textContent = `${shortLabel(months[iMin].month)}, lowest`;
    }
    // pointer layer
    const hit = el('rect', { x: M.l - 10, y: M.t - 10, width: iw + 20, height: ih + 20, fill: 'transparent', style: 'cursor:pointer' }, svg);
    svg.insertBefore(hit, pts[0]);
    const idxAt = ev => { const r = svg.getBoundingClientRect(); const px = (ev.clientX - r.left) * W / r.width; return clamp(Math.round((px - M.l) / (iw / (n - 1))), 0, n - 1); };
    hit.addEventListener('mousemove', ev => show(idxAt(ev)));
    hit.addEventListener('mouseleave', hide);
    hit.addEventListener('click', ev => onPick && onPick(idxAt(ev)));
    pts.forEach((g, i) => { g.addEventListener('mouseenter', () => show(i)); g.addEventListener('mouseleave', hide); g.addEventListener('click', () => onPick && onPick(i)); });

    return {
      select(i) {
        pts.forEach((g, k) => g.classList.toggle('is-selected', k === i));
        const bw = +sel.getAttribute('width'); sel.setAttribute('x', x(i) - bw / 2);
      },
    };
  }

  function barChart(wrap, D, onPick) {
    const months = D.months, n = months.length, dims = D.dimensions;
    const W = Math.max(300, wrap.clientWidth), mobile = W < 600;
    const H = mobile ? 300 : 390;
    const M = { l: mobile ? 34 : 40, r: mobile ? 6 : 16, t: 14, b: 40 };
    const iw = W - M.l - M.r, ih = H - M.t - M.b;
    let minN = 0, maxP = 0;
    months.forEach(m => {
      let p = 0, q = 0;
      dims.forEach(k => { const v = m.contrib[k]; if (v > 0) p += v; else q += v; });
      maxP = Math.max(maxP, p); minN = Math.min(minN, q);
    });
    const lo = Math.floor(minN / 5) * 5, hi = Math.max(5, Math.ceil(maxP / 5) * 5);
    const y = v => M.t + (hi - v) / (hi - lo) * ih;
    const band = iw / n, bw = Math.min(46, band * (mobile ? 0.7 : 0.62));
    const cx = i => M.l + band * (i + 0.5);

    const ranges = dims.map(k => {
      const vs = months.map(m => m.contrib[k]);
      return `${D.dimension_names[k]} between ${fmt.s1(Math.min(...vs))} and ${fmt.s1(Math.max(...vs))}`;
    }).join('; ');
    wrap.innerHTML = '';
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart', role: 'img',
      'aria-label': `Diverging stacked bar chart of each dimension's contribution to the ECCI-EC, in index points relative to 100, ${months[0].label} to ${months[n - 1].label}. Monthly contributions range as follows: ${ranges} points. The table of monthly readings below is the text alternative.` }, wrap);
    const sel = el('rect', { class: 'sel-band', y: M.t, height: ih, width: band * 0.92, rx: 3 }, svg);
    const grid = el('g', { class: 'grid' }, svg);
    const step = mobile ? 10 : 5;
    for (let v = lo; v <= hi; v += step) {
      if (v !== 0) el('line', { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v) }, grid);
      const t = el('text', { x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg); t.textContent = v === 0 ? '0' : fmt.s1(v).replace('.0', '');
    }
    const ax = el('g', { class: 'ax' }, svg);
    months.forEach((m, i) => {
      const lab = xLabel(m.month, i, mobile, n); if (!lab) return;
      const t = el('text', { x: cx(i), y: H - M.b + 20, 'text-anchor': i === 0 && mobile ? 'start' : (i === n - 1 && mobile ? 'end' : 'middle') }, ax); t.textContent = lab;
    });
    const tip = tooltip(wrap);
    const bars = el('g', { class: 'bars' }, svg);
    const groups = months.map((m, i) => {
      const g = el('g', { class: 'bar', tabindex: 0, role: 'button',
        'aria-label': `${m.label}${m.preliminary ? ' (preliminary)' : ''}, ECCI-EC ${fmt.idx(m.ecci)}. Contributions in points: ` + dims.map(k => `${D.dimension_names[k]} ${fmt.s1(m.contrib[k])}`).join(', ') + '.' }, bars);
      let up = 0, dn = 0;
      dims.forEach(k => {
        const v = m.contrib[k]; if (v === 0) return;
        let y0, y1;
        if (v > 0) { y0 = up; y1 = up + v; up = y1; } else { y0 = dn; y1 = dn + v; dn = y1; }
        const r = el('rect', { class: 'seg', x: cx(i) - bw / 2, width: bw, y: y(Math.max(y0, y1)), height: Math.max(0.5, Math.abs(y(y0) - y(y1))), style: `fill:var(--c-${k})` }, g);
        r.addEventListener('mouseenter', () => {
          tip.show(`<div class="tt-k">${esc(D.dimension_names[k])}</div><div class="tt-v">${fmt.s1(v)} pts</div><div class="tt-row"><span class="l">${esc(m.label)}${m.preliminary ? ' · Preliminary' : ''}</span></div>`,
            (cx(i) + bw / 2) * wrap.clientWidth / W, y(Math.max(y0, y1)) * wrap.clientWidth / W);
        });
        r.addEventListener('mouseleave', () => tip.hide());
      });
      el('rect', { class: 'net', x: cx(i) - bw / 2 - 3, width: bw + 6, y: y(m.ecci - 100) - 1.5, height: 3, rx: 1 }, g);
      el('rect', { class: 'bar-focus', x: cx(i) - bw / 2 - 5, width: bw + 10, y: y(up) - 5, height: y(dn) - y(up) + 10, rx: 3 }, g);
      g.addEventListener('focus', () => tip.show(`<div class="tt-k">${esc(m.label)}${m.preliminary ? ' · Preliminary' : ''}</div><div class="tt-v">ECCI-EC ${fmt.idx(m.ecci)}</div>` +
        dims.map(k => `<div class="tt-row"><span class="l"><span class="swatch" style="--c:var(--c-${k})"></span>${esc(D.dimension_names[k])}</span><span>${fmt.s1(m.contrib[k])}</span></div>`).join('') +
        (m.note ? `<div class="tt-note">Data note: ${esc(m.note_short)}</div>` : ''), (cx(i) + bw / 2) * wrap.clientWidth / W, y(up) * wrap.clientWidth / W));
      g.addEventListener('blur', () => tip.hide());
      g.addEventListener('click', () => onPick && onPick(i));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick && onPick(i); } });
      return g;
    });
    el('line', { class: 'zero', x1: M.l, x2: W - M.r, y1: y(0), y2: y(0) }, svg);
    return { select(i) { sel.setAttribute('x', cx(i) - band * 0.46); groups.forEach((g, k) => g.classList.toggle('is-selected', k === i)); } };
  }

  /* ---------------------------------------------------------------- table */
  function heatStyle(v) {
    const t = clamp(Math.abs(v) / 3.5, 0, 1);
    if (+Math.abs(v).toFixed(2) === 0) return '--hc:var(--div-0);--hp:0%';
    return `--hc:var(${v > 0 ? '--div-pos' : '--div-neg'});--hp:calc(var(--div-max) * ${t.toFixed(3)})`;
  }
  function renderTable(host, D) {
    const dims = D.dimensions;
    const rows = D.months.slice().reverse().map(m => {
      const i = D.months.indexOf(m);
      return `<tr data-i="${i}">
        <th scope="row" class="sticky-col"><a href="releases.html#${m.month}">${esc(m.label)}</a>${m.preliminary ? '<span class="tag">Preliminary</span>' : ''}</th>
        <td class="idx">${fmt.idx(m.ecci)}</td>
        <td class="chg">${fmt.s1(m.change)}</td>
        ${dims.map(k => `<td class="heat" style="${heatStyle(m.sub[k])}">${fmt.s2(m.sub[k])}</td>`).join('')}
      </tr>`;
    }).join('');
    const noted = D.months.filter(m => m.note);
    host.innerHTML = `
      <div class="table-scroll">
      <table class="data-table">
        <caption class="sr-only">Monthly ECCI-EC readings, newest first. The index uses 100 = average conditions in 2018–2019. Subindex readings are standard deviations from their 2015–2019 average.</caption>
        <thead><tr><th scope="col" class="sticky-col">Month</th><th scope="col">ECCI-EC</th><th scope="col">Change</th>${dims.map(k => `<th scope="col">${esc(D.dimension_names[k])}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div class="table-notes">
        <p>ECCI-EC: 100 = average conditions in 2018–2019; 10 points = one standard deviation of the index over 2015–2019; lower = worse conditions for young consumers. Dimension readings are standard deviations from their 2015–2019 average (0 = that average; negative = worse).</p>
        ${noted.map(m => `<p id="note-${m.month}">${esc(m.label)}: ${esc(m.note_short)}</p>`).join('')}
        ${D.months.filter(m => m.preliminary).map(m => `<p>${esc(m.label)} is preliminary. Inputs not yet released at publication are held at their latest published value.</p>`).join('')}
      </div>`;
    return {
      select(i) { $$('tbody tr', host).forEach(tr => tr.classList.toggle('is-selected', +tr.dataset.i === i)); },
    };
  }

  function colophon(D, m) {
    const max = 13;
    return `<table class="colophon">
      <caption><span class="mono-label bracket">What moved the index</span></caption>
      <thead><tr><th scope="col">Dimension</th><th scope="col">Contribution</th><th scope="col">Change from prior month</th><th scope="col" class="bar-cell"><span class="sr-only">Contribution bar</span></th></tr></thead>
      <tbody>${D.dimensions.map(k => {
        const v = m.contrib[k], w = Math.min(50, Math.abs(v) / max * 50);
        return `<tr><td class="dim-name"><span class="swatch" style="--c:var(--c-${k})"></span>${esc(D.dimension_names[k])}</td>
          <td>${fmt.s1(v)}</td><td>${fmt.s1(m.contrib_change[k])}</td>
          <td class="bar-cell" aria-hidden="true"><div class="mini-bar"><span style="--c:var(--c-${k});${v >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`}"></span></div></td></tr>`;
      }).join('')}</tbody>
    </table>
    <p class="colophon-note">Contributions in index points. The five add up to the index minus 100 (±0.1 from rounding).</p>`;
  }

  /* ==========================================================================
     HOME
     ========================================================================== */
  function initHome(D) {
    const months = D.months, N = months.length, latestI = N - 1;
    const stageScroll = $('#stage-scroll'), stage = $('#stage');
    const featured = [];
    const add = (i, tag) => { if (!featured.some(f => f.i === i)) featured.push({ i, tag }); };
    add(latestI, 'Latest release'); for (const k of [1, 2]) if (latestI - k >= 0) add(latestI - k, months[latestI - k].label);
    const nF = featured.length;

    let selected = featured[nF - 1].i, shown = latestI;
    let faceOpen = true;  // the selected shelf book swings out face-first once seated
    let geo = {};

    /* --- marquee: one line of months, the active one centered --- */
    const track = $('#mq');
    const mqItem = (m, k) => `<span class="mq-item" data-k="${k}"><span class="mq-val">${fmt.idx(m.ecci)}</span><span class="mq-sep"></span><span>${esc(m.label)}</span><sup>(${fmt.s1(m.change)}${m.preliminary ? ', preliminary' : ''})</sup></span>`;
    track.innerHTML = months.map(mqItem).join('');
    const mqEls = $$('.mq-item', track);
    let mqActive = -1, mqC = [], mqX = null;
    const mqS = { v: 0 };
    function measureMq() {                                    // upright and italic differ in width: reserve the wider, so nothing jumps
      mqEls.forEach(e => { e.style.width = ''; e.classList.remove('is-active'); });
      const a = mqEls.map(e => e.getBoundingClientRect().width); mqEls.forEach(e => e.classList.add('is-active'));
      const b = mqEls.map(e => e.getBoundingClientRect().width); mqEls.forEach((e, j) => { e.classList.remove('is-active'); e.style.width = Math.ceil(Math.max(a[j], b[j])) + 'px'; });
      mqC = mqEls.map(e => e.offsetLeft + e.offsetWidth / 2); mqActive = -1; mqX = null;
    }
    function setMarquee(i) {
      if (i === mqActive) return;
      if (mqEls[mqActive]) mqEls[mqActive].classList.remove('is-active');
      mqActive = i; mqEls[i].classList.add('is-active');
    }
    /** the line of titles follows the books themselves: pos is a fractional month */
    function moveMarquee(pos, shift, dt, pin = 0) {
      const a = clamp(Math.floor(pos), 0, N - 1), b = Math.min(a + 1, N - 1), x = (innerWidth - shift) / 2 + pin - lerp(mqC[a], mqC[b], clamp(pos - a, 0, 1));
      const was = mqX;
      mqX = mqX === null || reduced() ? x : smoothDamp(mqX, x, mqS, 0.07, dt);
      if (Math.abs(mqX - x) < 0.02) { mqX = x; mqS.v = 0; }
      if (mqX !== was) track.style.transform = `translate3d(${mqX.toFixed(2)}px,0,0)`;
    }

    /* --- panels + hero books --- */
    const panelsHost = $('#panels'), heroHost = $('#hero-books'), shelfFloor = $('#shelf-floor');
    const panels = featured.map((f, k) => {
      const m = months[f.i];
      const p = document.createElement('div');
      p.className = 'panel';
      const art = PAINTINGS[k % PAINTINGS.length];
      const img = new Image(); img.alt = ''; img.decoding = 'async'; img.draggable = false;
      img.sizes = '100vw'; 
      // a dropped connection must not leave an empty panel: retry, then fall back to the small file
      let tries = 0;
      img.ready = new Promise(done => {
        img.addEventListener('load', () => done());
        img.addEventListener('error', () => {
          if (++tries > 4) return done();
          setTimeout(() => { img.removeAttribute('srcset'); img.src = `${art.src}${tries > 2 ? '-sm' : ''}.jpg?r=${tries}`; }, 150 * tries);
        });
      });
      img.srcset = `${art.src}-sm.jpg 900w, ${art.src}.jpg 1686w`; img.src = `${art.src}.jpg`;
      img.style.objectPosition = art.pos;
      p.appendChild(img);
      const credit = document.createElement('div');
      credit.className = 'panel__credit';
      credit.innerHTML = `${esc(art.artist)} · ${esc(art.title)}, ${art.year} <i>· Art Institute of Chicago · Public domain</i>`;
      p.appendChild(credit);
      const cap = document.createElement('div');
      cap.className = 'panel__caption';
      const H = k === 0 ? 'h1' : 'p';
      cap.innerHTML = `<span class="mono-label bracket cap-tag">${esc(f.tag)}</span>
        <${H} class="headline">${esc(headline(m))} ${SCALE_SENTENCE}</${H}>
        <div class="released">${esc(relLine(D, m))}${f.i === latestI ? ` · Next release: ${esc(D.next_release)}` : ''}</div>
        <div class="scale-note">A monthly measure of conditions for Americans aged 16–29</div>
        <div class="scale-note">100 = 2018–19 average · 10 points = 1 SD (2015–19) · Lower = worse</div>`;
      p.appendChild(cap);
      if (k === 0) {
        const z = document.createElement('button');
        z.className = 'zoom-btn interactive'; z.type = 'button'; z.setAttribute('aria-label', 'Magnifier'); z.setAttribute('aria-pressed', 'false');
        z.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle class="mag-lens" cx="10.5" cy="10.5" r="6.5"/><path class="mag-handle" d="M15.5 15.5 21 21"/><path class="mag-cross" d="M10.5 7.5v6M7.5 10.5h6"/></svg>';
        z.addEventListener('click', () => lens(lensEl.hidden));
        p.appendChild(z);
      }
      panelsHost.appendChild(p);
      return { el: p, cap, img, credit };
    });
    // the zoom button lives in panel 0 but should follow whichever panel is up
    const shadowHost = document.createElement('div'); shadowHost.className = 'hero-shadows'; heroHost.before(shadowHost);   // shadows fall on the wall, behind the shelf's books
    const heroBooks = featured.map(f => {
      const m = months[f.i];
      const wrap = document.createElement('div');
      wrap.className = 'hero-book interactive';
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'button');
      wrap.setAttribute('aria-label', `Open the ${m.label} release: ECCI-EC ${fmt.idx(m.ecci)}${m.preliminary ? ', preliminary' : ''}`);
      const shadow = document.createElement('div'); shadow.className = 'hero-shadow'; shadow.innerHTML = '<canvas></canvas>';
      shadowHost.appendChild(shadow);
      heroHost.appendChild(wrap);
      const go = () => openDesk(f.i, 'details');
      let down = null;
      wrap.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
      wrap.addEventListener('click', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; go(); });
      wrap.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      return { wrap, shadow, i: f.i };
    });

    /* --- shelf --- */
    const shelf = $('#shelf'), row = $('#shelf-row');
    const depthOf = i => 0.12 + rng(i * 31 + 3)() * 0.055;
    const heightOf = i => 0.965 + rng(i * 17 + 11)() * 0.035;
    const slots = months.map((m, i) => {
      const s = document.createElement('div');
      s.className = 'slot';
      s.setAttribute('role', 'listitem');
      s.innerHTML = `<button class="slot-btn" type="button" aria-label="${esc(m.label)}: ${fmt.idx(m.ecci)}${m.preliminary ? ', preliminary' : ''}${m.note ? ', with a data note' : ''}. Select, then open this release." style="position:absolute;inset:0;z-index:4;background:none;border:0;padding:0;cursor:pointer;"></button>
        <div class="face-pills"><button class="pill pill--solid" type="button" data-details>+ Release details +</button><button class="pill pill--solid" type="button" data-open>+ Open book +</button></div>`;
      row.appendChild(s);
      const btn = $('.slot-btn', s);
      // the 3D book pokes out in front of the button, so listen on the whole slot
      s.addEventListener('click', e => {
        if (e.target.closest('.face-pills')) return;
        if (s.classList.contains('is-face')) openDesk(i, 'details'); else select(i);
      });
      s.addEventListener('mouseenter', () => { s._hover = 1; }); s.addEventListener('mouseleave', () => { s._hover = 0; });
      btn.addEventListener('focus', () => { if (!busy && btn.matches(':focus-visible') && i !== selected) select(i); });
      $('[data-open]', s).addEventListener('click', e => { e.stopPropagation(); openDesk(i, 'read'); });
      $('[data-details]', s).addEventListener('click', e => { e.stopPropagation(); openDesk(i, 'details'); });
      return s;
    });

    /* keyboard: arrows browse, Enter opens (Stripe's shelf contract) */
    shelf.setAttribute('aria-label', 'All monthly releases, shelved as books. Left and right arrows browse, Enter opens.');
    shelf.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? N - 1 : clamp(selected + (e.key === 'ArrowRight' ? 1 : -1), 0, N - 1);
      select(n);
      $('.slot-btn', slots[n]).focus({ preventScroll: true });
    });
    /* ======================================================================
       THE SHELF · one number drives everything. sx is where the shelf stands,
       in books (6.5 = halfway between two). Each book's place, width and turn
       are pure functions of it, so dragging, flicking, wheeling, clicking and
       arrow keys are the same motion and can interrupt one another.
       ====================================================================== */
    let REST = [], restKey = '', shelfPin = 0, sLead = selected, sx = selected, sGoal = selected, sTime = 0.17, drag = null, wheelAt = -1e4, shelfStill = false, shelfKey = '';
    const sS = { v: 0 }, sL = { v: 0 }, SOFT = 40, GAP = 22, FACE_K = 1.05;              // the face-out book stands nearer the viewer, so it needs a little more room
    const faceW = s => +s.dataset.w * FACE_K + 20;
    const smooth01 = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const pitch = () => (faceW(slots[selected]) + +slots[selected].dataset.d) / 2 + GAP;   // px of travel from one book to the next
    const band = v => v < 0 ? -0.45 * (1 - Math.exp(v * 1.6)) : v > N - 1 ? N - 1 + 0.45 * (1 - Math.exp((N - 1 - v) * 1.6)) : v;   // ends give, then hold
    function pickShelf(i) { if (i !== selected) { selected = i; shown = i; markFace(); queueDetail(); } }
    function markFace() {
      slots.forEach((s, i) => { const face = i === selected && faceOpen; s.classList.toggle('is-face', face); $('.slot-btn', s).setAttribute('aria-current', face ? 'true' : 'false'); });
    }
    function layoutShelf() { markFace(); shelfKey = ''; }
    function centerShelf(smooth) { sGoal = selected; sTime = 0.17; if (!smooth || reduced()) { sx = sLead = selected; sS.v = sL.v = 0; slots.forEach((s, j) => { s._n = j === selected ? 1 : 0; if (s._ns) s._ns.v = 0; }); shelfKey = ''; } }
    function moveShelf(dt, open, now) {
      if (drag && drag.moved) { sGoal = band(drag.from - (drag.cur - drag.x) / drag.unit); sTime = 0.028; pickShelf(clamp(Math.round(sGoal), 0, N - 1)); }
      else if (now - wheelAt < 110) { sTime = 0.045; pickShelf(clamp(Math.round(sGoal), 0, N - 1)); }
      else if (sGoal !== selected) { sGoal = selected; sTime = 0.15; }
      const held = drag && drag.moved || now - wheelAt < 110;
      sLead = reduced() ? sGoal : smoothDamp(sLead, sGoal, sL, held ? sTime : 0.085, dt);          // leaves from rest, and any gap takes the same time
      sx = reduced() ? sGoal : smoothDamp(sx, sLead, sS, held ? 0.015 : 0.085, dt);
      if (Math.abs(sGoal - sx) < 0.0004 && Math.abs(sS.v) < 0.01) { sx = sLead = sGoal; sS.v = sL.v = 0; }
      const still = Math.abs(sx - selected) < 0.02 && !(drag && drag.moved);
      if (still !== shelfStill) { shelfStill = still; shelf.classList.toggle('is-settling', !still); }
      let lifting = false;
      slots.forEach((s, j) => {
        const goal = s._hover && still && j !== selected ? 1 : 0, was = s._lift || 0;
        s._lift = reduced() ? goal : was + (goal - was) * (1 - Math.exp(-dt * (goal ? 5.5 : 2.8))); if (Math.abs(s._lift - goal) < 0.002) s._lift = goal;
        if (s._lift !== was) lifting = true;
      });
      const at = clamp(sx, 0, N - 1); let turning = false;
      slots.forEach((s, j) => {
        s._ns = s._ns || { v: 0 }; const goal = smooth01(1 - Math.abs(j - at)), was = s._n || 0;
        s._n = reduced() ? goal : smoothDamp(was, goal, s._ns, 0.075, dt); if (Math.abs(s._n - goal) < 0.0005 && Math.abs(s._ns.v) < 0.01) { s._n = goal; s._ns.v = 0; }
        if (s._n !== was) turning = true;
      });
      const key = `${sx.toFixed(5)}|${open.toFixed(4)}|${selected}|${mx.toFixed(3)}`;
      if (key === shelfKey && !lifting && !turning) return;
      shelfKey = key;
      const rOpen = easeInOutQuad(open);   // the row stands tight round the spine and is parted by the book as it turns
      const P = 2200, B = slots.map(s => ({ w: +s.dataset.w, d: +s.dataset.d })), o = slots.map(s => s._n * rOpen);
      const H = geo.vw / 2 - geo.pad - (geo.mobile ? 6 : 34), sp = u => u > 12 * SOFT ? u : SOFT * Math.log(1 + Math.exp(u / SOFT)), sg = u => 1 / (1 + Math.exp(-u / SOFT));
      const Hp = Math.min(H, faceW(slots[N - 3]) / 2 + 2 * GAP + B[N - 2].d + B[N - 1].d - 3.5 * SOFT);
      // the plain row: book widths side by side, the chosen one in the middle unless the shelf would run out; then it moves toward that edge
      const plain = (turn, at, wide) => {
        const a = Math.floor(at), b = Math.min(a + 1, N - 1), mid = at - a, full = [], c = []; let X = 0, x = 0;
        for (let j = 0; j < N; j++) { const f = faceW(slots[j]), w0 = lerp(B[j].d, f, turn[j]), w = lerp(B[j].d, f, turn[j] * wide); full[j] = X + w0 / 2; X += w0 + GAP; c[j] = x + w / 2; x += w + GAP; }
        const raw = lerp(full[a], full[b], mid), x1 = X - GAP - Hp, pin = x1 > Hp ? raw - (x1 - sp(x1 - (Hp + sp(raw - Hp)))) : 0, base = lerp(c[a], c[b], mid) - pin;
        return { pin, off: c.map(v => v - base) };
      };
      /* Spacing is settled by eye, not by plan. Perspective swells the chosen book and swings its neighbours' sides into view, more so toward the
         edges of a wide screen. So for each choice, measure where every outline really falls and slide the neighbours until the gaps match on both
         sides. That is done once per screen size; in motion the shelf glides between these settled rows in step with the books' own turning. */
      const size = `${geo.vw}|${geo.sh}|${geo.pad}|${geo.mobile}`;
      if (restKey !== size) {
        restKey = size;
        const edges = (X, j, f) => {                           // left and right outline on screen, px from the middle; f = face-out
          const { w, d } = B[j], hw = (f ? w : d) / 2, hd = (f ? d : w) / 2, z0 = f ? w * 0.75 - d / 2 : 0, cx = f ? X * (P - w * 0.75) / P : X, near = P / (P - z0 - hd), far = P / (P - z0 + hd);
          return [Math.min((cx - hw) * near, (cx - hw) * far), Math.max((cx + hw) * near, (cx + hw) * far)];
        };
        const room = geo.mobile ? 8 : 12;
        let Hr = H;
        const rest = (_, i, free) => {
          const { pin: pin0, off: from } = plain(slots.map((_, j) => +(j === i)), i, 1), off = from.map(v => v - pin0), E = []; let pin = 0;
          const settle = () => {
            for (let j = 0; j < N; j++) E[j] = edges(off[j] + pin, j, j === i);
            const l = i ? E[i][0] - E[i - 1][1] - room : 0, r = i < N - 1 ? E[i + 1][0] - E[i][1] - room : 0;
            for (let j = 0; j < N; j++) off[j] += j < i ? l * 0.92 : j > i ? -r * 0.92 : 0;
          };
          for (let n = 0; n < 8; n++) settle();
          if (free !== true && E[N - 1][1] - E[0][0] > 2 * Hr) {
            const u0 = E[0][0] + Hr, u1 = Hr - E[N - 1][1], t0 = E[0][0] - sp(u0), t1 = E[N - 1][1] + sp(u1); pin = (sp(u1) - sp(u0)) / 1.1;
            for (let n = 0; n < 12; n++) { settle(); pin += (sg(u0) * (t0 - E[0][0]) + sg(u1) * (t1 - E[N - 1][1])) / 1.1; }
          }
          settle();
          return { pin: pin - pin0, off: off.map((v, j) => v + pin - from[j]), E };
        };
        Hr = 1e-3; const third = rest(0, N - 3, true).E[N - 1][1]; Hr = Math.min(H, third - 3.5 * SOFT);
        REST = slots.map(rest);
      }
      const row = plain(slots.map(s => s._n), at, rOpen), off = row.off; shelfPin = row.pin;
      slots.forEach((s, i) => { if (s._n) { shelfPin += s._n * REST[i].pin; const k = s._n * rOpen; for (let j = 0; j < N; j++) off[j] += k * REST[i].off[j]; } });
      const drift = (sx - at) * pitch();
      slots.forEach((s, j) => {
        const d = B[j].d, z = 85 * s._lift * (1 - o[j]), off_ = off[j] - drift + mx * 8 * (1 - o[j]), at_ = off_ * (1 - 0.5 * z / P), left = geo.vw / 2 + at_ - d / 2;
        s.style.transform = `translate3d(${left.toFixed(2)}px,0,${z.toFixed(2)}px)`;
        s._x = geo.vw / 2 + at_; s._z = z; s._dx = 0;
        if (PHONE) { const out = left + d < -geo.vw * 0.5 || left > geo.vw * 1.5; if (s._out !== out) { s._out = out; s.style.visibility = out ? 'hidden' : ''; } }   // off-screen books cost memory too
        if (s._o === o[j] && !o[j] && open >= 1) return;
        s._o = o[j];
        // while landing, the lone book's spine faces the eye rather than the wall: neither side shows, so it narrows once and then only widens
        const yaw = s._yaw = (90 - (open < 1 && j === selected ? Math.atan2(off_, P) * 180 / Math.PI : 0)) * (1 - o[j]);
        const zf = +s.dataset.w * 0.75 * o[j], dx = off_ * (P - zf) / P - off_;   // the cover's middle lands where the layout says, in spite of perspective
        s._dx = dx; s._z += (+s.dataset.w * 0.75 - d / 2) * o[j];
        const bk = $('.book', s); if (!bk) return;
        bk.style.transform = `translate3d(${dx.toFixed(2)}px,0,${((+s.dataset.w * 0.75 - d / 2) * o[j]).toFixed(2)}px) rotateY(${yaw.toFixed(3)}deg)`;
        (s._pills || (s._pills = $('.face-pills', s))).style.transform = `translate(-50%,-50%) translate3d(${dx.toFixed(2)}px,0,${(+s.dataset.w * 0.75 + 12).toFixed(1)}px)`;
        lightBook(bk, 0, yaw, 0);
      });
    }
    /* one shadow for the whole shelf: every book is a box, its outline is thrown on the wall behind, and the outlines are filled together */
    const wall = document.createElement('canvas'), wctx = wall.getContext('2d'); wall.className = 'shelf__wall'; wall.setAttribute('aria-hidden', 'true'); shelf.prepend(wall);
    let wallKey = '', rowY = 0;
    function drawWall() {
      const K = 0.5, W = Math.round(geo.vw * K), H0 = geo.shelfH, H = Math.round(H0 * K), BACK = 260, P = 2200, k = P / (P + BACK);
      const lx = 0.223 - 0.058 * mx, ly = 0.304 - 0.062 * my, foot = H0 - geo.foot, ex = geo.vw / 2, ey = foot - geo.sh / 2;
      const key = [lx.toFixed(4), ly.toFixed(4), W, H, rowY.toFixed(1), ...slots.map(s => `${(s._x + s._dx).toFixed(1)},${s._z.toFixed(1)},${(s._o || 0).toFixed(3)},${s._rise || 0},${s._away ? 0 : (s._sh ?? 1).toFixed(2)}`)].join('|');
      if (key === wallKey) return; wallKey = key;
      if (wall.width !== W || wall.height !== H) { wall.width = W; wall.height = H; }
      wctx.setTransform(1, 0, 0, 1, 0, 0); wctx.clearRect(0, 0, W, H); wctx.fillStyle = wctx.shadowColor = "#0a0b0a"; const all = new Path2D();
      /* the canvas blurs it (shapes drawn off to the left, their blurred shadow lands in place): a CSS blur here made Safari lag */
      const off = W + 64; wctx.shadowBlur = 4.5 * 2 * K; wctx.shadowOffsetX = off; wctx.shadowOffsetY = 0; wctx.setTransform(1, 0, 0, 1, -off, 0);
      slots.forEach(s => {
        const a = s._away ? 0 : s._sh ?? 1; if (a < 0.004) return;
        const t = (s._yaw ?? 90) * Math.PI / 180, c = Math.cos(t), n = Math.sin(t), w = s.dataset.w / 2, h = s.dataset.h / 2, d = s.dataset.d / 2, X = s._x + s._dx, Y = foot - h + (s._rise || 0) + rowY, pts = [];
        for (const x of [-w, w]) for (const z of [-d, d]) { const zz = s._z - x * n + z * c + BACK, xx = ex + (X + x * c + z * n + lx * zz - ex) * k; for (const y of [-h, h]) pts.push([xx * K, (ey + (Y + y + ly * zz - ey) * k) * K]); }
        if (Math.max(...pts.map(q => q[0])) < -20 || Math.min(...pts.map(q => q[0])) > W + 20 || Math.min(...pts.map(q => q[1])) > H + 20) return;
        const path = a < 0.996 ? new Path2D() : all; hull(pts).forEach((q, i) => i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])); path.closePath();
        if (path !== all) { wctx.globalAlpha = a; wctx.fill(path); wctx.globalAlpha = 1; }
      });
      wctx.fill(all);
    }
    shelf.addEventListener('pointerdown', e => {
      if (e.button !== 0 || busy || e.target.closest('.face-pills')) return;
      drag = { x: e.clientX, cur: e.clientX, y: e.clientY, from: sx, unit: pitch(), moved: false, id: e.pointerId, hist: [] };
    });
    addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.cur = e.clientX;
      if (!drag.moved && Math.abs(e.clientX - drag.x) > 5) { drag.moved = true; drag.x = e.clientX; drag.from = sx; shelf.classList.add('is-dragging'); }
      const t = performance.now(); drag.hist.push([t, e.clientX]); while (drag.hist.length > 2 && t - drag.hist[0][0] > 90) drag.hist.shift();
    });
    const dragEnd = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; shelf.classList.remove('is-dragging');
      if (!d.moved) return;
      const h = d.hist[0], t = performance.now(), v = h && t - h[0] > 8 && t - d.hist.at(-1)[0] < 60 ? (d.cur - h[1]) / (t - h[0]) * 1000 / d.unit : 0;   // books per second as it left the hand
      const to = clamp(Math.round(clamp(sGoal, 0, N - 1) - v * 0.22), 0, N - 1);
      pickShelf(to); sGoal = to; sTime = 0.17;
      const kill = ev => { ev.stopPropagation(); ev.preventDefault(); }; shelf.addEventListener('click', kill, { capture: true, once: true }); setTimeout(() => shelf.removeEventListener('click', kill, true), 0);
    };
    addEventListener('pointerup', dragEnd); addEventListener('pointercancel', dragEnd);

    function buildBooks() {
      // hero
      heroBooks.forEach(h => {
        h.wrap.innerHTML = '';
        h.d0 = Math.round(geo.bh * 0.115); h.dSlot = geo.bh * depthOf(h.i) / heightOf(h.i);
        h.wrap.appendChild(makeBook(months, h.i, { w: geo.bw, h: geo.bh, d: h.d0 }));
        h.wrap.firstElementChild.classList.add('is-moving');
        h.wrap.style.setProperty('--bw', geo.bw + 'px');
        h.wrap.style.setProperty('--bh', geo.bh + 'px');
        
      });
      // shelf
      slots.forEach((s, i) => {
        const old = $('.book', s); if (old) old.remove();
        const h = Math.round(geo.sh * heightOf(i)), w = Math.round(h * 0.68), d = Math.round(geo.sh * depthOf(i));
        s.style.setProperty('--sh', h + 'px');
        s.style.setProperty('--bw', w + 'px');
        s.dataset.w = w; s.dataset.d = d; s._o = -1; s.style.setProperty('--slot-w', d + 'px');
        s.dataset.h = h; s.insertBefore(makeBook(months, i, { w, h, d }, PHONE ? { lite: true } : {}), s.children[0]);   // phones: no inside faces on the shelf
      });
      layoutShelf();
      $('#panels').style.setProperty('--pH', geo.pH + 'px');
    }

    /* --- geometry --- */
    const BOOK_K = 0.91;
    function measure() {
      const vw = innerWidth, vh = innerHeight;
      const css = getComputedStyle(document.documentElement);
      const headerH = parseFloat(css.getPropertyValue('--header-h')) || 76;
      const mqH = parseFloat(getComputedStyle(stage).getPropertyValue('--mq-h')) || 84;
      const barH = 22;
      const pTop = headerH + mqH, pBot = vh - barH - 2, pH = pBot - pTop;
      const mobile = vw < 720;
      // the tilted book's outline fills ~90% of the painting's height, fully inside it
      let bh = mobile ? pH * 0.6 : pH * BOOK_K;
      let bw = bh * 0.68;
      if (bw > vw * (mobile ? 0.6 : 0.36)) { bw = vw * (mobile ? 0.6 : 0.36); bh = bw / 0.68; }
      // Stripe's shelf fills the stage: the seated book stays nearly hero-sized
      const sh = mobile ? Math.min(pH * 0.62, 380) : pH * 0.726;
      geo = { vw, vh, headerH, pad: parseFloat(css.getPropertyValue('--pad')) || 16, mqH, pTop, pH, mobile, bw: Math.round(bw), bh: Math.round(bh), bd: Math.round(bh * 0.1),
        cy: mobile ? pTop + pH * 0.62 : pTop + pH * 0.49, sh: Math.round(sh) };
      geo0 = geo; geo.foot = Math.round(mobile ? pH * 0.2 : pH * 0.205); geo.shelfH = shelf.offsetHeight;
      stage.style.setProperty('--shelf-h', geo.sh + 'px');
      stage.style.setProperty('--shelf-foot', Math.round(mobile ? pH * 0.2 : pH * 0.205) + 'px');
      if (mobile) stage.style.removeProperty('--cap-w');
      else stage.style.setProperty('--cap-w', Math.max(190, Math.round(vw / 2 - bh * 0.43 - 66)) + 'px');
      stageScroll.style.height = `${(nF + 1.7) * vh}px`;
    }

    /* --- scroll state --- */
    let P = 0, p = 0, mx = 0, my = 0, tmx = 0, tmy = 0;
    const stageTop = () => stageScroll.getBoundingClientRect().top + scrollY;
    const shelfScrollY = () => stageTop() + nF * innerHeight + innerHeight * 0.3;
    window.__stageLabel = () => {
      const r = stageScroll.getBoundingClientRect();
      if (r.bottom < innerHeight * 0.5) return null;
      const pe = easedP(p);
      if (pe < nF - 1 + 0.36) return featured[clamp(Math.round(pe), 0, nF - 1)].tag;
      return `Full archive · ${N} releases`;
    };
    /* the painting slides over the whole step (fitted to measured gap positions) */
    const stepEase = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    function easedP(v) {
      if (v >= nF - 1) return Math.min(v, nF);
      const i = Math.floor(v), f = v - i;
      return i + stepEase(clamp((f - 0.025) / 1.02, 0, 1));
    }

    addEventListener('mousemove', e => { tmx = e.clientX / innerWidth * 2 - 1; tmy = e.clientY / innerHeight * 2 - 1; }, { passive: true });

    /* --- motion: autoplay, shelf seat snap, intro (timings measured on stripe.press) --- */
    const AUTO_HOLD = 3000, AUTO_GLIDE = 1200, INTRO_MS = 1400; let hands = false;   // hands: the visitor has taken over, so it never moves by itself again
    let lastInput = performance.now(), auto = null, introT0 = 0, lastScrollEvt = 0, lastY = -1, lastP = -1, lastT = 0;
    const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const easeGlide = t => -(Math.cos(Math.PI * t) - 1) / 2;
    const userInput = () => { lastInput = performance.now(); auto = null; hands = true; };
    ['wheel', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, userInput, { passive: true }));
    addEventListener('pointerdown', userInput, { passive: true });   // a press stops a glide right where it is
    addEventListener('scroll', () => { lastScrollEvt = performance.now(); if (!auto) lastInput = lastScrollEvt; }, { passive: true });
    function glide(to, dur, ease) {
      document.documentElement.style.scrollBehavior = 'auto';
      if (reduced()) { scrollTo(0, to); return; }   // reduced motion: jump, don't glide
      auto = { from: scrollY, to, t0: performance.now(), dur, ease: ease || easeGlide };
    }
    const pSpring = { v: 0 }, easeSettle = t => { const a = 1 - t; return 1 - a * a * a * (1 + 3 * t); };   // starts and ends at rest, quick to answer
    let lastSb = -1, lastOpen = -1; const rowA = { s: 1, v: 0, t: 0, peak: 0, up: false, face: false, fresh: false };   // s: 1 = below the screen, 0 = standing; t: the book turning to its cover

    function frame(now) {
      now = now || performance.now();
      const dt = clamp((now - (lastT || now)) / 1000, 0.001, 0.05); lastT = now;
      if (auto) {
        const t = clamp((now - auto.t0) / auto.dur, 0, 1);
        scrollTo(0, auto.from + (auto.to - auto.from) * auto.ease(t));
        if (t >= 1) { auto = null; lastInput = now; }
      }
      const top0 = stageTop();
      P = clamp((scrollY - top0) / innerHeight, 0, nF + 0.7);
      // follow the scroll with a critically damped spring (Stripe: smooth time 0.09 s × 0.7)
      // however hard the flick, the painting closing and the book turning take at least a third of a second
      const into = P < nF + 1.2 && Math.max(p, P) > nF - 1 && Math.min(p, P) < nF ? 1 : 0, was = p;   // also when the flick carries on past the shelf
      p = reduced() ? P : smoothDamp(p, P, pSpring, into && p > nF - 1.1 ? 0.1 : 0.063, dt);
      if (into && !reduced()) {
        const g = was - (nF - 1), slow = smooth01((g + 0.02) / 0.1) * (1 - smooth01((g - 0.62) / 0.2)), cap = lerp(2.4 + Math.max(0, -g) * 9, 1.15, slow);
        if (Math.abs(p - was) > cap * dt) { const v = Math.sign(p - was) * cap; p = was + v * dt; pSpring.v = v; }
      }
      if (Math.abs(P - p) < 0.0004) { p = P; pSpring.v = 0; }
      mx += (tmx - mx) * (1 - Math.exp(-dt * 6)); my += (tmy - my) * (1 - Math.exp(-dt * 6)); lamp.x = mx; lamp.y = my;
      const q = reduced() ? Math.round(Math.min(P, nF)) : easedP(p);
      const f = clamp(p - (nF - 1), 0, 1.7);                 // progress through the landing step
      const zoom = 1; lensFrame(q, dt);
      const gap = 16, travel = geo.pH + gap;
      const past = stageScroll.getBoundingClientRect().bottom < innerHeight - 1;
      stage.classList.toggle('is-past', past);
      const intro = reduced() ? 1 : (introT0 ? clamp((now - introT0) / INTRO_MS, 0, 1) : 0);

      // autoplay: while nobody has touched the page it moves on by itself, as far as the shelf (mouse movement alone doesn't stop it, as on Stripe)
      const atStop = Math.abs(P - Math.round(P)) < 0.04 && Math.abs(P - p) < 0.01;
      const canAuto = !hands && !past && atStop && Math.round(P) < nF && scrollY >= top0 - 2 && !auto && !busy && lensEl.hidden && intro >= 1 && !reduced() && document.visibilityState === 'visible' && !$('.library.on');
      if (canAuto && now - lastInput > AUTO_HOLD) glide(top0 + (Math.round(P) + 1) * innerHeight, Math.round(P) === nF - 1 ? 1900 : AUTO_GLIDE);   // the last one, into the shelf, takes longer
      // --- the landing step: panel folds to a strip, book turns to its spine and seats, shelf assembles
      const fold = clamp((p - (nF - 1) - 0.004) / 0.43, 0, 1);   // a blind closing at constant speed
      const lastHB = heroBooks[nF - 1];
      // leaving the shelf, whatever is selected stays put and sinks with the rest; the choice resets once it is out of sight
      const L = lastHB.i;
      if (selected !== L && !busy && !past && p < nF - 1 + 0.07) { selected = shown = L; layoutShelf(); centerShelf(false); }
      const landing = !reduced();
      /* Going in runs on a clock, going out on the scroll (measured on Stripe, frame by frame). Once the painting has closed, the row springs up by
         itself, and when it stands the book turns to show its cover. Scrolling back, the row sinks with the scroll while the book keeps its cover
         to the viewer and leans straight back into the painting; it does not go through its spine again. */
      if (!landing) { const on = f >= 0.385; rowA.up = rowA.face = on; rowA.s = on ? 0 : 1; rowA.t = on ? 1 : 0; rowA.peak = 1; }   // reduced motion: the shelf is simply there or not (it used to stand over the paintings too)
      else {
        if (lastOpen < 0 && f > 0.5) { rowA.up = rowA.face = true; rowA.s = 0; rowA.t = 1; rowA.peak = f; }   // opened on the shelf: no entrance
        if (f >= 0.385 && !rowA.up) { rowA.up = true; rowA.fresh = true; rowA.peak = f; }
        else if (f <= 0.35 && rowA.up) { rowA.up = false; rowA.s = 1; rowA.v = 0; }
        if (rowA.up) {
          rowA.peak = clamp(Math.max(rowA.peak, f), 0.385, 0.72);
          const goal = Math.pow(clamp((rowA.peak - f) / (rowA.peak - 0.35), 0, 1), 2);
          if (rowA.fresh && rowA.s < 0.01) rowA.fresh = false;
          rowA.s = smoothDamp(rowA.s, goal, rowA, rowA.fresh ? 0.2 : 0.03, dt); if (Math.abs(rowA.s - goal) < 0.0004) rowA.s = goal;
          if (rowA.s < 0.035) rowA.face = true;
        }
        if (f < 0.012) { rowA.face = false; rowA.t = 0; }                                                 // back in the painting: ready to go in again
        if (rowA.face) rowA.t = Math.min(1, rowA.t + dt / 0.42);
      }
      const ready = rowA.up && rowA.s < 0.02 && rowA.t >= 1;
      // book: its pose in the painting -> its slot, as a spine going in, cover first going out
      const seat = rowA.face && selected === L ? clamp((f - 0.012) / 0.4, 0, 1) : clamp((f - 0.09) / 0.3, 0, 1);
      const open = landing && selected === L ? rowA.t : 1;
      if (ready !== faceOpen) { faceOpen = ready; markFace(); }
      if (open < 1 && lastOpen >= 1 && Math.abs(sx - selected) < 0.02) centerShelf(false);
      if (p > nF - 2.2) moveShelf(dt, open, now);
      lastOpen = open;

      if (!(past && lastY === scrollY && lastP === p)) {
        panels.forEach((pn, k) => {
          // the paintings stay put and their windows move: one closes upward from below while the next opens from the bottom edge
          const last = k === nF - 1, off = last && q > k ? 0 : (k - q) * travel, top = Math.max(0, off), cut = last && p > nF - 1 ? geo.pH * fold : Math.max(0, -off);
          const vis = top < geo.pH - 0.5 && cut < geo.pH - 0.5;
          pn.el.style.visibility = vis ? 'visible' : 'hidden';
          if (!vis) return;
          pn.el.style.clipPath = top > 0.05 || cut > 0.05 ? `inset(${top.toFixed(2)}px 0 ${cut.toFixed(2)}px 0 round var(--radius-panel))` : '';
          const near = clamp(1 - Math.abs(k - q), 0, 1);
          pn.img.style.transform = `translate3d(${(-mx * 10 * near).toFixed(2)}px,${(-my * 6 * near + (top - cut) * 0.22).toFixed(2)}px,0) scale(${(zoom > 1 ? 1.05 : 1).toFixed(3)})`;
          const capOp = clamp(1 - cut / geo.pH * 3, 0, 1);
          pn.cap.style.opacity = (capOp * clamp(intro * 1.5 - 0.3, 0, 1)).toFixed(3);
          pn.credit.style.opacity = (capOp * 0.72 * clamp(intro * 1.5 - 0.3, 0, 1)).toFixed(3);
        });
      }
      const zb = $('.zoom-btn', stage);
      if (zb) { const cur = clamp(Math.round(q), 0, nF - 1); if (zb.parentNode !== panels[cur].el) panels[cur].el.appendChild(zb); zb.style.opacity = f > 0.15 ? '0' : '1'; }

      // where the last hero book seats: its own slot, spine out
      let target = null;
      const sb = landing ? $('.book', slots[L]) : null;
      if (landing && seat > 0 && sb) {
        const r = sb.parentNode.getBoundingClientRect(), hr = heroHost.getBoundingClientRect();
        const sh = +slots[L].style.getPropertyValue('--sh').replace('px', '') || geo.sh;
        target = { cx: r.left + r.width / 2 - hr.left + (slots[L]._dx || 0), z: (slots[L].dataset.w * 0.75 - slots[L].dataset.d / 2) * (slots[L]._o || 0), yaw: slots[L]._yaw ?? 90, cy: r.bottom - sh / 2 - hr.top - (slots[L]._rise || 0), k: sh / geo.bh };
      }
      slots.forEach(sl => { sl._away = !!sb && sl === slots[L] && seat < 1; });
      if (sb) sb.style.visibility = (seat >= 1) ? 'visible' : 'hidden';
      if (sb ? L !== lastSb : lastSb !== -1) slots.forEach((sl, j) => { if (sb && j === L) return; const b = $('.book', sl); if (b && b.style.visibility) b.style.visibility = ''; });
      lastSb = sb ? L : -1;

      if (!(past && lastY === scrollY && lastP === p)) heroBooks.forEach((hb, k) => {
        let d = q - k, dr = (reduced() ? q : p) - k;             // position rides the painting; the turn follows raw scroll
        if (k === 0 && intro < 1) { const o = 1 - easeInOutQuad(intro); d -= o; dr -= o; }   // the first book arrives from below (INTRO_SCROLL_OFFSET_START = -1)
        if (k === nF - 1 && landing && d > 0) d = dr = 0;        // the last painting does not slide away, so its book waits in place until it turns
        const isLanding = k === nF - 1 && landing && seat > 0;
        const vis = isLanding ? seat < 1 : Math.abs(d) < 1.25;
        hb.wrap.style.visibility = vis ? 'visible' : 'hidden';
        const shOp = isLanding ? 1 : clamp(1.15 - Math.abs(d) * 1.9, 0, 1);
        hb.shadow.style.visibility = vis && shOp > 0.01 ? 'visible' : 'hidden'; hb.shadow.style.opacity = shOp.toFixed(3);
        hb.wrap.style.pointerEvents = Math.abs(d) < 0.3 && !isLanding ? 'auto' : 'none';
        hb.wrap.tabIndex = Math.abs(d) < 0.3 ? 0 : -1;
        if (!vis) return;
        const W = heroHost.clientWidth;
        const focusW = reduced() ? 0 : clamp(1 - Math.abs(d) * 2, 0, 1) * (1 - seat);
        // position rides with the painting; a slight drift to the right as it travels
        let tx = Math.abs(d) * 0.05 * geo.vw;
        let ty = geo.cy - geo.bh / 2 - d * travel;
        let sc = zoom, tz = 0;
        // orientation: slerp rest -> sideways (Stripe's windows), then mouse follow on top
        let Q = qSlerp(POSE_REST, dr > 0 ? POSE_EXIT : POSE_ENTER, rotationWeight(dr));
        if (isLanding) {
          Q = qSlerp(POSE_REST, target ? qAxis(0, 1, 0, target.yaw) : POSE_SPINE, smooth01(seat));
          if (target) {
            const e = smooth01(seat);
            tx = lerp(0, target.cx - W / 2, e);
            ty = lerp(geo.cy - geo.bh / 2, target.cy - geo.bh / 2, e);
            sc = lerp(zoom, target.k, e); tz = target.z * e;
          }
          // thicken into its shelf proportions as it seats
          const bk0 = hb.wrap.firstElementChild; if (bk0) bk0.style.setProperty('--bd', lerp(hb.d0, hb.dSlot, easeInOutQuad(seat)).toFixed(1) + 'px');
        } else if (k === nF - 1 && hb.wrap.firstElementChild && hb.wrap.firstElementChild.style.getPropertyValue('--bd') !== hb.d0 + 'px') {
          hb.wrap.firstElementChild.style.setProperty('--bd', hb.d0 + 'px');
        }
        const Mpose = qToCss(Q);
        const myaw = mx * 15 * focusW, mpitch = -my * 7 * focusW;
        const M = m3mul(m3rotY(myaw), m3mul(m3rotX(mpitch), Mpose));
        hb.wrap.style.transform = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,${tz.toFixed(2)}px) ${m3css(M)} scale3d(${sc.toFixed(5)},${sc.toFixed(5)},${sc.toFixed(5)})`;
        hb.wrap.style.opacity = '';
        const bk = hb.wrap.firstElementChild; if (bk) lightBookM(bk, M);
        if (k === nF - 1) hb.shadow.firstElementChild._blur = +(isLanding ? lerp(9, 4.5, smooth01(seat)) : 9).toFixed(2);   // sharpens as it nears the wall
        hb.M = M; castShadow(hb.shadow.firstElementChild, M, W / 2 + tx, ty + geo.bh / 2, sc, parseFloat(bk.style.getPropertyValue('--bd')) || hb.d0, 0, isLanding && target ? { z: tz, ex: W / 2, ey: target.cy, e: smooth01(seat) } : null);
      });

      if (!(past && lastY === scrollY && lastP === p)) {
        // the shelf assembles: spines rise one after another, nearest the seated book first
        shelf.style.transform = '';
        const asm = 1 - rowA.s;
        slots.forEach((sl, j) => {
          const n = Math.min(Math.abs(j - L) - 1, 9), y = j === L && landing ? 0 : rowA.s * (1 + (rowA.fresh || !rowA.up ? 2.4 : 0.35) * (1 - Math.exp(-n / 2.2))) * (geo.sh + geo.foot + 60);   // farther books have farther to come
          sl._rise = +y.toFixed(1);
          sl.style.translate = y > 0.05 ? `0 ${sl._rise}px` : '';
        });
        shelf.style.opacity = '';
        shelf.style.pointerEvents = ready ? 'auto' : 'none';
        shelf.style.visibility = p > nF - (PHONE ? 1.3 : 2.2) && (landing || rowA.up) ? 'visible' : 'hidden';   // painted one step early, parked below the fold (reduced motion: only once it is there)
        if (shelf.inert === ready) shelf.inert = !ready;
        shelfFloor.style.opacity = asm.toFixed(3);
        if (ready) { const fb = $('.book', slots[selected]); if (fb) lightBook(fb, -my * 4, mx * 10, 0); }
      }

      if (p > nF - 1 && !past) drawWall();
      const activeI = q < nF - 1 + 0.36 ? featured[clamp(Math.round(q), 0, nF - 1)].i : selected;
      setMarquee(activeI);
      const qh = clamp(q, 0, nF - 1), k0 = Math.floor(qh), onS = q > nF - 1 + 0.3;
      moveMarquee(onS ? clamp(sx, 0, N - 1) : lerp(featured[k0].i, featured[Math.min(k0 + 1, nF - 1)].i, qh - k0), dk.on && !geo.mobile ? deskColW() * dk.t : 0, dt, onS && !geo.mobile ? shelfPin * (1 - (dk.on ? dk.r : 0)) : 0);
      setBar(activeI);
      stage.classList.toggle('on-shelf', p > nF - 0.5);
      if (p > nF - 0.5 && !busy && !auto && shown !== selected && stageScroll.getBoundingClientRect().bottom > innerHeight * 0.9) shown = selected;
      if (lastY !== scrollY || Math.abs(p - lastP) > 1e-4) { updateSectionLabel(); updateFills(); }
      lastY = scrollY; lastP = p;
      requestAnimationFrame(frame);
    }

    /* --- bottom bar --- */
    const bar = $('#bottom-bar'), barNow = $('#bar-now'), barOpen = $('#bar-open'), barView = $('#bar-view');
    let barI = -1, tintT = 0;
    function setBar(i) {
      const footTop = $('.site-footer').getBoundingClientRect().top, fd = $('#findings'), fdTop = fd ? fd.getBoundingClientRect().top : Infinity;
      // the bar names the book in front of you, so it leaves once the books do (else it reads as the latest figure while you read Findings)
      const off = footTop < innerHeight - 10 || fdTop < innerHeight * 0.6;
      if (bar.classList.contains('is-hidden') !== off) { bar.classList.toggle('is-hidden', off); bar.inert = off; }   // hidden off-screen, so keep it out of the Tab order
      if (i === barI) return;
      // on the shelf the colour waits for the book to get there, then goes straight to it; the ones passed on the way are skipped
      clearTimeout(tintT);
      const wear = () => { wearTint(i); if (dk.on && document.documentElement.dataset.theme === 'noon') dk.base = { bg: worn.bg, ink: worn.ink }; };
      if (barI >= 0 && !dk.on && p > nF - 0.5) tintT = setTimeout(wear, 320); else wear();
      barI = i;
      const m = months[i];
      barNow.innerHTML = `<span class="tick" aria-hidden="true">[▸]</span><span>${esc(geo.mobile ? shortLabel(m.month) : m.label)}</span><span class="val">· ${fmt.idx(m.ecci)}${m.preliminary ? (geo.mobile ? ' P' : ' · Preliminary') : ''}</span>`;
      barView.href = `releases.html#${m.month}`;
      barOpen.setAttribute('aria-label', `Open the ${m.label} release`);
      $('.tw', barOpen).textContent = `\u00a0· ${shortLabel(m.month)}`;
      if (menu) menu.querySelectorAll('[data-mi]').forEach(r => r.classList.toggle('is-current', +r.dataset.mi === i));
    }
    /* library: hover (or press) the bar title for every release */
    const menu = document.createElement('div');
    menu.className = 'library'; menu.id = 'library'; menu.hidden = true;
    menu.innerHTML = `<div class="library__col"><div class="library__head">Library · ${N} releases</div><ul>${months.slice().reverse().map(m => {
      const i = months.indexOf(m);
      return `<li><button type="button" data-mi="${i}"><span class="tick" aria-hidden="true">[▸]</span><span class="t">${esc(m.label)}</span><span class="v">${fmt.idx(m.ecci)}${m.preliminary ? ' P' : ''}</span></button></li>`; }).join('')}</ul><p class="library__fine">P = preliminary</p></div>`;
    $$('li', menu).forEach((li, k) => li.style.setProperty('--r', k % 20));
    bar.appendChild(menu);
    const nowBtn = document.createElement('button');
    nowBtn.type = 'button'; nowBtn.className = 'bar-now-btn'; nowBtn.setAttribute('aria-expanded', 'false'); nowBtn.setAttribute('aria-controls', 'library');
    barNow.parentNode.insertBefore(nowBtn, barNow); nowBtn.appendChild(barNow);
    let menuT;
    let hoverT = -1e4;
    const showMenu = on => {
      clearTimeout(menuT);
      if (on) { menu.hidden = false; requestAnimationFrame(() => menu.classList.add('on')); }
      else { menu.classList.remove('on'); menuT = setTimeout(() => { menu.hidden = true; }, 300); }
      nowBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    const hoverable = matchMedia('(hover: hover)').matches;
    if (hoverable) {
      nowBtn.addEventListener('mouseenter', () => { if (nowBtn.getAttribute('aria-expanded') !== 'true') hoverT = performance.now(); showMenu(true); });
      bar.addEventListener('mouseleave', () => { menuT = setTimeout(() => showMenu(false), 180); });
      menu.addEventListener('mouseenter', () => clearTimeout(menuT));
    }
    nowBtn.addEventListener('click', () => showMenu(performance.now() - hoverT < 700 || nowBtn.getAttribute('aria-expanded') !== 'true'));   // hover already opened it: that click must not shut it
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-mi]');
      if (b) { showMenu(false); const i = +b.dataset.mi, go = () => goMonth(i, () => openDesk(i, 'details')); if (dk.on) closeDesk(go); else go(); return; }
      if (e.target.closest('a')) showMenu(false);
    });
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && nowBtn.getAttribute('aria-expanded') === 'true') { showMenu(false); nowBtn.focus(); e.stopImmediatePropagation(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(document.activeElement.tagName)) return;
    }, true);

    barOpen.addEventListener('click', () => { if (dk.on && dk.mode === 'read') closeDesk(); else openDesk(dk.on ? dk.i : barI, 'read'); });
    barView.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); if (dk.on && dk.mode === 'details') closeDesk(); else openDesk(dk.on ? dk.i : barI, 'details');
    });

    function select(i) {
      if (i === selected && i === shown) return;
      selected = i; shown = i;
      layoutShelf();
      centerShelf(true);
      queueDetail();
    }
    let detailT = 0;
    const queueDetail = () => { clearTimeout(detailT); detailT = setTimeout(() => setHash(shown), 600); };
    const setHash = i => {
      try { history.replaceState(null, '', `#release-${months[i].month}`); } catch (e) { /* file:// */ }
    }

    /* --- the open-book transition --- */
    let busy = false;
    function goTo(y, after) {
      const c = $('#curtain');
      if (reduced()) { scrollTo(0, y); after && after(); return; }
      c.classList.add('on');
      setTimeout(() => {
        document.documentElement.style.scrollBehavior = 'auto';
        scrollTo(0, y);
        P = p = clamp((y - stageTop()) / innerHeight, 0, nF + 0.7);
        requestAnimationFrame(() => { c.classList.remove('on'); after && after(); });
      }, 400);
    }
    /* ======================================================================
       THE DESK · details and reading, in place. The stage's book is lifted
       onto its own layer: r = scene revealed (0 = still on the shelf),
       t = stage squeezed beside the text, o = book opened flat.
       ====================================================================== */
    const deskEl = document.createElement('div');
    deskEl.className = 'desk'; deskEl.hidden = true;
    deskEl.innerHTML = `<div class="desk__panel"><img alt="" draggable="false"><div class="panel desk__cap" aria-hidden="true"></div></div>
      <div class="desk__books hero-books"><div class="hero-shadow"><canvas></canvas></div><div class="hero-book"></div></div><canvas class="desk__paper" aria-hidden="true"></canvas>
      <div class="desk__pager"><button type="button" data-pg="-1" aria-label="Previous pages">[ ← ]</button><span class="desk__count"></span><button type="button" data-pg="1" aria-label="Next pages">[ → ]</button><button type="button" data-shut aria-label="Close book">[ X ]</button></div>
      <div class="sr-only desk__sr" aria-live="polite"></div>
      <aside class="desk__col" role="dialog" aria-modal="false" tabindex="-1"></aside>`;
    document.body.appendChild(deskEl);
    const tintEl = document.createElement('div'); tintEl.className = 'desk__tint'; tintEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(tintEl);
    const dk = { on: false, r: 0, t: 0, o: 0, page: 0, mode: '', tw: null };
    const dPanel = $('.desk__panel', deskEl), dImg = $('img', dPanel), dWrap = $('.hero-book', deskEl), dShadow = $('.hero-shadow', deskEl), dCol = $('.desk__col', deskEl), dCap = $('.desk__cap', deskEl), mqBox = track.parentNode;
    const LEAVES = 3;
    const paperEl = $('.desk__paper', deskEl); let reader = null; try { reader = makeReader(paperEl); } catch (e) { console.warn(e); }
    const turn = Array.from({ length: LEAVES }, () => ({ T: 0, lead: 0, goal: 0, a: { v: 0 }, b: { v: 0 } })); let faces = [], toPrint = [];
    const contribRows = m => D.dimensions.map(k => `<tr><th scope="row">${esc(D.dimension_names[k])}</th><td>${fmt.s1(m.contrib[k])}</td><td>${fmt.s1(m.contrib_change[k])}</td></tr>`).join('');
    const contribTable = m => `<table class="dk-table"><thead><tr><th scope="col">Dimension</th><th scope="col">Points</th><th scope="col">Change</th></tr></thead><tbody>${contribRows(m)}</tbody></table>`;
    function deskColors(i) {
      let bg = design(i).cloth, ink = design(i).foil;
      const L = lum(bg), dark = L < 0.18, cr = c => { const a = lum(c), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      for (let k = 0; k < 10 && cr(ink) < 6.5; k++) ink = mix(ink, dark ? '#ffffff' : '#000000', 0.22);
      for (let k = 0; k < 10 && cr(ink) < 6.5; k++) bg = mix(bg, dark ? '#000000' : '#ffffff', 0.1);
      return { bg, ink };
    }
    let built = '';
    const deskKey = i => [i, dk.src, geo.bw, geo.bh, geo.vw].join();
    function buildDesk(i) {
      if (built === deskKey(i)) return; built = deskKey(i);
      const tc = deskColors(i); [dCol, $('.desk__pager', deskEl)].forEach(e => { e.style.setProperty('--ink', tc.ink); e.style.setProperty('--bg', tc.bg); });
      const m = months[i], fk = featured.findIndex(f => f.i === i), art = PAINTINGS[(fk >= 0 ? fk : i) % PAINTINGS.length];
      dImg.src = fk >= 0 ? panels[fk].img.currentSrc || panels[fk].img.src : `${art.src}.jpg`; dImg.style.objectPosition = art.pos;
      dCap.innerHTML = '';                                  // the caption leaves with the spring, not in one frame
      if (dk.src === 'hero' && fk >= 0) { dCap.style.setProperty('--cap-w', stage.style.getPropertyValue('--cap-w')); [panels[fk].cap, panels[fk].credit, $('.zoom-btn', stage)].forEach(e => { const c = e.cloneNode(true); c.tabIndex = -1; c.style.transition = 'none'; dCap.appendChild(c); }); }
      dWrap.innerHTML = ''; dWrap.style.setProperty('--bw', geo.bw + 'px'); dWrap.style.setProperty('--bh', geo.bh + 'px');
      const b = makeBook(months, i, { w: geo.bw, h: geo.bh, d: Math.round(geo.bh * 0.115) }); b.classList.add('is-moving');
      const tb = document.createElement('div'); tb.innerHTML = contribTable(m);
      faces = [{ end: [design(i).cloth, design(i).foil] },
        { cover: [MONTHS[parts(m.month).m - 1], String(parts(m.month).y), fmt.idx(m.ecci)], foot: m.preliminary ? 'Preliminary' : '' },
        { title: 'The release', text: [m.release_text] },
        { title: 'What moved it', head: true, rows: $$('tr', tb).map(r => [...r.children].map(e => e.textContent)), foot: 'In index points. The five add up to the index minus 100.' },
        { title: 'Where it stands', line: { v: months.map(q => q.ecci), i, a: shortLabel(months[0].month), b: `${shortLabel(months[N - 1].month)} (P)` }, foot: 'P = preliminary.' },
        { title: 'Every reading', on: i, rows: months.map(q => [q.label, fmt.idx(q.ecci) + (q.preliminary ? ' P' : '')]) },
        { title: m.note ? 'Data note' : 'How to read it', text: [m.note || '100 is the average of conditions in 2018–2019. Ten points is one standard deviation of the index over 2015–2019. Lower means worse conditions for young consumers.'] },
        { title: 'About this volume', text: [`${relLine(D, m)}. Data as of ${longDate(D.vintage)}.`, `On the cover: ${design(i).by}.${design(i).plate ? ' Public domain, Art Institute of Chicago.' : ''}`] }];
      toPrint = faces.map((f, n) => n);
      dWrap.appendChild(b); dk.book = b; dk.bd = Math.round(geo.bh * 0.115);
      dCol.setAttribute('aria-label', `${m.label} release`);
      dCol.innerHTML = `<button type="button" class="desk__esc mono-label">← [Esc] ${dk.src === 'shelf' ? 'To shelf' : 'To home'}</button>
        <section><span class="mono-label bracket">Release + reading</span><h2>${esc(m.label)}</h2><p class="desk__by">ECCI-EC ${fmt.idx(m.ecci)}${m.preliminary ? ' (preliminary)' : ''} · ${fmt.s1(m.change)} from the prior month</p></section>
        <section><span class="mono-label bracket">Release text</span><p class="desk__body">${esc(m.release_text)}</p>${m.note ? `<p class="desk__fine">Data note: ${esc(m.note)}</p>` : ''}</section>
        <section><span class="mono-label bracket">What moved the index</span>${contribTable(m)}<p class="desk__fine">${SCALE_SENTENCE} Contributions are in index points.</p></section>
        <section><div class="pill-row"><button type="button" class="pill" data-read>+ Open book +</button><a class="pill" href="releases.html#${m.month}">+ Compare all releases +</a></div></section>
        <section><span class="mono-label bracket">Dates</span><p class="desk__fine">${esc(relLine(D, m))}. Vintage ${esc(longDate(D.vintage))}.${i === latestI ? ` Next release: ${esc(D.next_release)}.` : ''}</p></section>`;
      dCol.scrollTop = 0;
    }
    /** the shelf book's on-screen pose, so the lifted copy starts exactly on top of it */
    function shelfPose(i) {
      const r = $('.b-cover-out', slots[i]).getBoundingClientRect(), d = Math.round(geo.bh * 0.115);
      let sc = r.width / geo.bw; sc = r.width / (geo.bw * 2200 / (2200 - d / 2 * sc));
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, sc, Q: [0, 0, 0, 1] };
    }
    let printT = 0, warm = '';
    const printOne = () => { const n = toPrint.shift(); reader.page(n, printPage(faces[n], 800, Math.round(800 * (geo.bh / geo.bw)), n)); };
    const printNext = need => {
      if (!reader) return; clearTimeout(printT);
      if (need) while (toPrint.length && toPrint[0] < 2) printOne();      // only what the opening shows; the rest follows between frames
      else if (toPrint.length) printOne();
      if (toPrint.length) printT = setTimeout(() => printNext(), need ? 1600 : 30);
      else if (warm !== built && !dk.on) { warm = built; reader.draw({ M: qToCss(POSE_READ), sc: 1, cx: geo.vw / 2, cy: geo.cy, vw: geo.vw, vh: geo.vh, py: geo.vh * 0.52, bw: geo.bw, bh: geo.bh, bd: dk.bd, bt: 4, a: 1, b: 2, q: 0.5, sp: dk.bd, T: turn.map(() => 0.5), cloth: design(dk.i).cloth }); }
    };
    const setPage = (n, now) => {
      dk.page = clamp(n, 0, LEAVES); while (reader && dk.mode === 'read' && toPrint.length && toPrint[0] <= dk.page * 2 + 2) printOne();
      turn.forEach((w, k) => { w.goal = k < dk.page ? 1 : 0; if (now || reduced()) { w.T = w.lead = w.goal; w.a.v = w.b.v = 0; } });
      const a = dk.page * 2; $('.desk__count', deskEl).textContent = a ? `Pages ${a}–${a + 1} of ${LEAVES * 2 + 1}` : `Page 1 of ${LEAVES * 2 + 1}`;
      $('.desk__sr', deskEl).textContent = dk.mode === 'read' ? [faces[a], faces[a + 1]].filter(q => q && !q.end).map(f => [f.title, ...(f.cover || []), ...(f.text || []), ...(f.rows || []).map(r => r.join(', ')), f.foot].filter(Boolean).join('. ')).join(' ') : '';
      $$('[data-pg]', deskEl).forEach(b => { b.disabled = dk.page + +b.dataset.pg < 0 || dk.page + +b.dataset.pg > LEAVES; });
    };
    /* turning by hand: take a page by its edge and it follows; let go and it falls the way it was heading */
    let held = null;
    const inBook = e => { const g = dk.at; return g && Math.abs(e.clientX - g.x) < g.w * 1.04 && Math.abs(e.clientY - g.y) < g.h * 0.54; };
    deskEl.addEventListener('pointerdown', e => {
      if (dk.mode !== 'read' || dk.closing || dk.o < 0.9 || e.button || e.target.closest('.desk__pager') || !inBook(e)) return;
      const fwd = e.clientX > dk.at.x, k = fwd ? dk.page : dk.page - 1; held = { x: e.clientX, k: k >= 0 && k < LEAVES ? k : -1, fwd, moved: false, vx: 0, lx: e.clientX, lt: e.timeStamp }; e.preventDefault();
    });
    addEventListener('pointermove', e => {
      if (!held) return; const dx = e.clientX - held.x; if (Math.abs(dx) > 5) held.moved = true;
      held.vx = lerp(held.vx, (e.clientX - held.lx) / Math.max(1, e.timeStamp - held.lt), 0.5); held.lx = e.clientX; held.lt = e.timeStamp;
      if (held.moved && held.k >= 0) { const w = turn[held.k], t = clamp(Math.abs(dx) / (dk.at.w * 1.75), 0, 1) * (held.fwd === dx < 0 ? 1 : 0); w.goal = held.fwd ? t : 1 - t; }
    });
    const letGo = e => {
      if (!held) return; const h = held; held = null; dk.ate = performance.now(); if (e.timeStamp - h.lt > 80) h.vx = 0;   // a pause before letting go is not a flick
      if (!h.moved) { setPage(dk.page + (h.fwd ? 1 : -1)); return; }
      if (h.k < 0) return; const g = turn[h.k].goal, go = h.fwd ? (g > 0.4 || h.vx < -0.45) : (g < 0.6 || h.vx > 0.45); setPage(dk.page + (go ? (h.fwd ? 1 : -1) : 0));
    };
    addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo);
    const dS = { r: { v: 0 }, t: { v: 0 }, o: { v: 0 } }, dL = { r: { x: 0, v: 0 }, t: { x: 0, v: 0 }, o: { x: 0, v: 0 } }, dC = { v: 0 }, dX = { v: 0 }; dk.c = dk.x = 0;
    /** critically damped: leaves from rest, arrives without a stop, and can be turned around at any moment */
    function deskTween(to, st, done) { dk.tw = { to, st, done }; }
    let deskT = 0;
    function deskFrame(now) {
      if (!dk.on) return;
      const dt = clamp((now - deskT) / 1000, 0.001, 0.05); deskT = now;
      if (dk.tw) {
        const w = dk.tw; let live = false;
        for (const k of ['r', 't', 'o']) {
          if (reduced() || !w.st) { dk[k] = dL[k].x = w.to[k]; dS[k].v = dL[k].v = 0; continue; }
          const l = dL[k], st = k === 'o' ? (w.to.o ? 0.27 : 0.15) : w.st; l.x = smoothDamp(l.x, w.to[k], l, st, dt); dk[k] = smoothDamp(dk[k], l.x, dS[k], st, dt);   // one spring follows another: it leaves as gently as it lands
          if (Math.abs(dk[k] - w.to[k]) < 0.0005 && Math.abs(l.x - w.to[k]) < 0.0005) { dk[k] = l.x = w.to[k]; dS[k].v = l.v = 0; } else live = true;
        }
        const now1 = reduced() || !w.st, cTo = !now1 && !w.to.t && dk.x > 0.05 ? 1 : w.to.t, xTo = w.to.t && dk.t > 0.8 ? 1 : 0;
        dk.c = now1 ? cTo : smoothDamp(dk.c, cTo, dC, cTo ? 0.085 : 0.16, dt); dk.x = now1 ? cTo : smoothDamp(dk.x, xTo, dX, xTo ? 0.13 : 0.05, dt);
        if (Math.abs(dk.c - cTo) < 0.002) { dk.c = cTo; dC.v = 0; } if (dk.c !== w.to.t) live = true;
        if (Math.abs(dk.x - w.to.t) < 0.002) { dk.x = w.to.t; dX.v = 0; } else live = true;
        if (!live) { dk.tw = null; w.done && w.done(); if (!dk.on) return; }
      }
      const { r, t, o } = dk, mob = geo.mobile, colW = mob ? 0 : deskColW();
      const leftW = geo.vw - colW * t, cx1 = mob ? geo.vw / 2 : (16 + leftW - (colW ? 8 * t : 0) - 16 * (1 - t)) / 2 + 0;
      const areaH = mob ? lerp(geo.pH, geo.vh * 0.46 - geo.pTop, t) : geo.pH;
      const fit = mob ? lerp(1, (areaH * 0.86) / geo.bh, t) : Math.min(1, (leftW - 40) / (geo.bw * 1.45));
      const restCy = mob ? lerp(geo.cy, geo.pTop + areaH / 2, t) : geo.cy;
      const A = dk.A || { cx: cx1, cy: restCy, sc: 1, Q: POSE_REST };
      let cx = lerp(A.cx, cx1, r), cy = lerp(A.cy, restCy, r), sc = lerp(A.sc, fit, r), Q = qSlerp(A.Q, POSE_REST, r);
      if (o > 0) {
        const so = Math.min(geo.pH * 0.86 / geo.bh, (leftW - 60) / (geo.bw * 2.2)) * (mob ? 0.96 : 1);
        const sq = smooth01(o / 0.62), sl = smooth01((o - 0.1) / 0.8);   // square up to the reader, and make room as the cover comes over
        Q = qSlerp(Q, POSE_READ, sq); cx = lerp(cx, cx1 + (geo.bw + dk.bd * 0.4) * so / 2, sl); cy = lerp(cy, mob ? geo.pTop + geo.pH * 0.46 : restCy, sq); sc = lerp(sc, so, sl);
      }
      const f = (1 - smooth01(o) * 0.75) * r, M = m3mul(m3rotY(mx * 15 * f), m3mul(m3rotX(-my * 7 * f), qToCss(Q)));
      dWrap.style.transform = `translate3d(${(cx - geo.vw / 2).toFixed(2)}px,${(cy - geo.bh / 2).toFixed(2)}px,0) ${m3css(M)} scale(${sc.toFixed(5)})`;
      lightBookM(dk.book, M);
      // the open half's shadow follows the cover's own angle (it used to follow o, which outlives the cover: a stale shadow stayed after it shut)
      const ovS = clamp((o - 0.16) / 0.84, 0, 1), bS = Math.PI * (ovS * ovS * (3 - 2 * ovS) * 0.5 + ovS * 0.5);
      castShadow(dShadow.firstElementChild, M, cx, cy, sc, geo.bh * 0.115, (1 - Math.cos(bS)) / 2 * (geo.bw + dk.bd));
      const sh = dk.src === 'shelf' ? smooth01(r / 0.5) : 1; dShadow.style.opacity = sh.toFixed(3);
      if (dk.src === 'shelf') slots[dk.i]._sh = 1 - sh;
      const gl = !!reader && o > 0.0005;
      const sealed = gl && o > 0.13; if (sealed !== dk.sealed) { dk.sealed = sealed; dk.book.classList.toggle('is-paper', sealed); }
      if (gl) paperEl.style.opacity = sealed ? '' : clamp(o / 0.12, 0, 1).toFixed(3);
      if (gl !== dk.gl) { dk.gl = gl; paperEl.style.visibility = gl ? 'visible' : 'hidden'; dk.still = ''; if (!gl) { $('.b-front', dk.book).style.transform = ''; $('.b-spine', dk.book).style.transform = ''; } }
      if (gl) {
        for (const w of turn) { const st = held ? 0.03 : dk.closing || dk.mode !== 'read' ? 0.035 : 0.15; w.lead = smoothDamp(w.lead, w.goal, w.a, st, dt); w.T = smoothDamp(w.T, w.lead, w.b, st, dt); if (Math.abs(w.T - w.goal) < 0.0006 && Math.abs(w.lead - w.goal) < 0.0006) { w.T = w.lead = w.goal; w.a.v = w.b.v = 0; } }
        const ov = clamp((o - 0.16) / 0.84, 0, 1), bd = dk.bd, bt = Math.max(2, geo.bw * 0.012), b = Math.PI * (ov * ov * (3 - 2 * ov) * 0.5 + ov * 0.5), a = Math.PI / 2 * smooth01((ov - 0.25) / 0.75), q = smooth01((ov - 0.3) / 0.7), sp = bd * lerp(1, 0.4, q);
        $('.b-front', dk.book).style.transform = `translate3d(${(-sp * Math.sin(a)).toFixed(2)}px,0,${(-bd / 2 + sp * Math.cos(a)).toFixed(2)}px) rotateY(${(-b * 180 / Math.PI).toFixed(3)}deg)`;
        $('.b-spine', dk.book).style.transform = `translate3d(${(-geo.bw / 2 - sp / 2 * Math.sin(a)).toFixed(2)}px,0,${(-bd / 2 + sp / 2 * Math.cos(a)).toFixed(2)}px) rotateY(${(-90 - a * 180 / Math.PI).toFixed(3)}deg) scaleX(${(sp / bd).toFixed(4)})`;
        const still = [o, sc, cx, cy, ...M.flat(), ...turn.map(w => w.T)].map(v => v.toFixed(4)).join();
        if (still !== dk.still || toPrint.length) reader.draw({ M, sc, cx, cy, vw: geo.vw, vh: geo.vh, py: geo.vh * 0.52, bw: geo.bw, bh: geo.bh, bd, bt, a, b, q, sp, T: turn.map(w => w.T), cloth: design(dk.i).cloth });
        dk.still = still; dk.at = { x: cx - (geo.bw + sp) / 2 * sc, y: cy, w: geo.bw * sc, h: geo.bh * sc };
      }
      // everything below is a function of the same r, t and o: nothing here has a clock of its own
      const fromShelf = dk.src === 'shelf', tp = fromShelf ? (r > 0.001 ? clamp(t / r, 0, 1) : dk.mode === 'read' ? 0 : 1) : t;   // off the shelf, the painting rises at its final width
      const W = geo.vw - 2 * geo.pad, right = mob ? 0 : clamp((colW - 2 * geo.pad + 8 + geo.pad) * tp, 0, W), edge = geo.vw - geo.pad - right;
      dPanel.style.clipPath = `inset(${((1 - r) * geo.pH).toFixed(2)}px ${right.toFixed(2)}px ${(geo.pH - areaH).toFixed(2)}px 0 round 8px)`;
      dImg.style.transform = `translate3d(${(-right / 2 - mx * 10).toFixed(2)}px,${(-my * 6).toFixed(2)}px,0)`;
      dCap.style.opacity = fromShelf ? 0 : (clamp(1 - t * 3.2, 0, 1) * clamp(1 - o * 3.2, 0, 1)).toFixed(3);
      if (fromShelf) rowY = r > 0.0005 ? r * r * (geo.pH + 140) : 0;
      if (fromShelf) row.style.transform = r > 0.0005 ? `translate3d(0,${(r * r * (geo.pH + 140)).toFixed(2)}px,0)` : '';
      // the text waits for the books to clear, then is uncovered by the painting's edge: the two never share a pixel
      const show = dk.x;
      dCol.style.opacity = show.toFixed(3); dCol.style.visibility = show > 0.002 ? 'visible' : 'hidden';
      if (mob) { dCol.style.opacity = 1; dCol.style.visibility = t > 0.002 ? 'visible' : 'hidden'; dCol.style.transform = `translate3d(0,${((1 - t) * 104).toFixed(3)}%,0)`; }   // a solid sheet, drawn up from the bar
      else { dCol.style.transform = `translate3d(${((1 - show) * 22).toFixed(2)}px,0,0)`; dCol.style.clipPath = `inset(0 0 0 ${Math.max(0, edge + 8 - (geo.vw - geo.pad - dk.colPx) - (1 - show) * 22).toFixed(2)}px)`; }
      mqBox.style.right = mob || t < 0.0005 ? '' : (colW * (fromShelf ? Math.min(1, t / 0.6) : t)).toFixed(1) + 'px';   // titles are out of the way before the text shows
      deskTint(dk.c);
      cancelAnimationFrame(dk.raf); dk.raf = requestAnimationFrame(deskFrame);
    }
    // the page takes the book's colour with the same spring. Text changes over in one step, at the moment
    // the new ink becomes the easier one to read, so it is legible on every frame in between.
    const rgbHex = v => { const m = v.match(/[\d.]+/g); return v.trim()[0] === '#' ? v.trim() : '#' + m.slice(0, 3).map(x => Math.round(+x).toString(16).padStart(2, '0')).join(''); };
    const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    let tinted = false;
    function readBase() {
      const cs = getComputedStyle(document.documentElement); dk.base = { bg: rgbHex(cs.getPropertyValue('--bg')), ink: rgbHex(cs.getPropertyValue('--ink')) }; dk.tint = deskColors(dk.i);
      tintEl.style.backgroundColor = dk.tint.bg;
      [dk.flip] = [0.02, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].filter(t => { const bg = mix(dk.base.bg, dk.tint.bg, t); return t === 1 || contrast(dk.tint.ink, bg) >= contrast(dk.base.ink, bg); });
    }
    /* the page takes the book's color: one layer fades in behind everything, and the few words on top change ink once */
    const inkEls = [$('.site-header'), mqBox, bar];
    function deskTint(t) {
      tintEl.style.opacity = t.toFixed(3);
      const on = t > 0.0005 && t >= dk.flip;
      if (on === tinted) return; tinted = on;
      inkEls.forEach(e => { e.classList.toggle('is-tinted', on); if (on) { e.style.setProperty('--ink', dk.tint.ink); e.style.setProperty('--bg', dk.tint.bg); } else { e.style.removeProperty('--ink'); e.style.removeProperty('--bg'); } });
    }
    const deskColW = () => clamp(geo.vw * 0.385, 340, 620);
    function deskMode(mode) {
      dk.mode = mode;
      const read = mode === 'read';
      deskEl.classList.toggle('is-details', mode === 'details'); deskEl.classList.toggle('is-read', read);
      dCol.inert = mode !== 'details';
      readBase();
      barOpen.firstChild.textContent = read ? 'Close book' : 'Open book'; barOpen.lastElementChild.textContent = read ? '[−]' : '[+]';
      barView.firstChild.textContent = mode === 'details' ? 'Hide details ' : 'View details '; barView.lastElementChild.textContent = mode === 'details' ? '[−]' : '[+]';
      clearTimeout(dk.ct);
      if (read) { printNext(true); setPage(0, true); }
      dk.book.classList.toggle('is-open', read); if (mode === 'details') dCol.scrollTop = 0;
    }
    const past0 = () => stageScroll.getBoundingClientRect().bottom < innerHeight * 0.5;
    function openDesk(i, mode) {
      if (!reader) mode = 'details';                        // no WebGL: the same words are in the details
      if (dk.on) {
        if (dk.closing && dk.i !== i) return;
        if (dk.closing) { dk.closing = false; stage.classList.remove('desk-closing'); document.documentElement.classList.add('desk-on'); } else if (dk.mode === mode) return;
        deskMode(mode); deskTween(mode === 'read' ? { r: 1, t: 0, o: 1 } : { r: 1, t: 1, o: 0 }, 0.125); return;
      }
      if (busy) return;
      const pe = easedP(p), hk = pe < nF - 1 + 0.3 ? clamp(Math.round(pe), 0, nF - 1) : -1;
      if (p < nF && (auto || Math.abs(p - Math.round(p)) > 0.0006 || Math.abs(P - p) > 0.0006)) {
        const k = featured.findIndex(f => f.i === i), to = k >= 0 && Math.abs(k - p) < 1 ? k : Math.round(p), goal = stageTop() + to * innerHeight;
        if (Math.abs(scrollY - goal) > 1 && !(auto && Math.abs(auto.to - goal) < 1)) glide(goal, 260 + 500 * Math.abs(to - p), easeSettle);
        lastInput = performance.now(); clearTimeout(dk.wait); dk.wait = setTimeout(() => openDesk(i, mode), 24); return;
      }
      if (p >= nF - 0.02 && !past0() && Math.abs(sx - i) > 0.02) { if (i !== selected) select(i); setTimeout(() => openDesk(i, mode), 60); return; }   // let it finish turning to face you
      const src = hk >= 0 ? 'hero' : 'shelf';
      if (dk.src !== src || built !== deskKey(i)) { auto = null; lastInput = performance.now(); dk.src = src; dk.i = i; buildDesk(i); clearTimeout(printT); clearTimeout(dk.wait); dk.wait = setTimeout(() => openDesk(i, mode), 16); return; }   // not laid out yet: do that while everything is still, then move
      if (mode === 'read' && toPrint.length && toPrint[0] < 2) { auto = null; lastInput = performance.now(); clearTimeout(printT); printOne(); clearTimeout(dk.wait); dk.wait = setTimeout(() => openDesk(i, mode), 16); return; }
      lens(false); showMenu(false);
      busy = true; auto = null; dk.on = true; dk.closing = false; dk.i = i; dk.back = document.activeElement;
      dk.src = hk >= 0 ? 'hero' : 'shelf';
      dk.A = hk >= 0 ? null : shelfPose(i); dk.r = hk >= 0 ? 1 : 0; dk.t = 0; dk.o = 0; dk.c = dk.x = 0; dC.v = dX.v = 0; for (const k in dL) { dL[k].x = dk[k]; dL[k].v = 0; }
      shown = i; queueDetail();
      buildDesk(i); dWrap.style.visibility = 'visible';
      if (hk >= 0 && dCap.children.length) [panels[hk].cap, panels[hk].credit, $('.zoom-btn', stage)].forEach((e, n) => { dCap.children[n].style.opacity = getComputedStyle(e).opacity; });
      document.documentElement.classList.add('desk-on'); deskEl.hidden = false; dk.colPx = dCol.offsetWidth; dk.byKey = !!dk.back && dk.back.matches(':focus-visible'); deskMode(mode);
      for (const k in dS) dS[k].v = 0; deskT = performance.now(); deskFrame(deskT);
      if (dk.A) for (let n = 0; n < 3; n++) {
        const a = $('.b-cover-out', slots[i]).getBoundingClientRect(), b = $('.b-cover-out', dk.book).getBoundingClientRect();
        dk.A.sc *= a.width / b.width; dk.A.cx += (a.left + a.width / 2) - (b.left + b.width / 2); dk.A.cy += (a.top + a.height / 2) - (b.top + b.height / 2); deskFrame(deskT);
      }
      stage.classList.add('in-desk', 'from-' + dk.src); if (dk.src === 'shelf') slots[i].classList.add('is-lifted');
      stage.inert = true;
      // everything behind the open book is out of reach too, so Tab stays with the book (the header and bottom bar still work)
      dk.behind = [...document.body.children].filter(e => e !== deskEl && !e.matches('.site-header, .bottom-bar, script, .skip-link') && !e.inert);
      dk.behind.forEach(e => { e.inert = true; });
      deskTween(mode === 'read' ? { r: 1, t: 0, o: 1 } : { r: 1, t: 1, o: 0 }, 0.125);
      // after the click that opened it has finished (else the browser puts focus back on the page)
      let tries = 0; const grab = () => {          // retried until it takes: the panel only becomes focusable as it fades in
        if (!dk.on || dk.closing || deskEl.contains(document.activeElement) || ++tries > 150) return;
        (dk.mode === 'details' ? dCol : $('.desk__pager button', deskEl) || dCol).focus({ preventScroll: true }); requestAnimationFrame(grab);
      }; requestAnimationFrame(grab);
    }
    /* whatever is in front of you is laid out before you ask for it */
    setInterval(() => {
      if (dk.on || busy || auto || drag || document.hidden || performance.now() - lastInput < 350 || !document.documentElement.classList.contains('is-ready') || past0()) return;
      const pe = easedP(p); if (Math.abs(p - Math.round(p)) > 0.02 && p < nF) return;
      const k = pe < nF - 1 + 0.3 ? clamp(Math.round(pe), 0, nF - 1) : -1; dk.src = k >= 0 ? 'hero' : 'shelf';
      const i = k >= 0 ? featured[k].i : selected; if (built !== deskKey(i)) { dk.i = i; buildDesk(i); printNext(); }
    }, 220);
    function closeDesk(after, instant) {
      if (!dk.on || dk.closing) return;
      dk.closing = true;
      if (/^#release-/.test(location.hash)) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ }
      const shelfSide = dk.src === 'shelf';
      deskMode('');
      stage.classList.add('desk-closing');
      deskTween({ r: shelfSide ? 0 : 1, t: 0, o: 0 }, instant ? 0 : 0.105, () => {
        dk.on = false; dk.closing = false; deskEl.hidden = true;
        stage.classList.remove('in-desk', 'from-hero', 'from-shelf', 'desk-closing'); slots.forEach(s => { s.classList.remove('is-lifted'); s._sh = 1; });
        row.style.transform = ''; rowY = 0; mqBox.style.right = ''; deskTint(0);
        stage.inert = false; if (dk.behind) { dk.behind.forEach(e => { e.inert = false; }); dk.behind = null; } document.documentElement.classList.remove('desk-on'); busy = false; lastInput = performance.now(); lastP = -1;
        if (dk.back && dk.back.isConnected && !after) dk.back.focus({ preventScroll: true, focusVisible: dk.byKey });
        after && after();
      });
    }
    deskEl.addEventListener('click', e => {
      if (e.target.closest('.desk__esc')) return closeDesk();
      if (e.target.closest('[data-read]')) return openDesk(dk.i, 'read');
      const pg = e.target.closest('[data-pg]'); if (pg) return setPage(dk.page + +pg.dataset.pg);
      if (e.target.closest('.desk__col')) return;
      if (e.target.closest('[data-shut]')) return closeDesk();
      if (dk.mode === 'read' && (inBook(e) || performance.now() - (dk.ate || 0) < 350)) return;   // the page under the pointer has already answered
      if (e.target.closest('.hero-book')) { if (dk.mode === 'details') openDesk(dk.i, 'read'); return; }
      closeDesk();
    });
    // the page stays put while the desk is up; the wheel reads the text column
    addEventListener('wheel', e => { if (!dk.on || e.ctrlKey || e.target.closest?.('.library')) return; e.preventDefault(); if (dk.mode === 'details') dCol.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : 1); }, { passive: false });
    addEventListener('touchmove', e => { if (dk.on && !e.target.closest('.desk__col, .library')) e.preventDefault(); }, { passive: false });
    addEventListener('keydown', e => {
      if (!dk.on || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeDesk(); }
      else if (dk.mode === 'read' && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); setPage(dk.page + (k === 'ArrowRight' ? 1 : -1)); }
      else if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(k) || (k === ' ' && !e.target.closest('button,a'))) {
        e.preventDefault(); dCol.scrollTop += ({ ArrowDown: 60, ArrowUp: -60, PageDown: 500, PageUp: -500, ' ': 500, Home: -1e5, End: 1e5 })[k];
      }
      if (/^[a-z]$/i.test(k)) e.stopImmediatePropagation();
    }, true);

    /* --- the magnifier: a round lens over a live copy of the scene --- */
    const lensEl = document.createElement('div');
    lensEl.className = 'lens'; lensEl.hidden = true; lensEl.setAttribute('aria-hidden', 'true'); lensEl.innerHTML = '<div class="lens__in"></div>';
    document.body.appendChild(lensEl);
    const LENS_Z = 1.6; let lensK = -1, lensBook = null, lensX = 0, lensY = 0, lensHold = null;
    function lens(on) {
      if (on === !lensEl.hidden) return;
      lensEl.hidden = !on; lensK = -1; $('.zoom-btn', stage).setAttribute('aria-pressed', on ? 'true' : 'false');
      if (!on) $('.lens__in', lensEl).innerHTML = '';
      else { lensX = innerWidth / 2; lensY = geo.pTop + geo.pH / 2; lensHold = [tmx, tmy]; lensEl.classList.remove('is-off'); }   // starts on the book, then follows the mouse
    }
    function lensFrame(q, dt) {
      if (lensEl.hidden) return;
      if (q > nF - 1 + 0.06) return lens(false);
      const k = clamp(Math.round(q), 0, nF - 1), box = $('.lens__in', lensEl), R = Math.min(geo.vh * 0.31, geo.vw * 0.3);
      if (lensK >= 0 && k !== lensK) return lens(false);   // scrolled on to another painting: put it away rather than leave an empty ring behind
      if (k !== lensK) {
        lensK = k; box.innerHTML = '';
        const pl = document.createElement('div'); pl.className = 'lens__panel'; pl.style.cssText = `top:${geo.pTop}px;height:${geo.pH}px`;
        pl.appendChild(panels[k].img.cloneNode()); box.appendChild(pl);
        const h = document.createElement('div'); h.className = 'hero-books'; lensBook = heroBooks[k].wrap.cloneNode(true); lensBook.removeAttribute('tabindex'); h.appendChild(lensBook); box.appendChild(h);
        box.style.setProperty('--pH', geo.pH + 'px');
      }
      const src = heroBooks[k].wrap;
      lensBook.style.transform = src.style.transform; lensBook.style.visibility = src.style.visibility; if (heroBooks[k].M) lightBookM(lensBook.firstElementChild, heroBooks[k].M);
      if (lensHold && (lensHold[0] !== tmx || lensHold[1] !== tmy)) lensHold = null;
      lensEl.classList.toggle('is-off', !lensHold && !src.matches(':hover'));     // off the book it is only a thin ring
      const e = lensHold ? 0 : 1 - Math.exp(-dt * 16); lensX +=((tmx + 1) / 2 * innerWidth - lensX) * e; lensY += ((tmy + 1) / 2 * innerHeight - lensY) * e;
      // only over the painting: where the disc runs past it (the marquee, the header) the real page shows, not invented painting
      const cT = Math.max(0, geo.pTop - (lensY - R)), cB = Math.max(0, (lensY + R) - (geo.pTop + geo.pH));
      lensEl.style.cssText = `width:${2 * R}px;height:${2 * R}px;transform:translate3d(${(lensX - R).toFixed(1)}px,${(lensY - R).toFixed(1)}px,0);clip-path:inset(${cT.toFixed(1)}px 0 ${cB.toFixed(1)}px 0 round ${R.toFixed(0)}px)`;
      box.style.transform = `translate3d(${(R - lensX * LENS_Z).toFixed(1)}px,${(R - lensY * LENS_Z).toFixed(1)}px,0) scale(${LENS_Z})`;
    }
    addEventListener('click', e => { if (!lensEl.hidden && !e.target.closest('.zoom-btn')) lens(false); }, true);   // a click anywhere puts it away
    addEventListener('keydown', e => { if (e.key === 'Escape' && !lensEl.hidden) { e.stopImmediatePropagation(); lens(false); } }, true);

    /* --- browsing the shelf: drag, sideways wheel and arrow keys step through the books --- */
    const onShelf = () => p > nF - 0.52 && stageScroll.getBoundingClientRect().bottom > innerHeight * 0.6;
    const step = n => { const to = clamp(selected + n, 0, N - 1); if (to !== selected) select(to); };
    const sideways = e => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || busy || !onShelf()) return;
      e.preventDefault();
      const now = performance.now(); if (now - wheelAt > 110) sGoal = sx;
      wheelAt = now; sGoal = band(clamp(sGoal, 0, N - 1) + e.deltaX / (pitch() * 0.8));
    };
    shelf.addEventListener('wheel', sideways, { passive: false }); track.addEventListener('wheel', sideways, { passive: false });
    // up and down arrows turn whole books, like left and right do on the shelf
    addEventListener('keydown', e => {
      const n = { ArrowDown: 1, ArrowUp: -1, PageDown: 1, PageUp: -1 }[e.key];
      if (!n || dk.on || busy || e.metaKey || e.ctrlKey || e.altKey || past0() || /input|textarea|select/i.test(e.target.tagName) || $('.library.on')) return;
      const at = auto ? Math.round((auto.to - stageTop()) / innerHeight) : Math.round(P), to = at + n;
      if (to < 0 || to > nF || P > nF + 0.02) return;
      e.preventDefault(); glide(stageTop() + to * innerHeight, 620, easeSettle);
    });
    addEventListener('keydown', e => {
      if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || dk.on || !onShelf() || shelf.contains(document.activeElement) || /input|textarea|select/i.test(e.target.tagName) || e.target.closest?.('svg')) return;
      e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1);
    });
    /* --- the titles are a way around, too --- */
    track.addEventListener('click', e => {
      const it = e.target.closest('.mq-item'); if (!it || busy) return;
      goMonth(+it.dataset.k);
    });
    function goMonth(i, then) {
      const fk = featured.findIndex(f => f.i === i);
      if (!onShelf() && fk >= 0) { glide(stageTop() + fk * innerHeight, 900, easeIO); then && setTimeout(then, 1050); return; }
      if (onShelf()) { select(i); then && setTimeout(then, 950); return; }
      goTo(stageTop() + nF * innerHeight, () => { select(i); then && setTimeout(then, 1000); });
    }

    const toFindings = () => goTo($('#findings').getBoundingClientRect().top + scrollY - geo.headerH + 1);
    $$('a[href$="#findings"]').forEach(a => a.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); showMenu(false); if (dk.on) closeDesk(toFindings); else toFindings(); }));
    const findings = initFindings(D);

    /* --- boot: bind every book before anything moves --- */
    const loader = $('#loader');
    const setLoad = (n, tot) => { if (!loader) return; loader.style.setProperty('--lp', (n / tot).toFixed(3)); $('.loader__n', loader).textContent = `${String(n).padStart(2, '0')}/${tot}`; };
    measure();
    $$('.fill-words').forEach(splitWords);
    const paintingsReady = Promise.all(panels.map(pn => pn.img.ready.then(() => pn.img.decode()).catch(() => {})));
    const deep = (location.hash.match(/^#release-(\d{4}-\d{2})$/) || [])[1];
    const di = deep ? months.findIndex(m => m.month === deep) : -1;
    /* The stage gets its height only now, so the browser's own "put me back where I was" lands far too low. The page remembers its place itself. */
    let backTo = 0; history.scrollRestoration = 'manual';
    try { if (/reload|back_forward/.test(performance.getEntriesByType('navigation')[0].type)) backTo = +sessionStorage.getItem('ecci-home-y') || 0; } catch (e) { /* private mode */ }
    addEventListener('pagehide', () => { try { sessionStorage.setItem('ecci-home-y', Math.round(scrollY)); } catch (e) { /* private mode */ } });
    (async () => {
      await bakeBooks(months, { coverW: Math.max(300, geo.bw), spineH: Math.max(geo.sh, geo.bh * 0.8), hiRes: featured.map(f => f.i), onProgress: setLoad, vintage: D.vintage, slot: 'home', history: await fetch('data/checks.json').then(r => r.json()).then(c => c.history.map(h => h[1])).catch(() => []) });
      await paintingsReady;
      buildBooks();
      if (di >= 0) { selected = shown = di; layoutShelf(); scrollTo(0, stageTop() + nF * innerHeight); P = p = nF; setTimeout(() => openDesk(di, 'details'), 700); }
      if (location.hash === '#findings') { await findings; scrollTo(0, $('#findings').getBoundingClientRect().top + scrollY - geo.headerH + 1); }
      if (backTo && !location.hash) { await findings; document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, backTo); P = p = clamp((scrollY - stageTop()) / innerHeight, 0, nF + 0.7); }
      measureMq(); centerShelf(false); moveShelf(0.016, 1, 0);
      if (loader) loader.classList.add('done');
      document.documentElement.classList.add('is-ready');
      introT0 = performance.now() + 120; lastInput = introT0 + INTRO_MS + 600;
      requestAnimationFrame(frame);
    })();

    let rt;
    addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => { if (dk.on) closeDesk(null, true); lens(false); measure(); lastOpen = -1; lastP = -1; buildBooks(); measureMq(); centerShelf(false); }, 140);
    });
  }

  /* ==========================================================================
     FINDINGS · published readings come from ecci.json; everything that was
     worked out separately comes from checks.json (scripts/rebuild.py)
     ========================================================================== */
  /* the forecast tests (scripts/backtest.py, backtest2.py, coverage.py): the section appears only once every number it quotes has loaded */
  async function initForecast() {
    let A, B, C;
    try { [A, B, C] = await Promise.all(['data/forecast.json', 'data/forecast2.json', 'data/forecast_coverage.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => { if (!r.ok) throw 0; return r.json(); }))); } catch (e) { return; }
    const put = (k, v) => $$(`[data-fc="${k}"]`).forEach(e => { e.textContent = v; });
    const less = r => `${Math.round((1 - r.rmse_ratio) * 100)}%`, p = v => v < 0.001 ? '<0.001' : v.toFixed(3), pct = v => `${Math.round(v * 100)}%`;
    const mon = k => { const { y, m } = parts(k); return `${MONTHS[m - 1]} ${y}`; };
    for (const h of [6, 12]) { const r = B.results[`h${h}`].no_covid; put(`b${h}n`, less(r.vs_none['ar+ecci'])); put(`b${h}a`, less(r.vs_ar['ar+ecci'])); put(`p${h}n`, p(r.vs_none['ar+ecci'].p_cw)); put(`p${h}a`, p(r.vs_ar['ar+ecci'].p_cw)); }
    const a1 = A.results.youth_1.no_covid.vs_none['ar+ecci'], a3 = A.results.youth_3.no_covid.vs_none['ar+ecci'];
    for (const h of [6, 12]) { const R = B.results[`h${h}`]; put(`d${h}n`, p(R.no_covid.vs_none['ar+ecci'].p_dm)); put(`d${h}a`, p(R.no_covid.vs_ar['ar+ecci'].p_dm));
      put(`s${h}`, p(R.since_2022.vs_none['ar+ecci'].p_cw)); put(`r${h}s`, R.since_2022.vs_none['ar+ecci'].rmse_ratio.toFixed(2)); put(`r${h}all`, R.all.vs_none['ar+ecci'].rmse_ratio.toFixed(2)); }
    const u1 = A.results.youth_1.no_covid.vs_none['ar+us'], u3 = A.results.youth_3.no_covid.vs_none['ar+us'];
    put('u1', less(u1)); put('u3', less(u3));
    put('n1', less(a1)); put('n3', less(a3)); put('cn1', p(a1.p_cw)); put('cn3', p(a3.p_cw)); put('pn1', p(a1.p_dm)); put('pn3', p(a3.p_dm));
    put('seen', longDate(B.seen_on)); put('rev', A.revisions_since_2022.mean_abs.toFixed(1)); put('revmax', A.revisions_since_2022.max_abs.toFixed(0));
    put('cov6', pct(C.backtest2_youth_6.share)); put('cov12', pct(C.backtest2_youth_12.share));
    const f1 = v => (+v).toFixed(1) + '%', live = $('#fc-live tbody'), score = $('#fc-score tbody');
    if (live) live.innerHTML = B.live.map(r => `<tr><th scope="row">${mon(r.target)}</th><td>${f1(r['ar+ecci'])}</td><td>${f1(r.low)} to ${f1(r.high)}</td><td>${f1(r.none)}</td></tr>`).join('');
    if (score) score.innerHTML = A.scorecard.slice().reverse().map(r => {
      const e = Math.abs(r['ar+ecci'] - r.actual), n = Math.abs(r.none - r.actual), w = Math.abs(e - n) < 0.05 ? 'Tie' : e < n ? 'Index model' : 'No change';
      return `<tr><th scope="row">${mon(r.target)}</th><td>${f1(r.actual)}</td><td${w === 'Index model' ? ' class="best"' : ''}>${f1(r['ar+ecci'])}</td><td${w === 'No change' ? ' class="best"' : ''}>${f1(r.none)}</td><td>${w}</td></tr>`;
    }).join('');
    $$('[data-fc-block]').forEach(e => { e.hidden = false; });
  }
  async function initFindings(D) {
    const sec = $('#findings') || $('#checks'); if (!sec) return;
    let C; try { const r = await fetch('data/checks.json', { cache: 'no-cache' }); if (!r.ok) throw 0; C = await r.json(); } catch (e) { sec.hidden = true; return; }
    const put = (k, v) => $$(`[data-f="${k}"]`).forEach(e => { e.textContent = v; });   // the whole page: some of these sit outside the section
    const mon = k => { const { y, m } = parts(k); return `${MONTHS[m - 1]} ${y}`; }, ms = D.months, n = ms.length, last = ms[n - 1];
    const avg = {}; D.dimensions.forEach(k => { avg[k] = ms.reduce((a, m) => a + m.contrib[k], 0) / n; });
    const gap = D.dimensions.reduce((a, k) => a + avg[k], 0), two = avg.LSI + avg.HFT, f1 = v => Math.abs(v).toFixed(1);
    put('since', mon(C.below_100_since)); put('n', n); put('gap', f1(gap)); put('two', f1(two));
    put('rep', C.replication.mean_abs_diff.toFixed(2)); put('repmax', C.replication.max_abs_diff.toFixed(1));
    put('dropmax', Math.max(...Object.values(C.drop_one_max)).toFixed(1)); put('rand', Math.round(C.random_weights_all_below_100 * 100) + '%');
    put('nocap', C.other_settings_latest['no cap'].toFixed(1)); put('sent', C.sentiment.changes_12m.toFixed(2)); put('capsince', mon(C.card_apr_capped_since));
    if (sec.id === 'checks') return;
    const pct = v => v.toFixed(1) + '%', X = C.context;
    $('#f-table').innerHTML = `<table class="dk-table f-table"><thead><tr><th scope="col">Measure</th><th scope="col">2018–19</th><th scope="col">Latest</th></tr></thead><tbody>
      <tr><th scope="row">Unemployment, everyone</th><td>${pct(X.unemployment_all[0])}</td><td>${pct(X.unemployment_all[1])}</td></tr>
      <tr><th scope="row">Unemployment, ages 20–24</th><td>${pct(X.unemployment_20_24[0])}</td><td>${pct(X.unemployment_20_24[1])}</td></tr>
      <tr><th scope="row">Credit card interest rate, all ages</th><td>${pct(X.card_apr[0])}</td><td>${pct(X.card_apr[1])}</td></tr>
      <tr><th scope="row">Personal saving rate, all ages</th><td>${pct(X.saving_rate[0])}</td><td>${pct(X.saving_rate[1])}</td></tr>
      <tr class="is-key"><th scope="row">ECCI-EC</th><td>100</td><td>${fmt.idx(last.ecci)}${last.preliminary ? ' preliminary' : ''}</td></tr></tbody></table>`;
    const mx = Math.max(...D.dimensions.map(k => Math.abs(avg[k])));
    $('#f-bars').innerHTML = D.dimensions.slice().sort((a, b) => avg[a] - avg[b]).map(k => { const w = Math.abs(avg[k]) / mx * 50; return `<li><span class="n">${esc(D.dimension_names[k])}</span><span class="b"><i style="left:${avg[k] < 0 ? 50 - w : 50}%;width:${w}%;background:var(--c-${k})"></i></span><span class="v">${fmt.s1(avg[k])}</span></li>`; }).join('');
    // the long view: rebuilt months, then the published ones
    const pub = new Map(ms.map(m => [m.month, m])), H0 = C.history.map(([k, v]) => ({ k, v: pub.has(k) ? pub.get(k).ecci : v, p: pub.has(k) })), host = $('#f-long');
    const draw = () => {
      const W = Math.max(300, host.clientWidth), mob = W < 600, H = mob ? 290 : 420, M = { l: mob ? 32 : 40, r: mob ? 14 : 118, t: 26, b: 34 }, N = H0.length;
      const hi = Math.ceil((Math.max(...H0.map(d => d.v)) + 2) / 10) * 10, lo = 50, x = i => M.l + i * (W - M.l - M.r) / (N - 1), y = v => M.t + (hi - v) / (hi - lo) * (H - M.t - M.b);
      const at = k => H0.findIndex(d => d.k === k), path = (a, b) => H0.slice(a, b + 1).map((d, j) => `${j ? 'L' : 'M'}${x(a + j).toFixed(1)} ${y(d.v).toFixed(1)}`).join(''), p0 = H0.findIndex(d => d.p);
      host.innerHTML = '';
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart', role: 'img', 'aria-label': `Line chart, January 2015 to ${last.label}. The index was rebuilt for months before ${ms[0].label} and published after. It was last at or above 100 the month before ${mon(C.below_100_since)}, reached its lowest point, ${C.low.ecci.toFixed(1)}, in ${mon(C.low.month)}, and stood at ${fmt.idx(last.ecci)} (preliminary) in ${last.label}.` }, host);
      el('rect', { class: 'f-pub', x: x(p0), y: M.t, width: x(N - 1) - x(p0), height: H - M.t - M.b }, svg);
      const g = el('g', { class: 'grid' }, svg);
      for (let v = lo; v <= hi; v += 10) { el('line', { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v) }, g); el('text', { x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v; }
      H0.forEach((d, i) => { const q = parts(d.k); if (q.m === 1 && (!mob || q.y % 3 === 0)) el('text', { x: x(i), y: H - M.b + 20, 'text-anchor': i ? 'middle' : 'start' }, svg).textContent = q.y; });
      const cp = el('clipPath', { id: 'f-clip' }, el('defs', {}, svg)); el('rect', { x: 0, y: y(100), width: W, height: H }, cp);
      el('path', { class: 'f-area', 'clip-path': 'url(#f-clip)', d: `${path(0, N - 1)}L${x(N - 1)} ${y(100)}L${x(0)} ${y(100)}Z` }, svg);
      el('line', { class: 'ref', x1: M.l, x2: W - M.r, y1: y(100), y2: y(100) }, svg);
      el('path', { class: 'line f-old', d: path(0, p0) }, svg); el('path', { class: 'line', d: path(p0, N - 2) }, svg); el('path', { class: 'line line--prelim', d: path(N - 2, N - 1) }, svg);
      const lab = (i, t, dy, a, sub) => { el('circle', { cx: x(i), cy: y(H0[i].v), r: 3.5, fill: 'var(--ink)' }, svg); el('text', { class: 'direct-label', x: x(i), y: y(H0[i].v) + dy, 'text-anchor': a }, svg).textContent = t; if (sub) el('text', { class: 'direct-label sub', x: x(i), y: y(H0[i].v) + dy + 14, 'text-anchor': a }, svg).textContent = sub; };
      lab(at(C.low.month), C.low.ecci.toFixed(1), 22, 'middle', `${shortLabel(C.low.month)}, lowest`);
      const li = at(C.below_100_since) - 1; el('circle', { cx: x(li), cy: y(H0[li].v), r: 3.5, fill: 'var(--ink)' }, svg);
      if (mob) el('text', { class: 'direct-label sub', x: x(li) + 8, y: y(H0[li].v) - 10 }, svg).textContent = `${shortLabel(H0[li].k)}`;
      else { el('text', { class: 'direct-label', x: x(li) + 12, y: y(H0[li].v) - 24 }, svg).textContent = mon(H0[li].k); el('text', { class: 'direct-label sub', x: x(li) + 12, y: y(H0[li].v) - 10 }, svg).textContent = 'last month at 100 or above'; }
      el('circle', { cx: x(N - 1), cy: y(last.ecci), r: 4, fill: 'var(--bg)', stroke: 'var(--ink)', 'stroke-width': 2 }, svg);
      if (mob) el('text', { class: 'direct-label', x: x(N - 1), y: y(last.ecci) - 14, 'text-anchor': 'end' }, svg).textContent = `${fmt.idx(last.ecci)} P`;
      else { el('text', { class: 'direct-label', x: x(N - 1) + 12, y: y(last.ecci) + 2 }, svg).textContent = fmt.idx(last.ecci); el('text', { class: 'direct-label sub', x: x(N - 1) + 12, y: y(last.ecci) + 16 }, svg).textContent = 'Nov 2026 (P)'; }
      const cross = el('line', { class: 'crosshair', y1: M.t, y2: H - M.b }, svg), tip = tooltip(host);
      svg.addEventListener('pointermove', e => { const r = svg.getBoundingClientRect(), i = clamp(Math.round((e.clientX - r.left - M.l) / ((W - M.l - M.r) / (N - 1))), 0, N - 1), d = H0[i]; cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.classList.add('on'); tip.show(`<div class="tt-k">${mon(d.k)} · ${d.p ? (pub.get(d.k).preliminary ? 'Preliminary' : 'Published') : 'Rebuilt'}</div><div class="tt-v">${d.v.toFixed(1)}</div>`, x(i), y(d.v)); });
      svg.addEventListener('pointerleave', () => { cross.classList.remove('on'); tip.hide(); });
    };
    draw(); let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(draw, 160); });
  }

  /* ==========================================================================
     RELEASES PAGE
     ========================================================================== */
  function initReleases(D) {
    const months = D.months, list = months.slice().reverse();
    $('#rel-count').textContent = `${months.length} releases`;
    $('#jump').innerHTML = list.map(m => `<li><a href="#${m.month}"><span>${esc(shortLabel(m.month))}</span><span class="v">${fmt.idx(m.ecci)}${m.preliminary ? ' P' : ''}</span></a></li>`).join('');
    const host = $('#release-list');
    host.innerHTML = list.map((m, n) => `
      <article class="release" id="${m.month}" data-label="Release · ${esc(m.label)}" aria-labelledby="t-${m.month}">
        <div class="release__book" data-i="${months.indexOf(m)}"></div>
        <div class="release__main">
          <span class="mono-label bracket">Release ${months.length - n} of ${months.length}${m.preliminary ? ' · Preliminary' : ''}</span>
          <h2 class="display-l" id="t-${m.month}">${esc(releaseTitle(m))}</h2>
          <div class="meta-row"><span><b>ECCI-EC</b>[${fmt.idx(m.ecci)}]</span><span><b>Change</b>[${fmt.s1(m.change)}]</span><span><b>${m === months[months.length - 1] ? 'Released' : 'Back-calculated'}</b>[${esc(longDate(D.released))}]</span></div>
          <div class="body-copy"><p>${esc(m.release_text)}</p></div>
          ${m.note ? `<div class="note-box"><span class="mono-label bracket">Data note</span>${esc(m.note)}</div>` : ''}
          <div class="pill-row" style="margin-top:22px"><a class="pill" href="index.html#release-${m.month}">+ Open the book +</a></div>
        </div>
        <div class="release__side">${colophon(D, m)}</div>
      </article>`).join('');
    bakeBooks(months, { coverW: 140, spineH: 200, vintage: D.vintage, slot: 'releases' }).then(() => {
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const h = e.target; io.unobserve(h);
      h.appendChild(makeBook(months, +h.dataset.i, { w: 130, h: 191, d: 22 }));
    }), { rootMargin: '400px' }) : null;
    $$('.release__book').forEach(h => io ? io.observe(h) : h.appendChild(makeBook(months, +h.dataset.i, { w: 130, h: 191, d: 22 })));
    });
    const go = i => { const t = document.getElementById(months[i].month); history.replaceState(null, '', '#' + months[i].month); t.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' }); };
    const draw = () => { lineChart($('#chart-line'), D, go).select(months.length - 1); barChart($('#chart-bars'), D, go).select(months.length - 1); };
    draw(); renderTable($('#readings'), D); let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 160); });
    if (location.hash) { const t = document.getElementById(location.hash.slice(1)); t && requestAnimationFrame(() => t.scrollIntoView()); }
  }

  /* ==========================================================================
     BOOT
     ========================================================================== */
  function onScroll() { updateSectionLabel(); updateFills(); }

  function boot() {
    initTheme();
    $$('.fill-words').forEach(splitWords);
    const page = document.body.dataset.page;
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    fetch('data/ecci.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(D => {
        $$('[data-vintage]').forEach(n => { n.textContent = longDate(D.vintage); });
        wearTint(D.months.length - 1);                       // the newest book's colours, until another one is in front
        if (page === 'home') initHome(D);
        if (page === 'releases') initReleases(D);
        if (page === 'methodology') { initFindings(D); initForecast(); }
        onScroll();
      })
      .catch(err => {
        console.error(err);
        const m = $('#load-error');
        if (m) m.hidden = false;
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
