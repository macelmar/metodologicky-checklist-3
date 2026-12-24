/* Čtení kódu modelu z dagitty.net a vykreslení grafu do SVG. Bez knihoven.
   Podporuje: dag/pdag/mag/pag { … }, uzly s atributy [exposure, outcome, latent, adjusted, selected, pos="x,y"],
   hrany -> <- <-> -- a varianty s @, řetězy A -> B -> C, skupiny {A B} -> C, atribut hrany pos, bb="…",
   názvy v uvozovkách. Když mají všechny uzly pos, graf drží rozložení z dagitty.net; jinak se rozloží po vrstvách.
   Kód může přijít v cizím odkazu: parse() nikdy nevyhodí chybu a graf nad limit (MAX_UZLU, MAX_HRAN) odmítne větou. */
'use strict';
window.Dag = (function () {
  const TYPES = ['dag', 'pdag', 'mag', 'pag', 'graph'];
  const OPS = ['<->', '@-@', '@->', '<-@', '@--', '--@', '->', '<-', '--'];
  // značky na koncích hrany „a op b“: [u a, u b]
  const MARKS = {
    '->': ['', 'sipka'], '<-': ['sipka', ''], '<->': ['sipka', 'sipka'], '--': ['', ''],
    '@->': ['kruh', 'sipka'], '<-@': ['sipka', 'kruh'], '@-@': ['kruh', 'kruh'], '@--': ['kruh', ''], '--@': ['', 'kruh'],
  };
  const STOP = '{}[]=,;"';
  const MAX_UZLU = 300, MAX_HRAN = 1500;             // víc stránka nekreslí (podvržený odkaz by ji zastavil)

  function chyba(line, msg) {
    const e = new Error(`Řádek ${line}: ${msg}`);
    e.dag = true;
    return e;
  }

  function tokenize(src) {
    const toks = [];
    let i = 0, line = 1;
    const opAt = (j) => OPS.find((o) => src.startsWith(o, j));
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\n') { line++; i++; continue; }
      if (/\s/.test(ch) || ch === ';') { i++; continue; }
      if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if ('{}[]=,'.includes(ch)) { toks.push({ t: ch, line }); i++; continue; }
      if (ch === '"') {
        let j = i + 1, s = '';
        const start = line;
        while (j < src.length && src[j] !== '"') {
          if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; continue; }
          if (src[j] === '\n') line++;
          s += src[j++];
        }
        if (j >= src.length) throw chyba(start, 'chybí uzavírací uvozovka.');
        toks.push({ t: 'id', v: s, line: start });
        i = j + 1;
        continue;
      }
      const op = opAt(i);
      if (op) { toks.push({ t: 'op', v: op, line }); i += op.length; continue; }
      let j = i;
      while (j < src.length && !/\s/.test(src[j]) && !STOP.includes(src[j]) && !opAt(j)) j++;
      if (j === i) throw chyba(line, `nečekaný znak „${ch}“.`);
      toks.push({ t: 'id', v: src.slice(i, j), line, od: i, po: j });      // od, po jen u názvů bez uvozovek
      i = j;
    }
    return toks;
  }

  /** Kód, který přečte i DAGitty: bez uvozovek bere jen písmena bez diakritiky, číslice, _ a tečku. Nečitelný kód vrátí beze změny. */
  function proDagitty(src) {
    let kod = String(src || ''), toks;
    try { toks = tokenize(kod); } catch (_) { return kod; }
    for (const t of toks.reverse()) if (t.po && /[^0-9a-zA-Z_.]/.test(t.v)) kod = `${kod.slice(0, t.od)}"${t.v}"${kod.slice(t.po)}`;
    return kod;
  }

  function show(t) { return t.t === 'id' || t.t === 'op' ? t.v : t.t; }

  /** Vrátí {graf} nebo {chyba}. graf = {typ, uzly: Map, hrany: [], bb, varovani: []} */
  function parse(src) {
    let toks;
    try { toks = tokenize(String(src || '')); } catch (e) { return { chyba: e.dag ? e.message : 'Kód se nepodařilo přečíst.' }; }
    const g = { typ: 'dag', uzly: new Map(), hrany: [], bb: null, varovani: [] };
    const hrany = new Map();                         // dvojice proměnných → hrana; pozdější zápis nahradí dřívější
    let i = 0;
    const peek = (k = 0) => toks[i + k];
    const lastLine = () => (toks.length ? toks[toks.length - 1].line : 1);
    const next = () => {
      const t = toks[i++];
      if (!t) throw chyba(lastLine(), 'kód končí uprostřed zápisu.');
      return t;
    };
    const expect = (type, what) => {
      const t = next();
      if (t.t !== type) throw chyba(t.line, `čekám ${what}, je tu „${show(t)}“.`);
      return t;
    };
    const uzel = (name) => {
      if (!g.uzly.has(name)) {
        if (g.uzly.size >= MAX_UZLU) throw chyba(lastLine(), `víc než ${MAX_UZLU} proměnných stránka nevykreslí.`);
        g.uzly.set(name, { name, role: new Set(), pos: null });
      }
      return g.uzly.get(name);
    };
    const parsePos = (val, line) => {
      const p = String(val).split(',').map(Number);
      if (p.length !== 2 || p.some((x) => !Number.isFinite(x))) throw chyba(line, `pos="${val}" nejsou dvě čísla.`);
      return p.map((x) => Math.max(-1e6, Math.min(1e6, x)));
    };
    const nodeSet = () => {
      const t = next();
      if (t.t === 'id') { uzel(t.v); return [t.v]; }
      if (t.t === '{') {
        const names = [];
        while (peek() && peek().t === 'id') { const n = next().v; uzel(n); names.push(n); }
        expect('}', '„}“');
        return names;
      }
      throw chyba(t.line, `čekám název proměnné, je tu „${show(t)}“.`);
    };
    const attrs = () => {
      expect('[', '„[“');
      const out = [];
      while (peek() && peek().t !== ']') {
        const k = expect('id', 'název atributu');
        let val = null;
        if (peek() && peek().t === '=') { next(); val = expect('id', 'hodnotu atributu').v; }
        out.push({ k: k.v.toLowerCase(), v: val, line: k.line });
        if (peek() && peek().t === ',') next();
      }
      expect(']', '„]“');
      return out;
    };
    try {
      let closing = false;
      if (peek() && peek().t === 'id' && TYPES.includes(peek().v.toLowerCase()) && peek(1) && peek(1).t === '{') {
        g.typ = next().v.toLowerCase();
        next();
        closing = true;
      }
      while (i < toks.length) {
        const t = peek();
        if (t.t === '}' && closing) {
          next();
          closing = false;
          if (i < toks.length) throw chyba(peek().line, 'za koncovou závorkou „}“ je ještě další text.');
          break;
        }
        if (t.t === 'id' && peek(1) && peek(1).t === '=') {          // atribut grafu, např. bb="…"
          const k = next().v; next();
          const v = expect('id', 'hodnotu').v;
          if (k === 'bb') g.bb = v;
          continue;
        }
        let a = nodeSet();
        if (peek() && peek().t === 'op') {
          const nove = [];
          while (peek() && peek().t === 'op') {
            const op = next().v;
            const b = nodeSet();
            for (const x of a) for (const y of b) {
              if (x === y) throw chyba(t.line, `šipka z „${x}“ vede do ní samé.`);
              const h = { a: x, b: y, op, marks: MARKS[op], pos: null };
              // stejná dvojice může mít vedle šipky i obousměrnou čáru (společnou příčinu), obojí se zachová
              const klic = JSON.stringify([...[x, y].sort(), op === '<->']);
              hrany.delete(klic);
              if (hrany.size >= MAX_HRAN) throw chyba(t.line, `víc než ${MAX_HRAN} šipek stránka nevykreslí.`);
              hrany.set(klic, h);
              nove.push(h);
            }
            a = b;
          }
          if (peek() && peek().t === '[') {
            for (const at of attrs()) if (at.k === 'pos' && at.v != null) for (const h of nove) h.pos = parsePos(at.v, at.line);
          }
        } else if (peek() && peek().t === '[') {
          for (const at of attrs()) {
            for (const n of a) {
              const u = uzel(n);
              if (at.k === 'pos' && at.v != null) u.pos = parsePos(at.v, at.line);
              else if (at.k === 'unobserved') u.role.add('latent');
              else if (['exposure', 'outcome', 'latent', 'adjusted', 'selected'].includes(at.k)) u.role.add(at.k);
            }
          }
        }
      }
      if (closing) throw chyba(lastLine(), 'chybí koncová závorka „}“.');
    } catch (e) { return { chyba: e.dag ? e.message : 'Kód se nepodařilo přečíst.' }; }
    g.hrany = [...hrany.values()];
    if (!g.uzly.size) return { chyba: 'V kódu není žádná proměnná.' };
    const cyklus = findCycle(g);
    if (cyklus) g.varovani.push(`Graf obsahuje cyklus ${cyklus.join(' → ')}. V DAGu cyklus být nesmí.`);
    return { graf: g };
  }

  function directed(g) {
    // hrany se šipkou jen na jednom konci, ve směru šipky
    const out = [];
    for (const h of g.hrany) {
      const [ma, mb] = h.marks;
      if (mb === 'sipka' && ma !== 'sipka') out.push([h.a, h.b]);
      else if (ma === 'sipka' && mb !== 'sipka') out.push([h.b, h.a]);
    }
    return out;
  }

  function findCycle(g) {
    const adj = new Map([...g.uzly.keys()].map((k) => [k, []]));
    for (const [a, b] of directed(g)) adj.get(a).push(b);
    // průchod do hloubky bez rekurze, aby dlouhý řetěz proměnných nepřetekl zásobník
    const stav = new Map();                          // 1 = na cestě, 2 = hotovo
    for (const start of adj.keys()) {
      if (stav.get(start)) continue;
      const cesta = [start], dalsi = [0];
      stav.set(start, 1);
      while (cesta.length) {
        const u = cesta[cesta.length - 1], v = adj.get(u)[dalsi[dalsi.length - 1]++];
        if (v === undefined) { stav.set(u, 2); cesta.pop(); dalsi.pop(); continue; }
        if (stav.get(v) === 1) return cesta.slice(cesta.indexOf(v)).concat(v);
        if (!stav.get(v)) { stav.set(v, 1); cesta.push(v); dalsi.push(0); }
      }
    }
    return null;
  }

  /** Souřadnice uzlů: z pos, nebo po vrstvách podle směru hran. Vrátí 'pos' nebo 'auto'. */
  function layout(g) {
    const nodes = [...g.uzly.values()];
    if (nodes.every((n) => n.pos)) { nodes.forEach((n) => { n.x = n.pos[0]; n.y = n.pos[1]; }); return 'pos'; }
    const names = nodes.map((n) => n.name);
    const edges = directed(g);
    const layer = new Map(names.map((n) => [n, 0]));
    for (let k = 0; k < names.length; k++) {                // nejdelší cesta, cyklus nejvýš n kol
      let changed = false;
      for (const [a, b] of edges) if (layer.get(b) < layer.get(a) + 1) { layer.set(b, layer.get(a) + 1); changed = true; }
      if (!changed) break;
    }
    const layers = [];
    for (const n of names) (layers[layer.get(n)] = layers[layer.get(n)] || []).push(n);
    const order = new Map();
    const neighbours = new Map(names.map((n) => [n, []]));
    for (const h of g.hrany) { neighbours.get(h.a).push(h.b); neighbours.get(h.b).push(h.a); }
    layers.forEach((L) => (L || []).forEach((n, i) => order.set(n, i)));
    for (let sweep = 0; sweep < 4; sweep++) {               // barycentra sousedů omezí křížení hran
      for (const L of layers) {
        if (!L) continue;
        const bc = (n) => {
          const ns = neighbours.get(n).filter((m) => layer.get(m) !== layer.get(n));
          return ns.length ? ns.reduce((s, m) => s + order.get(m), 0) / ns.length : order.get(n);
        };
        L.sort((p, q) => bc(p) - bc(q));
        L.forEach((n, i) => order.set(n, i));
      }
    }
    // šipka přes víc vrstev by v jedné řadě vedla přes jiný název: liché vrstvy se posunou
    const posun = edges.some(([a, b]) => layer.get(b) - layer.get(a) > 1) ? 0.6 : 0;
    for (const n of nodes) {
      const L = layers[layer.get(n.name)];
      n.x = layer.get(n.name);
      n.y = order.get(n.name) - (L.length - 1) / 2 + (n.x % 2) * posun;
    }
    return 'auto';
  }

  const SVGNS = 'http://www.w3.org/2000/svg';
  const NAVY = '#003657', SLATE = '#4A5A66';
  const STYLE = {
    exposure: { fill: '#E5F1DC', stroke: '#2F6B22', badge: 'X' },
    outcome: { fill: '#DFEBF7', stroke: '#1D5A94', badge: 'Y' },
  };
  let markerCount = 0, measureCtx = null;

  function svg(tag, attrs, parent) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    if (parent) parent.appendChild(el);
    return el;
  }

  function textWidthPt(text, sizePt, bold) {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = `${bold ? 'bold ' : ''}${sizePt}pt Arial, "Liberation Sans", Arimo, Helvetica, sans-serif`;
    return measureCtx.measureText(text).width * 0.75;    // px → pt
  }

  function clip(cx, cy, hw, hh, tx, ty) {
    // bod na okraji obdélníku (střed cx, cy; poloviční rozměry hw, hh) ve směru k bodu tx, ty
    const dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return [cx, cy];
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [cx + dx * t, cy + dy * t];
  }

  /** Dlouhý název na nejvýš tři řádky asi po 22 znacích. */
  function zalom(nazev, n = 22) {
    if (nazev.length <= n + 4) return [nazev];
    const radky = [''];
    for (const slovo of nazev.split(' ')) {
      const i = radky.length - 1, spolu = radky[i] ? `${radky[i]} ${slovo}` : slovo;
      if (spolu.length <= n || !radky[i]) radky[i] = spolu; else radky.push(slovo);
    }
    if (radky.length > 3) { radky[2] = radky.slice(2).join(' '); radky.length = 3; }
    return radky.map((r) => (r.length > n + 3 ? r.slice(0, n + 1).trimEnd() + '…' : r));     // celý název je v bublině
  }

  const LEGENDA = [['exposure', 'prediktor (X)'], ['outcome', 'závislá proměnná (Y)'], ['adjusted', 'kontrolovaná'], ['latent', 'neměřená'],
    ['selected', 'určuje, kdo je ve vzorku']];
  /** Vysvětlivky jen k rolím, které v grafu jsou: [role, text]. */
  const legenda = (g) => { const role = new Set([...g.uzly.values()].flatMap((n) => [...n.role])); return LEGENDA.filter(([r]) => role.has(r)); };

  /** Vykreslí graf do <svg>. Tisk: W, H v bodech; web (o.web): W v pixelech, větší písmo a vysvětlivky mimo obrázek; výška se
      řídí obsahem, nejvýš o.maxH (jinak H, aspoň 440). */
  function render(el, g, W, H, o = {}) {
    const k = o.web ? 1.55 : 1;
    while (el.firstChild) el.removeChild(el.firstChild);
    el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const mode = layout(g);
    const nodes = [...g.uzly.values()];
    const FS = 9 * k, NH = 15 * k + (o.web ? 3 : 0), PADX = 6 * k;
    for (const n of nodes) {
      const tucne = n.role.has('exposure') || n.role.has('outcome');
      n.radky = zalom(n.name);
      n.w = Math.max(...n.radky.map((r) => textWidthPt(r, FS, tucne))) + 2 * PADX;
      n.h = NH + (n.radky.length - 1) * FS * 1.2;
    }
    const maxNH = Math.max(...nodes.map((n) => n.h));
    const roles = new Set(nodes.flatMap((n) => [...n.role]));
    const M = 9 * k;
    const legendItems = [];                     // [role, text, x, řádek]; řádky vysvětlivek se plní zleva
    let lx = M, radku = 0;
    for (const [r, text] of o.web ? [] : LEGENDA) {
      if (!roles.has(r)) continue;
      const sirkaPolozky = 18 + textWidthPt(text, 8);
      if (!radku || lx + sirkaPolozky > W - M) { lx = M; radku++; }
      legendItems.push([r, text, lx, radku - 1]);
      lx += sirkaPolozky + 13;
    }
    const legendH = radku ? 3 + 12 * radku : 0;
    const maxW = Math.max(...nodes.map((n) => n.w));
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const rx = maxX - minX, ry = maxY - minY;
    let availW = Math.max(40, W - 2 * M - maxW);
    if (o.web && mode === 'pos' && rx) {               // dva názvy vedle sebe se nesmějí překrýt: obrázek se rozšíří a posouvá do stran
      const s0 = availW / rx;
      let s = s0;
      nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => {
        const dx = Math.abs(a.x - b.x), siroko = (a.w + b.w) / 2 + 34;
        if (dx && Math.abs(a.y - b.y) * s0 < (a.h + b.h) / 2 + 6 && dx * s0 < siroko) s = Math.max(s, siroko / dx);
      }));
      if (s > s0) {
        W = Math.round(Math.min(1100, Math.max(W, rx * s + 2 * M + maxW)));
        availW = Math.max(40, W - 2 * M - maxW);
        el.style.width = `${W}px`;
      }
    }
    if (o.web) {                                       // tolik výšky, kolik graf při dané šířce potřebuje
      const krok = mode === 'auto' ? 2.6 * NH : rx ? availW / rx : ry ? 300 / ry : 0;
      H = Math.round(Math.max(130, Math.min(o.maxH || Math.max(H, 440), ry * krok + 2 * M + maxNH + 14)));
      el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    }
    const availH = Math.max(20, H - 2 * M - maxNH - legendH);
    let sx = rx ? availW / rx : 0, sy = ry ? availH / ry : 0;
    if (mode === 'pos') {
      const s = Math.min(rx ? sx : Infinity, ry ? sy : Infinity);
      sx = sy = Number.isFinite(s) ? s : 0;
    } else {
      sx = Math.min(sx, maxW + 70 * k);                          // vrstvy ne příliš daleko od sebe
      sy = Math.min(sy, 2.6 * NH);
    }
    const ox = M + maxW / 2 + (availW - rx * sx) / 2, oy = M + maxNH / 2 + (availH - ry * sy) / 2;
    const P = (x, y) => [ox + (x - minX) * sx, oy + (y - minY) * sy];
    for (const n of nodes) [n.cx, n.cy] = P(n.x, n.y);

    const id = 'dagm' + (++markerCount);
    const defs = svg('defs', {}, el);
    const mk = svg('marker', { id: id + 's', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: 7 * k, markerHeight: 7 * k,
      markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, defs);
    svg('path', { d: 'M0,0.8 L10,5 L0,9.2 z', fill: NAVY }, mk);
    const mc = svg('marker', { id: id + 'k', viewBox: '0 0 10 10', refX: '5', refY: '5', markerWidth: 6 * k, markerHeight: 6 * k,
      markerUnits: 'userSpaceOnUse', orient: 'auto' }, defs);
    svg('circle', { cx: '5', cy: '5', r: '4', fill: '#fff', stroke: NAVY, 'stroke-width': '1.4' }, mc);

    const gEdges = svg('g', {}, el), gNodes = svg('g', {}, el);
    const byName = g.uzly;
    for (const h of g.hrany) {
      const A = byName.get(h.a), B = byName.get(h.b);
      let ctrl = null;
      if (h.pos) ctrl = P(h.pos[0], h.pos[1]);
      else if (h.marks[0] === 'sipka' && h.marks[1] === 'sipka') {   // obousměrná hrana: oblouk
        const mx = (A.cx + B.cx) / 2, my = (A.cy + B.cy) / 2, dx = B.cx - A.cx, dy = B.cy - A.cy;
        ctrl = [mx - dy * 0.25, my + dx * 0.25];
      }
      const pad = 2.5 * k;
      const tA = ctrl || [B.cx, B.cy], tB = ctrl || [A.cx, A.cy];
      const s = clip(A.cx, A.cy, A.w / 2 + pad, A.h / 2 + pad, tA[0], tA[1]);
      const e = clip(B.cx, B.cy, B.w / 2 + pad, B.h / 2 + pad, tB[0], tB[1]);
      const d = ctrl ? `M${s[0]},${s[1]} Q${ctrl[0]},${ctrl[1]} ${e[0]},${e[1]}` : `M${s[0]},${s[1]} L${e[0]},${e[1]}`;
      const attrs = { d, fill: 'none', stroke: NAVY, 'stroke-width': o.web ? '1.5' : '1' };
      if (h.marks[0] === 'sipka' && h.marks[1] === 'sipka') attrs['stroke-dasharray'] = '3 2';
      const ref = (m) => (m === 'sipka' ? `url(#${id}s)` : m === 'kruh' ? `url(#${id}k)` : null);
      if (ref(h.marks[0])) attrs['marker-start'] = ref(h.marks[0]);
      if (ref(h.marks[1])) attrs['marker-end'] = ref(h.marks[1]);
      svg('path', attrs, gEdges);
    }
    for (const n of nodes) drawNode(gNodes, n, n.cx, n.cy, n.w, n.h, FS);
    // vysvětlivky jen pro role, které v grafu jsou
    for (const [role, text, x, radek] of legendItems) {
      const y = H - M - 4 - 12 * (radku - 1 - radek);
      drawNode(gNodes, { name: '', role: new Set([role]) }, x + 7, y, 14, 9, 6);
      svg('text', { x: x + 18, y: y + 2.8, 'font-size': '8', fill: SLATE }, gNodes).textContent = text;
    }
    return mode;
  }

  function drawNode(parent, n, cx, cy, w, h, fs) {
    const st = STYLE[n.role.has('exposure') ? 'exposure' : n.role.has('outcome') ? 'outcome' : ''] || {};
    const latent = n.role.has('latent'), adjusted = n.role.has('adjusted');
    const attrs = { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: fs >= 12 ? 5 : 3,
      fill: adjusted ? '#D5DCE2' : st.fill || '#fff', stroke: latent ? SLATE : st.stroke || NAVY,
      'stroke-width': st.stroke ? '1.3' : '0.9' };
    if (latent) attrs['stroke-dasharray'] = '2.5 1.8';
    if (n.name) attrs['data-n'] = n.name;              // podle toho stránka pozná, na kterou proměnnou se kliklo
    if (n.role.has('selected')) svg('rect', { ...attrs, x: cx - w / 2 - 2, y: cy - h / 2 - 2, width: w + 4, height: h + 4,
      rx: 4, fill: 'none' }, parent);
    const ram = svg('rect', attrs, parent);
    if (n.name) {
      const radky = n.radky || [n.name];
      if (radky.join(' ') !== n.name) svg('title', {}, ram).textContent = n.name;
      radky.forEach((r, i) => {
        const t = svg('text', { x: cx, y: cy + fs * 0.35 + (i - (radky.length - 1) / 2) * fs * 1.2, 'font-size': fs, 'text-anchor': 'middle',
          fill: latent ? SLATE : NAVY, 'font-weight': st.badge ? 'bold' : 'normal', 'data-n': n.name }, parent);
        t.textContent = r;
      });
    }
    if (st.badge) {
      const r = fs >= 12 ? 7.5 : h >= 12 ? 4.6 : 3.4;
      const bx = cx - w / 2, by = cy - h / 2;
      svg('circle', { cx: bx, cy: by, r, fill: st.stroke }, parent);
      const t = svg('text', { x: bx, y: by + r * 0.42, 'font-size': r * 1.25, 'text-anchor': 'middle', fill: '#fff',
        'font-weight': 'bold' }, parent);
      t.textContent = st.badge;
    }
  }

  return { parse, render, legenda, layout, tokenize, proDagitty };
})();
