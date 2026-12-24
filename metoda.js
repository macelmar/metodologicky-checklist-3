/* Podklady pro kapitolu Metoda (q, k) a pro popis rešerše (p). Okno seřadí vlastní texty z listu pod nadpisy kapitoly, věty
   skládá jen z čísel a označených možností, vypíše, co chybí (s odkazem na pole), a podklady zkopíruje nebo uloží pro Word.
   Pořadí údajů: JARS-Quant (Appelbaum et al., 2018), JARS-Qual (Levitt et al., 2018), PRISMA 2020 (Page et al., 2021).
   Nadpisy podle designu (podmínky, překlad nástroje, metaanalýza…) se ukážou, jen když pod nimi něco je nebo chybí.
   Nic neukládá do stavu. Nové pole listu, které tu nemá vlastní pravidlo, se zařadí samo podle oddílu (ODDIL_CAST). */
'use strict';
window.Metoda = (function () {
  const { h } = CL;
  const N = window.Nastroje;

  const NAZEV = { q: 'Podklady pro kapitolu Metoda', k: 'Podklady pro kapitolu Metoda', p: 'Podklady pro popis rešerše' };
  // [id, nadpis, 1 = nadpis jen podle designu]
  const OSNOVA = {
    q: [['design', 'Design'], ['puvod', 'Zdroj dat', 1], ['soubor', 'Výzkumný soubor'], ['podminky', 'Experimentální podmínky', 1], ['intervence', 'Intervence', 1],
      ['nastroj', 'Ověřovaný nástroj', 1], ['preklad', 'Překlad a adaptace nástroje', 1], ['validita', 'Důkazy validity a reliability', 1], ['nastroje', 'Měřicí nástroje'],
      ['sber', 'Postup sběru'], ['analyza', 'Analýza dat'], ['propojeni', 'Propojení obou částí', 1], ['etika', 'Etika'], ['odchylky', 'Odchylky od plánu']],
    k: [['design', 'Design a zdůvodnění'], ['pripad', 'Zkoumaný případ', 1], ['soubor', 'Participanti a nábor'], ['texty', 'Výběr textů', 1], ['sber', 'Sběr dat'],
      ['analyza', 'Postup analýzy'], ['kvalita', 'Zajištění kvality'], ['reflexivita', 'Reflexivita'], ['etika', 'Etika']],
    p: [['otazka', 'Otázka a typ přehledu'], ['protokol', 'Protokol a registrace', 1], ['vyhledavani', 'Vyhledávání'], ['vyber', 'Výběr studií'], ['udaje', 'Údaje ze studií', 1],
      ['kvalita', 'Hodnocení kvality', 1], ['dukazy', 'Síla důkazů', 1], ['synteza', 'Syntéza'], ['metaanalyza', 'Metaanalýza', 1], ['navrh', 'Návrh výzkumu', 1]],
  };
  /* Oddíl listu → část kapitoly pro prvky, které nemají vlastní pravidlo níž. null = do kapitoly nepatří. Oddíl, který tu není,
     spadne do části pod klíčem *. */
  const ODDIL_CAST = {
    q: { prace: null, otazka: null, hypotezy: null, dag: null, vyklad: null, experiment: 'podminky', cas: 'sber', validace: 'nastroj', propojeni: 'propojeni',
      vzorek: 'soubor', zaznam: 'soubor', mereni: 'nastroje', analyza: 'analyza', etika: 'etika', '*': 'design' },
    k: { prace: null, otazka: null, vyklad: null, participanti: 'soubor', zaznam: 'sber', sber: 'sber', etika: 'etika', kvalita: 'kvalita',
      reflexivita: 'reflexivita', '*': 'design' },
    p: { prace: null, otazka: null, vyklad: null, reserse: 'vyhledavani', vyber: 'vyber', udaje: 'udaje', kvalita: 'kvalita', dukazy: 'dukazy',
      synteza: 'synteza', metaanalyza: 'metaanalyza', navrh: 'navrh', '*': null },
  };
  /** Co do kapitoly patří podle JARS a PRISMA a v listu to nemá vlastní pole. Doplňuje větu „Do kapitoly patří také…“ */
  const DOPLNIT = {
    q: {
      puvod: 'způsob, jakým jste záznamy ze zdroje vybral/a, vyčistil/a a případně propojil/a',
      soubor: 'složení souboru (věk, pohlaví, vzdělání) a odměna za účast',
      podminky: 'přesné instrukce a materiály použité v každé podmínce',
      intervence: 'místo konání, kvalifikace toho, kdo intervenci vede, a způsob, jak jste ověřil/a, že proběhla podle plánu',
      preklad: 'úpravy položek po posouzení a jejich důvody',
      nastroje: 'nástroje, které jste zadal/a, ale v práci je nepoužíváte',
      sber: 'místo a prostředí sběru, pořadí dotazníků nebo úloh a délka účasti',
      analyza: 'ověření předpokladů testů a postup při větším počtu testů',
      etika: 'informovaný souhlas, anonymita a vyjádření etické komise, pokud ho práce potřebuje',
    },
    k: {
      soubor: 'složení souboru (věk a další údaje důležité pro téma) a odměna za účast',
      sber: 'vznik otázek a místo, kde sběr probíhal',
      analyza: 'kroky analýzy po řadě, program a to, kdo kódoval',
      kvalita: 'přesný popis toho, co jste u každého postupu udělal/a',
      reflexivita: 'vztah k participantům před výzkumem a způsob, jak jste s vlastními očekáváními zacházel/a',
      etika: 'informovaný souhlas včetně nahrávání a způsob, jak jste skryl/a totožnost participantů',
    },
    p: {
      vyhledavani: 'filtry použité v databázích',
      vyber: 'řešení neshod a hraničních případů',
      kvalita: 'údaj o tom, kdo kvalitu hodnotil',
      metaanalyza: 'program, ve kterém jste efekty spojil/a, a postup při chybějících údajích',
    },
  };
  // id prvků ze starého listu, které nemají jméno v ROLE (id se v listu nemění); ostatní jména se hledají v ROLE
  const ID = {
    q: { design: 'svusz', nahodne: 'ypmbh', kdo: 'uszn2', komise: 'kvai8', plan: '8zhyt', zpusob: 'v1hhy', sila: 'wq4z2', efekt: '0qzhs', literatura: '675a9',
      sezenu: 'ray0r', testy: 'k8u8u', hypotezy: 't2hu2', kontroluji: '09muw',
      'zp-konstrukt': 'ak5wy', 'zp-nastroj': '6x8dh', 'pred-konstrukt': 'sfznq', 'pred-nastroj': 'axcqp' },
    k: { design: 'nwoxw', ktery: 'xt85m', data: 'kf7vl', skupina: '8zoaq', 'jina-data': 'nw0mc', zaznam: 'icx8n', kody: 'l090f', proc: '0hliw', postup: 'q2y6p',
      induktivni: 'l090f', deduktivni: 'm4jg7', oboji: 'w4fxr', kdo: 'pf5mf', komise: 'iig13', plan: 'g7yuk', oslovim: 'm95rn', 'proc-design': 'sro6i',
      'proc-saturace': '51wvr', sezenu: 'ray0r', 'plan-delka': 'bqd0f', trvani: '97r4h', ukonceni: 'so6ha', vztah: '0fnn4', cekam: 'bi0pj', kvalita: '0ilyj' },
    p: { typ: 'txap4', otazka: 'p8kn5', databaze: 'f0m6d', kdo: '8m90k' },
  };
  // možnosti, které mají ve větě jiný tvar než v listu (4. pád po „Jde o“)
  const JDE_O = { svusz: 'průřezovou studii', '4c8bn': 'srovnání existujících skupin', '5haqu': 'longitudinální studii', mbq2m: 'experiment', qze4h: 'kvaziexperiment',
    wqtb8: 'intervenční studii', v4rrd: 'validační studii',
    txap4: 'narativní přehled', swtxs: 'systematický přehled', '77ep2': 'scoping review', y7wi1: 'metaanalýzu', cx33d: 'teoretickou práci' };
  /** Tvary po „Jde o“; víc studií dohromady: „průřezovou a validační studii“. */
  function jdeO(volby) {
    const x = volby.filter((e) => JDE_O[e.id]).map((e) => JDE_O[e.id]), studie = x.filter((y) => / studii$/.test(y));
    return studie.length < 2 ? x : [...x.filter((y) => !studie.includes(y)), vyjmenuj(studie.map((y) => y.replace(/ studii$/, ''))) + ' studii'];
  }
  const bezZavorek = (t) => t.replace(/\s*\([^)]*\)/g, '').trim();

  // ---------- čísla a tvary slov ----------
  const s = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim() : '');
  /** Celé číslo z textu, i s oddělenými tisíci („1 240“, „1,240“), jinak null („asi 200“, „10–12“). */
  const cele = (t) => {
    const c = s(t).replace(/[\s\u00a0]/g, ''), cislo = /^[1-9]\d{0,2}([.,]\d{3})+$/.test(c) ? c.replace(/[.,]/g, '') : c;
    return /^\d{1,7}$/.test(cislo) ? Number(cislo) : null;
  };
  const pocet = (n) => n.toLocaleString('cs');
  /** Tvar podle počtu: 1 · 2 až 4 · 0, 5 a víc. */
  const tvar = (n, jeden, dva, pet) => (n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet);
  const lidi = (n) => `${pocet(n)} ${tvar(n, 'člověk', 'lidé', 'lidí')}`;
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const bezTecky = (t) => t.replace(/[.\s]+$/, '');
  /** „a, b a c“ */
  const vyjmenuj = (x) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} a ${x[x.length - 1]}`);
  /** Totéž u delších možností, ve kterých už spojka nebo čárka je: „a nebo b; c“. */
  const seznam = (x) => (x.some((y) => /,| a | nebo /.test(y)) ? x.join('; ') : vyjmenuj(x));
  /** Pevné mezery ve větách, které skládá stránka: „r = 0,20“, „15 %“, „15. 2. 2027“. */
  const pevne = (t) => t.replace(/ = /g, '\u00a0=\u00a0').replace(/(\d) %/g, '$1\u00a0%').replace(/(\d\.) (?=\d)/g, '$1\u00a0');
  const jeDatum = (t) => /^\d{1,2}\.\s*\d{1,2}\.(\s*\d{4})?$/.test(t);
  /** „60“ → „60 minut“, „45–75 min“ → „45–75 minut“, jiný text → '' */
  function minuty(t) {
    const m = s(t).replace(/\s*min(ut[ya]?)?\.?$/i, '').match(/^(?:(\d+)\s*[–-]\s*)?(\d+)$/);
    return m ? `${m[1] ? m[1] + '–' : ''}${m[2]} ${tvar(+m[2], 'minutu', 'minuty', 'minut')}` : '';
  }

  // ---------- věty z nástrojů ----------
  /** Potřebné N ze simulace podle DAGu; když se DAG od té doby změnil nebo N platí jen pro zkreslený odhad, nic. */
  function vetaSimulace(v) {
    const sp = CL.stav[v].sp, pr = sp && window.Simulace && Simulace.prehled ? Simulace.prehled(v) : null, r = (sp || {}).v || {};
    if (!pr || !Number.isFinite(pr.n)) return '';
    const udaje = [s(r.model) && `model ${s(r.model)}`, s(sp.alpha) && `α = ${s(sp.alpha)}`, cele(sp.r) && `${pocet(cele(sp.r))} simulací`].filter(Boolean);
    return `Podle simulace z DAGu je pro sílu ${s(sp.sila) || '0,80'} potřebný počet participantů ${pocet(pr.n)}${udaje.length ? ` (${udaje.join('; ')})` : ''}.` + (pr.druh === 'nemerene' ? ' Počet platí pro efekt ze zadání, vliv neměřených společných příčin v něm není.' : '');
  }
  /** Délka uskutečněných rozhovorů z Přehledu rozhovorů: rozpětí a průměr; co = „Rozhovory“, „Skupiny“. */
  function vetaTrvani(v, co) {
    const dnes = new Date().toISOString().slice(0, 10);
    const m = (window.Rozhovory && Rozhovory.nacti ? Rozhovory.nacti(v) : []).filter((x) => x.m && !(x.d > dnes)).map((x) => x.m);
    if (!m.length) return '';
    const od = Math.min(...m), po = Math.max(...m), prumer = Math.round(m.reduce((a, b) => a + b, 0) / m.length);
    return od === po ? `${co} trvaly ${minuty(po)}.` : `${co} trvaly ${minuty(`${od}–${po}`)}, v průměru ${minuty(prumer)}.`;
  }

  /** Věta nad podklady a předregistraci, když je v listu vyplněné i něco z jiného designu; jinak ''. */
  function vetaMimoDesign(v) {
    const o = CL.mimoDesign(v);
    return o.length ? `Do textu se nevložilo to, co je v listu vyplněné, ale k označenému ${v === 'p' ? 'typu práce' : 'designu'} nepatří. ${o.length > 1 ? 'Oddíly' : 'Oddíl'}: ${o.join(', ')}.` : '';
  }

  // ---------- skládání podkladů ----------
  /** Podklady verze v: [{ id, nadpis, bloky, chybi: [{ id, nazev, po }], doplnit }]. Bloky mají stejný tvar jako ve word.js. */
  function podklady(v) {
    const st = CL.stav[v], role = CL.D.role[v] || {}, oddily = CL.D.listy[v].oddily;
    const casti = OSNOVA[v].map(([id, nadpis, podle]) => ({ id, nadpis, podle: !!podle, bloky: [], chybi: [], doplnit: (DOPLNIT[v] || {})[id] || '' }));
    const cast = (id) => casti.find((c) => c.id === id);
    const pouzite = new Set();                       // id, která už v podkladech jsou
    const kde = new Map();                           // id → [oddíl, blok, prvek]
    for (const o of oddily) for (const b of o.bloky) for (const e of b.prvky || (b.b === 'mrizka' ? b.radky.flatMap((r) => r.pole) : [b])) if (e.id) kde.set(e.id, [o, b, e]);
    const id = (jm) => ID[v][jm] || role[jm];
    // co je vyplněné, ale k označenému designu nepatří, zůstává v listu a do podkladů se nedostane
    const t = (jm) => (CL.patri(v, id(jm)) ? s(st.t[id(jm)]) : '');
    const ano = (jm) => st.c.has(id(jm)) && CL.patri(v, id(jm));
    const videt = (jm) => kde.has(id(jm)) && CL.patri(v, id(jm));
    const vzit = (...jmena) => jmena.forEach((jm) => { if (id(jm)) pouzite.add(id(jm)); });
    /** Chybějící údaj, jen když ho list ukazuje; celyRadek = skočit na celý řádek s možnostmi nebo počty. */
    function chybi(kam, jm, nazev, celyRadek) {
      if (!videt(jm)) return;
      const [o, b, e] = kde.get(id(jm));
      cast(kam).chybi.push({ id: celyRadek ? Word.kotvaRadku(b) : e.id, nazev: nazev || velke(Word.popisek(e.text)), po: !!(e.po || o.po) });
    }
    /** Vlastní text beze změny, víc řádků zůstane na řádcích. */
    function opis(kam, jm, nazev) {
      vzit(jm);
      if (t(jm)) cast(kam).bloky.push({ typ: 'popisek', nazev, text: t(jm) });
    }
    /** Vlastní text; prázdné viditelné pole jde mezi chybějící, pokud není nepovinné. */
    function vlastni(kam, jm, nazev, nepovinne) {
      opis(kam, jm, nazev);
      const [, b, e] = kde.get(id(jm)) || [];
      if (e && !t(jm) && !nepovinne && !e.volitelne && !b.volitelne) chybi(kam, jm);
    }
    const vety = (kam, nazev, vety2) => { const text = vety2.filter(Boolean).join(' '); if (text) cast(kam).bloky.push({ typ: 'popisek', nazev, text: pevne(text) }); };
    /** Celý řádek listu si bere volající: vrátí zaškrtnuté možnosti a to, co v řádku chybí, zapíše do části kam. */
    function radek(jm, kam) {
      const [o, b] = kde.get(id(jm)) || [];
      if (!b) return [];
      b.prvky.forEach((e) => pouzite.add(e.id));
      if (kam && CL.plati(v, o) && CL.plati(v, b)) cast(kam).chybi.push(...Word.zBloku(v, b).chybi.map((c) => ({ ...c, po: c.po || !!o.po })));
      return b.prvky.filter((e) => e.b === 'check' && st.c.has(e.id) && CL.patri(v, e.id));
    }
    /** Datum z Uzavřeného plánu. */
    const uzavreni = (kam) => { const p = window.Plan && Plan.plan ? Plan.plan(v) : null; if (p) vety(kam, 'Uzavření plánu', [`Plán výzkumu byl uzavřen ${bezTecky(CL.datum(p.d))}.`]); };
    /** Sem přijde všechno ostatní, co je v listu vyplněné a patří do téhle části. */
    const zbytek = (kam) => cast(kam).bloky.push({ typ: 'zbytek' });
    const terminSberu = (kam) => {
      vzit('od', 'do');
      const od = t('od'), doKdy = t('do');
      if (!od) chybi(kam, 'od', 'Termín sběru', true);
      if (jeDatum(od) && (!doKdy || jeDatum(doKdy))) vety(kam, 'Termín sběru', [doKdy ? `Sběr probíhal od ${od} do ${doKdy}` + (/\.$/.test(doKdy) ? '' : '.') : `Sběr začal ${od}` + (/\.$/.test(od) ? '' : '.')]);
      else vety(kam, 'Termín sběru', [[od && `od: ${od}`, doKdy && `do: ${doKdy}`].filter(Boolean).join('; ')]);
    };
    /** Řádek s počty: když jsou všechna vyplněná políčka čísla, věty; jinak opis řádku. */
    function pocty(kam, nazev, jmena, slozit) {
      const mam = jmena.filter((jm) => t(jm));
      vzit(...jmena);
      if (!mam.length) { const prvni = jmena.find(videt); if (prvni) chybi(kam, prvni, nazev, true); return; }
      const c = Object.fromEntries(jmena.map((jm) => [jm, cele(t(jm))]));
      if (mam.every((jm) => c[jm] !== null)) vety(kam, nazev, slozit(c));
      else vety(kam, nazev, [mam.map((jm) => `${kde.get(id(jm))[2].text.replace(/[\s=]+$/, '')}: ${t(jm)}`).join('; ')]);
    }
    /** Údaje do jedné věty: první dostane velké písmeno. */
    const jednaVeta = (x) => { const y = x.filter(Boolean).join(', '); return y ? velke(y) + '.' : ''; };
    /** „Počet podmínek: 2 × 2.“, prázdné pole nic. */
    const udaj = (jm, popis) => t(jm) && `${popis}: ${bezTecky(t(jm))}.`;
    const maDag = !!st.g && CL.patri(v, DagEditor.idDagu(v));
    /** Připomínka „patří také“ se neukáže u částí, které se práce netýkají. */
    const bezDoplneni = (...casti2) => casti2.forEach((c) => { cast(c).doplnit = ''; });
    const oddilVidet = (o) => oddily.some((y) => y.id === o && CL.plati(v, y));

    ({ q: kvantitativni, k: kvalitativni, p: prehledova })[v]();

    // všechno ostatní vyplněné, v pořadí listu
    for (const i of kde.keys()) if (!CL.patri(v, i)) pouzite.add(i);
    const mista = Object.fromEntries(casti.map((c) => [c.id, []]));
    for (const o of oddily) {
      const kam = o.id in ODDIL_CAST[v] ? ODDIL_CAST[v][o.id] : ODDIL_CAST[v]['*'];
      if (!kam || !CL.plati(v, o)) continue;
      for (const b of o.bloky) {
        const r = Word.zBloku(v, b, pouzite);
        // popisek pole bývá „Podmínky: co se v každé z nich děje“, do kapitoly stačí začátek
        mista[kam].push(...r.bloky.map((y) => (y.typ === 'popisek' ? { ...y, nazev: Word.popisek(y.nazev.split(': ')[0]) } : y)));
        cast(kam).chybi.push(...r.chybi.map((c) => ({ ...c, po: c.po || !!o.po })));
      }
    }
    for (const c of casti) {
      const i = c.bloky.findIndex((b) => b.typ === 'zbytek');
      if (i < 0) c.bloky.push(...mista[c.id]); else c.bloky.splice(i, 1, ...mista[c.id]);
    }
    // nadpis bez obsahu zůstane, jen když k němu list něco má a stránka připomíná, co do něj patří
    const ukazane = new Set(oddily.filter((o) => CL.plati(v, o)).map((o) => ODDIL_CAST[v][o.id]));
    return casti.filter((c) => c.bloky.length || c.chybi.length || (c.doplnit && !c.podle && ukazane.has(c.id)));

    // ---------- kvantitativní výzkum (JARS-Quant, tabulky 1 a 2, moduly A a B) ----------
    function kvantitativni() {
      const design = radek('design', 'design'), je = (x) => design.some((e) => e.id === x), experiment = je('mbq2m'), zasah = experiment || je('qze4h'), intervence = ano('design-intervence');
      const jenPrevzata = ano('data-prevzata') && !ano('data-sbiram'), jenNastroj = je('v4rrd') && !oddilVidet('mereni');
      const jiny = t('design-jiny'), zname = jdeO(design);
      const dalsi = design.filter((e) => !JDE_O[e.id] && e.id !== id('smis-je') && !(e.id === 'sqz2i' && jiny)).map((e) => e.text).concat(jiny || []);
      radek('val-jine', 'design');
      radek('nahodne', 'design');
      radek('exp-mezi', 'design');
      radek('smis-soubezne', 'design');
      vety('design', 'Typ studie', [zname.length && `Jde o ${vyjmenuj(zname)}.`, dalsi.length && `${zname.length ? 'Další označený design' : 'Zvolený design'}: ${dalsi.join(', ')}.`,
        ano('pilot') && 'Je to pilotní studie, která ověřuje, jestli jde provést větší studii.', ano('val-jine') && 'Práce ověřuje i jiné hypotézy než o nástroji.',
        ano('exp-mezi') && 'Každý participant projde jednou podmínkou (mezisubjektový design).', ano('exp-uvnitr') && 'Každý participant projde všemi podmínkami (vnitrosubjektový design).',
        ano('exp-smisene') && 'Design spojuje srovnání různých lidí se srovnáním v rámci téhož člověka (mezisubjektový a vnitrosubjektový faktor).', udaj('exp-pocet', 'Počet podmínek'),
        ano('skupiny-ne') && 'Skupiny se nesrovnávají.', !zasah && ano('nahodne') && 'Participanti jsou do skupin zařazeni náhodně.',
        ano('pred-po') && (zasah || intervence ? 'Měří se před zásahem a po něm.' : 'Součástí designu je měření před a po.'), ano('kontrolni') && 'Součástí designu je kontrolní skupina.']);
      if (ano('smis-je') || oddilVidet('propojeni')) {
        vety('design', 'Smíšený výzkum', [ano('smis-je') && 'Práce má i kvalitativní část s vlastní otázkou.', ano('smis-soubezne') && 'Obě části probíhají souběžně a jejich výsledky se srovnají (konvergentní design).',
          ano('smis-kvant-prvni') && 'Nejdřív proběhne kvantitativní část, kvalitativní pak vysvětlí její výsledky (explanační sekvenční design).',
          ano('smis-kval-prvni') && 'Nejdřív proběhne kvalitativní část, kvantitativní z ní vychází (explorační sekvenční design).', udaj('smis-jine', 'Pořadí částí')]);
        vlastni('design', 'smis-proc', 'Proč má práce obě části');
        vlastni('design', 'smis-otazka', 'Společná otázka obou částí');
        radek('smis-lide-stejni', 'propojeni');
        vety('propojeni', 'Participanti obou částí', [ano('smis-lide-stejni') && 'V obou částech jsou stejní lidé.', ano('smis-lide-vybrani') && 'Do druhé části se vybírají lidé z první.',
          ano('smis-lide-jini') && 'V každé části jsou jiní lidé.']);
        vlastni('propojeni', 'smis-spojeni', 'Kde a jak se výsledky spojí');
      }
      vlastni('design', 'skupiny-lisi', 'Další rozdíly mezi skupinami nebo měřeními');

      radek('data-sbiram', 'design');
      if (ano('data-prevzata')) vety('design', 'Data', [jenPrevzata ? 'Studie pracuje s převzatými daty.' : 'Data jsou zčásti převzatá a zčásti z vlastního sběru.']);
      const zdrojeDat = radek('data-dokumentace', 'puvod');
      if (zdrojeDat.length) vety('puvod', 'Zdroj', [velke(seznam(zdrojeDat.map((e) => e.text))) + '.']);
      vlastni('puvod', 'data-puvod', 'Vznik dat');
      opis('puvod', 'data-pristup', 'Přístup k datům');
      opis('puvod', 'data-podoba', 'Podoba dat');
      if (ano('data-verejne')) cast('puvod').doplnit += '; u výběrového šetření i použití vah';

      soubor(zasah, intervence);

      // podmínky experimentu a kvaziexperimentu
      if (!experiment) cast('podminky').nadpis = 'Srovnávané podmínky';
      vlastni('podminky', 'exp-podminky', 'Podmínky');
      const srovnavaci = radek('exp-srov-bez', 'podminky').filter((e) => e.id !== id('exp-srov-zadna'));
      vety('podminky', 'Srovnávací podmínka', [srovnavaci.length && velke(seznam(srovnavaci.map((e) => e.text))) + '.', ano('exp-srov-zadna') && 'Studie má jednu skupinu bez srovnávací podmínky.']);
      radek('exp-celky', 'podminky');
      vety('podminky', 'Zařazení do podmínek', [ano('exp-celky') && `Zařazují se celé třídy, skupiny nebo pracoviště${t('exp-celky-n') ? `, v každé podmínce ${bezTecky(t('exp-celky-n'))}` : ''}.`,
        zasah && ano('nahodne') && (ano('exp-celky') ? 'Zařazení je náhodné.' : 'Participanti jsou do podmínek zařazeni náhodně.')]);
      vlastni('podminky', 'exp-prirazeni', 'Postup zařazení');
      radek('exp-poradi-vyvazene', 'podminky');
      vety('podminky', 'Pořadí podmínek', [ano('exp-poradi-vyvazene') && 'Pořadí podmínek je vyvážené, každé má stejně lidí.', ano('exp-poradi-nahodne') && 'Pořadí podmínek je u každého člověka náhodné.',
        ano('exp-poradi-stejne') && 'Pořadí podmínek je u všech stejné.']);
      radek('exp-nevi-participanti', 'podminky');
      const nevi = [ano('exp-nevi-participanti') && 'participanti', ano('exp-nevi-sber') && 'osoby sbírající data', ano('exp-nevi-hodnoceni') && 'osoby hodnotící odpovědi'].filter(Boolean);
      vety('podminky', 'Zaslepení', [nevi.length && `${velke([nevi.slice(0, -1).join(', '), nevi[nevi.length - 1]].filter(Boolean).join(' ani '))} nevědí, o kterou podmínku jde.`, ano('exp-nevi-nikdo') && 'Podmínky není možné zaslepit.']);
      vlastni('podminky', 'exp-overeni', 'Ověření manipulace');
      vlastni('intervence', 'intervence-obsah', 'Obsah intervence a kontrolní skupina');

      validace();
      nastroje(jenNastroj);

      vlastni('sber', 'zpusob', 'Způsob sběru');
      if (videt('od') || t('od') || t('do')) terminSberu('sber');
      radek('cas-odstupy', 'sber');
      opis('sber', 'cas-odstupy', 'Kdy se měří');
      vety('sber', 'Deník', [ano('cas-denik') && 'Participanti vyplňují deník nebo víc záznamů za den.', t('denik-schema') && velke(bezTecky(t('denik-schema'))) + '.']);
      opis('sber', 'cas-kod', 'Spojení záznamů téhož člověka');
      opis('sber', 'cas-kod-data', 'Záznamy téhož člověka v datech a chybějící měření');
      if (jenPrevzata) { bezDoplneni('sber'); cast('soubor').doplnit = 'složení souboru (věk, pohlaví, vzdělání)'; cast('etika').doplnit = 'souhlas držitele dat a vyjádření etické komise, pokud ho práce potřebuje'; }

      vlastni('analyza', 'vyrazeni-pravidla', 'Vyřazení, chybějící a odlehlé hodnoty');
      vlastni('analyza', 'signal', 'Zpracování záznamu');
      testy();
      radek('exp-dvojice-vse', 'analyza');
      vety('analyza', 'Srovnání podmínek', [ano('exp-dvojice-vse') && 'Srovnávají se všechny dvojice podmínek.', ano('exp-dvojice-vybrane') && 'Srovnávají se jen dvojice určené předem.',
        ano('exp-interakce') && 'Testuje se interakce, tedy jestli se efekt liší mezi skupinami nebo v čase.', udaj('exp-korekce', 'Korekce na počet srovnání')]);
      radek('val-efa', 'analyza');
      vety('analyza', 'Faktorová analýza', [ano('val-efa') && ano('val-cfa') ? 'Strukturu hledá explorační faktorová analýza (EFA) a ověřuje konfirmační (CFA).' : ano('val-efa') ? 'Strukturu hledá explorační faktorová analýza (EFA).' :
        ano('val-cfa') && 'Strukturu ověřuje konfirmační faktorová analýza (CFA).', ano('val-oddelene') && 'CFA proběhne na novém vzorku.', ano('val-rozdeleni') && 'Soubor se předem náhodně rozdělí.', udaj('val-estimator', 'Metoda odhadu')]);
      vlastni('analyza', 'val-kriteria', 'Kritéria přijetí modelu');
      vlastni('analyza', 'val-slabe', 'Slabé položky');
      if (!t('kontroluji') && nicKontrolovat()) { vzit('kontroluji'); vety('analyza', 'Kontrolované proměnné', ['Podle DAGu není potřeba kontrolovat žádnou proměnnou.']); }
      else vlastni('analyza', 'kontroluji', 'Kontrolované proměnné', !maDag);
      if (maDag && Word.dagSvg(v)) cast('analyza').bloky.push({ typ: 'dag' });
      vlastni('analyza', 'otevrene-postup', 'Vyhodnocení otevřených odpovědí');
      vlastni('analyza', 'pruzkumne', 'Průzkumné analýzy');
      zbytek('analyza');
      vlastni('analyza', 'program', 'Program');

      vzit('komise');
      vety('etika', 'Etická komise', [ano('komise') && 'Studie vyžaduje souhlas etické komise.']);
      vlastni('etika', 'souhlas-rodice', 'Souhlas zákonných zástupců a dětí');
      radek('exp-zastreni', 'etika');
      vety('etika', 'Zastření účelu', [ano('exp-zastreni') && 'Participanti se skutečný účel studie předem nedozvědí.', udaj('exp-debriefing', 'Vysvětlení po studii')]);
      vlastni('etika', 'ulozeni', 'Uložení dat');
      uzavreni('odchylky');
      vlastni('odchylky', 'odchylky', 'Co se změnilo a proč');
    }

    /** Stačí podle DAGu u všech dvojic nekontrolovat nic? Než se načte DAGitty, ne. */
    function nicKontrolovat() {
      const info = maDag && DagEditor.analyzaDagu(st.g, DagEditor.vstupZListu(v)), dvojice = info ? info.rozbor.dvojice : [];
      return dvojice.length > 0 && dvojice.every((d) => d.sady && d.sady.some((x) => !x.length));
    }

    /** Výzkumný soubor: kdo, výběr, velikost a její zdůvodnění, skutečné počty. */
    function soubor(zasah, intervence) {
      vlastni('soubor', 'kdo', 'Populace a kritéria');
      radek('skupiny-kriterium', 'soubor');
      opis('soubor', 'skupiny-kriterium', 'Zařazení do skupin');
      vety('soubor', 'Párování', [ano('paruji') && `Skupiny jsou párované${t('paruji-podle') ? `: ${bezTecky(t('paruji-podle'))}` : ''}.`]);
      vyberLidi();
      radek('nezletili', 'soubor');
      const jsou = [ano('nezletili') && 'nezletilí', ano('skupinove') && 'lidé ze stejných tříd, škol, týmů nebo rodin'].filter(Boolean);
      vety('soubor', 'Složení vzorku', [jsou.length && `Ve vzorku jsou ${jsou.join(' a ')}.`, udaj('trid-pocet', 'Počet tříd, škol nebo týmů')]);
      vlastni('soubor', 'oslovim', 'Nábor');

      // výpočet se ukáže, jen když odpovídá číslům v listu
      const nesedi = window.Sila && Sila.nesedi && Sila.nesedi(v), sila = window.Sila && Sila.vety && !nesedi ? Sila.vety(v) : [];
      const efekt = window.Sila && Sila.efekt ? Sila.efekt(v) : null, sim = !t('efekt') || (efekt && efekt.z === 'sp') ? vetaSimulace(v) : '';
      const plan = t('plan'), zdroj = t('zdroj-efektu'), zdrojNastroje = s((st.p || {}).zdroj) || s((st.sp || {}).zdroj), proc = radek('sila');
      // plán výrazně vyšší nebo nižší, než žádá kalkulačka, z výpočtu síly nevychází
      const k = window.Sila && Sila.stav ? Sila.stav(v) : null, r = k && k.r && !k.d.rezim && !nesedi && efekt && efekt.z === 'p' ? k.r : {}, potreba = r.oslovit || r.nTotal;
      const vic = cele(plan) > 1.2 * potreba, malo = cele(plan) !== null && cele(plan) < r.nTotal;
      const zCeho = [ano('sila') && !vic && !malo && 'z výpočtu síly testu', ano('literatura') && 'z literatury', ano('sezenu') && 'z toho, kolik participantů je možné získat', ano('presnost') && 'z přesnosti odhadu (šířky 95% CI)'].filter(Boolean);
      vzit('plan');
      vety('soubor', 'Velikost vzorku', [
        plan && (cele(plan) !== null ? `Plánovaný počet participantů je ${pocet(cele(plan))}.` : `Plánovaný počet participantů: ${bezTecky(plan)}.`),
        zCeho.length && `Počet vychází ${vyjmenuj(zCeho)}.`, (vic || malo) && `Výpočet síly testu vyžaduje nejméně ${pocet(vic ? potreba : r.nTotal)} participantů, plánovaný počet je ${vic ? 'vyšší' : 'nižší'}.`, udaj('presnost-kolik', 'Potřebná přesnost odhadu'),
        !sila.length && !sim && udaj('efekt', 'Velikost efektu')]);
      if (![...sila, sim].some((x) => zdroj && x.includes(bezTecky(zdroj)))) opis('soubor', 'zdroj-efektu', 'Zdroj odhadu efektu');
      vety('soubor', 'Analýza síly testu', sila);
      vety('soubor', 'Simulace síly testu', [sim]);
      if (!plan) chybi('soubor', 'plan', 'Plánovaný počet');
      if (vic && !ano('literatura') && !t('val-n-analyzy')) chybi('soubor', 'plan', 'Proč plánujete víc lidí, než vyžaduje výpočet', true);
      if (ano('sila') && !sila.length && !sim) chybi('soubor', 'sila', nesedi ? 'Výpočet síly testu pro čísla v listu' : 'Výpočet síly testu');
      else if (!proc.length && !sila.length && !sim) chybi('soubor', 'sila', 'Proč tolik', true);
      if ((ano('sila') || t('efekt')) && !zdroj && !zdrojNastroje) chybi('soubor', 'zdroj-efektu');
      if (ano('presnost') && !t('presnost-kolik')) chybi('soubor', 'presnost-kolik');
      vlastni('soubor', 'val-n-analyzy', 'Kolik lidí potřebuje každá analýza');
      const ubytek = t('cas-ubytek').replace(/\s*%$/, '');
      vety('soubor', 'Očekávaný úbytek', [ubytek && (cele(ubytek) !== null ? `Podle odhadu všechna měření nedokončí asi ${ubytek} % lidí.` : `Podle odhadu všechna měření nedokončí: ${bezTecky(ubytek)}.`)]);
      vlastni('soubor', 'konec', 'Ukončení sběru');
      pocty('soubor', 'Počty', ['zacalo', 'vyrazeno', 'analyzovano', 'nejmensi'], (c) => {
        const prevzata = ano('data-prevzata') && !ano('data-sbiram'), dotaznik = !zasah && !intervence && /dotazn|online|pap[ií]r/i.test(t('zpusob')), n = c.zacalo, x = c.vyrazeno, a = c.analyzovano, casti2 = [];
        if (n !== null) casti2.push(prevzata ? `převzatá data obsahují údaje o ${pocet(n)} ${n === 1 ? 'člověku' : 'lidech'}` :
          dotaznik ? `dotazník ${tvar(n, 'začal', 'začali', 'začalo')} vyplňovat ${lidi(n)}` : `do studie ${tvar(n, 'vstoupil', 'vstoupili', 'vstoupilo')} ${lidi(n)}`);
        if (x === 0) casti2.push(prevzata ? 'nikdo nebyl vyřazen' : 'nikdo nebyl vyřazen a všichni dokončili');
        else if (x !== null && prevzata) casti2.push(`${tvar(x, 'vyřazen byl', 'vyřazeni byli', 'vyřazeno bylo')} ${n === null ? lidi(x) : x === 1 ? 'jeden' : pocet(x)}`);
        else if (x !== null) casti2.push(`${n === null ? lidi(x) : x === 1 ? 'jeden' : pocet(x)} ${tvar(x, 'byl vyřazen nebo nedokončil', 'byli vyřazeni nebo nedokončili', 'bylo vyřazeno nebo nedokončilo')}`);
        if (a !== null) casti2.push(`${tvar(a, 'analyzován', 'analyzováni', 'analyzováno')} ${casti2.length ? (a === 1 ? 'jeden' : pocet(a)) : lidi(a)}`);
        return [jednaVeta(casti2), c.nejmensi !== null && `Nejmenší skupina má ${pocet(c.nejmensi)} ${tvar(c.nejmensi, 'participanta', 'participanty', 'participantů')}.`];
      });
      const podminky = t('exp-pocty').split('\n').filter((r) => r.trim()).map((r) => r.match(/^\s*(.+?)\s*:\s*([\d\s\u00a0]*)\/([\d\s\u00a0]*)\/([\d\s\u00a0]*)$/));
      if (podminky.length && podminky.every(Boolean)) {
        vzit('exp-pocty');
        cast('soubor').bloky.push({ typ: 'tabulka', nazev: 'Počty podle podmínek', hlava: ['Podmínka', 'Zařazeno', 'Dokončilo', 'Analyzováno'], sirky: [43, 19, 19, 19], radky: podminky.map((r) => r.slice(1).map((y) => y.trim())) });
      } else vlastni('soubor', 'exp-pocty', 'Počty podle podmínek');
      vlastni('soubor', 'duvody', 'Důvody vyřazení', cele(t('vyrazeno')) === 0);
      const tok = (zasah || intervence) && window.Tok && Tok.model && Tok.model(v);
      if (tok) cast('soubor').bloky.push({ typ: 'tok', nazev: tok.nazev });
    }

    /** Validační studie: co se ověřuje, jak vznikla česká verze a jaké důkazy práce přinese. */
    function validace() {
      vlastni('nastroj', 'val-nastroj', 'Název, zdroj a verze');
      const co = radek('val-novy', 'nastroj').map((e) => e.text), polozek = cele(t('val-polozky'));
      vety('nastroj', 'Co se ověřuje', [co.length && `Práce ověřuje ${seznam(co)}.`, polozek !== null ? `Nástroj má ${pocet(polozek)} ${tvar(polozek, 'položku', 'položky', 'položek')}.` : udaj('val-polozky', 'Počet položek')]);
      vlastni('nastroj', 'val-konstrukt', 'Konstrukt a očekávaná struktura');
      const pouziti = radek('val-pouziti-vyzkum', 'nastroj').map((e) => e.text);
      vety('nastroj', 'Zamýšlené použití', [pouziti.length && `Skóre se má používat ${pouziti.join(' a ')}.`, udaj('val-pouziti', 'U koho a za jakých podmínek')]);

      if (videt('val-svoleni') && !videt('val-p-dva')) cast('preklad').nadpis = 'Úprava nástroje';
      const preklad = radek('val-p-dva', 'preklad').map((e) => e.text);
      radek('val-svoleni', 'preklad');
      vety('preklad', 'Svolení', [ano('val-svoleni') && 'Držitel práv dal písemné svolení.', ano('val-licence') && 'Úpravy dovoluje licence.', udaj('val-svoleni-co', 'Co je dovolené změnit a zveřejnit')]);
      vety('preklad', 'Postup překladu', [preklad.length && velke(preklad.join(', ')) + '.', udaj('val-p-kdo', 'Kdo překládá a posuzuje')]);

      // každý důkaz na svém řádku, podrobnost k němu hned za dvojtečkou
      const seSpecifikaci = (volby, podrobnosti) => volby.map((e) => { const jm = Object.keys(podrobnosti).find((x) => id(x) === e.id), x = jm && podrobnosti[jm]; return velke(e.text) + (x ? `: ${bezTecky(x)}` : ''); }).join('\n');
      const n = cele(t('val-rozhovory')), dukazy = radek('val-d-obsah', 'validita'), reliabilita = radek('val-r-konzistence', 'validita');
      if (dukazy.length) cast('validita').bloky.push({ typ: 'popisek', nazev: 'Důkazy validity', text: seSpecifikaci(dukazy, { 'val-d-procesy': n !== null ? `${pocet(n)} ${tvar(n, 'rozhovor', 'rozhovory', 'rozhovorů')}` : t('val-rozhovory'), 'val-d-invariance': t('val-inv-skupiny') }) });
      if (reliabilita.length) cast('validita').bloky.push({ typ: 'popisek', nazev: 'Reliabilita', text: seSpecifikaci(reliabilita, { 'val-r-retest': t('val-odstup') }) });
      opis('validita', 'val-kod', 'Spojení obou měření téhož člověka');
    }

    /** Způsob výběru participantů bez vysvětlivek v závorkách. */
    function vyberLidi() {
      const zvolene = radek('vyber-prilezitostny', 'soubor');
      if (zvolene.length) vety('soubor', 'Způsob výběru', [velke(vyjmenuj(zvolene.map((e) => bezZavorek(e.text)))) + '.']);
    }
    /** Tabulka z okna Měřicí nástroje; bez ní řádky oddílu Měření. */
    function nastroje(jenNastroj) {
      const jm = ['zp-konstrukt', 'zp-nastroj', 'pred-konstrukt', 'pred-nastroj'], c = cast('nastroje'), radku = (j) => t(j).split('\n').filter((x) => x.trim()).length;
      // podmínka, kterou člověk vytváří, nástroj nemá
      const tvorene = Mereni.podminky(v), m = Mereni.nacti(v).filter((x) => x.nazev.trim() || !tvorene.includes(x.dag)), kam = videt('pred-nastroj') ? 'pred-nastroj' : 'val-nastroj';
      vlastni('nastroje', 'val-srovnani', 'Srovnávací nástroje, skupiny a kritérium', m.some((x) => x.role === 'srov'));
      if (m.length) {
        const s2 = (popis, x) => x.trim() && (popis ? `${popis}: ` : '') + x.trim();
        const sloupce = [['Proměnná', 24, (x) => [[x.konstrukt.trim() || x.dag.replace(/_/g, ' '), `(${Mereni.ROLE_KRATCE[x.role]})`].filter(Boolean).join(' ')]],
          ['Nástroj', 24, (x) => [Mereni.nazevSCitaci(x)]], ['Položky a škála', 19, (x) => [Mereni.polozkySlovy(x), x.skala.trim()]],
          ['Reliabilita', 19, (x) => [s2('podle literatury', x.rel), s2('v mých datech', x.rm)]], ['Verze, úpravy a licence', 14, (x) => [x.verze.trim(), s2('licence', x.lic)]]]
          .filter(([, , bunka]) => m.some((x) => bunka(x).some(Boolean)));
        c.bloky.push({ typ: 'tabulka', hlava: sloupce.map((x) => x[0]), sirky: sloupce.map((x) => x[1]), radky: m.map((x) => sloupce.map(([, , bunka]) => bunka(x).filter(Boolean).join('\n'))) });
        const zdroje = [...new Set(m.map((x) => x.zdroj.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'cs'));
        if (zdroje.length) c.bloky.push({ typ: 'popisek', nazev: 'Zdroje nástrojů', text: zdroje.join('\n') });
        for (const x of m) {
          const kratce = (x.nazev.trim() || x.konstrukt.trim() || x.dag).slice(0, 40), [, b, e] = kde.get(id(kam));
          const chybiU = (co, po) => c.chybi.push({ id: b.b === 'mrizka' ? e.id : id(kam), nazev: `${co}: ${kratce}`, po });
          if (!x.nazev.trim()) {                     // nástroj může být zapsaný jen v listu, jinak stačí jeden chybějící údaj
            if (!t({ zp: 'zp-nastroj', over: 'val-nastroj', srov: 'val-srovnani' }[x.role] || 'pred-nastroj')) chybiU('Nástroj', false);
            continue;
          }
          if (!x.zdroj.trim() && !/vlastn/i.test(x.nazev + x.verze)) chybiU('Citace', false);
          if (!x.rel.trim() && !x.rm.trim()) chybiU('Reliabilita', false);
          else if (!x.rm.trim() && !t('rel-moje') && x.role !== 'over') chybiU('Reliabilita v mých datech', true);
        }
      }
      // řádky z oddílu Měření: bez tabulky vždy, s tabulkou jen když jich je víc než nástrojů v ní
      if (!m.length || radku('zp-konstrukt') + radku('pred-konstrukt') > m.length || radku('zp-nastroj') + radku('pred-nastroj') > m.filter((x) => x.nazev.trim()).length) {
        const radky = [['Závislá proměnná', t(jm[0]), t(jm[1])], ['Prediktory a kontrolované proměnné', t(jm[2]), t(jm[3])]].filter((r) => r[1] || r[2]);
        if (radky.length) c.bloky.push({ typ: 'tabulka', nazev: m.length ? 'Proměnné v oddílu Měření' : '', hlava: ['Proměnná', 'Konstrukt', 'Nástroj'], sirky: [22, 39, 39], radky });
      }
      // list radí podmínky ani intervenci mezi prediktory nepsat, prázdné prediktory proto nechybí, ani když DAG není
      const jenPodminky = tvorene.length > 0 ? Mereni.promenneDagu(v).every((u) => !u.role || u.role === 'zp' || tvorene.includes(u.n)) :
        !st.g && !t('pred-konstrukt') && !t('pred-nastroj') && ['mbq2m', 'qze4h', role['design-intervence']].some((x) => st.c.has(x));
      if (!m.length) jm.forEach((j) => { if (!t(j) && !(jenPodminky && j.startsWith('pred-'))) chybi('nastroje', j); });
      vzit(...jm);

      const NAZVY = { 'm-pristroj': 'přístroj nebo virtuální realita', otevrene: 'otevřené otázky' };
      const dalsi = radek('m-test', 'nastroje').map((e) => NAZVY[Object.keys(NAZVY).find((x) => id(x) === e.id)] || bezZavorek(e.text));
      const pokusu = cele(t('pokusy'));
      vety('nastroje', 'Další součásti měření', [dalsi.length && velke(seznam(dalsi)) + '.']);
      opis('nastroje', 'test-skore', 'Skóre testu a administrace');
      vety('nastroje', 'Počet pokusů', [pokusu !== null ? `V každé podmínce má člověk ${pocet(pokusu)} ${tvar(pokusu, 'pokus', 'pokusy', 'pokusů')}.` : udaj('pokusy', 'Počet pokusů v každé podmínce na člověka'),
        udaj('pokusy-min', 'Kolik použitelných pokusů nebo záznamu musí člověk mít')]);

      // co do listu vložilo okno Měřicí nástroje, už je v tabulce
      const vlozene = m.length ? Mereni.texty(v, m) : {};
      for (const [j, nazev] of [['skore', 'Skóre a reliabilita podle literatury'], ['rel-moje', 'Reliabilita v mých datech']]) {
        if (vlozene[j] && vlozene[j] === t(j)) vzit(j); else vlastni('nastroje', j, nazev, !!vlozene[j]);
      }
      zbytek('nastroje');
      if (jenNastroj && !c.bloky.some((b) => b.typ !== 'zbytek') && !c.chybi.length) bezDoplneni('nastroje');
    }
    /** Hypotéza a její test vedle sebe. */
    function testy() {
      vzit('testy', 'hypotezy');
      const hyp = Formular.rozdelHypotezy(t('hypotezy')).filter((r) => r.x.trim()), mam = Formular.rozdelHypotezy(t('testy')).filter((r) => r.x.trim());
      if (!mam.length) { chybi('analyza', 'testy', 'Test ke každé hypotéze'); return; }
      const cislo = (r) => r.h || 'H1', kTestu = (r) => mam.filter((y) => y.h && y.h === cislo(r)).map((y) => y.x).join('\n');
      const radky = [...hyp.map((r) => [cislo(r), r.x, kTestu(r)]), ...mam.filter((y) => y.h && !hyp.some((r) => cislo(r) === y.h)).map((y) => [y.h, '', y.x])];
      if (mam.some((y) => y.h)) cast('analyza').bloky.push({ typ: 'tabulka', hlava: ['', 'Hypotéza', 'Test nebo model'], sirky: [8, 48, 44], radky });
      const spolecne = mam.filter((y) => !y.h).map((y) => y.x).join('\n');
      if (spolecne) cast('analyza').bloky.push({ typ: 'popisek', nazev: mam.some((y) => y.h) ? 'Společné pro všechny hypotézy' : 'Test nebo model', text: spolecne });
      const chybiTest = Kontrola.bezTestu(t('hypotezy'), t('testy')).chybi, bez = hyp.filter((r) => !kTestu(r)).map(cislo).filter((x) => chybiTest.includes(x));      // „H1 a H2: regrese“ patří k oběma
      if (bez.length && mam.some((y) => y.h)) chybi('analyza', 'testy', `Test k ${vyjmenuj(bez)}`);
    }

    // ---------- kvalitativní výzkum (JARS-Qual, tabulka 1) ----------
    function kvalitativni() {
      const ktery = t('ktery'), nazvy = radek('design', 'design').filter((e) => !(e.id === 'pins5' && ktery)).map((e) => e.text).concat(ktery || []);
      const jenTexty = !oddilVidet('participanti'), rozhovory = ano('data') || ano('skupina');
      radek('ta-reflexivni', 'design');
      radek('smis-je');
      vety('design', 'Zvolený design', [nazvy.length === 1 ? `Zvoleným designem je ${bezTecky(nazvy[0])}.` : nazvy.length > 1 && `Zvolené designy: ${vyjmenuj(nazvy)}.`,
        ano('ta-reflexivni') && 'Tematická analýza je reflexivní: kódy a témata vznikají během analýzy.', ano('ta-ramec') && 'Tematická analýza používá kódovací rámec (codebook).',
        ano('ta-shoda') && 'Tematická analýza počítá shodu mezi kodéry (coding reliability).']);
      vlastni('design', 'proc', 'Proč právě tento design');
      if (ano('smis-je')) {
        vety('design', 'Smíšený výzkum', ['Práce má i kvantitativní část s vlastní otázkou.']);
        cast('design').doplnit = 'způsob, jak obě části práce spojíte. Pole k tomu jsou v kvantitativní verzi listu v oddílu Propojení obou částí';
      }
      zbytek('design');
      vlastni('pripad', 'pripad', 'Případ a důvod jeho výběru');
      vlastni('pripad', 'pripad-zdroje', 'Zdroje dat o případu');

      vlastni('soubor', 'kdo', 'Koho práce zkoumá');
      vyberLidi();
      vlastni('soubor', 'oslovim', 'Nábor');
      const proc = radek('proc-design'), plan = t('plan');
      vzit('plan');
      const duvody = [ano('proc-design') && 'z doporučení pro zvolený design', ano('proc-sila') && 'z informační síly vzorku', ano('sezenu') && 'z toho, kolik participantů je možné získat'].filter(Boolean);
      vety('soubor', 'Počet participantů', [
        plan && (/^\d+(\s*[–-]\s*\d+)?$/.test(plan) ? `Plánovaný počet participantů je ${plan.replace(/\s*-\s*/, '–')}.` : `Plánovaný počet participantů: ${bezTecky(plan)}.`),
        duvody.length && `Počet vychází ${vyjmenuj(duvody)}.`, ano('proc-saturace') && 'Sběr pokračuje do saturace.', udaj('pocet-zduvodneni', 'Zdůvodnění počtu')]);
      if (!plan) chybi('soubor', 'plan', 'Plánovaný počet');
      if (!proc.length && !t('pocet-zduvodneni')) chybi('soubor', 'proc-design', 'Proč tolik', true);
      else if (!t('pocet-zduvodneni')) chybi('soubor', 'pocet-zduvodneni', 'Zdůvodnění počtu');
      pocty('soubor', 'Počty', ['osloveno', 'odmitli', 'rozhovoru'], (c) => {
        const casti2 = [];
        const sami = ano('vyber-samovyber');         // u samovýběru jsou v poli „osloveno“ lidé, kteří se přihlásili
        if (c.osloveno !== null) casti2.push(`${sami ? tvar(c.osloveno, 'přihlásil se', 'přihlásili se', 'přihlásilo se') : tvar(c.osloveno, 'osloven byl', 'osloveni byli', 'osloveno bylo')} ${lidi(c.osloveno)}`);
        if (c.odmitli === 0) casti2.push('nikdo neodmítl ani neodstoupil');
        else if (c.odmitli !== null) casti2.push(`${tvar(c.odmitli, 'odmítl, nepřišel nebo odstoupil', 'odmítli, nepřišli nebo odstoupili', 'odmítlo, nepřišlo nebo odstoupilo')} ${casti2.length ? pocet(c.odmitli) : lidi(c.odmitli)}`);
        if (c.rozhovoru !== null) casti2.push(`${tvar(c.rozhovoru, 'uskutečnil se', 'uskutečnily se', 'uskutečnilo se')} ${pocet(c.rozhovoru)} ${tvar(c.rozhovoru, 'rozhovor', 'rozhovory', 'rozhovorů')}`);
        return [jednaVeta(casti2)];
      });
      pocty('soubor', 'Skupiny', ['pocet-skupin', 'pocet-ve-skupinach'], (c) => [jednaVeta([c['pocet-skupin'] !== null &&
        `${tvar(c['pocet-skupin'], 'uskutečnila se', 'uskutečnily se', 'uskutečnilo se')} ${pocet(c['pocet-skupin'])} ${tvar(c['pocet-skupin'], 'skupina', 'skupiny', 'skupin')}`,
        c['pocet-ve-skupinach'] !== null && `ve skupinách ${tvar(c['pocet-ve-skupinach'], 'byl', 'byli', 'bylo')} ${lidi(c['pocet-ve-skupinach'])}`])]);
      pocty('soubor', 'Odpovědi', ['pocet-odpovedi', 'pocet-pouzitelnych', 'delka-odpovedi'], (c) => [jednaVeta([c['pocet-odpovedi'] !== null &&
        `otázky ${tvar(c['pocet-odpovedi'], 'vyplnil', 'vyplnili', 'vyplnilo')} ${lidi(c['pocet-odpovedi'])}`,
        c['pocet-pouzitelnych'] !== null && `${tvar(c['pocet-pouzitelnych'], 'použitelná je', 'použitelné jsou', 'použitelných je')} ${pocet(c['pocet-pouzitelnych'])} ${tvar(c['pocet-pouzitelnych'], 'odpověď', 'odpovědi', 'odpovědí')}`]),
        c['delka-odpovedi'] !== null && `Obvyklá délka odpovědi je ${pocet(c['delka-odpovedi'])} ${tvar(c['delka-odpovedi'], 'slovo', 'slova', 'slov')}.`]);
      if (!jenTexty) vlastni('soubor', 'ukonceni', 'Ukončení sběru');
      if (jenTexty) { bezDoplneni('soubor', 'reflexivita'); cast('etika').doplnit = ''; cast('sber').doplnit = ''; }

      const druhy = radek('txt-internet', 'texty');
      vety('texty', 'Druh textů', [druhy.length && velke(seznam(druhy.map((e) => bezZavorek(e.text)))) + '.']);
      opis('texty', 'txt-odkud', 'Odkud texty jsou');
      opis('texty', 'txt-kriteria', 'Kritéria výběru');
      vety('texty', 'Plánovaný počet', [t('txt-kolik') && bezTecky(t('txt-kolik')) + (cele(t('txt-kolik')) !== null ? ` ${tvar(cele(t('txt-kolik')), 'text', 'texty', 'textů')}.` : '.')]);
      pocty('texty', 'Počty textů', ['pocet-textu-nalezeno', 'pocet-textu', 'pocet-autoru'], (c) => { const a = c['pocet-textu-nalezeno'], b = c['pocet-textu'], x = c['pocet-autoru']; return [jednaVeta([
        a !== null && `${tvar(a, 'nalezen byl', 'nalezeny byly', 'nalezeno bylo')} ${pocet(a)} ${tvar(a, 'text', 'texty', 'textů')}`,
        b !== null && `${tvar(b, 'zařazen', 'zařazeny', 'zařazeno')} ${pocet(b)}${a === null ? ' ' + tvar(b, 'text', 'texty', 'textů') : ''}`]),
        x !== null && `Texty jsou od ${pocet(x)} ${x === 1 ? 'člověka nebo účtu' : 'lidí nebo účtů'}.`]; });

      const data = radek('data', 'sber'), zaznam = radek('zaznam', 'sber'), jina = t('data-jina');
      const cim = !ano('skupina') ? 'Rozhovory' : ano('data') ? 'Rozhovory a skupiny' : 'Skupiny', ceho = !ano('skupina') ? 'rozhovoru' : ano('data') ? 'rozhovoru nebo skupiny' : 'skupiny';
      vzit('trvani');
      const trvani = vetaTrvani(v, cim), otazky = st.s && Array.isArray(st.s.o) ? st.s.o.filter((x) => x && s(x.q)) : [], doplnujici = otazky.reduce((n, x) => n + s(x.d).split('\n').filter((y) => y.trim()).length, 0);
      const DRUHY = { 'data-otevrene': 'odpovědi na otevřené otázky v dotazníku' };
      // skutečná délka stačí, plánovaná pak nechybí
      if (t('trvani') || trvani) cast('sber').chybi = cast('sber').chybi.filter((x) => x.id !== id('plan-delka'));
      vety('sber', 'Data', [data.length && `Data tvoří ${vyjmenuj(data.map((e) => (e.id === id('jina-data') ? jina || 'jiná data' : e.id === role['data-otevrene'] ? DRUHY['data-otevrene'] : bezZavorek(e.text))))}.`,
        otazky.length && `Scénář rozhovoru má ${pocet(otazky.length)} ${tvar(otazky.length, 'hlavní otázku', 'hlavní otázky', 'hlavních otázek')}` +
          (doplnujici ? ` a ${pocet(doplnujici)} ${tvar(doplnujici, 'doplňující', 'doplňující', 'doplňujících')}.` : '.'),
        t('plan-delka') && !t('trvani') && !trvani && (minuty(t('plan-delka')) ? `Plánovaná délka ${ceho} je ${minuty(t('plan-delka')).replace('minutu', 'minuta')}.` : `Plánovaná délka ${ceho} (min): ${bezTecky(t('plan-delka'))}.`),
        trvani || (t('trvani') && (minuty(t('trvani')) ? `${cim} trvaly ${minuty(t('trvani'))}.` : `Délka (min): ${bezTecky(t('trvani'))}.`)),
        zaznam.length && `Způsob záznamu: ${vyjmenuj(zaznam.map((e) => e.text))}.`]);
      if (rozhovory && !otazky.length) chybi('sber', ano('data') ? 'data' : 'skupina', 'Scénář rozhovoru');
      if (rozhovory && !t('trvani') && !trvani) chybi('sber', 'trvani', ano('data') ? 'Délka rozhovorů' : 'Délka skupin');
      radek('fs-skupin', 'sber');
      vety('sber', 'Fokusní skupiny', [udaj('fs-skupin', 'Plánovaný počet skupin'), udaj('fs-lidi', 'Lidí ve skupině'), udaj('fs-rozdeleni', 'Rozdělení do skupin'), udaj('fs-vede', 'Kdo skupinu vede a kdo zapisuje')]);
      radek('ot-doptat', 'sber');
      vety('sber', 'Otevřené otázky', [udaj('ot-otazek', 'Počet otevřených otázek'), udaj('ot-odpovedi', 'Očekávaný počet odpovědí'), ano('ot-doptat') && 'Lidí, kteří odpověděli, je možné se doptat.']);
      radek('poz-co', 'sber');
      opis('sber', 'poz-co', 'Co a kde se pozoruje');
      opis('sber', 'poz-kolikrat', 'Plánovaný rozsah pozorování');
      opis('sber', 'poz-role', 'Role při pozorování');
      opis('sber', 'poz-poznamky', 'Zápis poznámek');
      pocty('sber', 'Uskutečněná pozorování', ['pocet-pozorovani', 'hodin-pozorovani'], (c) => { const n = c['pocet-pozorovani'], x = c['hodin-pozorovani']; return [jednaVeta([
        n !== null && `${tvar(n, 'proběhlo', 'proběhla', 'proběhlo')} ${pocet(n)} pozorování`, x !== null && `celkem ${pocet(x)} ${tvar(x, 'hodina', 'hodiny', 'hodin')}`])]; });
      terminSberu('sber');
      if (jenTexty) vlastni('sber', 'ukonceni', 'Ukončení sběru');
      zbytek('sber');
      uzavreni('sber');
      vlastni('sber', 'odchylky', 'Změny proti plánu');

      vlastni('analyza', 'postup', 'Zavedený postup');
      vlastni('analyza', 'domeny', 'Domény');
      radek('kody', 'analyza');
      const obojeKody = ano('oboji') || (ano('induktivni') && ano('deduktivni'));
      vety('analyza', 'Kódování', [obojeKody ? 'Kódování je induktivní i deduktivní.' : ano('induktivni') ? 'Kódování je induktivní.' : ano('deduktivni') && 'Kódování je deduktivní.']);
      vlastni('analyza', 'jednotka', 'Kódovaná jednotka');
      const cesta = (window.Kodovani && Kodovani.nacti ? Kodovani.nacti(v) : []).filter((x) => x.u.trim() && x.k.trim() && x.t.trim());
      if (cesta.length) cast('analyza').bloky.push({ typ: 'tabulka', nazev: 'Příklady cesty od úryvku k tématu', hlava: ['Úryvek', 'Kódy', 'Téma'], sirky: [50, 28, 22], radky: cesta.map((x) => [(x.o.trim() ? x.o.trim() + ': ' : '') + x.u.trim(), x.k.trim(), x.t.trim()]) });

      const kvalita = radek('kvalita', 'kvalita');
      if (kvalita.length) vety('kvalita', 'Postupy', [`Kvalitu analýzy ${kvalita.length > 1 ? 'zajišťují tyto postupy' : 'zajišťuje tento postup'}: ${vyjmenuj(kvalita.map((e) => e.text))}.`]);

      vlastni('reflexivita', 'vztah', 'Vztah k tématu');
      vlastni('reflexivita', 'cekam', 'Očekávání');
      vzit('komise');
      vety('etika', 'Etická komise', [ano('komise') && 'Výzkum vyžaduje souhlas etické komise.']);
      radek('cit-prevypravim', 'etika');
      vety('etika', 'Citace z příspěvků', [ano('cit-prevypravim') && 'Příspěvky jsou převyprávěné vlastními slovy.', ano('cit-souhlas') && 'Příspěvky se citují doslova se souhlasem.', ano('cit-bez') && 'Příspěvky se citují doslova bez souhlasu.']);
      vlastni('etika', 'ulozeni', 'Uložení dat');
    }

    // ---------- přehledová práce (PRISMA 2020, metody) ----------
    function prehledova() {
      const typ = radek('typ', 'otazka');
      const zname = jdeO(typ);
      if (typ.length) vety('otazka', 'Typ práce', [zname.length && `Jde o ${vyjmenuj(zname)}.`, ano('typ-jiny') && `${zname.length ? 'Další typ přehledu' : 'Typ přehledu'}: ${bezTecky(t('typ-jiny-ktery') || 'jiný přehled')}.`,
        ano('navrh') && 'Součástí práce je návrh vlastního výzkumu.']);
      radek('navrh');
      vlastni('otazka', 'otazka', 'Hlavní otázka');

      const protokol = videt('protokol-sepsany') ? 'protokol' : 'otazka';
      radek('protokol-sepsany', 'protokol');
      vety('protokol', 'Protokol', [ano('protokol-sepsany') && 'Protokol přehledu je sepsaný.', ano('protokol-registrovany') && 'Protokol je registrovaný.', ano('protokol-ne') && 'Protokol registrovaný nebude.', udaj('protokol-kde', 'Kde je')]);
      uzavreni(protokol);
      vlastni('protokol', 'odchylky', 'Změny proti protokolu');

      const nazvy = radek('databaze').map((e) => e.text).concat(t('db-jina') ? bezTecky(t('db-jina')) : []);
      if (nazvy.length) vety('vyhledavani', 'Prohledané databáze', [vyjmenuj(nazvy) + '.']);
      else chybi('vyhledavani', 'databaze', 'Databáze', true);
      const hledani = (window.Reserse && Reserse.cti ? Reserse.cti(v).z : []).filter((x) => x.v.trim() || x.n.trim());
      vlastni('vyhledavani', 'vyraz', 'Vyhledávací výraz', hledani.length > 0);
      if (hledani.length) cast('vyhledavani').bloky.push({ typ: 'tabulka', nazev: 'Záznam hledání', hlava: ['Databáze', 'Datum', 'Výraz a filtry', 'Výsledky'], sirky: [18, 14, 54, 14],
        radky: hledani.map((x) => [x.d.trim(), x.t && x.t.split('-').reverse().map(Number).join('. '), [x.v.trim(), x.f.trim() && `Filtry: ${x.f.trim()}`].filter(Boolean).join('\n'), cele(x.n) !== null ? pocet(cele(x.n)) : x.n.trim()]) });
      vlastni('vyhledavani', 'obdobi', 'Období a jazyky');
      const dalsi = radek('zdroje-seznamy', 'vyhledavani');
      if (dalsi.length) vety('vyhledavani', 'Další zdroje', [velke(seznam(dalsi.map((e) => e.text))) + '.']);
      const datum = t('datum');
      vzit('datum');
      if (datum) vety('vyhledavani', 'Poslední hledání', [jeDatum(datum) ? `Poslední hledání proběhlo ${datum}` + (/\.$/.test(datum) ? '' : '.') : datum]);
      else chybi('vyhledavani', 'datum');

      if (!oddilVidet('vyber')) { cast('vyber').nadpis = 'Výběr zdrojů'; bezDoplneni('vyber'); }
      vlastni('vyber', 'zarazeni', 'Kritéria zařazení');
      vlastni('vyber', 'vyrazeni', 'Kritéria vyřazení');
      radek('kdo', 'vyber');
      vety('vyber', 'Kdo studie vybírá', [ano('vybira-cast') ? 'Studie vybírá jedna osoba a část záznamů nezávisle posoudí druhý člověk.' : ano('vybira-sam') && 'Studie vybírá jedna osoba.', ano('vybira-dva') && 'Studie vybírají dva lidé nezávisle na sobě.', ano('vybira-vedouci') && 'Na výběru se podílí vedoucí práce.']);
      pocty('vyber', 'Počty', ['nalezeno', 'jine-zdroje', 'bez-duplicit', 'plne-texty', 'zarazeno'], (c) => {
        const prvni = [], n = c.nalezeno, j = c['jine-zdroje'], b = c['bez-duplicit'], p = c['plne-texty'], z = c.zarazeno;
        if (n !== null) prvni.push(`${tvar(n, 'nalezen byl', 'nalezeny byly', 'nalezeno bylo')} ${pocet(n)} ${tvar(n, 'záznam', 'záznamy', 'záznamů')}`);
        if (j) prvni.push(`${n === null ? 'z jiných zdrojů než z databází' : `z jiných zdrojů ${tvar(j, 'další', 'další', 'dalších')}`} ${pocet(j)}`);
        if (b !== null) prvni.push(`po odstranění duplicit ${tvar(b, 'zůstal', 'zůstaly', 'zůstalo')} ${pocet(b)}${prvni.length ? '' : ' ' + tvar(b, 'záznam', 'záznamy', 'záznamů')}`);
        // texty, které se nepodařilo získat, se jako v diagramu mezi posouzené nepočítají
        const { nedostupne: x, posouzene: q } = Tok.plneTexty(v);
        return [jednaVeta(prvni), p !== null && (q >= 0 ? `V plném znění ${tvar(q, 'byl posouzen', 'byly posouzeny', 'bylo posouzeno')} ${pocet(q)} ${tvar(q, 'text', 'texty', 'textů')}${x ? `, ${pocet(x)} se nepodařilo získat` : ''}.` :
          `Hledaných plných textů: ${pocet(p)}, nepodařilo se získat ${pocet(x)}.`),
          z !== null && `Do přehledu ${tvar(z, 'byl zařazen', 'byly zařazeny', 'bylo zařazeno')} ${pocet(z)} ${tvar(z, 'článek', 'články', 'článků')}.`];
      });
      vlastni('vyber', 'duvody', 'Důvody vyřazení plných textů');
      const tok = window.Tok && Tok.model && Tok.model(v);
      if (tok) cast('vyber').bloky.push({ typ: 'tok', nazev: tok.nazev });

      vlastni('udaje', 'udaje', 'Zapisované údaje');
      radek('udaje-sam', 'udaje');
      vety('udaje', 'Kdo údaje zapisuje', [ano('udaje-sam') && 'Údaje zapisuje jedna osoba.', ano('udaje-kontrola') && 'Údaje zapisuje jedna osoba a druhá zkontroluje část z nich.', ano('udaje-dva') && 'Údaje zapisují dva lidé nezávisle na sobě.']);
      const jenScoping = ano('typ-scoping') && !ano('typ-systematický') && !ano('typ-metaanalýza');      // u scoping review je hodnocení kvality nepovinné
      vlastni('kvalita', 'kvalita', 'Nástroj nebo kritéria', jenScoping);
      vlastni('dukazy', 'sila-dukazu', 'Rozlišení dobře a slabě doložených tvrzení');
      vlastni('synteza', 'synteza', 'Postup syntézy');

      const miry = radek('ma-r', 'metaanalyza');
      vety('metaanalyza', 'Míra efektu', [miry.length && vyjmenuj(miry.map((e) => e.text)) + '.', udaj('ma-jina', 'Jiná míra nebo převody')]);
      radek('ma-nahodne', 'metaanalyza');
      vety('metaanalyza', 'Model', [ano('ma-nahodne') && 'Metaanalýza používá model náhodných efektů.', ano('ma-fixni') && 'Metaanalýza používá model s fixním efektem.', udaj('ma-proc', 'Předpoklad o studiích')]);
      radek('ma-jeden', 'metaanalyza');
      vety('metaanalyza', 'Závislost efektů', [ano('ma-jeden') && 'Z každé studie vstupuje jeden efekt.', ano('ma-vic') && 'Z jedné studie může vstoupit víc efektů.', udaj('ma-zavislost', 'Jejich závislost')]);
      vlastni('metaanalyza', 'ma-heterogenita', 'Heterogenita a moderátory');
      vlastni('metaanalyza', 'ma-publikacni', 'Publikační zkreslení');

      vlastni('navrh', 'n-otazky', 'Otázky a hypotézy');
      const navrh = radek('n-kvant', 'navrh').map((e) => e.text);
      vety('navrh', 'Design', [navrh.length && `Návrh je ${vyjmenuj(navrh)}.`, t('n-design') && velke(bezTecky(t('n-design'))) + '.']);
      vlastni('navrh', 'n-kdo', 'Výzkumný soubor');
      vlastni('navrh', 'n-nastroje', 'Sběr dat a nástroje');
      vlastni('navrh', 'n-analyza', 'Analýza');
      vlastni('navrh', 'n-vysledky', 'Co by znamenaly možné výsledky');
      vlastni('navrh', 'n-uskutecneni', 'Podmínky uskutečnění');
    }
  }

  // ---------- výstupy: schránka a Word ----------
  const jeObsah = (casti) => casti.some((c) => c.bloky.length);
  const NADPIS1 = { q: 'Metoda', k: 'Metoda', p: 'Postup rešerše' };

  /** Podklady jako prvky HTML pro schránku (nadpisy, odstavce, tabulky; bez obrázku DAGu). */
  function doHtml(v, casti) {
    const box = h('div');
    h('h1', { text: NADPIS1[v] }, box);
    for (const c of casti.filter((y) => y.bloky.length)) {
      h('h2', { text: c.nadpis }, box);
      for (const b of c.bloky) {
        if (b.typ === 'popisek') {
          const radky = b.text.split('\n').filter((r) => r.trim());
          const p = h('p', {}, box);
          h('b', { text: b.nazev + ': ' }, p);
          p.appendChild(document.createTextNode(radky[0] || ''));
          for (const r of radky.slice(1)) h('p', { text: r }, box);
        } else if (b.typ === 'odstavec') h('p', { text: b.t }, box);
        else if (b.typ === 'tabulka') {
          if (b.nazev) h('b', { text: b.nazev }, h('p', {}, box));
          const tab = h('table', { border: '1', style: { borderCollapse: 'collapse' } }, box);
          const hr = h('tr', {}, tab);
          for (const x of b.hlava) h('th', { text: x }, hr);
          for (const r of b.radky) { const tr = h('tr', {}, tab); for (const x of r) { const td = h('td', {}, tr); x.split('\n').forEach((y, i) => { if (i) h('br', {}, td); td.appendChild(document.createTextNode(y)); }); } }
          h('p', {}, box);
        }
      }
    }
    return box;
  }
  /** Podklady jako prostý text. */
  function doTextu(v, casti) {
    const out = [NADPIS1[v].toUpperCase()];
    for (const c of casti.filter((y) => y.bloky.length)) {
      out.push('', c.nadpis.toUpperCase());
      for (const b of c.bloky) {
        if (b.typ === 'popisek') out.push(`${b.nazev}: ${b.text}`);
        else if (b.typ === 'odstavec') out.push(b.t);
        else if (b.typ === 'tabulka') out.push((b.nazev ? b.nazev + '\n' : '') + [b.hlava, ...b.radky].map((r) => r.map((x) => x.replace(/\s*\n\s*/g, '; ')).join('\t')).join('\n'));
      }
    }
    return out.join('\n');
  }
  /** Zkopíruje formátovaný i prostý text; starší prohlížeč přes execCommand, nakonec aspoň prostý text. */
  async function zkopiruj(v, casti) {
    const el = doHtml(v, casti), text = doTextu(v, casti);
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([el.outerHTML], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      return true;
    } catch (_) { /* zkusí se událost kopírování */ }
    let ok = false;
    const pri = (e) => { e.preventDefault(); e.clipboardData.setData('text/html', el.outerHTML); e.clipboardData.setData('text/plain', text); ok = true; };
    document.addEventListener('copy', pri, true);
    try { document.execCommand('copy'); } catch (_) { ok = false; }
    document.removeEventListener('copy', pri, true);
    return ok || CL.doSchranky(text);
  }

  const vetaDoplnit = (v, c) => (c.doplnit ? `${v === 'p' ? 'Do popisu' : 'Do kapitoly'} patří také ${c.doplnit}.` : '');
  /** Diagram výběru studií z nástroje tok.js jako prvek SVG. */
  const tokSvg = (v) => document.importNode(new DOMParser().parseFromString(Tok.svg(v), 'image/svg+xml').documentElement, true);
  const vypisChybi = (c) => c.chybi.map((x) => x.nazev).join(', ');
  /** Bloky pro word.js: kapitola a na konci seznam toho, co ještě doplnit. */
  function doWordu(v, casti) {
    const bloky = [{ typ: 'nadpis', u: 1, t: NADPIS1[v] }, { typ: 'odstavec', styl: 'poznamka', t: 'Podklady z Metodologického checklistu. Přepište je do souvislého textu práce.' }];
    for (const c of casti.filter((y) => y.bloky.length)) {
      bloky.push({ typ: 'nadpis', u: 2, t: c.nadpis });
      for (const b of c.bloky) {
        if (b.typ === 'dag') bloky.push({ typ: 'obrazek', ...Word.dagSvg(v), sirkaCm: 14, popis: 'DAG: předpokládané vztahy mezi proměnnými' });
        else if (b.typ === 'tok') bloky.push({ typ: 'obrazek', svg: tokSvg(v), sirkaCm: 14, popis: b.nazev, alt: Tok.popis(v) });
        else bloky.push(b);
      }
    }
    const doplnit = casti.filter((c) => c.chybi.length || c.doplnit);
    if (doplnit.length) bloky.push({ typ: 'nadpis', u: 1, t: 'Co ještě doplnit' });
    for (const c of doplnit) bloky.push({ typ: 'popisek', nazev: c.nadpis, text: [c.chybi.length && `V listu zatím chybí: ${vypisChybi(c)}.`, vetaDoplnit(v, c)].filter(Boolean).join('\n') });
    return bloky;
  }

  // ---------- okno ----------
  function dagNaWeb(v, kam) {
    const r = Dag.parse(CL.stav[v].g);
    if (r.chyba) return;
    const plocha = h('div', { class: 'metoda-dag', tabindex: '0', role: 'group', 'aria-label': 'Obrázek DAGu' }, kam);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', Word.dagSvg(v).alt);
    plocha.appendChild(svg);
    Dag.render(svg, r.graf, 640, 300, { web: true });
    const leg = h('ul', { class: 'dag-legenda' }, kam);
    for (const [trida, t] of Dag.legenda(r.graf)) h('span', { text: t }, h('li', { class: trida }, leg));
  }

  function blokNaWeb(v, b, kam) {
    if (b.typ === 'popisek') {
      const r = h('div', { class: 'metoda-radek' }, kam);
      h('h4', { text: b.nazev }, r);
      const d = h('div', { class: 'metoda-text' }, r);
      for (const x of b.text.split('\n').filter((y) => y.trim())) h('p', { text: x }, d);
    } else if (b.typ === 'odstavec') h('p', { class: 'metoda-text', text: b.t }, kam);
    else if (b.typ === 'tabulka') {
      if (b.nazev) h('h4', { class: 'metoda-nad-tabulkou', text: b.nazev }, kam);
      const t = h('table', { class: 'tabulka metoda-tabulka' }, kam);
      const hr = h('tr', {}, h('thead', {}, t));
      b.hlava.forEach((x) => (x ? h('th', { scope: 'col', text: x }, hr) : h('td', {}, hr)));
      const tb = h('tbody', {}, t);
      for (const r of b.radky) { const tr = h('tr', {}, tb); r.forEach((x, i) => h('td', { 'data-sloupec': b.hlava[i] || null, class: !x ? 'prazdna' : b.hlava[i] ? null : 'metoda-cislo', text: x || '' }, tr)); }
    } else if (b.typ === 'dag') {
      const r = h('div', { class: 'metoda-radek' }, kam);
      h('h4', { text: 'DAG' }, r);
      dagNaWeb(v, h('div', { class: 'metoda-dag-obal' }, r));
    } else if (b.typ === 'tok') {
      h('h4', { class: 'metoda-nad-tabulkou', text: b.nazev }, kam);
      const plocha = h('div', { class: 'metoda-dag metoda-tok', tabindex: '0', role: 'group', 'aria-label': b.nazev }, kam), svg = tokSvg(v);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', Tok.popis(v));
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      plocha.appendChild(svg);
    }
  }

  function okno(v) {
    const casti = podklady(v), box = h('div', { class: 'metoda' }), mimo = vetaMimoDesign(v), kdy = v === 'p' ? 'Během výběru studií a po něm' : 'Během sběru a po něm';
    h('p', { class: 'poznamka', text: `Vaše texty z listu seřazené pod nadpisy ${v === 'p' ? 'popisu rešerše' : 'kapitoly Metoda'}. Věty z čísel a označených možností složila stránka. ` +
      'Z podkladů napište do práce souvislý text a doplňte, co chybí.' }, box);
    if (mimo) h('p', { class: 'poznamka', text: mimo }, box);
    const ted = casti.reduce((n, c) => n + c.chybi.filter((x) => !x.po).length, 0), po = casti.reduce((n, c) => n + c.chybi.filter((x) => x.po).length, 0);
    h('p', { class: 'metoda-souhrn', text: [ted || po ? ted && `Zatím chybí ${CL.tvar(ted, 'údaj', 'údaje', 'údajů')}.` : 'V listu je vyplněné všechno, co podklady potřebují.',
      po ? `${kdy} ${tvar(po, 'přibude', 'přibudou', 'přibude')} ${CL.tvar(po, 'údaj', 'údaje', 'údajů')}.` : ''].filter(Boolean).join(' ') }, box);

    const jdiNa = (c, trida, uvod) => {
      if (!c.length) return null;
      const d = h('div', { class: 'metoda-chybi ' + trida, role: 'group', 'aria-label': uvod });
      h('span', { class: 'metoda-chybi-uvod', text: uvod }, d);
      for (const x of c) {
        const b = h('button', { type: 'button', class: 'male', text: x.nazev }, d);
        b.addEventListener('click', () => { N.zavri(); Formular.ukaz(v, x.id); });
      }
      return d;
    };
    for (const c of casti) {
      const sek = h('section', { class: 'metoda-cast', 'aria-labelledby': `metoda-${c.id}` }, box);
      h('h3', { id: `metoda-${c.id}`, text: c.nadpis }, sek);
      for (const b of c.bloky) blokNaWeb(v, b, sek);
      for (const d of [jdiNa(c.chybi.filter((x) => !x.po), '', 'Zatím chybí:'), jdiNa(c.chybi.filter((x) => x.po), 'po', `${kdy}:`)]) if (d) sek.appendChild(d);
      if (c.doplnit) h('p', { class: 'poznamka metoda-doplnit', text: vetaDoplnit(v, c) }, sek);
    }

    const akce = h('div', { class: 'lista-akci' }, box);
    const kopirovat = CL.tlacitko('Zkopírovat', 'kopirovat', akce, 'hlavni'), word = CL.tlacitko('Stáhnout pro Word', 'stahnout', akce);
    const prazdne = () => { if (jeObsah(casti)) return false; CL.zprava('V listu zatím není nic, co by do podkladů patřilo.', true); return true; };
    kopirovat.addEventListener('click', async () => {
      if (prazdne()) return;
      const ok = await zkopiruj(v, casti);
      CL.zprava(!ok ? 'Kopírování se nepodařilo. Stáhněte podklady pro Word.' : casti.some((c) => c.bloky.some((b) => b.typ === 'dag')) ?
        'Podklady jsou zkopírované, obrázek DAGu je v souboru pro Word.' : 'Podklady jsou zkopírované.', !ok);
    });
    word.addEventListener('click', async () => {
      if (prazdne()) return;
      word.disabled = true;
      await Word.stahni(v, doWordu(v, casti), NAZEV[v], v === 'p' ? 'reserse' : 'metoda');
      word.disabled = false;
      word.focus();
    });
    N.otevri(NAZEV[v], box);
    // DAG: oříznout prázdné okraje a ukázat ve skutečné velikosti (rozměry jdou změřit až v otevřeném okně)
    const dag = box.querySelector('.metoda-dag:not(.metoda-tok) svg'), b = dag && dag.getBBox();
    if (b && b.width) {
      dag.setAttribute('viewBox', `${b.x - 12} ${b.y - 12} ${b.width + 24} ${b.height + 24}`);
      dag.style.width = `${Math.ceil(b.width + 24)}px`;
    }
  }

  window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || [];
  window.ZDROJE_NASTROJU.push(
    ['Pořadí údajů v podkladech pro kapitolu Metoda, kvantitativní výzkum (standardy JARS-Quant).', 'Appelbaum, M., Cooper, H., Kline, R. B., Mayo-Wilson, E., Nezu, A. M., & Rao, S. M. (2018). ' +
      'Journal article reporting standards for quantitative research in psychology: The APA Publications and Communications Board task force report. American Psychologist, 73(1), 3–25.', 'https://doi.org/10.1037/amp0000191'],
    ['Pořadí údajů v podkladech pro kapitolu Metoda, kvalitativní výzkum (standardy JARS-Qual).', 'Levitt, H. M., Bamberg, M., Creswell, J. W., Frost, D. M., Josselson, R., & Suárez-Orozco, C. (2018). ' +
      'Journal article reporting standards for qualitative primary, qualitative meta-analytic, and mixed methods research in psychology: The APA Publications and Communications Board task force report. American Psychologist, 73(1), 26–46.', 'https://doi.org/10.1037/amp0000151'],
    ['Pořadí údajů v podkladech pro popis rešerše (PRISMA 2020).', 'Page, M. J., McKenzie, J. E., Bossuyt, P. M., Boutron, I., Hoffmann, T. C., Mulrow, C. D., Shamseer, L., Tetzlaff, J. M., Akl, E. A., Brennan, S. E., Chou, R., Glanville, J., ' +
      'Grimshaw, J. M., Hróbjartsson, A., Lalu, M. M., Li, T., Loder, E. W., Mayo-Wilson, E., McDonald, S., … Moher, D. (2021). The PRISMA 2020 statement: An updated guideline for reporting systematic reviews. BMJ, 372, Article n71.', 'https://doi.org/10.1136/bmj.n71']);

  N.registruj({ verze: ['q', 'k'], text: NAZEV.q, ikona: 'zapis', akce: okno, poradi: 10, skupina: 'vystupy' });
  N.registruj({ verze: 'p', text: NAZEV.p, ikona: 'zapis', akce: okno, poradi: 10, skupina: 'vystupy' });

  return { okno, podklady, vetaMimoDesign };
})();
