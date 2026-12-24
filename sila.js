/* Kalkulačka síly testu (počítá power.js, ověřeno proti R pwr). Dva režimy:
     (výchozí) kolik participantů je potřeba pro očekávaný efekt,
     rezim 'n'  počet lidí je daný, jak velký efekt test zachytí.
   Vedle velikosti efektu je vidět, kde hodnota leží mezi publikovanými efekty (kvartily a percentily z přečtených zdrojů);
   stránka žádnou hodnotu nenavrhuje.

   Stav: CL.stav[v].p = { test, es, alpha, power, sided, k, u, ost, df, drop, men, zt, zdroj, ns, es0, opatrny, prev,
                          rezim, n, n1, n2, zl, zp, vysledek | cit }   (všechno kromě výsledků je text z polí; prázdné se neukládá)
     ost  počet dalších prediktorů v modelu, men  podíl menší skupiny v %, zt  typ zdroje odhadu (klíč z TYPY_ZDROJE),
     ns   počet lidí ve studii, es0  výsledek studie před opatrnějším odhadem, prev  z čeho je hodnota přepočtená,
     n, n1, n2  dané počty lidí, zl  otisk textu, který kalkulačka zapsala do pole se zdrojem odhadu,
     zp   popisek políčka u „Proč tolik“, které zaškrtla kalkulačka
     vysledek = { n, nTotal, achieved, oslovit } jen v prvním režimu, cit = { n, nTotal, es } jen v režimu 'n'
   Do listu jde jako plánovaný počet oslovit (s rezervou na vyřazení). V režimu 'n' se k očekávanému efektu v listu jen připíše,
   jak velký efekt vzorek zachytí: „d = 0,30, zachytí d ≥ 0,91“.
   Data mohou přijít z cizího odkazu: všude se čtou přes normalizuj() a výsledky se počítají znovu.

   Pro kontrolu listu: umisteni, zListu, potrebneN, silaPri, opatrnyOdhad, efekt, stav; pro simulaci zapisDoListu;
   pro přílohu a podklady vety. */
