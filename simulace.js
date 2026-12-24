/* Simulační síla testu z DAGu (kvantitativní verze).
   Student u každé šipky DAGu zadá standardizovaný koeficient β a u měřených proměnných reliabilitu. Stránka podle DAGu
   mnohokrát nasimuluje data (lineární model, standardizované normálně rozdělené proměnné, nepřesné měření jako
   pozorovaná = √rel · skutečná + √(1 − rel) · šum), na každém souboru spočítá regresi závislé proměnné na prediktoru
   a vybraných kontrolovaných proměnných a spočítá, jak často je koeficient prediktoru významný (oboustranně).
   Hledá nejmenší N pro požadovanou sílu. Když model celkový efekt neodhaduje (chybí zavádějící proměnná, je v něm mediátor
   nebo collider, kontrolovaná proměnná je změřená nepřesně), N platí pro zkreslený odhad: stránka to řekne nad číslem a do listu
   ho nepustí. Zkreslení neměřenými společnými příčinami žádný model neodstraní: N se pak počítá pro efekt ze zadání (bezNemerenych).
   Proměnné označené jako výběr vzorku (selected) a jejich šipky simulace vynechá (bezVyberu): ve vzorku mají všichni stejnou hodnotu.

   Stav: CL.stav.q.sp = { b: {"A->B": "0,20"}, rel: {uzel: "0,8"}, m: [kontrolované uzly], alpha, sila, r, seed, n, zdroj,
                          mh: otisk DAGu, pro který jsou vybrané m, h: otisk DAGu při výpočtu, hz: otisk zadání při výpočtu,
                          zl: otisk zdroje zapsaného do listu, v: výsledek }
   Výsledek: v.druh viz zkresleni(), 'nemerene' = počítáno bez vlivu neměřených příčin, v.posun = na jakou β odhad posunou. v.n = potřebné N; když N platí jen pro zkreslený odhad nebo pro jiné zadání, je ve v.nz, aby ho nikdo nepoužil omylem.
   Při nulovém efektu v = { nula: 1, nTest, sila, … }, nad: 1 = síla nestačila ani při N = strop.
   Otisk DAGu bere jen proměnné s rolemi a šipky, ne rozložení (otiskDagu); starší listy mají otisk celého kódu, platí oba.
   Jádro (Simulace.sestav, .simuluj, .najdiN, .zkresleni, .otiskDagu) běží i v Node bez DOM; ověření proti R je ve wiki složky. */
