/* Rešerše: pojmy a hledaná slova → vyhledávací výraz v zápisu databáze, záznam hledání, vložení do listu přehledové práce.
   Stav: CL.stav[v].rs = {
     b: [{ n pojem, s hledaná slova po řádcích nebo s čárkou, m hesla MeSH po řádcích, a hesla APA Thesaurus po řádcích }],
     z: [{ d databáze, v přesný výraz, f filtry, t datum RRRR-MM-DD, n počet výsledků, x: 1 = nepočítat do souhrnu }] }
   Prázdné klíče se neukládají. Uvnitř pojmu OR, mezi pojmy AND.
   Zápis pro databáze (23. 12. 2026; PubMed vyzkoušený dotazy, Scopus podle nápovědy, Web of Science, EBSCOhost a Ovid podle
   úryvků z nápovědy a návodů knihoven, v databázích samotných nevyzkoušené): hvězdička funguje uvnitř uvozovek v PubMedu (před první
   hvězdičkou aspoň 4 znaky, jinak ji bez hlášení vynechá), ve Web of Science, na EBSCOhost (obojí aspoň 3 písmena) a ve
   Scopusu (aspoň 3 písmena, ne u slova s pomlčkou nebo tečkou). Ovid bere slova vedle sebe jako frázi a text v uvozovkách
   doslova, proto se fráze píšou bez uvozovek; v uvozovkách musí být jen ty se slovy and, or, not a use. Google Scholar hvězdičku na konci slova neumí a bere nejvýš 256 znaků. */
