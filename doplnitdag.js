/* Doplnit DAG (kvantitativní verze): krátké otázky, které pomohou najít chybějící proměnné, a seznam „Proměnné a šipky“,
   ve kterém jde DAG nakreslit i na telefonu a z klávesnice. Obojí mění tentýž DAG jako editor DAGitty (CL.stav[v].g) a ukládá
   se průběžně. Nástroj se ptá a skládá, žádnou proměnnou k tématu nenavrhuje; připomene jen to, co už je na listu.
   Stav odpovědí: CL.stav[v].da = { p: [{ x, y: názvy dvojice, n: 1 náhodně přiřazené / 0 ne, b: 1 nic ho neovlivňuje,
     s: proč není další společná příčina, o: proč není opačný směr, m: { mediátor: proč nemá neznámou společnou příčinu s Y },
     c: { proměnná: 'a' je daná dřív, 'n' nevím, 'r' šipka otočená, 'o' šipka odebraná }, u: [co ovlivňuje účast] }] }. */
'use strict';
window.DoplnitDag = (function () {
  const { h } = CL;
  const N = window.Nastroje, E = window.DagEditor;
  const { uv, vycet, vTextu, NEZNAME, drive } = E;
  const UCAST = 'Účast ve studii', DOKONCENI = 'Dokončení studie';
  const nezM = (m, y) => `Neznámé příčiny (${m}, ${y})`;
  const LIMIT = { uzlu: 60, sipek: 200 };             // větší DAG patří do editoru DAGitty
  const ID_LIMITY = '20ioe', ID_PREDIKTORY = 'sfznq', ID_ZAVISLA = 'ak5wy';

  // ---------- model DAGu: uzly jako objekty, šipky na ně odkazují ----------
  let citac = 0;
  const cistyNazev = (s) => String(s || '').replace(/["\\<>\s]+/g, ' ').trim().slice(0, 200);
  const novyUzel = (n, role = [], dalsi = {}) => ({ id: `u${++citac}`, n, role: new Set(role), pos: null, auto: true, ...dalsi });
  const stejne = (a, b) => E.bezDiakritiky(cistyNazev(a)) === E.bezDiakritiky(cistyNazev(b));

  function zKodu(kod) {
    const m = { typ: 'dag', uzly: [], sipky: [] };
    if (!kod) return m;
    const res = Dag.parse(kod);
    if (res.chyba) return { chyba: res.chyba };
    const g = res.graf, podle = new Map();
    if (g.uzly.size > LIMIT.uzlu || g.hrany.length > LIMIT.sipek) return { velky: true };
    if (['pdag', 'mag', 'pag'].includes(g.typ)) m.typ = g.typ;
    for (const u of g.uzly.values()) {
      const x = novyUzel(u.name, [...u.role], { pos: u.pos, auto: false });
      podle.set(u.name, x);
      m.uzly.push(x);
    }
    for (const e of g.hrany) {
      const otoc = e.op === '<-';
      m.sipky.push({ a: podle.get(otoc ? e.b : e.a), b: podle.get(otoc ? e.a : e.b), op: otoc ? '->' : e.op, pos: e.pos });
    }
    rozmisti(m);
    return m;
  }

  function doKodu(m) {
    const nazvy = new Map(), pouzite = new Set();
    for (const u of m.uzly) {
      let n = cistyNazev(u.n);
      if (!n) continue;
      if (pouzite.has(n)) {                            // dvakrát stejný název: bez šipek se nezapíše, se šipkami dostane číslo
        if (!m.sipky.some((s) => s.a === u || s.b === u)) continue;
        let i = 2;
        while (pouzite.has(`${n} ${i}`)) i++;
        n = `${n} ${i}`;
      }
      pouzite.add(n);
      nazvy.set(u, n);
    }
    if (!nazvy.size) return '';
    const RESERVA = new Set(['dag', 'pdag', 'mag', 'pag', 'graph', 'digraph', 'bb', 'pos', 'node', 'edge']);
    const zapis = (n) => (/^[A-Za-z][A-Za-z0-9_]*$/.test(n) && !RESERVA.has(n.toLowerCase()) ? n : `"${n}"`);
    const bod = (p) => `pos="${p.map((x) => x.toFixed(3)).join(',')}"`;
    const POZNAM = ['exposure', 'outcome', 'latent', 'adjusted', 'selected'];
    const radky = [...nazvy].map(([u, n]) => {
      const a = [...POZNAM.filter((r) => u.role.has(r)), ...(u.pos ? [bod(u.pos)] : [])];
      return zapis(n) + (a.length ? ` [${a.join(',')}]` : '');
    });
    for (const s of m.sipky) {
      if (!nazvy.has(s.a) || !nazvy.has(s.b)) continue;
      radky.push(`${zapis(nazvy.get(s.a))} ${s.op} ${zapis(nazvy.get(s.b))}${s.pos ? ` [${bod(s.pos)}]` : ''}`);
    }
    return `${m.typ} {\n${radky.join('\n')}\n}`;
  }

  const smerove = (m) => m.sipky.filter((s) => s.op === '->');
  const jeSipka = (m, a, b) => m.sipky.some((s) => s.op === '->' && s.a === a && s.b === b);
  /** Všechno, kam se z uzlu dá dojít po šipkách (nahoru = proti nim). */
  function dosah(m, u, nahoru = false) {
    const s = new Set(), fronta = [u], hrany = smerove(m);
    while (fronta.length) {
      const q = fronta.pop();
      for (const e of hrany) {
        const [z, d] = nahoru ? [e.b, e.a] : [e.a, e.b];
        if (z === q && !s.has(d)) { s.add(d); fronta.push(d); }
      }
    }
    return s;
  }
  const byloByDokola = (m, a, b) => a === b || dosah(m, b).has(a);
  function odeberSipku(m, a, b) { m.sipky = m.sipky.filter((s) => !(s.op === '->' && s.a === a && s.b === b)); }
  const spojuje = (s, a, b) => (s.a === a && s.b === b) || (s.a === b && s.b === a);

  // ---------- kam nakreslit novou proměnnou ----------
  /** Najde místo blízko sousedů, kde nová proměnná nepřekryje jinou a její šipky nejdou přes cizí názvy.
      Souřadnice jsou v osách X → Y (t) a kolmo nahoru (s); jednotka = vzdálenost X a Y, v okně nástroje asi 240 px. */
  function umisti(m, u, x, y) {
    const ostatni = m.uzly.filter((q) => q !== u && q.pos);
    if (!ostatni.length) { u.pos = [0, 0]; return; }
    if (!x || !x.pos || !y || !y.pos || x === u || y === u) {
      const xs = ostatni.map((q) => q.pos[0]), ys = ostatni.map((q) => q.pos[1]), sirka = Math.max(...xs) - Math.min(...xs) || 2;
      if (u === y || u.role.has('outcome')) { u.pos = [Math.max(...xs) + (ostatni.length > 1 ? sirka * 0.5 : 2), x && x.pos ? x.pos[1] : ys[0]]; return; }
      if (u === x || u.role.has('exposure')) { u.pos = [Math.min(...xs) - (ostatni.length > 1 ? sirka * 0.5 : 2), y && y.pos ? y.pos[1] : ys[0]]; return; }
    }
    const [ox, oy] = x && x.pos ? x.pos : ostatni[0].pos;
    const konec = y && y.pos ? y.pos : [ox + 2, oy];
    let e = [konec[0] - ox, konec[1] - oy];
    if (Math.hypot(...e) < 1e-6) e = [2, 0];
    let w = [e[1], -e[0]];
    if (w[1] > 0) w = [-w[0], -w[1]];                  // „nahoru“ je na obrazovce vždycky nahoře
    const d2 = e[0] ** 2 + e[1] ** 2;
    const os = (p) => { const q = [p[0] - ox, p[1] - oy]; return [(q[0] * e[0] + q[1] * e[1]) / d2, (q[0] * w[0] + q[1] * w[1]) / d2]; };
    // polovina šířky a výšky rámečku s názvem; dlouhé názvy dag.js láme asi po 22 znacích
    const ram = (q) => { const n = cistyNazev(q.n).length, radku = n > 26 ? Math.min(3, Math.ceil(n / 20)) : 1; return { r: (Math.min(n, 24) * 7.4 + 24) / 480, v: (radku * 17 + 10) / 480 }; };
    const body = ostatni.map((q) => ({ q, p: os(q.pos), ...ram(q) }));
    const bodu = new Map(body.map((b) => [b.q, b]));
    const deti = m.sipky.filter((s) => s.a === u).map((s) => s.b), rodice = m.sipky.filter((s) => s.b === u).map((s) => s.a);
    const sousede = [...deti, ...rodice].map((q) => bodu.get(q)).filter(Boolean);
    const t0 = sousede.length ? sousede.reduce((a, b) => a + b.p[0], 0) / sousede.length : 0.5;
    const dolu = rodice.length > 0 || u.role.has('selected') || (deti.length > 0 && !deti.includes(x) && deti.some((q) => q !== y));
    /** Prochází úsečka p–q rámečkem b? */
    const pres = (p, q, b) => {
      for (let i = 1; i < 20; i++) {
        const t = p[0] + ((q[0] - p[0]) * i) / 20, s = p[1] + ((q[1] - p[1]) * i) / 20;
        if (Math.abs(t - b.p[0]) < b.r + 0.03 && Math.abs(s - b.p[1]) < b.v + 0.02) return true;
      }
      return false;
    };
    const ja = ram(u);
    let nej = null;
    for (let i = -12; i <= 12; i++) {
      const s = i * 0.13;
      if (Math.abs(i) < 2) continue;                   // hned u šipky X → Y nic neleží
      for (let t = -0.4; t <= 1.41; t += 0.1) {
        let cena = Math.abs(t - t0) * 0.9 + Math.max(0, -t, t - 1) * 0.6 + Math.abs(s) * 1.1 + ((s < 0) === dolu ? 0 : 0.9);
        const tady = { p: [t, s], ...ja };
        for (const b of body) if (Math.abs(b.p[0] - t) < b.r + ja.r + 0.04 && Math.abs(b.p[1] - s) < b.v + ja.v + 0.05) cena += 6;
        for (const n of sousede) for (const b of body) if (b !== n && pres([t, s], n.p, b)) cena += 1.5;
        for (const h1 of m.sipky) {
          if (h1.a === u || h1.b === u || !bodu.has(h1.a) || !bodu.has(h1.b)) continue;
          if (pres(bodu.get(h1.a).p, bodu.get(h1.b).p, tady)) cena += 1.5;
        }
        if (!nej || cena < nej.cena - 1e-9) nej = { cena, t, s };
      }
    }
    u.pos = [ox + nej.t * e[0] + nej.s * w[0], oy + nej.t * e[1] + nej.s * w[1]];
  }

  /** Kód bez souřadnic: X a Y vedle sebe, ostatní po jedné od těch, které už mají nejvíc umístěných sousedů. */
  function rozmisti(m) {
    const x = m.uzly.find((u) => u.role.has('exposure')), y = m.uzly.find((u) => u.role.has('outcome') && u !== x);
    const bez = new Set(m.uzly.filter((u) => !u.pos));
    if (bez.size === m.uzly.length) { if (x) { x.pos = [0, 0]; bez.delete(x); } if (y) { y.pos = [2, 0]; bez.delete(y); } }
    const sousedu = (u) => m.sipky.filter((s) => (s.a === u && s.b.pos) || (s.b === u && s.a.pos)).length;
    while (bez.size) {
      const u = [...bez].reduce((a, b) => (sousedu(b) > sousedu(a) ? b : a));
      umisti(m, u, x, y);
      bez.delete(u);
    }
  }

  // ---------- odpovědi: ve stavu názvy proměnných, za běhu odkazy na uzly ----------
  function nactiOdpovedi(da, m, dvojice) {
    const najdi = (n) => (typeof n === 'string' ? m.uzly.find((u) => stejne(u.n, n)) : null);
    const p = (da && Array.isArray(da.p) ? da.p : []).filter((o) => o && typeof o === 'object').slice(0, 20);
    const vse = [], cizi = [];
    for (const o of p) {
      let x = najdi(o.x), y = najdi(o.y);
      if ((!x || !y || x === y) && p.length === 1 && dvojice.length === 1) [x, y] = dvojice[0];   // proměnnou přejmenoval editor DAGitty
      if (!x || !y || x === y) { cizi.push(o); continue; }
      const mapa = (q) => new Map(Object.entries(q && typeof q === 'object' && !Array.isArray(q) ? q : {}).map(([n, t]) => [najdi(n), t]).filter(([u, t]) => u && typeof t === 'string'));
      vse.push({ x, y, n: o.n === 1 || o.n === 0 ? o.n : undefined, b: o.b === 1 ? 1 : 0, s: typeof o.s === 'string' ? o.s : undefined,
        o: typeof o.o === 'string' ? o.o : undefined, m: mapa(o.m), c: mapa(o.c), u: Array.isArray(o.u) && (!o.u.length || o.u.some(najdi)) ? o.u.map(najdi).filter(Boolean) : undefined });
    }
    return { vse, cizi };
  }
  function ulozOdpovedi({ vse, cizi }, m) {
    const jmeno = (u) => cistyNazev(u.n), je = (u) => m.uzly.includes(u) && jmeno(u);
    const p = vse.filter((o) => je(o.x) && je(o.y)).map((o) => {
      const r = { x: jmeno(o.x), y: jmeno(o.y) }, prazdny = Object.keys(r).length;
      if (o.n !== undefined) r.n = o.n;
      if (o.b) r.b = 1;
      for (const k of ['s', 'o']) if (o[k] !== undefined) r[k] = o[k];
      for (const k of ['m', 'c']) { const q = [...o[k]].filter(([u]) => je(u)); if (q.length) r[k] = Object.fromEntries(q.map(([u, t]) => [jmeno(u), t])); }
      if (o.u) r.u = o.u.filter(je).map(jmeno);
      return Object.keys(r).length > prazdny ? r : null;
    }).filter(Boolean);
    return p.length + cizi.length ? { p: [...p, ...cizi] } : null;
  }

  // ---------- okno nástroje ----------
  let zdroj = 0;                                       // číslo otevřeného okna: opožděné akce starého okna se zahodí

  function otevri(v, krokNaZacatku, promenna) {
    const moje = ++zdroj;
    let m = zKodu(CL.stav[v].g || ''), odp = { vse: [], cizi: [] }, par = null, krok = 'zacatek', karta = 'otazky', zavrene = false;
    let kroku = 0, vratPosledni = null;                // kolik změn z tohoto okna jde vrátit; funkce, která vezme zpátky tu poslední
    const box = h('div', { class: 'dd' });
    const zmenaVerze = (vv) => { if (vv === v && !zavrene && moje === zdroj && !ukladam) nactiZnovu(); };
    let ukladam = false;

    if (m.chyba || m.velky) { nejde(); return; }

    let zmeneno = false;                               // bez změny se nic nezapisuje, ani kdyby se zápis kódu lišil od editoru
    const uloz = () => {
      if (!zmeneno) return;
      zmeneno = false;
      ukladam = true;
      const otisk = () => JSON.stringify([CL.stav[v].g, CL.stav[v].da]), pred = otisk();
      vratPosledni = CL.najednou(v, () => { CL.nastavDag(v, doKodu(m)); CL.nastavData(v, 'da', ulozOdpovedi(odp, m)); });
      if (otisk() !== pred) kroku++;
      ukladam = false;
      zpetTl.disabled = !kroku;
    };
    const pozdeji = N.prubezne(uloz);
    /** Po každé změně modelu: uložit (hned, nebo po pauze v psaní) a překreslit obrázek. */
    function zmena(hned = true) {
      zmeneno = true;
      for (const u of m.uzly) {                        // nová proměnná hledá místo znovu, jen když se změní její šipky
        if (!u.auto || !cistyNazev(u.n) || (u.pos && par && (u === par.x || u === par.y))) continue;
        const otisk = [par ? par.x.id + par.y.id : '', ...m.sipky.filter((s) => s.a === u || s.b === u).map((s) => s.a.id + s.b.id)].join();
        if (!u.pos || u.otisk !== otisk) { umisti(m, u, par && par.x, par && par.y); u.otisk = otisk; }
      }
      if (hned) uloz(); else pozdeji();
      obraz();
      znackyKroku();
    }

    // ---------- kostra okna ----------
    const zalozky = h('div', { class: 'dd-zalozky', role: 'tablist', 'aria-label': 'Jak DAG doplnit' }, box);
    const zal = {};
    for (const [id, text] of [['otazky', 'Projít otázky'], ['seznam', 'Proměnné a šipky']]) {
      const b = h('button', { type: 'button', role: 'tab', id: `dd-zal-${id}`, 'aria-controls': 'dd-panel', text }, zalozky);
      b.addEventListener('click', () => { karta = id; vykresli(); });
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        karta = karta === 'otazky' ? 'seznam' : 'otazky';
        vykresli();
        zal[karta].focus();
      });
      zal[id] = b;
    }
    const nav = h('nav', { class: 'dd-kroky', 'aria-label': 'Kroky' }, box);
    const telo = h('div', { class: 'dd-telo' }, box);
    const levy = h('div', { class: 'dd-levy' }, telo);
    const panel = h('div', { id: 'dd-panel', role: 'tabpanel' }, levy);
    const pravy = h('section', { class: 'dd-obraz', 'aria-label': 'Obrázek DAGu' }, telo);
    const plocha = h('div', { class: 'dd-plocha', tabindex: '0', role: 'group', 'aria-label': 'Obrázek DAGu, posouvá se do stran' }, pravy);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('role', 'img');
    plocha.appendChild(svg);
    const prazdny = h('p', { class: 'dd-prazdny', text: 'Tady se bude kreslit váš DAG.' }, plocha);
    const kStrane = h('p', { class: 'poznamka', hidden: true, text: 'Celý DAG uvidíte, když obrázek posunete do strany.' }, pravy);
    const legenda = h('ul', { class: 'dag-legenda' }, pravy);
    const vysledek = h('div', { class: 'dd-vysledek', role: 'status' }, pravy);
    const zpetTl = CL.tlacitko('Vrátit poslední změnu', 'zpet', pravy, 'male');
    zpetTl.disabled = true;
    zpetTl.addEventListener('click', () => {
      uloz();
      kroku--;
      CL.krok(-1);                                     // okno se načte znovu přes událost nacteno
      zpetTl.disabled = !kroku;
      if (zpetTl.disabled) document.getElementById('nastroj-titulek').focus({ preventScroll: true });
    });
    const pata = h('div', { class: 'lista-akci dd-pata' }, box);

    function nactiZnovu() {
      const novy = zKodu(CL.stav[v].g || '');
      zmeneno = false;
      if (novy.chyba || novy.velky) { N.zavri(); return; }
      const minule = par && [par.x.n, par.y.n];
      m = novy;
      nactiPary(minule);
      vykresli();
    }

    // ---------- dvojice X a Y a odpovědi k ní ----------
    const sRoli = (r) => m.uzly.filter((u) => u.role.has(r));
    const dvojice = () => sRoli('exposure').flatMap((x) => sRoli('outcome').filter((y) => y !== x).map((y) => [x, y]));
    function nactiPary(minule) {
      const dv = dvojice();
      odp = nactiOdpovedi(CL.stav[v].da, m, dv);
      const p = (minule && dv.find(([x, y]) => stejne(x.n, minule[0]) && stejne(y.n, minule[1]))) || dv[0];
      par = p ? zaznamPro(p[0], p[1]) : null;
    }
    function zaznamPro(x, y) {
      let o = odp.vse.find((q) => q.x === x && q.y === y);
      if (!o) { o = { x, y, n: undefined, b: 0, s: undefined, o: undefined, m: new Map(), c: new Map(), u: undefined }; odp.vse.push(o); }
      return o;
    }
    /** Má DAG pojmenované X i Y? */
    const mamXY = () => !!par && !!cistyNazev(par.x.n) && !!cistyNazev(par.y.n);
    const vstup = () => ({ ...E.vstupZListu(v), da: ulozOdpovedi(odp, m), vNastroji: true });
    const zDesignu = (...role) => role.some((r) => CL.stav[v].c.has(((CL.D.role && CL.D.role[v]) || {})[r]));
    /** Přiřazuje se X náhodně? Z oddílu Design to platí jen pro jediný prediktor, u víc prediktorů rozhoduje odpověď v kroku Začátek. */
    const nahodne = () => (par && par.n !== undefined ? par.n === 1 : !!par && sRoli('exposure').length === 1 && E.vstupZListu(v).nahodne);
    const SROVNANI = ['kontrolni', 'skupiny-existujici', 'skupiny-nahodne', 'exp-mezi', 'exp-smisene'];
    /** Jedna skupina měřená před a po: X dostanou všichni, nesrovnávají se lidé, ale doba před a po. */
    const jednaSkupina = () => zDesignu('pred-po') && !zDesignu(...SROVNANI, 'exp-uvnitr') && !(parseFloat(CL.stav[v].t[((CL.D.role && CL.D.role[v]) || {})['exp-pocet']]) > 1);
    /** Měří se závislá proměnná i před zásahem a je s kým srovnávat? Pak její dřívější hodnota není neměřená. */
    const predMereno = () => zDesignu('pred-po') && zDesignu(...SROVNANI);
    const bezSipky = () => m.uzly.filter((u) => cistyNazev(u.n) && !u.role.has('exposure') && !u.role.has('outcome') && !m.sipky.some((s) => s.a === u || s.b === u));
    const beztPricin = () => nahodne() || !!(par && par.b);
    const uzel = (n) => m.uzly.find((u) => stejne(u.n, n));
    const neznamy = () => uzel(NEZNAME), drivejsi = () => (par ? uzel(drive(cistyNazev(par.y.n))) : null);
    const mediatory = () => { if (!par) return []; const p = dosah(m, par.y, true); return [...dosah(m, par.x)].filter((u) => p.has(u) && u !== par.y); };
    const ucast = () => sRoli('selected')[0] || null;
    const jeZvlastni = (u) => stejne(u.n, NEZNAME) || (par && stejne(u.n, drive(par.y.n))) || /^Neznámé příčiny \(/.test(u.n);
    /** Proměnné, které mohou být společnou příčinou: nejsou to X, Y ani nic, co z nich plyne. */
    function kandidati() {
      const po = new Set([par.x, par.y, ...dosah(m, par.x), ...dosah(m, par.y)]);
      return m.uzly.filter((u) => !po.has(u) && !u.role.has('selected') && !jeZvlastni(u));
    }

    function pridejUzel(n, role, sipkyDo = [], sipkyOd = []) {
      const u = novyUzel(n, role);
      m.uzly.push(u);
      for (const b of sipkyDo) m.sipky.push({ a: u, b, op: '->', pos: null });
      for (const a of sipkyOd) m.sipky.push({ a, b: u, op: '->', pos: null });
      return u;
    }
    function odeberUzel(u) {
      m.uzly = m.uzly.filter((q) => q !== u);
      m.sipky = m.sipky.filter((s) => s.a !== u && s.b !== u);
    }
    /** Smaže proměnnou i s šipkami; „Vrátit zpět“ vrátí jen ji, i když se mezitím změnilo něco jiného. */
    function smazPromennou(u, potom) {
      const i = m.uzly.indexOf(u), sipky = m.sipky.filter((s) => s.a === u || s.b === u), model = m;
      const byl = par && (par.x === u || par.y === u);
      odeberUzel(u);
      if (byl) { const d = dvojice()[0]; par = d ? zaznamPro(d[0], d[1]) : null; if (!par) krok = 'zacatek'; }
      zmena();
      potom();
      if (!cistyNazev(u.n)) return;
      const vrat = vratPosledni;
      CL.zprava(`Proměnná ${uv(cistyNazev(u.n))} je odebraná.`, false, { text: 'Vrátit zpět', fn: () => {
        if (zavrene || model !== m) { vrat(); return; }
        m.uzly.splice(Math.min(i, m.uzly.length), 0, u);
        for (const s of sipky) if (m.uzly.includes(s.a) && m.uzly.includes(s.b) && !byloByDokola(m, s.a, s.b)) m.sipky.push(s);
        if (!par) { const d = dvojice()[0]; if (d) par = zaznamPro(d[0], d[1]); }
        zmena();
        vykresli(`n-${u.id}`);
      } });
    }
    function prejmenuj(u, novy) {
      const stary = cistyNazev(u.n), n = cistyNazev(novy);
      // uzly, které mají název proměnné v sobě, se přejmenují s ní
      if (stary && n && par && u === par.y) { const d = uzel(drive(stary)); if (d) d.n = drive(n); }
      if (stary && n) for (const q of m.uzly) if (/^Neznámé příčiny \(/.test(q.n)) q.n = q.n.replace(`(${stary},`, `(${n},`).replace(`, ${stary})`, `, ${n})`);
      u.n = novy;
    }

    // ---------- obrázek a co z něj plyne ----------
    let knihovna = !!window.GraphAnalyzer;
    if (!knihovna) E.nactiKnihovnu().then(() => { knihovna = true; if (!zavrene) { obraz(); if (krok === 'souhrn' && karta === 'otazky') vykresli(); } }).catch(() => {});
    const rozebrat = () => (knihovna ? E.analyzaDagu(doKodu(m), vstup()) : null);
    /** Rozbor právě procházené dvojice (nebo null). */
    const mojeDvojice = () => (mamXY() ? E.rozbor(doKodu(m), vstup()).dvojice.find((q) => q.x === cistyNazev(par.x.n) && q.y === cistyNazev(par.y.n)) || null : null);
    function obraz() {
      const kod = doKodu(m), res = kod ? Dag.parse(kod) : null;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      legenda.innerHTML = '';
      const je = !!(res && res.graf);
      svg.style.display = je ? 'block' : 'none';
      prazdny.hidden = je;
      kStrane.hidden = true;
      if (je) {
        // tak široký, aby se vedle sebe vešly dva nejdelší názvy; na telefonu se pak obrázek posouvá do stran
        const nejdelsi = Math.max(...m.uzly.map((u) => Math.min(cistyNazev(u.n).length, 24))) * 7.4 + 24;
        const misto = plocha.clientWidth || 380, sirka = Math.round(Math.max(misto - 2, Math.min(440, 2 * nejdelsi + 100)));
        svg.style.width = sirka > misto ? `${sirka}px` : '100%';

        Dag.render(svg, res.graf, sirka, 300, { web: true, maxH: m.uzly.length > 10 ? 520 : 340 });
        const vic = svg.viewBox.baseVal.width > misto;
        plocha.tabIndex = vic ? 0 : -1;                // posouvat jde i z klávesnice, když je co
        kStrane.hidden = !vic;
        if (vic && par) {                              // uprostřed je dvojice, která se zrovna prochází
          const kraje = [...svg.querySelectorAll('rect[data-n]')].filter((r) => [par.x, par.y].some((u) => r.dataset.n === cistyNazev(u.n))).map((r) => [r.x.baseVal.value, r.x.baseVal.value + r.width.baseVal.value]);
          if (kraje.length) plocha.scrollLeft = (Math.min(...kraje.map((k) => k[0])) + Math.max(...kraje.map((k) => k[1]))) / 2 - misto / 2;
        }
        svg.setAttribute('aria-label', 'DAG: ' + (smerove(m).map((s) => `${cistyNazev(s.a.n)} ovlivňuje ${cistyNazev(s.b.n)}`).join(', ') || m.uzly.map((u) => cistyNazev(u.n)).join(', ')));
        for (const [trida, t] of Dag.legenda(res.graf)) h('span', { text: t }, h('li', { class: trida }, legenda));
      }
      const info = je && !(krok === 'souhrn' && karta === 'otazky') ? rozebrat() : null, text = info ? info.web : '';   // v souhrnu je totéž vlevo
      if (vysledek.dataset.text !== text) {
        vysledek.dataset.text = text;
        vysledek.innerHTML = '';
        for (const r of text.split('\n').filter(Boolean)) h('p', { text: r }, vysledek);
      }
    }

    // ---------- stavební prvky otázek ----------
    /** Zaškrtávací nebo přepínací volba jako tlačítko s textem. */
    function volba(rodic, { typ = 'checkbox', jmeno, text, ano, klic, fn, vypnuto }) {
      const l = h('label', { class: 'volba' }, rodic);
      const i = h('input', { type: typ, name: jmeno || null, 'data-f': klic || null, disabled: !!vypnuto }, l);
      const s = h('span', { text }, l);
      i.checked = !!ano;
      i.addEventListener('change', () => fn(i.checked, i));
      return { l, i, s };
    }
    const odstavec = (text, rodic = panel, trida = null) => h('p', { class: trida, text }, rodic);

    /** Otázka s odpověďmi „ano nebo nevím“ a „ne, protože“. stav: 'a' | 'n' | '' */
    function anoNe(rodic, { klic, otazka, stav, duvod, ano, ne, napsat, dalsi }) {
      const f = h('fieldset', { class: 'dd-otazka radek' }, rodic);
      h('legend', { text: otazka }, f);
      const v2 = h('div', { class: 'volby' }, f);
      const pod = h('div', { class: 'dd-pod' }, f);
      const ukaz = (st) => {
        pod.innerHTML = '';
        if (st === 'n') {
          h('label', { for: `dd-${klic}-proc`, text: 'Proč ne' }, pod);
          const t = h('input', { type: 'text', id: `dd-${klic}-proc`, 'data-f': `${klic}-proc`, maxlength: '300', autocomplete: 'off' }, pod);
          t.value = duvod() || '';
          t.addEventListener('input', () => { napsat(t.value); zmena(false); });
        } else if (st === 'a' && dalsi) dalsi(pod);
      };
      volba(v2, { typ: 'radio', jmeno: `dd-${klic}`, text: 'ano nebo nevím', ano: stav === 'a', klic: `${klic}-a`, fn: () => { ano(); zmena(); ukaz('a'); } });
      volba(v2, { typ: 'radio', jmeno: `dd-${klic}`, text: 'ne, protože…', ano: stav === 'n', klic: `${klic}-n`, fn: () => { ne(); zmena(); ukaz('n'); const t = pod.querySelector('input'); if (t) t.focus(); } });
      ukaz(stav);
      return f;
    }

    /** Seznam proměnných s vlivy, které mají, a s tím, jestli se budou měřit. Poslední řádek je vždy prázdný.
        proti = proměnná, na kterou se nástroj zeptá, když je označený jen vliv na Y; predem = co nová proměnná ovlivňuje už podle
        otázky; nemerit = nová proměnná začíná jako neměřená, i když je její název v Měření. */
    function seznamPromennych(rodic, promenne, cile, { proti, predem = [], nemerit } = {}) {
      const box2 = h('div', { class: 'dd-seznam' }, rodic);
      const radky = [];
      const obnovRady = () => radky.forEach((r) => r.rada());
      function radek(u, novy) {
        let v_modelu = !novy, sahnuto = !novy || !!nemerit;
        const d = h('div', { class: 'dd-prom', role: 'group' }, box2);
        const hl = h('div', { class: 'dd-prom-hlava' }, d);
        const inp = h('input', { type: 'text', 'data-f': `n-${u.id}`, maxlength: '80', autocomplete: 'off', placeholder: novy ? (radky.length ? 'další proměnná' : 'název proměnné') : null }, hl);
        inp.value = u.n;
        const pryc = h('button', { type: 'button', class: 'jen-ikona' }, hl);
        pryc.appendChild(CL.ikona('krizek'));
        const r1 = h('div', { class: 'radek dd-volby' }, d);
        const vl = h('div', { class: 'volby' }, r1);
        const mr = h('div', { class: 'volby dd-merim', role: 'radiogroup' }, r1);
        const rada = h('p', { class: 'dd-rada', role: 'status' }, d);
        const zaved = () => {
          if (v_modelu) return;
          v_modelu = true;
          m.uzly.push(u);
          for (const c of predem) m.sipky.push({ a: u, b: c, op: '->', pos: null });
        };
        for (const c of cile) {
          volba(vl, { text: `ovlivňuje ${uv(cistyNazev(c.n))}`, ano: jeSipka(m, u, c) || (novy && predem.includes(c)), klic: `s-${u.id}-${c.id}`, fn: (ano) => {
            zaved();
            if (ano) { if (!jeSipka(m, u, c)) m.sipky.push({ a: u, b: c, op: '->', pos: null }); } else odeberSipku(m, u, c);
            obnovRady();
            zmena();
          } });
        }
        const merim = volba(mr, { typ: 'radio', jmeno: `mer-${u.id}`, text: 'budu měřit', ano: !u.role.has('latent'), klic: `m-${u.id}-1`, fn: () => nastavMereni(true) });
        const nemerim = volba(mr, { typ: 'radio', jmeno: `mer-${u.id}`, text: 'nebudu měřit', ano: u.role.has('latent'), klic: `m-${u.id}-0`, fn: () => nastavMereni(false) });
        function nastavMereni(ano) { sahnuto = true; if (ano) u.role.delete('latent'); else { u.role.add('latent'); u.role.delete('adjusted'); } zaved(); zmena(); }
        const popisky = () => {
          const n = cistyNazev(u.n);
          d.setAttribute('aria-label', n ? `Proměnná ${n}` : 'Nová proměnná');
          inp.setAttribute('aria-label', n ? 'Název proměnné' : 'Název nové proměnné');
          mr.setAttribute('aria-label', `Měření: ${n || 'nová proměnná'}`);
          pryc.setAttribute('aria-label', `Odebrat proměnnou ${n}`);
          pryc.style.visibility = v_modelu ? '' : 'hidden';
          d.classList.toggle('nova', !n);
        };
        inp.addEventListener('input', () => {
          const prvni = !cistyNazev(u.n) && cistyNazev(inp.value);
          prejmenuj(u, inp.value);
          if (cistyNazev(u.n)) zaved();
          if (!sahnuto) {                              // co je v Měření, to se bude měřit; dokud si člověk nevybere sám
            const ano = vTextu(u.n, E.vstupZListu(v).mereni);
            if (ano) u.role.delete('latent'); else u.role.add('latent');
            merim.i.checked = ano;
            nemerim.i.checked = !ano;
          }
          if (prvni && radky[radky.length - 1].u === u) radek(novyUzel('', ['latent']), true);
          popisky();
          obnovRady();
          zmena(false);
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          const dal = radky[radky.findIndex((r) => r.u === u) + 1];
          if (dal) dal.inp.focus();
        });
        inp.addEventListener('paste', (e) => {         // víc řádků ze schránky = víc proměnných
          const cary = ((e.clipboardData && e.clipboardData.getData('text')) || '').split(/\r?\n/).map(cistyNazev).filter(Boolean).slice(0, 20);
          if (cary.length < 2) return;
          e.preventDefault();
          inp.value = cistyNazev(inp.value) || cary.shift();
          inp.dispatchEvent(new Event('input'));
          for (const t of cary) { const posl = radky[radky.length - 1]; posl.inp.value = t; posl.inp.dispatchEvent(new Event('input')); }
        });
        pryc.addEventListener('click', () => {
          const i = radky.findIndex((r) => r.u === u);
          smazPromennou(u, () => { radky.splice(i, 1); d.remove(); obnovRady(); radky[Math.min(i, radky.length - 1)].inp.focus(); });
        });
        const z = { u, inp, rada() {
          const n = cistyNazev(u.n), ven = smerove(m).filter((s) => s.a === u).map((s) => s.b);
          let t = '', informace = false;
          if (!n) t = ven.length ? 'Napište název proměnné.' : '';
          else if (m.uzly.some((q) => q !== u && stejne(q.n, u.n))) t = `Proměnná ${uv(n)} už v DAGu je. Upravte původní proměnnou, nebo tuto pojmenujte jinak.`;
          else if (!ven.length) t = 'Označte, co tato proměnná ovlivňuje.';
          else if (proti && ven.length === 1 && cile.includes(ven[0])) {
            const jiny = ven[0] === par.y ? proti : par.y;
            t = `Označil/a jste jen vliv na ${uv(cistyNazev(ven[0].n))}. Může tato proměnná ovlivňovat i ${uv(cistyNazev(jiny.n))}, třeba přes něco dalšího? Pokud ne, v DAGu být nemusí.`;
          } else if (ven.some((q) => !cile.includes(q))) {
            informace = true;
            t = `Ovlivňuje také ${vycet(ven.filter((q) => !cile.includes(q)).map((q) => cistyNazev(q.n)))}.`;
          }
          if (rada.textContent !== t) rada.textContent = t;
          rada.classList.toggle('informace', informace);
        } };
        popisky();
        radky.push(z);
        z.rada();
        return z;
      }
      for (const u of promenne) radek(u, false);
      radek(novyUzel('', ['latent']), true);
      return { pridej(n) { const r = radky[radky.length - 1]; r.inp.value = n; r.inp.dispatchEvent(new Event('input')); return r; } };
    }

    // co už je na listu a v DAGu chybí: jen vlastní texty studentky nebo studenta
    function zListu() {
      const st = CL.stav[v], role = (CL.D.role && CL.D.role[v]) || {}, texty = [];
      const pridej = (t, oddelovac) => String(t || '').split(oddelovac).map((r) => cistyNazev(r.split(/[(–:]/)[0])).filter((r) => r.length > 1 && r.length <= 60).forEach((r) => texty.push(r));
      pridej(String(st.t[ID_PREDIKTORY] || '').split('\n').map((r) => r.split(',')[0]).join('\n'), '\n');
      for (const x of (st.m && Array.isArray(st.m.n) ? st.m.n : [])) if (x && typeof x === 'object' && x.role !== 'zp') pridej(x.konstrukt, '\n');
      pridej(st.t[role['skupiny-lisi']], /[,;\n]/);
      const out = [];
      for (const t of texty) if (!m.uzly.some((u) => vTextu(u.n, t)) && !out.some((q) => vTextu(q, t, true))) out.push(t);
      return out.slice(0, 8);
    }
    function pripomen(rodic, text, polozky, fn) {
      if (!polozky.length) return;
      const d = h('div', { class: 'dd-pripomen' }, rodic);
      h('p', { text }, d);
      const t = h('div', { class: 'dd-cipy' }, d);
      for (const p of polozky) {
        const b = CL.tlacitko(p, 'plus', t, 'male');
        b.addEventListener('click', () => { const dalsi = b.nextElementSibling || b.previousElementSibling; b.remove(); if (!t.children.length) d.remove(); fn(p, dalsi); });
      }
    }

    // ---------- kroky ----------
    const KROKY = {
      zacatek: { nazev: 'Začátek', kdy: () => true, hotovo: mamXY, kresli: krokZacatek },
      priciny: { nazev: 'Společné příčiny', kdy: () => !beztPricin(), hotovo: () => (par.s !== undefined || !!neznamy()) && !bezSipky().length, kresli: krokPriciny },
      smer: { nazev: 'Směr a čas', kdy: () => !beztPricin() && !jednaSkupina(), hotovo: () => (par.o !== undefined || !!drivejsi()) && casove().every((z) => par.c.has(z)), kresli: krokSmer },
      mediator: { nazev: 'Mediátor', kdy: () => mediatory().length > 0 || E.vstupZListu(v).mediace, kresli: krokMediator,
        hotovo: () => { const d = mojeDvojice(); return !!d && d.M.length > 0 && d.M.every((q) => d.spolecneM[q].length || par.m.has(uzel(q))); } },
      vysledek: { nazev: 'Co ještě ovlivňuje výsledek', kdy: nahodne, hotovo: () => kandidati().some((u) => jeSipka(m, u, par.y)), kresli: krokVysledek },
      vyber: { get nazev() { return nahodne() ? 'Kdo studii dokončí' : 'Kdo se do studie dostane'; }, kdy: () => true, hotovo: () => par.u !== undefined || !!ucast(), kresli: krokVyber },
      souhrn: { nazev: 'Souhrn', kdy: () => true, hotovo: () => false, kresli: krokSouhrn },
    };
    const viditelne = () => Object.keys(KROKY).filter((k) => k === 'zacatek' || (mamXY() ? KROKY[k].kdy() : ['priciny', 'smer', 'vyber', 'souhrn'].includes(k)));
    const naKrok = (k) => {
      krok = k;
      karta = 'otazky';
      vykresli();
      panel.querySelector('h3').focus({ preventScroll: true });
      document.getElementById('nastroj-dialog').scrollTop = 0;
    };

    function znackyKroku() {
      if (karta !== 'otazky') return;
      const seznam = viditelne();
      if (!seznam.includes(krok)) return;
      nav.innerHTML = '';
      const ol = h('ol', {}, nav);
      seznam.forEach((k, i) => {
        const hotovo = mamXY() && KROKY[k].hotovo();
        const b = h('button', { type: 'button', 'aria-current': k === krok ? 'step' : null, disabled: !mamXY() && k !== 'zacatek', class: hotovo ? 'hotovo' : null, 'data-f': `k-${k}` }, h('li', {}, ol));
        const c = h('span', { class: 'dd-cislo', 'aria-hidden': 'true' }, b);
        if (hotovo && k !== krok) c.appendChild(CL.ikona('fajfka')); else c.textContent = String(i + 1);
        h('span', { class: 'dd-krok-nazev', text: KROKY[k].nazev }, b);
        if (hotovo) h('span', { class: 'sr', text: ', hotovo' }, b);
        b.addEventListener('click', () => naKrok(k));
      });
    }

    /** Nastaví prediktor nebo závislou proměnnou. Když mezi X a Y nevede žádná cesta, přidá šipku X → Y. */
    function nastavRoli(r, u) {
      const druha = r === 'exposure' ? 'outcome' : 'exposure';
      for (const q of sRoli(r)) if (q !== u) q.role.delete(r);
      if (u) { u.role.delete(druha); for (const x of ['latent', 'adjusted', 'selected']) u.role.delete(x); u.role.add(r); }
      const d = dvojice()[0];
      par = d ? zaznamPro(d[0], d[1]) : null;
      if (!par || dosah(m, par.x).has(par.y) || dosah(m, par.y).has(par.x)) return;
      m.sipky = m.sipky.filter((s) => !spojuje(s, par.x, par.y) || s.op === '<->');   // společná příčina zůstane, čára bez směru dostane směr
      m.sipky.push({ a: par.x, b: par.y, op: '->', pos: null });
    }

    function krokZacatek() {
      nadpis('Začátek');
      odstavec('Projdete krátké otázky a doplníte proměnné, které v DAGu chybí. Co přidáte, hned vidíte v obrázku a uloží se do listu. Krok můžete přeskočit a vrátit se k němu později.');
      if (E.vstupZListu(v).popis) odstavec('U čistě popisné otázky DAG být nemusí.', panel, 'poznamka');
      const dv = dvojice();
      if (dv.length > 1) {
        h('label', { for: 'dd-par', text: 'Vztah, který teď projdete' }, panel);
        const s = h('select', { id: 'dd-par', 'data-f': 'par' }, panel);
        dv.forEach(([x, y], i) => h('option', { value: String(i), text: `${cistyNazev(x.n)} → ${cistyNazev(y.n)}` }, s));
        s.value = String(Math.max(0, dv.findIndex(([x, y]) => par && x === par.x && y === par.y)));
        s.addEventListener('change', () => { const [x, y] = dv[Number(s.value)]; par = zaznamPro(x, y); vykresli('par'); });
        odstavec('Role proměnných změníte v záložce Proměnné a šipky.', panel, 'poznamka');
      } else {
        const m2 = h('div', { class: 'dd-xy' }, panel);
        poleXY(m2, 'exposure', 'Prediktor (X)', 'x');
        poleXY(m2, 'outcome', 'Závislá proměnná (Y)', 'y');
        odstavec('', panel, 'dd-chyba').setAttribute('role', 'alert');
      }
      const pod = h('div', {}, panel);
      doplnXY(pod);
      obousmerne(panel);
    }
    /** Pole pro X nebo Y: v prázdném DAGu text, jinak výběr z proměnných v DAGu nebo nová. */
    function poleXY(rodic, role, popisek, klic) {
      const d = h('div', {}, rodic);
      const id = `dd-${klic}`, vsechny = m.uzly.filter((u) => cistyNazev(u.n) && !u.role.has('selected'));
      let uz = sRoli(role)[0] || null;
      const vyber = vsechny.some((u) => !u.role.has('exposure') && !u.role.has('outcome'));
      h('label', { for: vyber ? `${id}-v` : id, text: popisek }, d);
      const text = (kam) => {
        const t = h('input', { type: 'text', id, 'data-f': klic, maxlength: '80', autocomplete: 'off', 'aria-label': vyber ? `${popisek}: název nové proměnné` : null }, kam);
        t.value = uz ? uz.n : '';
        t.addEventListener('input', () => {
          if (uz) prejmenuj(uz, t.value);              // proměnná bez názvu se do listu nezapíše
          else if (cistyNazev(t.value)) { uz = novyUzel(t.value); m.uzly.push(uz); nastavRoli(role, uz); }
          chybaXY();
          doplnXY();
          zmena(false);
        });
        return t;
      };
      if (!vyber) {
        const t = text(d);
        const navrhy = !uz ? navrhyXY(role) : [];
        pripomen(d, 'Z oddílu Měření:', navrhy, (n) => { t.value = n; t.dispatchEvent(new Event('input')); const zbyle = d.querySelector('.dd-pripomen'); if (zbyle) zbyle.remove(); t.focus(); });
        return;
      }
      const s = h('select', { id: `${id}-v`, 'data-f': `${klic}-v` }, d);
      h('option', { value: '', text: 'vyberte' }, s);
      for (const u of vsechny) h('option', { value: u.id, text: cistyNazev(u.n) }, s);
      h('option', { value: '+', text: 'nová proměnná…' }, s);
      s.value = uz ? uz.id : '';
      const nove = h('div', { class: 'dd-nova' }, d);
      s.addEventListener('change', () => {
        nove.innerHTML = '';
        if (s.value === '+') { uz = null; text(nove).focus(); return; }
        const u = m.uzly.find((q) => q.id === s.value) || null;
        nastavRoli(role, u);
        zmena();
        vykresli(`${klic}-v`);
      });
    }
    function navrhyXY(role) {
      const st = CL.stav[v], cast = (t) => String(t || '').split('\n').map((r) => cistyNazev(r.split(/[(,–:]/)[0])).filter((r) => r.length > 1 && r.length <= 60);
      const n = (st.m && Array.isArray(st.m.n) ? st.m.n : []).filter((x) => x && typeof x === 'object');
      const t = role === 'outcome' ? [...cast(st.t[ID_ZAVISLA]), ...n.filter((x) => x.role === 'zp').flatMap((x) => cast(x.konstrukt))] :
        [...cast(st.t[ID_PREDIKTORY]), ...n.filter((x) => x.role === 'pred').flatMap((x) => cast(x.konstrukt))];
      return t.filter((x, i) => !t.slice(0, i).some((q) => vTextu(q, x, true))).slice(0, 5);
    }
    function chybaXY(text = '') { const c = panel.querySelector('.dd-chyba'); if (c) c.textContent = text; }

    /** Co se ukáže, až jsou X i Y: jak X vzniká. */
    let podXY = null;
    function doplnXY(kam) {
      if (kam) podXY = kam;
      if (!podXY || !podXY.isConnected) return;
      const klic = mamXY() ? `${par.x.id}|${par.y.id}` : '';
      const dosad = (sablona) => sablona.replace('{X}', () => cistyNazev(par.x.n)).replace('{Y}', () => cistyNazev(par.y.n));
      if (!kam && klic && podXY.dataset.par === klic) {  // stejná dvojice, jen se píše název
        podXY.querySelectorAll('[data-x]').forEach((e) => { e.textContent = dosad(e.dataset.x); });
        return;
      }
      podXY.dataset.par = klic;
      podXY.innerHTML = '';
      if (!mamXY()) return;
      const sText = (el, sablona) => { el.dataset.x = sablona; el.textContent = dosad(sablona); };
      const f = h('fieldset', { class: 'dd-otazka radek' }, podXY);
      h('legend', { text: 'Platí o prediktoru něco z toho?' }, f);
      const vl = h('div', { class: 'volby' }, f), pod = h('div', { class: 'dd-pod' }, f);
      const a = volba(vl, { text: '', ano: nahodne(), klic: 'nahodne', fn: (ano) => { par.n = ano ? 1 : 0; if (ano) { par.b = 0; b.i.checked = false; } hotovo(); } });
      const b = volba(vl, { text: '', ano: !!par.b, klic: 'neovlivni', fn: (ano) => { par.b = ano ? 1 : 0; if (ano) { par.n = 0; a.i.checked = false; } hotovo(); } });
      const uvnitr = E.vstupZListu(v).uvnitr;
      sText(a.s, uvnitr ? '„{X}“ je podmínka a každý projde všemi podmínkami' : '„{X}“ přiřazuji náhodně');
      sText(b.s, 'nic z toho, co zkoumám, nemůže „{X}“ ovlivnit (platí třeba pro věk)');
      if (dvojice().length > 1 && E.vstupZListu(v).nahodne) {
        h('p', { class: 'poznamka', text: 'Zaškrtněte jen u podmínky, do které lidi zařazujete. Věk, návyky nebo skóre z dotazníku náhodně přiřazené nejsou.' }, f).after(pod);
      }
      const hotovo = () => { zmena(); ukaz(); };
      const ukaz = () => {
        pod.innerHTML = '';
        if (nahodne()) sText(h('p', {}, pod), `${uvnitr ? 'Každý projde všemi podmínkami, „{X}“ proto' : 'Proměnnou „{X}“ přiřazujete náhodně, proto'} s „{Y}“ společnou příčinu nemá. Kroky „Společné příčiny“ a „Směr a čas“ se přeskočí.`);
        else if (par.b) sText(h('p', {}, pod), 'Kroky „Společné příčiny“ a „Směr a čas“ se přeskočí.');
        else return;
        const rodice = smerove(m).filter((s) => s.b === par.x).map((s) => s.a);
        if (!rodice.length) return;
        h('p', { class: 'dd-rada', text: `V DAGu teď ale do ${uv(cistyNazev(par.x.n))} vede šipka od ${vycet(rodice.map((u) => cistyNazev(u.n)))}.` }, pod);
        h('button', { type: 'button', class: 'male', text: rodice.length > 1 ? 'Odebrat tyto šipky' : 'Odebrat tuto šipku' }, pod).addEventListener('click', () => {
          for (const u of rodice) odeberSipku(m, u, par.x);
          zmena();
          ukaz();
          (nahodne() ? a : b).i.focus();
        });
      };
      ukaz();
    }
    /** Obousměrná šipka z editoru znamená neměřenou společnou příčinu; nástroj nabídne ji zakreslit jako proměnnou. */
    function obousmerne(rodic) {
      const s = m.sipky.find((q) => q.op === '<->');
      if (!s) return;
      const d = h('div', { class: 'dd-pripomen' }, rodic);
      h('p', { text: `Mezi ${uv(s.a.n)} a ${uv(s.b.n)} vede obousměrná šipka. Znamená společnou příčinu, kterou neměříte.` }, d);
      h('button', { type: 'button', class: 'male', text: 'Zakreslit ji jako neměřenou proměnnou' }, d).addEventListener('click', () => { rozdelObousmernou(s); vykresli(); panel.querySelector('h3').focus(); });
    }
    function rozdelObousmernou(s) {
      m.sipky = m.sipky.filter((q) => q !== s);
      const xy = par && [par.x, par.y].includes(s.a) && [par.x, par.y].includes(s.b);
      const n = xy ? NEZNAME : nezM(cistyNazev(s.a.n), cistyNazev(s.b.n)), u = uzel(n) || pridejUzel(n, ['latent']);
      for (const b of [s.a, s.b]) if (!jeSipka(m, u, b)) m.sipky.push({ a: u, b, op: '->', pos: null });
      zmena();
    }

    function krokPriciny() {
      nadpis('Společné příčiny');
      const X = uv(cistyNazev(par.x.n)), Y = uv(cistyNazev(par.y.n));
      const jedna = jednaSkupina();
      odstavec(jedna ? `${X} dostanou všichni, srovnáváte proto dobu před a po. Co dalšího se mezi oběma měřeními změní a ovlivňuje ${Y}? Například období semestru, opakované vyplnění dotazníku ` +
        'nebo to, že se přihlásili lidé, kterým bylo zrovna nejhůř. Bez kontrolní skupiny tyto vlivy od účinku zásahu neoddělíte.' :
        `Proč se lidé liší v proměnné ${X}? Které z těch důvodů ovlivňují i ${Y}? Projděte postupně, jací lidé jsou, v jaké situaci žijí, jak odpovídají na otázky a co zmiňují dřívější studie. ` +
        'Zapište i to, co neumíte změřit, každou proměnnou na nový řádek.');
      const pred = h('div', {}, panel);
      const s = seznamPromennych(panel, kandidati(), [par.x, ...mediatory().slice(0, 3), par.y], { proti: par.x, ...(jedna ? { predem: [par.x, par.y], nemerit: true } : {}) });
      pripomen(pred, 'V listu máte, v DAGu ne:', zListu(), (n) => { s.pridej(n).inp.focus(); });
      anoNe(panel, { klic: 'neznamy', otazka: `Existuje ještě něco, co ovlivňuje ${X} i ${Y} a co neumíte pojmenovat nebo změřit?`, stav: neznamy() ? 'a' : par.s !== undefined ? 'n' : '',
        duvod: () => par.s, napsat: (t) => { par.s = t; },
        ano: () => { par.s = undefined; if (!neznamy()) pridejUzel(NEZNAME, ['latent'], [par.x, par.y]); },
        ne: () => { par.s = par.s || ''; const u = neznamy(); if (u) odeberUzel(u); },
        dalsi: (kam) => odstavec(`V DAGu to zastupuje neměřená proměnná ${uv(NEZNAME)}.`, kam, 'poznamka') });
    }

    /** Proměnné, u kterých se ptáme na čas: vede od nich šipka do X, nebo o nich už odpověď je. */
    const casove = () => m.uzly.filter((u) => u !== par.y && !jeZvlastni(u) && cistyNazev(u.n) && (jeSipka(m, u, par.x) || ['r', 'o'].includes(par.c.get(u))));
    function krokSmer() {
      nadpis('Směr a čas');
      const x = cistyNazev(par.x.n), y = cistyNazev(par.y.n), X = uv(x), Y = uv(y);
      odstavec('Šipky v DAGu nesmějí vést dokola. Opačný směr proto zachytí dřívější hodnota závislé proměnné: ovlivňuje prediktor i to, jak závislá proměnná vyjde teď.');
      anoNe(panel, { klic: 'smer', otazka: `Může ${Y} ovlivňovat ${X}?`, stav: drivejsi() ? 'a' : par.o !== undefined ? 'n' : '', duvod: () => par.o, napsat: (t) => { par.o = t; },
        ano: () => { par.o = undefined; if (!drivejsi()) pridejUzel(drive(y), predMereno() ? [] : ['latent'], [par.x, par.y]); },
        ne: () => { par.o = par.o || ''; const u = drivejsi(); if (u) odeberUzel(u); },
        dalsi: (kam) => {
          odstavec(`V DAGu to zastupuje proměnná ${uv(drive(y))}.`, kam, 'poznamka');
          const vl = h('div', { class: 'volby' }, kam), u = drivejsi();
          let podleDesignu = () => {};
          volba(vl, { text: `${Y} měřím i před ${X}`, ano: u && !u.role.has('latent'), klic: 'smer-mer', fn: (ano) => {
            const q = drivejsi();
            if (!q) return;
            if (ano) q.role.delete('latent'); else q.role.add('latent');
            zmena();
            podleDesignu();
          } });
          if (!predMereno()) return;
          const p = odstavec('', kam, 'poznamka');
          podleDesignu = () => { p.textContent = u.role.has('latent') ? 'V oddílu Design máte zaškrtnuté „měřím před a po“.' : 'Zaškrtnuto podle oddílu Design (měřím před a po).'; };
          podleDesignu();
        } });
      for (const z of casove()) otazkaCasu(z, X);
    }
    function otazkaCasu(z, X) {
      const Z = uv(cistyNazev(z.n)), f = h('fieldset', { class: 'dd-otazka radek' }, panel);
      h('legend', { text: `Je hodnota proměnné ${Z} daná dřív než hodnota proměnné ${X}?` }, f);
      const vl = h('div', { class: 'volby' }, f), pod = h('div', { class: 'dd-pod' }, f), st = () => par.c.get(z);
      const zpatky = () => { odeberSipku(m, par.x, z); if (!jeSipka(m, z, par.x) && !byloByDokola(m, z, par.x)) m.sipky.push({ a: z, b: par.x, op: '->', pos: null }); };
      const odpovez = (k) => { zpatky(); par.c.set(z, k); zmena(); dal(''); };
      volba(vl, { typ: 'radio', jmeno: `cas-${z.id}`, text: 'ano', ano: st() === 'a', klic: `c-${z.id}-a`, fn: () => odpovez('a') });
      volba(vl, { typ: 'radio', jmeno: `cas-${z.id}`, text: 'ne', ano: ['r', 'o'].includes(st()), klic: `c-${z.id}-r`, fn: () => dal('ne') });
      volba(vl, { typ: 'radio', jmeno: `cas-${z.id}`, text: 'nevím', ano: st() === 'n', klic: `c-${z.id}-n`, fn: () => odpovez('n') });
      function dal(k) {
        pod.innerHTML = '';
        if (k !== 'ne') return;
        const g = h('fieldset', { class: 'dd-otazka radek' }, pod);
        h('legend', { text: `Mění ${X} proměnnou ${Z}?` }, g);
        const v3 = h('div', { class: 'volby' }, g), rada = h('p', { class: 'dd-info', role: 'status' }, g);
        const zapis = () => {
          let t = '';
          if (st() === 'r') t = `Šipka teď vede od ${X} k ${Z}.${dosah(m, z).has(par.y) ? ` ${Z} je v DAGu mediátor.` : ''}`;
          if (st() === 'o') t = `Šipka od ${Z} k ${X} je odebraná.`;
          rada.textContent = t;
        };
        volba(v3, { typ: 'radio', jmeno: `meni-${z.id}`, text: 'ano', ano: st() === 'r', klic: `d-${z.id}-a`, fn: (ano, inp) => {
          odeberSipku(m, z, par.x);
          if (byloByDokola(m, par.x, z)) {             // z ovlivňuje X ještě přes něco jiného
            zpatky();
            inp.checked = false;
            rada.textContent = `Šipky by vedly dokola, protože ${Z} ovlivňuje ${X} i přes jinou proměnnou.`;
            return;
          }
          if (!jeSipka(m, par.x, z)) m.sipky.push({ a: par.x, b: z, op: '->', pos: null });
          par.c.set(z, 'r');
          zmena();
          zapis();
        } });
        volba(v3, { typ: 'radio', jmeno: `meni-${z.id}`, text: 'ne', ano: st() === 'o', klic: `d-${z.id}-n`, fn: () => { odeberSipku(m, z, par.x); odeberSipku(m, par.x, z); par.c.set(z, 'o'); zmena(); zapis(); } });
        zapis();
      }
      if (['r', 'o'].includes(st())) dal('ne');
    }

    function krokMediator() {
      nadpis('Mediátor');
      const M = mediatory().filter((u) => cistyNazev(u.n)), Y = uv(cistyNazev(par.y.n)), X = uv(cistyNazev(par.x.n));
      if (!M.length) {
        const NENI = 'V hypotézách píšete o mediaci, v DAGu ale mediátor není.', uvod = odstavec(NENI);
        h('label', { for: 'dd-med', text: 'Mediátor (M)' }, panel);
        h('p', { class: 'poznamka', id: 'dd-med-n', text: `přes co ${X} na ${Y} působí` }, panel);
        const t = h('input', { type: 'text', id: 'dd-med', 'data-f': 'med', maxlength: '80', autocomplete: 'off', 'aria-describedby': 'dd-med-n' }, panel);
        let u = null;
        t.addEventListener('input', () => {
          if (!u && cistyNazev(t.value)) { u = pridejUzel(t.value, [], [par.y], [par.x]); } else if (u && cistyNazev(t.value)) prejmenuj(u, t.value); else if (u) { odeberUzel(u); u = null; }
          zmena(false);
          uvod.textContent = u ? 'Mediátor je v DAGu. Teď projděte, co ovlivňuje mediátor i závislou proměnnou.' : NENI;
        });
        return;
      }
      odstavec((M.length === 1 ? `Co ovlivňuje ${uv(cistyNazev(M[0].n))} a zároveň ${Y}?` : `Co ovlivňuje některý z mediátorů a zároveň ${Y}?`) +
        ' Když odhadujete, kolik efektu jde přes mediátor, musíte počítat i s těmito společnými příčinami. Platí to i v experimentu, protože mediátor lidem náhodně nepřiřazujete.');
      seznamPromennych(panel, kandidati(), [...(beztPricin() ? [] : [par.x]), ...M.slice(0, 3), par.y], { proti: M[0] });
      if (!E.vstupZListu(v).mediace) return;
      for (const q of M.slice(0, 3)) {
        const n = nezM(cistyNazev(q.n), cistyNazev(par.y.n)), je = () => uzel(n);
        anoNe(panel, { klic: `med-${q.id}`, otazka: `Existuje ještě něco, co ovlivňuje ${uv(cistyNazev(q.n))} i ${Y} a co neumíte pojmenovat nebo změřit?`, stav: je() ? 'a' : par.m.has(q) ? 'n' : '',
          duvod: () => par.m.get(q), napsat: (t) => par.m.set(q, t),
          ano: () => { par.m.delete(q); if (!je()) pridejUzel(n, ['latent'], [q, par.y]); },
          ne: () => { par.m.set(q, par.m.get(q) || ''); const u = je(); if (u) odeberUzel(u); },
          dalsi: (kam) => odstavec(`V DAGu to zastupuje neměřená proměnná ${uv(n)}.`, kam, 'poznamka') });
      }
    }

    /** Po náhodném přiřazení: na čem závislá proměnná záleží nejvíc. Vztah to nezkresluje, v modelu to odhad zpřesní. */
    function krokVysledek() {
      nadpis('Co ještě ovlivňuje výsledek');
      // vlastnosti lidí odhad zpřesní, jen když jsou v podmínkách různí lidé
      odstavec(`Co kromě ${uv(cistyNazev(par.x.n))} nejvíc ovlivňuje ${uv(cistyNazev(par.y.n))}? ${E.vstupZListu(v).uvnitr ?
        'Zapište hlavně to, co se u téhož člověka mezi podmínkami mění, například pořadí podmínek nebo únava.' : 'Zapište hlavně to, co můžete změřit před zařazením.'}`);
      seznamPromennych(panel, kandidati(), [par.y], { predem: [par.y] });
    }

    function krokVyber() {
      const nah = nahodne();
      nadpis(KROKY.vyber.nazev);
      odstavec(nah ? 'Kdo studii nedokončí nebo vypadne z analýzy? Označte proměnné z DAGu, které to ovlivňují. Kdo se přihlásí, srovnání podmínek nezkreslí, ' +
        `${E.vstupZListu(v).uvnitr ? 'protože každý projde všemi podmínkami' : 'protože o podmínce rozhoduje až potom náhoda'}. ` + 'Ovlivní to jen, na koho můžete výsledky zobecnit.' : 'Podle čeho se lidé o studii dozvědí, přihlásí se a dokončí ji? Označte proměnné z DAGu, které to ovlivňují.');
      const id = ((CL.D.role && CL.D.role[v]) || {}).oslovim, oslovim = id && !nah ? String(CL.stav[v].t[id] || '').trim() : '';
      if (oslovim) { const p = h('div', { class: 'dd-pripomen' }, panel); h('p', { text: 'V listu máte, jak participanty oslovíte:' }, p); h('p', { class: 'dd-citat', text: oslovim }, p); }
      const f = h('fieldset', { class: 'dd-otazka radek' }, panel);
      h('legend', { text: nah ? 'To, jestli lidé studii dokončí, ovlivňuje:' : 'To, jestli se lidé zúčastní a studii dokončí, ovlivňuje:' }, f);
      const vl = h('div', { class: 'volby' }, f), rada = h('p', { class: 'dd-info', role: 'status' }, f);
      const S0 = ucast(), rodice = () => { const S = ucast(); return S ? smerove(m).filter((s) => s.b === S).map((s) => s.a) : par.u || []; };
      const poS = S0 ? dosah(m, S0) : new Set();
      const promenne = m.uzly.filter((u) => u !== S0 && cistyNazev(u.n) && !poS.has(u) && !(jeZvlastni(u) && !stejne(u.n, drive(par.y.n))));
      const policka = new Map(), novy = nah ? DOKONCENI : UCAST;
      /** Změní rozbor dvojice, když výběr ovlivňuje jen proměnná u? Ano, když je sama collider. S = uzel výběru, který už v DAGu je. */
      const meniRozbor = (u, S) => {
        if (!knihovna) return false;
        const bez = { ...m, uzly: m.uzly.filter((q) => q !== S), sipky: m.sipky.filter((s) => s.a !== S && s.b !== S) }, s = novyUzel(novy, ['selected']);
        const co = (g) => { const d = E.rozbor(doKodu(g), vstup()).dvojice.find((q) => q.x === cistyNazev(par.x.n) && q.y === cistyNazev(par.y.n)); return d ? JSON.stringify([d.sady, d.vyberZkresluje]) : ''; };
        return co(bez) !== co({ ...bez, uzly: [...bez.uzly, s], sipky: [...bez.sipky, { a: u, b: s, op: '->', pos: null }] });
      };
      const zapis = () => {
        const ozn = promenne.filter((u) => policka.get(u).checked);
        nic.i.checked = !ozn.length && par.u !== undefined;
        let S = ucast();
        // jedna proměnná odhad obvykle nezmění; výjimka je závislá proměnná, mediátor, jejich následky a collider, výběr podle nich zkresluje i sám
        const treba = ozn.length > 1 || (ozn.length === 1 && ([par.y, ...mediatory()].some((q) => q === ozn[0] || dosah(m, q).has(ozn[0])) || meniRozbor(ozn[0], S)));
        if (treba) {
          if (!S) S = pridejUzel(novy, ['selected']);
          m.sipky = m.sipky.filter((s) => s.b !== S || s.op !== '->' || ozn.includes(s.a));
          for (const u of ozn) if (!jeSipka(m, u, S)) m.sipky.push({ a: u, b: S, op: '->', pos: null });
          par.u = undefined;
        } else {
          if (S) odeberUzel(S);
          par.u = ozn;
        }
        zmena();
        text();
      };
      const text = () => {
        const S = ucast(), r = rodice();
        rada.textContent = S ? `V DAGu to ukazuje proměnná ${uv(cistyNazev(S.n))}.` : r.length === 1 ? `Do DAGu se nic nepřidá. Když ${nah ? 'dokončení' : 'účast'} ovlivňuje jen ${uv(cistyNazev(r[0].n))}, odhad efektu to nezkreslí.` : '';
      };
      for (const u of promenne) policka.set(u, volba(vl, { text: cistyNazev(u.n), ano: rodice().includes(u), klic: `u-${u.id}`, fn: () => { par.u = par.u || []; zapis(); } }).i);
      const nic = volba(vl, { text: 'nic z DAGu', ano: !ucast() && par.u !== undefined && !par.u.length, klic: 'u-nic', fn: (ano) => {
        for (const i of policka.values()) i.checked = false;
        const S = ucast();
        if (S) odeberUzel(S);
        par.u = ano ? [] : undefined;
        zmena();
        text();
      } });
      text();
    }

    /** Věty o tom, co podle DAGu zůstává, v první osobě pro pole „Co může závěry ohrozit“. */
    function vetyLimitu(d, mediace) {
      const X = uv(d.x), Y = uv(d.y), out = [], U = d.castecna ? d.castecna.nemerene : [];
      const jine = U.filter((n) => n !== NEZNAME && n !== drive(d.y) && !n.startsWith('Neznám'));
      if (jine.length === 1) out.push(`${X} i ${Y} může ovlivňovat proměnná ${uv(jine[0])}, kterou neměřím. Část souvislosti proto může vznikat kvůli ní.`);
      if (jine.length > 1) out.push(`${X} i ${Y} mohou ovlivňovat proměnné ${vycet(jine)}, které neměřím. Část souvislosti proto může vznikat kvůli nim.`);
      if (U.some((n) => n === NEZNAME || (n.startsWith('Neznám') && n !== drive(d.y)))) out.push(`${X} i ${Y} může ovlivňovat něco, co neměřím a neumím pojmenovat.`);
      if (U.includes(drive(d.y))) out.push(`Vztah může vést i opačně, od ${Y} k ${X}. Dřívější hodnotu proměnné ${Y} neměřím.`);
      if (mediace) {
        for (const q of d.M) {
          const l = d.nemereneM[q] || [];
          if (!l.length) continue;
          const zname = l.filter((n) => !n.startsWith('Neznám'));
          const co = !zname.length ? 'může ovlivňovat něco, co neměřím' : zname.length === 1 ? `může ovlivňovat proměnná ${vycet(zname)}, kterou neměřím` :
            `mohou ovlivňovat proměnné ${vycet(zname)}, které neměřím`;
          out.push(`${uv(q)} i ${Y} ${co}. Odhad efektu přes ${uv(q)} proto může být zkreslený.`);
        }
      }
      if (d.vyberZkresluje) {
        out.push(`${d.nahodne ? 'Dokončení studie' : 'Účast ve studii'} ${d.rodiceVyberu.length > 1 ? 'mohly ovlivnit proměnné' : 'mohla ovlivnit proměnná'} ${vycet(d.rodiceVyberu)}, ` +
          `${d.nahodne ? 'srovnání podmínek proto může být zkreslené' : 'vztah proto může být zkreslený výběrem vzorku'}.`);
      }
      return out;
    }

    function krokSouhrn() {
      nadpis('Souhrn');
      const info = rozebrat();
      if (!info) { odstavec('Počítám, co DAG znamená…'); return; }
      const pocet = m.uzly.filter((u) => cistyNazev(u.n)).length, k = sRoli('latent').length;
      odstavec(`DAG má ${CL.tvar(pocet, 'proměnnou', 'proměnné', 'proměnných')}, ${k ? `z toho ${CL.tvar(k, 'neměřenou', 'neměřené', 'neměřených')}` : 'všechny měřené'}.` +
        (pocet >= 12 ? ' Proměnné, které mají stejné šipky dovnitř i ven, můžete spojit do jedné.' : ''));
      const chybi = viditelne().filter((q) => !['zacatek', 'souhrn'].includes(q) && !KROKY[q].hotovo());
      if (chybi.length) {
        const d = h('div', { class: 'dd-pripomen' }, panel);
        h('p', { text: 'Bez odpovědi zatím zůstává:' }, d);
        const t = h('div', { class: 'dd-cipy' }, d);
        for (const q of chybi) h('button', { type: 'button', class: 'male', text: KROKY[q].nazev }, t).addEventListener('click', () => naKrok(q));
      }
      const volne = bezSipky().map((u) => cistyNazev(u.n));
      if (volne.length) {
        const d = h('div', { class: 'dd-pripomen' }, panel);
        h('p', { text: volne.length > 1 ? `Bez šipky zůstávají: ${volne.join(', ')}. Doplňte, co ovlivňují, nebo je odeberte.` : `Bez šipky zůstává: ${volne[0]}. Doplňte, co ovlivňuje, nebo ji odeberte.` }, d);
        h('button', { type: 'button', class: 'male', text: 'Proměnné a šipky' }, d).addEventListener('click', () => { karta = 'seznam'; vykresli(); panel.querySelector('h3').focus(); });
      }
      const co = (nazev) => { const s = h('section', { class: 'dd-vystup' }, panel); h('h4', { text: nazev }, s); return s; };
      const dv = info.rozbor.dvojice, d = dv.find((q) => q.x === cistyNazev(par.x.n) && q.y === cistyNazev(par.y.n)) || dv[0];
      const s1 = co('Co DAG říká');
      for (const r of info.web.split('\n').filter(Boolean)) odstavec(r, s1);
      for (const w of info.varovani) odstavec(w, s1, 'varovani');
      const sady = E.sadyKVlozeni(info);
      const poleKontroluji = String(CL.stav[v].t['09muw'] || '').trim();
      if (sady.length) {
        const t = h('div', { class: 'dd-cipy' }, s1);
        for (const [i, s] of sady.entries()) {
          if (poleKontroluji.toLowerCase() === s.text.toLowerCase()) { h('p', { class: 'dd-je', tabindex: '-1', 'data-f': `v-k${i}`, text: `V poli „kontroluji (podle DAGu)“ máte: ${s.text}.` }, t); continue; }
          h('button', { type: 'button', class: 'male', 'data-f': `v-k${i}`, text: `Vložit „${s.text}“ do pole „kontroluji (podle DAGu)“` }, t).addEventListener('click', () => { E.vlozKontrolu(v, s.text); vykresli(`v-k${i}`); });
        }
      }
      if (!d || !d.sady) return;
      const mereni = E.vstupZListu(v).mereni, sada = E.sadyDvojice(d)[0] || [], nemam = sada.filter((n) => !vTextu(n, mereni));
      if (nemam.length) {
        const s2 = co('Co ještě změřit');
        odstavec(`V oddílu Měření zatím ${nemam.length > 1 ? 'nejsou' : 'není'}: ${nemam.join(', ')}.`, s2);
        h('button', { type: 'button', class: 'male', 'data-f': 'v-m', text: 'Přidat do Měření' }, s2).addEventListener('click', () => {
          const vrat = CL.najednou(v, () => CL.nastavText(v, ID_PREDIKTORY, [String(CL.stav[v].t[ID_PREDIKTORY] || '').trimEnd(), ...nemam.map((n) => `${n} (kontrolovaná)`)].filter(Boolean).join('\n')));
          CL.zprava('Doplněno do oddílu Měření. Nástroj k tomu napište tam.', false, { text: 'Vrátit zpět', fn: vrat });
          vykresli('v-l');
        });
      }
      const vety = vetyLimitu(d, E.vstupZListu(v).mediace), pole = String(CL.stav[v].t[ID_LIMITY] || ''), nove = vety.filter((t) => !pole.includes(t));
      if (vety.length) {
        const s3 = co('Co závěry omezuje');
        const ul = h('ul', {}, s3);
        for (const t of vety) h('li', { text: t }, ul);
        if (!nove.length) h('p', { class: 'dd-je', tabindex: '-1', 'data-f': 'v-l', text: 'V poli „Co může závěry ohrozit“ už to máte.' }, s3);
        else {
          h('button', { type: 'button', class: 'male', 'data-f': 'v-l', text: 'Přidat do „Co může závěry ohrozit“' }, s3).addEventListener('click', () => {
            const vrat = CL.najednou(v, () => CL.nastavText(v, ID_LIMITY, [pole.trimEnd(), ...nove].filter(Boolean).join('\n')));
            CL.zprava('Doplněno do pole „Co může závěry ohrozit“. Text si tam upravte.', false, { text: 'Vrátit zpět', fn: vrat });
            vykresli('v-l');
          });
        }
      }
      const dalsi = dvojice().filter(([x, y]) => x !== par.x || y !== par.y);
      if (dalsi.length) {
        const s4 = co('Další vztahy v DAGu');
        const t = h('div', { class: 'dd-cipy' }, s4);
        for (const [x, y] of dalsi.slice(0, 8)) h('button', { type: 'button', class: 'male', text: `Projít ${cistyNazev(x.n)} → ${cistyNazev(y.n)}` }, t).addEventListener('click', () => { par = zaznamPro(x, y); naKrok('zacatek'); });
      }
      odstavec(nahodne() ? 'Skončit můžete, když máte všechny kroky hotové a v DAGu je to, co závislou proměnnou ovlivňuje nejvíc.' :
        'Skončit můžete, když máte všechny kroky hotové a napadají vás už jen proměnné, které ovlivňují jedinou proměnnou v DAGu.', panel, 'poznamka');
    }

    // ---------- záložka Proměnné a šipky ----------
    const ROLE = [['', 'měřená'], ['exposure', 'prediktor (X)'], ['outcome', 'závislá proměnná (Y)'], ['adjusted', 'kontrolovaná'], ['latent', 'neměřená'], ['selected', 'určuje, kdo je ve vzorku']];
    const hlavniRole = (u) => (['exposure', 'outcome', 'selected', 'latent', 'adjusted'].find((r) => u.role.has(r)) || '');
    function seznam() {
      nadpis('Proměnné');
      odstavec('Napište proměnné, i ty, které neměříte, a u každé vyberte, čím v DAGu je. Pod nimi přidejte šipky.');
      const sez = h('div', { class: 'dd-tab' }, panel);
      const sipkyBox = h('div', {});
      const radky = [];
      let cekaSipka = null;                            // rozepsaná šipka, která ještě nemá obě proměnné
      const poPromennych = () => { const d = dvojice(); if (!par || !m.uzly.includes(par.x) || !d.some(([x, y]) => x === par.x && y === par.y)) par = d.length ? zaznamPro(d[0][0], d[0][1]) : null; };
      function radek(u, novy) {
        let v_modelu = !novy;
        const d = h('div', { class: 'dd-tab-radek', role: 'group' }, sez);
        const inp = h('input', { type: 'text', 'data-f': `n-${u.id}`, maxlength: '80', autocomplete: 'off', placeholder: novy ? 'nová proměnná' : null }, d);
        inp.value = u.n;
        const s = h('select', { 'data-f': `r-${u.id}` }, d);
        for (const [val, t] of ROLE) h('option', { value: val, text: t }, s);
        s.value = hlavniRole(u);
        const pryc = h('button', { type: 'button', class: 'jen-ikona' }, d);
        pryc.appendChild(CL.ikona('krizek'));
        const rada = h('p', { class: 'dd-chyba', role: 'status' }, d);
        const popisky = () => {
          const n = cistyNazev(u.n), dvakrat = n && m.uzly.some((q) => q !== u && stejne(q.n, n));
          inp.setAttribute('aria-label', n ? 'Název proměnné' : 'Název nové proměnné');
          s.setAttribute('aria-label', `Čím je proměnná ${n || 'nová'}`);
          pryc.setAttribute('aria-label', `Odebrat proměnnou ${n}`);
          pryc.style.visibility = v_modelu ? '' : 'hidden';
          const t = dvakrat ? 'Tento název už v DAGu je.' : '';
          if (rada.textContent !== t) rada.textContent = t;
        };
        const zaved = () => { if (!v_modelu) { v_modelu = true; m.uzly.push(u); } };
        const naText = (e) => {
          const prvni = !cistyNazev(u.n) && cistyNazev(inp.value);
          if (cistyNazev(inp.value)) { prejmenuj(u, inp.value); zaved(); } else if (e.type === 'change' && v_modelu) inp.value = u.n;    // prázdný název nejde, vrátí se původní
          if (prvni && radky[radky.length - 1].u === u) radek(novyUzel(''), true);
          popisky();
          // názvy ve výběru šipek se opraví na místě, aby se nic nepřekreslilo pod rukou
          sipkyBox.querySelectorAll(`option[value="${u.id}"]`).forEach((o) => { o.textContent = cistyNazev(u.n); });
          if (prvni) kresliSipky();
          zmena(false);
        };
        inp.addEventListener('input', naText);
        inp.addEventListener('change', naText);
        inp.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          const dal = radky[radky.findIndex((r) => r.u === u) + 1];
          if (dal) dal.inp.focus();
        });
        s.addEventListener('change', () => {
          u.role = new Set(s.value ? [s.value] : []);
          if (cistyNazev(u.n)) zaved();
          poPromennych();
          zmena();
        });
        pryc.addEventListener('click', () => {
          const i = radky.findIndex((r) => r.u === u);
          smazPromennou(u, () => { radky.splice(i, 1); d.remove(); kresliSipky(); radky.forEach((r) => r.popisky()); radky[Math.min(i, radky.length - 1)].inp.focus(); });
        });
        popisky();
        radky.push({ u, inp, popisky });
      }
      for (const u of m.uzly.slice()) radek(u, false);
      radek(novyUzel(''), true);

      h('h3', { text: 'Šipky' }, panel);
      panel.appendChild(sipkyBox);
      const pridat = CL.tlacitko('Přidat šipku', 'plus', panel, 'male');
      pridat.dataset.f = 'sipka-plus';
      pridat.addEventListener('click', () => {
        if (!cekaSipka) cekaSipka = { a: null, b: null };
        kresliSipky();
        const s = sipkyBox.querySelectorAll('.dd-ceka select');
        (s[0].value ? s[1] : s[0]).focus();
      });

      function kresliSipky() {
        const fokus = document.activeElement && sipkyBox.contains(document.activeElement) ? document.activeElement.dataset.f : null;
        sipkyBox.innerHTML = '';
        const promenne = m.uzly.filter((u) => cistyNazev(u.n));
        pridat.disabled = promenne.length < 2;
        if (promenne.length < 2) { odstavec('Šipky přidáte, až budou v DAGu aspoň dvě proměnné.', sipkyBox, 'poznamka'); return; }
        m.sipky.forEach((s, i) => (s.op === '->' ? radekSipky(s, i) : zvlastniSipka(s, i)));
        if (cekaSipka) radekSipky(cekaSipka, 'nova');
        if (fokus) { const el = sipkyBox.querySelector(`[data-f="${fokus}"]`); if (el) el.focus({ preventScroll: true }); }
      }
      function vyberPromenne(rodic, u, popis, klic) {
        const s = h('select', { 'aria-label': popis, 'data-f': klic }, rodic);
        if (!u) h('option', { value: '', text: 'vyberte' }, s);
        for (const q of m.uzly) if (cistyNazev(q.n)) h('option', { value: q.id, text: cistyNazev(q.n) }, s);
        s.value = u ? u.id : '';
        return s;
      }
      function radekSipky(s, i) {
        const ceka = s === cekaSipka, d = h('div', { class: `dd-sipka${ceka ? ' dd-ceka' : ''}`, role: 'group', 'aria-label': ceka ? 'Nová šipka' : `Šipka ${cistyNazev(s.a.n)} ovlivňuje ${cistyNazev(s.b.n)}` }, sipkyBox);
        const a = vyberPromenne(d, s.a, 'Co ovlivňuje', `sa-${i}`);
        h('span', { class: 'dd-ovl', text: 'ovlivňuje' }, d);
        const b = vyberPromenne(d, s.b, 'Co je ovlivněné', `sb-${i}`);
        const pryc = h('button', { type: 'button', class: 'jen-ikona', 'data-f': `sx-${i}`, 'aria-label': ceka ? 'Zrušit novou šipku' : `Odebrat šipku ${cistyNazev(s.a.n)} ovlivňuje ${cistyNazev(s.b.n)}` }, d);
        pryc.appendChild(CL.ikona('krizek'));
        const chyba = h('p', { class: 'dd-chyba', role: 'alert' }, d);
        const zvol = () => {
          const na = m.uzly.find((u) => u.id === a.value) || null, nb = m.uzly.find((u) => u.id === b.value) || null;
          chyba.textContent = '';
          if (ceka && (!na || !nb)) { s.a = na; s.b = nb; return; }
          const zpatky = (t) => { chyba.textContent = t; chyba.scrollIntoView({ block: 'nearest' }); if (!ceka) { a.value = s.a.id; b.value = s.b.id; } };
          if (na === nb) { zpatky('Vyberte dvě různé proměnné.'); return; }
          const bez = { ...m, sipky: m.sipky.filter((q) => q !== s) };
          if (bez.sipky.some((q) => spojuje(q, na, nb) && q.op !== '<->' && !(q.op === '->' && q.a === nb))) { zpatky('Tyto dvě proměnné už šipka spojuje.'); return; }
          if (byloByDokola(bez, na, nb)) {
            zpatky(`Šipky by vedly dokola, od ${uv(cistyNazev(nb.n))} už vede cesta k ${uv(cistyNazev(na.n))}. ` +
              'Opačný směr zakreslíte jako dřívější hodnotu proměnné, pomůže krok Směr a čas.');
            return;
          }
          if (ceka) { m.sipky.push({ a: na, b: nb, op: '->', pos: null }); cekaSipka = null; zmena(); kresliSipky(); pridat.focus(); return; }
          s.a = na; s.b = nb; s.pos = null;
          zmena();
          kresliSipky();
        };
        a.addEventListener('change', zvol);
        b.addEventListener('change', zvol);
        pryc.addEventListener('click', () => {
          if (ceka) { cekaSipka = null; kresliSipky(); pridat.focus(); return; }
          smazSipku(s, i);
        });
      }
      function smazSipku(s, i) {
        const model = m;
        m.sipky = m.sipky.filter((q) => q !== s);
        zmena();
        kresliSipky();
        const dal = sipkyBox.querySelectorAll('.dd-sipka > .jen-ikona')[Math.min(i, m.sipky.length - 1)];
        (dal || pridat).focus();
        const vrat = vratPosledni;
        CL.zprava(`Šipka ${uv(cistyNazev(s.a.n))} → ${uv(cistyNazev(s.b.n))} je odebraná.`, false, { text: 'Vrátit zpět', fn: () => {
          if (zavrene || model !== m) { vrat(); return; }
          if (!m.uzly.includes(s.a) || !m.uzly.includes(s.b) || (s.op === '->' && byloByDokola(m, s.a, s.b))) return;
          m.sipky.splice(Math.min(i, m.sipky.length), 0, s);
          zmena();
          if (karta === 'seznam') vykresli(`sx-${i}`);
        } });
      }
      /** Čára z editoru, která nemá jeden směr: nabídne, co znamená. */
      function zvlastniSipka(s, i) {
        const A = uv(cistyNazev(s.a.n)), B = uv(cistyNazev(s.b.n)), d = h('div', { class: 'dd-sipka dd-zvlastni', role: 'group', 'aria-label': `Čára mezi ${A} a ${B}` }, sipkyBox);
        h('p', { text: s.op === '<->' ? `Mezi ${A} a ${B} vede obousměrná šipka. Znamená společnou příčinu, kterou neměříte.` : `Čára mezi ${A} a ${B} nemá určený směr.` }, d);
        const pryc = h('button', { type: 'button', class: 'jen-ikona', 'data-f': `sx-${i}`, 'aria-label': `Odebrat čáru mezi ${A} a ${B}` }, d);
        pryc.appendChild(CL.ikona('krizek'));
        pryc.addEventListener('click', () => smazSipku(s, i));
        const t = h('div', { class: 'dd-cipy' }, d), chyba = h('p', { class: 'dd-chyba', role: 'alert' }, d);
        const smer = (a, b) => h('button', { type: 'button', class: 'male', text: `${uv(cistyNazev(a.n))} ovlivňuje ${uv(cistyNazev(b.n))}` }, t).addEventListener('click', () => {
          if (byloByDokola(m, a, b)) { chyba.textContent = 'Šipky by vedly dokola.'; return; }
          Object.assign(s, { a, b, op: '->', pos: null });
          zmena();
          vykresli(`sa-${i}`);
        });
        smer(s.a, s.b);
        smer(s.b, s.a);
        h('button', { type: 'button', class: 'male', text: 'Mají společnou příčinu, kterou neměřím' }, t).addEventListener('click', () => { rozdelObousmernou(s); vykresli('sipka-plus'); });
      }
      kresliSipky();
    }

    // ---------- překreslení okna ----------
    function nadpis(text) { h('h3', { text, tabindex: '-1' }, panel); }
    function vykresli(fokus) {
      const mel = fokus || (document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.f : null);
      for (const [id, b] of Object.entries(zal)) { b.setAttribute('aria-selected', String(id === karta)); b.tabIndex = id === karta ? 0 : -1; }
      panel.setAttribute('aria-labelledby', `dd-zal-${karta}`);
      if (!mamXY()) krok = 'zacatek'; else if (!viditelne().includes(krok)) krok = 'souhrn';
      panel.innerHTML = '';
      nav.hidden = karta !== 'otazky';
      if (karta === 'otazky') { KROKY[krok].kresli(); znackyKroku(); } else seznam();
      paticka();
      obraz();
      if (mel) { const el = box.querySelector(`[data-f="${mel}"]`); if (el && !el.disabled) el.focus({ preventScroll: true }); }
    }
    function paticka() {
      pata.innerHTML = '';
      if (karta === 'seznam') {
        h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata).addEventListener('click', () => N.zavri());
        h('button', { type: 'button', text: 'Otevřít editor DAGitty' }, pata).addEventListener('click', () => { N.zavri(); E.otevriEditor(v); });
        return;
      }
      const dalsi = () => { const s = viditelne(); return s[s.indexOf(krok) + 1]; };
      const zpet = CL.tlacitko('Zpět', 'sipkaVlevo', pata);      // i na prvním kroku, aby Pokračovat bylo pořád na stejném místě
      zpet.disabled = viditelne().indexOf(krok) <= 0;
      zpet.addEventListener('click', () => { const q = viditelne(); naKrok(q[Math.max(0, q.indexOf(krok) - 1)]); });
      if (krok === 'souhrn') { h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata).addEventListener('click', () => N.zavri()); return; }
      const b = CL.tlacitko('Pokračovat', null, pata, 'hlavni');
      b.addEventListener('click', () => {
        if (!mamXY()) {
          const chybiX = !sRoli('exposure').some((u) => cistyNazev(u.n));
          chybaXY(chybiX ? 'Napište nebo vyberte prediktor.' : 'Napište nebo vyberte závislou proměnnou.');
          const el = box.querySelector(`[data-f="${chybiX ? 'x' : 'y'}"], [data-f="${chybiX ? 'x' : 'y'}-v"]`);
          if (el) el.focus();
          return;
        }
        // mediátor se právě doplnil: ještě jednou tentýž krok, teď s otázkou na jeho společné příčiny
        naKrok(krok === 'mediator' && panel.querySelector('#dd-med') && mediatory().some((u) => cistyNazev(u.n)) ? 'mediator' : dalsi());
      });
    }

    /** DAG, který nástroj neumí načíst: vysvětlí proč a nabídne editor. */
    function nejde() {
      h('p', { text: m.velky ? `DAG má víc než ${LIMIT.uzlu} proměnných nebo ${LIMIT.sipek} šipek. Tak velký upravíte v editoru DAGitty.` : `Kód DAGu se nepodařilo přečíst. ${m.chyba}` }, box);
      const t = h('div', { class: 'dialog-tlacitka' }, box);
      h('button', { type: 'button', class: 'hlavni', text: 'Otevřít editor DAGitty' }, t).addEventListener('click', () => { N.zavri(); E.otevriEditor(v); });
      h('button', { type: 'button', text: 'Začít s prázdným DAGem' }, t).addEventListener('click', () => {
        const vrat = CL.najednou(v, () => CL.nastavDag(v, ''));
        otevri(v);
        CL.zprava('Původní DAG je odebraný z listu.', false, { text: 'Vrátit zpět', fn: vrat });      // okno se zavře samo, starý DAG načíst neumí
      });
      N.otevri('Doplnit DAG', box);
    }

    // ---------- otevření ----------
    nactiPary();
    if (krokNaZacatku === 'seznam') karta = 'seznam'; else if (KROKY[krokNaZacatku]) krok = krokNaZacatku;
    const okno = document.getElementById('nastroj-dialog');
    const naVelikost = () => { if (!zavrene) obraz(); };
    aktualni = { v, zmenaVerze };
    N.otevri('Doplnit DAG', box, () => {
      zavrene = true;
      okno.classList.remove('dag-okno');
      window.removeEventListener('resize', naVelikost);
      if (aktualni && aktualni.zmenaVerze === zmenaVerze) aktualni = null;
    });
    okno.classList.add('dag-okno');
    window.addEventListener('resize', naVelikost);
    vykresli();
    if (!promenna) return;                              // z obrázku na kartě: rovnou řádek té proměnné
    const u = m.uzly.find((q) => q.n === promenna), el = u && box.querySelector(`[data-f="n-${u.id}"]`);
    if (el) { el.focus({ preventScroll: true }); el.closest('.dd-tab-radek, .dd-prom').scrollIntoView({ block: 'center' }); }
  }
  let aktualni = null;                                 // otevřené okno; když se list změní jinde (krok zpět), načte se znovu

  // ---------- důvody z nástroje na kartě DAGu a v tisku ----------
  /** [popisek, důvod]: co člověk zdůvodnil, aby to viděli i vedoucí. */
  function duvody(v) {
    const da = CL.stav[v].da, out = [];
    if (!CL.stav[v].g) return out;
    for (const o of (da && Array.isArray(da.p) ? da.p : []).slice(0, 12)) {
      if (!o || typeof o !== 'object' || typeof o.x !== 'string' || typeof o.y !== 'string') continue;
      const t = (q) => (typeof q === 'string' ? q.trim() : '');
      if (t(o.s)) out.push([`Proč ${uv(o.x)} a ${uv(o.y)} nemají další společnou příčinu`, t(o.s)]);
      if (t(o.o)) out.push([`Proč ${uv(o.y)} neovlivňuje ${uv(o.x)}`, t(o.o)]);
      if (o.m && typeof o.m === 'object') for (const [k, q] of Object.entries(o.m)) if (t(q)) out.push([`Proč ${uv(k)} a ${uv(o.y)} nemají další společnou příčinu`, t(q)]);
    }
    return out;
  }
  function priloha(v) {
    const d = duvody(v);
    if (!d.length) return null;
    const s = h('section');
    h('h2', { text: 'Důvody k DAGu' }, s);
    for (const [a, b] of d) { const p = h('p', {}, s); h('b', { text: `${a}: ` }, p); p.appendChild(document.createTextNode(b)); }
    return s;
  }

  /** Karta DAGu: tlačítko nástroje jako první, výrazné, dokud v DAGu není nic kromě X, mediátorů a Y; pod výsledkem důvody. */
  const karty = {};
  function pripravKartu(v) {
    const karta = E.kartaDagu(v);
    if (!karta) return;
    const tl = karta.querySelector(':scope > .dag-tlacitka');
    const moje = [...tl.querySelectorAll('.nastroj')].find((b) => b.querySelector('.popisek').textContent === 'Doplnit DAG');
    if (!moje) return;
    const radek = h('div', { class: 'dag-akce' });
    tl.before(radek);
    radek.append(moje, tl);
    const dv = h('dl', { class: 'dag-duvody', hidden: true });
    radek.before(dv);
    karty[v] = { moje, dv };
    // klik do obrázku: nabídne se nejdřív tento nástroj, editor DAGitty má vlastní tlačítko
    karta.querySelector('.dag-plocha').addEventListener('click', (e) => {
      e.stopImmediatePropagation();
      const n = e.target.closest && e.target.closest('[data-n]');
      otevri(v, CL.stav[v].g ? 'seznam' : 'zacatek', n ? n.dataset.n : null);
    }, true);
  }
  function obnovKartu(v) {
    const k = karty[v];
    if (!k) return;
    const r = CL.stav[v].g ? E.rozbor(CL.stav[v].g, {}) : null;
    const chybi = !r || r.stav === 'bezXY' || (r.stav === 'ok' && r.uzly.every((n) => r.X.includes(n) || r.Y.includes(n) || r.dvojice.some((d) => d.M.includes(n))));
    k.moje.classList.toggle('dag-hlavni', chybi);
    k.dv.innerHTML = '';
    const d = duvody(v);
    k.dv.hidden = !d.length;
    for (const [a, b] of d) { h('dt', { text: a }, k.dv); h('dd', { text: b }, k.dv); }
  }

  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Postup nástroje Doplnit DAG a kdy s doplňováním skončit', 'Quimpo, N. J., & Steiner, P. M. (2026). Drawing credible directed acyclic graphs for causal inference. Psychological Methods, 31(5), 1115–1140.', 'https://doi.org/10.1037/met0000831'],
    ['Zkreslení výběrem vzorku', 'Elwert, F., & Winship, C. (2014). Endogenous selection bias: The problem of conditioning on a collider variable. Annual Review of Sociology, 40, 31–53.', 'https://doi.org/10.1146/annurev-soc-071913-043455']);

  N.registruj({ verze: 'q', text: 'Doplnit DAG', ikona: 'vetve', akce: (v) => otevri(v), poradi: 12, kotva: (v) => E.idDagu(v), kdy: E.dagNaListu });
  CL.modul({
    init() {
      for (const v of CL.VERZE) pripravKartu(v);
      Tisk.priloha(priloha);
      CL.on('verze', obnovKartu);
      CL.on('nacteno', (v) => { obnovKartu(v); if (aktualni) aktualni.zmenaVerze(v); });
      CL.on('zmena', (v, typ) => { if (typ === 'g' || typ === 'da') obnovKartu(v); });
    },
  });
  return { otevri, zKodu, doKodu, umisti, duvody };
})();