'use strict';
window.Simulace = (function () {
  const Power = window.Power;

  // ---------- náhodná čísla: mulberry32 + Box–Muller ----------
  function generator(seed) {
    let a = seed >>> 0;
    const u = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let zasoba = null;
    const norm = () => {
      if (zasoba !== null) { const z = zasoba; zasoba = null; return z; }
      const u1 = 1 - u(), u2 = u();
      const r = Math.sqrt(-2 * Math.log(u1));
      zasoba = r * Math.sin(2 * Math.PI * u2);
      return r * Math.cos(2 * Math.PI * u2);
    };
    return norm;
  }

  /** Číslo z pole: desetinná čárka i tečka, minus i „−“, mezera v tisících, text za číslem („100 lidí“). Rozpětí a prázdné pole NaN. */
  const cislo = (s) => {
    const t = String(s == null ? '' : s).replace(/[−–]/g, '-').replace(/(\d)[\s\u00a0]+(?=\d{3}(?!\d))/g, '$1').trim().replace(',', '.');
    const m = t.match(/^[-+]?(?:\d+\.?\d*|\.\d+)(?!\d|\.\d|\s*-\s*\.?\d)/);
    return m ? parseFloat(m[0]) : NaN;
  };
  const klic = (a, b) => `${a}->${b}`;

  /** Jména proměnných, které určují, kdo je ve vzorku (selected). Prediktor a závislá proměnná v modelu zůstanou vždycky. */
  const vyber = (g) => [...g.uzly].filter(([, u]) => u.role.has('selected') && !u.role.has('exposure') && !u.role.has('outcome')).map(([n]) => n);
  /** DAG bez proměnných, které určují výběr vzorku, a bez jejich šipek; když žádné nejsou, týž objekt. */
  function bezVyberu(g) {
    const pryc = vyber(g);
    return pryc.length ? { ...g, uzly: new Map([...g.uzly].filter(([n]) => !pryc.includes(n))), hrany: g.hrany.filter((x) => !pryc.includes(x.a) && !pryc.includes(x.b)) } : g;
  }

  /** Z rozebraného DAGu (Dag.parse(...).graf) a zadání sestaví model pro simulaci, nebo vrátí {chyby: [...]}. */
  function sestav(cely, zad) {
    const g = bezVyberu(cely), chyby = [];
    const jmena = [...g.uzly.keys()];
    const role = (n) => g.uzly.get(n).role;
    const hrany = [];
    for (const h of g.hrany) {
      const [ma, mb] = h.marks;
      if (mb === 'sipka' && ma !== 'sipka') hrany.push([h.a, h.b]);
      else if (ma === 'sipka' && mb !== 'sipka') hrany.push([h.b, h.a]);
      else chyby.push(`Spojení ${h.a} – ${h.b} nemá šipku jedním směrem. Simulace umí počítat jen s jednosměrnými šipkami. Obousměrný vztah nahraďte neměřenou společnou příčinou.`);
    }
    const X = jmena.filter((n) => role(n).has('exposure'));
    const Y = jmena.filter((n) => role(n).has('outcome'));
    if (X.length !== 1) chyby.push('V DAGu musí být označený právě jeden prediktor (exposure).');
    if (Y.length !== 1) chyby.push('V DAGu musí být označená právě jedna závislá proměnná (outcome).');
    // pořadí podle šipek (Kahn); cyklus = chyba
    const vstup = new Map(jmena.map((n) => [n, 0]));
    for (const [, b] of hrany) vstup.set(b, vstup.get(b) + 1);
    const fronta = jmena.filter((n) => vstup.get(n) === 0), poradi = [];
    while (fronta.length) {
      const n = fronta.shift();
      poradi.push(n);
      for (const [a, b] of hrany) if (a === n) { vstup.set(b, vstup.get(b) - 1); if (!vstup.get(b)) fronta.push(b); }
    }
    if (poradi.length !== jmena.length) chyby.push('V grafu je cyklus (šipky vedou dokola). Simulace potřebuje graf bez cyklů.');
    const chybiBeta = [], spatnaBeta = [];
    const beta = new Map();
    for (const [a, b] of hrany) {
      const raw = (zad.b || {})[klic(a, b)];
      const x = cislo(raw);
      if (raw == null || String(raw).trim() === '') chybiBeta.push(`${a} → ${b}`);
      else if (!(Math.abs(x) < 1)) spatnaBeta.push(`${a} → ${b}`);
      else beta.set(klic(a, b), x);
    }
    if (chybiBeta.length) chyby.push(`Chybí velikost u šipek: ${chybiBeta.join(', ')}.`);
    if (spatnaBeta.length) chyby.push(`Velikost musí být číslo mezi −1 a 1: ${spatnaBeta.join(', ')}.`);
    if (chyby.length) return { chyby };

    const idx = new Map(poradi.map((n, i) => [n, i]));
    const k = poradi.length;
    const uzly = poradi.map((n) => {
      const latent = role(n).has('latent');
      const rRaw = (zad.rel || {})[n];
      const rel = latent || rRaw == null || String(rRaw).trim() === '' ? 1 : cislo(rRaw);
      return { n, latent, rel, rodice: hrany.filter(([, b]) => b === n).map(([a]) => [idx.get(a), beta.get(klic(a, n))]) };
    });
    for (const u of uzly) if (!(u.rel > 0 && u.rel <= 1)) chyby.push(`Reliabilita proměnné ${u.n} musí být číslo větší než 0 a nejvýš 1.`);
    // implikovaná kovariance skutečných hodnot (všechny proměnné mají rozptyl 1) a vysvětlený rozptyl
    const cov = Array.from({ length: k }, () => new Float64Array(k));
    for (let j = 0; j < k; j++) {
      const u = uzly[j];
      let sys = 0;
      for (const [p, bp] of u.rodice) for (const [q, bq] of u.rodice) sys += bp * bq * cov[p][q];
      u.r2 = sys;
      if (sys > 1 + 1e-9) chyby.push(`Šipky do proměnné ${u.n} vysvětlují víc než celý její rozptyl (R² = ${sys.toFixed(2).replace('.', ',')}). Zmenšete jejich β.`);
      u.psi = Math.max(0, 1 - sys);
      for (let m = 0; m < j; m++) {
        let c = 0;
        for (const [p, bp] of u.rodice) c += bp * cov[p][m];
        cov[j][m] = cov[m][j] = c;
      }
      cov[j][j] = 1;
    }
    const iX = idx.get(X[0]), iY = idx.get(Y[0]);
    // skutečný celkový efekt X na Y = součet součinů β po všech cestách z X do Y
    const ucinek = new Float64Array(k);
    ucinek[iX] = 1;
    for (let j = iX + 1; j < k; j++) for (const [p, bp] of uzly[j].rodice) ucinek[j] += bp * ucinek[p];
    const kov = [];
    for (const n of zad.m || []) {
      if (!idx.has(n) || n === X[0] || n === Y[0]) continue;
      if (uzly[idx.get(n)].latent) { chyby.push(`Proměnnou ${n} nebudete měřit (latent), v modelu proto být nemůže.`); continue; }
      kov.push(idx.get(n));
    }
    if (uzly[iX].latent || uzly[iY].latent) chyby.push('Prediktor a závislá proměnná musí být měřené (ne latent).');
    if (chyby.length) return { chyby };
    return { uzly, X: iX, Y: iY, kov, celkovy: ucinek[iY], cov };
  }

  /** Cholesky rozklad a řešení A x = b (A symetrická pozitivně definitní, p × p v poli po řádcích). */
  function cholesky(A, p) {
    const L = new Float64Array(p * p);
    for (let i = 0; i < p; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i * p + j];
        for (let q = 0; q < j; q++) s -= L[i * p + q] * L[j * p + q];
        if (i === j) { if (s <= 1e-12) return null; L[i * p + i] = Math.sqrt(s); } else L[i * p + j] = s / L[j * p + j];
      }
    }
    return L;
  }
  function res(L, b, p) {
    const y = new Float64Array(p), x = new Float64Array(p);
    for (let i = 0; i < p; i++) { let s = b[i]; for (let q = 0; q < i; q++) s -= L[i * p + q] * y[q]; y[i] = s / L[i * p + i]; }
    for (let i = p - 1; i >= 0; i--) { let s = y[i]; for (let q = i + 1; q < p; q++) s -= L[q * p + i] * x[q]; x[i] = s / L[i * p + i]; }
    return x;
  }

  /** Koeficient prediktoru, ke kterému se odhad modelu blíží s rostoucím N; sRel = false: jako by se vše měřilo bez chyby. */
  function ocekavanyOdhad(m, sRel) {
    const pred = [m.X, ...m.kov], p = pred.length, A = new Float64Array(p * p), b = new Float64Array(p);
    const r = (j) => (sRel ? Math.sqrt(m.uzly[j].rel) : 1);
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < p; j++) A[i * p + j] = i === j ? 1 : r(pred[i]) * r(pred[j]) * m.cov[pred[i]][pred[j]];
      b[i] = r(pred[i]) * r(m.Y) * m.cov[pred[i]][m.Y];
    }
    const L = cholesky(A, p);
    return L ? res(L, b, p)[0] : NaN;
  }
  /** Odhaduje model celkový efekt? druh: 'nula' (efekt podle zadání není), 'model' (model kontroluje něco špatně),
      'zbytek' (nepřesně změřená kontrolovaná proměnná odstraní jen část zkreslení, odhad je proto větší než efekt nebo má opačné
      znaménko), 'mereni' (nepřesné měření odhad jen zmenší), '' (v pořádku). Zkreslení = aspoň 0,02 a zároveň aspoň 10 % efektu. */
  const jeZbytek = (odhad, efekt) => Math.abs(odhad) > Math.abs(efekt) || odhad * efekt < 0;
  function zkresleni(m) {
    const c = m.celkovy, bez = ocekavanyOdhad(m, false), s = ocekavanyOdhad(m, true);
    const vedle = (x) => !(Math.abs(x - c) < 0.02 || Math.abs(x - c) < 0.1 * Math.abs(c));
    const druh = Math.abs(c) < 0.005 ? 'nula' : vedle(bez) ? 'model' : !vedle(s) ? '' : jeZbytek(s, c) ? 'zbytek' : 'mereni';
    return { druh, bez, s, vedle: vedle(bez) };
  }

  const otisk = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = (x * 33 + s.charCodeAt(i)) >>> 0; return x.toString(36); };
  /** Otisk DAGu nezávislý na rozložení a pořadí zápisu, bez proměnných, které určují výběr vzorku. Označení „kontrolovaná“ se nepočítá: model určuje tabulka Proměnné. */
  const otiskDagu = (g) => otiskGrafu(bezVyberu(g));
  function otiskGrafu(g) {
    const uzly = [...g.uzly].map(([n, u]) => [n, ...['exposure', 'outcome', 'latent', 'selected'].filter((r) => u.role.has(r))].join('|')).sort();
    const hrany = g.hrany.map((x) => {
      const [a, b] = x.marks.map((z) => z === 'sipka');
      if (a === b) return `${[x.a, x.b].sort().join('|')}${a ? '<>' : '--'}`;
      return b ? `${x.a}>${x.b}` : `${x.b}>${x.a}`;
    }).sort();
    return 'k' + otisk(JSON.stringify([uzly, hrany]));
  }

  /** R simulací s N případy: síla (podíl |t| nad kritickou hodnotou), průměr a SD odhadu koeficientu prediktoru. */
  function simuluj(m, N, R, alpha, seed) {
    const norm = generator((seed >>> 0) ^ Math.imul(N, 0x9E3779B1));
    const k = m.uzly.length;
    const pred = [m.X, ...m.kov];
    const p = pred.length + 1;
    const df = N - p;
    if (df < 2) return { chyba: `N musí být aspoň ${p + 2}.` };
    const krit = Power.dist.qt(alpha / 2, df, false);
    const x = Array.from({ length: k }, () => new Float64Array(N));
    const obs = new Map([...pred, m.Y].map((j) => [j, new Float64Array(N)]));
    const sd = m.uzly.map((u) => Math.sqrt(u.psi));
    const XtX = new Float64Array(p * p), Xty = new Float64Array(p), e1 = new Float64Array(p);
    e1[1] = 1;
    let vyzn = 0, soucet = 0, soucet2 = 0, platne = 0;
    for (let r = 0; r < R; r++) {
      for (let j = 0; j < k; j++) {
        const xj = x[j], rod = m.uzly[j].rodice, s = sd[j];
        for (let i = 0; i < N; i++) {
          let v = s * norm();
          for (let q = 0; q < rod.length; q++) v += rod[q][1] * x[rod[q][0]][i];
          xj[i] = v;
        }
      }
      for (const [j, o] of obs) {
        const rel = m.uzly[j].rel, a = Math.sqrt(rel), c = Math.sqrt(1 - rel), xj = x[j];
        if (rel === 1) o.set(xj); else for (let i = 0; i < N; i++) o[i] = a * xj[i] + c * norm();
      }
      XtX.fill(0); Xty.fill(0);
      let yty = 0;
      const yv = obs.get(m.Y), sloupce = pred.map((j) => obs.get(j));
      const radek = new Float64Array(p);
      radek[0] = 1;
      for (let i = 0; i < N; i++) {
        for (let q = 0; q < sloupce.length; q++) radek[q + 1] = sloupce[q][i];
        const y = yv[i];
        yty += y * y;
        for (let a = 0; a < p; a++) {
          Xty[a] += radek[a] * y;
          for (let b = 0; b <= a; b++) XtX[a * p + b] += radek[a] * radek[b];
        }
      }
      for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) XtX[a * p + b] = XtX[b * p + a];
      const L = cholesky(XtX, p);
      if (!L) continue;
      const b = res(L, Xty, p);
      let rss = yty;
      for (let a = 0; a < p; a++) rss -= b[a] * Xty[a];
      const s2 = Math.max(rss, 0) / df;
      const inv11 = res(L, e1, p)[1];
      const t = b[1] / Math.sqrt(s2 * inv11);
      platne++;
      if (Math.abs(t) > krit) vyzn++;
      soucet += b[1];
      soucet2 += b[1] * b[1];
    }
    const sila = vyzn / platne, prumer = soucet / platne;
    return { n: N, sila, se: Math.sqrt(sila * (1 - sila) / platne), prumer,
      sdOdhadu: Math.sqrt(Math.max(0, soucet2 / platne - prumer * prumer)), r: platne };
  }

  /** Proloží body (N, síla, počet simulací) přímkou probit(síla) = a + b·√N (vážené nejmenší čtverce) a vrátí N pro
      požadovanou sílu. U t-testu koeficientu roste necentralita s √N, takže přímka sedí; proložení tlumí náhodu simulací. */
  function prolozN(body, cil) {
    const pts = body.filter(([, p]) => p > 0.02 && p < 0.995).map(([n, p, r]) => {
      const z = Power.dist.qnorm(p);
      const hustota = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
      return { x: Math.sqrt(n), z, w: r * hustota * hustota / (p * (1 - p)) };
    });
    if (pts.length < 2) return null;
    const sw = pts.reduce((s, q) => s + q.w, 0);
    const mx = pts.reduce((s, q) => s + q.w * q.x, 0) / sw, mz = pts.reduce((s, q) => s + q.w * q.z, 0) / sw;
    const sxx = pts.reduce((s, q) => s + q.w * (q.x - mx) ** 2, 0), sxz = pts.reduce((s, q) => s + q.w * (q.x - mx) * (q.z - mz), 0);
    if (!(sxx > 0) || !(sxz > 0)) return null;
    const b = sxz / sxx, a = mz - b * mx;
    const x = (Power.dist.qnorm(cil) - a) / b;
    return x > 0 ? Math.ceil(x * x) : null;
  }

  const STOP = { stop: true };
  /** Nejmenší N pro požadovanou sílu: zdvojování (čtvrtina simulací), půlení intervalu (všechny simulace), pak proložení
      všech bodů (prolozN) a kontrolní simulace v nalezeném N. */
  async function najdiN(m, cil, R, alpha, seed, prubeh = () => {}, strop = 20000, stop = () => false) {
    const body = [];
    // mezi kroky se stránka může překreslit a simulaci zastavit (stop); pak najdiN vrátí { zruseno: true }
    const krok = async (N, r) => {
      const v = simuluj(m, N, r, alpha, seed);
      body.push([N, v.sila, v.r]);
      prubeh(N, v.sila);
      await new Promise((ok) => setTimeout(ok, 0));
      if (stop()) throw STOP;
      return v;
    };
    try { return await hledej(); } catch (e) { if (e === STOP) return { zruseno: true }; throw e; }
    async function hledej() {
      const minN = m.kov.length + 2 + 3;
      let lo = minN - 1, hi = null, n = Math.max(20, minN);
      const hrube = Math.max(200, Math.round(R / 4));
      while (n <= strop) {
        const v = await krok(n, hrube);
        if (v.sila >= cil) { hi = n; break; }
        lo = n;
        n *= 2;
      }
      const krivka = () => body.map(([n, p]) => [n, p]).sort((a, b) => a[0] - b[0]);
      if (hi === null) return { nad: true, strop, krivka: krivka() };
      while (hi - lo > Math.max(2, Math.round(hi * 0.02))) {
        const mid = Math.round((lo + hi) / 2);
        if ((await krok(mid, R)).sila >= cil) hi = mid; else lo = mid;
      }
      const odhad = prolozN(body, cil);
      const nKonec = odhad && odhad >= Math.max(minN, lo * 0.8) && odhad <= hi * 1.25 ? odhad : hi;
      const vysl = await krok(nKonec, R);
      return { ...vysl, krivka: krivka() };
    }
  }


  const JADRO = { sestav, simuluj, najdiN, generator, zkresleni, ocekavanyOdhad, otiskDagu, bezVyberu };
  // =====================================================================================================
  // dialog, příloha a zápis do listu (jen v prohlížeči se stránkou)
  // =====================================================================================================
  if (!window.CL || !window.Nastroje) return JADRO;
  const { h } = CL;
  const N = window.Nastroje;
  const NAZEV = 'Simulace síly testu z DAGu';
  const NEVKLADAT = ['model', 'nula', 'zbytek'];   // N platí pro zkreslený odhad, nebo není co zachytit
  const pocet = (x) => Math.round(cislo(x)).toLocaleString('cs');
  const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',').replace('-', '−') : '–');
  const zaokr = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
  const dagInfo = {};                              // verze → { kod, info } z analýzy DAGu (událost dag-analyza)
  let poAnalyze = null;                            // otevřené okno čeká na sady ke kontrole

  // ---------- čtení stavu ----------
  function rozeber(v) {
    const kod = CL.stav[v].g;
    if (!kod || !window.Dag) return { chyba: 'V listu zatím není DAG. Simulace z něj bere proměnné a šipky.' };
    const r = Dag.parse(kod);
    if (r.chyba) return { chyba: `DAG se nepodařilo přečíst: ${r.chyba}` };
    return { g: bezVyberu(r.graf), cely: r.graf, vyber: vyber(r.graf), kod };
  }
  const objekt = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => ['string', 'number'].includes(typeof y)).map(([k, y]) => [k, String(y).slice(0, 20)])) : {});
  const cisla = (x, klice) => klice.every((k) => Number.isFinite(x[k]));
  /** Stav z odkazu na úplné zadání; výsledek, který nemá všechna čísla, se zahodí. */
  function normalizuj(x) {
    const sp = x && typeof x === 'object' ? x : {};
    const t = (k, jinak) => (['string', 'number'].includes(typeof sp[k]) ? String(sp[k]).slice(0, 400) : jinak);
    const o = { b: objekt(sp.b), rel: objekt(sp.rel), m: Array.isArray(sp.m) ? sp.m.filter((y) => typeof y === 'string') : null,
      alpha: t('alpha', '0,05'), sila: t('sila', '0,80'), r: t('r', '1000'), seed: t('seed', ''), n: t('n', ''), zdroj: t('zdroj', ''),
      mh: t('mh', ''), h: t('h', ''), hz: t('hz', ''), zl: t('zl', ''), v: null };
    const v = sp.v && typeof sp.v === 'object' ? { ...sp.v, n: Number.isFinite(sp.v.n) ? sp.v.n : sp.v.nz } : null;
    if (v && Number.isFinite(v.celkovy) && (v.nula ? cisla(v, ['nTest', 'sila', 'prumer']) : v.nad ? Number.isFinite(v.strop) : cisla(v, ['n', 'sila', 'se', 'prumer', 'sdOdhadu']))) {
      o.v = { ...v, model: typeof v.model === 'string' ? v.model : '', druh: typeof v.druh === 'string' ? v.druh : undefined,
        krivka: (Array.isArray(v.krivka) ? v.krivka : []).filter((b) => Array.isArray(b) && b[0] > 0 && b[1] >= 0 && b[1] <= 1),
        prN: v.prN && cisla(v.prN, ['n', 'sila']) ? v.prN : null };
    }
    return o;
  }
  /** Otisk všeho, co výsledek určuje kromě DAGu. */
  const otiskZadani = (sp) => {
    const cast = (x) => Object.entries(x).filter(([, y]) => y.trim()).map(([k, y]) => [k, cislo(y)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return otisk(JSON.stringify([cast(sp.b), cast(sp.rel).filter(([, y]) => y !== 1), [...(sp.m || [])].sort(), ...['alpha', 'sila', 'r', 'seed'].map((k) => cislo(sp[k]))]));
  };
  /** Patří otisk k dnešnímu DAGu? Starší listy mají otisk i s proměnnými, které určují výběr vzorku, nebo otisk celého kódu. Platí,
      když z těch proměnných nikam nevede šipka a nejsou v modelu: výsledek na nich pak nezávisel. */
  function otiskSedi(h0, sp, roz) {
    if (!roz.g) return false;
    if (h0 === otiskDagu(roz.g)) return true;
    const bezVlivu = !roz.vyber.length || roz.vyber.every((n) => !(sp.m || []).includes(n) && !hranyDagu(roz.cely).some(([a]) => a === n));
    return bezVlivu && (h0 === otiskGrafu(roz.cely) || h0 === otisk(roz.kod));
  }
  const dagSedi = (sp, roz) => otiskSedi(sp.h, sp, roz);
  /** Věta o proměnných, které simulace vynechala, protože určují výběr vzorku; '' když žádné nejsou. */
  function vetaVyberu(jmena) {
    if (!jmena.length) return '';
    const jedna = jmena.length === 1;
    return `${jedna ? 'Proměnná' : 'Proměnné'} ${jmena.join(', ')} ${jedna ? 'určuje' : 'určují'}, kdo je ve vzorku, proto v simulaci ${jedna ? 'není' : 'nejsou'}; zkreslení, které může výběr vzorku způsobit, výsledek neukazuje.`;
  }
  const zadaniSedi = (sp) => !sp.hz || sp.hz === otiskZadani(sp);        // starší listy otisk zadání nemají
  /** Druh zkreslení uloženého výsledku; u starších listů se dopočítá z DAGu a zadání, jinak z průměrného odhadu. */
  function druhVysledku(sp, roz) {
    if (sp.v.druh === 'mereni' && jeZbytek(sp.v.prumer, sp.v.celkovy)) return 'zbytek';
    if (sp.v.druh !== undefined) return sp.v.druh;
    const m = roz.g ? sestav(roz.g, { ...sp, m: sp.m || [] }) : { chyby: true };
    if (!m.chyby) return zkresleni(m).druh;
    const z = Math.abs(sp.v.prumer - sp.v.celkovy);
    return Math.abs(sp.v.celkovy) < 0.005 ? 'nula' : z >= 0.02 && z >= 0.1 * Math.abs(sp.v.celkovy) ? 'model' : '';
  }

  /** Souhrn pro kontrolu listu a tlačítko v listu, nebo null: { n, celkovy, druh, plati, zdroj, bety, minBeta, rel }.
      n je jen u platného výsledku, který celkový efekt odhaduje; minBeta = nejmenší |β| ze všech šipek DAGu (aspoň dvě vyplněné). */
  function prehled(v) {
    if (!CL.stav[v].sp) return null;
    const sp = normalizuj(CL.stav[v].sp), roz = rozeber(v), plati = !!sp.v && dagSedi(sp, roz) && zadaniSedi(sp);
    const druh = sp.v ? druhVysledku(sp, roz) : '';
    const bety = roz.g ? hranyDagu(roz.g).map(([a, b]) => Math.abs(cislo(sp.b[klic(a, b)]))) : [];
    return { n: plati && !sp.v.nad && !sp.v.nula && !NEVKLADAT.includes(druh) ? sp.v.n : null, celkovy: sp.v ? sp.v.celkovy : null, druh, plati,
      zdroj: sp.zdroj.trim(), minBeta: bety.length > 1 && bety.every(Number.isFinite) ? Math.min(...bety) : null, sila: sp.sila,
      rel: Object.values(sp.rel).some((x) => cislo(x) < 1) };
  }
  function hranyDagu(g) {
    const out = [];
    for (const hr of g.hrany) {
      const [ma, mb] = hr.marks;
      if (mb === 'sipka' && ma !== 'sipka') out.push([hr.a, hr.b]);
      else if (ma === 'sipka' && mb !== 'sipka') out.push([hr.b, hr.a]);
    }
    return out;
  }

  /** Sada ke kontrole podle analýzy DAGu: když jich vyhoví víc, ta, kterou už člověk má, pak ta vyznačená v DAGu, pak nejmenší.
      Bez analýzy (ještě neproběhla) vrátí null. Když žádná sada nestačí, vrátí v m měřené proměnné, které kontrolovat jde (castecna),
      nebo ty vyznačené v DAGu jako kontrolované. */
  function doporucena(v, g, kod, ted) {
    const x = dagInfo[v];
    if (!x || x.kod !== kod) return null;
    const vDagu = (n) => g.uzly.has(n) && !g.uzly.get(n).role.has('latent');
    const oznacene = [...g.uzly].filter(([n, u]) => u.role.has('adjusted') && vDagu(n)).map(([n]) => n);
    const sady = (x.info && Array.isArray(x.info.sady) ? x.info.sady : []).filter((s) => Array.isArray(s) && s.every(vDagu));
    const castecna = ((x.info && x.info.castecna && x.info.castecna.merene) || []).filter(vDagu);
    if (!sady.length) return { m: castecna.length ? castecna : oznacene, sady, castecna };
    const stejne = (a, b) => a.length === b.length && a.every((y) => b.includes(y));
    return { sady, m: sady.find((s) => ted && stejne(s, ted)) || sady.find((s) => stejne(s, oznacene)) || [...sady].sort((a, b) => a.length - b.length)[0] };
  }

  /** Model, ve kterém neměřené společné příčiny neovlivňují prediktor, takže odhaduje efekt ze zadání. Vrátí null, když DAG takové
      příčiny nemá, nebo když je odhad zkreslený i bez nich (v modelu něco měřeného chybí nebo přebývá). */
  function bezNemerenych(g, sp) {
    const [X] = [...g.uzly].find(([, u]) => u.role.has('exposure')), odNemerenych = hranyDagu(g).filter(([a, b]) => b === X && g.uzly.get(a).role.has('latent'));
    if (!odNemerenych.length) return null;
    const m = sestav(g, { ...sp, b: { ...sp.b, ...Object.fromEntries(odNemerenych.map(([a, b]) => [klic(a, b), '0'])) } });
    return m.chyby || zkresleni(m).vedle ? null : m;
  }

  // ---------- okno ----------
  function simulace(v) {
    const box = h('div', { class: 'simulace' });
    const roz = rozeber(v);
    if (roz.chyba) {
      h('p', { text: roz.chyba }, box);
      CL.tlacitkoNastroje(CL.stav[v].g ? 'Upravit DAG' : 'Nakreslit DAG', 'dag', box).addEventListener('click', () => { N.zavri(); CL.emit('dag-editor', v); });
      N.otevri(NAZEV, box);
      return;
    }
    const { g, kod } = roz, mel = CL.stav[v].sp;
    const sp = normalizuj(mel);
    if (!sp.seed) sp.seed = String(Math.floor(Math.random() * 900000) + 100000);
    if (sp.v && !sp.hz && dagSedi(sp, roz)) sp.hz = otiskZadani(sp);      // starší list: od teď je poznat, že se zadání změnilo
    const hrany = hranyDagu(g), role = (n) => g.uzly.get(n).role;
    let smazano = false, bezi = null, dotkl = false;

    function kUlozeni() {
      const plne = (x) => Object.fromEntries(Object.entries(x).filter(([, y]) => y.trim()));
      const b = plne(sp.b), rel = plne(sp.rel);
      if (!Object.keys(b).length && !Object.keys(rel).length && !sp.zdroj.trim() && !sp.n.trim() && !sp.v) return null;
      const o = { b, rel, m: sp.m || [], alpha: sp.alpha, sila: sp.sila, r: sp.r, seed: Number(sp.seed) || sp.seed };
      for (const k of ['n', 'zdroj', 'mh', 'h', 'hz', 'zl']) if (sp[k].trim()) o[k] = sp[k];
      if (sp.v) {
        const { n, nz, ...v0 } = sp.v, druh = druhVysledku(sp, roz), pouzitelne = dagSedi(sp, roz) && zadaniSedi(sp) && !NEVKLADAT.includes(druh);
        o.v = Number.isFinite(n) ? { [pouzitelne ? 'n' : 'nz']: n, ...v0 } : v0;
      }
      return o;
    }
    const uloz = N.prubezne(() => { if (!smazano) CL.nastavData(v, 'sp', kUlozeni()); });

    h('p', { text: 'Stránka podle DAGu mnohokrát nasimuluje data, v každém souboru spočítá model nastavený v tabulce Proměnné a zjistí, kolik participantů je potřeba.' }, box);
    if (window.DagEditor && DagEditor.vstupZListu(v).mediace) h('p', { text: 'Simulace testuje celkový efekt prediktoru. Nepřímý efekt přes mediátor nepočítá.' }, box);
    h('p', { class: 'poznamka', text: 'U každé šipky zadejte standardizovaný koeficient β: o kolik směrodatných odchylek se změní proměnná, do které šipka vede, když se proměnná ' +
      'na začátku šipky zvýší o jednu směrodatnou odchylku a ostatní proměnné, ze kterých do ní vedou šipky, se nezmění. Když do proměnné vede jediná šipka, je β totéž co korelace.' }, box);
    h('p', { class: 'poznamka', text: 'Pro představu: korelace z metaanalýz v psychologii individuálních rozdílů mají medián 0,19 a čtvrtina z nich je aspoň 0,29. Korelace opravené ' +
      'o nepřesnost měření mají medián 0,25 a čtvrtina z nich je aspoň 0,37 (Gignac & Szodorai, 2016). Když v tabulce Proměnné zadáváte reliabilitu menší než 1, srovnávejte ' +
      's opravenými, protože nepřesnost měření přidá simulace sama.' }, box);

    const mrizka = h('div', { class: 'sim-mrizka' }, box);
    const levy = h('div', {}, mrizka), pravy = h('div', {}, mrizka);
    h('h3', { text: 'Šipky v DAGu (β)' }, levy);
    const tSip = h('table', { class: 'sim-tabulka' }, levy);
    for (const [a, b] of hrany) {
      const r = h('tr', {}, tSip);
      h('td', { text: `${a} → ${b}` }, r);
      const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': `β ${a} → ${b}` }, h('td', {}, r));
      i.value = sp.b[klic(a, b)] || '';
      i.addEventListener('input', () => { sp.b[klic(a, b)] = i.value; zmena(); });
    }
    if (roz.vyber.length) h('p', { class: 'poznamka', text: vetaVyberu(roz.vyber) }, levy);
    h('label', { for: 'sim-zdroj', text: 'Z čeho hodnoty β vycházejí' }, levy);
    const zdroj = h('input', { type: 'text', id: 'sim-zdroj', autocomplete: 'off', 'aria-describedby': 'sim-zdroj-popis' }, levy);
    zdroj.value = sp.zdroj;
    zdroj.addEventListener('input', () => { sp.zdroj = zdroj.value; uloz(); });
    h('p', { class: 'poznamka', id: 'sim-zdroj-popis', text: 'U šipek, ke kterým studii nemáte, napište, že jde o odhad.' }, levy);

    h('h3', { text: 'Proměnné' }, pravy);
    const oModelu = h('p', { class: 'poznamka', hidden: true }, pravy);
    const tProm = h('table', { class: 'sim-tabulka sim-promenne' }, pravy);
    const hl = h('tr', {}, h('thead', {}, tProm));
    for (const x of ['Proměnná', 'V modelu', 'Reliabilita', 'R²']) h('th', { scope: 'col', text: x }, hl);
    const r2bunky = new Map(), vModelu = new Map();
    for (const [n] of g.uzly) {
      const r = h('tr', {}, tProm);
      const roleText = role(n).has('exposure') ? 'prediktor' : role(n).has('outcome') ? 'závislá' : role(n).has('latent') ? 'neměřená' : '';
      const td = h('td', { text: n }, r);
      if (roleText) h('span', { class: 'sim-role', text: roleText }, td);
      const tdM = h('td', {}, r);
      if (role(n).has('exposure') || role(n).has('outcome')) tdM.textContent = 'ano';
      else if (role(n).has('latent')) tdM.textContent = '–';
      else {
        const l = h('label', { class: 'volba sim-check' }, tdM);
        const c = h('input', { type: 'checkbox', 'aria-label': `${n} v modelu` }, l);
        vModelu.set(n, c);
        c.addEventListener('change', () => { dotkl = true; sp.m = (sp.m || []).filter((x) => x !== n); if (c.checked) sp.m.push(n); sp.mh = otiskDagu(g); oModelu.hidden = true; zmena(); });
      }
      const tdR = h('td', {}, r);
      if (!role(n).has('latent')) {
        const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '1', 'aria-label': `reliabilita ${n}` }, tdR);
        i.value = sp.rel[n] || '';
        i.addEventListener('input', () => { sp.rel[n] = i.value; zmena(); });
      }
      r2bunky.set(n, h('td', {}, r));
    }
    h('p', { class: 'poznamka', text: 'Reliabilita 1 znamená měření bez chyby. Kontrolovaná proměnná změřená s nižší reliabilitou ' +
      'odstraní jen část zkreslení (Westfall & Yarkoni, 2016). R² je podíl rozptylu proměnné vysvětlený šipkami do ní.' }, pravy);

    const pole = (kam, key, label) => {
      const d = h('div', {}, kam);
      h('label', { for: 'sim-' + key, text: label }, d);
      const i = h('input', { type: 'text', id: 'sim-' + key, inputmode: 'decimal', autocomplete: 'off' }, d);
      i.value = sp[key];
      i.addEventListener('input', () => { sp[key] = i.value; if (key === 'n') { uloz(); prekresli(); } else zmena(); });
      return i;
    };
    pole(h('div', { class: 'mrizka-2' }, box), 'n', 'Kolik lidí zvládnete získat (nepovinné)');
    const nast = h('details', { class: 'caste sila-nastaveni' }, box), nastSouhrn = h('summary', {}, nast), mN = h('div', { class: 'mrizka-2' }, nast);
    const nastPole = { alpha: pole(mN, 'alpha', 'Hladina významnosti α'), sila: pole(mN, 'sila', 'Požadovaná síla'), r: pole(mN, 'r', 'Počet simulací'), seed: pole(mN, 'seed', 'Seed (stejný seed = stejný výsledek)') };

    const hlaseni = h('div', { class: 'sim-hlaseni' }, box);
    const vysl = h('div', { class: 'vysledek', role: 'status' }, box);
    const predpoklady = h('details', { class: 'sila-vice' }, box);
    h('summary', { text: 'Předpoklady simulace' }, predpoklady);
    h('p', { text: 'Vztahy jsou lineární, proměnné normálně rozdělené a standardizované, model je lineární regrese a koeficient prediktoru se testuje oboustranně. ' +
      'Dvouhodnotovou proměnnou (např. pohlaví) simulace bere jako spojitou. Výsledek je odhad: při 1 000 simulacích má odhad síly směrodatnou chybu asi 1,3 procentního bodu.' }, h('div', {}, predpoklady));
    const smazat = h('button', { type: 'button', class: 'odkazove sila-smazat', text: 'Smazat simulaci' }, box);
    const tl = h('div', { class: 'lista-akci' }, box);
    const vlozit = h('button', { type: 'button', class: 'hlavni', text: 'Vložit do listu' }, tl);      // jen s platným výsledkem
    const spustit = h('button', { type: 'button', text: 'Spustit simulaci' }, tl);
    h('button', { type: 'button', text: 'Hotovo' }, tl).addEventListener('click', () => N.zavri());

    let model = null, cisty = null;                                // cisty = model bez vlivu neměřených příčin, když se počítá s ním
    const ukazModel = () => { for (const [n, c] of vModelu) c.checked = (sp.m || []).includes(n); };
    /** Výběr proměnných do modelu: podle analýzy DAGu; po změně DAGu znovu, ruční volba pro stejný DAG zůstává. */
    function vyberModel() {
      const cis = otiskDagu(g), sedi = sp.m && (sp.mh ? otiskSedi(sp.mh, sp, roz) : dagSedi(sp, roz) || (!sp.v && !sp.h));
      if (sedi || dotkl) { sp.m = (sp.m || []).filter((n) => vModelu.has(n)); return; }
      const d = doporucena(v, g, kod, sp.m), bylo = sp.m;
      if (!d) { sp.m = (sp.m || [...g.uzly].filter(([, u]) => u.role.has('adjusted')).map(([n]) => n)).filter((n) => vModelu.has(n)); return; }
      sp.m = d.m.filter((n) => vModelu.has(n));
      sp.mh = cis;
      const zmenaDagu = bylo && mel ? 'DAG se od minula změnil. ' : '';
      oModelu.hidden = !d.sady.length && !d.castecna.length;
      if (!d.sady.length) oModelu.textContent = `${zmenaDagu}V modelu jsou měřené proměnné, které podle DAGu kontrolovat máte: ${sp.m.join(', ')}. Neměřené příčiny v něm být nemohou.`;
      else oModelu.textContent = `${zmenaDagu}V modelu ${sp.m.length ? `je sada, která podle DAGu stačí: ${sp.m.join(', ')}.` : 'není žádná další proměnná, podle DAGu není co kontrolovat.'}`;
    }

    function zmena() {
      if (bezi) bezi.stop = 'zadani';
      prepocti();
      uloz();
    }
    function prepocti() {
      model = sestav(g, sp);
      cisty = null;
      for (const [n, td] of r2bunky) {
        const u = model.uzly && model.uzly.find((x) => x.n === n);
        td.textContent = u && u.rodice.length ? fmt(u.r2) : '';
      }
      nastSouhrn.textContent = `Nastavení: α = ${sp.alpha}, síla ${sp.sila}, ${pocet(sp.r)} simulací, seed ${sp.seed}`;
      hlaseni.innerHTML = '';
      if (model.chyby) {
        // chybějící β není chyba, jen ještě nevyplněné pole
        const prazdne = hrany.every(([a, b]) => !(sp.b[klic(a, b)] || '').trim());
        for (const c of model.chyby) h('p', { class: c.startsWith('Chybí velikost') ? 'poznamka' : 'chyba-text', text: c.startsWith('Chybí velikost') && prazdne ? 'Doplňte β u všech šipek.' : c }, hlaseni);
      } else {
        const [x, y] = [model.uzly[model.X].n, model.uzly[model.Y].n], z = zkresleni(model);
        h('p', { text: `Celkový efekt podle zadání (${x} → ${y}): β = ${fmt(model.celkovy)}. Model: ${popisModelu(model)}.` }, hlaseni);
        if (z.druh === 'model') cisty = bezNemerenych(g, sp);
        if (cisty) {
          h('p', { text: `Neměřené společné příčiny posunou odhad při každém počtu lidí, podle zadání na β = ${fmt(z.bez)}. Simulace proto počítá, kolik lidí je potřeba ` +
            `na efekt β = ${fmt(model.celkovy)}. Proměnné v DAGu nechte a zkreslení popište v poli „Co může závěry ohrozit“.` }, h('div', { class: 'sila-pozor sim-pozor' }, hlaseni));
        } else if (z.vedle) {
          const p = h('div', { class: 'sila-pozor sim-pozor' }, hlaseni);
          h('p', { text: `Model neodhaduje celkový efekt ${x} → ${y}: v průměru vyjde β = ${fmt(z.bez)} místo ${fmt(model.celkovy)}. Buď v něm chybí zavádějící proměnná, nebo je v něm mediátor či collider.` }, p);
          const d = doporucena(v, g, kod, null);
          if (d && (d.sady.length || d.castecna.length)) {
            h('p', { text: d.m.length ? `Podle DAGu ${d.sady.length ? 'stačí kontrolovat' : 'kontrolujte aspoň'}: ${d.m.join(', ')}.` : 'Podle DAGu není potřeba kontrolovat žádnou proměnnou.' }, p);
            h('button', { type: 'button', class: 'male', text: d.m.length ? 'Použít tuto sadu' : 'Nekontrolovat nic' }, p).addEventListener('click', () => {
              sp.m = d.m.filter((n) => vModelu.has(n)); sp.mh = otiskDagu(g); dotkl = true; ukazModel(); zmena(); spustit.focus();
            });
          } else if (d) h('p', { text: 'Podle DAGu žádná sada měřených proměnných nestačí.' }, p);
        }
        const zbyva = zkresleni(cisty || model);
        if (zbyva.druh === 'zbytek') h('p', { text: vetaZbytku(zbyva.s, model.celkovy) }, h('div', { class: 'sila-pozor sim-pozor' }, hlaseni));
      }
      prekresli();
    }
    /** Výsledek a tlačítka; při běžící simulaci okno s výsledkem patří jí. */
    function prekresli() {
      smazat.hidden = !kUlozeni();
      if (bezi) return;
      spustit.disabled = !!model.chyby;
      spustit.textContent = 'Spustit simulaci';
      const jde = ukazVysledek(vysl, sp, roz);
      vlozit.hidden = !jde;
      spustit.classList.toggle('hlavni', !jde);                    // hlavní akce je jedna: spustit, po platném výsledku vložit
    }

    async function spust() {
      const alpha = cislo(sp.alpha), cil = cislo(sp.sila), R = Math.round(cislo(sp.r)), seed = Math.round(cislo(sp.seed));
      const spatne = !(alpha > 0 && alpha < 0.5) ? ['alpha', 'Hladina α musí být číslo mezi 0 a 0,5.'] : !(cil > alpha && cil < 1) ? ['sila', 'Požadovaná síla musí být větší než α a menší než 1.'] :
        !(R >= 100 && R <= 20000) ? ['r', 'Počet simulací zadejte od 100 do 20 000.'] : !Number.isFinite(seed) ? ['seed', 'Seed zadejte jako celé číslo.'] : null;
      if (spatne) { CL.zprava(spatne[1], true); nast.open = true; nastPole[spatne[0]].focus(); return; }
      const beh = bezi = { stop: '' };
      spustit.textContent = 'Zastavit simulaci';
      vlozit.hidden = true;
      vysl.setAttribute('aria-busy', 'true');
      vysl.textContent = 'Simuluji…';
      vysl.scrollIntoView({ block: 'start' });
      await new Promise((ok) => setTimeout(ok, 30));               // nejdřív se překreslí stránka
      const m = cisty || model, z = zkresleni(m), posun = cisty ? zkresleni(model).bez : null, nVlastni = Math.round(cislo(sp.n));
      let v1;
      if (z.druh === 'nula') {
        // není co zachytit: jen podíl významných výsledků (falešně pozitivních)
        const nTest = nVlastni >= m.kov.length + 4 ? Math.min(nVlastni, 5000) : 200, r = simuluj(m, nTest, R, alpha, seed);
        v1 = { nula: 1, nTest, sila: r.sila, se: r.se, prumer: r.prumer, vedle: z.vedle ? 1 : 0 };
      } else v1 = await najdiN(m, cil, R, alpha, seed, (n, s) => { if (!beh.stop) vysl.textContent = `Simuluji… N = ${n}: síla ${fmt(s)}`; }, 20000, () => !!beh.stop);
      const prN = !beh.stop && !v1.nula && nVlastni >= m.kov.length + 4 && nVlastni <= 100000 ? simuluj(m, nVlastni, R, alpha, seed) : null;
      if (bezi === beh) bezi = null;
      vysl.removeAttribute('aria-busy');
      if (beh.stop === 'okno') return;                             // okno se zavřelo: nic se neukládá
      if (!beh.stop) {
        const c = {};
        for (const [k, x] of Object.entries(v1)) c[k] = k === 'krivka' ? x.map(([n, p]) => [n, zaokr(p, 3)]) : typeof x === 'number' ? zaokr(x) : x;
        sp.v = { krivka: [], ...c, celkovy: zaokr(m.celkovy), model: popisModelu(m), druh: z.druh || (posun === null ? '' : 'nemerene'), ...(posun === null ? {} : { posun: zaokr(posun) }), prN: prN && { n: prN.n, sila: zaokr(prN.sila) } };
        sp.h = otiskDagu(g);
        sp.hz = otiskZadani(sp);
        CL.nastavData(v, 'sp', kUlozeni());
      }
      prekresli();
      if (!beh.stop) vysl.scrollIntoView({ block: 'start' });
      else CL.zprava(beh.stop === 'zadani' ? 'Zadání se změnilo, simulace se zastavila. Spusťte ji znovu.' : 'Simulace je zastavená.');
    }
    spustit.addEventListener('click', () => { if (bezi) bezi.stop = 'tlacitko'; else spust(); });

    vlozit.addEventListener('click', async () => {
      const r = sp.v, ulozHned = () => CL.nastavData(v, 'sp', kUlozeni());
      ulozHned();
      const vrat = await Sila.zapisDoListu(v, { n: r.n, policko: 'výpočet síly testu', zdroj: sp.zdroj.trim(), mujZdroj: sp.zl,
        efekt: `β = ${fmt(r.celkovy)}${druhVysledku(sp, roz) === 'mereni' ? ` (odhad v modelu ${fmt(r.prumer)})` : ''}` }, ({ zl }) => { sp.zl = zl; ulozHned(); });
      if (!vrat) return;
      N.zavri();
      CL.zprava('N a velikost efektu jsou v listu, podrobnosti simulace v přílohách k tisku. K plánovanému počtu ještě připočtěte rezervu na lidi, které vyřadíte nebo kteří nedokončí.', false, { text: 'Vrátit zpět', fn: vrat });
    });
    smazat.addEventListener('click', () => {
      CL.nastavData(v, 'sp', kUlozeni());
      smazano = true;
      const vrat = CL.najednou(v, () => CL.nastavData(v, 'sp', null));
      N.zavri();
      CL.zprava('Simulace je smazaná. Čísla v listu zůstala.', false, { text: 'Vrátit zpět', fn: vrat });
    });

    vyberModel();
    ukazModel();
    N.otevri(NAZEV, box, () => { if (bezi) bezi.stop = 'okno'; poAnalyze = null; });
    prepocti();                                                    // až v otevřeném okně, graf potřebuje znát svou šířku
    poAnalyze = (w) => { if (w === v && !dotkl) { vyberModel(); ukazModel(); prepocti(); } };
  }

  function popisModelu(m) {
    return `${m.uzly[m.Y].n} ~ ${[m.X, ...m.kov].map((j) => m.uzly[j].n).join(' + ')}`;
  }

  // ---------- výsledek ----------
  const vetaZbytku = (odhad, efekt) => `Vliv nepřesně změřené kontrolované proměnné odstraní model jen zčásti: v průměru vyjde β = ${fmt(odhad)} místo ${fmt(efekt)}. ` +
    'K posunu přispívají i neměřené společné příčiny, pokud v DAGu jsou. ' +
    'Významný výsledek by proto nemusel znamenat, že efekt existuje. Zvolte spolehlivější nástroj a potřebný počet spočítejte s reliabilitou kontrolované proměnné 1.';
  /** Věty o výsledku: { nad: [upozornění před číslem], cislo, popis: text u čísla, vety: [...] }. */
  function textVysledku(sp, druh) {
    const r = sp.v, vety = [], nad = [];
    if (r.nula) {
      if (r.vedle) nad.push('Celkový efekt je podle zadaných β nulový, model přesto vztah nachází. Upravte, co kontroluje.');
      vety.push(`Podíl významných výsledků při N = ${r.nTest}. Celkový efekt podle zadaných β není, takže není co zachytit a potřebné N spočítat nejde.`);
      vety.push(r.vedle ? `Kdyby model kontroloval správné proměnné, byl by tento podíl asi ${fmt(100 * cislo(sp.alpha), 0)} % (α = ${sp.alpha}).` :
        `Jsou to falešně pozitivní výsledky: test vztah najde, i když neexistuje. Při α = ${sp.alpha} jich má být asi ${fmt(100 * cislo(sp.alpha), 0)} %.` +
        (r.sila > cislo(sp.alpha) + 3 * r.se ? ' Tady je podíl vyšší, protože nepřesně změřená kontrolovaná proměnná odstraní jen část zkreslení.' : ''));
      return { nad, cislo: `${fmt(100 * r.sila, 1)} %`, popis: '', vety };
    }
    if (druh === 'model') {
      nad.push(`Model neodhaduje celkový efekt, na který se ptáte. Podle zadání je β = ${fmt(r.celkovy)}${r.nad ? '' : `, model v průměru odhadne ${fmt(r.prumer)}`}. ` +
        'Zkontrolujte, které proměnné kontroluje: může v něm chybět zavádějící proměnná, nebo je v něm mediátor či collider.');
    }
    if (druh === 'zbytek' && !r.nad) nad.push(vetaZbytku(r.prumer, r.celkovy));
    if (r.nad) vety.push(`Ani při N = ${r.strop.toLocaleString('cs')} síla nedosáhla ${sp.sila}.`);
    else {
      // N je z proložení všech simulací; kontrolní simulace s tímto N se od cíle může lišit o náhodu (asi ±2 SE)
      const odchylka = Math.abs(r.sila - cislo(sp.sila));
      vety.push(`Tolik participantů je potřeba pro sílu ${sp.sila}. Kontrolní simulace s tímto N: síla ${fmt(r.sila)} ± ${fmt(r.se)}` +
        (odchylka >= 0.005 && odchylka <= 2 * r.se ? `, rozdíl od ${sp.sila} je v mezích náhody.` : '.'));
    }
    const vlastni = Math.round(cislo(sp.n));
    if (r.prN && (!vlastni || r.prN.n === vlastni)) vety.push(`Při N = ${r.prN.n} je síla ${fmt(r.prN.sila)}.`);
    else if (vlastni > 0) vety.push(`Sílu při N = ${vlastni} ukáže nové spuštění simulace.`);
    if (!r.nad && druh !== 'model') {
      vety.push(Number.isFinite(r.posun) && druh !== 'zbytek' ? `Počet platí pro efekt ze zadání, β = ${fmt(r.celkovy)}. Neměřené společné příčiny odhad posunou asi na β = ${fmt(r.posun)}, s tím větší vzorek nepomůže.` :
        `Celkový efekt podle zadání β = ${fmt(r.celkovy)}, průměrný odhad v modelu ${fmt(r.prumer)} (SD ${fmt(r.sdOdhadu)})${Number.isFinite(r.posun) ? ', bez vlivu neměřených společných příčin' : ''}.`);
      if (druh === 'mereni') vety.push('Průměrný odhad se od zadání liší kvůli nepřesnému měření. Potřebné N s tím počítá.');
    }
    return { nad, cislo: r.nad ? `N > ${r.strop.toLocaleString('cs')}` : `N = ${r.n}`, popis: ['model', 'zbytek'].includes(druh) ? 'platí jen pro zkreslený odhad' : '', vety };
  }

  /** Vypíše výsledek do okna; vrátí true, když jde vložit do listu. */
  function ukazVysledek(el, sp, roz) {
    el.innerHTML = '';
    el.classList.toggle('prazdny', !sp.v);
    if (!sp.v) { el.textContent = 'Simulace zatím neproběhla.'; return false; }
    if (!dagSedi(sp, roz) || !zadaniSedi(sp)) {
      h('p', { text: `${dagSedi(sp, roz) ? 'Zadání' : 'DAG'} se od simulace změnil${dagSedi(sp, roz) ? 'o' : ''}, výsledek už k němu nepatří. Spusťte ji znovu.` }, el);
      return false;
    }
    const druh = druhVysledku(sp, roz), t = textVysledku(sp, druh);
    // upozornění na špatný model stojí nad výsledkem v části se zadáním, tady by bylo dvakrát
    const velke = h('div', { class: 'velke', text: t.cislo }, el);
    if (t.popis) h('span', { class: 'sila-skupiny', text: ` ${t.popis}` }, velke);
    for (const x of t.vety) h('p', { text: x }, el);
    // starší výsledek s neměřenými příčinami: dnes se N počítá pro efekt ze zadání
    if (druh === 'model') h('p', { text: bezNemerenych(roz.g, sp) ? 'Spusťte simulaci znovu. Spočítá, kolik lidí je potřeba na efekt ze zadání, a výsledek půjde vložit do listu.' : 'Do listu půjde výsledek vložit, až bude model odhadovat celkový efekt.' }, el);
    if (druh === 'zbytek') h('p', { text: 'Do listu půjde výsledek vložit po simulaci s reliabilitou kontrolované proměnné 1.' }, el);
    if (sp.v.krivka.length > 1) {
      el.appendChild(graf(sp.v.krivka, cislo(sp.sila), sp.v.nad ? null : sp.v.n, Math.max(280, Math.min(560, el.clientWidth - 36 || 520))));
      h('p', { class: 'poznamka', text: 'Síla testu podle počtu participantů, čárkovaně požadovaná síla a nalezené N.' }, el);
    }
    h('p', { class: 'poznamka', text: `Model ${sp.v.model}; ${pocet(sp.r)} simulací, seed ${sp.seed}, α = ${sp.alpha}.` }, el);
    return !sp.v.nad && !sp.v.nula && !NEVKLADAT.includes(druh);
  }

  /** Křivka síly. W je skutečná šířka v pixelech, aby písmo zůstalo čitelné i na telefonu. */
  function graf(body, cil, nCil, W = 520) {
    const H = 180, L = 36, B = 28, T = 8, Rr = 12, F = 12.5;
    const ns = body.map((b) => b[0]);
    const lx = (n) => Math.log(n);
    const x0 = lx(Math.min(...ns)), x1 = lx(Math.max(...ns));
    const x = (n) => L + (x1 > x0 ? (lx(n) - x0) / (x1 - x0) : 0.5) * (W - L - Rr);
    const y = (p) => T + (1 - p) * (H - T - B);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'sim-graf');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Síla testu podle velikosti vzorku: ${body.map(([n, p]) => `N = ${n} síla ${fmt(p)}`).join(', ')}`);
    const el = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, val] of Object.entries(a)) e.setAttribute(k, val); svg.appendChild(e); return e; };
    for (const p of [0, 0.5, 1]) {
      el('line', { x1: L, x2: W - Rr, y1: y(p), y2: y(p), stroke: '#D8DFEC' });
      el('text', { x: L - 7, y: y(p) + 4, 'text-anchor': 'end', 'font-size': F, fill: '#4A5A66' }).textContent = fmt(p, 1);
    }
    el('line', { x1: L, x2: W - Rr, y1: y(cil), y2: y(cil), stroke: '#D22D40', 'stroke-dasharray': '4 3' });
    if (nCil) el('line', { x1: x(nCil), x2: x(nCil), y1: T, y2: H - B, stroke: '#D22D40', 'stroke-dasharray': '4 3' });
    el('polyline', { points: body.map(([n, p]) => `${x(n)},${y(p)}`).join(' '), fill: 'none', stroke: '#003657', 'stroke-width': 2 });
    for (const [n, p] of body) el('circle', { cx: x(n), cy: y(p), r: 3, fill: '#003657' });
    const popisek = (n, kotva) => { el('text', { x: x(n), y: H - 8, 'text-anchor': kotva, 'font-size': F, fill: '#4A5A66' }).textContent = `N = ${n}`; };
    const nMin = ns[0], nMax = ns[ns.length - 1], odstup = 78;
    popisek(nMin, 'start');
    if (nCil && x(nCil) - x(nMin) > odstup + 20 && x(nMax) - x(nCil) > odstup + 20) popisek(nCil, 'middle');
    else if (nCil && x(nCil) - x(nMin) > 2 * odstup && x(nMax) - x(nCil) <= odstup) popisek(nCil, 'end');
    if (!nCil || x(nMax) - x(nCil) > odstup) popisek(nMax, 'end');
    return svg;
  }

  // ---------- příloha k tisku ----------
  function priloha(v) {
    if (!CL.stav[v].sp) return null;
    const sp = normalizuj(CL.stav[v].sp), roz = rozeber(v);
    if (!sp.v) return null;
    const s = h('section');
    h('h2', { text: NAZEV }, s);
    if (!dagSedi(sp, roz) || !zadaniSedi(sp)) {
      h('p', { text: `Simulace proběhla s jiným ${dagSedi(sp, roz) ? 'zadáním' : 'DAGem'}, než je teď v listu. Výsledek proto není uvedený, je potřeba ji spustit znovu.` }, s);
      return s;
    }
    const t = textVysledku(sp, druhVysledku(sp, roz));
    for (const x of t.nad) h('p', { text: x }, s);
    h('p', {}, s).appendChild(h('b', { text: t.cislo + (t.popis ? ` (${t.popis})` : '') }));
    for (const c of t.vety) h('p', { text: c }, s);
    const naListu = Sila.zListu(N.hodnota(v, N.vstupPodle(v, 'velikost efektu')));
    if (naListu && !sp.v.nula && !(naListu.typ === 'beta' && Math.abs(naListu.hodnota - sp.v.celkovy) < 0.0051)) h('p', { text: 'V listu je velikost efektu z jiného výpočtu, výsledek simulace se v něm nepoužil.' }, s);
    if (sp.v.krivka.length > 1) s.appendChild(graf(sp.v.krivka, cislo(sp.sila), sp.v.nad ? null : sp.v.n));
    const beta = hranyDagu(roz.g).filter(([a, b]) => (sp.b[klic(a, b)] || '').trim()).map(([a, b]) => `${a} → ${b} ${sp.b[klic(a, b)].trim().replace('-', '−')}`);
    const rel = Object.entries(sp.rel).filter(([n, r]) => roz.g.uzly.has(n) && r.trim() && cislo(r) !== 1).map(([n, r]) => `${n} ${r}`);
    h('p', { text: `Model: ${sp.v.model} (lineární regrese, oboustranný test koeficientu prediktoru, α = ${sp.alpha}). ` +
      `Standardizované β u šipek: ${beta.join('; ')}. ${sp.zdroj.trim() ? `Zdroj hodnot β: ${sp.zdroj.trim().replace(/\.$/, '')}.` : 'Zdroj hodnot β neuveden.'} ` +
      `Reliabilita měření: ${rel.length ? rel.join('; ') + '; ostatní 1' : 'všechny 1'}.${roz.vyber.length ? ` ${vetaVyberu(roz.vyber)}` : ''}` }, s);
    h('p', { class: 'meta', text: `${pocet(sp.r)} simulací, seed ${sp.seed}. Data jsou simulovaná podle DAGu jako lineární model ` +
      'se standardizovanými, normálně rozdělenými proměnnými.' }, s);
    return s;
  }

  window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || [];
  window.ZDROJE_NASTROJU.push(['Kontrola nepřesně změřené proměnné v simulaci síly testu.', 'Westfall, J., & Yarkoni, T. (2016). Statistically controlling for ' +
    'confounding constructs is harder than you think. PLOS ONE, 11(3), e0152719.', 'https://doi.org/10.1371/journal.pone.0152719']);
  N.registruj({ verze: 'q', text: NAZEV, ikona: 'krivka', akce: simulace, poradi: 31,
    kdy: (v) => !!CL.stav[v].sp || CL.D.listy[v].oddily.some((o) => o.id === 'dag' && CL.viditelny(v, o)),      // bez DAGu (jen validace, popisná otázka) není co simulovat
    kotva: (v) => ([...CL.prvky[v].values()].find((e) => e.k === 'dag') || {}).id,
    vysledek: (v) => { const x = prehled(v); return x && x.n ? `N = ${x.n}` : ''; } });
  CL.modul({ init() {
    Tisk.priloha(priloha);
    CL.on('dag-analyza', (v, info) => { dagInfo[v] = { kod: CL.stav[v].g, info }; if (poAnalyze) poAnalyze(v); });
  } });

  return { ...JADRO, simulace, prehled };
})();
