/* Diagram toku z počtů v listu: participanti (kvantitativní verze), nábor (kvalitativní verze), výběr studií podle PRISMA 2020
   (přehledová verze). Karta je v listu hned za řádkem s počty a ukáže se, když jsou vyplněné aspoň dva. Nic neukládá: čte počty
   podle CL.D.role a pole s důvody vyřazení („nedokončený dotazník 38, chybná kontrolní otázka 14“), rozdíly dopočítá.
   Co na sebe nenavazuje, je v rámečku napsané slovy a rámeček má čárkovaný okraj. Diagram jde stáhnout (PNG 300 dpi, SVG),
   zkopírovat jako text a tiskne se v přílohách.
   U experimentu se tok větví podle podmínek (pole Počty podle podmínek, role exp-pocty): „samotestování: 131 / 104 / 102“.
   V kvalitativní verzi má každý druh dat (rozhovory a skupiny, odpovědi z dotazníku, texty) vlastní část diagramu. */
'use strict';
window.Tok = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const PISMO_TISK = 'Arial, "Liberation Sans", Helvetica, sans-serif';
  const NBSP = '\u00a0';

  // ---------- kreslení: pomocné (používá i harmonogram.js) ----------
  function svgPrvek(tag, attrs, rodic) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) e.setAttribute(k, v);
    if (rodic) rodic.appendChild(e);
    return e;
  }
  /** Hodnota barvy z proměnné style.css; píše se přímo do SVG, aby platila i ve staženém souboru. */
  const barva = (jmeno) => getComputedStyle(document.documentElement).getPropertyValue(jmeno).trim() || '#000';
  const pismoStranky = () => getComputedStyle(document.body).fontFamily || PISMO_TISK;

  const platno = document.createElement('canvas').getContext('2d');
  const sirkaTextu = (t, font) => { platno.font = font; return platno.measureText(t).width; };
  /** Rozdělí text na řádky podle skutečné šířky písma. Jednopísmenné předložky zůstanou u dalšího slova, dlouhé slovo se rozdělí. */
  function zalom(text, sirka, font) {
    const slova = String(text).replace(/(^|\s)([ksvzouiaKSVZOUIA])\s+(?=\S)/g, `$1$2${NBSP}`).split(/[ \n\t]+/).filter(Boolean);
    const radky = [];
    let r = '';
    for (let s of slova) {
      if (sirkaTextu(r ? `${r} ${s}` : s, font) <= sirka) { r = r ? `${r} ${s}` : s; continue; }
      if (r) radky.push(r);
      while (s.length > 1 && sirkaTextu(s, font) > sirka) {
        let i = s.length - 1;
        while (i > 1 && sirkaTextu(s.slice(0, i), font) > sirka) i--;
        radky.push(s.slice(0, i));
        s = s.slice(i);
      }
      r = s;
    }
    if (r) radky.push(r);
    return radky;
  }

  // ---------- čtení listu ----------
  const idRole = (v, jmeno) => (CL.D.role[v] || {})[jmeno];
  const textPole = (v, id) => { const t = id && CL.stav[v].t[id]; return typeof t === 'string' ? t.trim() : ''; };
  /** Počet z textu: první číslo, „231“, „1 204“, „200 lidí ve věku 18–65“. Rozpětí („10–12“) ani text bez čísla počet není. */
  function pocetZTextu(t) {
    const m = t.replace(/(\d)[\s.](?=\d{3}(?!\d))/g, '$1').match(/\d+(\s*(?:[–-]|až)\s*\d+)?/);
    return m && !m[1] && m[0].length < 9 ? Number(m[0]) : NaN;
  }
  /** „1,240“ tak, jak tisíce píšou databáze → „1240“ */
  const bezCarek = (t) => t.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const pocet = (v, jmeno) => pocetZTextu(bezCarek(textPole(v, idRole(v, jmeno))));
  const je = Number.isFinite;

  const KOHO = '(?:lid[iíé]|člověk\\S*|osob\\S*|participant\\S*|respondent\\S*|studi\\S*|text\\S*|člán\\S*|záznam\\S*|krát|[×x])';
  const NA_KONCI = new RegExp(`^(.*?[^\\d\\s(=:–-])[\\s:–-]*\\(?\\s*(?:n\\s*=\\s*)?(\\d{1,8})(?:\\s*${KOHO})?\\)?$`, 'i');
  const NA_ZACATKU = new RegExp(`^(\\d{1,8})\\s*(?:${KOHO}(?=\\s))?\\s*[:–-]?\\s*(\\D.*)$`, 'i');
  /** „důvod 38, jiný důvod (14)“ → [{ t: 'důvod', n: 38 }, …]; číslo může být i na začátku. Část bez čísla má n = NaN.
      Tisíce smějí být s mezerou („1 204“) a procento v závorce za počtem se vynechá. */
  function rozeber(text) {
    const out = [], cisty = String(text || '').replace(/(\d)[ \u00a0\u202f.](?=\d{3}(?!\d))/g, '$1').replace(/[ \u00a0]*\([ \u00a0]*\d+(?:[.,]\d+)?[ \u00a0]*%[ \u00a0]*\)/g, '');
    for (const radek of cisty.split(/[\n;]+/)) {
      let zbytek = '';                              // „nesplnili věk, vzdělání 12“: čárka uvnitř důvodu
      for (const kus of radek.split(/,(?!\d)/)) {
        const t = kus.trim().replace(/^[•*–-]\s*/, '').replace(/\.$/, '').trim();
        if (!t) continue;
        const naKonci = t.match(NA_KONCI), naZacatku = t.match(NA_ZACATKU);
        if (naKonci) { out.push({ t: (zbytek ? `${zbytek}, ` : '') + naKonci[1].trim(), n: Number(naKonci[2]) }); zbytek = ''; }
        else if (naZacatku) { if (zbytek) out.push({ t: zbytek, n: NaN }); out.push({ t: naZacatku[2].trim(), n: Number(naZacatku[1]) }); zbytek = ''; }
        else zbytek = zbytek ? `${zbytek}, ${t}` : t;
      }
      if (zbytek) out.push({ t: zbytek, n: NaN });
    }
    return out.slice(0, 20);
  }
  const soucet = (d) => d.reduce((s, x) => s + (je(x.n) ? x.n : 0), 0);
  const VETA = /(^|\s)(jsem|jsme|protože|jelikož|neboť)(?=[\s,.]|$)/i;
  /** Důvody do rámečku: krátké, s počty. Souvislý text do diagramu nepatří. */
  const doRamecku = (d) => (d.some((x) => je(x.n)) && !d.some((x) => VETA.test(x.t)) ? d : []).filter((x) => x.t.length <= 140);
  /** Nesedí součet důvodů s počtem vyřazených? Vrátí větu, nebo ''. */
  function chybaDuvodu(d, n) {
    const s = soucet(d);
    if (!s || !je(n) || s === n || (s < n && d.some((x) => !je(x.n)))) return '';
    return `Nesedí: důvody dávají dohromady ${s}.`;
  }

  const KROKY = ['zařazeno', 'dokončilo', 'analyzováno'];
  const NEJVIC_PODMINEK = 8;
  /** Pole Počty podle podmínek → [{ t: podmínka, n: [zařazeno, dokončilo, analyzováno] }]; chybějící číslo je NaN („131 / / 102“). */
  function radkyPodminek(text) {
    const out = [];
    for (const radek of String(text || '').split(/[\n;]+/)) {
      const t = radek.trim().replace(/^[•*–-]\s*/, '');
      if (!/\d/.test(t)) continue;
      const d = t.lastIndexOf(':');
      let nazev = d >= 0 ? t.slice(0, d) : '', cisla = d >= 0 ? t.slice(d + 1) : t;
      if (d < 0) {                                  // „kontrolní 42 / 40 / 38“: název je všechno před prvním číslem, za kterým je lomítko nebo konec
        const m = t.match(/^(.*?)[\s=–-]*(\d[\d\s.]*(?:\/.*)?|\/.*)$/);
        if (m) [, nazev, cisla] = m;
      }
      const n = (cisla.includes('/') ? bezCarek(cisla).split('/') : cisla.split(/,(?!\d)/)).slice(0, 3).map(pocetZTextu);
      if (n.some(je)) out.push({ t: nazev.trim() || `Podmínka ${out.length + 1}`, n: [0, 1, 2].map((i) => (je(n[i]) ? n[i] : NaN)) });
    }
    return out;
  }
  /** Kroky experimentu po podmínkách: [{ popis: krok, casti: [{ t: podmínka, n, chyba }] }], nebo []. */
  function podminky(v) {
    const id = idRole(v, 'exp-pocty'), e = id && CL.prvky[v].get(id);
    if (!e || !CL.plati(v, e)) return [];
    const radky = radkyPodminek(textPole(v, id));
    if (radky.length < 2 || radky.length > NEJVIC_PODMINEK) return [];
    return KROKY.map((popis, i) => ({ popis, casti: radky.map((r) => ({ t: r.t, n: r.n[i], chyba: vicNez(r.n.slice(0, i).reverse().find(je), r.n[i]) })) }))
      .filter((k) => k.casti.some((x) => je(x.n)));
  }
  const vsichni = (k) => (k && k.casti.every((x) => je(x.n)) ? soucet(k.casti) : NaN);
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  // ---------- diagram jako data ----------
  // { nazev, hlavni: [{ popis, dalsi, n, plus: { popis, n }, chyba, faze, bok: { popis, dalsi, n, duvody, chyba } }], vetve: [krok po podmínkách],
  //   po: { rámeček vpravo od osy za první řadou podmínek }, dalsi: [další samostatné toky], poznamky: [], popis }
  const PRISMA = 'Page, M. J., McKenzie, J. E., Bossuyt, P. M., Boutron, I., Hoffmann, T. C., Mulrow, C. D., Shamseer, L., Tetzlaff, J. M., ' +
    'Akl, E. A., Brennan, S. E., Chou, R., Glanville, J., Grimshaw, J. M., Hróbjartsson, A., Lalu, M. M., Li, T., Loder, E. W., Mayo-Wilson, E., ' +
    'McDonald, S., … Moher, D. (2021). The PRISMA 2020 statement: An updated guideline for reporting systematic reviews. BMJ, 372, Article n71.';
  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(['Diagram výběru studií v přehledové verzi (zjednodušený).', PRISMA, 'https://doi.org/10.1136/bmj.n71']);

  /** Tvar podle počtu, bez čísla: tvar1(3, 'byl', 'byli', 'bylo') → „byli“. */
  const tvar1 = (n, jeden, dva, pet) => (n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet);
  const lidi = (n) => CL.tvar(n, 'participant', 'participanti', 'participantů');
  const duvodyVeVete = (d) => (d.length ? ` (${d.map((x) => (je(x.n) ? `${x.t} ${x.n}` : x.t)).join(', ')})` : '');
  const nesedi = (a, b, c) => (je(a) && je(b) && je(c) && a >= b && a - b !== c ? `Nesedí: ${a} − ${b} = ${a - b}.` : '');
  const vicNez = (pred, n) => (je(pred) && je(n) && n > pred ? `Nesedí: předchozí krok má jen ${pred}.` : '');
  const rozdil = (a, b) => (je(a) && je(b) && a >= b ? a - b : NaN);
  const NAPOVEDA_DUVODU = 'Důvody se do diagramu přenesou, když ke každému napíšete počet, například „nedokončený dotazník 38, chybná kontrolní otázka 14“.';

  function modelQ(v) {
    const z = pocet(v, 'zacalo'), zapsano = pocet(v, 'vyrazeno'), a = pocet(v, 'analyzovano'), vetve = podminky(v);
    if ([z, zapsano, a].filter(je).length < (vetve.length ? 1 : 2)) return null;
    const vy = je(zapsano) ? zapsano : rozdil(z, a);
    const text = textPole(v, idRole(v, 'duvody')), vsechny = rozeber(text), duvody = doRamecku(vsechny);
    const id = idRole(v, 'exp-uvnitr'), stejni = !!id && CL.stav[v].c.has(id);          // každý projde všemi podmínkami: počty se nesčítají
    const prirazeno = stejni ? NaN : vsichni(vetve.find((k) => k.popis === KROKY[0])), naKonci = stejni ? NaN : vsichni(vetve.find((k) => k.popis === KROKY[2]));
    const vyrazeni = { popis: 'Nedokončili nebo byli vyřazeni', n: vy, duvody, chyba: chybaDuvodu(duvody, vy) || vicNez(z, vy) };
    const zacatek = { popis: 'Participanti, kteří začali', n: z };
    let po = null;
    // víme, kolik lidí se do podmínek dostalo: ubývání se rozdělí na dobu před zařazením a po něm
    if (je(prirazeno) && je(vy) && !(je(z) && prirazeno > z)) {
      const pred = rozdil(z, prirazeno), zbyva = je(pred) ? rozdil(vy, pred) : vy;
      if (pred > 0) zacatek.bok = { popis: 'Do podmínek se nedostali', n: pred, duvody: [] };
      if (je(zbyva) && (zbyva || duvody.length)) {
        const vse = pred > 0 && soucet(duvody) !== zbyva && !vyrazeni.chyba;
        po = { ...vyrazeni, popis: 'Po zařazení nedokončili nebo byli vyřazeni', n: zbyva,
          dalsi: vse && duvody.length ? 'důvody počítají i ty, kdo se do podmínek nedostali' : vetve.length > 2 ? 'celkem až po analýzu' : '' };
      }
    } else zacatek.bok = vyrazeni;
    if (je(prirazeno)) zacatek.chyba = je(z) && prirazeno > z ? `Nesedí: v podmínkách je dohromady ${prirazeno}.` : '';
    const hlavni = [zacatek, { popis: 'Participanti zařazení do analýzy', n: a, chyba: nesedi(z, zapsano, a) || vicNez(z, a) ||
      (je(naKonci) && je(a) && naKonci !== a ? `Nesedí: v podmínkách je dohromady ${naKonci}.` : '') }];
    const vety = [];
    if (je(z)) vety.push(`Účast ${tvar1(z, 'zahájil', 'zahájili', 'zahájilo')} ${lidi(z)}.`);
    const poPodminkach = (k) => k.casti.map((x) => `${x.t} ${je(x.n) ? x.n : '[doplňte]'}`).join(', ');
    const [zarazeni, pozdejsi] = [true, false].map((prvni) => vetve.filter((k) => (k.popis === KROKY[0]) === prvni)
      .map((k) => `${{ zařazeno: stejni ? 'Do jednotlivých podmínek vstoupilo' : 'Do podmínek bylo zařazeno', dokončilo: 'Dokončilo', analyzováno: 'Analyzováno bylo' }[k.popis]}: ${poPodminkach(k)}.`));
    vety.push(...zarazeni);
    if (vy === 0) vety.push('Nikdo nebyl vyřazen ani neodešel.');
    else if (je(vy)) vety.push(`Studii ${tvar1(vy, 'nedokončil nebo byl vyřazen', 'nedokončili nebo byli vyřazeni', 'nedokončilo nebo bylo vyřazeno')} ${lidi(vy)}${duvodyVeVete(duvody)}.`);
    vety.push(...pozdejsi);
    if (je(a)) vety.push(`Do analýzy ${tvar1(a, 'byl zařazen', 'byli zařazeni', 'bylo zařazeno')} ${lidi(a)}.`);
    const poznamky = vsechny.length && !duvody.length ? [NAPOVEDA_DUVODU] : [];
    if (!vetve.length && textPole(v, idRole(v, 'exp-pocty')) && CL.plati(v, CL.prvky[v].get(idRole(v, 'exp-pocty')))) {
      poznamky.push('Podmínky se do diagramu přenesou, když je každá na svém řádku: „název: zařazeno / dokončilo / analyzováno“.');
    }
    if (vetve.length && stejni) poznamky.push('Podmínkami procházejí stejní lidé, počty v podmínkách se proto nesčítají.');
    return { nazev: 'Diagram toku participantů', soubor: 'tok-participantu', hlavni, vetve, po, popis: vety.join(' '), poznamky };
  }

  /** Kvalitativní verze: nábor lidí, odpovědi z dotazníku a texty jsou samostatné toky, každý jen s vyplněnými počty. */
  function modelK(v) {
    const os = pocet(v, 'osloveno'), od = pocet(v, 'odmitli'), r = pocet(v, 'rozhovoru'), skupin = pocet(v, 'pocet-skupin'), ve = pocet(v, 'pocet-ve-skupinach');
    const vyplnilo = pocet(v, 'pocet-odpovedi'), pouzito = pocet(v, 'pocet-pouzitelnych');
    const tn = pocet(v, 'pocet-textu-nalezeno'), tz = pocet(v, 'pocet-textu'), autoru = pocet(v, 'pocet-autoru');
    const kolik = (...x) => x.filter(je).length;
    const toky = [], vety = [], poznamky = [];
    const rozhovoru = (n) => CL.tvar(n, 'rozhovor', 'rozhovory', 'rozhovorů'), lide = (n) => CL.tvar(n, 'člověk', 'lidé', 'lidí');
    const jenOdpovedi = !kolik(r, ve) && kolik(vyplnilo, pouzito);         // oslovení patří k dotazníku, když se s nikým nemluvilo
    const veSkupinach = je(ve) ? ` (${lide(ve)})` : '';
    const sami = CL.stav[v].c.has(idRole(v, 'vyber-samovyber')), zacatek = sami ? 'Lidé, kteří se přihlásili' : 'Oslovení lidé';      // u samovýběru jsou v poli „osloveno“ přihlášení
    const osloveni = () => {
      if (je(os)) vety.push(`${sami ? tvar1(os, 'Přihlásil se', 'Přihlásili se', 'Přihlásilo se') : tvar1(os, 'Osloven byl', 'Osloveni byli', 'Osloveno bylo')} ${lide(os)}.`);
      if (od === 0) vety.push('Nikdo neodmítl ani neodstoupil.');
      else if (je(od)) vety.push(`${tvar1(od, 'Odmítl, nepřišel nebo odstoupil', 'Odmítli, nepřišli nebo odstoupili', 'Odmítlo, nepřišlo nebo odstoupilo')} ${lide(od)}.`);
    };
    if (!jenOdpovedi && kolik(os, od, r, ve) >= 2) {
      const obe = je(r) && je(ve), n = je(r) ? r : ve, neprobehl = je(r) || !je(ve) ? 'Rozhovor neproběhl' : 'Skupiny se nezúčastnili';
      // kdo neodmítl, a přesto ve výzkumu není (neodpověděl, rozhovor teprve bude), chyba v počtech není
      const zbyva = !obe && je(os) && je(od) && je(n) ? os - od - n : 0;
      const bok = zbyva > 0 ? { popis: neprobehl, n: os - n, duvody: od ? [{ t: 'odmítli, nepřišli nebo odstoupili', n: od }, { t: 'jiný důvod', n: zbyva }] : [] } :
        je(od) ? { popis: 'Odmítli, nepřišli nebo odstoupili', n: od, chyba: vicNez(os, od) } : obe || os < n ? null : { popis: neprobehl, n: rozdil(os, n) };
      toky.push([
        { popis: zacatek, n: os, bok: bok && { duvody: [], ...bok } },
        je(r) || !je(ve) ? { popis: 'Uskutečněné rozhovory', n: r, plus: obe ? { popis: `Lidé ve fokusních skupinách${je(skupin) ? ` (skupin: ${skupin})` : ''}`, n: ve } : null } :
          { popis: 'Lidé ve fokusních skupinách', dalsi: je(skupin) ? `počet skupin: ${skupin}` : '', n: ve, chyba: (zbyva < 0 ? nesedi(os, od, ve) : '') || vicNez(os, ve) },
      ]);
      osloveni();
      if (je(r)) vety.push(`${tvar1(r, 'Uskutečnil', 'Uskutečnily', 'Uskutečnilo')} se ${rozhovoru(r)}.`);
      if (je(skupin)) vety.push(`${tvar1(skupin, 'Uskutečnila', 'Uskutečnily', 'Uskutečnilo')} se ${CL.tvar(skupin, 'fokusní skupina', 'fokusní skupiny', 'fokusních skupin')}${veSkupinach}.`);
      else if (je(ve)) vety.push(`Fokusních skupin se ${tvar1(ve, 'zúčastnil', 'zúčastnili', 'zúčastnilo')} ${lide(ve)}.`);
      if (zbyva > 0) poznamky.push(`Neodmítli, ale ${je(r) ? 'rozhovor s nimi není' : 've skupině nebyli'}: ${zbyva}. Do práce napište proč.`);
      if (!obe && je(r) && os - (je(od) ? od : 0) < r && !(od > os)) poznamky.push('Pokud šlo o opakované rozhovory s týmiž lidmi, napište do práce zvlášť počet lidí a počet rozhovorů.');
    }
    const sOslovenim = jenOdpovedi && je(os);
    if (kolik(vyplnilo, pouzito) + (sOslovenim ? 1 : 0) >= 2) {
      const nepouzite = rozdil(vyplnilo, pouzito);
      toky.push([
        sOslovenim ? { popis: zacatek, n: os, bok: { popis: 'Dotazník nevyplnili', n: rozdil(os, vyplnilo), duvody: [] } } : null,
        { popis: 'Vyplněné dotazníky', n: vyplnilo, chyba: sOslovenim ? vicNez(os, vyplnilo) : '', bok: je(nepouzite) ? { popis: 'Odpovědi, které nejdou použít', n: nepouzite, duvody: [] } : null },
        { popis: 'Použitelné odpovědi', n: pouzito },
      ].filter(Boolean));
      if (sOslovenim) osloveni();
      if (je(vyplnilo)) vety.push(`Dotazník ${tvar1(vyplnilo, 'vyplnil', 'vyplnili', 'vyplnilo')} ${lide(vyplnilo)}.`);
      if (je(pouzito)) vety.push(`Analyzováno bylo ${CL.tvar(pouzito, 'odpověď', 'odpovědi', 'odpovědí')}.`);
      if (je(vyplnilo) && je(pouzito) && pouzito > vyplnilo) poznamky.push('Použitelných odpovědí je víc než vyplněných dotazníků. Pokud jeden člověk odpovídal na víc otázek, napište to do práce.');
    }
    if (kolik(tn, tz) === 2) {
      toky.push([
        { popis: 'Nalezené texty', n: tn, bok: { popis: 'Nezařazené texty', n: rozdil(tn, tz), duvody: [] } },
        { popis: 'Texty zařazené do analýzy', dalsi: je(autoru) ? `počet autorů nebo účtů: ${autoru}` : '', n: tz, chyba: vicNez(tn, tz) },
      ]);
      const textu = (n) => CL.tvar(n, 'text', 'texty', 'textů');
      vety.push(`${tvar1(tn, 'Nalezen byl', 'Nalezeny byly', 'Nalezeno bylo')} ${textu(tn)}, do analýzy ${tvar1(tz, 'byl zařazen', 'byly zařazeny', 'bylo zařazeno')} ${textu(tz)}` +
        `${je(autoru) ? ` od ${autoru} ${autoru === 1 ? 'člověka nebo účtu' : 'lidí nebo účtů'}` : ''}.`);
    }
    if (!toky.length) return null;
    const [hlavni, ...dalsi] = toky, jenTexty = toky.length === 1 && hlavni[0].popis === 'Nalezené texty';
    return { nazev: jenTexty ? 'Diagram výběru textů' : toky.length > 1 ? 'Diagram náboru a výběru dat' : 'Diagram náboru', soubor: jenTexty ? 'vyber-textu' : 'nabor',
      hlavni, vetve: [], po: null, dalsi: dalsi.map((x) => ({ hlavni: x, vetve: [], po: null })), popis: vety.join(' '), poznamky };
  }

  const DATABAZE = ['PsycINFO', 'Web of Science', 'Scopus', 'PubMed', 'Google Scholar'];
  const NEDOSTUPNE = /nedostup|nedohled|nezísk|nesehn|(nepodařilo|nešlo) (se )?(získat|sehnat|dohledat)/i;
  /** Hledané plné texty, z důvodů vyřazení ty, které se nepodařilo získat, a kolik jich tedy bylo posouzeno (PRISMA 2020 je vede zvlášť). */
  function plneTexty(v) {
    const vsechny = rozeber(textPole(v, idRole(v, 'duvody'))), duvody = doRamecku(vsechny);
    const chybeji = duvody.filter((x) => je(x.n) && NEDOSTUPNE.test(x.t)), hledane = pocet(v, 'plne-texty'), nedostupne = soucet(chybeji);
    return { hledane, nedostupne, posouzene: nedostupne ? rozdil(hledane, nedostupne) : hledane, vyrazene: duvody.filter((x) => !chybeji.includes(x)), jenSlovy: vsechny.length > 0 && !duvody.length };
  }
  function modelP(v) {
    const na = pocet(v, 'nalezeno'), jz = pocet(v, 'jine-zdroje'), bd = pocet(v, 'bez-duplicit'), za = pocet(v, 'zarazeno');
    const { hledane: pl, nedostupne: nd, posouzene: posouzeno, vyrazene, jenSlovy } = plneTexty(v);
    if ([na, bd, pl, za].filter(je).length < 2) return null;
    const ma = (jmeno) => { const id = idRole(v, jmeno); return !!id && CL.stav[v].c.has(id); };
    const db = DATABAZE.filter((x) => ma(`db-${x}`));
    const jina = textPole(v, idRole(v, 'db-jina'));
    if (jina && jina.length <= 60) db.push(jina);
    // plných textů je víc než záznamů bez duplicit: studie z jiných zdrojů přibyly až k plným textům (stejně to bere kontrola listu)
    const pozdeji = je(jz) && je(bd) && je(pl) && pl > bd && pl <= bd + jz, zJinych = pozdeji ? { popis: 'Z toho z jiných zdrojů', n: jz } : null;
    const vstup = je(jz) && je(na) && !pozdeji ? na + jz : na;               // z databází i z jiných zdrojů dohromady
    const duplicity = rozdil(vstup, bd), podleAbstraktu = rozdil(pozdeji ? bd + jz : bd, pl), vyrazeno = rozdil(posouzeno, za);
    const plnychMoc = pozdeji ? '' : vicNez(je(bd) ? bd : vstup, pl);
    const hlavni = [
      { faze: 'Identifikace', popis: 'Záznamy nalezené v databázích', dalsi: db.length ? db.join(', ') : '', n: na, plus: je(jz) && !pozdeji ? { popis: 'Záznamy z jiných zdrojů', n: jz } : null,
        bok: { popis: 'Odstraněné duplicity', n: duplicity, duvody: [] } },
      { faze: 'Screening', popis: 'Záznamy posouzené podle názvu a abstraktu', n: bd, chyba: vicNez(vstup, bd),
        bok: { popis: 'Vyřazené záznamy', n: podleAbstraktu, duvody: [] } },
      nd ? { faze: 'Screening', popis: 'Hledané plné texty', n: pl, plus: zJinych, chyba: plnychMoc, bok: { popis: 'Plné texty, které se nepodařilo získat', n: nd, duvody: [], chyba: vicNez(pl, nd) } } : null,
      { faze: 'Screening', popis: 'Plné texty posouzené podle kritérií', n: posouzeno, plus: nd ? null : zJinych, chyba: nd ? '' : plnychMoc,
        bok: { popis: 'Vyřazené plné texty', n: vyrazeno, duvody: vyrazene, chyba: chybaDuvodu(vyrazene, vyrazeno) } },
      { faze: 'Zařazení', popis: 'Články zařazené do přehledu', n: za, chyba: vicNez([posouzeno, bd, vstup].find(je), za) },
    ].filter(Boolean);
    const zaznam = (n) => CL.tvar(n, 'záznam', 'záznamy', 'záznamů');
    const vyrazenoBylo = (n) => (n ? `${tvar1(n, 'vyřazen byl', 'vyřazeny byly', 'vyřazeno bylo')} ${n}` : 'vyřazen nebyl žádný');
    const vety = [];
    const kde = !db.length ? 'V databázích' : db.length === 1 ? `V databázi ${db[0]}` : `V databázích ${db.slice(0, -1).join(', ')} a ${db[db.length - 1]}`;
    if (je(na)) vety.push(`${kde} ${tvar1(na, 'byl nalezen', 'byly nalezeny', 'bylo nalezeno')} ${zaznam(na)}${je(jz) && jz ? `, z jiných zdrojů ${jz}` : ''}.`);
    if (je(bd)) {
      vety.push(`${duplicity > 0 ? `Po odstranění ${duplicity} ${duplicity === 1 ? 'duplicity' : 'duplicit'} ` : 'Podle názvu a abstraktu '}` +
        `${tvar1(bd, 'byl', 'byly', 'bylo')} ${duplicity > 0 ? 'podle názvu a abstraktu ' : ''}${tvar1(bd, 'posouzen', 'posouzeny', 'posouzeno')} ${zaznam(bd)}` +
        `${je(podleAbstraktu) ? `, ${vyrazenoBylo(podleAbstraktu)}` : ''}.`);
    }
    if (nd) vety.push(`Nepodařilo se získat ${CL.tvar(nd, 'plný text', 'plné texty', 'plných textů')}.`);
    if (je(posouzeno)) vety.push(`Plný text byl posouzen u ${posouzeno} ${posouzeno === 1 ? 'záznamu' : 'záznamů'}` +
      `${je(vyrazeno) ? `, ${vyrazenoBylo(vyrazeno)}${duvodyVeVete(vyrazene)}` : ''}.`);
    if (je(za)) vety.push(`Do přehledu ${tvar1(za, 'byl zařazen', 'byly zařazeny', 'bylo zařazeno')} ${CL.tvar(za, 'článek', 'články', 'článků')}.`);
    const poznamky = za > 0 ? ['Jedna studie může být popsaná ve více článcích. Počet samostatných studií napište do práce zvlášť.'] : [];
    if (jenSlovy) poznamky.push('Důvody se do diagramu přenesou, když ke každému napíšete počet, například „jiná populace 12, chybí měření 9“.');
    const volny = ma('typ-narativní') || ma('typ-teoretická práce'), systematicky = ['systematický', 'scoping', 'metaanalýza', 'jiny'].some((x) => ma(`typ-${x}`));
    poznamky.push('Zjednodušeno podle PRISMA 2020 (Page et al., 2021), rozdíly mezi kroky jsou dopočítané.' +
      (volny && !systematicky ? ' PRISMA je určená pro systematické přehledy, u vašeho typu přehledu je diagram dobrovolný.' : ''));
    return { nazev: 'Diagram výběru studií', soubor: 'vyber-studii', hlavni, vetve: [], po: null, popis: vety.join(' '), poznamky };
  }
  const MODEL = { q: modelQ, k: modelK, p: modelP };
  function model(v) {
    try { return MODEL[v] ? MODEL[v](v) : null; } catch (e) { console.warn('Diagram toku:', e); return null; }
  }
  const toky = (d) => [d, ...(d.dalsi || [])];
  const chyby = (d) => toky(d).flatMap((t) => [
    ...t.hlavni.flatMap((x) => [x.bok && x.bok.chyba && `${x.bok.popis}: ${x.bok.chyba}`, x.chyba && `${x.popis}: ${x.chyba}`]),
    ...t.vetve.flatMap((k) => k.casti.map((x) => x.chyba && `${x.t}, ${k.popis}: ${x.chyba}`)), t.po && t.po.chyba && `${t.po.popis}: ${t.po.chyba}`]).filter(Boolean);
  const chybiPocet = (d) => toky(d).flatMap((t) => [...t.hlavni.filter((x) => !je(x.n)).map((x) => x.popis.toLowerCase()),
    ...t.vetve.flatMap((k) => k.casti.filter((x) => !je(x.n)).map((x) => `${x.t} (${k.popis})`))]);

  // ---------- kreslení ----------
  /** Nakreslí diagram do svg na šířku W. Do 480 jednotek je všechno v jednom sloupci, vyřazení odsazená pod svým krokem. */
  function kresli(svg, d, W, pismo) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    let y = 1;
    toky(d).forEach((t, i) => { y = kresliTok(svg, t, W, pismo, i ? y + 22 : y); });      // další druh dat začíná pod předchozím
    const H = Math.ceil(y + 1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('font-family', pismo);
    return { W, H };
  }
  /** Jeden tok od výšky y; vrátí výšku, kde skončil. */
  function kresliTok(svg, d, W, pismo, y) {
    const uzky = W < 480, VP = 13.5, LH = 18, PAD = 11, MEZERA = 26;
    const B = { text: barva('--text'), sedy: barva('--sedy'), cara: barva('--navy'), chyba: barva('--cervena'), bok: barva('--podklad'),
      cil: barva('--modra-svetla'), faze: barva('--modra-svetla'), fazeText: barva('--modra-tmava') };
    const font = (vaha) => `${vaha} ${VP}px ${pismo}`;
    const maFaze = d.hlavni.some((x) => x.faze) && !uzky;
    const x0 = maFaze ? 38 : 1, sirka = W - x0 - 1;
    const boky = d.hlavni.some((x) => x.bok) || !!d.po;
    const wHlavni = uzky || !boky ? sirka : Math.round(sirka * 0.47), wBok = uzky ? sirka - 40 : sirka - wHlavni - 38;

    /** Řádky textu rámečku. */
    function obsah(x, w) {
      const t = [];
      const pridej = (text, vaha, barvaT, odsazeni = 0) => zalom(text, w - 2 * PAD - odsazeni, font(vaha)).forEach((r) =>
        t.push({ r, vaha, barva: barvaT, x: odsazeni }));
      pridej(x.popis, 400, B.text);
      if (x.dalsi) pridej(x.dalsi, 400, B.sedy);
      pridej(je(x.n) ? `n${NBSP}=${NBSP}${x.n}` : `n${NBSP}=${NBSP}?`, 700, je(x.n) ? B.text : B.sedy);
      if (x.plus) { t.push({ mezera: true }); pridej(x.plus.popis, 400, B.text); pridej(`n${NBSP}=${NBSP}${x.plus.n}`, 700, B.text); }
      for (const y of x.duvody || []) pridej(je(y.n) ? `${y.t} (n${NBSP}=${NBSP}${y.n})` : y.t, 400, B.text, 12);
      if (x.chyba) pridej(x.chyba, 600, B.chyba);
      return t;
    }
    const vyska = (t) => t.reduce((s, r) => s + (r.mezera ? 7 : LH), 0) + 2 * PAD - 4;
    function ramecek(x, y, w, hh, t, vypln, chyba) {
      svgPrvek('rect', { x, y, width: w, height: hh, rx: 6, fill: vypln, stroke: chyba ? B.chyba : B.cara, 'stroke-width': chyba ? 1.8 : 1.2, 'stroke-dasharray': chyba ? '6 4' : null }, svg);
      const posun = (hh - vyska(t)) / 2;                    // v rámečku vyšším než text je text uprostřed výšky
      let dolu = y + posun + PAD + VP - 1;
      for (const r of t) {
        if (r.mezera) { dolu += 7; continue; }
        svgPrvek('text', { x: x + PAD + r.x, y: dolu, 'font-size': VP, 'font-weight': r.vaha, fill: r.barva }, svg).textContent = r.r;
        dolu += LH;
      }
    }
    const cara = (body) => svgPrvek('path', { d: body, fill: 'none', stroke: B.cara, 'stroke-width': 1.3 }, svg);
    const hrot = (x, y, smer) => svgPrvek('path', { d: smer === 'dolu' ? `M${x - 5},${y - 8}L${x + 5},${y - 8}L${x},${y}z` : `M${x - 8},${y - 5}L${x - 8},${y + 5}L${x},${y}z`, fill: B.cara }, svg);
    const sipkaDolu = (x, y1, y2) => { cara(`M${x},${y1}V${y2 - 4}`); hrot(x, y2, 'dolu'); };
    const sipkaVpravo = (x1, x2, y) => { cara(`M${x1},${y}H${x2 - 4}`); hrot(x2, y, 'vpravo'); };

    // svislá osa, po které jdou šipky dolů; u podmínek se srovná se středem nejbližší z nich, aby se čára zbytečně nelámala
    const n1 = d.vetve.length ? d.vetve[0].casti.length : 0, stredy1 = Array.from({ length: n1 }, (_, j) => x0 + (j + 0.5) * (sirka + 10) / n1 - 5);
    const osa = uzky ? x0 + 18 : stredy1.find((s) => Math.abs(s - x0 - wHlavni / 2) < 24) || x0 + wHlavni / 2;
    const pasy = [];                                      // fáze PRISMA: { t, od, do }
    d.hlavni.forEach((x, i) => {
      const posledni = i === d.hlavni.length - 1;
      if (uzky && x.faze && (!i || d.hlavni[i - 1].faze !== x.faze)) {
        svgPrvek('text', { x: x0 + (i ? 34 : 0), y: y + 12, 'font-size': 13, 'font-weight': 700, fill: B.fazeText }, svg).textContent = x.faze;
        if (i) cara(`M${osa},${y - 5}V${y + 22}`);
        y += 22;
      }
      if (i) hrot(osa, y, 'dolu');
      const t = obsah(x, wHlavni), tb = x.bok ? obsah(x.bok, wBok) : null;
      let hh = vyska(t);
      if (maFaze && d.hlavni.filter((z) => z.faze === x.faze).length === 1) {   // aby se vedle vešel svislý název fáze
        hh = Math.max(hh, Math.ceil(sirkaTextu(x.faze, `700 12.5px ${pismo}`)) + 14);
      }
      ramecek(x0, y, wHlavni, hh, t, posledni ? B.cil : '#FFFFFF', x.chyba);
      let spodek = y + hh;
      if (tb && !uzky) {
        const hb = vyska(tb), stred = y + hh / 2, yb = hb >= hh ? y : stred - hb / 2;
        ramecek(x0 + wHlavni + 38, yb, wBok, hb, tb, B.bok, x.bok.chyba);
        sipkaVpravo(x0 + wHlavni, x0 + wHlavni + 38, stred);
        spodek = Math.max(spodek, yb + hb);
      }
      if (tb && uzky) {
        const hb = vyska(tb), yb = y + hh + 14;
        ramecek(x0 + 40, yb, wBok, hb, tb, B.bok, x.bok.chyba);
        cara(`M${osa},${y + hh}V${yb + hb / 2}`);
        sipkaVpravo(osa, x0 + 40, yb + hb / 2);
        spodek = yb + hb;
      }
      const f = pasy[pasy.length - 1];
      if (x.faze && f && f.t === x.faze) f.do = spodek; else if (x.faze) pasy.push({ t: x.faze, od: y, do: spodek });
      let odkud = y + hh;
      y = spodek;
      // podmínky experimentu: za prvním krokem řady rámečků vedle sebe, pod sebou jednotlivé kroky
      if (!i && d.vetve.length) {
        let pred = null;                                    // předchozí řada, od které vedou šipky rovnou dolů: { stredy, spodek }
        d.vetve.forEach((krok, kolikaty) => {
          const n = krok.casti.length, w = (sirka - (n - 1) * 10) / n;
          const texty = krok.casti.map((c) => { const p = obsah({ popis: c.t, dalsi: krok.popis, n: c.n, chyba: c.chyba }, w); p[0].vaha = 600; return p; });
          const hv = Math.max(...texty.map(vyska)), stredy = krok.casti.map((_, j) => x0 + j * (w + 10) + w / 2);
          const yv = pred ? pred.spodek + MEZERA : y + MEZERA + 12;
          if (pred) stredy.forEach((s) => sipkaDolu(s, pred.spodek, yv));
          else {
            cara(`M${osa},${odkud}V${y + 14}`);
            cara(`M${Math.min(osa, ...stredy)},${y + 14}H${Math.max(osa, ...stredy)}`);
            stredy.forEach((s) => sipkaDolu(s, y + 14, yv));
          }
          texty.forEach((tx, j) => ramecek(x0 + j * (w + 10), yv, w, hv, tx, '#FFFFFF', krok.casti[j].chyba));
          pred = { stredy, spodek: yv + hv };
          odkud = y = yv + hv;
          // spojnice zpátky na osu: za poslední řadou, nebo když před další řadou někdo odešel
          const poTed = d.po && !kolikaty;
          if (d.vetve[kolikaty + 1] && !poTed) return;
          stredy.forEach((s) => cara(`M${s},${yv + hv}V${yv + hv + 12}`));
          cara(`M${Math.min(osa, ...stredy)},${yv + hv + 12}H${Math.max(osa, ...stredy)}`);
          odkud = y = yv + hv + 12;
          if (!poTed) return;                               // kdo odešel nebo byl vyřazený až po zařazení: odbočka z osy vpravo
          const x1 = uzky ? x0 + 40 : x0 + wHlavni + 38, tp = obsah(d.po, wBok), hp = vyska(tp), yp = y + 14;
          ramecek(x1, yp, wBok, hp, tp, B.bok, d.po.chyba);
          sipkaVpravo(osa, x1, yp + hp / 2);
          cara(`M${osa},${odkud}V${yp + hp}`);
          odkud = y = yp + hp;
          pred = null;
        });
      }
      if (!posledni) {
        cara(`M${osa},${odkud}V${y + MEZERA - 4}`);
        y += MEZERA;
      }
    });
    if (maFaze) {
      for (const p of pasy) {
        svgPrvek('rect', { x: 1, y: p.od, width: 26, height: p.do - p.od, rx: 6, fill: B.faze }, svg);
        const s = (p.od + p.do) / 2;
        svgPrvek('text', { x: 14, y: s, 'font-size': 12.5, 'font-weight': 700, fill: B.fazeText, 'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(-90 14 ${s})` }, svg).textContent = p.t;
      }
    }
    return y;
  }

  // ---------- stažení a kopírování ----------
  const SIRKA_MM = 160, DPI = 300, JEDNOTEK = 620;         // šířka textu na A4 s okraji 25 mm; písmo pak vyjde asi 10 b.
  /** Samostatný SVG soubor s bílým pozadím a názvem; text zůstává textem, jde ho dál upravit. */
  function svgSoubor(d, px) {
    const svg = svgPrvek('svg', { xmlns: SVGNS });
    const { W, H } = kresli(svg, d, JEDNOTEK, PISMO_TISK);
    svg.insertBefore(svgPrvek('rect', { width: W, height: H, fill: '#FFFFFF' }), svg.firstChild);
    svg.insertBefore(svgPrvek('desc'), svg.firstChild).textContent = d.popis;
    svg.insertBefore(svgPrvek('title'), svg.firstChild).textContent = d.nazev;
    svg.setAttribute('width', px ? px : `${SIRKA_MM}mm`);
    svg.setAttribute('height', px ? Math.round(px * H / W) : `${Math.round(SIRKA_MM * H / W * 10) / 10}mm`);
    return { text: new XMLSerializer().serializeToString(svg), pomer: H / W };
  }
  const crc = (bajty) => {
    let c = -1;
    for (const b of bajty) { c ^= b; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; }
    return (c ^ -1) >>> 0;
  };
  /** Zapíše do PNG rozlišení (blok pHYs hned za hlavičkou), aby Word vložil obrázek na šířku textu. */
  async function sRozlisenim(blob) {
    const b = new Uint8Array(await blob.arrayBuffer()), HLAVICKA = 33;
    const blok = new Uint8Array(21), pohled = new DataView(blok.buffer), naMetr = Math.round(DPI / 0.0254);
    pohled.setUint32(0, 9);
    blok.set([112, 72, 89, 115], 4);                       // „pHYs“
    pohled.setUint32(8, naMetr);
    pohled.setUint32(12, naMetr);
    blok[16] = 1;
    pohled.setUint32(17, crc(blok.subarray(4, 17)));
    return new Blob([b.subarray(0, HLAVICKA), blok, b.subarray(HLAVICKA)], { type: 'image/png' });
  }
  /** Diagram verze v jako PNG (Blob), 300 dpi na šířku textu A4. */
  async function png(v) {
    const d = model(v);
    if (!d) return null;
    const px = Math.round(SIRKA_MM / 25.4 * DPI), { text, pomer } = svgSoubor(d, px);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise((ok, chyba) => { img.onload = ok; img.onerror = () => chyba(new Error('obrázek')); img.src = url; });
      const c = document.createElement('canvas');
      c.width = px;
      c.height = Math.round(px * pomer);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await sRozlisenim(await new Promise((ok, chyba) => c.toBlob((b) => (b ? ok(b) : chyba(new Error('obrázek'))), 'image/png')));
    } finally { URL.revokeObjectURL(url); }
  }
  const upozorneni = (d) => (chyby(d).length ? ' Počty na sebe nenavazují, před vložením do práce je opravte.' : chybiPocet(d).length ? ' V diagramu chybí některý počet.' : '');

  async function stahni(v, typ) {
    const d = model(v);
    if (!d) return;
    try {
      CL.stahni(typ === 'svg' ? svgSoubor(d).text : await png(v), CL.nazevSouboru(v, typ, d.soubor), typ === 'svg' ? 'image/svg+xml' : 'image/png');
      CL.zprava(`Obrázek je ve složce pro stažené soubory.${upozorneni(d)}`);
    } catch (_) { CL.zprava('Obrázek se nepodařilo vytvořit. Zkuste stáhnout SVG.', true); }
  }
  async function kopiruj(v) {
    const d = model(v);
    if (!d) return;
    if (await CL.doSchranky(d.popis)) CL.zprava(`Popis je zkopírovaný.${upozorneni(d)}`);
    else CL.zprava('Popis se nepodařilo zkopírovat. Označte ho pod diagramem a zkopírujte ručně.', true);
  }

  // ---------- karta v listu ----------
  const karty = {};                                         // verze → { el, svg, plocha, … }
  function sestavKartu(v) {
    const posledni = { q: 'exp-pocty', k: 'pocet-textu', p: 'zarazeno' }[v];        // karta patří za poslední prvek s počty
    const pevne = document.querySelector(`#formular .verze[data-verze="${v}"] .diagram-misto[data-diagram="tok"]`);
    const kotva = idRole(v, posledni) && Formular.kotva(v, idRole(v, posledni));
    const radek = kotva && (kotva.closest('.radek') || kotva.closest('.pole-blok'));
    if (!pevne && !radek) return;
    const el = h('div', { class: 'tok-karta', hidden: true, role: 'group', 'aria-labelledby': `tok-${v}` });
    if (pevne) pevne.appendChild(el); else radek.insertAdjacentElement('afterend', el);
    const nadpis = h('h3', { class: 'stitek', id: `tok-${v}`, tabindex: '-1' }, el);
    const plocha = h('div', { class: 'tok-plocha' }, el);
    const svg = svgPrvek('svg', { class: 'tok-svg', role: 'img', 'aria-describedby': `tok-popis-${v}` }, plocha);
    const popis = h('p', { class: 'tok-popis', id: `tok-popis-${v}` }, el);
    const poznamky = h('div', { class: 'tok-poznamky' }, el);
    const tl = h('div', { class: 'tok-tlacitka' }, el);
    CL.tlacitko('Stáhnout PNG', 'stahnout', tl, 'male').addEventListener('click', () => stahni(v, 'png'));
    CL.tlacitko('Stáhnout SVG', 'stahnout', tl, 'male').addEventListener('click', () => stahni(v, 'svg'));
    CL.tlacitko('Zkopírovat popis', 'kopirovat', tl, 'male').addEventListener('click', () => kopiruj(v));
    karty[v] = { el, nadpis, plocha, svg, popis, poznamky, sirka: 0, klic: '' };
    // v režimu s průvodcem je oddíl skrytý a šířku má až po přepnutí
    if (window.ResizeObserver) new ResizeObserver(() => { if (Math.abs(plocha.clientWidth - karty[v].sirka) > 1) obnov(v); }).observe(plocha);
  }

  function obnov(v) {
    const k = karty[v];
    if (!k) return;
    const d = model(v);
    k.el.hidden = !d;
    if (!d) { k.klic = ''; return; }
    const klic = JSON.stringify([d, k.plocha.clientWidth]);
    if (klic === k.klic) return;                            // psaní do jiných polí diagram nemění
    k.klic = klic;
    k.nadpis.textContent = d.nazev;
    const spatne = chyby(d), chybi = chybiPocet(d);
    k.svg.setAttribute('aria-label', d.nazev + (spatne.length ? `. Počty na sebe nenavazují. ${spatne.join(' ')}` : ''));
    k.popis.textContent = d.popis;
    k.poznamky.innerHTML = '';
    if (chybi.length) h('p', { text: `Zatím chybí počet: ${chybi.join(', ')}.` }, k.poznamky);
    for (const t of d.poznamky) h('p', { text: t }, k.poznamky);
    const misto = k.plocha.clientWidth;
    k.sirka = misto;
    if (!misto) return;                                     // skrytý oddíl: nakreslí se, až bude vidět
    const nejvic = Math.max(0, ...d.vetve.map((x) => x.casti.length));
    const W = Math.min(720, Math.max(misto, 270, nejvic * 104));   // moc podmínek na telefon: posun do stran
    kresli(k.svg, d, W, pismoStranky());
    k.svg.style.width = `${W}px`;
    if (W > misto) { k.plocha.tabIndex = 0; } else k.plocha.removeAttribute('tabindex');
  }

  /** Přejde na kartu s diagramem (z nabídky Výstupy). */
  function ukaz(v) {
    const k = karty[v];
    if (!k || k.el.hidden) return;
    const sekce = k.el.closest('.cast');
    if (sekce && window.Pruvodce) Pruvodce.naOddil(sekce.dataset.oddil);
    Formular.posun(k.el, 'center');
    k.nadpis.focus({ preventScroll: true });
  }

  function priloha(v) {
    const d = model(v);
    if (!d) return null;
    const s = h('section');
    h('h2', { text: d.nazev }, s);
    const svg = svgPrvek('svg', { class: 'tok-svg', role: 'img', 'aria-label': d.nazev }, s);
    kresli(svg, d, 640, PISMO_TISK);
    h('p', { text: d.popis }, s);
    if (v === 'p') h('p', { class: 'meta', text: `Zjednodušeno podle PRISMA 2020. ${PRISMA} https://doi.org/10.1136/bmj.n71` }, s);
    return s;
  }

  for (const [v, text] of [['q', 'Diagram toku participantů'], ['k', 'Diagram náboru'], ['p', 'Diagram výběru studií']]) {
    N.registruj({ verze: v, text, ikona: 'vetve', skupina: 'vystupy', poradi: 60, kdy: (x) => !!model(x), akce: ukaz });
  }

  CL.modul({
    init() {
      CL.VERZE.forEach(sestavKartu);
      CL.on('nacteno', obnov);
      CL.on('verze', obnov);
      CL.on('zmena', (v, typ) => { if (typ === 't' || typ === 'c') obnov(v); });
      Tisk.priloha(priloha);
    },
  });

  return { model, plneTexty, popis: (v) => (model(v) || { popis: '' }).popis, png, svg: (v) => { const d = model(v); return d ? svgSoubor(d).text : ''; }, rozeber, zalom, barva, svgPrvek, pismoStranky, sirkaTextu, PISMO_TISK };
})();
