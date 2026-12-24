/* Tematická mapa (kvalitativní verze). Dva pohledy na stejná data: Mapa je plocha, na které se pojmy kladou, posouvají a spojují
   (myš, dotyk i klávesnice), Osnova je seznam pojmů a spojení. Obojí jde ovládat bez myši. Hotová mapa je v kartě pod polem
   „Co zatím vidím“ a v přílohách k tisku; tam se pojmy vodorovně stěsnají (na telefonu srovnají
   do šířky), aby písmo zůstalo čitelné.

   Stav: CL.stav.k.tm = { u: [pojem], v: [spojení] }, výchozí hodnoty se neukládají (kratší odkaz).
     pojem    { i: id, n: název, x, y: střed v px, c: barva (index do BARVY, výchozí 0), t: druh (0 téma, 1 ústřední, 2 podtéma) }
     spojení  { z, k: id pojmů, s: 0 čára / 1 šipka k pojmu k / 2 oboustranná, d: 1 = přerušovaná, c: barva (výchozí 6), p: popis } */
'use strict';
window.Mapa = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const PISMO = 'Arial, "Liberation Sans", Helvetica, sans-serif';
  const BARVY = [
    { n: 'modrá', d: '#003657', s: '#E6EDF3' },
    { n: 'červená', d: '#C0283A', s: '#FBE8EA' },
    { n: 'zelená', d: '#2F6B22', s: '#E7F1E3' },
    { n: 'oranžová', d: '#A85400', s: '#FCEEDD' },
    { n: 'fialová', d: '#5E3A8C', s: '#EFE9F6' },
    { n: 'tyrkysová', d: '#006B73', s: '#DFF1F2' },
    { n: 'šedá', d: '#4A5A66', s: '#EEF1F3' },
  ];
  const BARVA_SPOJENI = 6;
  const DRUHY = [
    { n: 'téma', fs: 13.5, b: true, max: 170, px: 12, py: 8, rx: 8 },
    { n: 'ústřední pojem', fs: 15, b: true, max: 210, px: 16, py: 10, rx: 0 },
    { n: 'podtéma', fs: 12, b: false, max: 150, px: 10, py: 6, rx: 5 },
  ];
  const SIPKY = ['čára', 'šipka', 'oběma směry'];
  const ZNACKA = ['—', '→', '↔'];
  const VYBER = '#9A6B00';                         // rámeček vybraného, 4,8 : 1 na bílé
  const FS_POPISU = 12;
  const MAX_NAZEV = 120;
  const hrube = window.matchMedia('(pointer: coarse)');
  let ctx = null;

  // ---------- geometrie ----------
  /** Rozdělí text na řádky do šířky max; slovo delší než řádek se rozdělí. */
  function zalom(text, max, fs, tucne) {
    ctx = ctx || document.createElement('canvas').getContext('2d');
    ctx.font = `${tucne ? 'bold ' : ''}${fs}px ${PISMO}`;
    const slova = [];
    for (let s of String(text).split(/\s+/).filter(Boolean)) {
      while (s.length > 8 && ctx.measureText(s).width > max) {
        let n = s.length - 1;
        while (n > 4 && ctx.measureText(s.slice(0, n)).width > max) n--;
        slova.push(s.slice(0, n));
        s = s.slice(n);
      }
      slova.push(s);
    }
    const radky = [];
    let r = '';
    for (const s of slova) {
      const zkus = r ? r + ' ' + s : s;
      if (ctx.measureText(zkus).width > max && r) { radky.push(r); r = s; } else r = zkus;
    }
    radky.push(r);
    return { radky, w: Math.max(...radky.map((x) => ctx.measureText(x).width)) };
  }

  function rozmer(p) {
    const D = DRUHY[p.t || 0];
    const z = zalom(p.n || '', D.max - 2 * D.px, D.fs, D.b);
    return { D, z, w: Math.max(z.w + 2 * D.px, 44), h: z.radky.length * D.fs * 1.2 + 2 * D.py };
  }
  const rozmery = (m) => new Map(m.u.map((p) => [p.i, rozmer(p)]));

  /** Bod na okraji obdélníku pojmu (střed P, rozměr R) ve směru k bodu k. */
  function okraj(P, R, k) {
    const dx = k.x - P.x, dy = k.y - P.y;
    const t = Math.min(dx ? (R.w / 2 + 3) / Math.abs(dx) : Infinity, dy ? (R.h / 2 + 3) / Math.abs(dy) : Infinity);
    return { x: P.x + dx * t, y: P.y + dy * t };
  }

  /** Kde leží popis spojení: obdélník se středem uprostřed čáry. */
  function mistoPopisu(e, S, E) {
    const z = zalom(e.p, 150, FS_POPISU, false);
    return { z, x: (S.x + E.x) / 2, y: (S.y + E.y) / 2, w: z.w + 10, h: z.radky.length * FS_POPISU * 1.2 + 4 };
  }

  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }

  function popisky(parent, cx, cy, radky, fs, attrs) {
    const t = el('text', { x: cx, y: cy - radky.length * fs * 0.6 + fs * 0.95, 'font-size': fs, 'text-anchor': 'middle', ...attrs }, parent);
    radky.forEach((r, i) => { const s = el('tspan', { x: cx, dy: i ? fs * 1.2 : 0 }, t); s.textContent = r; });
    return t;
  }

  /** Nakreslí mapu do <svg>. o.editor přidá prvky pro klikání (o.cil = šířka citlivé plochy čar), o.vyber zvýrazní vybraný
      pojem {u} nebo spojení {e}. Vrátí obdélník, který mapa zabírá. */
  function kresli(svg, m, o = {}) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute('font-family', PISMO);
    const P = new Map(m.u.map((p) => [p.i, p]));
    const R = rozmery(m);
    const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
    const rozsir = (x1, y1, x2, y2) => {
      box.x1 = Math.min(box.x1, x1); box.y1 = Math.min(box.y1, y1); box.x2 = Math.max(box.x2, x2); box.y2 = Math.max(box.y2, y2);
    };
    const gS = el('g', {}, svg), gU = el('g', {}, svg), gP = el('g', {}, svg);
    const vyber = o.vyber || {};

    m.v.forEach((e, idx) => {
      const A = P.get(e.z), B = P.get(e.k);
      if (!A || !B || A === B) return;
      const S = okraj(A, R.get(A.i), B), E = okraj(B, R.get(B.i), A);
      const delka = Math.hypot(E.x - S.x, E.y - S.y);
      if (delka < 4) return;
      const ux = (E.x - S.x) / delka, uy = (E.y - S.y) / delka;
      const barva = BARVY[e.c == null ? BARVA_SPOJENI : e.c].d;
      const hrana = o.editor ? { 'data-hrana': idx, class: 'mapa-hrana' } : {};
      const g = el('g', hrana, gS);
      const hroty = [];
      const hrot = (tip, sx, sy) => {          // (sx, sy) = jednotkový směr k hrotu
        const bx = tip.x - sx * 10, by = tip.y - sy * 10;
        hroty.push(`${tip.x},${tip.y} ${bx - sy * 5},${by + sx * 5} ${bx + sy * 5},${by - sx * 5}`);
        return { x: tip.x - sx * 8, y: tip.y - sy * 8 };
      };
      const s = e.s || 0;
      const S2 = s === 2 ? hrot(S, -ux, -uy) : S;
      const E2 = s >= 1 ? hrot(E, ux, uy) : E;
      const cela = `M${S.x},${S.y} L${E.x},${E.y}`;
      if (vyber.e === idx) el('path', { d: cela, stroke: VYBER, 'stroke-width': 9, 'stroke-opacity': 0.4, 'stroke-linecap': 'round' }, g);
      const cara = { d: `M${S2.x},${S2.y} L${E2.x},${E2.y}`, stroke: barva, 'stroke-width': 1.7, fill: 'none' };
      if (e.d) cara['stroke-dasharray'] = '6 4';
      el('path', cara, g);
      for (const body of hroty) el('polygon', { points: body, fill: barva }, g);
      if (o.editor) el('path', { d: cela, stroke: '#000', 'stroke-opacity': 0, 'stroke-width': o.cil || 14, 'pointer-events': 'stroke' }, g);
      if (e.p) {
        const r = mistoPopisu(e, S, E);
        const gp = el('g', hrana, gP);
        el('rect', { x: r.x - r.w / 2, y: r.y - r.h / 2, width: r.w, height: r.h, rx: 3, fill: '#fff', 'fill-opacity': 0.94 }, gp);
        popisky(gp, r.x, r.y, r.z.radky, FS_POPISU, { fill: barva });
        rozsir(r.x - r.w / 2, r.y - r.h / 2, r.x + r.w / 2, r.y + r.h / 2);
      }
    });

    for (const p of m.u) {
      const r = R.get(p.i), t = p.t || 0, B = BARVY[p.c || 0];
      const x = p.x - r.w / 2, y = p.y - r.h / 2;
      const rx = t === 1 ? r.h / 2 : r.D.rx;
      const g = el('g', o.editor ? { 'data-uzel': p.i, class: 'mapa-uzel' } : {}, gU);
      if (vyber.u === p.i) {
        el('rect', { x: x - 5, y: y - 5, width: r.w + 10, height: r.h + 10, rx: rx + 4, fill: 'none', stroke: VYBER, 'stroke-width': 3 }, g);
      }
      el('rect', { x, y, width: r.w, height: r.h, rx, fill: t === 1 ? B.d : t === 2 ? '#fff' : B.s, stroke: B.d,
        'stroke-width': t === 2 ? 1.2 : 1.6 }, g);
      popisky(g, p.x, p.y, r.z.radky, r.D.fs, { fill: t === 1 ? '#fff' : B.d, 'font-weight': r.D.b ? 'bold' : 'normal' });
      rozsir(x, y, x + r.w, y + r.h);
    }
    return box;
  }

  // ---------- mapa bez ovládání (karta v listu, příloha) ----------
  /** Kolikrát se překrývají pojmy mezi sebou a s popisy spojení. */
  function prekryvy(m, R) {
    const P = new Map(m.u.map((p) => [p.i, p]));
    const ramy = m.u.map((p) => ({ x: p.x, y: p.y, w: R.get(p.i).w + 12, h: R.get(p.i).h + 8 }));
    const popisy = m.v.filter((e) => e.p && P.has(e.z) && P.has(e.k) && e.z !== e.k)
      .map((e) => { const A = P.get(e.z), B = P.get(e.k); return mistoPopisu(e, okraj(A, R.get(A.i), B), okraj(B, R.get(B.i), A)); });
    const pres = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
    let n = 0;
    ramy.forEach((a, i) => { for (let j = i + 1; j < ramy.length; j++) if (pres(a, ramy[j])) n++; for (const b of popisy) if (pres(a, b)) n++; });
    return n;
  }
  /** Přiblíží pojmy vodorovně k sobě, aby se mapa vešla na šířku a písmo se nemuselo zmenšit. Pojmy, které by se začaly překrývat,
      odsune do stran; když to nejde, zůstane mapa širší a posouvá se. */
  function stesnej(m, sirka) {
    const R = rozmery(m), W = (p) => R.get(p.i).w, H = (p) => R.get(p.i).h;
    const sirkaMapy = (x) => Math.max(...x.u.map((p) => p.x + W(p) / 2)) - Math.min(...x.u.map((p) => p.x - W(p) / 2)) + 28;
    if (m.u.length > 150 || sirkaMapy(m) <= sirka) return m;
    const bylo = prekryvy(m, R);
    let nej = m;
    for (let k = 0.95; k > 0.4 && sirkaMapy(nej) > sirka; k -= 0.05) {
      const n = { v: m.v, u: m.u.map((p) => ({ ...p, x: p.x * k })) };
      for (let kolo = 0; kolo < 30; kolo++) {
        let hnul = false;
        n.u.forEach((a, i) => n.u.slice(i + 1).forEach((b, j) => {
          const chybi = (W(a) + W(b)) / 2 + 13 - Math.abs(a.x - b.x);
          if (chybi <= 0.5 || Math.abs(a.y - b.y) >= (H(a) + H(b)) / 2 + 8) return;
          const vlevo = m.u[i].x <= m.u[i + 1 + j].x ? 1 : -1;      // pořadí zleva doprava zůstane
          a.x -= vlevo * chybi / 2; b.x += vlevo * chybi / 2;
          hnul = true;
        }));
        if (!hnul) break;
      }
      if (prekryvy(n, R) <= bylo && sirkaMapy(n) < sirkaMapy(nej)) nej = n;
    }
    return nej;
  }
  /** Kolik spojení vede přes pojem, ke kterému nepatří. */
  function caryPresPojmy(m, R) {
    const P = new Map(m.u.map((p) => [p.i, p]));
    let n = 0;
    for (const e of m.v) {
      const A = P.get(e.z), B = P.get(e.k);
      if (!A || !B) continue;
      for (const p of m.u) {
        if (p === A || p === B) continue;
        let od = 0, po = 1;                           // část úsečky uvnitř obdélníku pojmu
        for (const [a, d, s, pul] of [[A.x, B.x - A.x, p.x, R.get(p.i).w / 2 + 4], [A.y, B.y - A.y, p.y, R.get(p.i).h / 2 + 4]]) {
          if (Math.abs(d) < 0.01) { if (Math.abs(a - s) > pul) po = -1; continue; }
          const t1 = (s - pul - a) / d, t2 = (s + pul - a) / d;
          od = Math.max(od, Math.min(t1, t2)); po = Math.min(po, Math.max(t1, t2));
        }
        if (od < po) n++;
      }
    }
    return n;
  }
  /** Úzké rozvržení (telefon): pojmy se srovnají do šířky sirka a kde by se překrývaly, posunou se pod sebe. Pořadí shora dolů
      zůstane; do stran se pojem pohne ještě tehdy, když tím přestane ležet na cizím spojení. */
  function zuzit(m, sirka) {
    const R = rozmery(m), W = (p) => R.get(p.i).w, H = (p) => R.get(p.i).h, uvnitr = sirka - 28;
    if (!m.u.length || m.u.length > 150) return m;
    const xs = m.u.map((p) => p.x), x0 = Math.min(...xs), rozpeti = Math.max(...xs) - x0;
    if (rozpeti + Math.max(...m.u.map(W)) <= uvnitr) return m;
    const cena = (n) => 5 * prekryvy(n, R) + caryPresPojmy(n, R);
    let nej = null, nejCena = Infinity;
    for (const k of [1, 1.25, 1.5, 1.8, 2.2]) {
      const u = m.u.map((p) => ({ ...p, x: (rozpeti ? (p.x - x0) / rozpeti - 0.5 : 0) * Math.max(0, uvnitr - W(p)), y: p.y * k }))
        .sort((a, b) => a.y - b.y || a.x - b.x);
      for (let kolo = 0; kolo < 200; kolo++) {
        let hnul = false;
        u.forEach((a, i) => u.slice(i + 1).forEach((b) => {
          const chybi = (H(a) + H(b)) / 2 + 16 - Math.abs(b.y - a.y);
          if (chybi <= 0.5 || Math.abs(a.x - b.x) >= (W(a) + W(b)) / 2 + 10) return;
          const dolu = b.y >= a.y ? 1 : -1;
          a.y -= dolu * chybi / 2; b.y += dolu * chybi / 2;
          hnul = true;
        }));
        if (!hnul) break;
      }
      const n = { v: m.v, u };
      let c = cena(n);
      for (let kolo = 0; kolo < 3 && c && u.length <= 40; kolo++) {
        const pred = c;
        for (const p of u) {
          const doma = p.x, dosah = Math.max(0, uvnitr - W(p)) / 2;
          let nejX = doma;
          for (const s of [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]) {
            p.x = s * dosah;
            const c2 = cena(n);
            if (c2 < c) { c = c2; nejX = p.x; }
          }
          p.x = nejX;
        }
        if (c === pred) break;
      }
      c += 2 * k;                                     // o něco horší křížení je lepší než mapa přes tři obrazovky
      if (c < nejCena) { nej = n; nejCena = c; }
    }
    // zbytečně velké svislé mezery se stáhnou, dokud tím nevznikne nové překrytí
    const mez = cena(nej), nizsi = [0.5, 0.6, 0.7, 0.8, 0.9].map((f) => ({ v: m.v, u: nej.u.map((p) => ({ ...p, y: p.y * f })) })).find((n) => cena(n) <= mez);
    return nizsi || nej;
  }
  /** Nakreslí mapu ve skutečné velikosti do šířky sirka; uzka = radši mapu protáhne dolů, než by se posouvala do stran.
      Vrátí její rozměry a vodorovný střed ústředního pojmu. */
  function staticka(svg, mapa, sirka, { uzka = false } = {}) {
    const m = uzka ? zuzit(mapa, sirka) : stesnej(mapa, sirka);
    const b = kresli(svg, m);
    const w = Math.ceil(b.x2 - b.x1 + 28), v = Math.ceil(b.y2 - b.y1 + 28);
    svg.setAttribute('viewBox', `${b.x1 - 14} ${b.y1 - 14} ${w} ${v}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', v);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Tematická mapa: ${pocty(mapa)}`);
    const stred = m.u.find((p) => p.t === 1);
    return { w, v, stred: stred ? stred.x - b.x1 + 14 : w / 2 };
  }
  const pocty = (m) => `${CL.tvar(m.u.length, 'pojem', 'pojmy', 'pojmů')}, ${CL.tvar(m.v.length, 'spojení', 'spojení', 'spojení')}`;

  // ---------- stav ----------
  /** Data z odkazu mohou mít chybějící klíče i špatné typy: projde jen to, co jde nakreslit. */
  function ocisti(tm) {
    const seznam = (x, max) => (Array.isArray(x) ? x : []).filter((y) => y && typeof y === 'object').slice(0, max);
    const cislo = (x, jinak) => (Number.isFinite(x) ? Math.max(-5000, Math.min(5000, x)) : jinak);
    const index = (x, pocet) => (Number.isInteger(x) && x >= 0 && x < pocet ? x : 0);
    const text = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '').replace(/\s+/g, ' ').trim();
    const ids = new Set();
    const u = seznam(tm && tm.u, 300).map((p, j) => {
      let i = text(p.i).slice(0, 20) || `x${j}`;
      while (ids.has(i)) i += 'x';
      ids.add(i);
      return { i, n: text(p.n).slice(0, 300) || 'bez názvu', x: cislo(p.x, 120 + (j % 5) * 190), y: cislo(p.y, 60 + Math.floor(j / 5) * 80),
        c: index(p.c, BARVY.length), t: index(p.t, DRUHY.length) };
    });
    const v = seznam(tm && tm.v, 800).map((e) => ({ z: text(e.z), k: text(e.k), s: index(e.s, 3), d: e.d ? 1 : 0,
      c: e.c == null ? BARVA_SPOJENI : index(e.c, BARVY.length), p: text(e.p).slice(0, 300) }))
      .filter((e) => e.z !== e.k && ids.has(e.z) && ids.has(e.k));
    return { u, v };
  }
  const nacti = (v) => ocisti(CL.stav[v].tm);

  function zapis(v, m) {
    const u = m.u.filter((p) => p.n.trim()).map((p) => {
      const o = { i: p.i, n: p.n.trim(), x: Math.round(p.x), y: Math.round(p.y) };
      if (p.c) o.c = p.c;
      if (p.t) o.t = p.t;
      return o;
    });
    const ids = new Set(u.map((p) => p.i));
    const hr = m.v.filter((e) => ids.has(e.z) && ids.has(e.k)).map((e) => {
      const o = { z: e.z, k: e.k };
      if (e.s) o.s = e.s;
      if (e.d) o.d = 1;
      if (e.c != null && e.c !== BARVA_SPOJENI) o.c = e.c;
      if (e.p && e.p.trim()) o.p = e.p.trim();
      return o;
    });
    CL.nastavData(v, 'tm', u.length ? { u, v: hr } : null);
  }

  const noveId = (m) => { let n = m.u.length + 1; while (m.u.some((p) => p.i === 'p' + n.toString(36))) n++; return 'p' + n.toString(36); };
  const jsouSpojene = (m, a, b) => m.v.findIndex((e) => (e.z === a && e.k === b) || (e.z === b && e.k === a));

  /** Pořadí pojmů v osnově: ústřední, témata se svými podtématy, zbylá podtémata. Vrátí [{ p, pod: true u podtématu tématu }]. */
  function poradi(m) {
    const out = [], hotove = new Set();
    const pridej = (p, pod) => { if (!hotove.has(p.i)) { hotove.add(p.i); out.push({ p, pod }); } };
    for (const p of m.u) if (p.t === 1) pridej(p, false);
    for (const p of m.u) {
      if (p.t) continue;
      pridej(p, false);
      for (const q of m.u) if (q.t === 2 && jsouSpojene(m, p.i, q.i) >= 0) pridej(q, true);
    }
    for (const p of m.u) pridej(p, false);
    return out;
  }

  /** Mapa jako text: pro pole „Co zatím vidím“ a pro odečítač obrazovky. Témata s podtématy, pak ostatní spojení. */
  function osnova(m) {
    const P = new Map(m.u.map((p) => [p.i, p]));
    const druh = (id) => (P.get(id) || {}).t || 0;
    const radky = [];
    const pouzite = new Set();
    for (const p of m.u) if (p.t === 1) radky.push(`Ústřední pojem: ${p.n}`);
    for (const p of m.u) {
      if (p.t) continue;
      const pod = [];
      m.v.forEach((e, i) => {
        const jiny = e.z === p.i ? e.k : e.k === p.i ? e.z : null;
        if (jiny && druh(jiny) === 2) { pod.push(P.get(jiny).n); pouzite.add(i); }
      });
      radky.push(p.n + (pod.length ? `: ${pod.join(', ')}` : ''));
    }
    const volne = m.u.filter((p) => p.t === 2 && !m.v.some((e, i) => pouzite.has(i) && (e.z === p.i || e.k === p.i)));
    if (volne.length) radky.push('Další podtémata: ' + volne.map((p) => p.n).join(', '));
    m.v.forEach((e, i) => {
      const a = P.get(e.z), b = P.get(e.k);
      if (pouzite.has(i) || !a || !b) return;
      if ((a.t === 1 || b.t === 1) && !e.s && !e.p) return;     // čára od ústředního pojmu jen řadí téma pod něj
      radky.push(`${a.n} ${ZNACKA[e.s || 0]} ${b.n}${e.p ? ': ' + e.p : ''}`);
    });
    return radky.join('\n');
  }

  /** Nejbližší místo k bodu, kde se nový pojem nepřekrývá s ostatními. */
  function volneMisto(m, novy, bod) {
    const R = rozmery(m), r = rozmer(novy);
    const volno = (x, y) => !m.u.some((p) => p !== novy && Math.abs(p.x - x) < (R.get(p.i).w + r.w) / 2 + 16 && Math.abs(p.y - y) < (R.get(p.i).h + r.h) / 2 + 16);
    for (let d = 0; d < 1600; d += 30) {
      for (let k = 0; k < (d ? 16 : 1); k++) {
        const x = bod.x + d * 1.5 * Math.cos(k * Math.PI / 8), y = bod.y + d * Math.sin(k * Math.PI / 8);
        if (volno(x, y)) return { x: Math.round(x), y: Math.round(y) };
      }
    }
    return bod;
  }
  const stredMapy = (m) => {
    if (!m.u.length) return { x: 200, y: 120 };
    const s = m.u.find((p) => p.t === 1);
    return s ? { x: s.x, y: s.y } : { x: m.u.reduce((a, p) => a + p.x, 0) / m.u.length, y: m.u.reduce((a, p) => a + p.y, 0) / m.u.length };
  };
  /** Přidá do mapy témata z jiného nástroje na volná místa (Od úryvku k tématu). */
  function pridejPojmy(v, nazvy) {
    const m = nacti(v);
    const mam = new Set(m.u.map((p) => p.n.toLocaleLowerCase('cs')));
    for (const n of nazvy) {
      if (mam.has(n.toLocaleLowerCase('cs'))) continue;
      const p = { i: noveId(m), n, x: 0, y: 0, c: 0, t: 0 };
      Object.assign(p, volneMisto(m, p, stredMapy(m)));
      m.u.push(p);
    }
    zapis(v, m);
  }

  // ---------- editor ----------
  let naposled = 'mapa';               // naposledy otevřený pohled (jen do zavření stránky)

  function upravit(v) {
    let m = nacti(v);
    let vyber = null;                  // { u: id } nebo { e: index spojení }
    let spojuji = null;                // id pojmu, ke kterému se právě přidávají spojení
    let cerstvy = null;                // právě přidaný pojem: další klik do plochy přidá další
    let sipkaNovych = 0, barvaNovych = 0;
    let historie = [];
    let vstup = null;                  // otevřené pole pro název pojmu na ploše
    let zpusob = hrube.matches ? 'dotyk' : 'mys';     // podle posledního ovládání se mění nápověda: mys, dotyk, klavesy
    let pohled = { x: 0, y: 0, z: 1 }, celaMapa = true;
    let osnovaVidet = naposled === 'osnova';
    const otevrene = new Set();        // pojmy, u kterých jsou v osnově rozbalená spojení
    const ulozit = N.prubezne(() => zapis(v, m));

    const box = h('div', { class: 'mapa-editor' });
    const hlavni = h('div', { class: 'mapa-hlavni' }, box);
    const zalozky = h('div', { class: 'mapa-zalozky', role: 'tablist', 'aria-label': 'Pohled' }, hlavni);
    const zpet = CL.tlacitko('Vrátit', 'zpet', hlavni, 'mapa-zpet');
    zpet.title = 'Vrátit poslední změnu (Ctrl+Z)';
    zpet.setAttribute('aria-label', 'Vrátit poslední změnu');
    const dalsi = h('details', { class: 'nabidka mapa-dalsi' });
    h('summary', { text: 'Další' }, dalsi);
    const dalsiObsah = h('div', { class: 'nabidka-obsah' }, dalsi);
    // klik na jeden pojem a pak na druhý je spojí, jako v editoru DAGitty; vypnuté, dokud si to člověk nezapne (na telefonu v nabídce Další)
    const popisKlikani = h('label', { class: 'volba mapa-klikani' }, window.innerWidth < 900 ? dalsiObsah : hlavni);
    const klikani = h('input', { type: 'checkbox' }, popisKlikani);
    h('span', { text: hrube.matches ? 'Spojovat ťukáním' : 'Spojovat klikáním' }, popisKlikani);
    popisKlikani.title = `${hrube.matches ? 'Ťuknutí' : 'Klik'} na jeden pojem a potom na druhý je spojí`;
    klikani.checked = CL.lsGet('mapa-klikani') === '1';
    klikani.addEventListener('change', () => { CL.lsSet('mapa-klikani', klikani.checked ? '1' : '0'); cerstvy = null; napoveda.textContent = popisNapovedy(); });
    hlavni.appendChild(dalsi);
    const doPole = h('button', { type: 'button', text: 'Vložit pojmy do pole „Co zatím vidím“' }, dalsiObsah);
    const smazatVse = h('button', { type: 'button', class: 'maze', text: 'Smazat celou mapu' }, dalsiObsah);
    const hotovo = h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, hlavni);

    // pohled Mapa: plocha, zvětšení, nápověda, lišta vybraného pojmu nebo spojení
    const panelM = h('div', { class: 'mapa-panel', role: 'tabpanel', id: 'mapa-panel-m', 'aria-labelledby': 'mapa-zalozka-m' }, box);
    const ram = h('div', { class: 'mapa-ram' }, panelM);
    const platno = h('div', { class: 'mapa-platno', tabindex: '0', role: 'application', 'aria-label': 'Plocha tematické mapy',
      'aria-describedby': 'mapa-napoveda' }, ram);
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'mapa-edit-svg');
    platno.appendChild(svg);
    const prazdna = h('p', { class: 'mapa-prazdna' }, platno);
    const zoom = h('div', { class: 'mapa-zoom', role: 'group', 'aria-label': 'Zvětšení' }, ram);
    const mensi = h('button', { type: 'button', text: '−', 'aria-label': 'Zmenšit' }, zoom);
    const vetsi = h('button', { type: 'button', text: '+', 'aria-label': 'Zvětšit' }, zoom);
    const cela = h('button', { type: 'button', text: 'Celá mapa' }, zoom);
    const napoveda = h('p', { class: 'mapa-napoveda', id: 'mapa-napoveda', role: 'status' }, panelM);
    const lista = h('div', { class: 'mapa-lista', role: 'group', 'aria-label': 'Úpravy vybraného' }, panelM);
    // pohled Osnova
    const panelO = h('div', { class: 'mapa-panel mapa-osnova', role: 'tabpanel', id: 'mapa-panel-o', 'aria-labelledby': 'mapa-zalozka-o' }, box);
    const zalozka = (id, text) => h('button', { type: 'button', role: 'tab', id: `mapa-zalozka-${id}`, 'aria-controls': `mapa-panel-${id}`, text }, zalozky);
    const zalM = zalozka('m', 'Mapa'), zalO = zalozka('o', 'Osnova');

    const najdi = (id) => m.u.find((p) => p.i === id);
    const spojeni = (id) => m.v.map((e, i) => ({ e, i })).filter(({ e }) => e.z === id || e.k === id);
    const jmeno = (id) => (najdi(id) || {}).n || '';

    // ---------- kroky zpět ----------
    let oznameno = false;
    function zapamatuj() {
      if (oznameno) { CL.zprava(''); oznameno = false; }          // „Vrátit zpět“ v oznámení platí jen pro poslední smazání
      historie.push(JSON.stringify(m));
      if (historie.length > 80) historie.shift();
      zpet.disabled = false;
    }
    function vratit() {
      if (vstup) zavriVstup(false);
      if (!historie.length) return;
      if (oznameno) { CL.zprava(''); oznameno = false; }
      m = JSON.parse(historie.pop());
      vyber = spojuji = cerstvy = null;
      ulozit();
      obnov();
      if (!box.contains(document.activeElement) || document.activeElement.disabled) naFokus();
    }
    const naFokus = () => (osnovaVidet ? panelO.querySelector('input') : platno).focus({ preventScroll: true });

    // ---------- pohled na plochu ----------
    const Z_MIN = 0.2, Z_MAX = 2.5;
    function nastavPohled() {
      const { x, y, z } = pohled, W = platno.clientWidth, H = platno.clientHeight;
      if (!W || !H) return;
      svg.setAttribute('viewBox', `${x} ${y} ${W / z} ${H / z}`);
      platno.style.backgroundPosition = `${-x * z}px ${-y * z}px`;
      platno.style.backgroundSize = `${20 * z}px ${20 * z}px`;
      mensi.disabled = z <= Z_MIN;
      vetsi.disabled = z >= Z_MAX;
      if (vstup) umistiVstup();
    }
    function ukazCelou() {
      const W = platno.clientWidth, H = platno.clientHeight;
      celaMapa = true;
      if (!W || !H) return;
      if (!m.u.length) pohled = { x: 0, y: 0, z: 1 };
      else {
        const b = kresli(document.createElementNS(SVGNS, 'svg'), m);
        const okrajW = W < 600 ? 12 : 32, dole = 60;                // dole místo pro tlačítka zvětšení
        const bw = b.x2 - b.x1, bh = b.y2 - b.y1;
        const z = Math.max(Z_MIN, Math.min(1, (W - 2 * okrajW) / bw, (H - okrajW - dole) / bh));
        pohled = { z, x: b.x1 - (W / z - bw) / 2, y: b.y1 - (H / z - (dole - okrajW) / z - bh) / 2 };
      }
      prekresli();
    }
    /** Změní zvětšení k-krát; bod (sx, sy) na obrazovce zůstane na místě. */
    function zvetsi(k, sx = platno.clientWidth / 2, sy = platno.clientHeight / 2) {
      const z = Math.max(Z_MIN, Math.min(Z_MAX, pohled.z * k));
      pohled = { z, x: pohled.x + sx / pohled.z - sx / z, y: pohled.y + sy / pohled.z - sy / z };
      celaMapa = false;
      prekresli();
    }
    /** Posune plochu, aby byl pojem celý vidět. */
    function ukazPojem(p) {
      const r = rozmer(p), { z } = pohled, W = platno.clientWidth, H = platno.clientHeight, o = 12;
      const x1 = (p.x - r.w / 2 - pohled.x) * z, x2 = x1 + r.w * z, y1 = (p.y - r.h / 2 - pohled.y) * z, y2 = y1 + r.h * z;
      let dx = 0, dy = 0;
      if (x1 < o || r.w * z > W - 2 * o) dx = x1 - o; else if (x2 > W - o) dx = x2 - W + o;
      if (y1 < o || r.h * z > H - 2 * o) dy = y1 - o; else if (y2 > H - o) dy = y2 - H + o;
      if (!dx && !dy) return;
      pohled = { z, x: pohled.x + dx / z, y: pohled.y + dy / z };
      celaMapa = false;
      nastavPohled();
    }

    function prekresli() {
      kresli(svg, m, { editor: true, vyber: vyber || (spojuji ? { u: spojuji } : null), cil: (hrube.matches ? 30 : 14) / Math.min(1.2, pohled.z) });
      prazdna.hidden = !!m.u.length;
      prazdna.textContent = `${zpusob === 'dotyk' ? 'Ťukněte' : 'Klikněte'} sem a napište název prvního pojmu`;
      nastavPohled();
    }

    // ---------- nápověda ----------
    /** Rámeček fokusu kolem celé plochy se ukazuje jen při ovládání z klávesnice. */
    function nastavZpusob(x) { zpusob = x; box.classList.toggle('klavesnici', x === 'klavesy'); }
    function popisNapovedy() {
      const jak = (mys, dotyk, klavesy) => ({ mys, dotyk, klavesy }[zpusob]);
      if (vstup) return jak('Napište název a potvrďte ho klávesou Enter.', 'Napište název pojmu a potvrďte ho.', 'Napište název. Enter ho potvrdí, Esc zruší.');
      if (spojuji) {
        const n = `„${jmeno(spojuji)}“`;
        return jak(`Klikněte na pojem, se kterým ${n} souvisí. Můžete jich vybrat víc za sebou.`,
          `Ťukněte na pojem, se kterým ${n} souvisí. Můžete jich vybrat víc za sebou.`,
          'Vyberte pojem v seznamu a stiskněte Spojit. Esc spojování ukončí.');
      }
      if (vyber && vyber.u) {
        const p = najdi(vyber.u), n = `„${p.n}“`;
        if (klikani.checked && m.u.length > 1 && zpusob !== 'klavesy') return `${jak('Klikněte', 'Ťukněte')} na pojem, se kterým ${n} souvisí, a spojí se. Výběr zrušíte ${jak('kliknutím', 'ťuknutím')} do prázdného místa.`;
        if (cerstvy === p.i && zpusob !== 'klavesy') return `Pojem ${n} je přidaný. Další přidáte ${jak('kliknutím', 'ťuknutím')} do prázdného místa.`;
        return jak(`Vybraný pojem ${n} přesunete tažením a přejmenujete dvojklikem.`,
          `Vybraný pojem ${n} přesunete tažením. Výběr zrušíte ťuknutím do prázdného místa.`,
          `Vybraný pojem ${n} (${DRUHY[p.t].n}, ${CL.tvar(spojeni(p.i).length, 'spojení', 'spojení', 'spojení')}): šipky ho posunou, Enter přejmenuje, ` +
          'S spojí, Delete smaže, Esc zruší výběr.');
      }
      if (vyber) { const e = m.v[vyber.e]; return `Vybrané spojení: „${jmeno(e.z)}“ ${ZNACKA[e.s]} „${jmeno(e.k)}“.`; }
      if (klikani.checked && m.u.length > 1 && zpusob !== 'klavesy') return `Dva pojmy spojíte ${jak('kliknutím', 'ťuknutím')} na jeden a potom na druhý. ${jak('Kliknutím', 'Ťuknutím')} do prázdného místa přidáte nový.`;
      if (!m.u.length) return jak('Klikněte do plochy a napište název pojmu.', 'Ťukněte do plochy a napište název pojmu.', 'Klávesou N přidáte první pojem.');
      return jak('Kliknutím do prázdného místa přidáte pojem, kliknutím na pojem nebo spojení ho vyberete. Plochu posunete tažením.',
        'Ťukněte do plochy a přidáte pojem. Pojem i spojení ťuknutím vyberete.',
        'Mezerník vybírá pojmy, N přidá nový. Šipky posouvají plochu, + a − mění zvětšení.');
    }

    // ---------- lišta pod plochou: co jde udělat s vybraným ----------
    let listaKdy = 0, listaCo = '';
    function skupina(nadpis, trida = '') {
      const g = h('div', { class: ('mapa-skupina ' + trida).trim(), role: 'group', 'aria-label': nadpis || null }, lista);
      if (nadpis) h('span', { text: nadpis, 'aria-hidden': 'true' }, g);
      return g;
    }
    function tlacitko(g, klic, text, akce, attrs = {}) {
      const b = h('button', { type: 'button', text, 'data-klic': klic, ...attrs }, g);
      // fokus zůstane v poli pro název: jinak by jeho opuštění přestavělo lištu dřív, než klik doběhne
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        if (zpusob === 'dotyk' && Date.now() - listaKdy < 350) return;       // druhé ťuknutí na pojem, přes který se lišta právě ukázala
        if (vstup) zavriVstup(true);
        akce();
      });
      return b;
    }
    function barvy(nadpis, ted, akce) {
      const g = skupina(nadpis, 'mapa-barvy');
      BARVY.forEach((B, i) => {
        const b = tlacitko(g, `barva-${i}`, '', () => akce(i), { class: 'mapa-barva', title: B.n, 'aria-label': B.n, 'aria-pressed': String(i === ted) });
        h('i', {}, b).style.background = B.d;
      });
    }
    function sipky(nadpis, ted, akce) {
      const g = skupina(nadpis, 'mapa-volby');
      SIPKY.forEach((n, i) => tlacitko(g, `sipka-${i}`, `${ZNACKA[i]} ${n}`, () => akce(i), { 'aria-pressed': String(i === ted) }));
      return g;
    }
    function uprav(fn) {
      zapamatuj();
      fn();
      if (JSON.stringify(m) === historie[historie.length - 1]) historie.pop(); else ulozit();     // klik na už zvolenou možnost nic nemění
      obnov();
    }

    function obnovListu() {
      const mel = lista.contains(document.activeElement) ? document.activeElement.dataset.klic : null;
      const co = spojuji ? 's' + spojuji : JSON.stringify(vyber);
      if (co !== listaCo) { listaCo = co; listaKdy = Date.now(); }
      lista.innerHTML = '';
      const p = vyber && vyber.u ? najdi(vyber.u) : null;
      const e = vyber && vyber.e != null ? m.v[vyber.e] : null;
      if (spojuji) {
        const s = skupina('Spojit s', 'mapa-spojit');
        s.appendChild(vyberPojmu(spojuji, 'mapa-spojit-s'));
        tlacitko(s, 'spojit', 'Spojit', () => { const id = lista.querySelector('select').value; if (id) spoj(spojuji, id); });
        sipky('Druh spojení', sipkaNovych, (i) => { sipkaNovych = i; obnovListu(); });
        tlacitko(skupina(), 'konec', 'Ukončit spojování', ukonciSpojovani);
      } else if (p) {
        const g = skupina('');
        tlacitko(g, 'nazev', 'Přejmenovat', () => otevriVstup(p.i, false));
        tlacitko(g, 'spojit-s', 'Spojit s…', () => zacniSpojovat(p.i), { disabled: m.u.length < 2 });
        tlacitko(g, 'smazat', 'Smazat', smaz, { class: 'maze' });
        const gd = skupina('Druh', 'mapa-volby');
        DRUHY.forEach((D, i) => tlacitko(gd, `druh-${i}`, D.n, () => uprav(() => { p.t = i; }), { 'aria-pressed': String(p.t === i) }));
        barvy('Barva', p.c, (i) => uprav(() => { p.c = i; }));
      } else if (e) {
        const g = sipky('Spojení', e.s, (i) => uprav(() => { e.s = i; }));
        if (e.s === 1) tlacitko(g, 'otocit', 'Otočit', () => uprav(() => { [e.z, e.k] = [e.k, e.z]; }), { 'aria-label': 'Otočit šipku' });
        const gp = skupina('', 'mapa-popis');
        poleTextu(gp, { 'aria-label': 'Popis spojení', placeholder: 'Popis, například „vede k“', 'data-klic': 'popis' }, e.p, (x) => { e.p = x; prekresli(); });
        tlacitko(gp, 'prerusovana', 'přerušovaná', () => uprav(() => { e.d = e.d ? 0 : 1; }), { 'aria-pressed': String(!!e.d) });
        tlacitko(gp, 'smazat', 'Smazat', smaz, { class: 'maze' });
        barvy('Barva', e.c, (i) => uprav(() => { e.c = i; }));
      } else {
        const b = CL.tlacitko('Přidat pojem', 'plus', skupina(''));
        b.dataset.klic = 'pridat';
        b.addEventListener('click', () => { if (vstup) zavriVstup(true); pridejDoStredu(); });
        barvy('Barva nových pojmů', barvaNovych, (i) => { barvaNovych = i; obnovListu(); });
      }
      if (mel !== null) (lista.querySelector(`[data-klic="${mel}"]:not(:disabled)`) || platno).focus({ preventScroll: true });
    }
    /** Textové pole, které mění mapu při psaní; celé psaní je jeden krok zpět. */
    function poleTextu(rodic, attrs, hodnota, priZmene) {
      const inp = h('input', { type: 'text', maxlength: String(MAX_NAZEV), autocomplete: 'off', ...attrs }, rodic);
      inp.value = hodnota || '';
      let zmeneno = false;
      inp.addEventListener('focus', () => { zmeneno = false; });
      inp.addEventListener('input', () => {
        if (!zmeneno) { zapamatuj(); zmeneno = true; }
        priZmene(inp.value);
        ulozit();
      });
      return inp;
    }
    /** Seznam ostatních pojmů pro „Spojit s“; už spojené jsou označené. */
    function vyberPojmu(id, idPole) {
      const s = h('select', { id: idPole, 'data-klic': 'spojit-s', 'aria-label': `Spojit „${jmeno(id)}“ s pojmem` });
      h('option', { value: '', text: 'vyberte pojem' }, s);
      for (const { p, pod } of poradi(m)) {
        if (p.i === id) continue;
        const uz = jsouSpojene(m, id, p.i) >= 0;
        h('option', { value: p.i, disabled: uz, text: (pod ? '\u00A0\u00A0\u00A0' : '') + p.n + (uz ? ' (spojeno)' : '') }, s);
      }
      return s;
    }

    /** Srovná vše, co závisí na datech a výběru. */
    function obnov(fokusOsnovy) {
      if (vyber && vyber.u && !najdi(vyber.u)) vyber = null;
      if (vyber && vyber.e != null && !m.v[vyber.e]) vyber = null;
      if (spojuji && !najdi(spojuji)) spojuji = null;
      zpet.disabled = !historie.length;
      doPole.disabled = smazatVse.disabled = !m.u.length;
      if (osnovaVidet) { vykresliOsnovu(fokusOsnovy); return; }
      obnovListu();
      const t = popisNapovedy();
      if (napoveda.textContent !== t) napoveda.textContent = t;
      prekresli();
    }

    // ---------- úpravy ----------
    function smaz() {
      if (!vyber) return;
      zapamatuj();
      const id = vyber.u;
      const text = id ? `Pojem „${jmeno(id)}“ je smazaný${spojeni(id).length ? ' i se spojeními' : ''}.` : 'Spojení je smazané.';
      if (id) { m.u = m.u.filter((p) => p.i !== id); m.v = m.v.filter((e) => e.z !== id && e.k !== id); } else m.v.splice(vyber.e, 1);
      vyber = null;
      ulozit();
      obnov();
      oznam(text);
      if (!osnovaVidet) platno.focus({ preventScroll: true });
    }
    function oznam(text) { CL.zprava(text, false, { text: 'Vrátit zpět', fn: vratit }); oznameno = true; }

    function spoj(a, b) {
      const uz = jsouSpojene(m, a, b);
      if (uz < 0) { zapamatuj(); m.v.push({ z: a, k: b, s: sipkaNovych, d: 0, c: BARVA_SPOJENI, p: '' }); ulozit(); }
      obnov();
      if (!osnovaVidet) napoveda.textContent = uz < 0 ? `Spojeno s „${jmeno(b)}“. Vyberte další pojem, nebo spojování ukončete.` : `S pojmem „${jmeno(b)}“ už spojeno je.`;
    }
    function zacniSpojovat(id) {
      spojuji = id;
      vyber = null;
      obnov();
      if (zpusob === 'klavesy') lista.querySelector('select').focus(); else platno.focus({ preventScroll: true });
    }
    function ukonciSpojovani() {
      vyber = { u: spojuji };
      spojuji = cerstvy = null;
      obnov();
      platno.focus({ preventScroll: true });
    }

    function novyPojem(b) {
      zapamatuj();
      const p = { i: noveId(m), n: '', x: Math.round(b.x), y: Math.round(b.y), c: barvaNovych, t: 0 };
      m.u.push(p);
      vyber = { u: p.i };
      obnov();
      otevriVstup(p.i, true);
    }
    function pridejDoStredu() {
      const stred = { x: pohled.x + platno.clientWidth / 2 / pohled.z, y: pohled.y + platno.clientHeight / 2.6 / pohled.z };
      novyPojem(volneMisto(m, { i: '', n: 'nový pojem téma', t: 0 }, stred));
    }

    // pole pro název přímo nad pojmem
    function umistiVstup() {
      const p = najdi(vstup.id), s = vstup.inp.offsetWidth || 220, W = platno.clientWidth;
      vstup.inp.style.left = Math.max(4, Math.min(W - s - 4, (p.x - pohled.x) * pohled.z - s / 2)) + 'px';
      vstup.inp.style.top = Math.max(4, (p.y - pohled.y) * pohled.z - 22) + 'px';
    }
    function otevriVstup(id, novy) {
      if (vstup) zavriVstup(true);
      const p = najdi(id);
      if (!p) return;
      if (!novy) zapamatuj();
      const pred = { pohled, vyska: platno.clientHeight };
      // při malém zvětšení by název nešel přečíst; na dotykové obrazovce je pojem nahoře, aby ho nezakryla klávesnice
      const dotyk = zpusob === 'dotyk';
      if (pohled.z < 0.75 || dotyk) {
        const z = Math.max(pohled.z, 0.9);
        const y = dotyk ? 0.3 : 0.45;
        if (dotyk || z !== pohled.z) { pohled = { z, x: p.x - platno.clientWidth / 2 / z, y: p.y - platno.clientHeight * y / z }; celaMapa = false; }
      }
      const inp = h('input', { type: 'text', class: 'mapa-vstup', value: p.n, maxlength: String(MAX_NAZEV), autocomplete: 'off', enterkeyhint: 'done',
        'aria-label': 'Název pojmu', placeholder: 'název pojmu' }, platno);
      vstup = { inp, id, novy, puvodni: p.n, pred };
      napoveda.textContent = popisNapovedy();
      prekresli();
      ukazPojem(p);
      umistiVstup();
      vstup.posunuty = pohled;                     // když se plocha posunula jen kvůli psaní, po potvrzení se vrátí
      inp.addEventListener('input', () => { p.n = inp.value; prekresli(); });
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        zavriVstup(e.key === 'Enter');
        platno.focus({ preventScroll: true });
      });
      inp.addEventListener('blur', () => zavriVstup(true));
      inp.focus({ preventScroll: true });
      inp.select();
    }

    function zavriVstup(potvrdit) {
      if (!vstup) return;
      const { inp, id, novy, puvodni, pred, posunuty } = vstup;
      vstup = null;
      const nazev = inp.value.replace(/\s+/g, ' ').trim();
      inp.remove();
      const p = najdi(id);
      if (p) {
        if (potvrdit && nazev) {
          p.n = nazev;
          if (novy) cerstvy = id;
          if (nazev !== puvodni || novy) ulozit(); else historie.pop();
        } else if (novy) {                       // nový pojem bez názvu zmizí
          m.u = m.u.filter((x) => x !== p);
          historie.pop();
          vyber = null;
        } else {
          p.n = puvodni;
          historie.pop();
        }
      }
      if (pohled === posunuty) pohled = pred.pohled;
      obnov();
      if (p && m.u.includes(p) && platno.clientHeight > pred.vyska - 100) ukazPojem(p);      // ne, dokud je místo zmenšené klávesnicí
    }

    // ---------- myš a dotyk ----------
    const ukazatele = new Map();       // prsty na ploše: pointerId → { x, y }
    let tah = null, stipnuti = null, posledniKlik = { id: null, cas: 0 }, snimek = 0;
    const naPlose = (e) => { const r = platno.getBoundingClientRect(); return { x: e.clientX - r.left - platno.clientLeft, y: e.clientY - r.top - platno.clientTop }; };
    const dvaPrsty = () => { const [a, b] = [...ukazatele.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };

    /** Pojem nebo spojení pod prstem. Na oddálené mapě stačí ťuknout do blízkosti pojmu. */
    function coJePod(e, b) {
      const gu = e.target.closest('[data-uzel]'), gh = e.target.closest('[data-hrana]');
      if (gu) return { id: gu.dataset.uzel };
      if (e.pointerType !== 'mouse') {
        let nej = null, dNej = 16;                  // px na obrazovce
        for (const p of m.u) {
          const r = rozmer(p);
          const d = Math.hypot(Math.max(0, Math.abs(p.x - b.x) - r.w / 2), Math.max(0, Math.abs(p.y - b.y) - r.h / 2)) * pohled.z;
          if (d < dNej) { dNej = d; nej = p.i; }
        }
        if (nej) return { id: nej };
      }
      return gh ? { hrana: +gh.dataset.hrana } : {};
    }

    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const jenZavrit = !!vstup;                    // klik vedle pole pro název jen potvrdí název
      const s = naPlose(e), b = { x: pohled.x + s.x / pohled.z, y: pohled.y + s.y / pohled.z };
      const pod = coJePod(e, b);
      if (vstup) zavriVstup(true);
      ukazatele.set(e.pointerId, s);
      svg.setPointerCapture(e.pointerId);
      platno.focus({ preventScroll: true });
      e.preventDefault();
      if (ukazatele.size === 2) {
        if (tah && tah.pohnul && tah.id) ulozit();
        tah = null;
        stipnuti = { ...dvaPrsty(), pohled };
        return;
      }
      if (ukazatele.size > 2) return;
      tah = { ...pod, s, b, pohled, pohnul: false, jenZavrit, shift: e.shiftKey };
      if (pod.id) { const p = najdi(pod.id); if (p) { tah.x0 = p.x; tah.y0 = p.y; } else tah.id = undefined; }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!ukazatele.has(e.pointerId)) return;
      const s = naPlose(e);
      ukazatele.set(e.pointerId, s);
      if (stipnuti) {
        if (ukazatele.size < 2) return;
        const t = dvaPrsty(), p0 = stipnuti.pohled;
        const z = Math.max(Z_MIN, Math.min(Z_MAX, p0.z * t.d / stipnuti.d));
        pohled = { z, x: p0.x + stipnuti.x / p0.z - t.x / z, y: p0.y + stipnuti.y / p0.z - t.y / z };
        celaMapa = false;
      } else if (tah) {
        const dx = s.x - tah.s.x, dy = s.y - tah.s.y;
        if (!tah.pohnul && Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 4 : 9)) return;
        if (tah.id) {
          if (!tah.pohnul) zapamatuj();
          const p = najdi(tah.id);
          p.x = Math.round(tah.x0 + dx / pohled.z);
          p.y = Math.round(tah.y0 + dy / pohled.z);
        } else {                                     // tah mimo pojem posouvá plochu
          pohled = { z: tah.pohled.z, x: tah.pohled.x - dx / tah.pohled.z, y: tah.pohled.y - dy / tah.pohled.z };
          celaMapa = false;
        }
        tah.pohnul = true;
      } else return;
      if (!snimek) snimek = requestAnimationFrame(() => { snimek = 0; prekresli(); });
    });
    function konecTahu(e, zruseno) {
      if (!ukazatele.delete(e.pointerId)) return;
      if (stipnuti) { if (!ukazatele.size) stipnuti = null; return; }
      const t = tah;
      tah = null;
      if (!t) return;
      if (t.pohnul) { if (t.id) { ulozit(); if (!spojuji && !(vyber && vyber.u === t.id)) { vyber = { u: t.id }; cerstvy = null; } obnov(); } return; }
      if (!zruseno) klik(t);
    }
    svg.addEventListener('pointerup', (e) => konecTahu(e, false));
    svg.addEventListener('pointercancel', (e) => konecTahu(e, true));
    platno.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (vstup) return;
      const s = naPlose(e), k = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) { zvetsi(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * k)) * 0.01), s.x, s.y); return; }     // dva prsty na touchpadu
      pohled = { z: pohled.z, x: pohled.x + e.deltaX * k / pohled.z, y: pohled.y + e.deltaY * k / pohled.z };
      celaMapa = false;
      nastavPohled();
    }, { passive: false });

    function klik(t) {
      const ted = Date.now();
      const dvojklik = t.id && posledniKlik.id === t.id && ted - posledniKlik.cas < 450;
      posledniKlik = { id: t.id || null, cas: dvojklik ? 0 : ted };
      if (spojuji) {
        if (t.id && t.id !== spojuji) spoj(spojuji, t.id); else if (!t.id && t.hrana == null) ukonciSpojovani();
        return;
      }
      if (t.id) {
        if (t.shift && vyber && vyber.u && vyber.u !== t.id) { spoj(vyber.u, t.id); return; }
        if (klikani.checked && vyber && vyber.u && vyber.u !== t.id) {
          const odkud = vyber.u, uz = jsouSpojene(m, odkud, t.id) >= 0;
          vyber = cerstvy = null;                     // další klik začíná novou dvojici
          spoj(odkud, t.id);
          napoveda.textContent = `${uz ? 'Už spojené jsou' : 'Spojeno'}: „${jmeno(odkud)}“ a „${jmeno(t.id)}“. Další dvojici spojíte stejně.`;
          return;
        }
        if (vyber && vyber.u !== t.id) cerstvy = null;
        vyber = { u: t.id };
        obnov();
        if (dvojklik) otevriVstup(t.id, false); else ukazPojem(najdi(t.id));
        return;
      }
      if (t.hrana != null) { vyber = { e: t.hrana }; cerstvy = null; obnov(); return; }
      if (t.jenZavrit) return;
      if (vyber && !(vyber.u && vyber.u === cerstvy)) { vyber = null; obnov(); return; }
      novyPojem(t.b);
    }

    // ---------- klávesnice ----------
    let posunKdy = 0, posunCo = '';
    function klavesaPlochy(e) {
      const SMER = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const p = vyber && vyber.u ? najdi(vyber.u) : null;
      const kl = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (SMER[kl]) {
        const [dx, dy] = SMER[kl], krok = e.shiftKey ? 50 : 10;
        if (p) {
          if (posunCo !== p.i || Date.now() - posunKdy > 1500) zapamatuj();     // série stisků je jeden krok zpět
          posunCo = p.i;
          posunKdy = Date.now();
          p.x += dx * krok;
          p.y += dy * krok;
          ulozit();
          prekresli();
          ukazPojem(p);
        } else {
          pohled = { ...pohled, x: pohled.x + dx * krok * 4 / pohled.z, y: pohled.y + dy * krok * 4 / pohled.z };
          celaMapa = false;
          nastavPohled();
        }
      } else if (kl === ' ') {
        const rada = poradi(m).map((x) => x.p.i);
        if (!rada.length) return;
        const i = p ? rada.indexOf(p.i) : e.shiftKey ? 0 : -1;
        vyber = { u: rada[(i + (e.shiftKey ? -1 : 1) + rada.length) % rada.length] };
        spojuji = cerstvy = null;
        obnov();
        ukazPojem(najdi(vyber.u));
      } else if (kl === 'n') pridejDoStredu();
      else if (kl === '+' || kl === '=') zvetsi(1.25);
      else if (kl === '-' || kl === '−') zvetsi(0.8);
      else if (kl === '0') ukazCelou();
      else if (kl === 's' && p && m.u.length > 1) zacniSpojovat(p.i);
      else if (kl === 'Enter') { if (p) otevriVstup(p.i, false); else if (!vyber) pridejDoStredu(); else return; }
      else if ((kl === 'Delete' || kl === 'Backspace') && vyber) smaz();
      else return;
      e.preventDefault();
    }
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (dalsi.open) { dalsi.open = false; dalsi.querySelector('summary').focus(); }
        else if (!osnovaVidet && spojuji) ukonciSpojovani();
        else if (!osnovaVidet && vyber) { vyber = cerstvy = null; obnov(); platno.focus({ preventScroll: true }); }
        else return;                                  // nic vybraného: Esc zavře okno
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const psani = e.target.matches('input, textarea, select');
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        if (e.target.matches('input')) return;        // v poli vrací psaní prohlížeč
        e.preventDefault();
        vratit();
        return;
      }
      if (psani || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== 'Shift') nastavZpusob('klavesy');
      if (e.target !== platno) return;
      if (e.key !== 'Tab') napoveda.textContent = popisNapovedy();
      klavesaPlochy(e);
    });
    box.addEventListener('pointerdown', (e) => nastavZpusob(e.pointerType === 'mouse' ? 'mys' : 'dotyk'), true);
    platno.addEventListener('focus', () => { if (!vstup) napoveda.textContent = popisNapovedy(); });     // přišlo se klávesou Tab: nápověda pro klávesnici

    // ---------- osnova ----------
    const novyVOsnove = { t: 0, k: '' };              // druh a pojem, ke kterému se nové pojmy přidávají (zůstává pro další)
    function vyberBarvy(rodic, ted, popis, akce) {
      const o = h('span', { class: 'osnova-barva' }, rodic);
      const vzorek = h('i', {}, o);
      vzorek.style.background = BARVY[ted].d;
      const s = h('select', { 'aria-label': popis, 'data-klic': 'barva' }, o);
      BARVY.forEach((B, i) => h('option', { value: String(i), text: B.n }, s));
      s.value = String(ted);
      s.addEventListener('change', () => { zapamatuj(); akce(+s.value); vzorek.style.background = BARVY[+s.value].d; ulozit(); });
    }
    function vykresliOsnovu(fokus) {
      const a = document.activeElement;
      const mel = fokus || (panelO.contains(a) && a.dataset.klic ? [a.closest('[data-pojem]') ? a.closest('[data-pojem]').dataset.pojem : '', a.dataset.klic,
        a.closest('[data-spojeni]') ? a.closest('[data-spojeni]').dataset.spojeni : ''] : null);
      const posun = panelO.scrollTop;
      panelO.innerHTML = '';

      const f = h('form', { class: 'osnova-pridat' }, panelO);
      const pole = (nadpis, prvek, trida) => { const d = h('div', { class: trida || null }, f); h('label', { for: prvek.id, text: nadpis }, d); d.appendChild(prvek); return prvek; };
      const nazev = pole('Nový pojem', h('input', { type: 'text', id: 'osnova-nazev', 'data-klic': 'novy', maxlength: String(MAX_NAZEV), autocomplete: 'off', enterkeyhint: 'done' }), 'osnova-nazev');
      const druh = pole('Druh', h('select', { id: 'osnova-druh' }));
      DRUHY.forEach((D, i) => h('option', { value: String(i), text: D.n }, druh));
      druh.value = String(novyVOsnove.t);
      druh.addEventListener('change', () => { novyVOsnove.t = +druh.value; });
      const kam = pole('Spojit s', h('select', { id: 'osnova-kam' }));
      h('option', { value: '', text: 'ničím' }, kam);
      for (const { p, pod } of poradi(m)) h('option', { value: p.i, text: (pod ? '\u00A0\u00A0\u00A0' : '') + p.n, 'data-nazev': p.i }, kam);
      kam.value = najdi(novyVOsnove.k) ? novyVOsnove.k : '';
      kam.addEventListener('change', () => { novyVOsnove.k = kam.value; });
      h('button', { type: 'submit', class: 'hlavni', text: 'Přidat' }, f);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const n = nazev.value.replace(/\s+/g, ' ').trim();
        if (!n) { nazev.focus(); return; }
        zapamatuj();
        const rodic = najdi(kam.value);
        const p = { i: noveId(m), n, x: 0, y: 0, c: rodic && rodic.t !== 1 ? rodic.c : barvaNovych, t: +druh.value };
        Object.assign(p, volneMisto(m, p, rodic || stredMapy(m)));
        m.u.push(p);
        if (rodic) m.v.push({ z: rodic.i, k: p.i, s: 0, d: 0, c: rodic.t === 1 ? BARVA_SPOJENI : rodic.c, p: '' });
        ulozit();
        celaMapa = true;
        obnov(['', 'novy', '']);
        osnovaStav.textContent = `Přidáno: ${n}.`;
      });

      const osnovaStav = h('p', { class: 'sr', role: 'status' }, panelO);
      if (!m.u.length) h('p', { class: 'poznamka', text: 'V mapě zatím nic není. Začněte pojmem, který témata spojuje, nebo rovnou tématy.' }, panelO);
      const ul = h('ul', { class: 'osnova-seznam' }, panelO);
      for (const { p, pod } of poradi(m)) radekOsnovy(ul, p, pod);
      panelO.scrollTop = posun;
      if (mel) {
        const kde = mel[0] ? panelO.querySelector(`[data-pojem="${CSS.escape(mel[0])}"]`) : panelO;
        const uvnitr = kde && mel[2] ? kde.querySelector(`[data-spojeni="${CSS.escape(mel[2])}"]`) : kde;
        const cil = (uvnitr && uvnitr.querySelector(`[data-klic="${mel[1]}"]`)) || (kde && kde.querySelector('input')) || nazev;
        cil.focus({ preventScroll: true });
        cil.scrollIntoView({ block: 'nearest' });
      }
    }

    function radekOsnovy(ul, p, pod) {
      const li = h('li', { class: 'osnova-pojem' + (pod ? ' pod' : '') + (p.t === 1 ? ' ustredni' : ''), 'data-pojem': p.i, role: 'group', 'aria-label': p.n }, ul);
      const r = h('div', { class: 'osnova-radek' }, li);
      const inp = poleTextu(r, { 'aria-label': 'Název', 'data-klic': 'nazev' }, p.n, (x) => {
        if (!x.trim()) return;
        p.n = x.replace(/\s+/g, ' ').trim();
        li.setAttribute('aria-label', p.n);
        panelO.querySelectorAll(`[data-nazev="${CSS.escape(p.i)}"]`).forEach((o) => { o.textContent = p.n; });
      });
      inp.addEventListener('change', () => { if (!inp.value.trim()) inp.value = p.n; });     // pojem bez názvu nejde uložit
      const druh = h('select', { 'aria-label': 'Druh', 'data-klic': 'druh' }, r);
      DRUHY.forEach((D, i) => h('option', { value: String(i), text: D.n }, druh));
      druh.value = String(p.t);
      druh.addEventListener('change', () => uprav(() => { p.t = +druh.value; }));
      vyberBarvy(r, p.c, 'Barva', (c) => { p.c = c; });
      const moje = spojeni(p.i);
      const rozbal = h('button', { type: 'button', class: 'osnova-rozbal', 'data-klic': 'spojeni', 'aria-expanded': String(otevrene.has(p.i)),
        text: moje.length ? `Spojení (${moje.length})` : 'Spojit s…' }, r);
      rozbal.addEventListener('click', () => {
        if (otevrene.has(p.i)) otevrene.delete(p.i); else otevrene.add(p.i);
        obnov([p.i, 'spojeni', '']);
      });
      const pryc = h('button', { type: 'button', class: 'jen-ikona', 'data-klic': 'smazat', 'aria-label': 'Smazat pojem', title: 'Smazat pojem' }, r);
      pryc.appendChild(CL.ikona('krizek'));
      pryc.addEventListener('click', () => {
        const dalsiLi = li.nextElementSibling || li.previousElementSibling;
        const kam = dalsiLi ? [dalsiLi.dataset.pojem, 'nazev', ''] : ['', 'novy', ''];
        vyber = { u: p.i };
        smaz();
        obnov(kam);
      });
      if (otevrene.has(p.i)) spojeniOsnovy(li, p, moje);
    }

    function spojeniOsnovy(li, p, moje) {
      const d = h('div', { class: 'osnova-spojeni' }, li);
      if (moje.length) {
        const ul = h('ul', {}, d);
        for (const { e } of moje) {
          const jiny = e.z === p.i ? e.k : e.z;
          const x = h('li', { 'data-spojeni': jiny, role: 'group', 'aria-label': `Spojení s: ${jmeno(jiny)}` }, ul);
          const s = h('select', { 'data-klic': 'sipka', 'aria-label': 'Druh spojení' }, x);
          [['0', '— čára'], ['1', '→ šipka tam'], ['3', '← šipka zpět'], ['2', '↔ oběma směry']].forEach(([val, t]) => h('option', { value: val, text: t }, s));
          s.value = e.s === 1 && e.k === p.i ? '3' : String(e.s);
          s.addEventListener('change', () => uprav(() => {
            e.s = s.value === '3' ? 1 : +s.value;
            if (e.s === 1) [e.z, e.k] = s.value === '3' ? [jiny, p.i] : [p.i, jiny];
          }));
          h('span', { class: 'osnova-jiny', text: jmeno(jiny), 'data-nazev': jiny }, x);
          poleTextu(x, { 'aria-label': 'Popis spojení', placeholder: 'popis', 'data-klic': 'popis' }, e.p, (t) => { e.p = t; });
          const lab = h('label', { class: 'volba' }, x);
          const c = h('input', { type: 'checkbox', 'data-klic': 'prerusovana' }, lab);
          c.checked = !!e.d;
          h('span', { text: 'přerušovaná' }, lab);
          c.addEventListener('change', () => { zapamatuj(); e.d = c.checked ? 1 : 0; ulozit(); });
          vyberBarvy(x, e.c, 'Barva spojení', (b) => { e.c = b; });
          const pryc = h('button', { type: 'button', class: 'jen-ikona', 'data-klic': 'zrusit', 'aria-label': 'Smazat spojení', title: 'Smazat spojení' }, x);
          pryc.appendChild(CL.ikona('krizek'));
          pryc.addEventListener('click', () => {
            const kam = [p.i, 'spojit-s', ''];
            vyber = { e: m.v.indexOf(e) };
            smaz();
            obnov(kam);
          });
        }
      }
      if (m.u.length < 2) { h('p', { class: 'poznamka', text: 'Spojit půjde, až přidáte další pojem.' }, d); return; }
      const f = h('form', { class: 'osnova-spojit' }, d);
      h('label', { for: `osnova-s-${p.i}`, text: 'Spojit s' }, f);
      const s = f.appendChild(vyberPojmu(p.i, `osnova-s-${p.i}`));
      h('button', { type: 'submit', text: 'Spojit' }, f);
      f.addEventListener('submit', (e) => { e.preventDefault(); if (!s.value) { s.focus(); return; } spoj(p.i, s.value); });
    }

    // ---------- záložky, tlačítka, otevření a zavření ----------
    function ukazPohled(osn, fokus) {
      if (vstup) zavriVstup(true);
      osnovaVidet = osn;
      naposled = osn ? 'osnova' : 'mapa';
      panelM.hidden = osn;
      panelO.hidden = !osn;
      popisKlikani.hidden = osn;                    // týká se jen plochy
      for (const [b, ano] of [[zalM, !osn], [zalO, osn]]) { b.setAttribute('aria-selected', String(ano)); b.tabIndex = ano ? 0 : -1; if (ano && fokus) b.focus(); }
      vyber = spojuji = cerstvy = null;
      obnov();
      if (!osn && celaMapa) ukazCelou();
    }
    zalM.addEventListener('click', () => { if (osnovaVidet) ukazPohled(false); });
    zalO.addEventListener('click', () => { if (!osnovaVidet) ukazPohled(true); });
    zalozky.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); ukazPohled(!osnovaVidet, true); } });
    zpet.addEventListener('mousedown', (e) => e.preventDefault());
    zpet.addEventListener('click', () => { if (vstup) zavriVstup(true); vratit(); });
    mensi.addEventListener('click', () => zvetsi(1 / 1.3));
    vetsi.addEventListener('click', () => zvetsi(1.3));
    cela.addEventListener('click', () => ukazCelou());
    hotovo.addEventListener('click', () => N.zavri());
    dalsi.addEventListener('toggle', () => { if (dalsi.open && oznameno) { CL.zprava(''); oznameno = false; } });   // oznámení by nabídku zakrylo
    smazatVse.addEventListener('click', () => {
      dalsi.open = false;
      zapamatuj();
      m = { u: [], v: [] };
      vyber = spojuji = cerstvy = null;
      ulozit();
      obnov();
      ukazCelou();
      naFokus();
      oznam('Mapa je smazaná.');
    });
    doPole.addEventListener('click', () => {
      const pole = N.polePodleKlice(v, /^Výklad 1\.1/);
      if (!pole || !m.u.length) return;
      const puvodni = CL.stav[v].t[pole.id] || '', nove = osnova(m);
      N.zavri();
      const vrat = CL.najednou(v, () => CL.nastavText(v, pole.id, nove));
      CL.zprava(puvodni ? 'Text v poli „Co zatím vidím“ nahradily pojmy z mapy.' : 'Pojmy z mapy jsou v poli „Co zatím vidím“.', false,
        { text: 'Vrátit zpět', fn: vrat });
    });

    const d = document.getElementById('nastroj-dialog');
    const priZmeneOkna = () => { if (osnovaVidet) return; if (celaMapa && !vstup) ukazCelou(); else prekresli(); };
    const hlidac = window.ResizeObserver ? new ResizeObserver(() => nastavPohled()) : null;    // lišta mění výšku plochy, mapa zůstane na místě
    N.otevri('Tematická mapa', box, () => {
      if (vstup) zavriVstup(true);
      zapis(v, m);
      if (oznameno) CL.zprava('');
      window.removeEventListener('resize', priZmeneOkna);
      if (hlidac) hlidac.disconnect();
      d.classList.remove('velky', 'mapa-dialog');
      d.classList.add('stredni');
    });
    d.classList.remove('stredni');
    d.classList.add('velky', 'mapa-dialog');
    window.addEventListener('resize', priZmeneOkna);
    ukazPohled(osnovaVidet);
    if (hlidac) hlidac.observe(platno);
    naFokus();
    if (!hrube.matches && platno.matches(':focus-visible')) { nastavZpusob('klavesy'); napoveda.textContent = popisNapovedy(); }     // okno se otevřelo z klávesnice
  }

  // ---------- karta v listu a příloha ----------
  function karta(v) {
    const pole = N.polePodleKlice(v, /^Výklad 1\.1/);
    const kotva = pole && Formular.kotva(v, pole.id);
    if (!kotva) return;
    const blok = kotva.closest('.pole-blok') || kotva;
    const k = h('div', { class: 'dag-karta mapa-karta', 'data-verze': v });
    h('h3', { class: 'stitek', text: 'Tematická mapa' }, h('div', { class: 'pole-hlava' }, k));
    const nahled = h('div', { class: 'dag-plocha mapa-nahled' }, k);
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'mapa-svg');
    svg.setAttribute('aria-describedby', `mapa-text-${v}`);
    nahled.appendChild(svg);
    h('p', { class: 'dag-prazdny', text: 'Témata, podtémata a vztahy mezi nimi nakreslíte do mapy nebo zapíšete do osnovy. Mapa se vytiskne v přílohách.' }, nahled);
    h('p', { class: 'poznamka mapa-posun', hidden: true, text: `Mapa je širší než list, posunete ji do stran. ${hrube.matches ? 'Ťuknutím' : 'Kliknutím'} ji otevřete celou.` }, k);
    h('p', { class: 'sr', id: `mapa-text-${v}` }, k);
    nahled.addEventListener('click', () => upravit(v));
    const b = CL.tlacitkoNastroje('Nakreslit tematickou mapu', 'mapa', h('div', { class: 'dag-tlacitka' }, k));
    b.addEventListener('click', () => upravit(v));
    blok.insertAdjacentElement('afterend', k);
    if (!window.ResizeObserver) return;
    let sirka = 0;
    new ResizeObserver(() => { if (nahled.clientWidth !== sirka) { sirka = nahled.clientWidth; if (sirka) obnovKartu(v); } }).observe(nahled);
  }

  function obnovKartu(v) {
    const k = document.querySelector(`#formular .mapa-karta[data-verze="${v}"]`);
    if (!k) return;
    const m = nacti(v), ma = m.u.length > 0;
    const nahled = k.querySelector('.mapa-nahled'), svg = k.querySelector('.mapa-svg');
    k.classList.toggle('ma-kod', ma);
    CL.popisek(k.querySelector('.dag-tlacitka .nastroj'), ma ? 'Upravit tematickou mapu' : 'Nakreslit tematickou mapu');
    k.querySelector(`#mapa-text-${v}`).textContent = ma ? osnova(m) : '';
    k.querySelector('.mapa-posun').hidden = true;
    if (!ma) { while (svg.firstChild) svg.removeChild(svg.firstChild); return; }
    const misto = nahled.clientWidth || 640;
    const r = staticka(svg, m, misto, { uzka: misto < 480 });
    k.querySelector('.mapa-posun').hidden = r.w <= misto;
    nahled.scrollLeft = r.stred - misto / 2;
  }

  function priloha(v) {
    const m = nacti(v);
    if (!m.u.length) return null;
    const s = h('section');
    h('h2', { text: 'Tematická mapa' }, s);
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'mapa-svg');
    s.appendChild(svg);
    staticka(svg, m, 680);
    svg.setAttribute('aria-label', 'Tematická mapa. ' + osnova(m).replace(/\n/g, '. '));
    return s;
  }

  N.registruj({ verze: 'k', text: 'Tematická mapa', ikona: 'mapa', akce: upravit, poradi: 76 });

  CL.modul({
    init() {
      karta('k');
      CL.on('nacteno', (v) => { if (v === 'k') obnovKartu(v); });
      CL.on('verze', (v) => { if (v === 'k') obnovKartu(v); });
      CL.on('zmena', (v, typ) => { if (typ === 'tm') obnovKartu(v); });
      Tisk.priloha(priloha);
    },
  });

  return { kresli, staticka, upravit, osnova, nacti, pridejPojmy, BARVY };
})();
