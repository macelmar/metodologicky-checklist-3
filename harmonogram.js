/* Harmonogram (Ganttův diagram, všechny verze) a odhad časové náročnosti všech fází práce (kvalitativní verze).
   Stav: CL.stav[v].gt = { o: 'RRRR-MM-DD' termín odevzdání, u: [{ n název, s: 'RRRR-MM-DD' začátek, w: týdny (0 = milník),
                           h: 1 hotovo, i: krátké id pro kalendář }] }   (h a i jsou nepovinné, starší listy je nemají)
         CL.stav.k.od  = { ucast, delka, priprava, prepis, analyza, tydne, h: {fáze: hodiny}, c: {fáze: týdny čekání} }
   Data se počítají v UTC, aby letní čas neposouval dny. Konec fáze je poslední den, kdy ještě běží.
   Obě okna ukládají průběžně. Kreslení textu a barvy z tok.js. */
'use strict';
window.Harmonogram = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { svgPrvek, zalom, barva, sirkaTextu, pismoStranky, PISMO_TISK } = window.Tok;
  const DEN = 86400000, TYDEN = 7 * DEN;
  const MESICE = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];

  // ---------- data ----------
  const naDen = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const zDne = (t) => new Date(t).toISOString().slice(0, 10);
  const dnes = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  /** Nejbližší pondělí, dnešek včetně. */
  const pondeli = (t) => t + ((8 - new Date(t).getUTCDay()) % 7) * DEN;
  const datumCz = (t) => { const d = new Date(t); return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}`; };
  /** Skutečné datum v rozumném rozsahu: rozepsaný rok 0002 nebo podvržené datum by diagram natáhly přes staletí. */
  const platny = (s) => typeof s === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(s) && zDne(naDen(s)) === s;
  const tyden = (w) => Math.max(0, Math.min(260, Math.round(Number(w)) || 0));
  const zacatek = (u) => naDen(u.s);
  const konec = (u) => naDen(u.s) + Math.max(0, u.w * 7 - 1) * DEN;      // poslední den fáze, včetně
  const zaKoncem = (u) => naDen(u.s) + u.w * TYDEN;                      // den, kdy může začít další fáze
  const nazev = (u) => u.n.trim() || 'Fáze bez názvu';

  /** Data z listu nebo z odkazu: jen známé klíče a správné typy. */
  function cisti(gt) {
    const g = gt && typeof gt === 'object' ? gt : {};
    const u = (Array.isArray(g.u) ? g.u : []).filter((x) => x && typeof x === 'object').slice(0, 80).map((x) => {
      const f = { n: typeof x.n === 'string' || typeof x.n === 'number' ? String(x.n).slice(0, 200) : '', s: platny(x.s) ? x.s : '', w: tyden(x.w) };
      if (x.h === 1 || x.h === true) f.h = 1;
      if (typeof x.i === 'string' && /^[a-z0-9]{2,8}$/.test(x.i)) f.i = x.i;
      return f;
    });
    return { o: platny(g.o) ? g.o : '', u };
  }
  const rozvrzene = (g) => g.u.filter((u) => u.s);
  /** Fáze, které se mají vejít do odevzdání; milník v den odevzdání nebo po něm (odevzdání, obhajoba) se nepočítá. */
  const doOdevzdani = (g) => rozvrzene(g).filter((u) => u.w || !g.o || zacatek(u) < naDen(g.o));
  /** Každá fáze dostane krátké id, aby ji kalendář poznal i po přejmenování a posunu. */
  function doplnId(u) {
    const mam = new Set();
    for (const x of u) { if (!x.i || mam.has(x.i)) x.i = CL.noveId(4); mam.add(x.i); }
  }

  // typické fáze: název, délka a začátek v týdnech od začátku plánu (některé se překrývají). Délky jsou jen první odhad.
  // Etická komise předchází pilotu; 9 týdnů = 60 dnů, které má na posudek komise FF UK (statut KEV, opatření děkana č. 26/2025).
  const FAZE = {
    q: [['Rešerše a teoretická část', 10, 0], ['Plán výzkumu, výběr nástrojů, předregistrace', 4, 6], ['Etická komise', 9, 10],
      ['Pilotní sběr dat', 1, 19], ['Sběr dat', 6, 20], ['Čištění a analýza dat', 3, 26], ['Psaní výsledků a diskuse', 6, 28],
      ['Připomínky vedoucích a úpravy', 3, 34]],
    k: [['Rešerše a teoretická část', 10, 0], ['Scénář rozhovoru', 2, 8], ['Etická komise', 9, 10], ['Pilotní rozhovor', 1, 19],
      ['Nábor participantů', 3, 20], ['Rozhovory', 5, 21], ['Přepis', 6, 22], ['Analýza', 8, 25], ['Psaní výsledků a diskuse', 6, 31],
      ['Připomínky vedoucích a úpravy', 3, 37]],
    p: [['Otázka přehledu, protokol a pilotní hledání', 3, 0], ['Rešerše v databázích', 2, 3], ['Výběr podle názvů a abstraktů', 3, 5],
      ['Čtení plných textů', 4, 8], ['Hodnocení kvality a extrakce údajů', 4, 10], ['Syntéza a psaní', 8, 14],
      ['Připomínky vedoucích a úpravy', 3, 22]],
  };
  const PREVZATA = [['Rešerše a teoretická část', 10, 0], ['Plán výzkumu a předregistrace', 4, 6], ['Etická komise', 9, 10], ['Získání a příprava dat', 4, 19],
    ['Čištění a analýza dat', 3, 23], ['Psaní výsledků a diskuse', 6, 25], ['Připomínky vedoucích a úpravy', 3, 31]];
  const bezRozhovoru = (jenTexty) => [['Rešerše a teoretická část', 10, 0], [jenTexty ? 'Kritéria výběru textů a zkušební kódování' : 'Příprava sběru dat', 2, 8],
    ['Etická komise', 9, 10], [jenTexty ? 'Výběr a příprava textů' : 'Sběr a příprava dat', 4, 19], ['Analýza', 8, 21], ['Psaní výsledků a diskuse', 6, 27],
    ['Připomínky vedoucích a úpravy', 3, 33]];
  /** Typické fáze podle druhu dat a designu: { faze, rada }. */
  function typickeFaze(v) {
    const role = CL.D.role[v] || {}, ma = (x) => CL.stav[v].c.has(role[x] || x);
    if (v === 'k' && !Scenar.maRozhovory(v)) return { faze: bezRozhovoru(ma('0ejoo') && !['zm9fq', 'nw0mc', 'data-otevrene'].some(ma)), rada: '' };
    if (v !== 'q') return { faze: FAZE[v], rada: '' };
    if (ma('data-prevzata') && !ma('data-sbiram')) return { faze: PREVZATA, rada: '' };
    let faze = FAZE.q.map((x) => [...x]), rada = '';
    const posun = (od, o) => { for (const x of faze) if (x[2] >= od) x[2] += o; };
    const intervence = ma('design-intervence');
    if (intervence || ma('5haqu')) {                  // mezi oběma měřeními uplyne čas
      posun(26, 5);
      faze = faze.flatMap((x) => (x[0] === 'Sběr dat' ? [['Nábor a první měření', 3, 20], [intervence ? 'Průběh intervence' : 'Odstup mezi měřeními', 6, 23], ['Druhé měření', 2, 29]] : [x]));
      rada = ' Délku intervence nebo odstupu upravte podle oddílu Měření v čase.';
    }
    if (ma('v4rrd')) {
      if (ma('val-preklad') || ma('val-zkracena')) faze.push(['Svolení držitele práv', 4, 0]);
      if (ma('val-preklad')) faze.push(['Překlad a posouzení položek', 6, 4]);
      if (ma('val-r-retest') && !rada) { posun(26, 2); faze.push(['Druhé měření (test-retest)', 6, 22]); }
    }
    return { faze: faze.sort((a, b) => a[2] - b[2]), rada };
  }

  // =====================================================================================================
  // Ganttův diagram
  // =====================================================================================================
  /** Nakreslí harmonogram na šířku W; do 560 jednotek jsou názvy fází nad pruhy. sDnes = čára s dnešním dnem. Vrátí výšku. */
  function vykresliGantt(svg, data, W, sDnes, pismo = pismoStranky()) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const g = cisti(data), ukoly = rozvrzene(g);
    if (!ukoly.length) { svg.setAttribute('viewBox', `0 0 ${W} 1`); return 0; }
    const B = { text: barva('--text'), sedy: barva('--sedy'), linka: barva('--linka'), pruh: barva('--modra'), hotovo: barva('--modra-svetla'),
      podklad: barva('--podklad'), po: barva('--cervena') };
    const uzky = W < 560, VP = 13, LH = 17, HH = 42;
    const font = (vaha = 400) => `${vaha} ${VP}px ${pismo}`;
    const text = (t, x, y, attrs = {}) => { const e = svgPrvek('text', { x, y, 'font-size': VP, fill: B.text, ...attrs }, svg); e.textContent = t; return e; };
    const odevzdani = g.o ? naDen(g.o) : null;
    let t0 = Math.min(...ukoly.map(zacatek)), t1 = Math.max(...ukoly.map(zaKoncem), odevzdani || 0);
    t0 = Date.UTC(new Date(t0).getUTCFullYear(), new Date(t0).getUTCMonth(), 1);
    t1 = Date.UTC(new Date(t1).getUTCFullYear(), new Date(t1).getUTCMonth() + 1, 1);
    const LW = uzky ? 0 : Math.min(236, Math.round(W * 0.34));
    const x = (t) => LW + (t - t0) / (t1 - t0) * (W - LW - 1);
    // výšky řádků podle zalomených názvů
    const radky = ukoly.map((u) => {
      const t = zalom(nazev(u) + (u.h ? ' (hotovo)' : ''), uzky ? W - 8 : LW - 20, font());
      return { u, t, v: uzky ? t.length * LH + 26 : Math.max(30, t.length * LH + 13) };
    });
    const H1 = HH + radky.reduce((s, r) => s + r.v, 0);
    const d = dnes(), maDnes = sDnes && d >= t0 && d < t1;
    const H = H1 + (maDnes || odevzdani ? 22 : 4) + (maDnes && odevzdani ? 17 : 0);

    let y = HH;
    radky.forEach((r, i) => { if (i % 2 === 0) svgPrvek('rect', { x: 0, y, width: W, height: r.v, fill: B.podklad }, svg); y += r.v; });
    // měsíce; když se popisky nevejdou, píše se jen každý druhý nebo třetí
    const mesicu = Math.round((t1 - t0) / (30.44 * DEN));
    const krok = Math.max(1, Math.ceil(30 / ((W - LW) / mesicu)));
    for (let i = 0; ; i++) {
      const z = new Date(t0), a = Date.UTC(z.getUTCFullYear(), z.getUTCMonth() + i, 1), b = Date.UTC(z.getUTCFullYear(), z.getUTCMonth() + i + 1, 1);
      if (a >= t1) break;
      const m = new Date(a).getUTCMonth(), rok = new Date(a).getUTCFullYear();
      svgPrvek('line', { x1: x(a), y1: HH - 6, x2: x(a), y2: H1, stroke: B.linka, 'stroke-width': 1 }, svg);
      if (i % krok === 0) text(MESICE[m], krok === 1 ? (x(a) + x(b)) / 2 : x(a) + 2, HH - 10, { 'text-anchor': krok === 1 ? 'middle' : 'start', fill: B.sedy, 'font-size': 12.5 });
      // rok nad měsíci: u prvního měsíce a u každého ledna
      if (m === 0 || (i === 0 && x(Date.UTC(rok + 1, 0, 1)) - x(a) > 36)) text(rok, x(a) + 2, HH - 27, { 'font-weight': 700 });
    }
    /** Svislá čára s popiskem dole; popisek se nesmí oříznout okrajem. */
    const cara = (t, popis, yt, barvaC, carky) => {
      svgPrvek('line', { x1: x(t), y1: HH - 6, x2: x(t), y2: yt - 13, stroke: barvaC, 'stroke-width': 1.7, 'stroke-dasharray': carky }, svg);
      const w = sirkaTextu(popis, font(600));
      text(popis, Math.max(0, Math.min(W - w - 2, x(t) - w / 2)), yt, { fill: barvaC, 'font-weight': 600 });
    };
    if (maDnes) cara(d, 'dnes', H1 + 16, B.sedy, '4 3');
    if (odevzdani) {
      const po = Math.max(0, ...doOdevzdani(g).map(konec)) > odevzdani;
      cara(odevzdani, `odevzdání ${datumCz(odevzdani)}`, H - 6, po ? B.po : B.text, null);
    }
    // na úzkém diagramu jdou čáry pod názvem: text má kolem sebe barvu řádku, aby zůstal čitelný
    y = HH;
    for (const [ir, { u, t, v }] of radky.entries()) {
      const okraj = uzky ? { stroke: ir % 2 ? '#FFFFFF' : B.podklad, 'stroke-width': 5, 'stroke-linejoin': 'round', 'paint-order': 'stroke' } : {};
      t.forEach((r, i) => text(r, uzky ? 4 : 8, uzky ? y + 15 + i * LH : y + (v - t.length * LH) / 2 + 13 + i * LH, okraj));
      const yp = uzky ? y + t.length * LH + 5 : y + v / 2 - 7, a = x(zacatek(u));
      if (!u.w) svgPrvek('path', { d: `M${a},${yp - 1}l8,8l-8,8l-8,-8z`, fill: u.h ? B.hotovo : B.pruh, stroke: B.pruh, 'stroke-width': 1.3 }, svg);
      else svgPrvek('rect', { x: a, y: yp, width: Math.max(4, x(zaKoncem(u)) - a), height: 14, rx: 4, fill: u.h ? B.hotovo : B.pruh, stroke: B.pruh, 'stroke-width': u.h ? 1.3 : 0 }, svg);
      y += v;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('font-family', pismo);
    svg.setAttribute('aria-label', 'Harmonogram. ' + ukoly.map((u) => `${nazev(u)}: ${u.w ? `${datumCz(zacatek(u))} až ${datumCz(konec(u))}` : datumCz(zacatek(u))}${u.h ? ', hotovo' : ''}`).join('; ') +
      (odevzdani ? `. Odevzdání ${datumCz(odevzdani)}.` : '.'));
    return H;
  }
  /** Diagram, který se překreslí podle šířky místa, kde je: text má vždy skutečnou velikost. */
  function plocha(rodic, data) {
    const box = h('div', { class: 'gantt-plocha' }, rodic);
    const svg = svgPrvek('svg', { class: 'gantt-svg', role: 'img' }, box);
    let sirka = 0;
    const kresli = () => { sirka = box.clientWidth; if (sirka) vykresliGantt(svg, data(), Math.max(280, sirka), true); };
    if (window.ResizeObserver) new ResizeObserver(() => { if (Math.abs(box.clientWidth - sirka) > 1) kresli(); }).observe(box);
    return { box, kresli };
  }

  const dni = (n) => CL.tvar(n, 'den', 'dny', 'dní');
  const tydnu = (n) => CL.tvar(n, 'týden', 'týdny', 'týdnů');
  /** Věty o plánu: kdy končí, kolik zbývá do odevzdání. */
  function vetaOKonci(g) {
    const u = doOdevzdani(g);
    if (!u.length) return '';
    const k = Math.max(...u.map(konec));
    if (!g.o) return `Poslední fáze končí ${datumCz(k)}.`;
    const zbyva = Math.round((naDen(g.o) - k) / DEN);
    return `Poslední fáze končí ${datumCz(k)}, ` + (zbyva < 0 ? `to je ${dni(-zbyva)} po termínu odevzdání.` :
      zbyva <= 1 ? 'do odevzdání nezbývá žádná rezerva.' : `do odevzdání zbývá rezerva ${dni(zbyva - 1)}.`);
  }
  const bezi = (g) => { const d = dnes(); return rozvrzene(g).filter((u) => !u.h && u.w && zacatek(u) <= d && konec(u) >= d); };
  const zpozdene = (g) => { const d = dnes(); return rozvrzene(g).filter((u) => !u.h && konec(u) < d); };

  // =====================================================================================================
  // soubor do kalendáře (.ics): začátek každé fáze a odevzdání jako celodenní události
  // =====================================================================================================
  const otisk = (t) => { let x = 0x811C9DC5; for (let i = 0; i < t.length; i++) x = Math.imul(x ^ t.charCodeAt(i), 0x01000193) >>> 0; return x.toString(36); };
  const icsText = (t) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\s+/g, ' ').trim();
  /** Řádek nejdýš 75 bajtů, pokračování začíná mezerou (RFC 5545). */
  function icsRadek(t) {
    const enc = new TextEncoder(), out = [];
    let r = '', n = 0;
    for (const z of t) {
      const b = enc.encode(z).length;
      if (n + b > 74) { out.push(r); r = ' '; n = 1; }
      r += z;
      n += b;
    }
    return [...out, r].join('\r\n');
  }
  function ics(g, idListu) {
    const den = (t) => zDne(t).replace(/-/g, '');
    const razitko = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const poradi = Math.max(0, Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000));   // vyšší číslo = novější podoba události
    const udalost = (id, t, nadpis, popis) => ['BEGIN:VEVENT', `UID:${otisk(`${idListu}:${id}`)}${otisk(id)}@metodologicky-checklist`, `DTSTAMP:${razitko}`,
      `SEQUENCE:${poradi}`, `DTSTART;VALUE=DATE:${den(t)}`, `DTEND;VALUE=DATE:${den(t + DEN)}`, `SUMMARY:${icsText(nadpis)}`,
      popis ? `DESCRIPTION:${icsText(popis)}` : '', 'TRANSP:TRANSPARENT', 'END:VEVENT'].filter(Boolean);
    const radky = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Metodologicky checklist//Harmonogram//CS', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      ...rozvrzene(g).flatMap((u) => (u.w ? udalost(u.i, zacatek(u), `Začíná: ${nazev(u)}`, `Podle plánu ${tydnu(u.w)}, do ${datumCz(konec(u))}.`) :
        udalost(u.i, zacatek(u), nazev(u), ''))),
      ...(g.o ? udalost('odevzdani', naDen(g.o), 'Odevzdání práce', '') : []), 'END:VCALENDAR'];
    return radky.map(icsRadek).join('\r\n') + '\r\n';
  }
  /** Uloží harmonogram jako soubor pro kalendář. Fáze bez id (starší listy) ho nejdřív dostanou a uloží se. */
  function doKalendare(v) {
    const g = cisti(CL.stav[v].gt);
    if (!rozvrzene(g).length && !g.o) { CL.zprava('Harmonogram je prázdný, do kalendáře není co přidat.', true); return; }
    doplnId(g.u);
    CL.nastavData(v, 'gt', g);
    CL.stahni(ics(g, CL.stav[v].i), 'harmonogram-prace.ics', 'text/calendar;charset=utf-8');
    CL.zprava('Soubor harmonogram-prace.ics je stažený. Otevřete ho v kalendáři, nebo ho do něj importujte. Po změně plánu stáhněte nový.');
  }

  // =====================================================================================================
  // okno harmonogramu
  // =====================================================================================================
  const prazdny = (g) => !g.o && !g.u.length;
  /** Fáze bez hromadné úpravy pred → po. Co člověk od té doby sám přepsal, přidal nebo odebral (ted), zůstane. */
  function bezUpravy(pred, po, ted) {
    const [bylo, bude, je] = [pred, po, ted].map((u) => new Map(u.map((x) => [x.i, x]))), stejne = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    return [...pred.filter((x) => !bude.has(x.i) || je.has(x.i)).map((x) => (bude.has(x.i) && !stejne(bude.get(x.i), je.get(x.i)) ? je.get(x.i) : x)),
      ...ted.filter((x) => !bylo.has(x.i) && !bude.has(x.i))];
  }
  function harmonogram(v, zOdhaduHned = false) {
    let data = cisti(CL.stav[v].gt);
    doplnId(data.u);
    let zpetne = false;                               // plán byl spočítaný zpětně od odevzdání: hlídá se začátek v minulosti
    const ulozHned = () => {
      const g = { o: data.o, u: data.u.filter((u) => u.n.trim() || u.s).map((u) => ({ ...u })) };
      CL.nastavData(v, 'gt', prazdny(g) ? null : g);
    };
    const uloz = N.prubezne(ulozHned);
    const box = h('div', { class: 'gt' });
    h('p', { class: 'poznamka', text: 'Každá fáze má začátek a délku v týdnech. Fáze se mohou překrývat, délka 0 je milník. Všechno se ukládá průběžně a tiskne v přílohách.' }, box);

    // termíny
    const m = h('div', { class: 'gt-terminy' }, box);
    const pole = (id, popis, text, ikona) => {
      const d = h('div', {}, m);
      h('label', { for: id, text: popis }, d);
      const i = h('input', { type: 'date', id, min: '2000-01-01', max: '2099-12-31' }, d);
      const b = CL.tlacitko(text, ikona, d, 'male');
      return [i, b];
    };
    const [zac, odZacatku] = pole('gt-z', 'Začátek plánu', 'Rozvrhnout od začátku', 'sipkaVpravo');
    const [odevzdani, odKonce] = pole('gt-o', 'Termín odevzdání práce', 'Rozvrhnout zpětně od odevzdání', 'sipkaVlevo');
    odevzdani.value = data.o;
    zac.value = rozvrzene(data).length ? zDne(Math.min(...rozvrzene(data).map(zacatek))) : zDne(pondeli(dnes()));
    const hlaseni = h('p', { class: 'gt-hlaseni', role: 'status', tabindex: '-1' }, box);

    const prazdne = h('div', { class: 'gt-prazdne' }, box);
    h('p', { text: 'Zatím tu nejsou žádné fáze.' }, prazdne);
    const tlPrazdne = h('div', { class: 'dialog-tlacitka' }, prazdne);
    const seznam = h('ol', { class: 'gt-seznam' }, box);
    const tl = h('div', { class: 'dialog-tlacitka' }, box);
    const nahledBox = h('div', { class: 'gt-nahled' }, box);
    h('h3', { text: 'Náhled' }, nahledBox);
    const graf = plocha(nahledBox, () => data);
    const souhrn = h('div', { class: 'gt-souhrn', role: 'status' }, nahledBox);
    const pata = h('div', { class: 'lista-akci' }, box);

    // ---------- úpravy, které mění víc fází najednou: jdou vrátit ----------
    function zmen(fn, zprava, fokus) {
      const ulozene = () => cisti(CL.stav[v].gt).u;
      ulozHned();                                     // co se napsalo těsně předtím, vrácení nechá
      const pred = ulozene();
      if (fn() === false) return;
      ukazHlaseni('');
      radky(fokus);
      ulozHned();
      const po = ulozene(), list = CL.stav[v].i;
      // CL.najednou bere harmonogram vcelku a po další úpravě by nevrátilo nic, proto se tu vrací po fázích
      CL.zprava(zprava, false, { text: 'Vrátit zpět', fn: () => {
        if (CL.stav[v].i !== list) { CL.zprava('Vrátit to nejde, na stránce je teď jiný list.', true); return; }
        const vOkne = !!box.closest('dialog[open]');
        if (vOkne) ulozHned();
        data = cisti(CL.stav[v].gt);
        data.u = bezUpravy(pred, po, data.u);
        ulozHned();
        if (!vOkne) return;
        zpetne = false;
        radky(fokus || { i: 0, co: ['gt-dolu', 'gt-pryc'] });
      } });
    }
    function ukazHlaseni(t, pole2) {
      hlaseni.textContent = t;
      for (const i of [zac, odevzdani]) i.removeAttribute('aria-invalid');
      if (t && pole2) { pole2.setAttribute('aria-invalid', 'true'); pole2.focus(); }
    }
    const cekajici = () => data.u.filter((u) => !u.h);           // hotové fáze se neposouvají
    /** Fáze bez začátku se zařadí hned za předchozí. */
    function doplnZacatky(od) { data.u.forEach((u, i) => { if (!u.s) u.s = zDne(i && data.u[i - 1].s ? zaKoncem(data.u[i - 1]) : od); }); }
    const posun = (o, ktere = cekajici()) => { for (const u of ktere) u.s = zDne(zacatek(u) + o); };
    function zaSebou(od) { let t = od; for (const u of cekajici()) { u.s = zDne(t); t += u.w * TYDEN; } }
    const prvniZacatek = () => Math.min(...cekajici().map(zacatek));

    odZacatku.addEventListener('click', () => {
      if (!platny(zac.value)) { ukazHlaseni('Vyplňte začátek plánu.', zac); return; }
      zmen(() => { zpetne = false; doplnZacatky(naDen(zac.value)); posun(naDen(zac.value) - prvniZacatek()); }, 'Plán začíná podle zadaného data, překryvy fází zůstaly.');
    });
    odKonce.addEventListener('click', () => {
      if (!platny(odevzdani.value)) { ukazHlaseni('Nejdřív vyplňte termín odevzdání.', odevzdani); return; }
      zmen(() => {
        doplnZacatky(platny(zac.value) ? naDen(zac.value) : pondeli(dnes()));
        // posouvá se po celých týdnech, aby začátky zůstaly ve stejném dni v týdnu
        const plan = doOdevzdani({ o: data.o, u: cekajici() });
        if (!plan.length) return false;
        posun(Math.floor((naDen(data.o) - Math.max(...plan.map(zaKoncem))) / TYDEN) * TYDEN, plan);
        zac.value = zDne(prvniZacatek());
        zpetne = true;
        return true;
      }, 'Plán končí těsně před odevzdáním.');
    });

    // ---------- fáze ----------
    function radky(fokus) {
      seznam.innerHTML = '';
      data.u.forEach((u, i) => faze(u, i));
      const jsou = data.u.length > 0, jdeRozvrhnout = cekajici().length > 0;
      prazdne.hidden = jsou;
      seznam.querySelectorAll('.gt-nazev').forEach(Formular.roztahni);
      nahledBox.hidden = !jsou;
      tl.hidden = !jsou;
      odZacatku.disabled = odKonce.disabled = !jdeRozvrhnout;
      nahled();
      if (!fokus) return;
      const r = seznam.children[Math.min(fokus.i, data.u.length - 1)];
      const cil = r && [...(fokus.co || []), 'gt-nazev'].map((t) => r.querySelector(`.${t}`)).find((x) => x && !x.disabled);
      (cil || prazdne.querySelector('button')).focus();
    }
    function faze(u, i) {
      const li = h('li', { class: 'gt-faze' + (u.h ? ' hotova' : '') }, seznam);
      const vstup = (trida, popis, attrs, tag = 'input') => {
        const d = h('div', { class: `gt-${trida}` }, li);
        h('label', { for: `gt-${trida}-${i}`, text: popis }, d);
        return h(tag, { id: `gt-${trida}-${i}`, 'aria-label': `${popis}, fáze ${i + 1}`, ...attrs }, d);
      };
      // dlouhý název se na úzké obrazovce zalomí, zůstává ale jedním řádkem textu
      const n = vstup('n', 'Fáze', { rows: 1, class: 'gt-nazev', maxlength: '200' }, 'textarea');
      n.value = u.n;
      const s = vstup('s', 'Začátek', { type: 'date', min: '2000-01-01', max: '2099-12-31' });
      s.value = u.s;
      const w = vstup('w', 'Týdnů', { type: 'number', min: '0', max: '260', step: '1', inputmode: 'numeric' });
      w.value = u.w;
      const kon = h('div', { class: 'gt-konec' }, li);
      h('span', { class: 'gt-popisek', text: 'Končí' }, kon);
      const konecT = h('span', { class: 'gt-datum' }, kon);
      const ukazKonec = () => { konecT.textContent = !u.s ? 'chybí začátek' : u.w ? datumCz(konec(u)) : 'milník'; };
      ukazKonec();
      const poradi = h('div', { class: 'gt-poradi' }, li);
      const ik = (popis, ikona, trida) => { const b = h('button', { type: 'button', class: `jen-ikona ${trida}`, 'aria-label': `${popis}: ${nazev(u)}`, title: popis }, poradi); b.appendChild(CL.ikona(ikona)); return b; };
      const nahoru = ik('Posunout nahoru', 'sipkaVpravo', 'gt-nahoru'), dolu = ik('Posunout dolů', 'sipkaVpravo', 'gt-dolu'), pryc = ik('Odebrat fázi', 'krizek', 'gt-pryc');
      nahoru.disabled = i === 0;
      dolu.disabled = i === data.u.length - 1;
      const pod = h('div', { class: 'gt-pod' }, li);
      const lab = h('label', { class: 'volba gt-hotovo' }, pod);
      const hot = h('input', { type: 'checkbox', 'aria-label': `Hotovo: ${nazev(u)}` }, lab);
      h('span', { text: 'hotovo' }, lab);
      hot.checked = !!u.h;
      if (i < data.u.length - 1) {
        const o = h('button', { type: 'button', class: 'odkazove gt-posun', text: 'Posunout následující o týden', 'aria-label': `Posunout fáze po této o týden: ${nazev(u)}` }, pod);
        o.addEventListener('click', () => {
          const dalsi = data.u.slice(i + 1).filter((x) => !x.h && x.s);
          if (!dalsi.length) { CL.zprava('Po této fázi není žádná, která by šla posunout.'); return; }
          zmen(() => { for (const x of dalsi) x.s = zDne(zacatek(x) + TYDEN); }, `Posunuto o týden: ${CL.tvar(dalsi.length, 'fáze', 'fáze', 'fází')}.`, { i, co: ['gt-posun'] });
        });
      }
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) e.preventDefault(); });
      n.addEventListener('input', () => {
        if (/\n/.test(n.value)) n.value = n.value.replace(/\s*\n\s*/g, ' ');       // vložený text s řádky
        u.n = n.value;
        Formular.roztahni(n);
        nahled();
        uloz();
      });
      s.addEventListener('input', () => { u.s = platny(s.value) ? s.value : ''; ukazKonec(); nahled(); uloz(); });
      w.addEventListener('input', () => { u.w = tyden(w.value); ukazKonec(); nahled(); uloz(); });
      w.addEventListener('change', () => { w.value = u.w; });
      hot.addEventListener('change', () => { if (hot.checked) u.h = 1; else delete u.h; li.classList.toggle('hotova', hot.checked); odZacatku.disabled = odKonce.disabled = !cekajici().length; nahled(); uloz(); });
      const prehod = (kam, co) => { data.u.splice(kam, 0, data.u.splice(i, 1)[0]); radky({ i: kam, co }); uloz(); };
      nahoru.addEventListener('click', () => prehod(i - 1, ['gt-nahoru', 'gt-dolu']));
      dolu.addEventListener('click', () => prehod(i + 1, ['gt-dolu', 'gt-nahoru']));
      pryc.addEventListener('click', () => zmen(() => { data.u.splice(i, 1); }, `Odebráno: ${nazev(u)}.`, { i, co: ['gt-pryc'] }));
    }

    function nahled() {
      graf.kresli();
      kalendar.hidden = !rozvrzene(data).length && !data.o;
      souhrn.innerHTML = '';
      const p = (t, trida) => { if (t) h('p', { class: trida || null, text: t }, souhrn); };
      const d = dnes();
      const pozde = zpetne && cekajici().length > 0 && prvniZacatek() < d;
      if (pozde) {
        const chybi = Math.round((d - prvniZacatek()) / DEN);
        ukazHlaseni(`Plán by musel začít ${datumCz(prvniZacatek())}, tedy před ${CL.tvar(chybi, 'dnem', 'dny', 'dny')}. Zkraťte některé fáze, nechte je běžet současně, nebo zvažte pozdější odevzdání, a pak plán rozvrhněte znovu.`);
      }
      p(vetaOKonci(data));
      stavKonce.textContent = vetaOKonci(data);
      if (pozde) return;                              // plán, který nejde stihnout, se s dneškem nesrovnává
      const ted = bezi(data), po = zpozdene(data);
      if (ted.length) p(`Teď podle plánu běží: ${ted.map(nazev).join('; ')}.`);
      if (po.length) p(`Podle plánu už skončilo, ale není označené jako hotové: ${po.slice(0, 3).map(nazev).join('; ')}${po.length > 3 ? ` a další (${po.length - 3})` : ''}.`);
    }

    // ---------- tlačítka ----------
    const typicke = () => {
      const od = platny(zac.value) ? naDen(zac.value) : pondeli(dnes()), { faze, rada } = typickeFaze(v);
      zmen(() => { zpetne = false; data.u = faze.map(([n, w, z]) => ({ n, s: zDne(od + z * TYDEN), w })); doplnId(data.u); },
        `Vloženo: ${CL.tvar(faze.length, 'fáze', 'fáze', 'fází')}.`);
      ukazHlaseni('Délky fází jsou jen první odhad, upravte je podle sebe.' + rada + (v === 'p' ? '' : ' Etická komise má u žádosti podané na FF UK na posudek až 60 dnů. Pokud její souhlas nepotřebujete, fázi odeberte.'));
      hlaseni.focus();                                // rada k délkám je hned nad první fází; na telefonu se neotevře klávesnice
    };
    const pridejFazi = () => {
      const u = { n: '', s: '', w: 2 };
      const p = data.u[data.u.length - 1];
      u.s = zDne(p && p.s ? zaKoncem(p) : platny(zac.value) ? naDen(zac.value) : pondeli(dnes()));
      data.u.push(u);
      doplnId(data.u);
      radky({ i: data.u.length - 1 });
      uloz();
    };
    const prevzitOdhad = () => {
      const f = fazeZOdhadu(v);
      if (!f) { ukazHlaseni('Odhad časové náročnosti ještě nemá všechno, co je potřeba. Vyplňte v něm hlavně, kolik hodin týdně můžete práci věnovat.'); return; }
      zmen(() => {
        zpetne = false;
        const stare = new Map(data.u.map((u) => [u.n.trim().toLowerCase(), u]));
        data.u = f.map((x) => { const p = stare.get(x.n.toLowerCase()); return p && p.h ? p : { ...x, ...(p ? { i: p.i } : {}) }; });
        doplnId(data.u);
        zaSebou(platny(zac.value) ? naDen(zac.value) : pondeli(dnes()));
      }, 'Fáze a délky jsou převzaté z odhadu.');
      ukazHlaseni('Fáze jdou za sebou. Některé mohou běžet současně, například rozhovory a přepis: změňte jejich začátek.');
      hlaseni.focus();
    };
    CL.tlacitko('Vložit typické fáze', 'kalendar', tlPrazdne, 'hlavni').addEventListener('click', typicke);
    CL.tlacitko('Přidat vlastní fázi', 'plus', tlPrazdne).addEventListener('click', pridejFazi);
    CL.tlacitko('Přidat fázi', 'plus', tl).addEventListener('click', pridejFazi);
    CL.tlacitko('Seřadit za sebou bez překryvů', null, tl).addEventListener('click', () => zmen(() => {
      if (!cekajici().length) return false;
      zpetne = false;
      zaSebou(platny(zac.value) ? naDen(zac.value) : pondeli(dnes()));
      return true;
    }, 'Fáze jdou za sebou od začátku plánu.'));
    if (v === 'k' && maOdhad(v)) for (const kam of [tlPrazdne, tl]) CL.tlacitko('Převzít fáze z odhadu času', 'hodiny', kam).addEventListener('click', prevzitOdhad);
    CL.tlacitko('Nahradit typickými fázemi', null, tl).addEventListener('click', typicke);
    CL.tlacitko('Smazat harmonogram', null, tl).addEventListener('click', () => {
      ulozHned();
      data = { o: '', u: [] };
      const vrat = CL.najednou(v, ulozHned);
      N.zavri();
      CL.zprava('Harmonogram je smazaný.', false, { text: 'Vrátit zpět', fn: vrat });
    });
    odevzdani.addEventListener('input', () => { data.o = platny(odevzdani.value) ? odevzdani.value : ''; ukazHlaseni(''); nahled(); uloz(); });
    zac.addEventListener('input', () => ukazHlaseni(''));

    const stavKonce = h('p', { class: 'gt-stav', 'aria-hidden': 'true' }, pata);   // na telefonu, kde je graf až pod všemi fázemi
    CL.tlacitko('Hotovo', null, pata, 'hlavni').addEventListener('click', () => N.zavri());
    const kalendar = CL.tlacitko('Přidat do kalendáře (.ics)', 'kalendar', pata);
    kalendar.addEventListener('click', () => {
      ulozHned();
      doKalendare(v);
    });
    CL.zprava('');                                    // „Vrátit zpět“ z minulého otevření už k tomuto oknu nepatří
    N.otevri('Harmonogram', box);
    radky();                                          // až v otevřeném okně, kde má diagram šířku
    if (zOdhaduHned) prevzitOdhad();
  }

  // =====================================================================================================
  // Odhad časové náročnosti (kvalitativní verze)
  // =====================================================================================================
  const FAZE_ODHAD = [
    { id: 'resers', n: 'Rešerše a teoretická část', hod: true },
    { id: 'scenar', n: 'Scénář rozhovoru', hod: true },
    { id: 'etika', n: 'Etická komise', cek: true },
    { id: 'pilot', n: 'Pilotní rozhovor', hod: true },
    { id: 'nabor', n: 'Nábor participantů', hod: true, cek: true },
    { id: 'sber', n: 'Rozhovory', vypocet: 'sber' },
    { id: 'prepis', n: 'Přepis', vypocet: 'prepis' },
    { id: 'analyza', n: 'Analýza', vypocet: 'analyza' },
    { id: 'psani', n: 'Psaní výsledků a diskuse', hod: true },
    { id: 'pripominky', n: 'Připomínky vedoucích a úpravy', hod: true, cek: true },
  ];
  const POLE_ODHADU = ['ucast', 'delka', 'priprava', 'prepis', 'analyza', 'tydne'];
  const textO = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, 40) : '');
  /** Data odhadu z listu nebo z odkazu: jen známé klíče, všechno jako text. */
  function cistiOdhad(od) {
    const o = od && typeof od === 'object' ? od : {};
    const cast = (x) => Object.fromEntries(FAZE_ODHAD.map((f) => [f.id, textO(x && typeof x === 'object' ? x[f.id] : '')]).filter(([, t]) => t.trim()));
    return { ...Object.fromEntries(POLE_ODHADU.map((k) => [k, textO(o[k])])), h: cast(o.h), c: cast(o.c) };
  }
  const odhadPrazdny = (o) => !POLE_ODHADU.some((k) => o[k].trim()) && !Object.keys(o.h).length && !Object.keys(o.c).length;

  const rozsah = (s) => {
    const m = String(s || '').replace(/(\d)[ \u00a0](?=\d{3}(?!\d))/g, '$1').replace(/,/g, '.').match(/(\d+(?:\.\d+)?)(?:\s*(?:[-–—]|až|do)\s*(\d+(?:\.\d+)?))?/);
    if (!m) return null;
    const a = Math.min(1e5, parseFloat(m[1])), b = m[2] ? Math.min(1e5, parseFloat(m[2])) : a;
    return [Math.min(a, b), Math.max(a, b)];
  };
  /** Délka v minutách: „60“ → [60, 60], „1–1,5 hodiny“ → [60, 90]. */
  const minutO = (s) => { const r = rozsah(s); return r && (/hod|\d\s*h(\s|$)/i.test(s) ? r.map((x) => x * 60) : r); };
  const fmt = ([a, b]) => (Math.round(a) === Math.round(b) ? `${Math.round(a)}` : `${Math.round(a)}–${Math.round(b)}`);
  // číslo (nebo rozsah „a–b“) se správným tvarem slova podle posledního čísla: 1 týden, 3 týdny, 5 týdnů
  const tvar = (cislo, jeden, dva, pet) => {
    const n = +String(cislo).split('–').pop();
    return `${cislo} ${n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet}`;
  };
  const TYDNY = ['týden', 'týdny', 'týdnů'], HODINY = ['hodina', 'hodiny', 'hodin'], PRI = ['hodině', 'hodinách', 'hodinách'];

  function spocitej(od) {
    const o = cistiOdhad(od);
    const n = rozsah(o.ucast), d = minutO(o.delka), pr = rozsah(o.priprava) || [0, 0], f = rozsah(o.prepis), an = rozsah(o.analyza);
    const radky = [];
    for (const fz of FAZE_ODHAD) {
      let hod = null;
      if (fz.vypocet === 'sber' && n && d) hod = [n[0] * (d[0] / 60 + pr[0]), n[1] * (d[1] / 60 + pr[1])];
      else if (fz.vypocet === 'prepis' && n && d && f) hod = [n[0] * d[0] / 60 * f[0], n[1] * d[1] / 60 * f[1]];
      else if (fz.vypocet === 'analyza' && n && an) hod = [n[0] * an[0], n[1] * an[1]];
      else if (fz.hod) hod = rozsah(o.h[fz.id]);
      const cek = fz.cek ? rozsah(o.c[fz.id]) : null;
      radky.push({ ...fz, hodiny: hod, cekani: cek });
    }
    const soucet = (i) => radky.reduce((s, r) => s + (r.hodiny ? r.hodiny[i] : 0), 0);
    const cekani = (i) => radky.reduce((s, r) => s + (r.cekani ? r.cekani[i] : 0), 0);
    const tydne = rozsah(o.tydne);
    return { radky, hodiny: [soucet(0), soucet(1)], cekani: [cekani(0), cekani(1)], tydne: tydne && tydne[0] > 0 ? tydne : null };
  }
  /** Fáze harmonogramu z odhadu: delší konec rozpětí, zaokrouhleno na celé týdny nahoru. null = odhad na to nestačí. */
  function fazeZOdhadu(v) {
    if (!CL.stav[v].od) return null;
    const r = spocitej(CL.stav[v].od);
    const f = r.radky.filter((x) => x.hodiny || x.cekani);
    if (!r.tydne || !f.length) return null;
    return f.map((x) => ({ n: x.n, s: '', w: tyden(Math.max(1, Math.ceil(Math.max(x.hodiny ? x.hodiny[1] / r.tydne[0] : 0, x.cekani ? x.cekani[1] : 0)))) }));
  }
  /** Souhrn odhadu jednou větou, nebo '' když není co říct. */
  function vetaOOdhadu(od) {
    const r = spocitej(od);
    if (!r.hodiny[1] && !r.cekani[1]) return '';
    return [r.hodiny[1] ? `${tvar(fmt(r.hodiny), ...HODINY)} práce` + (r.tydne ? ` (při ${tvar(fmt(r.tydne), ...PRI)} týdně ` +
      `${tvar(fmt([r.hodiny[0] / r.tydne[1], r.hodiny[1] / r.tydne[0]]), ...TYDNY)})` : '') : '',
    r.cekani[1] ? `${tvar(fmt(r.cekani), ...TYDNY)} čekání` : ''].filter(Boolean).join(' a ');
  }

  /** Odhad umí jen rozhovory a skupiny; hotový odhad se neschovává. */
  const maOdhad = (v) => Scenar.maRozhovory(v) || !!CL.stav[v].od;
  /** Počet participantů a délka rozhovoru v minutách, jak jsou teď v listu; '' když z pole nejdou poznat. */
  function vstupyZListu(v) {
    const ucast = N.hodnota(v, N.vstupPodle(v, 'počet (odhad)')), d = Scenar.delkaRozhovoru(v);
    return { ucast: rozsah(ucast) ? textO(ucast) : '', delka: d ? fmt(d) : '' };
  }

  /** S čím odhad počítá: „12 participantů, 60 min“ */
  function vstupyOdhadu(od) {
    const o = cistiOdhad(od), n = rozsah(o.ucast), d = minutO(o.delka);
    return [n && tvar(fmt(n), 'participant', 'participanti', 'participantů'), d && `${fmt(d)} min`].filter(Boolean).join(', ');
  }

  function odhad(v) {
    const zListu = vstupyZListu(v), o = cistiOdhad(CL.stav[v].od || { ...zListu, prepis: '8–10' });
    let odebrano = false;
    const ulozHned = () => {
      if (odebrano) return;
      const u = { ...o };
      for (const k of POLE_ODHADU) if (!u[k].trim()) delete u[k];
      for (const k of ['h', 'c']) { u[k] = Object.fromEntries(Object.entries(o[k]).filter(([, t]) => t.trim())); if (!Object.keys(u[k]).length) delete u[k]; }
      CL.nastavData(v, 'od', odhadPrazdny(o) ? null : u);
    };
    const uloz = N.prubezne(ulozHned);
    const box = h('div', { class: 'od' });
    h('p', { class: 'poznamka', text: 'Rozhovory, přepis a analýza se dopočítají z počtu participantů a délky rozhovoru, ostatní fáze vyplňte podle sebe. ' +
      'Můžete psát rozpětí, například 20–30. Všechno se ukládá průběžně a tiskne v přílohách.' }, box);
    const m = h('div', { class: 'mrizka-2' }, box);
    const pole = (key, label) => {
      const d = h('div', {}, m);
      h('label', { for: 'od-' + key, text: label }, d);
      const i = h('input', { type: 'text', id: 'od-' + key, autocomplete: 'off' }, d);
      i.value = o[key];
      i.addEventListener('input', () => { o[key] = i.value; i.removeAttribute('aria-invalid'); hlaseni.textContent = ''; prepocti(); uloz(); });
      return i;
    };
    const pUcast = pole('ucast', 'Počet participantů');
    const pDelka = pole('delka', 'Délka rozhovoru v minutách');
    pole('priprava', 'Hodin na domluvu a cestu k jednomu rozhovoru');
    pole('prepis', 'Hodin přepisu na hodinu nahrávky');
    pole('analyza', 'Hodin analýzy na jeden přepis');
    const tydne = pole('tydne', 'Kolik hodin týdně můžete práci věnovat');
    h('p', { class: 'poznamka od-pozn', text: 'Přepis hodiny rozhovoru zabere 8–10 hodin, podrobný přepis až 20 (Coolican, 2024, s. 340). ' +
      'S programem na přepis si změřte vlastní čas při pilotním rozhovoru.' }, box);

    // plán v listu se od odhadu mohl změnit
    const jine = h('p', { class: 'od-pozn od-jine' }, box);
    const jineText = h('span', {}, jine);
    h('button', { type: 'button', class: 'male', text: 'Převzít z listu' }, jine).addEventListener('click', () => {
      for (const [k, i] of [['ucast', pUcast], ['delka', pDelka]]) if (zListu[k]) o[k] = i.value = zListu[k];
      prepocti();
      uloz();
      pUcast.focus();
    });

    h('h3', { text: 'Hodiny práce a čekání' }, box);
    const seznam = h('div', { class: 'od-seznam' }, box);
    const hl = h('div', { class: 'od-radek od-hlava', 'aria-hidden': 'true' }, seznam);
    for (const t of ['Fáze', 'Hodiny práce', 'Týdny čekání']) h('span', { text: t }, hl);
    const bunky = {};
    for (const fz of FAZE_ODHAD) {
      const r = h('div', { class: 'od-radek', role: 'group', 'aria-label': fz.n }, seznam);
      h('div', { class: 'od-nazev', text: fz.n }, r);
      const bunka = (ano, kam, popis, trida) => {
        const d = h('div', { class: trida }, r);
        if (!ano) return d;
        h('label', { for: `od-${kam}-${fz.id}`, text: popis }, d);
        const i = h('input', { type: 'text', id: `od-${kam}-${fz.id}`, autocomplete: 'off', 'aria-label': `${popis}: ${fz.n}` }, d);
        i.value = o[kam][fz.id] || '';
        i.addEventListener('input', () => { o[kam][fz.id] = i.value; prepocti(); uloz(); });
        return d;
      };
      const d = bunka(fz.hod, 'h', 'Hodiny práce', 'od-h');
      if (fz.vypocet) { d.classList.add('od-vypocet'); bunky[fz.id] = h('span', {}, d); }
      bunka(fz.cek, 'c', 'Týdny čekání', 'od-c');
    }
    const vysl = h('div', { class: 'vysledek', role: 'status' }, box);
    const hlaseni = h('p', { class: 'gt-hlaseni', role: 'status' }, box);
    const tl = h('div', { class: 'dialog-tlacitka' }, box);
    h('p', { class: 'poznamka od-pozn', text: 'Coolican, H. (2024). Research methods and statistics in psychology (8th ed.). Routledge.' }, box);
    const pata = h('div', { class: 'lista-akci' }, box);

    function prepocti() {
      const r = spocitej(o), jiny = (a, b) => !!a && String(a) !== String(b);
      const lisi = [jiny(rozsah(zListu.ucast), rozsah(o.ucast)) && `počet participantů ${zListu.ucast}`, jiny(minutO(zListu.delka), minutO(o.delka)) && `délka rozhovoru ${zListu.delka} min`].filter(Boolean);
      jine.hidden = !lisi.length;
      jineText.textContent = `V listu je teď ${lisi.join(' a ')}.`;
      for (const x of r.radky) if (x.vypocet) bunky[x.id].textContent = x.hodiny ? `${fmt(x.hodiny)} h` : 'dopočítá se';
      vysl.innerHTML = '';
      if (!r.hodiny[1]) { h('div', { text: 'Vyplňte počet participantů, délku rozhovoru a hodiny u fází, které znáte.' }, vysl); return; }
      h('div', { class: 'velke', text: `${tvar(fmt(r.hodiny), ...HODINY)} práce` }, vysl);
      if (r.tydne) {
        const pr = [r.hodiny[0] / r.tydne[1], r.hodiny[1] / r.tydne[0]];
        h('div', { text: `Při ${tvar(fmt(r.tydne), ...PRI)} týdně je to ${tvar(fmt(pr), ...TYDNY)} práce` +
          (r.cekani[1] ? `, k tomu ${tvar(fmt(r.cekani), ...TYDNY)} čekání (komise, nábor, připomínky). ` +
            `Kdyby šlo všechno za sebou, celkem ${tvar(fmt([pr[0] + r.cekani[0], pr[1] + r.cekani[1]]), ...TYDNY)}.` : '.') }, vysl);
      } else h('div', { text: 'Doplňte, kolik hodin týdně můžete práci věnovat, a odhad se převede na týdny.' }, vysl);
    }
    prepocti();
    CL.tlacitko('Hotovo', null, pata, 'hlavni').addEventListener('click', () => N.zavri());
    CL.tlacitko('Vytvořit z odhadu harmonogram', 'kalendar', tl).addEventListener('click', () => {
      if (!spocitej(o).tydne) {
        hlaseni.textContent = 'Doplňte, kolik hodin týdně můžete práci věnovat. Bez toho nejde hodiny převést na týdny.';
        tydne.setAttribute('aria-invalid', 'true');
        tydne.focus();
        return;
      }
      if (!spocitej(o).radky.some((x) => x.hodiny || x.cekani)) { hlaseni.textContent = 'Vyplňte aspoň u jedné fáze hodiny práce nebo týdny čekání.'; return; }
      uloz();
      harmonogram(v, true);                           // otevření jiného okna odhad nejdřív uloží
    });
    CL.tlacitko('Smazat odhad', null, tl).addEventListener('click', () => {
      ulozHned();
      odebrano = true;
      const bylo = !!CL.stav[v].od, vrat = CL.najednou(v, () => CL.nastavData(v, 'od', null));
      N.zavri();
      if (bylo) CL.zprava('Odhad je smazaný.', false, { text: 'Vrátit zpět', fn: vrat });
    });
    CL.zprava('');                                    // „Vrátit zpět“ po smazání odhadu by přepsalo, co je teď v okně
    N.otevri('Odhad časové náročnosti', box);
  }

  // =====================================================================================================
  // oddíl v listu a přílohy
  // =====================================================================================================
  const oddily = {};                                  // verze → { graf, veta, prazdny, tlacitko, kalendar, odhad, tlOdhad }
  function sekce(v) {
    const wrap = document.querySelector(`#formular .verze[data-verze="${v}"]`);
    if (!wrap) return;
    const s = h('section', { class: 'cast harmonogram-cast', 'data-verze': v, 'aria-labelledby': `nadpis-${v}-harmonogram` }, wrap);
    const hl = h('div', { class: 'cast-hlava' }, s);
    h('span', { text: 'Harmonogram' }, h('h2', { id: `nadpis-${v}-harmonogram`, tabindex: '-1' }, hl));
    h('p', { class: 'cast-uvod', text: 'Rozvrhněte si fáze práce do termínu odevzdání. Hotové fáze si odškrtnete, a když se něco zdrží, posunete zbytek plánu.' }, s);
    const x = oddily[v] = {};
    x.graf = plocha(s, () => CL.stav[v].gt);
    x.veta = h('p', { class: 'gantt-veta' }, s);
    x.odhad = v === 'k' ? h('p', { class: 'odhad-souhrn' }, s) : null;
    x.prazdny = h('p', { class: 'dag-prazdny gantt-prazdny', text: 'Harmonogram zatím není. Začít můžete typickými fázemi a jejich délky upravit.' }, s);
    const tl = h('div', { class: 'dag-tlacitka' }, s);
    x.tlacitko = CL.tlacitkoNastroje('Vytvořit harmonogram', 'kalendar', tl);
    x.tlacitko.addEventListener('click', () => harmonogram(v));
    if (v === 'k') {
      x.tlOdhad = CL.tlacitkoNastroje('Odhad časové náročnosti', 'hodiny', tl);
      x.tlOdhad.addEventListener('click', () => odhad(v));
    }
    x.kalendar = CL.tlacitko('Přidat do kalendáře (.ics)', 'stahnout', tl);
    x.kalendar.addEventListener('click', () => doKalendare(v));
  }

  function obnov(v) {
    const x = oddily[v];
    if (!x) return;
    const g = cisti(CL.stav[v].gt), ma = rozvrzene(g).length > 0;
    x.graf.box.hidden = !ma;
    x.kalendar.hidden = !ma && !g.o;
    x.prazdny.hidden = ma;
    CL.popisek(x.tlacitko, ma ? 'Upravit harmonogram' : 'Vytvořit harmonogram');
    if (ma) x.graf.kresli();
    const ted = bezi(g);
    x.veta.textContent = [vetaOKonci(g), ted.length ? `Teď podle plánu běží: ${ted.map((u) => `${nazev(u)} (do ${datumCz(konec(u))})`).join('; ')}.` : ''].filter(Boolean).join(' ');
    x.veta.hidden = !x.veta.textContent;
    if (x.odhad) {
      x.tlOdhad.hidden = !maOdhad(v);
      const od = CL.stav[v].od, t = od ? vetaOOdhadu(od) : '', vstupy = vstupyOdhadu(od);
      x.odhad.textContent = t ? `Odhad časové náročnosti${vstupy ? ` (${vstupy})` : ''}: ${t}.` : '';
      x.odhad.hidden = !t;
    }
  }

  function prilohaGantt(v) {
    const g = cisti(CL.stav[v].gt), ukoly = rozvrzene(g);
    if (!ukoly.length) return null;
    const s = h('section');
    h('h2', { text: 'Harmonogram' }, s);
    const svg = svgPrvek('svg', { class: 'gantt-svg', role: 'img' }, s);
    vykresliGantt(svg, g, 700, false, PISMO_TISK);
    const t = h('table', {}, s), hr = h('tr', {}, h('thead', {}, t));
    const maHotove = ukoly.some((u) => u.h);
    for (const x of ['Fáze', 'Od', 'Do', 'Týdnů', maHotove && 'Stav'].filter(Boolean)) h('th', { text: x }, hr);
    const tb = h('tbody', {}, t);
    for (const u of ukoly) {
      const r = h('tr', {}, tb);
      for (const val of [nazev(u), datumCz(zacatek(u)), datumCz(konec(u)), u.w ? String(u.w) : 'milník', ...(maHotove ? [u.h ? 'hotovo' : ''] : [])]) h('td', { text: val }, r);
    }
    h('p', { class: 'meta', text: (g.o ? `Termín odevzdání: ${datumCz(naDen(g.o))}. ` : '') + vetaOKonci(g) }, s);
    return s;
  }

  function prilohaOdhad(v) {
    if (v !== 'k' || !CL.stav[v].od) return null;
    const o = cistiOdhad(CL.stav[v].od), r = spocitej(o), veta = vetaOOdhadu(o);
    if (!veta) return null;
    const s = h('section');
    h('h2', { text: 'Odhad časové náročnosti' }, s);
    const t = h('table', {}, s), hr = h('tr', {}, h('thead', {}, t));
    for (const x of ['Fáze', 'Práce (hodiny)', 'Čekání (týdny)']) h('th', { text: x }, hr);
    const tb = h('tbody', {}, t);
    for (const x of r.radky.filter((y) => y.hodiny || y.cekani)) {
      const rr = h('tr', {}, tb);
      for (const val of [x.n, x.hodiny ? fmt(x.hodiny) : '', x.cekani ? fmt(x.cekani) : '']) h('td', { text: val }, rr);
    }
    const vstupy = [o.ucast && `participanti: ${o.ucast}`, o.delka && `délka rozhovoru: ${o.delka}${/[a-z]/i.test(o.delka) ? '' : ' min'}`,
      o.priprava && `domluva a cesta: ${o.priprava} h na rozhovor`, o.prepis && `přepis: ${o.prepis} h na hodinu nahrávky`,
      o.analyza && `analýza: ${o.analyza} h na přepis`, o.tydne && `${o.tydne} h týdně`].filter(Boolean).join('; ');
    h('p', { text: `Celkem ${veta}.${vstupy ? ` Zadáno: ${vstupy}.` : ''}` }, s);
    if (rozsah(o.prepis)) h('p', { class: 'meta', text: 'Obvyklá doba přepisu: Coolican (2024, s. 340).' }, s);
    return s;
  }

  /** Přehled plánu pro ostatní nástroje: fáze s daty (poslední den včetně), co běží, co se zdrželo, termín odevzdání. */
  function prehled(v) {
    const g = cisti(CL.stav[v].gt);
    const polozka = (u) => ({ nazev: nazev(u), od: zacatek(u), do: konec(u), tydnu: u.w, hotovo: !!u.h });
    return { faze: rozvrzene(g).map(polozka), bezi: bezi(g).map(polozka), zpozdene: zpozdene(g).map(polozka), odevzdani: g.o ? naDen(g.o) : null, veta: vetaOKonci(g) };
  }

  N.registruj({ verze: '*', text: 'Harmonogram', vNabidce: 'Upravit harmonogram', ikona: 'kalendar', poradi: 90, akce: (v) => harmonogram(v) });
  N.registruj({ verze: 'k', text: 'Odhad časové náročnosti', ikona: 'hodiny', poradi: 30, akce: odhad, kdy: maOdhad,
    kotva: (v) => (N.vstupPodle(v, 'délka rozhovoru (min)') || {}).id,
    vysledek: (v) => { const od = CL.stav[v].od, r = spocitej(od), vstupy = vstupyOdhadu(od); return r.hodiny[1] ? `${tvar(fmt(r.hodiny), ...HODINY)} práce${vstupy ? ` (${vstupy})` : ''}` : ''; } });

  CL.modul({
    init() {
      CL.VERZE.forEach(sekce);
      CL.on('nacteno', obnov);
      CL.on('verze', obnov);
      CL.on('zmena', (v, typ) => { if (['gt', 'od', 'c'].includes(typ)) obnov(v); });
      Tisk.priloha(prilohaOdhad);
      Tisk.priloha(prilohaGantt);
    },
  });

  return { harmonogram, odhad, doKalendare, prehled, vykresliGantt, spocitej, ics };
})();