'use strict';
window.Sila = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { vstupPodle, policko, hodnota } = N;

  // ---------- zdroje a čísla z nich ----------
  // percentily 5, 10, … 95: Gignac a Szodorai (2016, tabulka 1), Lovakov a Agadullina (2021, tabulka 1)
  const PERCENTILY = Array.from({ length: 19 }, (_, i) => 5 * (i + 1));
  const ROZDELENI = {
    gs: [.02, .05, .07, .10, .11, .13, .15, .17, .18, .19, .21, .23, .24, .27, .29, .31, .36, .41, .45],
    lor: [.02, .04, .07, .10, .12, .14, .17, .20, .22, .24, .27, .30, .33, .37, .41, .45, .50, .57, .67],
    lod: [.01, .04, .07, .11, .15, .18, .23, .27, .32, .36, .41, .46, .52, .58, .65, .72, .84, .99, 1.30],
  };
  const OSY = {
    r: { max: 0.7, krok: 0.1, radky: [['gs', 'Průměrné korelace z metaanalýz'], ['lor', 'Korelace z jednotlivých studií, sociální psychologie']] },
    d: { max: 1.4, krok: 0.2, radky: [['lod', 'Rozdíly skupin z jednotlivých studií, sociální psychologie']] },
  };
  const GS = '(Gignac & Szodorai, 2016)', LA = '(Lovakov & Agadullina, 2021)', SCH = '(Schäfer & Schwarz, 2019)';
  window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || [];
  window.ZDROJE_NASTROJU.push(
    ['Velikosti korelací v metaanalýzách.', 'Gignac, G. E., & Szodorai, E. T. (2016). Effect size guidelines for individual differences ' +
      'researchers. Personality and Individual Differences, 102, 74–78.', 'https://doi.org/10.1016/j.paid.2016.06.069'],
    ['Velikosti efektů v sociální psychologii.', 'Lovakov, A., & Agadullina, E. R. (2021). Empirically derived guidelines for effect ' +
      'size interpretation in social psychology. European Journal of Social Psychology, 51(3), 485–504.', 'https://doi.org/10.1002/ejsp.2752'],
    ['Hranice malého, středního a velkého efektu.', 'Cohen, J. (1988). Statistical power analysis for the behavioral sciences (2nd ed.). ' +
      'Lawrence Erlbaum Associates.', 'https://doi.org/10.4324/9780203771587'],
    ['Efekty ve studiích s předregistrací a bez ní.', 'Schäfer, T., & Schwarz, M. A. (2019). The meaningfulness of effect sizes in ' +
      'psychological research: Differences between sub-disciplines and the impact of potential biases. Frontiers in Psychology, 10, 813.',
      'https://doi.org/10.3389/fpsyg.2019.00813'],
    ['Efekty v původních studiích a v replikacích.', 'Open Science Collaboration. (2015). Estimating the reproducibility of psychological ' +
      'science. Science, 349(6251), aac4716.', 'https://doi.org/10.1126/science.aac4716'],
    ['Zdůvodnění velikosti vzorku a opatrnější odhad z jedné studie.', 'Lakens, D. (2022). Sample size justification. Collabra: ' +
      'Psychology, 8(1), 33267.', 'https://doi.org/10.1525/collabra.33267'],
    ['Efekty z metaanalýz a z velkých replikací.', 'Kvarven, A., Strømland, E., & Johannesson, M. (2020). Comparing meta-analyses and ' +
      'preregistered multiple-laboratory replication projects. Nature Human Behaviour, 4(4), 423–434 (oprava v čísle 4(6), 659–663).',
      'https://doi.org/10.1038/s41562-019-0787-z'],
    ['Proč se metaanalýzy a velké replikace liší.', 'Lewis, M., Mathur, M. B., VanderWeele, T. J., & Frank, M. C. (2022). The puzzling ' +
      'relationship between multi-laboratory replications and meta-analyses of the published literature. Royal Society Open Science, 9(2), 211499.',
      'https://doi.org/10.1098/rsos.211499'],
    ['Přepočet OR na d.', 'Chinn, S. (2000). A simple method for converting an odds ratio to effect size for use in meta-analysis. ' +
      'Statistics in Medicine, 19(22), 3127–3131.', 'https://doi.org/10.1002/1097-0258(20001130)19:22<3127::AID-SIM784>3.0.CO;2-M'],
    ['Zařazování celých tříd nebo skupin.', 'Rutterford, C., Copas, A., & Eldridge, S. (2015). Methods for sample size determination in ' +
      'cluster randomized trials. International Journal of Epidemiology, 44(3), 1051–1067.', 'https://doi.org/10.1093/ije/dyv113']);

  /** Odkud odhad efektu je. nazev se zapisuje do listu a do přílohy, rada je věta pod výběrem. */
  const TYPY_ZDROJE = {
    sesoi: { nazev: 'nejmenší efekt, který by měl význam', pole: 'Podle čeho jste hranici určil/a', rada: '' },
    meta: { nazev: 'metaanalýza', pole: 'Autoři a rok',
      rada: 'Vezměte výsledek pro studie podobné té vaší a zapište, jestli autoři opravovali publikační zkreslení.' },
    prereg: { nazev: 'předregistrovaná nebo replikační studie', pole: 'Autoři a rok',
      rada: 'Ověřte, že měla podobný vzorek, postup a nástroje jako vaše studie.' },
    studie: { nazev: 'jedna publikovaná studie', pole: 'Autoři a rok', rada: 'Výsledek jedné studie bývá větší než skutečný efekt. ' +
      'Podívejte se v tabulce níže, kolik lidí by bylo potřeba pro menší efekt.' },
    pilot: { nazev: 'pilotní studie', pole: 'Autoři a rok, nebo vlastní pilot', rada: 'Odhad z malého vzorku je velmi nepřesný. Zkuste najít metaanalýzu nebo určit ' +
      'nejmenší efekt, který by měl význam.' },
    odhad: { nazev: 'zatím jen můj odhad', pole: 'O co ho opíráte', rada: 'Podívejte se v tabulce níže, kolik lidí by bylo potřeba pro menší efekt.' },
  };

  /** Co se u kterého testu zadává. typ = klíč míry (umisteni, zListu), tab = pět velikostí do tabulky potřebných počtů. */
  const MIRY = {
    r: { typ: 'r', popis: 'korelace mezi −1 a 1, znaménko na počet lidí nemá vliv', tab: [.1, .15, .2, .3, .4] },
    t2: { typ: 'd', popis: 'rozdíl průměrů obou skupin dělený směrodatnou odchylkou', tab: [.2, .3, .4, .5, .8] },
    t1: { typ: 'dz', popis: 'průměrný rozdíl dělený směrodatnou odchylkou rozdílů', tab: [.2, .3, .4, .5, .8] },
    f2: { typ: 'f2', popis: 'podíl rozptylu, který testované prediktory vysvětlí, dělený nevysvětleným', tab: [.02, .05, .1, .15, .25] },
    anova: { typ: 'f', popis: 'směrodatná odchylka průměrů skupin dělená směrodatnou odchylkou uvnitř skupin', tab: [.1, .15, .2, .25, .4] },
    chisq: { typ: 'w', popis: 've čtyřpolní tabulce totéž co koeficient φ', tab: [.1, .15, .2, .3, .4] },
  };
  const VYCHOZI = { test: 't2', es: '', alpha: '0,05', power: '0,80', sided: 'two', k: '3', u: '1', ost: '0', df: '1', drop: '0', men: '50',
    zt: '', zdroj: '', ns: '', es0: '', prev: '', n: '', n1: '', n2: '', zl: '', zp: '' };
  const VZDY = ['test', 'es', 'alpha', 'power', 'sided'];          // tyto klíče čtou i starší verze stránky

  // ---------- čísla a texty ----------
  /** Číslo z pole: desetinná čárka i tečka, minus i „%“; „r = 0,3“ vezme část za rovnítkem. Jinak NaN. */
  function cislo(s) {
    const t = String(s === undefined || s === null ? '' : s).split('=').pop().replace(/[−–]/g, '-').replace(/[\s%]/g, '').replace(',', '.');
    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
  }
  const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',').replace('-', '−') : '–');
  /** Velikost efektu: dvě desetinná místa, f² podle potřeby tři. */
  const fmtEs = (test, x) => (test === 'f2' ? fmt(x, 3).replace(/0$/, '') : fmt(x));
  const carka = (x) => String(x).replace('.', ',');
  const cistyEs = (s) => String(s).split('=').pop().trim();         // co napsal student, bez případného „r =“
  const symbol = (test) => (Power.tests.find((t) => t.id === test) || {}).es || '';
  const lidi = (n) => CL.tvar(n, 'člověk', 'lidé', 'lidí');
  const role = (jmeno, v = 'q') => ((CL.D.role || {})[v] || {})[jmeno];
  const pole = (v, jmeno) => { const id = role(jmeno, v); return id && CL.prvky[v].has(id) ? CL.prvky[v].get(id) : null; };
  const ma = (v, jmeno) => { const e = pole(v, jmeno); return !!e && CL.stav[v].c.has(e.id) && CL.patri(v, e.id); };      // co zbylo po jiném designu, neplatí
  const otisk = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = (x * 33 + s.charCodeAt(i)) >>> 0; return x.toString(36); };

  /** Stav z odkazu na úplný stav z textů; neznámé a špatné hodnoty nahradí výchozími. */
  function normalizuj(p, navrh) {
    const d = { ...VYCHOZI, rezim: '', opatrny: false };
    if (!p || typeof p !== 'object') return { ...d, ...(navrh ? { test: navrh.test, k: navrh.k || d.k } : {}) };
    for (const k of Object.keys(VYCHOZI)) if (typeof p[k] === 'string' || typeof p[k] === 'number') d[k] = String(p[k]).slice(0, 400);
    if (!Object.prototype.hasOwnProperty.call(MIRY, d.test)) d.test = VYCHOZI.test;
    if (d.sided !== 'one') d.sided = 'two';
    if (!Object.prototype.hasOwnProperty.call(TYPY_ZDROJE, d.zt)) d.zt = '';
    d.rezim = p.rezim === 'n' ? 'n' : '';
    d.opatrny = !!p.opatrny && !!d.es0;
    return d;
  }

  // ---------- výpočet ----------
  const test = (d) => Power.tests.find((t) => t.id === d.test);
  /** Zadání pro power.js; znaménko efektu se nebere v úvahu. */
  const dotaz = (d) => ({ test: d.test, es: Math.abs(cislo(d.es)), alpha: cislo(d.alpha), power: cislo(d.power), sided: test(d).sidedAllowed ? d.sided : 'two',
    k: cislo(d.k), u: cislo(d.u), ost: cislo(d.ost || '0'), df: cislo(d.df) });
  /** Podíl menší skupiny (0,5 = stejně velké skupiny). */
  const podil = (d) => { const x = cislo(d.men) / 100; return x > 0.5 && x < 1 ? 1 - x : x; };
  /** Rezerva na vyřazení v procentech: 0 nebo 1 až 90, jinak NaN. */
  const rezerva = (d) => { const x = d.drop.trim() ? cislo(d.drop) : 0; return x === 0 || (x >= 1 && x <= 90) ? x : NaN; };

  /** Potřebný počet pro velikost efektu es: { n: ve skupině nebo celkem, n2, nTotal, power } nebo { error }. */
  function potreba(d, es) {
    const q = { ...dotaz(d), es };
    const r = Power.sampleSize(q);
    const s = podil(d);
    if (r.error || d.test !== 't2' || s === 0.5) return r;
    if (!(s >= 0.01 && s <= 0.5)) return { error: 'Podíl menší skupiny zadejte v procentech od 1 do 50.' };
    // horní odhad přes harmonický průměr (2 · s · (1 − s) · N = potřebný počet ve skupině), od něj dolů k nejmenšímu N, které stačí
    const celkem = r.n / (2 * s * (1 - s));
    const skupiny = (N) => { const a = Math.ceil(s * N - 1e-9); return { n: a, n2: N - a }; }, sila = (N) => Power.power({ ...q, ...skupiny(N) });
    let nTotal = Math.ceil(s * celkem - 1e-9) + Math.ceil((1 - s) * celkem - 1e-9);
    while (skupiny(nTotal - 1).n >= 2 && sila(nTotal - 1) >= q.power) nTotal -= 1;
    return { ...skupiny(nTotal), nTotal, power: sila(nTotal) };
  }
  /** Síla testu podle zadání p při celkovém počtu lidí celkem (es jde změnit). */
  function silaPri(p, celkem, es) {
    const d = normalizuj(p), q = dotaz(d), s = podil(d) > 0 ? podil(d) : 0.5;
    const n = d.test === 't2' ? { n: Math.max(2, s * celkem), n2: Math.max(2, (1 - s) * celkem) } : { n: d.test === 'anova' ? celkem / q.k : celkem };
    return Power.power({ ...q, ...n, es: es === undefined ? q.es : Math.abs(es) });
  }
  /** Počty z režimu „počet mám daný“: { n, n2: čísla pro power.js, celkem, popis } nebo { error }. */
  function danyPocet(d) {
    const cele = (s) => { const x = cislo(s); return Number.isInteger(x) && x > 0 ? x : NaN; };
    if (d.test === 't2') {
      const a = cele(d.n1), b = cele(d.n2);
      if (!d.n1.trim() && !d.n2.trim()) return { error: 'Zadejte počty lidí v obou skupinách.', pole: 'n1' };
      if (!(a >= 2)) return { error: 'Doplňte počet lidí v první skupině (aspoň 2).', pole: 'n1' };
      if (!(b >= 2)) return { error: 'Doplňte počet lidí ve druhé skupině (aspoň 2).', pole: 'n2' };
      return { n: a, n2: b, nejmensi: Math.min(a, b), celkem: a + b, popis: a === b ? `Při ${lidiSesti(a)} v každé skupině` : `Při ${lidiSesti(a)} v jedné a ${b} v druhé skupině` };
    }
    const n = cele(d.n);
    if (!d.n.trim()) return { error: d.test === 'anova' ? 'Zadejte počet lidí v nejmenší skupině.' : 'Zadejte počet participantů.', pole: 'n' };
    if (!Number.isFinite(n)) return { error: 'Počet lidí zadejte jako celé číslo.', pole: 'n' };
    if (d.test === 'anova') { const k = cislo(d.k); return { n, nejmensi: n, celkem: n * k, popis: `Při ${lidiSesti(n)} v každé ${N.zeSkupin(k)}` }; }
    return { n, nejmensi: n, celkem: n, popis: `Při N = ${n}` };
  }
  const lidiSesti = (n) => `${n} ${n === 1 ? 'člověku' : 'lidech'}`;

  /** Pole, kterého se týká hlášení z power.js. */
  const poleChyby = (text) => [[/Požadovaná síla/, 'power'], [/Hladina α/, 'alpha'], [/skupin k/, 'k'], [/testovaných/, 'u'], [/dalších/, 'ost'],
    [/volnosti/, 'df'], [/Podíl/, 'men']].reduce((a, [re, pole]) => a || (re.test(text) ? pole : ''), '') || 'es';

  /** Celý výpočet podle stavu: první režim { n, nTotal, power, … }, režim 'n' { es, celkem, … }, jinak { error, pole }. */
  function vypocet(d) {
    const q = dotaz(d);
    if (d.rezim === 'n') {
      const m = danyPocet(d);
      const chyba = Power.validate({ ...q, es: 0.1 }, true);
      if (chyba) return { rezim: 'n', error: chyba, pole: poleChyby(chyba) };
      if (m.error) return { rezim: 'n', ...m };
      const presne = Power.minEffect({ ...q, n: m.n, n2: m.n2 });
      if (!Number.isFinite(presne)) return { rezim: 'n', error: 'S tak malým počtem lidí nezachytí test ani velmi velký efekt.', pole: 'n' };
      const des = d.test === 'f2' ? 1000 : 100;                    // nahoru, aby zobrazený efekt měl opravdu požadovanou sílu
      return { rezim: 'n', ...m, es: Math.ceil(presne * des - 1e-6) / des, q };
    }
    if (!cistyEs(d.es)) return { rezim: '', error: 'Zadejte velikost efektu, kterou očekáváte.', pole: 'es', prazdne: true };
    if (!Number.isFinite(q.es)) return { rezim: '', error: 'Velikost efektu musí být jedno číslo.', pole: 'es' };
    const r = potreba(d, q.es);
    if (r.error) return { rezim: '', error: r.error, pole: poleChyby(r.error) };
    const drop = rezerva(d) || 0;
    return { rezim: '', ...r, q, drop, oslovit: Math.ceil((100 * r.nTotal) / (100 - drop) - 1e-9) };
  }

  /** Dolní mez 60% intervalu spolehlivosti kolem výsledku jedné studie s n lidmi (Perugini et al., 2014, podle Lakense, 2022).
      r Fisherovou transformací, d (dvě stejně velké skupiny) přes necentrální t. Zaokrouhleno na dvě místa, NaN bez vstupu. */
  function opatrnyOdhad(jakyTest, es, n) {
    const x = Math.abs(es);
    if (!(x > 0) || !(n >= 6)) return NaN;
    let dolni = NaN;
    if (jakyTest === 'r' && x < 1) dolni = Math.tanh(Math.atanh(x) - Power.dist.qnorm(0.8) / Math.sqrt(n - 3));
    else if (jakyTest === 't2') {
      const s = Math.sqrt(4 / n), t = x / s;
      let a = -5, b = t + 5;
      for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (Power.dist.pt(t, n - 2, m, true) > 0.8) a = m; else b = m; }
      dolni = ((a + b) / 2) * s;
    }
    return Math.round(dolni * 100) / 100;
  }

  // ---------- umístění mezi publikovanými efekty ----------
  function percentil(rada, x) { let p = 0; ROZDELENI[rada].forEach((mez, i) => { if (x >= mez - 1e-9) p = PERCENTILY[i]; }); return p; }
  const zD = (d) => d / Math.sqrt(d * d + 4), zR = (r) => (2 * r) / Math.sqrt(1 - r * r);
  const POVAHA = { r: 'r', beta: 'β', d: 'd', dz: 'dz', f: 'f', f2: 'f²', w: 'w', phi: 'φ' };

  /** Kde hodnota leží mezi publikovanými efekty.
      typ: r, beta, d, dz, f, f2, w, phi; dalsi: { k, u, ost, df } = počet skupin, testovaných a dalších prediktorů a stupně volnosti, když se znají.
      Vrátí { veta, velky, osa: 'r' | 'd' | null, x } nebo null. velky = práh pro kontrolu: r, β, φ a w při df = 1 0,30; d a dz 0,50; f 0,25;
      f² 0,099 při jediném prediktoru (stejně velké efekty po převodu); u w s df > 1 a f² s více prediktory se velikost nehodnotí. */
  function umisteni(typ, hodnotaEf, dalsi = {}) {
    const x = Math.abs(hodnotaEf);
    if (!POVAHA[typ] || !Number.isFinite(x) || x === 0) return null;
    const jak = `${POVAHA[typ]} = ${typ === 'f2' ? fmtEs('f2', x) : fmt(x)}`;
    const vetaR = (uvod, r) => {
      const a = percentil('gs', r), b = percentil('lor', r);
      return a || b ? `${uvod} je větší než asi ${a}\u00a0% průměrných korelací z metaanalýz v psychologii individuálních rozdílů ${GS} ` +
        `a než asi ${b}\u00a0% korelací z jednotlivých studií v sociální psychologii ${LA}.` : `${uvod} patří mezi nejmenších 5 % korelací z metaanalýz ${GS} i z jednotlivých studií ${LA}.`;
    };
    const vetaD = (uvod, d) => {
      const p = percentil('lod', d);
      return `${uvod} ${p ? `je větší než asi ${p}\u00a0% rozdílů ze studií` : 'patří mezi nejmenších 5 % rozdílů ze studií'} v sociální psychologii ${LA} ` +
        `a odpovídá r = ${fmt(zD(d))}. V předregistrovaných studiích, které srovnávaly skupiny, byl medián r = 0,12, tedy asi d = 0,24 ${SCH}.`;
    };
    if (typ === 'r' || typ === 'beta') {
      if (typ === 'r' && x >= 1) return null;
      return { osa: 'r', x, velky: x >= 0.3 - 1e-9, veta: vetaR(jak, x) + (typ === 'beta' ? ' V modelu s více prediktory není β totéž co korelace, srovnání je proto jen orientační.' : '') };
    }
    if (typ === 'd') return { osa: 'd', x, velky: x >= 0.5 - 1e-9, veta: vetaD(jak, x) };
    if (typ === 'f') {
      const velky = x >= 0.25 - 1e-9, k = Number(dalsi.k);
      if (k === 2) return { osa: 'd', x: 2 * x, velky, veta: `Pro dvě skupiny platí d = 2f, tedy d = ${fmt(2 * x)}. ${vetaD('Takový rozdíl', 2 * x)}` };
      if (!(k > 2)) return { osa: null, x, velky, veta: '' };
      const fMax = k % 2 ? Math.sqrt(k * k - 1) / (2 * k) : 0.5;   // f při rozdílu krajních průměrů d = 1: ostatní skupiny u krajů
      return { osa: null, x, velky, veta: `${jak} znamená při ${k} stejně velkých skupinách rozdíl mezi nejnižším a nejvyšším průměrem ` +
        `d = ${fmt(x / fMax)} až ${fmt(x * Math.sqrt(2 * k))} podle toho, kde leží ostatní skupiny.` };
    }
    if (typ === 'f2') {
      const u = Number(dalsi.u), ost = Number(dalsi.ost) || 0, r2 = x / (1 + x), r = Math.sqrt(r2);
      if (u === 1) return { osa: 'r', x: r, velky: x >= 0.099 - 1e-9, veta: `${jak} odpovídá u jediného testovaného prediktoru ${ost ? 'parciální korelaci' : 'korelaci'} r = ${fmt(r)}. ` + vetaR('Taková korelace', r) };
      return { osa: null, x, velky: false, veta: !(u > 1) ? '' : ost ? `${jak} znamená, že testované prediktory vysvětlí ${fmt(100 * r2, 0)} % rozptylu, který nevysvětlily ostatní prediktory.` :
        `${jak} znamená, že prediktory dohromady vysvětlují ${fmt(100 * r2, 0)} % rozptylu.` };
    }
    if (typ === 'dz') return { osa: null, x, velky: x >= 0.5 - 1e-9, veta: `Když mají obě měření stejný rozptyl, odpovídá ${jak} rozdílu d = ${fmt(x)} při korelaci měření 0,50 ` +
      `a d = ${fmt(x * Math.sqrt(0.6))} při korelaci 0,70. U opakovaných měření bývají standardizované efekty větší než při srovnání různých lidí ${SCH}.` };
    if (typ === 'phi' || Number(dalsi.df) === 1) {
      return { osa: 'r', x, velky: x >= 0.3 - 1e-9, veta: `${typ === 'w' ? 'Ve čtyřpolní tabulce je w totéž co korelace φ.' : 'Koeficient φ je korelace dvou dvouhodnotových proměnných.'} ${vetaR('Taková korelace', x)}` };
    }
    return { osa: null, x, velky: false, veta: 'Ve čtyřpolní tabulce je w totéž co koeficient φ, tedy korelace dvou dvouhodnotových proměnných.' };
  }

  // ---------- čtení listu a pomůcky pro kontrolu ----------
  /** Přečte velikost efektu zapsanou v textu: „r = 0,20“, „d=.5“, „střední (d = 0,50)“, „d = 0,30, zachytí d ≥ 0,91“.
      Vrátí { typ, hodnota, zachyti } nebo null. hodnota = očekávaný efekt, zachyti = jak velký efekt vzorek zachytí, nebo false;
      když je v textu jen „zachytí“, je hodnota totéž číslo a jen: true. Jiné míry (g, η², R², OR, ρ, rs) nečte. */
  function zListu(text) {
    const t = String(text || '');
    const re = /(^|[^\p{L}\d²])(dz|[dD]|[rR]|[fF](?:²|\^?2)|[fF]|w|φ|β|[bB]eta)\s*(=|≥|≤|>|<|≈|~|je|:)?\s*([-−]?(?:\d+[.,]\d+|[.,]\d+|\d+))(?![\d,.]*\d)/gu;
    let ceka = null, zachyti = null, konec = 0;
    for (const m of t.matchAll(re)) {
      if (!m[3] && !/[.,]/.test(m[4])) continue;                    // „r 30“ bez rovnítka efekt není
      const x = parseFloat(m[4].replace('−', '-').replace(',', '.'));
      const s = m[2], typ = /^f./i.test(s) ? 'f2' : s === 'β' || /^beta$/i.test(s) ? 'beta' : s === 'φ' ? 'phi' : s.toLowerCase();
      if (s === 'F' && Math.abs(x) > 1) continue;                   // F statistika
      if (['r', 'phi'].includes(typ) && Math.abs(x) >= 1) continue;
      const jeZachyti = m[3] === '≥' || /zachyt/i.test(t.slice(konec, m.index));
      konec = m.index + m[0].length;
      if (jeZachyti) zachyti = zachyti || { typ, hodnota: x }; else ceka = ceka || { typ, hodnota: x };
    }
    if (!ceka) return zachyti && { ...zachyti, zachyti: Math.abs(zachyti.hodnota), jen: true };
    return { ...ceka, zachyti: !!zachyti && zachyti.typ === ceka.typ && Math.abs(zachyti.hodnota) };
  }
  const TEST_TYPU = { r: 'r', d: 't2', dz: 't1', f: 'anova', f2: 'f2', w: 'chisq', phi: 'chisq' };
  /** Celkový potřebný počet pro velikost efektu; bez dalsi platí α = 0,05, oboustranný test, síla 0,80 a stejně velké skupiny.
      f potřebuje dalsi.k, f2 dalsi.u; β a neúplné zadání vrátí null. */
  function potrebneN(typ, hodnotaEf, dalsi = {}) {
    if (!TEST_TYPU[typ] || (typ === 'f' && !dalsi.k) || (typ === 'f2' && !dalsi.u)) return null;
    const t = (x, jinak) => (x === undefined || x === null ? jinak : String(x));
    const r = potreba({ ...VYCHOZI, test: TEST_TYPU[typ], alpha: t(dalsi.alpha, '0,05'), power: t(dalsi.power, '0,80'), sided: dalsi.sided || 'two',
      k: t(dalsi.k, '3'), u: t(dalsi.u, '1'), ost: t(dalsi.ost, '0'), df: t(dalsi.df, '1'), men: t(dalsi.men, '50') }, Math.abs(hodnotaEf));
    return r.error ? null : r.nTotal;
  }
  /** Kalkulačka verze v: { d: normalizovaný stav, r: výsledek nebo null } nebo null, když je prázdná. */
  function stav(v) {
    const p = CL.stav[v].p;
    if (!p || !window.Power) return null;
    const d = normalizuj(p), r = vypocet(d);
    return { d, r: r.error ? null : r };
  }
  /** Efekt, se kterým list počítá. Přednost má pole „velikost efektu“; z = 'p' (kalkulačka), 'sp' (simulace) nebo 'list' říká,
      odkud hodnota je. Vrátí { typ, hodnota, z, zachyti, jak: „r = 0,20“, k, u, ost, df } nebo null; hodnota a zachyti jako u zListu. */
  function efekt(v) {
    const e = vstupPodle(v, 'velikost efektu'), text = hodnota(v, e), s = stav(v);
    const zadani = s && s.r ? { k: cislo(s.d.k), u: cislo(s.d.u), ost: cislo(s.d.ost) || 0, df: cislo(s.d.df) } : {};
    const zKalkulacky = s && s.r && !s.d.rezim ? { typ: MIRY[s.d.test].typ, hodnota: cislo(s.d.es), z: 'p', zachyti: false, jak: `${symbol(s.d.test)} = ${cistyEs(s.d.es)}`, ...zadani } : null;
    if (!text) return zKalkulacky;
    const z = zListu(text);
    if (!z) return null;
    const sedi = !!s && !!s.r && !jinyEfekt(v, s);
    if (zKalkulacky && sedi) return zKalkulacky;
    z.jak = `${POVAHA[z.typ]} ${z.jen ? '≥' : '='} ${fmtEs(z.typ, z.hodnota)}`;
    const sp = CL.stav[v].sp, celkovy = sp && sp.v ? Number(sp.v.celkovy) : NaN;
    if (z.typ === 'beta' && Math.abs(z.hodnota - celkovy) < 0.0051) return { ...z, z: 'sp' };
    return { ...z, z: 'list', ...(sedi ? zadani : {}) };           // daný počet lidí: k efektu z listu patří zadání kalkulačky
  }
  /** Text zdroje pro list a přílohu: „metaanalýza: Novák (2020)“. Vlastní odhad bez důvodu se nezapisuje. */
  function textZdroje(d) {
    const c = d.zdroj.trim(), t = d.zt && TYPY_ZDROJE[d.zt].nazev;
    if (d.zt === 'odhad' && !c) return '';
    return [t, c].filter(Boolean).join(': ');
  }

  /** Zapíše výsledek nástroje do listu: počet, velikost efektu, zdroj odhadu a políčko u „Proč tolik“. Když je v listu jiný počet, zeptá se.
      co = { n, efekt, popis: výsledek do dotazu, zdroj, mujZdroj: otisk dřív zapsaného zdroje, policko, mojePolicko: popisek políčka, které
      nástroj zaškrtl dřív }; n a zdroj undefined = v listu zůstane, co tam je. ulozNastroj({ zl, zp }) uloží v téže změně data nástroje:
      otisk zapsaného zdroje a popisek zaškrtnutého políčka. Vrátí null (nezapsáno), nebo funkci pro „Vrátit zpět“. */
  async function zapisDoListu(v, co, ulozNastroj) {
    const poleN = vstupPodle(v, 'počet n ='), poleEf = vstupPodle(v, 'velikost efektu'), poleZ = pole(v, 'zdroj-efektu');
    const stareN = hodnota(v, poleN), stareEf = hodnota(v, poleEf);
    const m = stareN.replace(/(\d)[\s\u00a0.](?=\d{3}\b)/g, '$1').match(/\d+/);
    const jine = co.n !== undefined && !!stareN && !(m && Number(m[0]) === co.n), list = CL.stav[v];
    if (jine && !await CL.potvrd({ nadpis: 'Nahradit počet v listu?', ano: `Zapsat ${co.n}`, ne: 'Nechat list, jak je',
      text: `V listu je plánovaný počet ${stareN}${stareEf && stareEf !== co.efekt ? ` a velikost efektu ${stareEf}` : ''}. ` +
        `Výsledek tohoto výpočtu je ${co.n}${co.popis || ` pro ${co.efekt}`}.` })) return null;
    if (CL.stav[v] !== list) return null;                          // než člověk odpověděl, otevřel se na stránce jiný list
    return CL.najednou(v, () => {
      const napis = (e, text) => { if (e && text !== undefined && (CL.stav[v].t[e.id] || '') !== text) CL.nastavText(v, e.id, text); };
      const zaskrtni = (text, ano) => {
        const e = text && policko(v, text), zmena = !!e && CL.stav[v].c.has(e.id) !== ano;
        if (zmena) CL.nastavCheck(v, e.id, ano);
        return zmena;
      };
      if (jine || !stareN) napis(poleN, co.n === undefined ? undefined : String(co.n));
      napis(poleEf, co.efekt);
      const zdrojTed = hodnota(v, poleZ);                          // vlastní text se nepřepisuje, dřív zapsaný zdroj ano (i na prázdno)
      if (!zdrojTed || (co.mujZdroj && otisk(zdrojTed) === co.mujZdroj)) napis(poleZ, co.zdroj);
      if (co.mojePolicko !== co.policko) zaskrtni(co.mojePolicko, false);      // důvod z minulého vložení už neplatí
      const nove = zaskrtni(co.policko, true);
      ulozNastroj({ zl: co.zdroj && hodnota(v, poleZ) === co.zdroj ? otisk(co.zdroj) : co.mujZdroj, zp: nove || co.mojePolicko === co.policko ? co.policko : '' });
    });
  }

  // ---------- co o testu říká oddíl Design ----------
  const SLOVEM = [[/^dv(a|ě|ou)$/, 2], [/^tři$/, 3], [/^čtyři$/, 4], [/^pět$/, 5], [/^šest$/, 6]];
  /** „2 × 2“ jsou čtyři podmínky, „3 (2 + kontrolní)“ i „tři“ tři. */
  function pocetPodminek(text) {
    const t = String(text).toLowerCase(), s = t.match(/\d+(?:\s*[×x*]\s*\d+)+/);
    if (s) return s[0].split(/[×x*]/).reduce((a, x) => a * Number(x), 1);
    const m = t.match(/\d+/), slovo = SLOVEM.find(([re]) => t.split(/[^\p{L}]+/u).some((x) => re.test(x)));
    return m ? Number(m[0]) : slovo ? slovo[1] : NaN;
  }
  function zDesignu(v) {
    const zaskrtnuto = (text) => { const e = policko(v, text); return !!e && CL.stav[v].c.has(e.id); };
    const k = pocetPodminek(hodnota(v, pole(v, 'exp-pocet')));
    if (ma(v, 'exp-uvnitr')) return { test: 't1', proc: `jeden člověk projde všemi podmínkami${k > 2 ? ', výpočet platí pro srovnání dvou z nich' : ''}` };
    // dvě skupiny měřené před a po: srovnává se změna, ne samotné měření
    if (ma(v, 'exp-smisene') || (ma(v, 'pred-po') && (ma(v, 'kontrolni') || (ma(v, 'exp-mezi') && !(k > 2))))) return { test: 't2', proc: 'srovnáváte změnu mezi dvěma skupinami' };
    if (ma(v, 'exp-mezi')) return k > 2 ? { test: 'anova', k: String(k), proc: `v každé podmínce jsou jiní lidé a ${k < 5 ? 'podmínky jsou' : 'podmínek je'} ${k}` } :
      { test: 't2', proc: 'v každé podmínce jsou jiní lidé' };
    if (ma(v, 'pred-po')) return { test: 't1', proc: 'měříte tytéž lidi před a po' };
    if (ma(v, 'kontrolni') || zaskrtnuto('přiřazuji náhodně') || zaskrtnuto('srovnávám existující skupiny') || ['mbq2m', 'qze4h'].some((id) => CL.stav[v].c.has(id))) return { test: 't2', proc: 'srovnáváte skupiny' };
    if (ma(v, 'design-intervence')) return { test: 't1', proc: 'měříte tytéž lidi před programem a po něm' };
    if (zaskrtnuto('nesrovnávám skupiny') || zaskrtnuto('souvislost / predikce')) return { test: 'r', proc: 'nesrovnáváte skupiny' };
    return null;
  }

  // ---------- jezdec na mapě (otazky.js) ----------
  const ROZSAHY = { r: [0.05, 0.6, 0.01], t2: [0.1, 1.2, 0.05], t1: [0.1, 1.2, 0.05], anova: [0.05, 0.6, 0.01], f2: [0.02, 0.5, 0.01], chisq: [0.05, 0.6, 0.01] };
  /** Zadání pro jezdec: test podle toho, co je v kalkulačce a v listu, u prázdného podle designu. */
  function zadaniMapy(v) {
    const p = CL.stav[v].p, navrh = zDesignu(v), text = hodnota(v, vstupPodle(v, 'velikost efektu')), ef = efekt(v), d = normalizuj(p, navrh || { test: 'r' });
    if (ef && TEST_TYPU[ef.typ] && MIRY[d.test].typ !== ef.typ) d.test = TEST_TYPU[ef.typ];
    return { d, navrh, text, ef };
  }
  /** { test, typ, symbol, rozsah, x efekt nebo null, jinak: list počítá způsobem, který na jezdec nejde, navrh: design mluví pro jinou míru }. */
  function proMapu(v) {
    const { d, navrh, text, ef } = zadaniMapy(v), typ = MIRY[d.test].typ, r = ROZSAHY[d.test];
    const x = ef ? Math.abs(ef.hodnota) : null, mimo = x !== null && (x < r[0] - 1e-9 || x > r[1] + 1e-9);
    const jinak = d.rezim === 'n' || mimo || (!!text && (!ef || ef.typ !== typ || !!ef.zachyti || !/^[^\d]*[\d.,]+\s*$/.test(text)));
    return { test: d.test, typ, symbol: symbol(d.test), rozsah: r, x, jinak, rezim: d.rezim, navrh: navrh && navrh.test !== d.test ? { ...navrh, symbol: symbol(navrh.test) } : null };
  }
  function vypocetMapy(v, x) {
    const { d } = zadaniMapy(v);
    d.rezim = ''; d.es = fmtEs(d.test, x);
    const r = vypocet(d);
    return { d, n: r.error ? null : r.oslovit, r };
  }
  /** Efekt z jezdce: do kalkulačky, do pole s velikostí efektu a do počtu, když ho nikdo nenapsal ručně. */
  function zapisMapu(v, x) {
    const { d, r } = vypocetMapy(v, x), pred = (CL.stav[v].p || {}).vysledek, poleN = vstupPodle(v, 'počet n ='), stareN = hodnota(v, poleN);
    if (r.error) return;
    d.opatrny = false; d.es0 = ''; d.prev = '';
    CL.najednou(v, () => {
      const proc = policko(v, 'výpočet síly testu'), jine = proc && CL.D.listy[v].oddily.flatMap((o) => o.bloky).find((b) => b.prvky && b.prvky.some((y) => y.id === proc.id)).prvky.some((y) => CL.stav[v].c.has(y.id));
      if (proc && !jine) { CL.nastavCheck(v, proc.id, true); d.zp = 'výpočet síly testu'; }
      const o = {};
      for (const k of Object.keys(VYCHOZI)) if (VZDY.includes(k) || test(d).needs.includes(k) || d[k] !== VYCHOZI[k]) o[k] = d[k];
      o.vysledek = { n: r.n, nTotal: r.nTotal, achieved: Math.round(r.power * 1e4) / 1e4, oslovit: r.oslovit };
      CL.nastavData(v, 'p', o);
      CL.nastavText(v, vstupPodle(v, 'velikost efektu').id, `${symbol(d.test)} = ${fmtEs(d.test, x)}`);
      if (!stareN || (pred && stareN === String(pred.oslovit))) CL.nastavText(v, poleN.id, String(r.oslovit));
    });
  }
  /** Přepne jezdec na míru, která patří k označenému designu; efekt je potřeba vybrat znovu. */
  function prepniMapu(v) {
    const navrh = zDesignu(v), pred = (CL.stav[v].p || {}).vysledek, poleN = vstupPodle(v, 'počet n =');
    if (!navrh) return;
    CL.najednou(v, () => {
      if (pred && hodnota(v, poleN) === String(pred.oslovit)) CL.nastavText(v, poleN.id, '');
      CL.nastavText(v, vstupPodle(v, 'velikost efektu').id, '');
      CL.nastavData(v, 'p', null);
    });
  }
  /** Jedna krátká věta o tom, kde efekt leží mezi publikovanými: { t, velky }. */
  function kratkeUmisteni(typ, x, d) {
    const u = umisteni(typ, x, { k: cislo(d.k), u: cislo(d.u), ost: cislo(d.ost), df: cislo(d.df) });
    if (!u) return { t: '', velky: false };
    const p = u.osa ? percentil(u.osa === 'r' ? 'gs' : 'lod', u.x) : 0, z = u.osa === 'r' ? 'korelací v metaanalýzách o individuálních rozdílech (Gignac a Szodorai, 2016)' : 'rozdílů ze studií v sociální psychologii (Lovakov a Agadullina, 2021)';
    return { t: !u.osa ? '' : p ? `větší než asi ${p}\u00a0% ${z}` : `mezi nejmenšími 5\u00a0% ${z}`, velky: u.velky };
  }

  // ---------- přepočet z jiné hodnoty ----------
  // pole: [klíč, popisek]; fn vrátí velikost efektu; presne = false u převodů, které jsou jen přibližné
  const na2 = (x) => x * x;
  const eta = (x) => (x > 0 && x < 1 ? x / (1 - x) : NaN);
  const PREVODY = [
    { id: 'm2', test: 't2', t: 'průměry a směrodatné odchylky skupin', pole: [['m1', 'Průměr 1'], ['s1', 'SD 1'], ['m2', 'Průměr 2'], ['s2', 'SD 2']],
      fn: (a) => (a.s1 > 0 && a.s2 > 0 ? (a.m1 - a.m2) / Math.sqrt((na2(a.s1) + na2(a.s2)) / 2) : NaN), pozn: 'd = rozdíl průměrů / √((SD1² + SD2²) / 2). Platí pro stejně velké skupiny.' },
    { id: 't2', test: 't2', t: 't a počty ve skupinách', pole: [['t', 't'], ['n1', 'n 1'], ['n2', 'n 2']],
      fn: (a) => (a.n1 > 1 && a.n2 > 1 ? a.t * Math.sqrt(1 / a.n1 + 1 / a.n2) : NaN), pozn: 'd = t · √(1/n1 + 1/n2)' },
    { id: 'e2', test: 't2', t: 'η² (dvě skupiny)', pole: [['e', 'η²']], presne: false, fn: (a) => 2 * Math.sqrt(eta(a.e)), pozn: 'd = 2 · √(η² / (1 − η²)), pro dvě stejně velké skupiny' },
    { id: 'rd', test: 't2', t: 'korelace r', pole: [['r', 'r']], presne: false, fn: (a) => (Math.abs(a.r) < 1 ? zR(a.r) : NaN), pozn: 'd = 2r / √(1 − r²), pro dvě stejně velké skupiny' },
    { id: 'or', test: 't2', t: 'poměr šancí (OR)', pole: [['or', 'OR']], presne: false, fn: (a) => (a.or > 0 ? Math.log(a.or) * Math.sqrt(3) / Math.PI : NaN), pozn: 'd = ln(OR) · √3 / π (Chinn, 2000)' },
    { id: 'md', test: 't1', t: 'průměr a směrodatná odchylka rozdílů', pole: [['m', 'Průměr rozdílů'], ['s', 'SD rozdílů']], fn: (a) => (a.s > 0 ? a.m / a.s : NaN), pozn: 'dz = průměr rozdílů / SD rozdílů' },
    { id: 'm1', test: 't1', t: 'průměry, SD a korelace obou měření', pole: [['m1', 'Průměr 1'], ['s1', 'SD 1'], ['m2', 'Průměr 2'], ['s2', 'SD 2'], ['r', 'Korelace měření']],
      fn: (a) => (a.s1 > 0 && a.s2 > 0 && Math.abs(a.r) < 1 ? (a.m1 - a.m2) / Math.sqrt(na2(a.s1) + na2(a.s2) - 2 * a.r * a.s1 * a.s2) : NaN), pozn: 'dz = rozdíl průměrů / √(SD1² + SD2² − 2 · r · SD1 · SD2)' },
    { id: 't1', test: 't1', t: 't a počet lidí', pole: [['t', 't'], ['n', 'n']], fn: (a) => (a.n > 1 ? a.t / Math.sqrt(a.n) : NaN), pozn: 'dz = t / √n' },
    { id: 'dr', test: 't1', t: 'd a korelace obou měření', pole: [['d', 'd'], ['r', 'Korelace měření']], fn: (a) => (Math.abs(a.r) < 1 ? a.d / Math.sqrt(2 * (1 - a.r)) : NaN),
      pozn: 'dz = d / √(2 · (1 − r)). Platí, když mají obě měření stejný rozptyl.' },
    { id: 'tr', test: 'r', t: 't a počet lidí', pole: [['t', 't'], ['n', 'n']], fn: (a) => (a.n > 2 ? a.t / Math.sqrt(na2(a.t) + a.n - 2) : NaN), pozn: 'r = t / √(t² + n − 2)' },
    { id: 'r2', test: 'r', t: 'R² s jediným prediktorem', pole: [['r', 'R²']], fn: (a) => (a.r > 0 && a.r < 1 ? Math.sqrt(a.r) : NaN), pozn: 'r = √R²' },
    { id: 'd', test: 'r', t: 'd ze srovnání dvou skupin', pole: [['d', 'd']], presne: false, fn: (a) => zD(a.d), pozn: 'r = d / √(d² + 4), pro dvě stejně velké skupiny' },
    { id: 'R2', test: 'f2', t: 'R² celého modelu', pole: [['r', 'R²']], fn: (a) => eta(a.r), pozn: 'f² = R² / (1 − R²). Platí, když testujete všechny prediktory najednou.' },
    { id: 'dR', test: 'f2', t: 'R² bez testovaných prediktorů a s nimi', pole: [['a', 'R² bez nich'], ['b', 'R² s nimi']],
      fn: (a) => (a.a >= 0 && a.b > a.a && a.b < 1 ? (a.b - a.a) / (1 - a.b) : NaN), pozn: 'f² = (R² s nimi − R² bez nich) / (1 − R² s nimi)' },
    { id: 'pe', test: 'f2', t: 'parciální η²', pole: [['e', 'parciální η²']], fn: (a) => eta(a.e), pozn: 'f² = η² / (1 − η²)' },
    { id: 'rf', test: 'f2', t: 'korelace r s jediným prediktorem', pole: [['r', 'r']], fn: (a) => eta(na2(a.r)), pozn: 'f² = r² / (1 − r²)' },
    { id: 'e', test: 'anova', t: 'η² nebo parciální η²', pole: [['e', 'η²']], fn: (a) => Math.sqrt(eta(a.e)), pozn: 'f = √(η² / (1 − η²))' },
    { id: 'F', test: 'anova', t: 'F a stupně volnosti', pole: [['F', 'F'], ['a', 'df 1'], ['b', 'df 2']], fn: (a) => (a.F > 0 && a.a > 0 && a.b > 0 ? Math.sqrt((a.F * a.a) / a.b) : NaN), pozn: 'f = √(F · df1 / df2)' },
    { id: 'ch', test: 'chisq', t: 'χ² a počet lidí', pole: [['c', 'χ²'], ['n', 'n']], fn: (a) => (a.c > 0 && a.n > 0 ? Math.sqrt(a.c / a.n) : NaN), pozn: 'w = √(χ² / n)' },
    { id: 'V', test: 'chisq', t: 'Cramérovo V', pole: [['V', 'V'], ['m', 'Menší z počtu řádků a sloupců']], fn: (a) => (a.V > 0 && a.V <= 1 && a.m >= 2 ? a.V * Math.sqrt(a.m - 1) : NaN), pozn: 'w = V · √(menší počet − 1)' },
  ];

  /** Rezerva pro nový výpočet: kolik procent lidí podle oddílu Měření v čase nedokončí všechna měření; když to v listu není, 0. */
  function rezervaZListu(v) {
    const e = pole(v, 'cas-ubytek'), m = e && CL.viditelny(v, e) ? hodnota(v, e).match(/\d+(?:[.,]\d+)?/) : null;
    return m && rezerva({ drop: m[0] }) > 0 ? m[0] : VYCHOZI.drop;
  }

  // ---------- okno ----------
  function silaTestu(v) {
    if (!window.Power) { CL.zprava('Kalkulačka se nenačetla.', true); return; }
    const navrh = zDesignu(v), mel = !!CL.stav[v].p;
    const d = normalizuj(CL.stav[v].p, navrh), zCasu = rezervaZListu(v);
    if (!['es', 'n', 'n1', 'n2', 'drop'].some((k) => (CL.stav[v].p || {})[k])) d.drop = zCasu;        // zatím nevyplněná kalkulačka
    let smazano = false, vysl = { error: '' };

    /** Stav pro uložení: jen to, co není výchozí, a výsledek platného výpočtu. Prázdná kalkulačka se neukládá. */
    function kUlozeni() {
      const prazdne = !['es', 'zdroj', 'zt', 'ns', 'n', 'n1', 'n2'].some((k) => d[k].trim()) && !d.rezim && d.test === (navrh || VYCHOZI).test &&
        ['alpha', 'power', 'sided', 'men'].every((k) => d[k] === VYCHOZI[k]) && [VYCHOZI.drop, zCasu].includes(d.drop);
      if (prazdne) return null;
      const o = {};
      for (const k of Object.keys(VYCHOZI)) if (VZDY.includes(k) || (test(d).needs.includes(k)) || d[k] !== VYCHOZI[k]) o[k] = d[k];
      if (d.rezim) o.rezim = d.rezim;
      if (d.opatrny) o.opatrny = 1;
      if (!vysl.error && d.rezim) o.cit = { n: vysl.nejmensi, nTotal: vysl.celkem, es: vysl.es };
      else if (!vysl.error) o.vysledek = { n: vysl.n, nTotal: vysl.nTotal, achieved: Math.round(vysl.power * 1e4) / 1e4, oslovit: vysl.oslovit };
      return o;
    }
    const ulozHned = () => { if (!smazano) CL.nastavData(v, 'p', kUlozeni()); };
    const uloz = N.prubezne(ulozHned);

    const box = h('div', { class: 'sila' });
    const P = {};                                                  // klíč → { d: obal, el: ovládací prvek, l: popisek }
    function radek(kam, key, popisek, el) {
      const o = h('div', { class: 'sila-pole' }, kam);
      const l = h('label', { for: 'pw-' + key, text: popisek }, o);
      el.id = 'pw-' + key;
      o.appendChild(el);
      P[key] = { d: o, el, l };
      if (key in VYCHOZI) { el.value = d[key]; el.addEventListener('input', () => { d[key] = el.value; zmena(key); }); }
      return o;
    }
    const cisl = () => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off' });
    function vyber(moznosti) { const s = h('select'); for (const [val, t] of moznosti) h('option', { value: val, text: t }, s); return s; }

    // 1) co chci zjistit
    const rezimy = h('fieldset', { class: 'sila-rezim' }, box);
    h('legend', { text: 'Co chcete zjistit' }, rezimy);
    const karty = h('div', { class: 'karty dve' }, rezimy);
    for (const [val, t] of [['', 'Kolik participantů potřebuji?'], ['n', 'Počet lidí mám daný, jak velký efekt zachytím?']]) {
      const l = h('label', { class: 'karta-volba' }, karty);
      const r = h('input', { type: 'radio', name: 'pw-rezim', value: val }, l);
      h('span', { class: 'karta-text', text: t }, l);
      r.checked = d.rezim === val;
      r.addEventListener('change', () => { d.rezim = val; if (val === 'n') predvyplnPocet(); zmena('rezim'); });
    }

    // 2) test a jeho parametry
    const mTest = h('div', { class: 'mrizka-2' }, box);
    radek(mTest, 'test', 'Test', vyber(Power.tests.map((t) => [t.id, t.label]))).classList.add('siroke');
    radek(mTest, 'k', 'Počet skupin', cisl());
    radek(mTest, 'u', 'Počet testovaných prediktorů', cisl());
    radek(mTest, 'ost', 'Počet dalších prediktorů v modelu', cisl());
    radek(mTest, 'df', 'Stupně volnosti (df)', cisl());
    const kTestu = h('div', { class: 'sila-k-testu' }, box);

    // výsledek hned pod polem, do kterého člověk píše: vidí, jak se počet lidí mění s velikostí efektu, i nad klávesnicí telefonu
    const hned = h('p', { class: 'sila-hned', 'aria-hidden': 'true' });

    // 3a) očekávaný efekt a jeho místo mezi publikovanými efekty
    const blokEs = h('section', { class: 'sila-efekt' }, box);
    const levy = h('div', { class: 'sila-zadani' }, blokEs);
    radek(levy, 'es', 'Velikost efektu', cisl());
    P.es.el.setAttribute('aria-describedby', 'pw-es-popis pw-misto');
    const esPopis = h('p', { class: 'poznamka', id: 'pw-es-popis' }, levy);
    const prevTl = h('button', { type: 'button', class: 'male', 'aria-expanded': 'false', 'aria-controls': 'pw-prevod', text: 'Ve studii je jiná hodnota' }, levy);
    // 3b) daný počet lidí
    const blokN = h('section', { class: 'sila-efekt' }, box);
    const levyN = h('div', { class: 'sila-zadani' }, blokN);
    radek(levyN, 'n', 'Počet participantů celkem', cisl());
    radek(levyN, 'n1', 'Počet lidí v první skupině', cisl());
    radek(levyN, 'n2', 'Počet lidí ve druhé skupině', cisl());
    const misto = h('div', { class: 'sila-misto' });               // je vždy v tom bloku, který je vidět
    const prevod = h('div', { class: 'nastroj-karta', id: 'pw-prevod', role: 'group', 'aria-label': 'Přepočet z jiné hodnoty', hidden: true }, box);

    // 4) zdroj odhadu
    const blokZdroj = h('section', { class: 'sila-zdroj' }, box);
    const mZ = h('div', { class: 'mrizka-2' }, blokZdroj);
    radek(mZ, 'zt', 'Z čeho odhad efektu vychází', vyber([['', 'vyberte'], ...Object.entries(TYPY_ZDROJE).map(([k, x]) => [k, x.nazev])])).classList.add('siroke');
    radek(mZ, 'zdroj', 'Autoři a rok, nebo důvod', h('input', { type: 'text', autocomplete: 'off' })).classList.add('siroke');
    radek(mZ, 'ns', 'Počet lidí v té studii', cisl());
    const rada = h('p', { class: 'poznamka' }, blokZdroj);
    const opatrne = h('div', { class: 'sila-opatrne', hidden: true }, blokZdroj);

    // 5) nastavení výpočtu
    const nast = h('details', { class: 'caste sila-nastaveni' }, box);
    const nastSouhrn = h('summary', {}, nast);
    const mN = h('div', { class: 'mrizka-2' }, nast);
    radek(mN, 'alpha', 'Hladina významnosti α', cisl());
    radek(mN, 'power', 'Požadovaná síla', cisl());
    radek(mN, 'sided', 'Směr testu', vyber([['two', 'oboustranný'], ['one', 'jednostranný']]));
    radek(mN, 'drop', 'Rezerva na vyřazení (%)', cisl());
    radek(mN, 'men', 'Menší skupina tvoří (%)', cisl());
    h('p', { class: 'poznamka', text: 'Výpočet platí pro jeden test. Když kvůli více testům α zpřísníte, zadejte tady zpřísněnou hodnotu.' }, nast);

    // 6) výsledek a tabulka
    const vystup = h('div', { class: 'vysledek', role: 'status' }, box);
    const tabulka = h('div', { class: 'sila-tabulka' }, box);

    // 7) vysvětlení a tlačítka
    vysvetleni(box);
    const smazat = h('button', { type: 'button', class: 'odkazove sila-smazat', text: 'Smazat výpočet' }, box);
    const tl = h('div', { class: 'lista-akci' }, box);
    const vlozit = h('button', { type: 'button', class: 'hlavni', text: 'Vložit do listu' }, tl);
    h('button', { type: 'button', text: 'Hotovo' }, tl).addEventListener('click', () => N.zavri());

    /** Počet z listu do režimu „počet mám daný“, když tam ještě nic není. */
    function predvyplnPocet() {
      if (d.n.trim() || d.n1.trim() || d.n2.trim()) return;
      const m = hodnota(v, vstupPodle(v, 'počet n =')).replace(/(\d)[\s\u00a0.](?=\d{3}(?!\d))/g, '$1').match(/^\D*(\d+)\D*$/), n = m ? Number(m[1]) : NaN;
      if (!(n > 0)) return;
      const k = cislo(d.k);
      d.n = String(d.test === 'anova' && k > 1 ? Math.floor(n / k) : n);
      d.n1 = String(Math.ceil(n / 2));
      d.n2 = String(Math.floor(n / 2));
      for (const x of ['n', 'n1', 'n2']) P[x].el.value = d[x];
    }

    const vNastaveni = (k) => ['alpha', 'power', 'men'].includes(k);
    function nastavEs(text) { d.es = text; P.es.el.value = text; }
    function zmena(co) {
      if (co === 'es') { d.opatrny = false; d.es0 = ''; d.prev = ''; }
      if (co === 'test') { d.opatrny = false; d.es0 = ''; d.prev = ''; if (!prevod.hidden) vykresliPrevod(); }
      if (co === 'zt' && d.zt !== 'studie') { d.opatrny = false; d.es0 = ''; }
      if (co === 'ns' && d.opatrny) {                              // jiný počet lidí ve studii: opatrnější odhad se přepočítá
        const x = opatrnyOdhad(d.test, cislo(d.es0), cislo(d.ns));
        if (x > 0) nastavEs(fmt(x)); else { nastavEs(d.es0); d.opatrny = false; d.es0 = ''; }
      }
      prepocti();
      uloz();
    }

    function prepocti() {
      const t = test(d), danyN = d.rezim === 'n';
      vysl = vypocet(d);
      // co je vidět
      for (const k of ['k', 'u', 'df']) P[k].d.hidden = !t.needs.includes(k);
      P.ost.d.hidden = d.test !== 'f2';
      P.sided.d.hidden = !t.sidedAllowed;
      P.drop.d.hidden = danyN;
      P.men.d.hidden = danyN || d.test !== 't2';
      blokEs.hidden = blokZdroj.hidden = danyN;
      blokN.hidden = !danyN;
      if (danyN) prevod.hidden = true;
      prevTl.setAttribute('aria-expanded', String(!prevod.hidden));
      P.n.d.hidden = d.test === 't2';
      P.n1.d.hidden = P.n2.d.hidden = d.test !== 't2';
      P.n.l.textContent = d.test === 'anova' ? 'Počet lidí v nejmenší skupině' : 'Počet participantů celkem';
      P.es.l.textContent = `Velikost efektu, kterou očekáváte (${t.es})`;
      esPopis.textContent = `${t.es}: ${MIRY[d.test].popis}.${d.prev ? ` Přepočteno z hodnoty ${d.prev}.` : ''}`;
      for (const [k, x] of Object.entries(P)) x.el.removeAttribute('aria-invalid');
      if (vysl.error && !vysl.prazdne && P[vysl.pole] && P[vysl.pole].el.value.trim()) P[vysl.pole].el.setAttribute('aria-invalid', 'true');
      const spatnaRezerva = !danyN && Number.isNaN(rezerva(d));
      if (spatnaRezerva) { P.drop.el.setAttribute('aria-invalid', 'true'); nast.open = true; }
      const nej = (danyN ? '' : `, rezerva ${spatnaRezerva ? 'nejde přečíst' : `${carka(rezerva(d))} %`}`) + (!danyN && d.test === 't2' && podil(d) !== 0.5 ? `, menší skupina ${d.men} %` : '');
      nastSouhrn.textContent = `Nastavení: α = ${d.alpha}, síla ${d.power}${t.sidedAllowed ? `, ${d.sided === 'one' ? 'jednostranný' : 'oboustranný'} test` : ''}${nej}`;
      if (vNastaveni(vysl.pole)) nast.open = true;
      vykresliKTestu();
      vykresliMisto();
      vykresliZdroj();
      vykresliVysledek();
      vykresliTabulku();
      smazat.hidden = !kUlozeni();
    }

    function vykresliKTestu() {
      kTestu.innerHTML = '';
      if (navrh && navrh.test !== d.test) {
        const p = h('p', { class: 'sila-tip' }, kTestu);
        h('span', { text: `Podle oddílu Design: ${navrh.proc}. Tomu odpovídá ${Power.tests.find((x) => x.id === navrh.test).label}. ` }, p);
        h('button', { type: 'button', class: 'male', text: 'Vybrat tento test' }, p).addEventListener('click', () => {
          d.test = navrh.test; if (navrh.k) { d.k = navrh.k; P.k.el.value = d.k; }
          P.test.el.value = d.test; zmena('test'); P.test.el.focus();
        });
      } else if (navrh && !mel) h('p', { class: 'poznamka', text: `Test je vybraný podle oddílu Design: ${navrh.proc}.` }, kTestu);
      if (['t1', 'anova'].includes(d.test) || (ma(v, 'pred-po') && (ma(v, 'kontrolni') || ma(v, 'exp-mezi'))) || ma(v, 'exp-smisene')) {
        h('p', { class: 'poznamka', text: 'Interakce a ANOVA s opakovaným měřením kalkulačka nepočítá. Pro dvě skupiny měřené před a po' + (DagEditor.vstupZListu(v).nahodne ?
          ', do kterých zařazujete náhodně, použijte t-test pro dvě nezávislé skupiny a d z měření po zásahu. Pro ANCOVA tento počet stačí.' :
          ' použijte t-test pro dvě nezávislé skupiny a d spočítejte ze změn.') + ' Pro 2 × 2 podmínky s různými lidmi použijte program G*Power.' }, kTestu);
      }
    }

    function vykresliMisto() {
      const blok = d.rezim ? blokN : blokEs;
      if (misto.parentNode !== blok) blok.appendChild(misto);
      misto.innerHTML = '';
      const mira = MIRY[d.test];
      const dalsi = { k: cislo(d.k), u: cislo(d.u), ost: cislo(d.ost) || 0, df: cislo(d.df) };
      const x = d.rezim ? (vysl.error ? NaN : vysl.es) : Math.abs(cislo(d.es));
      const u = umisteni(mira.typ, x, dalsi);
      // prázdné pole: stupnice bez značky, aby bylo vidět, v jakých hodnotách se studie pohybují
      const { osa } = u || umisteni(mira.typ, 0.1, dalsi);
      if (osa) misto.appendChild(stupnice(osa, u ? u.x : NaN, mira.typ === osa ? (d.rezim ? 'zachytíte' : 'vaše hodnota') : `${d.rezim ? 'zachytíte' : 'po převodu'} ${osa} =`));
      const text = h('div', { id: 'pw-misto' }, misto);
      if (!u) return;
      const validace = ma2('validační studie') && u.osa === 'r';
      if (u.veta) h('p', { text: u.veta.replace(/ ([=≥≈]) /g, '\u00a0$1\u00a0') }, text);
      if (d.test === 't1' && ma(v, 'pred-po') && !ma(v, 'kontrolni') && !ma(v, 'exp-uvnitr')) {
        h('p', { text: 'Změna u jedné skupiny zahrnuje i vliv času a opakovaného vyplnění. Samotný účinek zásahu z ní nepoznáte.' }, text);
      }
      if (!d.rezim && validace) h('p', { text: 'Srovnání platí pro vztahy mezi různými konstrukty. Dvě škály, které měří totéž, spolu korelují silněji.' }, text);
      else if (!d.rezim && u.velky) {
        h('p', { class: 'sila-pozor', text: 'To je velký efekt. Může to být správně, například u silné manipulace nebo u škál s podobným obsahem.' +
          (!textZdroje(d) ? ' Níže napište, z čeho odhad vychází.' : '') }, text);
      }
      if (!d.rezim && u.osa) h('p', { class: 'poznamka', text: 'Srovnání jen ukazuje, kde hodnota leží. Očekávaný efekt zdůvodněte studiemi k vašemu tématu.' }, text);
    }
    const ma2 = (text) => { const e = policko(v, text); return !!e && CL.stav[v].c.has(e.id); };

    function vykresliZdroj() {
      const s = d.zt && TYPY_ZDROJE[d.zt], umi = ['r', 't2'].includes(d.test);
      P.zdroj.l.textContent = s ? s.pole : 'Autoři a rok, nebo důvod';
      P.ns.d.hidden = !(d.zt === 'studie' && umi);
      const zvetseny = d.opatrny ? cislo(d.es0) : Math.abs(cislo(d.es)), n = cislo(d.ns);
      const dolni = d.zt === 'studie' && umi ? opatrnyOdhad(d.test, zvetseny, n) : NaN;
      rada.textContent = !s ? '' : d.zt === 'studie' && umi ? (n > 0 ? '' : 'Zadejte, kolik lidí ve studii bylo. Kalkulačka spočítá opatrnější odhad.') : s.rada;
      rada.hidden = !rada.textContent;
      // tlačítko v této části může mít fokus: po překreslení se vrátí na nové
      const melFokus = opatrne.contains(document.activeElement);
      opatrne.innerHTML = '';
      opatrne.hidden = !(d.zt === 'studie' && umi && n > 0 && zvetseny > 0);
      if (opatrne.hidden) return;
      const sym = symbol(d.test);
      if (d.opatrny) {
        h('p', { text: `Počítáte s opatrnějším odhadem ${sym} = ${d.es}. Ve studii vyšlo ${sym} = ${cistyEs(d.es0)} (${lidi(n)}).` }, opatrne);
        h('button', { type: 'button', class: 'male', text: `Vrátit ${cistyEs(d.es0)}` }, opatrne).addEventListener('click', () => {
          nastavEs(d.es0); d.opatrny = false; d.es0 = ''; prepocti(); uloz();
        });
      } else if (!(dolni > 0)) h('p', { text: 'Ve studii je tak málo lidí, že z ní odhad pro výpočet udělat nejde.' }, opatrne);
      else {
        const p = potreba(d, dolni);
        h('p', { text: `Opatrnější odhad z této studie: ${sym} = ${fmt(dolni)}, potřebné N = ${p.error ? '–' : p.nTotal}. Je to dolní mez 60% intervalu spolehlivosti kolem ` +
          'výsledku studie. Počítá s tím, že odhad z malého vzorku je nepřesný, publikační zkreslení neopraví (Lakens, 2022).' }, opatrne);
        h('button', { type: 'button', class: 'male', text: 'Počítat s opatrnějším odhadem' }, opatrne).addEventListener('click', () => {
          d.es0 = cistyEs(d.es); d.opatrny = true; nastavEs(fmt(dolni)); prepocti(); uloz();
        });
      }
      if (melFokus) { const b = opatrne.querySelector('button'); (b || P.ns.el).focus({ preventScroll: true }); }
    }

    function vykresliVysledek() {
      vystup.innerHTML = '';
      vystup.classList.toggle('prazdny', !!vysl.error);
      (d.rezim ? P.n2 : P.es).d.after(hned);
      hned.textContent = vysl.error ? '' : d.rezim ? `Zachytí ${symbol(d.test)}\u00a0≥\u00a0${fmtEs(d.test, vysl.es)}` :
        `Potřebné N\u00a0=\u00a0${vysl.nTotal}${vysl.drop ? `, s\u00a0rezervou\u00a0${vysl.oslovit}` : ''}`;
      if (vysl.error) { vystup.textContent = vysl.error; return; }
      const sym = symbol(d.test), a = `α = ${d.alpha}${test(d).sidedAllowed ? `, ${d.sided === 'one' ? 'jednostranný' : 'oboustranný'} test` : ''}`;
      if (d.rezim) {
        h('div', { class: 'velke', text: `${sym} ≥ ${fmtEs(d.test, vysl.es)}` }, vystup);
        h('p', { text: `${vysl.popis} a síle ${d.power} zachytí test ${{ r: 'korelaci', t2: 'rozdíl', t1: 'rozdíl' }[d.test] || 'efekt'} ` +
          `${sym} = ${fmtEs(d.test, vysl.es)} a větší (${a}).` }, vystup);
        h('p', { text: 'Menší efekt může test snadno minout. Nevýznamný výsledek proto neinterpretujte jako důkaz, že vztah není, a uveďte velikost efektu s 95% CI.' }, vystup);
      } else {
        const skup = d.test === 't2' ? (vysl.n2 && vysl.n2 !== vysl.n ? ` (${vysl.n} a ${vysl.n2} ve skupinách)` : ` (${vysl.n} v každé skupině)`) :
          d.test === 'anova' ? ` (${vysl.n} v každé ${N.zeSkupin(cislo(d.k))})` : '';
        const velke = h('div', { class: 'velke', text: `N = ${vysl.nTotal}` }, vystup);
        if (skup) h('span', { class: 'sila-skupiny', text: skup }, velke);
        h('p', { text: `Tolik participantů musí zůstat v analýze. Síla testu je pak ${fmt(vysl.power)} (${a}).` }, vystup);
        if (vysl.drop) h('p', { text: `S rezervou ${carka(vysl.drop)} % na vyřazení${d.drop === zCasu ? ' (podle oddílu Měření v čase)' : ''} získejte ${lidi(vysl.oslovit)}. Tento počet se vloží do listu.` }, vystup);
        if (Number.isNaN(rezerva(d))) h('p', { class: 'chyba-text', text: 'Rezervu zadejte jako jedno číslo v procentech od 1 do 90, nebo 0. Výsledek s ní zatím nepočítá.' }, vystup);
      }
      if (ma(v, 'exp-celky')) h('p', { text: 'Do podmínek zařazujete celé třídy nebo skupiny. Potřebujete proto víc lidí, než výpočet ukazuje, viz „Celé třídy místo jednotlivců“ níže.' }, vystup);
    }

    /** První režim: potřebné N pro pět velikostí efektu a pro zadanou. Druhý režim: síla testu pro obvyklé velikosti efektu. */
    function vykresliTabulku() {
      tabulka.innerHTML = '';
      const sym = symbol(d.test), vase = Math.abs(cislo(d.es));
      const des = d.test === 'f2' ? 3 : 2, stejne = (x) => vase > 0 && x.toFixed(des) === vase.toFixed(des);
      const vlastni = vase > 0 && !(d.test === 'r' && vase >= 1);
      let hodnoty, sloupec, nadpis, spocti;
      if (d.rezim) {
        if (vysl.error) return;
        const popisy = d.test === 'r' ? { 0.1: '', 0.2: '', 0.3: '' } : d.test === 't2' ? { 0.15: 'čtvrtina publikovaných rozdílů je menší', 0.36: 'polovina je menší', 0.65: 'tři čtvrtiny jsou menší' } : {};
        hodnoty = Object.keys(popisy).map(Number);
        if (!hodnoty.length && !vlastni) return;
        nadpis = 'Jakou sílu má test s tímto počtem lidí';
        sloupec = 'Síla testu';
        spocti = (x) => { const s = Power.power({ ...vysl.q, es: x, n: vysl.n, n2: vysl.n2 }); return { podil: s, text: fmt(s), pozn: popisy[x] }; };
      } else {
        hodnoty = MIRY[d.test].tab;
        nadpis = 'Kolik lidí je potřeba pro jiné velikosti efektu';
        sloupec = 'Potřebné N';
        spocti = (x) => { const r = potreba(d, x); return r.error ? null : { podil: r.nTotal, text: r.nTotal.toLocaleString('cs') }; };
      }
      const radky = [...hodnoty, ...(vlastni && !hodnoty.some(stejne) ? [vase] : [])].sort((a, b) => a - b).map((x) => [x, spocti(x)]).filter(([, r]) => r);
      if (!radky.length) return;
      const max = d.rezim ? 1 : Math.max(...radky.map(([, r]) => r.podil));
      h('h3', { text: nadpis }, tabulka);
      const t = h('table', { class: 'tabulka sila-pruhy' }, tabulka);
      const hl = h('tr', {}, h('thead', {}, t));
      h('th', { scope: 'col', text: `Efekt ${sym}` }, hl);
      h('th', { scope: 'col', text: sloupec }, hl);
      const tb = h('tbody', {}, t);
      for (const [x, r] of radky) {
        const moje = stejne(x), tr = h('tr', { class: moje ? 'moje' : null }, tb);
        const th = h('th', { scope: 'row' }, tr);
        h('span', { text: fmtEs(d.test, x) }, th);
        if (moje) h('span', { class: 'sila-moje', text: d.rezim ? 'efekt, který čekáte' : 'vaše hodnota' }, th);
        else if (r.pozn) h('span', { class: 'sila-pozn', text: r.pozn }, th);
        const td = h('div', { class: 'sila-bunka' }, h('td', {}, tr)), pr = h('span', { class: 'sila-pruh' }, td);
        const sirka = h('i', { 'aria-hidden': 'true' }, pr);
        sirka.style.width = `${Math.max(1, (100 * r.podil) / max)}%`;
        h('span', { class: 'sila-cislo', text: r.text }, td);
      }
    }

    // přepočet z hodnoty, kterou studie uvádí
    let prevodVolba = '';
    const prevodHodnoty = {};
    function vykresliPrevod() {
      prevod.innerHTML = '';
      const moje = PREVODY.filter((x) => x.test === d.test);
      if (!moje.some((x) => x.id === prevodVolba)) prevodVolba = moje[0].id;
      const o = h('div', { class: 'sila-pole' }, prevod);
      h('label', { for: 'pw-pv', text: 'Co studie uvádí' }, o);
      const s = vyber(moje.map((x) => [x.id, x.t]));
      s.id = 'pw-pv';
      o.appendChild(s);
      s.value = prevodVolba;
      const m = h('div', { class: 'sila-prevod-pole' }, prevod);
      const vyst = h('p', { class: 'sila-prevod-vysledek', role: 'status' }, prevod), pozn = h('p', { class: 'poznamka' }, prevod);
      const tl2 = h('div', { class: 'dialog-tlacitka' }, prevod);
      const pouzit = h('button', { type: 'button', class: 'hlavni', text: 'Použít' }, tl2);
      h('button', { type: 'button', text: 'Zavřít přepočet' }, tl2).addEventListener('click', () => { prevod.hidden = true; prevTl.setAttribute('aria-expanded', 'false'); prevTl.focus(); });
      const p = () => moje.find((x) => x.id === prevodVolba);
      let vyslede = NaN;
      function spocti() {
        const x = p(), a = Object.fromEntries(x.pole.map(([k]) => [k, cislo(prevodHodnoty[k] || '')]));
        const vse = x.pole.every(([k]) => Number.isFinite(a[k]));
        vyslede = vse ? Math.abs(x.fn(a)) : NaN;
        const ok = vyslede > 0 && Number.isFinite(vyslede);
        vyst.textContent = ok ? `${symbol(d.test)} ${x.presne === false ? '≈' : '='} ${fmtEs(d.test, vyslede)}` : vse ? 'Z těchto hodnot přepočet udělat nejde, zkontrolujte je.' : 'Doplňte hodnoty ze studie.';
        pozn.textContent = (x.presne === false ? 'Přibližný přepočet: ' : 'Přepočet: ') + x.pozn;
        pouzit.disabled = !ok;
        pouzit.textContent = ok ? `Použít ${symbol(d.test)} = ${fmtEs(d.test, vyslede)}` : 'Použít';
      }
      function poleVolby() {
        m.innerHTML = '';
        for (const [k, t] of p().pole) {
          const w = h('div', { class: 'sila-pole' }, m);
          h('label', { for: 'pw-pv-' + k, text: t }, w);
          const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', id: 'pw-pv-' + k }, w);
          i.value = prevodHodnoty[k] || '';
          i.addEventListener('input', () => { prevodHodnoty[k] = i.value; spocti(); });
          i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !pouzit.disabled) { e.preventDefault(); pouzit.click(); } });
        }
        spocti();
      }
      s.addEventListener('change', () => { prevodVolba = s.value; poleVolby(); });
      pouzit.addEventListener('click', () => {
        const x = p();
        nastavEs(fmtEs(d.test, vyslede));
        zmena('es');
        d.prev = x.pole.map(([k, t]) => `${t} = ${String(prevodHodnoty[k]).trim()}`).join(', ').slice(0, 120);
        prevod.hidden = true;
        prepocti();
        uloz();
        P.es.el.focus();
      });
      poleVolby();
    }
    prevTl.addEventListener('click', () => {
      prevod.hidden = !prevod.hidden;
      prevTl.setAttribute('aria-expanded', String(!prevod.hidden));
      if (!prevod.hidden) { vykresliPrevod(); document.getElementById('pw-pv').focus(); }
    });

    vlozit.addEventListener('click', async () => {
      if (vysl.error) {
        CL.zprava(vysl.error, true);
        if (vNastaveni(vysl.pole)) nast.open = true;
        P[vysl.pole].el.focus();
        return;
      }
      const sym = symbol(d.test), mojeEs = Number.isFinite(cislo(d.es)) ? `${sym} = ${cistyEs(d.es)}` : '';
      const co = { mujZdroj: d.zl, mojePolicko: d.zp, zdroj: mojeEs ? textZdroje(d) : undefined };
      if (d.rezim) {
        // počet je daný: k očekávanému efektu z kalkulačky, nebo z listu se jen připíše, co vzorek zachytí
        const poleN = vstupPodle(v, 'počet n ='), zachyti = `zachytí ${sym} ≥ ${fmtEs(d.test, vysl.es)}`;
        const ceka = mojeEs || hodnota(v, vstupPodle(v, 'velikost efektu')).replace(/[\s,;]*zachyt.*$/i, '');
        Object.assign(co, { efekt: [ceka, zachyti].filter(Boolean).join(', '), popis: ` a test ${zachyti}`, policko: 'kolik seženu',
          n: d.test === 'anova' && hodnota(v, poleN) ? undefined : vysl.celkem });      // u ANOVA se zadává jen nejmenší skupina, celkový počet v listu je přesnější
      } else {
        Object.assign(co, { efekt: mojeEs, n: vysl.oslovit, policko: 'výpočet síly testu',
          popis: vysl.drop ? ` (N = ${vysl.nTotal} a rezerva ${carka(vysl.drop)} %) pro ${mojeEs}` : '' });
      }
      ulozHned();
      const vrat = await zapisDoListu(v, co, (x) => { Object.assign(d, x); ulozHned(); });
      if (!vrat) return;
      N.zavri();
      CL.zprava('Výsledek je v listu, parametry výpočtu jsou v přílohách k tisku.', false, { text: 'Vrátit zpět', fn: vrat });
    });
    smazat.addEventListener('click', () => {
      ulozHned();
      smazano = true;
      const vrat = CL.najednou(v, () => CL.nastavData(v, 'p', null));
      N.zavri();
      CL.zprava('Výpočet je smazaný. Čísla v listu zůstala.', false, { text: 'Vrátit zpět', fn: vrat });
    });

    prepocti();
    N.otevri('Kalkulačka síly testu', box);
  }

  /** Vodorovná stupnice: pruh = prostřední polovina publikovaných efektů, čárka = medián, svislá značka = hodnota x. */
  function stupnice(osa, x, popisZnacky) {
    const o = OSY[osa], naOse = (y) => `${Math.min(100, (100 * y) / o.max)}%`;
    const s = h('div', { class: 'skala', 'aria-hidden': 'true' });
    const plocha = h('div', { class: 'skala-plocha' }, s);
    for (const [rada, popis] of o.radky) {
      const r = ROZDELENI[rada], [q1, med, q3] = [r[4], r[9], r[14]];
      h('span', { text: popis }, h('div', { class: 'skala-popis' }, plocha));
      const t = h('div', { class: 'skala-osa' }, plocha);
      const pas = h('i', { class: 'skala-pas' }, t);
      pas.style.left = naOse(q1);
      pas.style.width = `${(100 * (q3 - q1)) / o.max}%`;
      h('i', { class: 'skala-median' }, t).style.left = naOse(med);
      const c = h('div', { class: 'skala-kvartily' }, plocha);
      for (const y of [q1, med, q3]) h('span', { text: fmt(y) }, c).style.left = naOse(y);
    }
    if (Number.isFinite(x) && x > 0) {
      const mimo = x > o.max, podilOsy = Math.min(1, x / o.max);
      const z = h('div', { class: 'skala-znacka' }, plocha);
      z.style.left = naOse(x);
      const b = h('b', { text: `${popisZnacky} ${fmt(x)}${mimo ? ' ›' : ''}` }, z);
      b.style.transform = `translateX(-${Math.round(100 * podilOsy)}%)`;       // popisek u kraje nepřeteče
    }
    h('p', { class: 'skala-legenda', text: `${osa === 'r' ? 'Osa r od 0 do 0,70.' : 'Osa d od 0 do 1,40.'} Pruh: prostřední polovina studií, čárka: medián.` }, s);
    return s;
  }

  // ---------- vysvětlení (rozbalovací části) ----------
  function vysvetleni(box) {
    const cast = (nadpis) => { const e = h('details', { class: 'sila-vice' }, box); h('summary', { text: nadpis }, e); return h('div', {}, e); };
    const tab = (kam, hlava, radky) => {
      const t = h('table', { class: 'tabulka' }, h('div', { class: 'sila-posuv', tabindex: '0', role: 'group', 'aria-label': hlava[0] }, kam));
      const hr = h('tr', {}, h('thead', {}, t));
      hlava.forEach((x) => h('th', { scope: 'col', text: x }, hr));
      const tb = h('tbody', {}, t);
      for (const r of radky) { const tr = h('tr', {}, tb); r.forEach((x, i) => h(i ? 'td' : 'th', { scope: i ? null : 'row', text: x }, tr)); }
    };
    const a = cast('Jak velké efekty studie nacházejí');
    tab(a, ['Rozdělení efektů', 'čtvrtina je menší než', 'polovina je menší než', 'čtvrtina je větší než'], [
      [`Korelace, průměry z metaanalýz, psychologie individuálních rozdílů ${GS}`, '0,11', '0,19', '0,29'],
      [`Korelace, jednotlivé studie, sociální psychologie ${LA}`, '0,12', '0,24', '0,41'],
      [`Rozdíly d, jednotlivé studie, sociální psychologie ${LA}`, '0,15', '0,36', '0,65']]);
    tab(a, ['Když studie předem zveřejní plán nebo se zopakuje', 'r'], [
      [`Studie bez předregistrace, medián ${SCH}`, '0,36'], [`Předregistrované studie, medián ${SCH}`, '0,16'],
      ['Původní studie, průměr (Open Science Collaboration, 2015)', '0,40'], ['Replikace těchto studií, průměr (Open Science Collaboration, 2015)', '0,20']]);
    h('p', { text: 'Průměry z metaanalýz kolísají méně než výsledky jednotlivých studií. Víc než polovina předregistrovaných studií u Schäfera ' +
      'a Schwarze byly replikace, takže rozdíl mezi 0,36 a 0,16 nemusí pocházet jen z publikačního zkreslení.' }, a);
    h('p', { text: 'Cohen (1988) navrhl jako malý, střední a velký efekt r = 0,10, 0,30 a 0,50 a d = 0,20, 0,50 a 0,80. Vycházel z vlastního odhadu. ' +
      'V novějších souhrnech jsou střední a velké efekty menší (Gignac & Szodorai, 2016; Lovakov & Agadullina, 2021).' }, a);

    const b = cast('Odkud očekávaný efekt vzít');
    const dl = h('dl', {}, b);
    for (const [t, x] of [
      ['Nejmenší efekt, který by měl význam', 'Když umíte říct, od jaké velikosti by výsledek něco změnil v praxi nebo v teorii, počítejte s ní. Odhad skutečné velikosti pak nepotřebujete.'],
      ['Metaanalýza', 'Hledejte výsledek pro studie s podobným vzorkem, postupem a nástroji. Když je v ní i odhad opravený o publikační zkreslení, spočítejte N také pro něj. ' +
        'V 15 případech, kde existovala i velká předregistrovaná replikace, vyšel efekt z metaanalýzy v průměru skoro třikrát větší (Kvarven et al., 2020). Čím to je, zatím není jasné (Lewis et al., 2022).'],
      ['Předregistrovaná nebo replikační studie', 'Je méně ohrožená tím, že se publikují hlavně významné výsledky. Potřebuje dost lidí, aby byl odhad přesný.'],
      ['Jedna publikovaná studie', 'Použijte ji, když nic lepšího nenajdete. U korelace a dvou skupin počítejte s opatrnějším odhadem, který kalkulačka nabídne. ' +
        'Příklad, proč výsledek nepřebírat: skutečná korelace je 0,20 a studie má 60 lidí. Významně v ní vyjde jen korelace větší než 0,25, což se podaří asi ve třetině takových studií. ' +
        'Jejich průměrná korelace je 0,33. Podle ní by stačilo 69 lidí, ve skutečnosti jich je potřeba 194.'],
      ['Pilotní studie', 'K odhadu efektu nestačí. Když v pilotu s 30 lidmi vyjde korelace 0,30, 95% CI sahá od −0,07 do 0,60. Pilotní sběr je dobrý k ověření postupu a srozumitelnosti položek.']]) {
      h('dt', { text: t }, dl); h('dd', { text: x }, dl);
    }

    const c = cast('Když tolik lidí neseženu');
    h('p', { text: 'Očekávaný efekt kvůli tomu nezvyšujte. Potřebné N sice klesne, ale test pak menší skutečný efekt snadno mine. Můžete udělat něco z toho:' }, c);
    const ol = h('ol', {}, c);
    for (const x of ['Nahoře zvolte „Počet lidí mám daný, jak velký efekt zachytím?“ a do metody napište, jak velký efekt váš vzorek zachytí. Omezený čas nebo počet lidí můžete v metodě uvést jako důvod. ' +
        'Ve výsledcích uveďte velikost efektu s 95% CI. Interval ukáže, které velikosti efektu vaše data ještě připouštějí.',
      'Změřte každého participanta v obou podmínkách, když to otázka dovolí. Pro d = 0,50 stačí při korelaci měření 0,50 celkem 34 lidí místo 128. Výsledek pak může ovlivnit pořadí podmínek.',
      'Vyberte spolehlivější nástroje. Když je skutečná korelace 0,25 a oba nástroje mají reliabilitu 0,70, je potřeba 254 lidí. S reliabilitou 0,90 jich stačí 152.',
      'Když směr vztahu plyne z teorie a zapíšete ho před sběrem, použijte jednostranný test. Pro r = 0,20 klesne potřebné N ze 194 na 153. Opačný výsledek pak ale za významný označit nejde.',
      'Domluvte se s vedoucími na společném sběru s dalšími studujícími, nebo hledejte hotová data v archivu.']) h('li', { text: x }, ol);

    if (ma('q', 'exp-celky')) {
      const e = cast('Celé třídy místo jednotlivců');
      h('p', { text: 'Potřebný počet lidí se násobí číslem 1 + (n − 1) · ICC, kde n je počet lidí ve třídě a ICC říká, jak moc jsou si lidé z jedné třídy podobní (Rutterford et al., 2015).' }, e);
      tab(e, ['Příklad: 100 žáků ve 4 třídách po 25', 'násobek', 'tolik informace jako'], [['ICC = 0,05', '2,2', 'asi 45 nezávislých lidí'], ['ICC = 0,10', '3,4', 'asi 29'], ['ICC = 0,20', '5,8', 'asi 17']]);
      h('p', { text: 'Sílu zvyšuje víc přidaná třída než další žáci ve stejné třídě. Studiím s malým počtem tříd se podle Rutterforda et al. (2015) je lepší vyhnout.' }, e);
    }
    const p = h('p', { class: 'poznamka sila-citace' }, box);
    h('span', { text: 'Výpočet odpovídá balíčku pwr pro R (Champely, 2020). Srovnání s publikovanými efekty: ' }, p);
    [['Gignac a Szodorai (2016)', '10.1016/j.paid.2016.06.069'], ['Lovakov a Agadullina (2021)', '10.1002/ejsp.2752'], ['Schäfer a Schwarz (2019)', '10.3389/fpsyg.2019.00813']].forEach(([t, doi], i) => {
      if (i) h('span', { text: ', ' }, p);
      h('a', { href: `https://doi.org/${doi}`, target: '_blank', rel: 'noopener', text: t }, p);
    });
    h('span', { text: '. Úplné citace jsou v okně O stránce.' }, p);
  }

  // ---------- příloha k tisku ----------
  /** Je v listu zapsaný jiný výpočet než v kalkulačce? Při daném počtu lidí se srovnává efekt, který vzorek zachytí, jinak ten očekávaný. */
  function jinyEfekt(v, s) {
    const naListuText = hodnota(v, vstupPodle(v, 'velikost efektu')), zachyti = s.d.rezim && naListuText.match(/zachyt.*$/i);
    const z = zListu(zachyti ? zachyti[0] : naListuText), typ = MIRY[s.d.test].typ;      // očekávaný efekt před „zachytí“ může být v jiné míře
    if (!z) return false;
    const naListu = s.d.rezim ? z.zachyti || Math.abs(z.hodnota) : z.zachyti ? NaN : Math.abs(z.hodnota), moje = s.d.rezim ? s.r.es : Math.abs(cislo(s.d.es));
    return !(Math.abs(naListu - moje) < 0.0051 && (z.typ === typ || (z.typ === 'd' && typ === 'dz')));      // starší listy mají u párového testu zapsané „d“
  }
  /** Totéž pro ostatní nástroje; bez výsledku v kalkulačce false. */
  const nesedi = (v) => { const s = stav(v); return !!s && !!s.r && jinyEfekt(v, s); };
  /** Je výsledek kalkulačky ten, se kterým list počítá? Vrátí větu pro přílohu, když ne. */
  function poznamkaKListu(v, s) {
    const naListu = hodnota(v, vstupPodle(v, 'velikost efektu')), n = hodnota(v, vstupPodle(v, 'počet n ='));
    if (!naListu && !n) return 'Výsledek zatím není vložený do listu.';
    if (!jinyEfekt(v, s)) return '';
    return `V listu je jiný výpočet (${[n && `n = ${n}`, naListu].filter(Boolean).join(', ')}), tento se v něm nepoužil.`;
  }
  /** Věty o výpočtu pro přílohu a podklady pro metodu: pole textů, prázdné bez výsledku. */
  function vety(v) {
    const s = stav(v);
    if (!s || !s.r) return [];
    const { d, r } = s, t = test(d), sym = t.es;
    const zdroj = textZdroje(d) || (jinyEfekt(v, s) ? '' : hodnota(v, pole(v, 'zdroj-efektu')).replace(/\.$/, ''));
    const casti = [`Test: ${t.label}${t.sidedAllowed ? (d.sided === 'one' ? ', jednostranný' : ', oboustranný') : ''}${t.needs.includes('k') ? `, počet skupin ${d.k}` : ''}` +
      `${t.needs.includes('u') ? `, testované prediktory ${d.u}${cislo(d.ost) ? `, další prediktory v modelu ${d.ost}` : ''}` : ''}${t.needs.includes('df') ? `, df = ${d.df}` : ''}.`];
    if (d.rezim) {
      casti.push(d.test === 'anova' ? `Nejmenší skupina má ${lidi(r.n)}.` : `Počet participantů je daný: N = ${r.celkem}${d.test === 't2' ? ` (${r.n} a ${r.n2} ve skupinách)` : ''}.`);
      casti.push(`Při α = ${d.alpha} a síle ${d.power} zachytí test ${sym} = ${fmtEs(d.test, r.es)} a větší.`);
      const sila = Power.power({ ...r.q, n: r.n, n2: r.n2 });      // síla pro očekávaný efekt, když ho kalkulačka zná
      if (Number.isFinite(sila)) casti.push(`Pro očekávaný efekt ${sym} = ${cistyEs(d.es)}${zdroj ? ` (zdroj: ${zdroj})` : ''} má test sílu ${fmt(sila)}.`);
    } else {
      casti.push(`Velikost efektu ${sym} = ${cistyEs(d.es)}${zdroj ? ` (zdroj: ${zdroj})` : ', zdroj odhadu neuveden'}.`);
      if (d.opatrny) casti.push(`Je to opatrnější odhad: dolní mez 60% intervalu spolehlivosti kolem výsledku studie ${sym} = ${d.es0}${cislo(d.ns) > 0 ? ` (${lidi(cislo(d.ns))})` : ''}.`);
      else if (d.prev) casti.push(`Hodnota je přepočtená (${d.prev}).`);
      casti.push(`α = ${d.alpha}, požadovaná síla ${d.power}.`);
      const skup = d.test === 't2' ? (r.n2 && r.n2 !== r.n ? ` (${r.n} a ${r.n2} ve skupinách)` : ` (${r.n} ve skupině)`) : d.test === 'anova' ? ` (${r.n} ve skupině)` : '';
      casti.push(`Potřebná velikost vzorku N = ${r.nTotal}${skup}, síla při tomto počtu ${fmt(r.power)}.`);
      if (r.drop) casti.push(`S rezervou ${carka(r.drop)} % na vyřazení je potřeba získat ${lidi(r.oslovit)}.`);
    }
    return casti;
  }
  function prilohaSila(v) {
    const casti = vety(v);
    if (!casti.length) return null;
    const sek = h('section');
    h('h2', { text: 'Analýza síly testu' }, sek);
    h('p', { text: casti.join(' ') }, sek);
    const pozn = poznamkaKListu(v, stav(v));
    if (pozn) h('p', { text: pozn }, sek);
    h('p', { class: 'meta', text: 'Výpočet odpovídá funkcím balíčku pwr pro R (Champely, 2020).' }, sek);
    return sek;
  }

  N.registruj({ verze: 'q', text: 'Kalkulačka síly testu', ikona: 'kalkulacka', akce: silaTestu, poradi: 30,
    kotva: (v) => (policko(v, 'výpočet síly testu') || {}).id,
    vysledek: (v) => { const s = stav(v); return !s || !s.r ? '' : s.d.rezim ? `zachytí ${symbol(s.d.test)} ≥ ${fmtEs(s.d.test, s.r.es)}` : `N = ${s.r.nTotal}${s.r.drop ? `, s rezervou ${s.r.oslovit}` : ''}`; } });
  CL.modul({ init() { Tisk.priloha(prilohaSila); } });
  return { proMapu, vypocetMapy, zapisMapu, prepniMapu, kratkeUmisteni, silaTestu, prilohaSila, vety, nesedi, umisteni, zListu, potrebneN, silaPri, opatrnyOdhad, efekt, stav, zapisDoListu, TYPY_ZDROJE };
})();