'use strict';
window.Reserse = (function () {
  const { h } = CL;
  const N = window.Nastroje;

  window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || [];
  window.ZDROJE_NASTROJU.push(
    ['Záznam hledání:', 'Rethlefsen, M. L., Kirtley, S., Waffenschmidt, S., Ayala, A. P., Moher, D., Page, M. J., Koffel, J. B., & PRISMA-S Group. ' +
      '(2021). PRISMA-S: An extension to the PRISMA statement for reporting literature searches in systematic reviews. Systematic Reviews, 10, Article 39.',
      'https://doi.org/10.1186/s13643-020-01542-z'],
    ['Google Scholar v rešerši:', 'Gusenbauer, M., & Haddaway, N. R. (2020). Which academic search systems are suitable for systematic reviews or ' +
      'meta-analyses? Evaluating retrieval qualities of Google Scholar, PubMed, and 26 other resources. Research Synthesis Methods, 11(2), 181–217.',
      'https://doi.org/10.1002/jrsm.1378'],
    ['Omezení Google Scholar:', 'Li, Z., & Rainer, A. (2022). Academic search engines: Constraints, bugs, and recommendation. arXiv.',
      'https://doi.org/10.48550/arXiv.2211.00361'],
    ['Zápis výrazu v PubMedu:', 'National Library of Medicine. (n.d.). PubMed user guide.', 'https://pubmed.ncbi.nlm.nih.gov/help/'],
    ['Zápis výrazu ve Scopusu:', 'Elsevier. (n.d.). How can I best use the Advanced search?', 'https://www.elsevier.support/scopus/answer/how-can-i-best-use-the-advanced-search'],
    ['Zápis výrazu ve Web of Science:', 'Clarivate. (n.d.). Search rules.', 'https://webofscience.zendesk.com/hc/en-us/articles/25350084904721-Search-Rules'],
    ['Zápis výrazu na EBSCOhost:', 'EBSCO. (n.d.). Searching with wildcards in EDS and EBSCOhost.', 'https://connect.ebsco.com/s/article/Searching-with-Wildcards-in-EDS-and-EBSCOhost'],
    ['Zápis výrazu v Ovidu:', 'Ovid. (n.d.). Advanced search techniques.', 'https://site.ovid.com/help/documentation/osp/en/Content/syntax.htm']);

  // ---------- data ----------
  const slovo = (x, max = 5000) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '').slice(0, max);
  const seznam = (x) => (Array.isArray(x) ? x : []).filter((y) => y && typeof y === 'object' && !Array.isArray(y)).slice(0, 500);
  /** Data z listu se správnými typy (odkaz mohl vzniknout kdekoli). */
  function cti(v) {
    const rs = CL.stav[v].rs || {};
    return {
      b: seznam(rs.b).map((x) => ({ n: slovo(x.n), s: slovo(x.s), m: slovo(x.m), a: slovo(x.a) })),
      z: seznam(rs.z).map((x) => ({ d: slovo(x.d, 200), v: slovo(x.v, 20000), f: slovo(x.f), t: /^\d{4}-\d\d-\d\d$/.test(x.t) ? x.t : '',
        n: slovo(x.n, 20), x: x.x ? 1 : 0 })),
    };
  }
  /** Jen vyplněné položky a klíče; prázdný nástroj = null. */
  function kUlozeni(data) {
    const plne = (x) => Object.fromEntries(Object.entries(x).filter(([, val]) => (typeof val === 'string' ? val.trim() : val)));
    const b = data.b.map(plne).filter((x) => Object.keys(x).length);
    const z = data.z.map(plne).filter((x) => x.d || x.v || x.f || x.n);
    return b.length || z.length ? { ...(b.length ? { b } : {}), ...(z.length ? { z } : {}) } : null;
  }

  const jednou = (pole) => { const bylo = new Set(); return pole.filter((x) => x && !bylo.has(x.toLowerCase()) && bylo.add(x.toLowerCase())); };
  /** Hledaná slova: po řádcích, s čárkou, středníkem nebo OR; bez uvozovek, závorek a značek polí, ty doplní stránka. */
  const slova = (t) => jednou(slovo(t).split(/[\n,;]+|\s+OR\s+/).map((x) => x.replace(/\[[^\]]*\]/g, ' ').replace(/[„“”"«»(){}[\]|]/g, ' ')
    .replace(/[’‘`´]/g, "'").replace(/\*{2,}/g, '*').replace(/\s+/g, ' ').trim().replace(/^(OR|AND)\s+/, '')).filter((x) => /[^\s*]/.test(x)));
  /** Hesla z tezauru: po řádcích, čárka i závorka mohou být součást hesla. */
  const hesla = (t) => jednou(slovo(t).split(/[\n;]+/).map((x) => x.replace(/\[[^\]]*\]/g, ' ').replace(/[„“”"]/g, ' ').replace(/\/\s*$/, '')
    .replace(/\s+/g, ' ').trim()));

  // ---------- zápis pro jednotlivé databáze ----------
  const sUvozovkami = (x) => (/\s/.test(x) ? `"${x}"` : x);
  const vZavorce = (pole, spojka = ' OR ') => (pole.length > 1 ? `(${pole.join(spojka)})` : pole[0] || '');
  const ovidSlovo = (x) => (/[/.]|\b(and|or|not|use|adj\d*)(?![\w*])/i.test(x) ? `"${x}"` : x);
  const maHvezdu = (x) => x.includes('*');
  /** Slova, která mají před hvězdičkou méně než n písmen (fraze = počítá se celá fráze, tak to dělá PubMed). */
  const malo = (pole, n, fraze) => pole.filter((x) => (fraze ? [x] : x.split(' ')).some((y) => maHvezdu(y) && y.indexOf('*') < n));
  const vycet = (pole) => pole.join(', ');
  const tri = (jmeno) => (s) => { const m = malo(s, 3); return m.length ? [`${jmeno} potřebuje před hvězdičkou aspoň 3 písmena: ${vycet(m)}.`] : []; };

  /* blok(s slova, m MeSH, a APA) → část výrazu za jeden pojem ('' = pojem se do výrazu nedostane); kam = kam výraz vložit;
     jak = co se v databázi chová jinak; pozor(s, vyraz) = upozornění ke slovům, která tahle databáze nezvládne; role = políčko v listu */
  const DATABAZE = [
    { k: 'pubmed', nazev: 'PubMed', role: 'db-PubMed', hesla: 'm', spojka: ' AND ',
      blok: (s, m) => vZavorce([...s.map((x) => `${sUvozovkami(x)}[tiab]`), ...m.map((x) => `"${x}"[mh]`)]),
      kam: 'Vložte do hledacího pole.',
      jak: 'Hvězdička funguje i uvnitř uvozovek. Jak PubMed výraz pochopil, ukáže stránka Advanced ve sloupci Details.',
      pozor: (s) => { const x = malo(s, 4, true); return x.length ? [`PubMed potřebuje před hvězdičkou aspoň 4 písmena, jinak ji bez upozornění vynechá: ${vycet(x)}.`] : []; } },
    { k: 'wos', nazev: 'Web of Science', role: 'db-Web of Science', spojka: ' AND ',
      blok: (s) => (s.length ? `TS=(${s.map(sUvozovkami).join(' OR ')})` : ''),
      kam: 'Vložte v Advanced Search do pole Query Preview.',
      jak: 'Hvězdička funguje i uvnitř uvozovek. Uvozovky vypnou hledání jiných tvarů slova, které databáze jinak přidává sama.',
      pozor: tri('Web of Science') },
    { k: 'scopus', nazev: 'Scopus', role: 'db-Scopus', spojka: ' AND ',
      blok: (s) => (s.length ? `TITLE-ABS-KEY(${s.map(sUvozovkami).join(' OR ')})` : ''),
      kam: 'Vložte v Advanced document search.',
      jak: 'V uvozovkách Scopus najde i množné číslo a hvězdička v nich funguje. Ve složených závorkách {} by hledal přesný zápis i s hvězdičkou.',
      pozor: (s) => {
        const x = s.filter((y) => y.split(' ').some((z) => maHvezdu(z) && /[-.]/.test(z)));
        return [...tri('Scopus')(s), ...(x.length ? [`Scopus neumí hvězdičku ve slově s pomlčkou nebo tečkou, vypište celé tvary: ${vycet(x)}.`] : [])];
      } },
    { k: 'ebsco', nazev: 'PsycINFO (EBSCOhost)', role: 'db-PsycINFO', hesla: 'a', spojka: ' AND ',
      blok: (s, m, a) => {
        const t = s.map(sUvozovkami), z = t.length > 1 ? `(${t.join(' OR ')})` : t[0];
        const casti = [...(t.length ? [`TI ${z}`, `AB ${z}`] : []), ...a.map((x) => `DE "${x}"`)];
        return vZavorce(casti);
      },
      kam: 'Vložte v Advanced Search do prvního pole a výběr pole vedle něj nechte beze změny.',
      jak: 'Uvozovky drží slova u sebe a hvězdička v nich funguje.',
      pozor: tri('EBSCOhost') },
    { k: 'ovid', nazev: 'PsycINFO (Ovid)', role: 'db-PsycINFO', hesla: 'a', spojka: ' and ',
      blok: (s, m, a) => {
        const t = s.map(ovidSlovo);
        const casti = [...(t.length ? [`${vZavorce(t, ' or ')}.ti,ab.`] : []), ...a.map((x) => `${/[(),]|\b(and|or|not|use)\b/i.test(x) ? `"${x}"` : x}/`)];
        return vZavorce(casti, ' or ');
      },
      kam: 'Vložte v Advanced Search a vypněte Map Term to Subject Heading.',
      jak: 'Slova vedle sebe hledá Ovid jako frázi i bez uvozovek, jen fráze se slovy and, or, not a use v nich být musí. Text v uvozovkách ' +
        'bere doslova, hvězdička by v nich nefungovala.',
      pozor: (s) => { const x = s.filter((y) => maHvezdu(y) && ovidSlovo(y) !== y); return x.length ? [`Hvězdička v uvozovkách tady nebude fungovat, vypište celé tvary: ${vycet(x)}.`] : []; } },
    { k: 'scholar', nazev: 'Google Scholar', role: 'db-Google Scholar', spojka: ' ',
      blok: (s) => vZavorce(s.filter((x) => !maHvezdu(x)).map(sUvozovkami)),
      kam: 'Vložte do hledacího pole.',
      jak: 'Nefunguje tu hvězdička na konci slova, hesla z tezaurů ani hledání jen v abstraktu. Výraz smí mít nejvýš 256 znaků a výsledků ' +
        'se ukáže nejvýš 1\u00a0000. Hodí se jako doplněk k odborné databázi.',
      pozor: (s, vyraz) => {
        const x = s.filter(maHvezdu);
        return [x.length ? `Ve výrazu chybí slova s hvězdičkou, vypište k nim i celé tvary: ${vycet(x)}.` : '',
          vyraz.length > 256 ? `Výraz má ${vyraz.length} znaků, Google Scholar jich bere nejvýš 256. Zkraťte ho nebo hledání rozdělte.` : ''].filter(Boolean);
      } },
  ];
  const databaze = (k) => DATABAZE.find((x) => x.k === k);

  /** Výraz pro databázi po řádcích (řádek = pojem); chybi = pojmy, které se do výrazu nedostaly. */
  function slozVyraz(k, bloky) {
    const db = databaze(k), radky = [], chybi = [];
    for (const b of bloky) {
      const cast = db.blok(slova(b.s), db.hesla === 'm' ? hesla(b.m) : [], db.hesla === 'a' ? hesla(b.a) : []);
      if (cast) radky.push(cast); else if (slova(b.s).length || hesla(b.m).length || hesla(b.a).length) chybi.push(b);
    }
    return { radky, vyraz: radky.join(db.spojka), chybi };
  }

  // ---------- souhrn záznamu ----------
  /** Počet výsledků jako číslo („1 240“, „1,240“ i „1.240“ → 1240), nebo null. */
  const pocet = (n) => { const x = String(n).replace(/(\d)[\s.,](?=\d{3}(?!\d))/g, '$1').trim(); return /^\d{1,9}$/.test(x) ? parseInt(x, 10) : null; };
  const datumCesky = (t) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(t); return m ? `${+m[3]}. ${+m[2]}. ${m[1]}` : ''; };
  const sMezerami = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  const dnes = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function souhrn(z) {
    const r = z.filter((x) => !x.x && (x.d.trim() || x.v.trim()));
    const jmena = r.map((x) => x.d.trim()).filter(Boolean), male = jmena.map((x) => x.toLowerCase());
    return { r, celkem: r.reduce((s, x) => s + (pocet(x.n) || 0), 0), bezPoctu: r.filter((x) => pocet(x.n) === null).length,
      posledni: r.map((x) => x.t).sort().pop() || '', databazi: new Set(male).size, dvakrat: jednou(jmena.filter((x, i) => male.indexOf(male[i]) !== i)) };
  }

  // ---------- okno nástroje ----------
  function otevriReserse(v) {
    const data = cti(v), idListu = CL.stav[v].i;
    if (!data.b.length) data.b.push({ n: '', s: '', m: '', a: '' }, { n: '', s: '', m: '', a: '' });
    const uloz = N.prubezne(() => { if (!idListu || CL.stav[v].i === idListu) CL.nastavData(v, 'rs', kUlozeni(data)); });
    const naListu = DATABAZE.find((x) => v === 'p' && CL.stav.p.c.has(CL.D.role.p[x.role]));
    let vybrana = (naListu || DATABAZE[0]).k;
    let poradi = 0;                                  // jedinečná id polí v okně

    const box = h('div', { class: 'rs' });
    h('h3', { text: 'Pojmy a hledaná slova' }, box);
    h('p', { class: 'poznamka', text: 'Rozložte otázku na pojmy a ke každému napište slova, která se v článcích používají: anglicky, i se synonymy, zkratkami ' +
      'a oběma pravopisy (behavior, behaviour). Slova jednoho pojmu spojí OR, pojmy mezi sebou AND. Hvězdička nahradí konec slova: adolescen* najde ' +
      'adolescent i adolescence.' }, box);
    const bloky = h('div', { class: 'rs-bloky' }, box);
    const pridatPojem = CL.tlacitko('Přidat pojem', 'plus', box);

    h('h3', { text: 'Výraz pro databázi' }, box);
    const volby = h('fieldset', { class: 'radek rs-volby' }, box);
    h('legend', { class: 'sr', text: 'Databáze' }, volby);
    const volbyBox = h('div', { class: 'volby' }, volby);
    const pocty = {};
    for (const db of DATABAZE) {
      const lab = h('label', { class: 'volba' }, volbyBox);
      const r = h('input', { type: 'radio', name: 'rs-databaze', value: db.k }, lab);
      r.checked = db.k === vybrana;
      h('span', { text: db.nazev }, lab);
      pocty[db.k] = h('span', { class: 'rs-pocet' }, lab);
      r.addEventListener('change', () => { vybrana = db.k; ukazVyraz(); });
    }
    const vyrazBox = h('div', { class: 'rs-karta' }, box);

    h('h3', { text: 'Záznam hledání' }, box);
    h('p', { class: 'poznamka', text: 'Ke každému hledání patří přesný výraz, filtry, datum a počet výsledků. Podle záznamu půjde hledání zopakovat a popsat v metodě.' }, box);
    const zaznam = h('div', { class: 'rs-zaznam' }, box);
    const souhrnBox = h('div', { class: 'vysledek', role: 'status', hidden: true }, box);
    const rucne = CL.tlacitko('Přidat jiné hledání', 'plus', box);
    const jmenaDb = h('datalist', { id: 'rs-databaze-jmena' }, box);
    for (const x of [...DATABAZE.map((y) => y.nazev), 'ERIC', 'CINAHL', 'ProQuest', 'Cochrane Library', 'Theses.cz']) h('option', { value: x }, jmenaDb);

    const pata = h('div', { class: 'lista-akci' }, box);
    const hotovo = h('button', { type: 'button', class: v === 'p' ? null : 'hlavni', text: 'Hotovo' });
    if (v === 'p') h('button', { type: 'button', class: 'hlavni', text: 'Vložit do listu' }, pata).addEventListener('click', vlozDoListu);
    pata.appendChild(hotovo);
    hotovo.addEventListener('click', N.zavri);

    /** Pole s popiskem; zmena(hodnota) se zavolá při psaní. */
    function pole(rodic, popisek, hodnota, zmena, attrs = {}, tag = 'input') {
      const d = h('div', { class: attrs.trida || null }, rodic), id = `rs-${poradi++}`;
      h('label', { for: id, text: popisek }, d);
      const el = h(tag, { id, spellcheck: tag === 'textarea' ? 'false' : null, autocomplete: tag === 'input' ? 'off' : null, ...(tag === 'input' ? { type: 'text' } : {}), ...attrs, trida: null }, d);
      el.value = hodnota;
      el.addEventListener('input', () => { if (tag === 'textarea') Formular.roztahni(el); zmena(el.value); uloz(); });
      return el;
    }
    const odebrat = (rodic, popis, fn) => {
      const b = h('button', { type: 'button', class: 'jen-ikona rs-pryc', 'aria-label': popis, title: popis }, rodic);
      b.appendChild(CL.ikona('krizek'));
      b.addEventListener('click', fn);
    };

    // ---------- pojmy ----------
    function kresliBloky(fokus) {
      bloky.innerHTML = '';
      data.b.forEach((b, i) => {
        if (i) h('p', { class: 'rs-a', text: 'AND' }, bloky);
        const k = h('div', { class: 'nastroj-karta rs-pojem', role: 'group', 'aria-label': `Pojem ${i + 1}` }, bloky);
        const m = h('div', { class: 'rs-pojem-pole' }, k);
        const vlevo = h('div', {}, m);
        pole(vlevo, `Pojem ${i + 1} (označení jen pro vás)`, b.n, (x) => { b.n = x; });
        const det = h('details', { class: 'rs-hesla' }, vlevo);
        h('summary', { text: 'Hesla z tezaurů' }, det);
        det.open = !!(b.m || b.a);
        h('p', { class: 'poznamka', text: 'Heslo přiděluje databáze podle obsahu článku, najde proto i texty, které používají jiná slova. Opište ho přesně, každé na nový řádek.' }, det);
        const mesh = pole(det, 'MeSH (pro PubMed)', b.m, (x) => { b.m = x; ukazVyraz(); }, { rows: 1 }, 'textarea');
        const apa = pole(det, 'APA Thesaurus (pro PsycINFO)', b.a, (x) => { b.a = x; ukazVyraz(); }, { rows: 1 }, 'textarea');
        det.addEventListener('toggle', () => [mesh, apa].forEach(Formular.roztahni));
        const s = pole(m, 'Hledaná slova, každé na nový řádek', b.s, (x) => { b.s = x; upozorni(); ukazVyraz(); }, { rows: 4 }, 'textarea');
        const up = h('div', { class: 'rs-upozorneni', role: 'status' }, s.parentNode);
        const upozorni = () => {
          const sl = slova(b.s), t = [];
          const cesky = sl.filter((x) => /[áčďéěíňóřšťúůýž]/i.test(x)), and = sl.filter((x) => /\s(AND|NOT)\s/.test(x)), jine = sl.filter((x) => /[?$#]/.test(x)), zacatek = sl.filter((x) => /(^|\s)\*/.test(x));
          if (cesky.length) t.push(`Mezinárodní databáze hledají v angličtině. S českou diakritikou je tu: ${vycet(cesky)}.`);
          if (and.length) t.push(`Slova spojená AND patří do dvou pojmů: ${vycet(and)}.`);
          if (jine.length) t.push(`Znaky ?, $ a # znamenají v každé databázi něco jiného. Vypište oba pravopisy: ${vycet(jine)}.`);
          if (zacatek.length) t.push(`Hvězdička na začátku slova ve většině databází nefunguje: ${vycet(zacatek)}.`);
          const text = t.join('\n');
          if (up.dataset.text === text) return;                          // čtečka nehlásí totéž po každém písmenu
          up.dataset.text = text;
          up.innerHTML = '';
          for (const x of t) h('p', { class: 'upozorneni-otazky', text: x }, up);
        };
        upozorni();
        if (data.b.length > 1) odebrat(k, `Odebrat pojem ${i + 1}`, () => {
          data.b.splice(i, 1);
          uloz();
          kresliBloky(Math.min(i, data.b.length - 1));
          if (b.n || b.s || b.m || b.a) CL.zprava('Pojem je odebraný.', false, { text: 'Vrátit zpět', fn: () => { data.b.splice(i, 0, b); uloz(); kresliBloky(i); } });
        });
      });
      bloky.querySelectorAll('textarea').forEach(Formular.roztahni);
      if (fokus !== undefined) bloky.querySelectorAll('.rs-pojem')[fokus].querySelector('input').focus();
      ukazVyraz();
    }
    pridatPojem.addEventListener('click', () => { data.b.push({ n: '', s: '', m: '', a: '' }); kresliBloky(data.b.length - 1); });

    // ---------- výraz ----------
    function ukazVyraz() {
      const db = databaze(vybrana), { radky, vyraz, chybi } = slozVyraz(vybrana, data.b);
      vyrazBox.innerHTML = '';
      if (!radky.length && !chybi.length) { h('p', { class: 'poznamka', text: 'Výraz se tu složí, až k některému pojmu napíšete hledaná slova.' }, vyrazBox); return; }
      if (radky.length) {
        const p = h('div', { class: 'rs-vyraz', role: 'region', 'aria-label': `Výraz pro ${db.nazev}` }, vyrazBox);
        radky.forEach((r, i) => {
          const d = h('div', {}, p);
          if (i && db.spojka.trim()) h('b', { text: db.spojka.trim() + ' ' }, d);
          h('span', { text: r }, d);
        });
        const tl = h('div', { class: 'dialog-tlacitka' }, vyrazBox);
        CL.tlacitko('Zkopírovat výraz', 'kopirovat', tl, 'hlavni').addEventListener('click', () => kopiruj(vyraz));
        CL.tlacitko('Zapsat hledání', 'zapis', tl).addEventListener('click', () => pridejHledani({ d: db.nazev, v: vyraz }));
      }
      const pozor = db.pozor(jednou(data.b.flatMap((b) => slova(b.s))), vyraz);
      if (chybi.length) {
        const jmena = chybi.map((b) => b.n.trim() || `pojem ${data.b.indexOf(b) + 1}`);
        pozor.unshift(`Ve výrazu ${chybi.length > 1 ? 'chybí celé pojmy' : 'chybí celý pojem'}: ${vycet(jmena)}. ${chybi.length > 1 ? 'Nemají' : 'Nemá'} slova, která jde v databázi ${db.nazev} použít.`);
      }
      for (const x of pozor) h('p', { class: 'upozorneni-otazky', text: x }, vyrazBox);
      h('p', { class: 'poznamka', text: `${db.kam} ${db.jak}` }, vyrazBox);
    }
    async function kopiruj(text) {
      if (await CL.doSchranky(text)) CL.zprava('Výraz je zkopírovaný.'); else CL.zprava('Výraz se nepodařilo zkopírovat. Označte ho a zkopírujte ručně.', true);
    }

    // ---------- záznam ----------
    function kresliZaznam(otevrit, naPocet) {
      zaznam.innerHTML = '';
      data.z.forEach((x, i) => {
        const det = h('details', { class: 'nastroj-karta rs-hledani' }, zaznam);
        det.open = otevrit === i;
        const sum = h('summary', {}, det);
        const nadpis = h('span', { class: 'rs-hledani-n' }, sum), pod = h('span', { class: 'rs-hledani-v' }, sum);
        const popis = () => {
          const n = pocet(x.n);
          nadpis.textContent = [x.d.trim() || 'Databáze není vyplněná', datumCesky(x.t), n === null ? 'chybí počet výsledků' : `${sMezerami(n)} ${CL.tvar(n, 'výsledek', 'výsledky', 'výsledků').split(' ')[1]}`,
            x.x ? 'mimo souhrn' : ''].filter(Boolean).join(' · ');
          pod.textContent = x.v;
          ukazSouhrn();
        };
        const m = h('div', { class: 'mrizka-2' }, det);
        pole(m, 'Databáze', x.d, (y) => { x.d = y; popis(); }, { list: 'rs-databaze-jmena' });
        pole(m, 'Datum hledání', x.t, (y) => { x.t = y; popis(); }, { type: 'date' });
        const n = pole(m, 'Počet výsledků', x.n, (y) => { x.n = y; popis(); }, { inputmode: 'numeric' });
        const ta = pole(det, 'Přesný výraz, jak jste ho zadal/a', x.v, (y) => { x.v = y; popis(); }, { rows: 2, class: 'rs-kod' }, 'textarea');
        pole(det, 'Filtry', x.f, (y) => { x.f = y; popis(); }, { placeholder: 'např. roky vydání, jazyk, typ dokumentu' });
        const dole = h('div', { class: 'dialog-tlacitka rs-hledani-dole radek' }, det);
        const lab = h('label', { class: 'volba' }, dole);
        const c = h('input', { type: 'checkbox' }, lab);
        h('span', { text: 'Počítat do souhrnu' }, lab);
        c.checked = !x.x;
        c.addEventListener('change', () => { x.x = c.checked ? 0 : 1; popis(); uloz(); });
        CL.tlacitko('Zkopírovat výraz', 'kopirovat', dole).addEventListener('click', () => kopiruj(x.v));
        h('button', { type: 'button', text: 'Odebrat' }, dole).addEventListener('click', () => {
          data.z.splice(i, 1);
          uloz();
          kresliZaznam();
          const dalsi = zaznam.querySelectorAll('summary');
          (dalsi[Math.min(i, dalsi.length - 1)] || rucne).focus();
          CL.zprava('Hledání je ze záznamu odebrané.', false, { text: 'Vrátit zpět', fn: () => { data.z.splice(i, 0, x); uloz(); kresliZaznam(i); zaznam.querySelectorAll('summary')[i].focus(); } });
        });
        det.addEventListener('toggle', () => { if (det.open) Formular.roztahni(ta); });
        popis();
        if (otevrit === i) { Formular.roztahni(ta); (naPocet ? n : m.querySelector('input')).focus(); }
      });
      ukazSouhrn();
    }
    function ukazSouhrn() {
      const s = souhrn(data.z);
      for (const db of DATABAZE) {
        const n = data.z.filter((x) => x.d.trim().toLowerCase() === db.nazev.toLowerCase()).length;
        pocty[db.k].textContent = n ? `zapsáno ${n}×` : '';
      }
      souhrnBox.hidden = !s.r.length;
      const radky = [];
      if (s.r.length) {
        if (s.bezPoctu < s.r.length) radky.push(`Nalezeno celkem ${sMezerami(s.celkem)} ${CL.tvar(s.celkem, 'záznam', 'záznamy', 'záznamů').split(' ')[1]} před odstraněním duplicit (${CL.tvar(s.databazi, 'databáze', 'databáze', 'databází')}).`);
        if (s.posledni) radky.push(`Poslední hledání: ${datumCesky(s.posledni)}.`);
        if (s.bezPoctu) radky.push(`Bez počtu výsledků: ${CL.tvar(s.bezPoctu, 'hledání', 'hledání', 'hledání')}.`);
        if (s.dvakrat.length) radky.push(`Víckrát je v souhrnu ${vycet(s.dvakrat)}. Pokud novější hledání nahradilo starší, starší do souhrnu nepočítejte.`);
      }
      const text = radky.join('\n');
      if (souhrnBox.dataset.text === text) return;
      souhrnBox.dataset.text = text;
      souhrnBox.innerHTML = '';
      radky.forEach((x, i) => h('p', { class: i > 1 ? 'poznamka' : null, text: x }, souhrnBox));
    }
    function pridejHledani(x) {
      data.z.push({ d: '', v: '', f: '', n: '', x: 0, t: dnes(), ...x });
      uloz();
      kresliZaznam(data.z.length - 1, !!x.v);
    }
    rucne.addEventListener('click', () => pridejHledani({}));

    // ---------- vložení do listu přehledové práce ----------
    async function vlozDoListu() {
      const role = CL.D.role.p, s = souhrn(data.z), zmeny = [], list = CL.stav.p;
      const pridej = (jmeno, id, hodnota) => { if (id && hodnota && (CL.stav.p.t[id] || '').trim() !== hodnota) zmeny.push({ jmeno, id, hodnota, stare: CL.stav.p.t[id] || '' }); };
      // bez záznamu hledání se vloží výraz pro databázi vybranou v okně a pro databáze označené v listu; PsycINFO jen pro jednu platformu
      const jinaPlatforma = vybrana === 'ovid' ? 'ebsco' : 'ovid';
      const vyrazy = s.r.length ? s.r.filter((x) => x.v.trim()).map((x) => [x.d.trim(), x.v.trim()]) :
        DATABAZE.filter((db) => db.k === vybrana || (db.k !== jinaPlatforma && CL.stav.p.c.has(role[db.role]))).map((db) => [db.nazev, slozVyraz(db.k, data.b).vyraz]).filter((x) => x[1]);
      if (!vyrazy.length && !s.r.length) { CL.zprava('Zatím není co vložit. Napište hledaná slova, nebo zapište hledání.', true); return; }
      pridej('vyhledávací výraz', role.vyraz, vyrazy.map(([d, x]) => (d ? `${d}: ${x}` : x)).join('\n'));
      pridej('datum posledního hledání', role.datum, datumCesky(s.posledni));
      if (s.r.length && !s.bezPoctu) pridej('nalezeno', role.nalezeno, String(s.celkem));
      // databáze, ve kterých se hledalo, se v listu i označí; jména mimo nabídku jdou do pole „jiná“
      const pouzite = [...new Set(vyrazy.concat(s.r.map((x) => [x.d.trim()])).map(([d]) => d).filter(Boolean))];
      const vNabidce = (d) => DATABAZE.find((db) => db.nazev.toLowerCase() === d.toLowerCase() || db.role.slice(3).toLowerCase() === d.toLowerCase());
      const oznacit = [...new Set(pouzite.map(vNabidce).filter(Boolean).map((db) => role[db.role]))].filter((id) => id && !CL.stav.p.c.has(id));
      const jina = role['db-jina'], jineTed = ((jina && CL.stav.p.t[jina]) || '').trim();
      const jine = jina ? pouzite.filter((d) => !vNabidce(d) && d.length <= 80 && !jineTed.toLowerCase().includes(d.toLowerCase())) : [];
      const bezPoctu = s.bezPoctu ? ' Počet nalezených záznamů se vloží, až bude vyplněný u všech hledání v souhrnu.' : '';
      if (!zmeny.length && !oznacit.length && !jine.length) { CL.zprava(`V listu už tyto údaje jsou.${bezPoctu}`); return; }
      const prepsat = zmeny.filter((x) => x.stare.trim());
      if (prepsat.length && !(await CL.potvrd({ nadpis: 'Přepsat údaje v listu?', ano: 'Přepsat',
        text: `V listu už je vyplněné: ${vycet(prepsat.map((x) => (x.stare.length < 40 ? `${x.jmeno} (${x.stare.trim()})` : x.jmeno)))}. Přepíše se to údaji z rešerše. Přepsání půjde vrátit.` }))) return;
      if (CL.stav.p !== list) return;               // mezitím se otevřel jiný list
      if (jine.length) zmeny.push({ id: jina, hodnota: [jineTed, ...jine].filter(Boolean).join(', ') });
      const vrat = CL.najednou('p', () => {
        for (const x of zmeny) CL.nastavText('p', x.id, x.hodnota);
        for (const id of oznacit) CL.nastavCheck('p', id, true);
      });
      const proCo = s.r.length ? '' : ` pro ${vyrazy.map(([d]) => d).join(', ').replace(/, ([^,]*)$/, ' a $1')}`;      // bez záznamu není vidět, čí výraz se vložil
      const vlozeno = [...zmeny.filter((x) => x.jmeno).map((x) => x.jmeno + (x.id === role.vyraz ? proCo : '')), ...(oznacit.length + jine.length ? ['databáze'] : [])];
      CL.zprava(`Do listu je vloženo: ${vycet(vlozeno)}.${bezPoctu}`, false, { text: 'Vrátit zpět', fn: vrat });
    }

    N.otevri('Rešerše', box, () => CL.zprava(''));   // „Vrátit zpět“ platí jen v otevřeném okně
    kresliBloky();
    kresliZaznam();
  }

  // ---------- příloha k tisku: pojmy a záznam hledání s přesnými výrazy ----------
  function priloha(v) {
    const data = kUlozeni(cti(v));
    if (!data) return null;
    const s = h('section', { class: 'rs-tisk' });
    h('h2', { text: 'Rešerše' }, s);
    const tabulka = (hlavicky, radky, trida) => {
      const t = h('table', { class: trida }, s), hr = h('tr', {}, h('thead', {}, t)), tb = h('tbody', {}, t);
      for (const x of hlavicky) h('th', { text: x }, hr);
      for (const r of radky) { const tr = h('tr', {}, tb); for (const x of r) h('td', { text: x || '' }, tr); }
    };
    if (data.b) {
      const sHesly = data.b.some((b) => b.m || b.a);
      h('p', { class: 'meta', text: 'Pojmy a hledaná slova (slova jednoho pojmu spojuje OR, pojmy AND)' }, s);
      tabulka(['Pojem', 'Hledaná slova', ...(sHesly ? ['Hesla z tezaurů'] : [])], data.b.map((b) => [b.n || '', slova(b.s).join(', '),
        ...(sHesly ? [[hesla(b.m).length && `MeSH: ${hesla(b.m).join('; ')}`, hesla(b.a).length && `APA Thesaurus: ${hesla(b.a).join('; ')}`].filter(Boolean).join('\n')] : [])]), 'rs-t-pojmy');
    }
    if (data.z) {
      const c = cti(v).z, su = souhrn(c);
      h('p', { class: 'meta', text: 'Záznam hledání' }, s);
      tabulka(['Databáze', 'Datum', 'Přesný výraz a filtry', 'Výsledky'], c.filter((x) => x.d || x.v || x.f || x.n).map((x) => [x.d, datumCesky(x.t),
        [x.v.trim(), x.f.trim() && `Filtry: ${x.f.trim()}`].filter(Boolean).join('\n'), (pocet(x.n) === null ? x.n : sMezerami(pocet(x.n))) + (x.x ? ' (mimo souhrn)' : '')]), 'rs-t-zaznam');
      if (su.r.length && !su.bezPoctu) h('p', { text: `Nalezeno celkem před odstraněním duplicit: ${sMezerami(su.celkem)}.` }, s);
    }
    return s;
  }

  N.registruj({ verze: '*', text: 'Rešerše', ikona: 'lupa', akce: otevriReserse, poradi: 15, tlacitko: 'Sestavit výraz a zapsat hledání',
    kotva: (v) => (v === 'p' ? CL.D.role.p.vyraz : null),
    vysledek: (v) => {
      const d = cti(v), s = souhrn(d.z), n = d.b.filter((b) => slova(b.s).length).length;
      if (s.r.length) return `${CL.tvar(s.r.length, 'hledání', 'hledání', 'hledání')} v záznamu${s.posledni ? `, poslední ${datumCesky(s.posledni)}` : ''}`;
      return n ? CL.tvar(n, 'pojem', 'pojmy', 'pojmů') : '';
    } });
  CL.modul({ init() { Tisk.priloha(priloha); } });
  return { otevri: otevriReserse, cti, slozVyraz, souhrn, slova, DATABAZE };
})();
