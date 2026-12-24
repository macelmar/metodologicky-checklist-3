/* Kontrola listu: tlačítko „Zkontrolovat list“. Hlásí kombinace toho, co je vyplněné nebo zaškrtnuté, které mohou být později
   problém. Prázdné pole hlásí, jen když je v listu vidět a vyplňování už pokračovalo za něj (po(), za() a dosel()) nebo je plán hotový
   (poPlanu()). U každého upozornění je, co kontrola v listu viděla, proč na tom záleží a co s tím. Výsledek je v okraji vedle
   listu, na úzké obrazovce v okně. Netiskne se.

   Pravidlo = [id, skupina, fn(L)]. L je čtení jedné verze listu (funkce cteni). fn vrátí null, nález { nadpis, videl, proc, co, kotva, akce?,
   coVedouci? = co s tím do komentáře od vedoucích }, nebo pole nálezů s vlastním id. id se ukládá u odložených upozornění („Vím o tom“), proto
   se nemění: autor/ka je má v listu (klíč vu), vedoucí svoje jen v prohlížeči (vu:<id listu>).
   Ze stejné skupiny se ukáže jen první nález v pořadí, v jakém pravidla stojí (nejpřesnější první), z upozornění na DAG nejvýš dvě.
   Pravidla pro DAG počítá dageditor.js (DagEditor.pravidla), velikost efektu a sílu testu sila.js a simulace.js. Když pomocná
   funkce chybí, pravidlo mlčí. Meze, které nemají zdroj, jsou označené „vlastní volba“. */
'use strict';
window.Kontrola = (function () {
  const { D, h } = CL;
  const NEJISTY = 'uwawn';                         // pole „Kde si nejsem jistý/á“ (všechny verze)
  const STAV = { sber: 'jlxr3', analyza: 'ni6v0', psani: 'z6bft' };
  const cz = (x, des = 2) => x.toFixed(des).replace('.', ',');
  const desetinne = (x) => Number(String(x).trim().replace(',', '.'));

  // ---------- místo prvků v listu ----------
  const misto = {};                                // verze → Map id → [oddíl, blok, prvek]: vidět je prvek, když jsou vidět všechny tři
  const poradi = {};                               // verze → [{ id, oddil, po }] v pořadí listu, bez pole „Kde si nejsem jistý/á“ (píše do něj i kontrola)
  for (const v of CL.VERZE) {
    misto[v] = new Map();
    for (const o of D.listy[v].oddily) {
      for (const b of o.bloky) {
        if (b.b === 'radek') b.prvky.forEach((x) => misto[v].set(x.id, [o, b, x]));
        else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((x) => misto[v].set(x.id, [o, b, x])));
        else if (b.id) misto[v].set(b.id, [o, b]);
      }
      o.body.forEach((x) => misto[v].set(x.id, [o, x]));
    }
    poradi[v] = [...misto[v]].filter(([id]) => id !== NEJISTY).map(([id, kde]) => ({ id, oddil: kde[0].id, po: kde.some((x) => x.po) }));
  }

  // ---------- čísla a slova v textu ----------
  const bezTisicu = (t) => String(t).replace(/(\d)[\s\u00a0.,](?=\d{3}(?!\d))/g, '$1');
  /** Počet z pole: první celé číslo mimo procenta. „1 200“, „1.200“ i „1,200“ je 1200, „2 × 64“ vynásobí, „12 + 3“ sečte, z „200, 100 v každé
      skupině“ vezme 200 a z rozpětí dolní mez. */
  function pocet(t) {
    const m = bezTisicu(t).match(/(?:^|[^\d.,])(\d+(?:\s*[×x*+]\s*\d+)*)(?!\d|[.,]\d|\s*%)/i);
    if (!m) return NaN;
    return m[1].split('+').reduce((a, x) => a + x.split(/[×x*]/i).reduce((b, y) => b * Number(y), 1), 0);
  }
  /** Číslo jen z pole, kde je jediné: „1–2“ ani „1 (9. A)“ nečte. */
  const jedineCislo = (t) => { const c = bezTisicu(t).match(/\d+/g) || []; return c.length === 1 ? Number(c[0]) : NaN; };
  /** Plánovaný počet jen z jediného čísla: „2 × 64“, „64 na skupinu“ ani „200–250“ nečte. */
  const planZTextu = (t) => (/skupin|podmín|tříd|[×x]/i.test(t) ? NaN : jedineCislo(t));
  const SLOVY = { jedna: 1, jednu: 1, dvě: 2, dva: 2, tři: 3, čtyři: 4, pět: 5, šest: 6 };
  /** „2 × 2“ jsou čtyři podmínky, „3 (2 + kontrolní)“ tři, „dvě“ dvě. */
  function pocetPodminek(t) {
    const m = t.match(/\d+(?:\s*[×x*]\s*\d+)*/i);
    if (m) return m[0].split(/[×x*]/i).reduce((a, x) => a * Number(x), 1);
    return SLOVY[(t.toLowerCase().match(/\p{L}+/u) || [])[0]] || NaN;
  }
  /** Slovo od svého začátku, i s diakritikou (\b v JavaScriptu česká písmena nezná); v [1] je celé, tak jak stojí v textu. */
  const slovo = (vzor) => new RegExp(`(?:^|[^\\p{L}\\p{N}])((?:${vzor})\\p{L}*)`, 'iu');
  const najdi = (t, re) => { const m = t.match(re); return m ? m[1].trim() : ''; };
  const vety = (t) => t.split(/[.!?;\n]+/).map((x) => x.trim()).filter(Boolean);
  const NEGACE = slovo('ne\\p{L}+|není|bez|místo|ani|žádn');
  const zkrat = (t, n = 90) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x; };
  const vycet = (pole) => (pole.length < 2 ? pole.join('') : `${pole.slice(0, -1).join(', ')} a ${pole[pole.length - 1]}`);

  // ---------- čtení listu ----------
  /** Čtení verze v pro pravidla. Prvek se zadává jménem z CL.D.role, starší prvky přímo id. Výpočty se dělají jednou a jen tehdy, když je pravidlo chce. */
  function cteni(v) {
    const s = CL.stav[v], role = D.role[v] || {}, hotovo = {};
    const jednou = (klic, fn) => { if (!(klic in hotovo)) hotovo[klic] = fn(); return hotovo[klic]; };
    const id = (x) => role[x] || (CL.prvky[v].has(x) ? x : '');
    const t = (x) => (s.t[id(x)] || '').trim();
    const ma = (...x) => x.some((y) => s.c.has(id(y)));
    /** Je prvek v listu vidět? Oddíly, řádky a body jiných designů se neukazují. */
    const vid = (x) => { const kde = misto[v].get(id(x)); return !!kde && kde.every((y) => CL.viditelny(v, y)); };
    const prazdne = (x) => vid(x) && !t(x);
    const nezaskrtnuto = (x) => vid(x) && !ma(x);
    const vyplneno = (x) => !!s.t[x] || s.c.has(x) || (!!s.g && CL.prvky[v].get(x).k === 'dag');
    /** Kam až je list vyplněný: pořadí posledního vyplněného prvku z těch, které patří do plánu. */
    const posledni = () => jednou('posledni', () => poradi[v].reduce((a, x, i) => (!x.po && x.oddil !== 'prace' && vyplneno(x.id) ? i : a), -1));
    // skoro prázdný list ve stavu „sběr“ se teprve začíná vyplňovat; mez deseti prvků je vlastní volba
    const rozepsany = () => jednou('rozepsany', () => poradi[v].filter((x) => x.oddil !== 'prace' && vyplneno(x.id)).length >= 10);
    const poSberu = () => ma(STAV.analyza, STAV.psani) && rozepsany();
    const poPlanu = () => poSberu() || (v !== 'p' && ma(STAV.sber) && rozepsany());         // rešerše v přehledové verzi je ještě plánování
    const prvni = (test) => { const i = poradi[v].findIndex(test); return i < 0 ? Infinity : i; };
    const konec = (oddil) => poradi[v].reduce((a, x, i) => (x.oddil === oddil ? i : a), -1);
    return { v, s, id, t, ma, vid, prazdne, nezaskrtnuto, poPlanu, poSberu, jednou,
      // je v listu něco vyplněné až za prvkem, za oddílem, v oddílu nebo za ním? (nebo je plán hotový)
      po: (x) => poPlanu() || posledni() > prvni((y) => y.id === id(x)),
      za: (oddil) => poPlanu() || (konec(oddil) >= 0 && posledni() > konec(oddil)),
      dosel: (oddil) => poPlanu() || posledni() >= prvni((y) => y.oddil === oddil),
      popisek: (x) => (CL.prvky[v].get(id(x)) || {}).text || '' };
  }

  // výpočty nástrojů se opakují, jen když se změní to, z čeho vycházejí (kontrola běží po každé změně listu)
  const pamet = {};
  function zPameti(klic, vstup, fn) {
    const otisk = JSON.stringify(vstup);
    if (!pamet[klic] || pamet[klic].otisk !== otisk) pamet[klic] = { otisk, x: fn() };
    return pamet[klic].x;
  }
  /** Kalkulačka síly testu: { d: zadání, r: výsledek nebo null } nebo null. */
  const kalkulacka = (L) => L.jednou('kalk', () => (L.s.p && window.Sila && Sila.stav ? zPameti('kalk', L.s.p, () => Sila.stav(L.v)) : null));
  /** Velikost efektu, se kterou list počítá: { typ, hodnota, z: 'p' | 'sp' | 'list', zachyti, jak }. */
  const efekt = (L) => L.jednou('efekt', () => (window.Sila && Sila.efekt && (L.s.p || L.t('0qzhs')) ?
    zPameti('efekt', [L.s.p, L.t('0qzhs'), L.s.sp && L.s.sp.v && L.s.sp.v.celkovy], () => Sila.efekt(L.v)) : null));
  const simulace = (L) => L.jednou('sim', () => (L.s.sp && window.Simulace && Simulace.prehled ? zPameti('sim', [L.s.sp, L.s.g], () => Simulace.prehled(L.v)) : null));
  /** Výsledek kalkulačky, pokud s ním list počítá: když je v poli jiná velikost efektu, zůstal v nástroji starý výpočet. */
  function platnaKalkulacka(L) {
    const k = kalkulacka(L), e = efekt(L);
    if (!k || !k.r) return null;
    return k.d.rezim || !e || e.z === 'p' ? k : null;
  }
  const plan = (L) => planZTextu(L.t('8zhyt'));

  const jenValidace = (L) => L.ma('v4rrd') && !L.ma('val-jine', 'mbq2m', 'qze4h', 'design-intervence');
  const jenPopis = (L) => L.ma('d0fj8') && !L.ma('ybjni', '5a460');
  const jenPrevzata = (L) => L.ma('data-prevzata') && !L.ma('data-sbiram');
  const zasah = (L) => L.ma('mbq2m', 'qze4h');
  /** Zařazení popsané v poli „Jak se participanti do podmínek dostanou“ je náhodné. */
  const nahodneVPoli = (L) => vety(L.t('exp-prirazeni')).some((x) => slovo('náhod|los|randomiz').test(x) &&
    !/náhodn\S*\s+(to\s+)?(nejde|nelze|není|nemůž|nebud)|(nejde|nelze|není možn\S*|nemůž\S*)\s+(\S+\s+){0,3}náhodn|nenáhod/i.test(x));

  // ---------- hypotézy a plán analýzy ----------
  const TEST = /(test|anov|ancov|manov|regres|korel|pearson|spearman|kendall|wilcox|mann|kruskal|friedman|fisher|chí|χ|model|medi[aá]|moder|interval|popisn|četnost|faktorov|analýz|srovn|porovn)|\b(SEM|CFA|EFA|HLM|LMM|GEE)\b/i;
  /** Označení hypotéz v textu; rozsahy „H1–H3“ a výčty „H1, 2 a 3“ rozepíše. */
  function oznaceni(t) {
    const out = new Set((t.match(/H\s?\d+[a-z]?(?!\p{L})/gu) || []).map((x) => x.replace(/\s/g, '')));
    for (const m of t.matchAll(/H\s?(\d+)[a-z]?\s*(?:[–—-]|až)\s*H?\s?(\d+)(?!\d|[.,]\d|\s*%)/gu)) for (let i = Number(m[1]); i <= Math.min(Number(m[2]), Number(m[1]) + 30); i += 1) out.add(`H${i}`);
    for (const m of t.matchAll(/H\s?\d+[a-z]?((?:\s*(?:,|\+|&|a|i)\s*(?:H\s?)?\d+[a-z]?(?!\d|[.,]\d|\s*%|\p{L}))+)/gu)) for (const c of m[1].match(/\d+[a-z]?/g)) out.add(`H${c}`);
    return out;
  }
  const VSECHNY_H = /(všech(ny|na)?|všem|všemi|každ\S+)\s+(\S+\s+)?hypot[eé]z/i;
  /** Hypotézy z textu, pro které v plánu analýzy není test: { hs, chybi }. H1 pokryje i test pro H1a, H1a i test pro H1. Test napsaný bez
      označení (řádek „Společné pro všechny hypotézy“) platí pro všechny. */
  function bezTestu(hypotezy, analyza) {
    const hs = [...new Set(Formular.rozdelHypotezy(hypotezy).filter((x) => x.h && x.x.trim()).map((x) => x.h))];
    if (!hs.length || !analyza || VSECHNY_H.test(analyza) || Formular.rozdelHypotezy(analyza).some((x) => !x.h && !oznaceni(x.x).size && TEST.test(x.x))) return { hs, chybi: [] };
    const ma = oznaceni(analyza), zaklad = (x) => x.replace(/[a-z]$/, '');
    return { hs, chybi: hs.filter((x) => !ma.has(x) && !ma.has(zaklad(x)) && ![...ma].some((y) => zaklad(y) === x)) };
  }

  // výrazy vyzkoušené na větách z návrhů pravidel a z jejich ověření
  const VLIV = slovo('vliv|ovlivň|ovlivn|působ(?!en|išt)|způsob(?:uj|í|it|en|il)|dopad|účin|zvyšuj|snižuj|zlepšuj|zhoršuj|zmírňuj|posiluj|oslabuj|následk|důsledk|ved(?:e|ou)(?=[^.?]{0,60} ke? )');
  const VNIMANI = slovo('vním|prožív|zkušenost|reflekt|spojují s|ze subjektivní|pohled|perspektiv|připisuj|popisuj|postoj|názor|představ|přesvědč|mysl|rozum|chápou|chápe|význam');
  const KOREKCE = /(korekc|korigov|bonferr|holm|tukey|scheff|dunnett|games.?howell|post.?hoc|\bFDR\b|benjamini|mnohonásob|hlavní hypot)/i;
  const VICEUROVNOVY = /(víceúrov|multi-?level|smíšen\S* (lineární |logistick\S* )?(model|regres)|mixed|hierarchick\S* (lineární )?model|náhodn\S* (efekt|faktor|intercept|průsečík)|\b(ICC|HLM|LMM|GLMM|GEE|lmer)\b|zobecněn\S* odhad|vnitrotříd|vnoř|nested|(pevn|fixn)\S* efekt|cluster|klastr|shluk|robustní\S* (standard|směrodatn|chyb)|(tříd|škol|tým)\S* jako |kontrol\S* (tříd|škol|tým)|průměr\S* (tříd|škol|tým))/i;
  /** Víc záznamů od jednoho člověka je v plánu vyřešené jinak: průměry za člověka, opakovaná měření, časové řady. */
  const PODLE_LIDI = /(průměr\S*[^.;\n]{0,30}(člověk|osob|lid[ií]|participant|každ)|agreg|opakovan\S* měřen|časov\S* řad|autoregres|\bDSEM\b)/i;
  const PAROVY = /(párov\S* (t.?test|test|wilcox)|t.?test\S* pro (párov|závisl)|wilcoxon)/i;
  const MEZI_SKUPINAMI = /(interakc|moderac|smíšen|mixed|ancova|kovari|regres|dvouvýběr|nezávisl|neparov|nepárov|mann|welch|(rozdíl|změn)\S* [^.;\n]{0,25}mezi (skupin|podmín)|rozdílov\S* (skór|sk[oó]re)|t.?test\S* (rozdíl|změn)|čas\S*\s*[×x*:]|\d\s*[×x]\s*\d|[×x*:+]\s*(skupin|podmín|group)|mezi (skupin|podmín)|opakovan\S* měřen)/i;
  const JEDEN_TEST = /(interakc|moder(ac|át)|ancov|kovari|rozdíl\S* (ve |mezi )?(změn|rozdíl)|rozdílov\S* sk|smíšen\S* (model|anov)|mixed|čas\S*\s*[×x*:])/i;
  const ZVLAST = /(v (každé|obou|jednotlivých)|pro (každou|obě)|u (každé|obou)|zvlášť|samostatně|odděleně)(?=[^.\n]{0,45}(skupin|podmín|tříd|pohlav|muž|žen))|(skupin|podmín)\S*[^.\n]{0,25}(zvlášť|samostatně|odděleně)/i;
  const NENI_TEST = /(normalit|shapir|odlehl|rozložen|reliabilit|alf[au]|omeg|homogenit|popi[sš]|průměr|graf|vyřad|vyřaz)/i;
  const testyZvlast = (t) => t.split(/[,;.\n]/).some((x) => ZVLAST.test(x) && /(test|anov|ancov|regres|korelac|wilcox|mann|kruskal|friedman|chí|model)/i.test(x) && !NENI_TEST.test(x));

  /** Měření před a po nebo intervence bez skupiny, se kterou by se srovnávalo. */
  function bezKontrolni(L) {
    if (!L.za('cas') || L.ma('kontrolni', 'skupiny-existujici', 'pilot')) return null;
    const k = pocetPodminek(L.t('exp-pocet')), predPo = L.ma('pred-po');
    if (zasah(L)) { if (!predPo || L.ma('exp-uvnitr', 'exp-smisene') || !(k === 1 || (L.ma('exp-srov-zadna') && !(k >= 2)))) return null; }
    else if (!(predPo || L.ma('design-intervence')) || L.ma('skupiny-nahodne') || k >= 2) return null;
    return { nadpis: predPo ? 'Měříte před a po bez kontrolní skupiny' : 'Intervence nemá kontrolní skupinu', kotva: zasah(L) ? 'exp-srov-zadna' : 'kontrolni',
      videl: zasah(L) ? 'Je zaškrtnuté „měřím před a po“ a podmínka je jen jedna.' : `Je zaškrtnuté „${predPo ? 'měřím před a po' : 'intervence nebo program'}“, kontrolní skupina ne.`,
      proc: 'Změna mezi měřeními může vzniknout i bez zásahu: opakováním testu, časem nebo návratem k průměru.',
      co: 'Přidejte kontrolní skupinu, nebo v limitech napište, co jiného mohlo změnu způsobit.' };
  }

  // ---------- DAG ----------
  const DAG_NEJVYS = 2;                            // víc upozornění na DAG najednou se neukazuje
  const uv = (x) => `„${x}“`;
  /** Rozbor DAGu a pravidla z dageditor.js: { info, pravidla, vstup }, nebo null, když DAG není nebo se knihovna ještě nenačetla. */
  const rozborDagu = (L) => L.jednou('dag', () => {
    const E = window.DagEditor;
    if (!L.s.g || !L.vid('whs83') || !E || !E.pravidla || !E.analyzaDagu || !E.vstupZListu || !window.GraphAnalyzer) return null;
    const vstup = E.vstupZListu(L.v);
    return zPameti('dag', [L.s.g, vstup], () => ({ vstup, info: E.analyzaDagu(L.s.g, vstup), pravidla: E.pravidla(L.s.g, vstup) }));
  });
  const NEOVLIVNITELNE = /(^|[^a-z])(vek|pohlav|gender|naroz|generac)/i;                     // co v lidech nic z výzkumu ovlivnit nemůže, bez diakritiky
  /** V DAGu není neměřená společná příčina a pravidla z dageditor.js mlčí, protože je u ní napsaný důvod nebo je neměřená proměnná jinde.
      Důvod ji nenahradí, jen se ve zprávě ukáže. Náhodně přiřazený prediktor společné příčiny nemá, u něj jde o mediátor a závislou
      proměnnou. Stačí, když neměřenou společnou příčinu má aspoň jedna dvojice. */
  function bezNemerene(dvojice, vstup) {
    const pary = dvojice.filter((d) => d.smer !== 'y-x' && !d.nahodneNevim).flatMap((d) => (d.nahodne ? (vstup.mediace ? d.M : []).map((m) => ({ a: m, b: d.y, u: d.nemereneM[m], duvod: d.odpovedi.m[m], mediator: true })) :
      d.neovlivnitelne && NEOVLIVNITELNE.test(DagEditor.bezDiakritiky(d.x)) ? [] : [{ a: d.x, b: d.y, u: d.nemerene, duvod: d.odpovedi.s, nic: d.neovlivnitelne }]));
    if (vstup.popis || !pary.length || pary.some((x) => x.u.length)) return null;
    const x = pary[0], duvod = String(x.duvod || '').trim();
    const videl = `Žádná neměřená proměnná v DAGu neovlivňuje ${uv(x.a)} a zároveň ${uv(x.b)}.${duvod ? ` V nástroji Doplnit DAG k tomu máte: „${zkrat(duvod, 140)}“.` :
      x.nic ? ` V nástroji Doplnit DAG je zaškrtnuté, že ${uv(x.a)} nic z toho, co zkoumáte, ovlivnit nemůže.` : ''}`;
    const co = (krok) => `Projděte v nástroji Doplnit DAG krok ${krok} a přidejte i to, co neměříte nebo neumíte pojmenovat. Když máte přesvědčivý důvod, proč nic takového není, upozornění odložte tlačítkem „Vím o tom“.`;
    return x.mediator ? { id: 'mediatorBezNemerene', krok: 'mediator', nadpis: 'V DAGu není nic neměřeného, co by ovlivňovalo mediátor i závislou proměnnou', videl,
      proc: 'Mediátor lidem náhodně nepřiřazujete ani v experimentu. Neměřená společná příčina proto odhad nepřímého efektu zkresluje, i když ji nezakreslíte.', co: co('Mediátor') } :
      { id: 'bezNemerene', krok: 'priciny', nadpis: 'V DAGu není nic neměřeného, co by ovlivňovalo prediktor i závislou proměnnou', videl,
        proc: 'Neměřená společná příčina vztah zkresluje, i když ji nezakreslíte. Bez náhodného přiřazení nějaká skoro vždy zůstane, například povahový rys, životní situace nebo to, jak člověk odpovídá v dotaznících.', co: co('Společné příčiny') };
  }
  /** DAG, ze kterého nejde poznat, co ovlivňuje co: [co je vidět, co s tím]. */
  function neurceny(r) {
    if (r.stav === 'bezXY') {
      return [`V DAGu není ${r.X.length ? 'označená závislá proměnná' : r.Y.length ? 'označený prediktor' : 'označený prediktor ani závislá proměnná'}.`, 'Označte v nástroji Doplnit DAG v kroku Začátek, co je prediktor a co závislá proměnná.', 'zacatek'];
    }
    if (r.stav === 'bezSmeru') return ['Některá čára v DAGu nemá směr.', 'Nakreslete místo ní šipku od příčiny k následku.', 'zacatek'];
    if (r.stav === 'cyklus') return ['Šipky v DAGu vedou dokola.', 'Opačný směr zakreslete jako dřívější hodnotu proměnné. Přidá ji nástroj Doplnit DAG v kroku Směr a čas.', 'smer'];
    return null;
  }
  /** Upozornění na DAG podle důležitosti: směr šipek, náhodně přiřazená podmínka, chybějící příčiny a další pravidla z dageditor.js, prázdné pole „kontroluji“. */
  function dag(L) {
    const E = window.DagEditor, r = rozborDagu(L);
    if (!r) return null;
    const { info, pravidla, vstup } = r;
    const dvojice = info && info.rozbor && info.rozbor.stav === 'ok' ? info.rozbor.dvojice : [], out = [];
    const nejde = info && info.rozbor && L.za('dag') ? neurceny(info.rozbor) : null;
    const nastroj = (krok) => (window.DoplnitDag && DoplnitDag.otevri ? { text: 'Otevřít Doplnit DAG', fn: (v) => DoplnitDag.otevri(v, krok) } : null);

    if (nejde) {
      out.push({ id: 'dag-neurceny', kotva: 'whs83', nadpis: 'DAG zatím nejde vyhodnotit', videl: nejde[0],
        proc: 'Stránka proto nepozná, co máte kontrolovat a jestli v DAGu nechybí společná příčina.', co: nejde[1], akce: nastroj(nejde[2]) });
    }
    const nevim = dvojice.filter((x) => x.nahodneNevim);
    if (nevim.length && L.za('dag') && !dvojice.some((x) => x.nemerene.length)) {
      out.push({ id: 'dag-neurceny', kotva: 'whs83', nadpis: 'Není jasné, který prediktor přiřazujete náhodně', videl: `Podle oddílu Design zařazujete náhodně a prediktory v DAGu jsou ${vycet([...new Set(nevim.map((x) => uv(x.x)))])}.`,
        proc: 'U prediktoru, který jen měříte, mohou vztah se závislou proměnnou vytvořit společné příčiny. Ty mají být v DAGu, i když je neměříte.',
        co: 'V nástroji Doplnit DAG v kroku Začátek označte u každého prediktoru, jestli ho přiřazujete náhodně.', akce: nastroj('zacatek') });
    }
    const opacne = dvojice.find((d) => d.smer === 'y-x');
    if (opacne) {
      out.push({ id: 'dag-opacne', kotva: 'whs83', nadpis: 'Šipky v DAGu vedou opačně, než předpokládá hypotéza',
        videl: `V DAGu vede cesta šipek od závislé proměnné ${uv(opacne.y)} k prediktoru ${uv(opacne.x)}.`,
        proc: `Vliv ${uv(opacne.x)} na ${uv(opacne.y)} podle takového DAGu odhadnout nejde.`,
        co: 'Zkontrolujte směr šipek. Pokud vztah může působit oběma směry, zakreslete dřívější hodnotu závislé proměnné. Přidá ji nástroj Doplnit DAG v kroku Směr a čas.',
        akce: nastroj('smer') });
    }
    const d = dvojice[0], X = info && info.rozbor ? info.rozbor.X : [];
    let navic = pravidla || [];
    const uvnitr = L.ma('mbq2m') && L.ma('exp-uvnitr');              // každý projde všemi podmínkami, do skupin se nezařazuje
    if (d && X.length === 1 && d.nahodne && L.ma('mbq2m', 'design-intervence') && (uvnitr || L.ma('skupiny-nahodne')) && !L.ma('qze4h') && d.primeRodice && d.primeRodice.length) {
      out.push({ id: 'dag-nahodna', kotva: 'whs83', nadpis: `V DAGu něco ovlivňuje ${uvnitr ? 'podmínku, kterou projdou všichni' : 'náhodně přiřazenou podmínku'}`,
        videl: `${uvnitr ? 'Každý projde všemi podmínkami' : 'Podmínky přiřazujete náhodně'}, do proměnné ${uv(d.x)} ale vede šipka od ${vycet(d.primeRodice.map(uv))}.`,
        proc: `${uvnitr ? 'O tom, v které podmínce člověk je, nerozhodují jeho vlastnosti' : 'O podmínce rozhoduje náhoda'}, žádná jiná proměnná ji proto ovlivnit nemůže. S touto šipkou stránka neurčí, co kontrolovat.`,
        co: `Šipku odeberte. ${uvnitr ? '' : 'Pokud o zařazení rozhoduje i něco dalšího, například zájem participantů, přiřazení není náhodné a patří k němu kvaziexperiment. '}Když ${uv(d.x)} není podmínka, kterou přiřazujete, upozornění odložte tlačítkem „Vím o tom“.` });
      navic = navic.filter((x) => !['bezSpolecnePriciny', 'bezNemerene', 'kontrolaBezMereni', 'nemerenaMimoLimity'].includes(x.id));      // vycházejí z té šipky
    }
    const PRICINY = ['bezSpolecnePriciny', 'bezNemerene', 'mediatorBezSpolecnePriciny'];
    // jedna skupina před a po: společnou příčinu nahrazuje čas a opakované měření, a to už říká upozornění na chybějící kontrolní skupinu
    if (bezKontrolni(L)) navic = navic.filter((x) => x.id !== 'bezSpolecnePriciny');
    else if (!navic.some((x) => PRICINY.includes(x.id))) navic = [bezNemerene(dvojice, vstup), ...navic].filter(Boolean);
    const kotvy = { dag: 'whs83', mereni: 'sfznq', limity: '20ioe' };
    // limity jsou až na konci listu: dokud k nim vyplňování nedošlo, prázdné pole se nehlásí
    for (const x of navic.filter((y) => y.kotva !== 'limity' || L.t('20ioe') || L.t('dq02i') || L.po('20ioe'))) out.push({ ...x, id: `dag-${x.id}`, kotva: kotvy[x.kotva] || 'whs83', akce: nastroj(x.krok) });

    const pole = L.t('09muw'), nic = /^(nic|žádn\S*|nebudu|nekontroluj\S*|ne|0|[-–—])\W*$/i.test(pole);
    // úplná sada, nebo aspoň to, co se z ní měří
    const sady = !d || !d.sady ? [] : d.sady.length ? d.sady : d.castecna && d.castecna.merene.length ? [d.castecna.merene] : [];
    if (sady.length && sady.every((x) => x.length) && !d.nahodne && !vstup.popis && (nic || (L.prazdne('09muw') && (L.t('k8u8u') || L.za('analyza')))) &&
      !(E.vTextu && sady.some((x) => x.every((n) => E.vTextu(n, L.t('k8u8u')))))) {
      out.push({ id: 'dag-kontroluji', kotva: '09muw', nadpis: 'DAG radí něco kontrolovat, v plánu analýzy to chybí',
        videl: `Podle DAGu ${d.sady.length ? 'stačí ' : ''}pro efekt ${uv(d.x)} → ${uv(d.y)} ${d.sady.length ? 'kontrolovat' : 'kontrolujte aspoň'}: ${sady[0].map(uv).join(', ')}. Pole „kontroluji (podle DAGu)“ ${nic ? `říká „${pole}“` : 'je prázdné'}.`,
        proc: `Společná příčina, kterou nekontrolujete, může vztah mezi ${uv(d.x)} a ${uv(d.y)} sama vytvořit nebo zkreslit.`,
        co: 'Doplňte do pole, co budete kontrolovat, a přidejte to i do modelu v plánu analýzy. Pod DAGem je na to tlačítko.' });
    }
    return out;
  }

  // ---------- velikost efektu a počet participantů ----------
  const TYP_TESTU = { r: 'r', t2: 'd', t1: 'dz', anova: 'f', f2: 'f2', chisq: 'w' };
  /** Míry, které kalkulačka nepočítá, a hodnota, od které jsou velké: přepočet z d = 0,5 a r = 0,30 (u R² vlastní volba). */
  const JINE_MIRY = [['g|h', 0.5], ['ρ|rho|r_?s|τ|tau|V', 0.3], ['[ηωε]p?\\s?[²2]|eta\\p{L}*', 0.06], ['R\\s?[²2]', 0.13], ['OR', 2.5]];
  /** Pole „velikost efektu“, které Sila nepřečte: „r kolem 0,30“, jiná míra, číslo bez míry nebo slova. Když neříká nic, platí efekt z kalkulačky. */
  function efektJinak(L) {
    const t = L.t('0qzhs').replace(/\s+/g, ' '), k = kalkulacka(L);
    const priblizne = Sila.zListu(t.replace(/\s+(?:asi|kolem|okolo|zhruba|přibližně|cca|nad|aspoň|alespoň)\.?\s+(?=[\d.,])/gi, ' = '));
    if (priblizne && !priblizne.zachyti) return { velky: jeVelky(priblizne) };
    for (const [mira, mez] of JINE_MIRY) {
      const m = t.match(new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${mira})\\s*(?:=|≥|je|:)?\\s*[-−]?(\\d*[.,]?\\d+)`, 'u')), x = m ? desetinne(m[1]) : NaN;
      if (m) return { velky: (mira === 'OR' && x > 0 && x < 1 ? 1 / x : x) >= mez - 1e-9 };
    }
    const cislo = t.match(/^[^\p{L}\d]*(\d?[.,]\d+)[^\p{L}\d]*$/u);
    if (cislo) return { velky: desetinne(cislo[1]) >= (L.ma('skupiny-nahodne', 'skupiny-existujici') || zasah(L) || L.ma('design-intervence') ? 0.5 : 0.3) };
    if (!/\d/.test(t) && /(mal|slab|velk|siln)[ýáéě]|střední|středně|medium|small|large/i.test(t)) return { slovy: true };
    return k && k.r && !k.d.rezim ? { typ: TYP_TESTU[k.d.test], hodnota: desetinne(k.d.es), z: 'p', jak: `${TYP_TESTU[k.d.test].replace('f2', 'f²')} = ${k.d.es}`, k: k.d.k, u: k.d.u, ost: k.d.ost } : null;
  }
  /** Je efekt tak velký, že potřebuje oporu? Meze: r, β, φ a w 0,30; d a dz 0,50; f 0,25; f² jako u r = 0,30, při víc prediktorech 0,15 (vlastní volba). */
  function jeVelky(e, hodnota = e.hodnota) {
    if (!e.typ) return e.velky;
    const u = Sila.umisteni(e.typ, hodnota, e), mez = { w: 0.3, f2: 0.15 }[e.typ];             // sila.js je hodnotí jen ve čtyřpolní tabulce a u jednoho prediktoru
    return !!u && (u.velky || Math.abs(hodnota) >= mez - 1e-9);
  }
  // Cohenovy hranice a rozdělení publikovaných efektů neříkají nic o konkrétním tématu, jako opora se nepočítají
  const OBECNE = /(?:cohen\p{L}*(?:,?\s*\p{L}\.)*[\s,(]*(?:1969|1977|1988|1992|2013)|(?:gignac|szodorai|lovakov|agadullin|sawilowsk|funder)\p{L}*(?:,?\s*\p{L}\.)*(?:,?\s*(?:&|a|and)\s*\p{L}{3,}(?:,?\s*\p{L}\.)*)?[\s,(]*20\d\d)\)?/giu;
  const STUDIE = /10\.\d{4,}\/|https?:\/\/|(?:et al|a kol)(?!\p{L})|\p{Lu}[\p{L}’'-]+(?:,?\s+(?:&|a|and|et|al\.?|kol\.?|\p{Lu}[\p{L}.’'-]*))*[\s,(]*(?:19|20)\d\d/u;
  /** Je z textu poznat, o co se odhad opírá? Stačí konkrétní práce (autoři a rok, DOI), nebo nejmenší důležitý efekt s vysvětlením. */
  function maOporu(text) {
    const x = text.replace(OBECNE, ' '), duvod = x.replace(/cohen\p{L}*|(?:mal|středn|velk)\p{L}*\s+(?:efekt|účin)\p{L}*/giu, ' ');
    return STUDIE.test(x) || (/nejmenší|minimáln|sesoi/i.test(x) && (/(?:^|[^\d.,])\d+\s+\p{L}{2,}/u.test(duvod) || (duvod.match(/\p{L}{2,}/gu) || []).length >= 9));
  }
  /** Z čeho odhad efektu vychází: text z listu, jinak z nástroje, ve kterém je stejný efekt. Oporu může dát kterýkoli z nich. */
  function zdrojEfektu(L, e) {
    const k = kalkulacka(L), bez = (t) => String(t || '').replace(/^\s*zatím jen můj odhad[\s:.]*/i, '').trim();
    const zKalkulacky = k && e.typ && (e.z === 'p' || Math.abs(Math.abs(desetinne(k.d.es)) - Math.abs(e.hodnota)) < 1e-9);
    const texty = [bez(L.t('zdroj-efektu')), e.z === 'sp' ? bez(L.s.sp.zdroj) :
      zKalkulacky ? [k.d.zt && k.d.zt !== 'odhad' ? Sila.TYPY_ZDROJE[k.d.zt].nazev : '', bez(k.d.zdroj)].filter(Boolean).join(': ') : ''].filter(Boolean);
    return { text: texty[0] || '', opora: maOporu(texty.join('; ')) };
  }
  /** V poli „velikost efektu“ je jen to, co daný počet lidí zachytí, očekávaný efekt ne. */
  const jenZachyti = (L, e) => !!e && !!e.zachyti && !/[=≈~]\s*[-−]?[\d.,]/.test(L.t('0qzhs').replace(/[><]=/g, '≥').split(/zachyt/i)[0]);
  /** Z pravidel o původu efektu platí jen první: pilotní studie, jedna studie, simulace, velký efekt bez zdroje. */
  function puvodEfektu(L) {
    const sim = simulace(L), k = kalkulacka(L);
    const e = efekt(L) || efektJinak(L) || (sim && sim.celkovy !== null ? { typ: 'beta', hodnota: sim.celkovy, z: 'sp', jak: `β = ${cz(sim.celkovy).replace('-', '−')}` } : null);
    if (jenZachyti(L, e)) return null;
    const d = e && e.z === 'p' && k ? k.d : null, kotva = 'zdroj-efektu', jeR = e && ['r', 't2'].includes(d ? d.test : '');
    if (e && (/^\s*(pilot|předvýzkum)/i.test(L.t('zdroj-efektu')) || (d && (d.zt === 'pilot' || /^\s*(pilot|předvýzkum)/i.test(d.zdroj))))) {
      return { id: 'efekt-pilot', kotva, nadpis: 'Velikost efektu vychází z pilotní studie', videl: 'Jako zdroj odhadu je uvedená pilotní studie.',
        proc: 'Odhad z malého vzorku je velmi nepřesný. Když v pilotní studii s 30 lidmi vyjde korelace 0,30, 95% CI sahá od −0,07 do 0,60.',
        co: 'Vezměte velikost efektu z metaanalýzy nebo replikace, nebo určete nejmenší efekt, který by měl význam. V pilotní studii ověřte postup a srozumitelnost položek.' };
    }
    if (d && d.zt === 'studie' && !d.opatrny && !d.rezim && k.r) {
      const dolni = jeR && Sila.opatrnyOdhad ? Sila.opatrnyOdhad(d.test, e.hodnota, pocet(d.ns)) : NaN;
      const staci = dolni > 0 && Sila.potrebneN && Sila.potrebneN(e.typ, dolni, d) <= 1.2 * (plan(L) || k.r.nTotal);      // rozdíl do pětiny: vlastní volba
      if (!staci) {
        return { id: 'efekt-studie', kotva, nadpis: 'Velikost efektu vychází z jedné publikované studie',
          videl: `Jako zdroj odhadu je uvedená jedna publikovaná studie${d.zdroj.trim() ? `: ${zkrat(d.zdroj.trim().replace(/\.$/, ''), 160)}` : ''}. Výpočet bere její výsledek beze změny.`,
          proc: 'Publikují se hlavně významné výsledky a ty bývají větší než skutečný efekt. V projektu, který zopakoval 100 psychologických studií, byly efekty v průměru poloviční (Open Science Collaboration, 2015).',
          co: jeR ? 'Zadejte v kalkulačce, kolik lidí ve studii bylo, a počítejte s opatrnějším odhadem. Nebo najděte metaanalýzu či replikaci. V metodě napište, v čem se vaše studie od původní liší.' :
            'Najděte metaanalýzu nebo replikaci. Když žádná není, podívejte se v kalkulačce, kolik lidí by bylo potřeba pro menší efekt. V metodě napište, v čem se vaše studie od původní liší.' };
      }
    }
    if (sim && sim.celkovy !== null && !maOporu(sim.zdroj) && (!e || e.z === 'sp') && sim.minBeta !== null && sim.minBeta >= (sim.rel ? 0.35 : 0.3) - 1e-9) {
      return { id: 'efekt-simulace', kotva: 'whs83', nadpis: 'Simulace počítá se silnými vztahy u všech šipek',
        videl: `Všechny šipky v simulaci mají β v absolutní hodnotě aspoň ${cz(sim.minBeta)} a ${sim.zdroj ? `jako zdroj hodnot je uvedeno „${zkrat(sim.zdroj)}“` : 'zdroj hodnot není uvedený'}.`,
        proc: `${sim.rel ? 'Takhle silných je v metaanalýzách asi 30 % korelací opravených o nepřesnost měření' : 'Takhle silná je v metaanalýzách asi čtvrtina korelací'} (Gignac & Szodorai, 2016). Když jsou skutečné vztahy slabší, budete potřebovat víc lidí, než simulace ukazuje.`,
        co: 'Do simulace napište, z čeho hodnoty vycházejí (autoři a rok). U šipek bez zdroje zkuste menší β a porovnejte výsledná N.' };
    }
    if (!e) return null;
    const { text, opora } = zdrojEfektu(L, e), cohen = 'Hranice malého, středního a velkého efektu podle Cohena (1988) neříkají, jak silný vztah čekat ve vašem tématu.';
    if (e.slovy) {
      return { id: 'efekt-slovy', kotva: '0qzhs', nadpis: 'Velikost efektu je popsaná jen slovy', videl: `V poli „velikost efektu“ je „${zkrat(L.t('0qzhs'))}“.`,
        proc: `${cohen} Výpočet síly testu navíc potřebuje číslo.`, co: 'Najděte metaanalýzu nebo replikaci k vašemu tématu, napište velikost efektu číslem i s mírou (například r = 0,15) a doplňte, z čeho vychází.' };
    }
    if (opora || !jeVelky(e)) return null;
    // d u opakovaného měření se s publikovanými rozdíly mezi skupinami srovnat nedá
    const u = e.typ && !(e.typ === 'd' && (L.ma('exp-uvnitr') || (L.ma('pred-po') && !L.ma('kontrolni')))) ? Sila.umisteni(e.typ, e.hodnota, e) : null, veta = u ? u.veta : '';
    const videl = [e.typ ? /^\S{1,2} [=≥]/.test(veta) ? '' : `Velikost efektu je ${e.jak}.` : `V poli „velikost efektu“ je „${zkrat(L.t('0qzhs'))}“.`,
      veta, text ? `Jako zdroj odhadu je uvedeno „${zkrat(text)}“.` : 'V listu není, z čeho odhad vychází.'].filter(Boolean).join(' ');
    if (jenValidace(L) && (!e.typ || e.typ === 'r')) {
      return { id: 'efekt-velky', kotva: 'zdroj-efektu', nadpis: 'Není jasné, z čeho vychází očekávaná korelace', videl,
        proc: 'Škály s podobným obsahem spolu mívají souviset silně, ostatní slaběji. Z očekávané korelace plyne, kolik lidí potřebujete a kdy výsledek validitu podpoří.',
        co: 'Napište, jak silně spolu podobné nástroje souvisely v dřívějších studiích (autoři a rok).' };
    }
    return { id: 'efekt-velky', kotva: '0qzhs', nadpis: text ? 'Počítáte s velkým efektem a není jasné, o co se odhad opírá' : 'Počítáte s velkým efektem a chybí, z čeho odhad vychází', videl,
      proc: `${/cohen|střední\S* efekt/i.test(text) ? `${cohen} ` : ''}Když bude skutečný efekt menší, plánovaný vzorek ho může minout a z nevýznamného výsledku se moc nedozvíte.`,
      co: 'Doplňte konkrétní metaanalýzu nebo replikaci (autoři a rok), nebo napište, podle čeho je to nejmenší efekt, na kterém záleží. Velký efekt může být správně, například u silné manipulace nebo u škál s podobným obsahem. ' +
        'Když oporu nenajdete, spočítejte počet participantů i pro menší efekt.' };
  }

  function planNestaci(L) {
    const n = plan(L), e = efekt(L);
    if (L.t('analyzovano') || !(n > 0) || !e || e.zachyti || !Sila.silaPri || !Sila.potrebneN) return null;
    let potreba, sila = null, cil = 0.8, pozn = '';
    if (e.z === 'p') { const { d, r } = kalkulacka(L); if (!r) return null; potreba = r.nTotal; sila = Sila.silaPri(d, n); cil = desetinne(d.power); }
    else if (e.z === 'sp') { const x = simulace(L); if (!x || !x.n || n >= 0.88 * x.n) return null; potreba = x.n; cil = desetinne(x.sila); }
    else {
      // d z pole „velikost efektu“ se počítá jen u srovnání dvou skupin, r jen u jednoho měření
      const skupiny = L.ma('skupiny-nahodne', 'skupiny-existujici') && !L.ma('exp-uvnitr') && !(L.ma('pred-po') && !L.ma('kontrolni')) && !/párov|opakovan/i.test(L.t('k8u8u'));
      if (!(e.typ === 'r' && !L.ma('5haqu') && !jenValidace(L)) && !(e.typ === 'd' && skupiny)) return null;
      potreba = Sila.potrebneN(e.typ, e.hodnota);
      sila = Sila.silaPri({ test: e.typ === 'r' ? 'r' : 't2', es: Math.abs(e.hodnota) }, n);
      pozn = ` Počítáno pro oboustranný test a α = 0,05${e.typ === 'd' ? ' a dvě stejně velké skupiny' : ''}.`;
    }
    if (!potreba || (sila !== null && !(sila < cil - 0.05))) return null;                 // tolerance 0,05: vlastní volba
    return { nadpis: 'Plánovaný počet participantů na očekávaný efekt nestačí', kotva: '8zhyt',
      videl: `Plánujete n = ${n}. Pro ${e.jak} a sílu ${cz(cil)} je potřeba N = ${potreba}.${sila === null ? '' : ` S plánovaným počtem má test sílu asi ${cz(sila)}.`}${pozn}`,
      proc: 'I když očekávaný efekt existuje, test ho s takovým počtem lidí často nezachytí.',
      co: 'Zvyšte plánovaný počet, nebo v kalkulačce zvolte „Počet lidí mám daný, jak velký efekt zachytím?“ a zvažte jiný design či přesnější nástroje. Rozhodnutí popište v metodě.' };
  }
  /** Kolik lidí je podle výpočtu potřeba na konci: kalkulačka nebo simulace, se kterou list počítá. */
  function potrebaPodleVypoctu(L) {
    const e = efekt(L), k = platnaKalkulacka(L), x = simulace(L);
    if (e && e.z === 'sp') return x && x.n ? { n: x.n, co: 'simulace počítala' } : null;
    return k && !k.d.rezim ? { n: k.r.nTotal, co: 'výpočet síly testu počítal' } : null;
  }
  /** Daný počet lidí zachytí jen velké efekty. Když kalkulačka zná očekávaný efekt a test má na něj aspoň 75% sílu (vlastní volba), nevadí to. */
  function zachytiVelky(L) {
    const e = efekt(L), k = kalkulacka(L), n = plan(L);
    if (!e || !e.zachyti || L.t('analyzovano') || !jeVelky(e, e.zachyti)) return null;
    const cekam = k && k.d.rezim && k.r ? Math.abs(desetinne(k.d.es)) : NaN, sila = cekam > 0 && n > 0 ? Sila.silaPri(k.d, n) : null;
    if (sila !== null && sila >= 0.75) return null;
    const mira = (e.typ || '').replace('f2', 'f²').replace('beta', 'β').replace('phi', 'φ');
    return { nadpis: 'Vzorek zachytí jen velké efekty', kotva: '8zhyt',
      videl: `${n > 0 ? `Plánujete n = ${n}, test` : 'Test'} s dostatečnou silou zachytí až ${mira} ≥ ${cz(e.zachyti)}.${sila === null ? '' : ` Pro efekt ${mira} = ${cz(cekam)}, který čekáte, má sílu asi ${cz(sila)}.`}`,
      proc: 'Menší efekt takový test snadno mine a z nevýznamného výsledku se pak moc nedozvíte.',
      co: `${['d', 'f'].includes(e.typ) ? 'Změřte každého v obou podmínkách, pokud to otázka dovolí, nebo se domluvte na společném sběru' : 'Domluvte se na společném sběru s dalšími studujícími nebo zvolte přesnější nástroje'}. ` +
        'Když počet zvýšit nejde, napište v metodě, že menší efekt práce nezachytí.' };
  }
  function ubytek(L) {
    if (!L.vid('cas-ubytek') || L.t('analyzovano')) return null;
    const m = L.t('cas-ubytek').match(/\d+(?:[.,]\d+)?/), u = m ? desetinne(m[0]) / 100 : NaN, n = plan(L), p = potrebaPodleVypoctu(L);
    if (!(u > 0 && u < 1) || !(n > 0) || !p) return null;
    const zbude = Math.floor(n * (1 - u));
    if (zbude >= 0.95 * p.n) return null;          // tolerance 5 %: vlastní volba
    return { nadpis: 'Po odchodu části lidí nezbude dost participantů', kotva: 'cas-ubytek',
      videl: `Plánujete n = ${n} a čekáte, že ${cz(100 * u, 0)} % lidí nedokončí. Zbude asi ${zbude}, ${p.co} s N = ${p.n}.`,
      proc: 'Párový test i rozdíl skóre počítají jen s lidmi, kteří mají obě měření.',
      co: `Na začátku získejte aspoň ${Math.ceil(p.n / (1 - u) - 1e-9)} lidí, nebo snižte úbytek: kratší dotazník, připomínky, odměna za poslední měření.` };
  }

  // ---------- rozdíly mezi podmínkami v tom, kolik lidí nedokončilo ----------
  /** Řádky „podmínka: zařazeno / dokončilo / analyzováno“. */
  const radkyPoctu = (t) => t.split('\n').map((r) => {
    const i = r.lastIndexOf(':'), n = (bezTisicu(i < 0 ? r : r.slice(i + 1)).match(/\d+/g) || []).map(Number);
    return n.length >= 2 && n[0] > 0 && n[1] <= n[0] ? { nazev: (i < 0 ? r.replace(/[\d\s/,;–-]+$/, '') : r.slice(0, i)).trim() || 'podmínka', bylo: n[0], zbylo: n[1] } : null;
  }).filter(Boolean);
  /** O kolik procentních bodů se smí úbytek lišit: s celkovým úbytkem hranice klesá (podle What Works Clearinghouse, 2017). */
  function mezUbytku(celkem) {
    const body = [[20, 10], [30, 8], [40, 6], [50, 4]];
    if (celkem <= 20) return 10;
    for (let i = 1; i < body.length; i += 1) if (celkem <= body[i][0]) return body[i - 1][1] + (body[i][1] - body[i - 1][1]) * (celkem - body[i - 1][0]) / 10;
    return 4;
  }

  /** Kdo jsou participanti: { slovo, proc } u nezletilých a klinických skupin, jinak null. Kritéria vyřazení se nečtou. */
  function citlivaSkupina(t) {
    for (const cast of t.split(/[;\n]|\.\s/)) {
      const x = cast.replace(/(?:péč|peč|star|prac|pomáh)\p{L}*(?: se)? (?:o|s|se) (?:\p{L}+ )?(?:pacient|klient|dět|dít|žá[kc])\p{L}*|dospěl\p{L}* dět\p{L}*|dětsk\p{L}* (?:psycho|lékař|sestr|terapeut|oddělen)\p{L}*/giu, ' ')
        .replace(/(?:^|[^\p{L}])(?:vyřa[zď]|vylouč|nezařa[zď]|(?:kromě|mimo|bez)(?!\p{L}))[^,]*/giu, ' ');
      if (!/rodič|matk|matek|mamin|tatín|otc[eiů]|pěstoun|učitel|starší 18|18 let a|nad 18|18\s?\+/i.test(x) && !slovo('zletil|plnolet').test(x)) {
        const dite = najdi(x, slovo('dět(?:i|í|em|mi|ech|sk)|dít|žá[kc]|žákyn|školá[kc]|předškol|adolescent|dospívaj|středoškol(?!sk)|středoškolsk\\p{L}* (?:stud|žá)|gymnazist|nezletil|mladistv|(?:student|studují)\\p{L}* (?:SŠ|středn|gymn)'));
        if (dite) return dite;
        const vek = x.match(/(\d{1,2})\s*(?:–|-|až)\s*\d{1,2}\s*(?:let|rok)|od\s+(\d{1,2})\s*(?:let|roků)|(\d{1,2})\s?let(?:í|ých|ými|ým)/i);
        const n = vek ? Number(vek[1] || vek[2] || vek[3]) : NaN;
        if (n >= 3 && n < 18 && (/věk/i.test(x) || !/prax|vztah|trv|manžel|zkušen|použív|ročník|posledn|po |před /i.test(x))) return vek[0].trim();
      }
      const klinicka = najdi(x, slovo('pacient|klient|hospitaliz|diagnóz|diagnostik'));
      if (klinicka) return klinicka;
    }
    return '';
  }
  function etickaKomise(L, policko, kdo) {
    if (!L.nezaskrtnuto(policko) || jenPrevzata(L) || !L.dosel('etika')) return null;
    const nasel = L.vid(kdo) ? citlivaSkupina(L.t(kdo)) : '', nezletili = L.ma('nezletili');
    if (!nasel && !nezletili) return null;
    return { nadpis: 'Nezletilí nebo klinická skupina bez souhlasu etické komise', kotva: policko,
      videl: `${nasel ? `V poli „${L.popisek(kdo)}“ je „${nasel}“` : 'Ve vzorku jsou nezletilí'} a „potřebuji souhlas etické komise“ zaškrtnuté není.`,
      proc: 'U těchto skupin bývá souhlas etické komise nutný a bez něj sběr nesmí začít, ani ten pilotní.',
      co: 'Ověřte s vedoucími, jestli souhlas etické komise potřebujete a kolik času na něj počítat.',
      coVedouci: 'Jestli souhlas etické komise potřebujete a kolik času na něj počítat, probereme na konzultaci.' };
  }

  /** body: id bodů, které mají být před sběrem hotové; pole: [id, co v něm chybí]. Co v listu není vidět, se vynechá. */
  function predSberem(L, body, pole = []) {
    if (!L.poPlanu()) return null;
    const chybi = [...body.filter(L.nezaskrtnuto).map((x) => ({ x, t: `„${L.popisek(x)}“` })), ...pole.filter(([x]) => L.prazdne(x)).map(([x, t]) => ({ x, t: `pole „${t}“` }))];
    if (!chybi.length) return null;
    return { nadpis: 'Něco z toho, co patří před sběr dat, zatím není hotové', kotva: chybi[0].x,
      videl: `Stav je sběr nebo dál a nezaškrtnuté nebo prázdné zůstává: ${chybi.map((x) => x.t).join(', ')}.`,
      proc: 'Po začátku sběru se tyto věci dohánějí těžko, některé už vůbec.',
      co: 'Co máte vyřešené, zaškrtněte nebo doplňte. Zbytek proberte s vedoucími co nejdřív.',
      coVedouci: 'Co máte vyřešené, zaškrtněte nebo doplňte. Zbytek probereme na konzultaci.' };
  }

  // ---------- smíšený výzkum: druhá část je v jiné verzi listu ----------
  /** Čtení druhé verze, nebo null, když v prohlížeči leží list někoho jiného. Prázdná druhá verze má prazdna = true. */
  function druhaVerze(L) {
    const x = L.v === 'q' ? 'k' : 'q';
    if (CL.jePrazdny(x)) return { prazdna: true };
    const M = cteni(x), a = L.t('h48ld').toLowerCase(), b = M.t('h48ld').toLowerCase();
    return M.ma('smis-je') || (a && a === b) ? M : null;
  }
  function druhaCast(L) {
    if (!L.ma('smis-je') || !L.poPlanu() || !L.t('p8kn5')) return null;
    const M = druhaVerze(L);
    if (!M) return null;
    const kval = L.v === 'q', nazev = kval ? 'kvalitativní' : 'kvantitativní';
    const pole = kval ? [['p8kn5', 'hlavní výzkumná otázka'], ['pf5mf', 'kdo přesně'], ['q2y6p', 'zavedený postup analýzy']] :
      [['p8kn5', 'hlavní výzkumná otázka'], ['uszn2', 'kdo přesně'], ['k8u8u', 'plán analýzy']];
    const chybi = M.prazdna ? [] : pole.filter(([x]) => M.prazdne(x)).map(([, t]) => t);
    if (!M.prazdna && !chybi.length) return null;
    return { nadpis: 'Druhá část zatím není popsaná', kotva: kval ? 'smis-proc' : 'smis-je',
      videl: M.prazdna ? `Práce má i ${nazev} část a ${nazev} verze listu je prázdná.` : `V ${kval ? 'kvalitativní' : 'kvantitativní'} verzi chybí: ${chybi.join(', ')}.`,
      proc: 'Každá část potřebuje vlastní otázku, participanty a analýzu. Když postup jedné z nich chybí, nejde posoudit, jak její výsledky vznikly a co s nimi spojujete.',
      co: `Otevřete ${nazev} verzi a chybějící pole doplňte.${M.prazdna ? ' Pokud ji máte vyplněnou v jiném odkazu, upozornění odložte tlačítkem „Vím o tom“.' : ''}` };
  }

  const SYSTEMATICKE = ['typ-systematický', 'typ-scoping', 'typ-metaanalýza', 'typ-jiny'];
  /** Typ přehledu slovy; u jiného přehledu to, co je napsané v poli „který“. */
  const nazevTypu = (L) => { const x = SYSTEMATICKE.find((y) => L.ma(y)); return x ? (x === 'typ-jiny' && L.t('typ-jiny-ktery')) || L.popisek(x) : ''; };
  /** Hlavní otázky ze Scénáře rozhovoru (data mohou být z cizího odkazu). */
  const hlavniOtazky = (L) => (L.s.s && Array.isArray(L.s.s.o) ? L.s.s.o : []).map((x) => (x && typeof x.q === 'string' ? x.q.trim() : ''));

  // ---------- pravidla ----------
  const PRAVIDLA = {
    q: [
      // --- otázka, design, skupiny
      ['skupiny', 'kontrola', (L) => {
        const kvazi = L.ma('qze4h'), existujici = L.ma('skupiny-existujici'), intervence = L.ma('design-intervence') && L.ma('kontrolni') && !L.ma('skupiny-nahodne', 'mbq2m');
        if (!(kvazi || existujici || intervence) || !L.za('design') || L.t('09muw') || L.t('skupiny-lisi') || L.t('paruji-podle')) return null;
        const plan09 = L.vid('09muw');
        return { nadpis: 'Srovnáváte skupiny, které nevznikly náhodně', kotva: 'skupiny-lisi',
          videl: `${kvazi ? 'Design je kvaziexperiment' : existujici ? 'Srovnáváte existující skupiny' : 'Máte intervenci s kontrolní skupinou a do skupin nezařazujete náhodně'}. ` +
            `${plan09 ? 'Pole „V čem dalším se skupiny nebo měření mohou lišit“ i „kontroluji (podle DAGu)“ jsou prázdná.' : 'Pole „V čem dalším se skupiny nebo měření mohou lišit“ je prázdné.'}`,
          proc: 'Takové skupiny se obvykle liší i v dalších věcech (věk, vzdělání, zkušenost) a rozdíl pak nejde přičíst jen tomu, co zkoumáte.',
          co: 'Napište, v čem dalším se skupiny mohou lišit, a rozhodněte, co z toho změříte a budete kontrolovat.' };
      }],
      ['vliv', 'kontrola', (L) => {
        if (jenValidace(L) || L.s.g || L.ma('5haqu', 'mbq2m', 'qze4h', 'design-intervence') || !L.ma('svusz', 'sqz2i', 'skupiny-existujici', 'data-prevzata') || !L.za('dag')) return null;
        const otazka = L.t('p8kn5'), kauzalni = L.ma('5a460'), slova = VNIMANI.test(otazka) ? '' : najdi(otazka, VLIV);
        if (!kauzalni && !slova) return null;
        const popis = jenPopis(L), typ = popis ? 'popis' : L.ma('ybjni') ? 'souvislost / predikce' : '';
        return { nadpis: L.ma('svusz') ? 'Ptáte se na vliv, design je průřezový' : 'Ptáte se na vliv a náhodné zařazení v práci není', kotva: L.vid('whs83') ? 'whs83' : 'p8kn5',
          videl: kauzalni ? 'Typ otázky je kauzální a DAG v listu není.' : `Hlavní otázka mluví o vlivu („${slova}“)${typ ? `, typ otázky je ale „${typ}“` : ''}.${popis ? '' : ' DAG v listu není.'}`,
          proc: 'Bez náhodného zařazení jde o vlivu mluvit jen za předpokladů: v DAGu nechybí společná příčina, zavádějící proměnné měříte a kontrolujete a vztah nepůsobí opačným směrem.',
          co: popis ? 'Pokud vás opravdu zajímá vliv, označte otázku jako kauzální a nakreslete DAG. Jinak otázku přeformulujte tak, aby se ptala na popis.' :
            'Nakreslete DAG a vyplňte, co podle něj kontrolujete, nebo otázku přeformulujte na souvislost. V diskusi napište, na jakých předpokladech stojí interpretace, že jde o vliv.' };
      }],
      ['pred-po', null, bezKontrolni],

      // --- převzatá data
      ['dokumentace', 'prevzata', (L) => {
        if (!L.ma('data-dokumentace') || !L.za('design')) return null;
        const chybi = [L.prazdne('data-pristup') && 'kdo je poskytne', L.prazdne('data-podoba') && 'v jaké podobě je dostanete'].filter(Boolean);
        if (!chybi.length) return null;
        return { nadpis: 'Není jasné, jak se k údajům z dokumentace dostanete', kotva: L.prazdne('data-pristup') ? 'data-pristup' : 'data-podoba',
          videl: `Data jsou z dokumentace a chybí, ${chybi.join(' a ')}.`,
          proc: 'Dokumentace obsahuje osobní údaje, u pacientů i údaje o zdraví. Kdo je vypíše a jestli budou anonymní, musí být domluvené dřív, než se kdokoli do záznamů podívá.',
          co: 'Domluvte s pracovištěm písemný souhlas, kdo údaje vypíše a že je dostanete bez jmen a dalších znaků, podle kterých by šlo člověka poznat. Ověřte také, jestli potřebujete souhlas etické komise.' };
      }],
      ['prevzata', 'prevzata', (L) => {
        if (!L.ma('data-prevzata') || L.t('data-puvod') || L.ma('bod-prevzata') || !L.za('design')) return null;
        return { nadpis: 'Pracujete s daty, která jste nesbíral/a', kotva: 'data-puvod',
          videl: 'Je zaškrtnuté „převzatá data“ a pole „Kdo, kdy a k čemu data sbíral“ je prázdné.',
          proc: 'Z práce musí být poznat, jak data vznikla, kdo je sbíral a co jste s nimi dělal/a vy.',
          co: 'Doplňte původ dat a do metody napište i podmínky použití a svůj podíl na zpracování.' };
      }],

      // --- experiment a kvaziexperiment
      ['exp-nahoda', null, (L) => {
        if (!L.ma('mbq2m') || L.ma('qze4h', 'skupiny-nahodne', 'exp-uvnitr') || !L.ma('skupiny-existujici', 'exp-mezi', 'exp-smisene')) return null;
        const existujici = L.ma('skupiny-existujici');
        if (!existujici && (nahodneVPoli(L) || !L.po('exp-prirazeni'))) return null;
        return { nadpis: 'Experiment bez náhodného zařazení', kotva: 'skupiny-nahodne',
          videl: `Design je experiment a ${existujici ? 'srovnáváte existující skupiny' : '„do skupin zařazuji náhodně“ zaškrtnuté není'}.`,
          proc: 'Bez náhody se lidé v podmínkách mohou lišit už předem a rozdíl ve výsledku může vzniknout i tím.',
          co: 'Pokud zařazovat náhodně jde, zaškrtněte to a popište jak. Pokud ne, označte design jako kvaziexperiment a změřte závislou proměnnou i před zásahem. ' +
            'Když podmínky nevytváříte vy, například srovnáváte muže a ženy, jde o srovnání skupin.' };
      }],
      ['exp-srovnani', null, (L) => {
        const k = pocetPodminek(L.t('exp-pocet')), zadna = L.ma('exp-srov-zadna');
        if (!zasah(L) || L.ma('pred-po') || !(k === 1 || (zadna && !(k >= 2) && !L.ma('exp-uvnitr', 'exp-smisene') && L.po('exp-smisene')))) return null;
        return { nadpis: 'Chybí podmínka, se kterou srovnáváte', kotva: zadna ? 'exp-srov-zadna' : 'exp-pocet',
          videl: zadna ? 'U srovnávací podmínky je zaškrtnuté „žádná, mám jen jednu skupinu“.' : 'Počet podmínek je 1.',
          proc: 'Z výsledků jedné skupiny nepoznáte, jak by dopadla bez zásahu.',
          co: 'Přidejte podmínku bez zásahu, s jinou činností nebo s běžným postupem. Pokud to nejde, popište výsledky jedné skupiny a o vlivu zásahu pište jen jako o domněnce.' };
      }],
      ['exp-poradi', null, (L) => (!zasah(L) || !L.ma('exp-uvnitr') || !L.ma('exp-poradi-stejne') || L.ma('pred-po') ? null :
        { nadpis: 'Všichni projdou podmínkami ve stejném pořadí', kotva: 'exp-poradi-stejne',
          videl: 'Stejní lidé projdou všemi podmínkami a pořadí je „u všech stejné“.',
          proc: 'Rozdíl mezi podmínkami pak může vzniknout i cvikem nebo únavou a od vlivu podmínky ho nejde oddělit.',
          co: 'Rozdělte participanty tak, aby každé pořadí mělo stejně lidí, nebo pořadí určete náhodně u každé osoby. Pokud téma dovoluje jen jedno pořadí, napište to do limitů.' })],
      ['exp-overeni', null, (L) => (!L.ma('mbq2m') || !L.t('exp-podminky') || L.t('exp-overeni') || !(L.t('k8u8u') || L.poPlanu()) ? null :
        { nadpis: 'Manipulace bez ověření', kotva: 'exp-overeni',
          videl: 'Podmínky jsou popsané a pole „Jak ověřím, že manipulace zafungovala“ je prázdné.',
          proc: 'Když rozdíl mezi podmínkami nevyjde, nepoznáte, jestli efekt chybí, nebo manipulace nezafungovala.',
          co: 'Ověřte manipulaci v pilotní studii, nebo zařaďte ověření do studie tak, aby neovlivnilo závislou proměnnou. Pokud je rozdíl mezi podmínkami vidět přímo (například délka textu), upozornění odložte tlačítkem „Vím o tom“.' })],
      ['exp-zastreni', null, (L) => (!zasah(L) || !L.ma('exp-zastreni') || L.t('exp-debriefing') || !(L.t('k8u8u') || L.poPlanu()) ? null :
        { nadpis: 'Zastíráte účel a chybí vysvětlení po skončení', kotva: 'exp-debriefing',
          videl: 'Je zaškrtnuté, že participantům skutečný účel předem neřeknete, a pole „kdy a jak jim ho vysvětlím“ je prázdné.',
          proc: 'Participanti souhlasili s účastí, aniž znali skutečný účel. Etický kodex APA (standard 8.07) žádá vysvětlit ho co nejdřív, nejlépe hned po skončení účasti, a umožnit participantům, aby svá data nechali vyřadit.',
          co: 'Napište, kdy a jak účel vysvětlíte. U anonymního online sběru dejte vysvětlení před odeslání odpovědí, později už data konkrétního člověka nenajdete.' })],
      ['exp-ubytek', null, (L) => {
        const r = zasah(L) ? radkyPoctu(L.t('exp-pocty')) : [];
        if (r.length < 2) return null;
        const podil = (x) => Math.round(100 * (x.bylo - x.zbylo) / x.bylo), s = [...r].sort((a, b) => podil(b) - podil(a)), a = s[0], b = s[s.length - 1];
        const celkem = 100 * r.reduce((n, x) => n + x.bylo - x.zbylo, 0) / r.reduce((n, x) => n + x.bylo, 0);
        if (podil(a) - podil(b) < Math.round(mezUbytku(celkem)) || Math.abs((a.bylo - a.zbylo) - (b.bylo - b.zbylo)) < 3) return null;      // aspoň 3 lidé: vlastní volba
        return { nadpis: 'Z jedné podmínky odešlo víc lidí než z druhé', kotva: 'exp-pocty',
          videl: `Nedokončilo: ${a.nazev} ${podil(a)} %, ${b.nazev} ${podil(b)} %.`,
          proc: 'Když z podmínek odcházejí různí lidé, skupiny na konci nejsou srovnatelné, i když na začátku byly. Rozdíl ve výsledku pak může vzniknout jen tím, kdo zůstal.',
          co: 'Uveďte počty a důvody odchodu pro každou podmínku a zjistěte, jestli se lidé, kteří odešli, lišili od ostatních. S rozdílem počítejte v interpretaci.' };
      }],

      // --- třídy, školy, týmy
      ['jedna-trida', 'tridy', (L) => (!zasah(L) || !L.ma('exp-celky') || jedineCislo(L.t('exp-celky-n')) !== 1 ? null :
        { nadpis: 'V každé podmínce je jen jedna třída nebo skupina', kotva: 'exp-celky-n',
          videl: 'Zařazujete celé skupiny a v každé podmínce je jedna.',
          proc: 'Vliv zásahu pak nejde oddělit od vlivu té jedné třídy, například jejích vyučujících nebo výkonu na začátku.',
          co: 'Zařaďte do každé podmínky víc tříd, nebo zařazujte jednotlivce uvnitř tříd. Když to nejde, změřte závislou proměnnou i před zásahem a v limitech napište, že rozdíl mohla způsobit třída.' })],
      ['malo-trid', 'tridy', (L) => {
        const n = jedineCislo(L.t('trid-pocet'));
        if (!L.ma('skupinove') || !L.ma('design-intervence', 'qze4h') || !(n >= 1 && n <= 6)) return null;      // mez 6: vlastní volba podle příkladu, který uvádějí Musca et al. (2011)
        return { nadpis: 'Na srovnání podmínek máte málo tříd nebo týmů', kotva: 'trid-pocet',
          videl: `Podmínky srovnáváte na malém počtu tříd, škol nebo týmů (${n}).`,
          proc: 'Když celou podmínku tvoří pár tříd, může rozdíl mezi podmínkami vzniknout i rozdílem mezi třídami nebo vyučujícími.',
          co: 'Získejte víc tříd, nebo rozdělte podmínky uvnitř tříd, pokud to jde. Jinak to napište do limitů a závěr o účinku formulujte opatrně. Když podmínky dostávají jednotliví lidé uvnitř tříd, upozornění odložte tlačítkem „Vím o tom“.' };
      }],
      ['vnoreni', 'tridy', (L) => {
        const celky = zasah(L) && L.ma('exp-celky'), n = jedineCislo(L.t(celky ? 'exp-celky-n' : 'trid-pocet'));
        if (!(celky || L.ma('skupinove')) || n === 1 || !L.t('k8u8u') || VICEUROVNOVY.test(`${L.t('k8u8u')}\n${L.t('09muw')}`)) return null;
        return { nadpis: celky ? 'Zařazujete celé skupiny, plán analýzy počítá s jednotlivci' : 'Analýza nepočítá s tím, že lidé patří do tříd nebo týmů', kotva: 'k8u8u',
          videl: celky ? `Do podmínek zařazujete celé třídy nebo skupiny${n > 1 ? ` (v každé podmínce ${n})` : ''} a v plánu analýzy to není vidět.` :
            'Participanti jsou ze stejných tříd, škol, týmů nebo rodin a plán analýzy s tím nepočítá.',
          proc: 'Lidé z jedné třídy mívají podobnější skóre než lidé z různých tříd. Běžný t-test i regrese předpokládají nezávislé participanty, a proto mohou najít rozdíl nebo souvislost, které neexistují.',
          co: 'Naplánujte víceúrovňový model. Když je tříd málo, srovnejte raději průměry tříd a plán proberte s vedoucími před sběrem. S třídami počítejte i ve výpočtu síly testu a v metodě uveďte, kolik se jich zúčastnilo.',
          coVedouci: 'Naplánujte víceúrovňový model. Když je tříd málo, srovnejte raději průměry tříd. Plán probereme na konzultaci ještě před sběrem. S třídami počítejte i ve výpočtu síly testu a v metodě uveďte, kolik se jich zúčastnilo.' };
      }],

      // --- měření v čase
      ['cas-kod', null, (L) => (!L.vid('cas-kod') || jenPrevzata(L) || L.t('cas-kod') || !L.t('cas-odstupy') || !L.za('cas') ? null :
        { nadpis: 'Není jasné, jak spojíte měření téhož člověka', kotva: 'cas-kod',
          videl: 'Stejné lidi měříte víckrát a pole „jak spojím záznamy téhož člověka (kód)“ je prázdné.',
          proc: 'Bez společného kódu zůstanou dvě sady odpovědí, které k sobě nejde přiřadit, a změnu u jednotlivých lidí nespočítáte.',
          co: 'Vymyslete kód, který si lidé při dalším měření znovu odvodí nebo který jim pošlete, a popište ho v informovaném souhlasu. Když obě měření proběhnou v jednom sezení, upozornění odložte tlačítkem „Vím o tom“.' })],
      ['cas-kod-data', null, (L) => (!jenPrevzata(L) || !L.prazdne('cas-kod-data') || !L.za('cas') ? null :
        { nadpis: 'Není jasné, podle čeho v datech poznáte téhož člověka', kotva: 'cas-kod-data',
          videl: 'Převzatá data mají víc měření a pole „podle čeho v datech poznám záznamy téhož člověka…“ je prázdné.',
          proc: 'Když záznamy téhož člověka nejde spojit, změnu u jednotlivých lidí nespočítáte. Když některé měření chybí, zbývají v analýze jen ti, kdo prošli všemi.',
          co: 'Zeptejte se toho, kdo data poskytuje, jestli je v nich číslo nebo kód účastníka a kolika lidem některé měření chybí.' })],
      ['denik', null, (L) => (!L.ma('cas-denik') || !L.t('k8u8u') || VICEUROVNOVY.test(`${L.t('k8u8u')}\n${L.t('09muw')}`) || PODLE_LIDI.test(L.t('k8u8u')) ? null :
        { nadpis: 'Analýza nepočítá s tím, že jeden člověk má víc záznamů', kotva: 'k8u8u', videl: 'V listu je zaškrtnutý deník nebo víc záznamů za den a v plánu analýzy to není vidět.',
          proc: 'Záznamy jednoho člověka jsou si podobnější než záznamy různých lidí. Běžná regrese nebo korelace bere každý záznam jako dalšího člověka, a může proto najít souvislost, která neexistuje. ' +
            'Také v ní splynou rozdíly mezi lidmi se změnami u téhož člověka.',
          co: 'Naplánujte smíšený (víceúrovňový) model a prediktor v něm rozdělte na průměr každého člověka a odchylku od něj. Když vás zajímají jen rozdíly mezi lidmi, spočítejte každému průměr a pracujte s průměry.' })],
      ['pilot', null, (L) => {
        const slova = L.ma('pilot') ? najdi(L.t('t2hu2'), slovo('sníž|snižuj|zvýš|zvyšuj|zlepš|zmírn|zmírň|zhorš|účinn|účin(?:ek|ku|kem)|vliv|ovlivn|ovlivň|poklesn|vzrost|ved(?:e|ou) ke?(?!\\p{L})|povede ke?(?!\\p{L})')) : '';
        return !slova ? null : { nadpis: 'Pilotní studie má hypotézu o účinku', kotva: 'pilot',
          videl: `Je zaškrtnutá pilotní studie a hypotézy mluví o změně nebo účinku („${slova}“).`,
          proc: 'Pilotní studie má na ověření účinku obvykle málo lidí. Odpovídá na to, jestli jde větší studii provést.',
          co: 'Jako hlavní otázku si dejte proveditelnost: kolik lidí se přihlásí, kolik jich dokončí a kolik dat bude chybět. Změnu skóre popište s 95% CI a závěr o účinku nechte na větší studii.' };
      }],

      // --- validace nástroje
      ['val-reliabilita', null, (L) => {
        const rel = [['val-r-konzistence', 'vnitřní konzistence'], ['val-r-retest', 'opakované měření'], ['val-r-hodnotitele', 'shoda posuzovatelů']].filter(([x]) => L.ma(x)).map(([, t]) => t);
        if (!L.ma('v4rrd') || !rel.length || L.ma('val-d-obsah', 'val-d-procesy', 'val-d-struktura', 'val-d-vztahy', 'val-d-skupiny', 'val-d-kriterium', 'val-d-invariance')) return null;
        return { nadpis: 'Validační studie zatím počítá jen s reliabilitou', kotva: 'val-d-struktura',
          videl: `V řádku Reliabilita je zaškrtnuté: ${rel.join(', ')}. V řádku Důkazy validity není zaškrtnuté nic.`,
          proc: 'Reliabilita říká, jak přesné nebo stálé skóre je. Jestli skóre znamená to, co má, z ní nepoznáte.',
          co: 'Přidejte aspoň jeden důkaz validity, který odpovídá zamýšlenému použití skóre, nebo práci popište jako ověření reliability.' };
      }],
      ['val-konzistence', null, (L) => (!L.ma('v4rrd') || !L.ma('val-r-konzistence') || L.ma('val-d-struktura') || !L.ma('val-d-obsah', 'val-d-procesy', 'val-d-vztahy', 'val-d-skupiny', 'val-d-kriterium', 'val-d-invariance') ? null :
        { nadpis: 'Vnitřní konzistence bez ověřené struktury', kotva: 'val-d-struktura',
          videl: 'Je zaškrtnutá vnitřní konzistence, vnitřní struktura (faktorová analýza) ne.',
          proc: 'α a ω se počítají pro škálu, která měří jednu věc. Vysoká α to sama nedokládá, protože může vyjít i u položek, které měří různé věci.',
          co: 'Ověřte strukturu faktorovou analýzou. Pokud ji u podobné populace doložila dřívější studie, uveďte ji v poli Konstrukt a očekávaná struktura a upozornění odložte tlačítkem „Vím o tom“.' })],
      ['val-preklad', null, (L) => {
        if (!L.ma('v4rrd') || !L.ma('val-preklad') || !L.za('validace')) return null;
        const jenZpetny = L.ma('val-p-zpetny') && !L.ma('val-p-dva', 'val-p-sjednoceni', 'val-p-skupina');
        if (!jenZpetny && (L.ma('val-p-dva', 'val-p-sjednoceni', 'val-p-zpetny', 'val-p-skupina') || L.t('val-p-kdo'))) return null;
        return { nadpis: 'Překlad bez popsaného postupu', kotva: 'val-p-dva',
          videl: jenZpetny ? 'Z postupu překladu je zaškrtnutý jen zpětný překlad.' : 'Ověřujete vlastní překlad nebo adaptaci a řádek Překlad je prázdný.',
          proc: 'Z práce musí být poznat, jak česká verze vznikla. Zpětný překlad v nejužší podobě neposuzuje samotný český text, a ten pak může znít nepřirozeně.',
          co: 'Naplánujte dva nezávislé překlady, jejich sjednocení, zpětný překlad a posouzení odbornou skupinou.' };
      }],
      ['val-svoleni', null, (L) => (!L.ma('v4rrd') || !L.ma('val-preklad', 'val-zkracena') || L.ma('val-svoleni', 'val-licence') || !L.za('validace') ? null :
        { nadpis: 'Úprava nástroje bez svolení', kotva: 'val-svoleni',
          videl: `Ověřujete ${L.ma('val-preklad') ? 'vlastní překlad nebo adaptaci' : 'zkrácenou verzi'} a v řádku Svolení není zaškrtnuté nic.`,
          proc: 'Práva k nástroji mají obvykle ti, kdo ho vytvořili, nebo vydavatelství. Bez jejich souhlasu nemusí jít českou verzi použít ani zveřejnit.',
          co: 'Než začnete překládat nebo krátit, napište držiteli práv. Domluvte se, co smíte změnit, co zveřejnit v příloze a komu bude upravená verze patřit.' })],
      ['val-efa-cfa', null, (L) => (!L.ma('v4rrd') || !L.ma('val-efa') || !L.ma('val-cfa') || L.ma('val-oddelene', 'val-rozdeleni') || !L.po('val-rozdeleni') ? null :
        { nadpis: 'EFA i CFA na stejných datech', kotva: 'val-oddelene',
          videl: 'Je zaškrtnutá EFA i CFA. „CFA na novém vzorku“ ani „soubor předem náhodně rozdělím“ zaškrtnuté není.',
          proc: 'EFA strukturu přizpůsobí i náhodným zvláštnostem vzorku. CFA na stejných lidech ji pak nemůže nezávisle ověřit.',
          co: 'Naplánujte druhý vzorek, nebo dost velký soubor předem náhodně rozdělte. Pokud strukturu znáte z teorie nebo z původní verze, stačí CFA. ' +
            'Pokud chcete EFA použít až ve chvíli, kdy CFA nevyjde, napište to do plánu a její výsledek uveďte jako explorační.' })],
      ['val-udaj', null, (L) => {
        if (!L.ma('v4rrd')) return null;
        const chybi = [
          L.ma('val-r-retest') && L.prazdne('val-odstup') && L.za('validace') && ['val-odstup', 'odstup mezi měřeními u test-retestu', 'Při krátkém odstupu si lidé pamatují odpovědi, při dlouhém se mohla změnit měřená vlastnost.'],
          L.ma('val-d-invariance') && L.prazdne('val-inv-skupiny') && L.za('validace') && ['val-inv-skupiny', 'mezi kterými skupinami nebo měřeními ověříte invarianci',
            'Invariance znamená, že položky fungují stejně v různých skupinách nebo časech. S jednou skupinou a jedním měřením ji ověřit nejde.'],
          L.ma('val-cfa') && L.prazdne('val-kriteria') && L.za('analyza') && ['val-kriteria', 'podle čeho přijmete model CFA', 'Indexy shody se často rozcházejí a po analýze snadno vyberete ten, který vyšel.'],
        ].filter(Boolean);
        return !chybi.length ? null : { nadpis: 'K zaškrtnuté analýze chybí údaj', kotva: chybi[0][0],
          videl: `Zatím není napsané: ${chybi.map((x) => x[1]).join('; ')}.`, proc: chybi.map((x) => x[2]).join(' '), co: 'Doplňte údaj ještě před sběrem dat.' };
      }],
      ['val-kod', null, (L) => (!L.ma('v4rrd') || !L.ma('val-r-retest') || !L.prazdne('val-kod') || !L.za('validace') || jenPrevzata(L) || L.t('analyzovano') ? null :
        { nadpis: 'Není jasné, jak spojíte obě měření téhož člověka', kotva: 'val-kod',
          videl: `Je zaškrtnuté opakované měření (test-retest) a pole „${L.popisek('val-kod')}“ je prázdné.`,
          proc: 'Bez společného kódu nepůjde odpovědi z obou měření k sobě přiřadit a test-retest reliabilitu nespočítáte.',
          co: 'Vymyslete kód, který si lidé při druhém měření znovu odvodí nebo který jim pošlete, a popište ho v informovaném souhlasu.' })],
      ['val-pouziti', null, (L) => (!L.ma('v4rrd') || !L.ma('val-pouziti-jednotlivci') || L.ma('val-d-kriterium', 'val-d-skupiny') || !(L.za('validace') || L.ma('val-d-obsah', 'val-d-struktura', 'val-d-vztahy')) ? null :
        { nadpis: 'Skóre má rozhodovat o jednotlivcích a chybí k tomu důkaz', kotva: 'val-d-kriterium',
          videl: 'Skóre má sloužit k rozhodování o jednotlivcích. Mezi důkazy validity chybí vztah ke kritériu i srovnání známých skupin.',
          proc: 'K takovému použití je potřeba ukázat, jak přesně skóre odliší nebo předpoví to, podle čeho se má rozhodovat. Faktorová analýza ani reliabilita na to neodpoví.',
          co: 'Přidejte srovnání s kritériem nebo se skupinami, u kterých výsledek znáte, nebo zamýšlené použití omezte na výzkum.' })],
      ['val-pocet', 'val-pocet', (L) => {
        if (!L.ma('v4rrd') || !L.ma('val-efa', 'val-cfa', 'val-d-struktura')) return null;
        const an = pocet(L.t('analyzovano')), n = an > 0 ? an : plan(L), p = pocet(L.t('val-polozky')), pul = L.ma('val-efa') && L.ma('val-cfa') && L.ma('val-rozdeleni');
        const cast = pul ? Math.floor(n / 2) : n;
        if (!(n > 0) || !(p > 0) || (cast >= 100 && cast >= 5 * p) || (cast < 100 && cast >= 6 * p)) return null;
        return { nadpis: 'Na faktorovou analýzu je málo lidí', kotva: an > 0 ? 'analyzovano' : '8zhyt',
          videl: `Počet položek je ${p} a ${an > 0 ? 'analyzujete' : 'plánujete'} n = ${n}.${pul ? ` Po rozdělení na dvě poloviny zbude na každou analýzu asi ${cast} lidí.` : ''}`,
          proc: 'COSMIN považuje za přiměřené aspoň 5 lidí na položku při nejméně 100 lidech, nebo aspoň 6 na položku, když je lidí méně než 100. Je to dolní mez. Kolik lidí opravdu potřebujete, záleží na síle faktorových zátěží, počtu položek na faktor a množství chybějících hodnot.',
          co: an > 0 ? 'Napište to do limitů a výsledek faktorové analýzy interpretujte opatrně.' :
            pul ? 'Zvyšte počet. Pokud strukturu znáte z původní verze, soubor nedělte a ověřte ji na všech lidech pomocí CFA.' :
              'Zvyšte počet, například prodlužte sběr nebo ho domluvte společně s dalšími studujícími. Když tolik lidí neseženete, faktorovou analýzu vynechte, strukturu převezměte z dřívější studie a do limitů napište, že jste ji neověřil/a. ' +
              'Pokud máte důvod, proč menší vzorek stačí, napište ho do metody.' };
      }],
      ['val-malo', 'val-pocet', (L) => {
        const an = pocet(L.t('analyzovano')), n = an > 0 ? an : plan(L);
        if (!L.ma('v4rrd') || !L.ma('val-d-vztahy', 'val-d-skupiny', 'val-r-retest') || !(n > 0 && n < 50)) return null;
        return { nadpis: 'Na ověření nástroje je málo lidí', kotva: an > 0 ? 'analyzovano' : '8zhyt', videl: `${an > 0 ? 'Analyzujete' : 'Plánujete'} n = ${n}.`,
          proc: 'COSMIN (2019) považuje pro vztahy k jiným nástrojům i pro opakované měření za přiměřené aspoň 50 lidí a za velmi dobré 100, u srovnání skupin v každé skupině.' +
            (n < 10 ? '' : ` Když u ${n} lidí vyjde korelace 0,50, sahá 95% CI od ${cz(Math.tanh(Math.atanh(0.5) - 1.96 / Math.sqrt(n - 3)))} do ${cz(Math.tanh(Math.atanh(0.5) + 1.96 / Math.sqrt(n - 3)))}.`),
          co: an > 0 ? 'Napište to do limitů a u korelací uvádějte 95% CI.' :
            'Do pole „Kolik lidí potřebuje každá analýza“ napište ke každé analýze počet a jako plánovaný počet použijte ten nejvyšší.' };
      }],

      // --- smíšený výzkum a otevřené odpovědi
      ['otevrene', 'casti', (L) => (!L.ma('otevrene') || L.t('otevrene-postup') || !L.po('otevrene-postup') ? null :
        { nadpis: 'Otevřené odpovědi nemají postup vyhodnocení', kotva: 'otevrene-postup',
          videl: 'Dotazník má otevřené otázky, které budete vyhodnocovat, a pole „Jak vyhodnotím otevřené odpovědi“ je prázdné.',
          proc: 'Bez popsaného postupu z práce nepůjde poznat, jak z odpovědí vznikly kategorie nebo témata.',
          co: 'Napište, podle kterého postupu budete kódovat (autor, rok) a co bude výsledkem, například kategorie a jejich četnosti.' })],
      ['druha-cast', 'casti', (L) => (L.ma('otevrene') ? null : druhaCast(L))],
      ['smis-spojeni', null, (L) => {
        if (!L.ma('smis-je') || L.t('smis-spojeni')) return null;
        const M = L.poPlanu() ? null : druhaVerze(L);
        if (!L.poPlanu() && !(L.za('propojeni') && L.t('p8kn5') && M && !M.prazdna && M.t('p8kn5'))) return null;
        return { nadpis: 'Není určeno, kde se obě části spojí', kotva: 'smis-spojeni',
          videl: 'Práce má kvantitativní i kvalitativní část a pole „Kde a jak výsledky obou částí spojím“ je prázdné.',
          proc: 'Bez propojení vzniknou dvě samostatné studie a z práce nebude poznat, proč jste potřeboval/a obě.',
          co: 'Rozhodněte, jestli výsledky srovnáte v tabulce, nebo jestli první část určí, koho a na co se zeptáte ve druhé. Napište, ve které kapitole to bude.' };
      }],
      ['smis-jini', null, (L) => (!L.ma('smis-kvant-prvni') || !L.ma('smis-lide-jini') ? null :
        { nadpis: 'Druhá část má vysvětlit výsledky lidí, kteří v ní nebudou', kotva: 'smis-lide-jini',
          videl: 'Nejdřív je kvantitativní část a v každé části budou jiní lidé.',
          proc: 'Druhá část má vysvětlit, co vyšlo v první. Nejlépe to jde s lidmi, kterých se ty výsledky týkají.',
          co: 'Vyberte do druhé části participanty z první. V dotazníku si vyžádejte kontakt a souhlas s dalším oslovením. Pokud to nejde, napište to do limitů.' })],
      ['smis-stejni', null, (L) => (!L.ma('smis-kval-prvni') || !L.ma('smis-lide-stejni', 'smis-lide-vybrani') ? null :
        { nadpis: 'Ve druhé části jsou stejní lidé jako v první', kotva: L.ma('smis-lide-stejni') ? 'smis-lide-stejni' : 'smis-lide-vybrani',
          videl: 'Nejdřív je kvalitativní část a ve druhé budou lidé z první.',
          proc: 'Druhá část má ověřit, co vyplynulo z výpovědí. Když odpovídají stejní lidé, nepoznáte, jestli výsledky platí i pro ostatní.',
          co: 'Druhou část sbírejte na jiných lidech ze stejné populace.' })],

      // --- DAG
      ['dag', 'dag', dag],

      ['sim-model', null, (L) => {
        const x = simulace(L), e = efekt(L), r = rozborDagu(L), E = window.DagEditor, pole = L.t('09muw');
        if (!x || !x.n || !e || e.z !== 'sp' || !r || !r.info || !E.vTextu || !pole) return null;
        const { uzly, X, Y } = r.info.rozbor, m = (Array.isArray(L.s.sp.m) ? L.s.sp.m : []).filter((n) => uzly && uzly.includes(n));
        if (!uzly || (!m.some((n) => !E.vTextu(n, pole)) && !uzly.some((n) => !X.includes(n) && !Y.includes(n) && !m.includes(n) && E.vTextu(n, pole, true)))) return null;
        return { nadpis: 'Simulace počítá s jiným modelem než plán analýzy', kotva: '09muw',
          videl: `V simulaci ${m.length ? `kontrolujete ${vycet(m.map(uv))}` : 'nekontrolujete nic'}, v poli „kontroluji (podle DAGu)“ je „${zkrat(pole)}“.`,
          proc: 'Počet participantů ze simulace platí jen pro model, který v ní je.', co: 'Sjednoťte obojí podle toho, co opravdu budete kontrolovat, a simulaci spusťte znovu.' };
      }],

      // --- měření
      ['nastroj-reliabilita', null, (L) => {
        const nastroje = L.s.m && window.Mereni && Mereni.nacti ? Mereni.nacti(L.v) : [];
        const slib = slovo('nemám|dohled|hledám|zatím|nevím|zjist|doplním');
        const bez = nastroje.filter((x) => x.verze.trim() && !/bez úprav|původní/i.test(x.verze) && (!/vlastn/i.test(`${x.nazev} ${x.verze}`) || /překlad|přelož|úprav|uprav/i.test(x.verze)) && x.polozky.trim() !== '1' && !x.rm.trim() && (!x.rel.trim() ? L.za('mereni') : L.poSberu() && slib.test(x.rel)));
        if (!bez.length || L.t('rel-moje')) return null;
        return { nadpis: 'Upravený nebo přeložený nástroj bez reliability', kotva: L.vid('axcqp') ? 'axcqp' : 'rel-moje',
          videl: `V Měřicích nástrojích je vyplněná verze nebo překlad a chybí reliabilita: ${bez.map((x) => x.nazev || x.konstrukt || 'nástroj bez názvu').join(', ')}.`,
          proc: 'U upravené nebo přeložené verze neplatí reliabilita a validita původního nástroje.',
          co: L.poSberu() ? 'Spočítejte reliabilitu na svých datech a uveďte, co jste na nástroji změnil/a.' :
            'Naplánujte, jak reliabilitu na svých datech spočítáte, a napište, co jste na nástroji změnil/a.' };
      }],
      ['reliabilita-nizka', null, (L) => {
        const text = [L.t('rel-moje'), ...(L.s.m && window.Mereni && Mereni.nacti ? Mereni.nacti(L.v).map((x) => x.rm) : [])].join('\n');
        const nizke = [...text.matchAll(/(?:α|ω|alfa|alpha|omega)[^\d\n]{0,12}(0?[.,]\d+)/giu)].filter((m) => desetinne(m[1]) < 0.6 && desetinne(m[1]) > 0.1);      // mez 0,60: vlastní volba
        if (!nizke.length) return null;
        return { nadpis: 'Některá škála má ve vašich datech nízkou reliabilitu', kotva: 'rel-moje', videl: `Mezi reliabilitami z vašich dat je „${nizke[0][0]}“.`,
          proc: 'Nepřesné měření oslabuje souvislosti s ostatními proměnnými a nevýznamný výsledek pak může být jen jeho důsledek.',
          co: 'Zkontrolujte, jestli máte správně překódované obrácené položky. Pokud ano, uveďte hodnotu v práci a počítejte s ní v interpretaci.' };
      }],
      ['uloha', null, (L) => (!L.ma('m-uloha') || !L.ma('ybjni') || L.ma('mbq2m') || !(L.t('skore') || L.poPlanu()) || /retest|split|půlen|reliab|spolehliv|\bICC\b|α|ω|alf[au]|omeg/i.test(`${L.t('skore')} ${L.t('rel-moje')}`) ? null :
        { nadpis: 'Není známo, jak spolehlivě úloha odliší jednotlivé lidi', kotva: 'skore',
          videl: 'Hledáte souvislost, používáte počítačovou úlohu a v poli o skóre chybí její reliabilita.',
          proc: 'Úloha, která v experimentech spolehlivě ukazuje rozdíl mezi podmínkami, může mít pro srovnání jednotlivců nízkou reliabilitu. Korelace s ní pak vychází slabší (Hedge et al., 2018).',
          co: 'Najděte test-retest reliabilitu skóre, které použijete (zvlášť u rozdílových skóre), a po sběru spočítejte split-half na svých datech.' })],

      // --- vzorek
      ['puvod-efektu', null, puvodEfektu],
      ['plan-nestaci', 'pocet', planNestaci],
      ['zachyti-velky', 'pocet', zachytiVelky],
      ['ubytek', 'pocet', ubytek],
      ['dva-vypocty', 'pocet', (L) => {
        const k = kalkulacka(L), x = simulace(L), n = plan(L);
        if (!k || !k.r || k.d.rezim || !x || !x.n || !(n > 0) || L.t('analyzovano')) return null;
        const a = k.r.nTotal, vic = Math.max(a, x.n);
        if (vic - Math.min(a, x.n) < 0.1 * vic || n >= 0.95 * vic) return null;            // rozdíl 10 % a tolerance 5 %: vlastní volba
        return { nadpis: 'Kalkulačka a simulace vyšly každá jinak', kotva: '8zhyt', videl: `Kalkulačka počítá s N = ${a}, simulace s N = ${x.n}. V listu plánujete n = ${n}.`,
          proc: 'Každý výpočet vychází z jiného testu nebo z jiné velikosti efektu. Z listu nejde poznat, který z nich počet zdůvodňuje.',
          co: 'Nechte výpočet, který odpovídá plánu analýzy, a zadání toho druhého v nástroji smažte. V metodě napište, ze kterého počet vychází.' };
      }],
      ['kolik-sezenu', 'pocet', (L) => {
        const k = kalkulacka(L), e = efekt(L);
        if (!L.ma('ray0r') || L.ma('wq4z2', 'presnost') || (k && k.d.rezim && k.r) || (e && e.zachyti) || jenPrevzata(L) || L.t('val-n-analyzy') || !L.dosel('vzorek')) return null;
        if (jenPopis(L) && !zasah(L)) {
          return { nadpis: 'Počet participantů určuje jen to, kolik jich seženete', kotva: 'ray0r', videl: 'V řádku „Proč tolik“ je „kolik seženu“ a chybí, jak přesný odhad s takovým počtem získáte.',
            proc: 'Podíl nebo průměr z malého vzorku má široký 95% CI a o populaci pak říká málo.',
            co: 'Zaškrtněte „přesnost odhadu“ a napište, jak široký 95% CI s tímto počtem čekáte. U podílu kolem 50 % je to se 100 náhodně vybranými lidmi asi ±10 procentních bodů, s 385 lidmi ±5.' };
        }
        return { nadpis: 'Počet participantů určuje jen to, kolik jich seženete', kotva: 'ray0r', videl: 'V řádku „Proč tolik“ je „kolik seženu“ a chybí k tomu výpočet.',
          proc: 'Bez výpočtu nevíte, jestli takový vzorek může očekávaný efekt vůbec zachytit.',
          co: 'V kalkulačce síly testu zvolte „Počet lidí mám daný, jak velký efekt zachytím?“ a do metody napište, jak velký efekt váš vzorek zachytí.' };
      }],
      ['presnost', 'pocet', (L) => (!L.ma('presnost') || !L.prazdne('presnost-kolik') || !L.za('vzorek') ? null :
        { nadpis: 'Není určeno, jak přesný odhad potřebujete', kotva: 'presnost-kolik', videl: 'V řádku „Proč tolik“ je „přesnost odhadu“ a pole „jak přesný odhad potřebuji“ je prázdné.',
          proc: 'Potřebný počet participantů závisí na tom, jak široký 95% CI vám stačí. Bez toho nejde výpočet zkontrolovat ani zopakovat.',
          co: 'Napište šířku 95% CI a u podílu i hodnotu, se kterou počítáte. Pro ±5 procentních bodů při podílu kolem 50 % stačí 385 náhodně vybraných lidí.' })],
      ['sila-efekt', 'pocet', (L) => {
        const k = kalkulacka(L), x = simulace(L);
        if (!L.ma('wq4z2') || L.t('0qzhs') || (k && k.r) || (x && x.celkovy !== null) || !L.za('vzorek')) return null;
        return { nadpis: 'Výpočet síly testu je zaškrtnutý, velikost efektu chybí', kotva: '0qzhs',
          videl: 'Pole „velikost efektu“ je prázdné a v kalkulačce ani v simulaci není výsledek.',
          proc: 'Potřebný počet participantů závisí hlavně na velikosti efektu. Bez ní nejde výpočet zkontrolovat ani zopakovat.',
          co: 'Doplňte velikost efektu, se kterou počítáte, a z čeho vychází.' };
      }],
      ['pocet-duvod', 'pocet', (L) => {
        const k = kalkulacka(L), x = simulace(L);
        if (!L.vid('wq4z2') || L.ma('wq4z2', '675a9', 'ray0r', 'presnost') || L.t('presnost-kolik') || (k && k.r) || (x && x.n) || L.t('zdroj-efektu') || L.t('val-n-analyzy') || jenPrevzata(L) || !L.za('vzorek') || !(L.t('8zhyt') || L.poPlanu())) return null;
        return { nadpis: 'U počtu participantů chybí zdůvodnění', kotva: 'wq4z2',
          videl: `${L.t('8zhyt') ? `Plánovaný počet je „${zkrat(L.t('8zhyt'), 60)}“` : 'Stav je sběr nebo dál'} a v řádku „Proč tolik“ není zaškrtnuté nic.`,
          proc: 'Ze samotného počtu nejde poznat, jestli stačí na to, co chcete zjistit.',
          co: `Označte, z čeho počet vychází. ${jenPopis(L) && !zasah(L) ? 'U popisné otázky rozhoduje, jak přesný odhad potřebujete.' : 'Jestli stačí na očekávaný efekt, zjistíte v kalkulačce síly testu.'}` };
      }],

      // --- výpočet síly testu proti designu experimentu
      ['sila-interakce', 'sila', (L) => {
        const vPlanu = /interakc|moder(ac|át)/i.test(L.t('k8u8u')), k = L.ma('exp-interakce') || vPlanu ? platnaKalkulacka(L) : null;
        if (!k) return null;
        if (!zasah(L)) return !vPlanu || k.d.rezim || !['r', 't2'].includes(k.d.test) ? null : { nadpis: 'V plánu je interakce, výpočet síly testu o jednom vztahu', kotva: '0qzhs',
          videl: `V plánu analýzy je interakce (moderace) a kalkulačka počítá s testem „${(Power.tests.find((x) => x.id === k.d.test) || {}).label || k.d.test}“.`,
          proc: 'Počet lidí spočítaný pro jeden vztah neříká, jestli stačí i na interakci. Na ni jich bývá potřeba víc.',
          co: 'V kalkulačce síly testu vyberte lineární regresi s jedním testovaným prediktorem (součin obou proměnných) a dvěma dalšími. Když tolik lidí neseženete, označte interakci jako průzkumnou.' };
        const opakovane = L.ma('exp-smisene', 'pred-po', 'exp-uvnitr');
        if (opakovane ? k.d.test !== 't1' : !['t2', 'anova'].includes(k.d.test)) return null;
        const test = (Power.tests.find((x) => x.id === k.d.test) || {}).label || k.d.test;
        const coInterakce = 'Pro dvě skupiny měřené před a po vyberte t-test pro dvě nezávislé skupiny a jako d zadejte rozdíl průměrných změn dělený směrodatnou odchylkou změn. ' +
          'Po náhodném zařazení můžete zadat i d z měření po zásahu. Takový počet stačí i pro ANCOVA s počátečním skóre jako kovariátou. U plánu 2 × 2 spočítejte sílu v G*Power. Když je moderátor skóre, vyberte v kalkulačce lineární regresi s jedním testovaným prediktorem (součin obou proměnných) a dvěma dalšími.';
        return { nadpis: 'Hypotéza je o interakci, výpočet síly testu o jednom rozdílu', kotva: '0qzhs',
          videl: `V plánu analýzy je ${vPlanu ? 'test interakce' : 'zaškrtnutá interakce'} a kalkulačka počítá s testem „${test}“.`,
          proc: 'Když se rozdíl mezi podmínkami ukáže jen v jedné skupině a v druhé chybí, je velikost efektu interakce poloviční. Každá skupina v každé podmínce pak potřebuje skoro dvakrát tolik lidí (Perugini et al., 2018).',
          co: `${coInterakce} Pokud takový počet neseženete, proberte s vedoucími jednodušší hypotézu. Jestli jste sílu pro interakci už spočítal/a jinde, upozornění odložte tlačítkem „Vím o tom“.`,
          coVedouci: `${coInterakce} Pokud takový počet neseženete, probereme na konzultaci jednodušší hypotézu.` };
      }],
      ['sila-mediace', 'sila', (L) => {
        const E = window.DagEditor, k = E && E.RE_MEDIACE.test(`${L.t('t2hu2')}\n${L.t('k8u8u')}`) && !L.t('analyzovano') ? platnaKalkulacka(L) : null;
        if (!k || k.d.rezim || !['r', 'f2'].includes(k.d.test)) return null;
        const potreba = Sila.potrebneN(k.d.test, desetinne(k.d.es), { ...k.d, power: '0,90' }), n = plan(L) || k.r.nTotal, jak = `${k.d.test === 'r' ? 'r' : 'f²'} = ${k.d.es}`;
        if (!potreba || n >= 0.95 * potreba) return null;                                   // tolerance 5 %: vlastní volba
        return { nadpis: 'Hypotéza je o mediaci, výpočet síly testu o jednom vztahu', kotva: '0qzhs',
          videl: `V hypotézách nebo v plánu analýzy je mediace, kalkulačka počítá s jedním vztahem (${jak}) a plánujete n = ${n}.`,
          proc: 'Nepřímý efekt je součin dvou vztahů a test musí zachytit oba. Když má každý z nich sílu 0,80, vyjdou oba jen asi v 64 % studií (0,80 × 0,80). Počty lidí pro různě silné vztahy uvádějí Fritz a MacKinnon (2007).',
          co: `Zadejte v kalkulačce slabší z obou vztahů a sílu 0,90. Pro ${jak} vyjde N = ${potreba}. Když tolik lidí neseženete, označte mediaci jako průzkumnou a napište to do limitů.` };
      }],
      ['sila-parova', 'sila', (L) => {
        const k = zasah(L) && L.ma('exp-mezi') && !L.ma('pred-po') ? platnaKalkulacka(L) : null;
        if (!k || k.d.test !== 't1') return null;
        const jinak = !k.d.rezim && Sila.potrebneN ? Sila.potrebneN('d', desetinne(k.d.es), k.d) : null;
        return { nadpis: 'Výpočet síly testu počítá s párovými daty, v podmínkách jsou ale různí lidé', kotva: '0qzhs',
          videl: `Jeden člověk projde jednou podmínkou a v kalkulačce je t-test pro párová data${k.d.rezim ? '' : ` (N = ${k.r.nTotal})`}.`,
          proc: 'Když je v každé podmínce někdo jiný, potřebujete mnohem větší vzorek. Při d = 0,4, síle 80 % a α = 0,05 je to 200 participantů. Když obě podmínky projdou stejní lidé a jejich měření spolu korelují 0,5, stačí 52 (Brysbaert, 2019).',
          co: `V kalkulačce vyberte t-test pro dvě nezávislé skupiny a počet přepočítejte.${jinak ? ` Při stejném d vychází N = ${jinak}.` : ''}` };
      }],
      ['sila-nezavisla', 'sila', (L) => {
        const k = zasah(L) && L.ma('exp-uvnitr') ? platnaKalkulacka(L) : null;
        if (!k || !['t2', 'anova'].includes(k.d.test)) return null;
        return { nadpis: 'Výpočet síly testu počítá s různými lidmi, u vás projdou všichni všemi podmínkami', kotva: '0qzhs',
          videl: `Stejní lidé projdou všemi podmínkami a v kalkulačce je ${k.d.test === 't2' ? 't-test pro dvě nezávislé skupiny' : 'ANOVA pro nezávislé skupiny'}.`,
          proc: 'U opakovaných měření záleží i na tom, jak silně spolu měření souvisejí. Potřebný vzorek bývá menší, než kalkulačka teď ukazuje.',
          co: 'Pro dvě podmínky použijte t-test pro párová data s velikostí efektu dz = d / √(2(1 − r)), kde r je korelace mezi měřeními. ' +
            'Pro tři a víc podmínek počítejte s nejmenším rozdílem mezi dvojicí podmínek, na kterém vám záleží, a se zpřísněnou α.' };
      }],

      // --- plán analýzy
      ['bez-testu', null, (L) => {
        const { hs, chybi } = bezTestu(L.t('t2hu2'), L.t('k8u8u'));
        if (hs.length < 2 || !chybi.length || !L.po('k8u8u')) return null;
        return { nadpis: 'Některá hypotéza nemá v plánu analýzy test', kotva: 'k8u8u', videl: `Hypotézy jsou ${hs.join(', ')}. V plánu analýzy chybí ${chybi.join(', ')}.`,
          proc: 'Na každou hypotézu musíte v práci odpovědět, a to testem, který ověřuje právě ji.',
          co: 'Ke každé hypotéze napište test nebo model a proměnné, které do něj vstupují. Když jeden model ověřuje víc hypotéz, napište u něj, které.' };
      }],
      ['jiny-test', 'testy', (L) => {
        const t = L.t('k8u8u');
        if (!zasah(L) || !t || L.ma('pred-po', '5haqu', 'exp-smisene')) return null;
        const nezavisly = /(nezávisl\S* (skupin|výběr|vzor)|dvouvýběr|mann|welch)/i.test(t), parovy = PAROVY.test(t) || /anov\S* (s|pro) opakovan/i.test(t);
        const uvnitr = L.ma('exp-uvnitr') && nezavisly && !parovy && !/(párov|závisl\S* (výběr|vzor)|opakovan|friedman|smíšen|víceúrov|\bLMM\b)/i.test(t.replace(/nezávisl/gi, ''));
        const mezi = L.ma('exp-mezi') && parovy && !nezavisly && !/(neparov|nepárov|anov\S*(?! (s|pro) opakovan)|kruskal|regres|model|chí|párov\S* (srovn|porovn))/i.test(t);
        if (!uvnitr && !mezi) return null;
        return { nadpis: uvnitr ? 'Test v plánu počítá s různými lidmi v podmínkách' : 'Test v plánu počítá se stejnými lidmi v podmínkách', kotva: 'k8u8u',
          videl: uvnitr ? 'Stejní lidé projdou všemi podmínkami a v plánu analýzy je test pro nezávislé skupiny.' : 'V každé podmínce jsou jiní lidé a v plánu analýzy je párový test.',
          proc: uvnitr ? 'Test pro nezávislé skupiny nepočítá s tím, že k sobě měření jednoho člověka patří. Jeho předpoklad tu neplatí a sílu mívá menší než párový test.' : 'Párový test srovnává dvě měření téhož člověka. Když je v každé podmínce někdo jiný, žádné takové dvojice v datech nejsou.',
          co: uvnitr ? 'Použijte test pro opakovaná měření, například párový t-test, ANOVA s opakovaným měřením nebo smíšený model.' : 'Použijte test pro nezávislé skupiny, například t-test pro nezávislé výběry nebo ANOVA. Pokud jste lidi do dvojic předem spároval/a, upozornění odložte tlačítkem „Vím o tom“.' };
      }],
      ['oddelene-testy', 'testy', (L) => {
        const t = L.t('k8u8u');
        if (!t || L.ma('exp-interakce')) return null;
        const mereni = (L.ma('kontrolni') && L.ma('pred-po', 'design-intervence')) || (zasah(L) && L.ma('pred-po') && L.ma('exp-mezi', 'exp-smisene'));
        const jenUvnitr = mereni && PAROVY.test(t) && !MEZI_SKUPINAMI.test(t), zvlast = zasah(L) && !JEDEN_TEST.test(t) && testyZvlast(t);
        if (!jenUvnitr && !zvlast) return null;
        return { nadpis: jenUvnitr ? 'Změnu testujete jen uvnitř skupin' : 'Rozdíl mezi skupinami odvozujete z oddělených testů', kotva: 'k8u8u',
          videl: jenUvnitr ? 'Skupiny jsou aspoň dvě a v plánu analýzy je párový test. Test, který skupiny srovná mezi sebou, v něm není.' : 'V plánu analýzy je test pro každou skupinu nebo podmínku zvlášť a interakce zaškrtnutá není.',
          proc: 'Když změna vyjde významná v jedné skupině a v druhé ne, ještě z toho neplyne, že se skupiny liší. Obě změny mohou být skoro stejně velké.',
          co: 'Rozdíl ověřte jedním testem, a to interakcí (například čas × skupina). Po náhodném zařazení můžete také srovnat skupiny po zásahu s měřením před zásahem jako kovariátou. Pokud vaše hypotéza skupiny nesrovnává, upozornění odložte tlačítkem „Vím o tom“.' };
      }],
      ['pred-mimo-test', 'testy', (L) => {
        const t = L.t('k8u8u');
        if (!L.ma('pred-po') || !L.ma('kontrolni', 'exp-mezi', 'exp-smisene') || L.ma('exp-uvnitr', 'pilot') || !/t.?test|anov|welch|mann|kruskal|regres|srovn|porovn|rozdíl/i.test(t) ||
          /ancov|kovari|interakc|změn|rozdílov|rozdíl(ech|y|ů)|smíšen|mixed|opakovan|párov|počáteč|před|\bpred?\b|pretest|baseline|čas/i.test(t)) return null;
        return { nadpis: 'Měření před zásahem v žádném testu není', kotva: 'k8u8u', videl: 'Měříte před a po a v plánu analýzy je jen srovnání skupin.',
          proc: 'Počáteční skóre odhad zpřesní a ukáže, jestli se skupiny nelišily už na začátku.',
          co: 'Po náhodném zařazení použijte ANCOVA s počátečním skóre jako kovariátou. U existujících skupin srovnejte změny mezi skupinami.' };
      }],
      ['exp-korekce', 'korekce', (L) => {
        const k = pocetPodminek(L.t('exp-pocet')), t = L.t('k8u8u');
        if (!zasah(L) || !(k >= 3) || !t || L.t('exp-korekce') || KOREKCE.test(t) || (L.ma('exp-dvojice-vybrane') && !L.ma('exp-dvojice-vse'))) return null;
        const jenT = /(^|[\s(„:])t[-– ]?test/im.test(t) && !/(anov|smíšen|regres|model|kruskal|friedman)/i.test(t);
        if (!L.ma('exp-dvojice-vse') && !jenT) return null;
        const m = k * (k - 1) / 2;
        return { nadpis: 'Několik srovnání bez korekce', kotva: 'exp-korekce', videl: `Počet podmínek je ${k}, počet dvojic ${m}. Korekce na počet srovnání v plánu není.`,
          proc: `S každým dalším testem roste pravděpodobnost, že některý vyjde významně jen náhodou. Při ${CL.tvar(m, 'testu', 'testech', 'testech')} s α = 0,05 může být až ${cz(100 * (1 - 0.95 ** m), 0)} %.`,
          co: 'Vyberte předem jen srovnání, která hypotéza potřebuje, nebo použijte korekci (například Bonferroniho nebo Tukeyho). Se zpřísněnou α počítejte i sílu testu.' };
      }],
      ['mnoho-testu', 'korekce', (L) => {
        if (jenValidace(L) || !L.nezaskrtnuto('bod-mnohonasobne') || !L.za('analyza') || KOREKCE.test([L.t('k8u8u'), L.t('pruzkumne'), L.t('exp-korekce')].join('\n'))) return null;
        const vlastni = Formular.rozdelHypotezy(L.t('k8u8u')).filter((x) => x.h && TEST.test(x.x) && !/stejn|tentýž|totéž|viz H/i.test(x.x)).map((x) => x.h), n = vlastni.length;
        if (n < 3) return null;
        return { nadpis: 'Několik testů bez plánu, jak ošetřit mnohonásobné testování', kotva: 'bod-mnohonasobne',
          videl: `Hypotézy s vlastním testem: ${vlastni.join(', ')}. O korekci ani o tom, které jsou hlavní, v plánu analýzy nic není.`,
          proc: `S každým dalším testem roste pravděpodobnost, že některý vyjde významně jen náhodou. U ${n} nezávislých testů s α = 0,05 je to ${cz(100 * (1 - 0.95 ** n), 0)} %.`,
          co: 'Rozhodněte předem, které hypotézy jsou hlavní, a u nich použijte korekci (například Holmovu), nebo napište, proč ji nepoužijete. Ostatní analýzy označte jako průzkumné.' };
      }],
      ['kontrola-model', null, (L) => {
        const kontroluji = L.t('09muw'), t = L.t('k8u8u'), E = window.DagEditor;
        if (!kontroluji || /^(nic|žádn|nebudu|nekontrol|ne$|0$|[-–—]$)/i.test(kontroluji) || !/(korelac|korel|pearson|spearman|t.?test|mann|wilcox|chí|anov)/i.test(t) || !E || !E.vTextu) return null;
        if (/(regres|ancov|model|parciáln|kovari|kontrol|víceúrov|smíšen|mixed|interakc|opakovan|vážen|stratif|cest|\b(SEM|GLM|LMM|HLM|GEE)\b)/i.test(t)) return null;
        if (kontroluji.split(/[,;+\n]/).some((x) => x.trim() && E.vTextu(x, t))) return null;
        return { nadpis: 'Kontrolované proměnné nejsou v žádném testu', kotva: 'k8u8u', videl: `Kontrolovat chcete „${zkrat(kontroluji)}“. ${E.RE_MEDIACE.test(t) ? 'Žádný test v plánu analýzy, ani mediace, je neobsahuje.' : 'V plánu analýzy není model, do kterého by to vstoupilo.'}`,
          proc: 'Korelace, t-test ani jednoduchá ANOVA s dalšími proměnnými nepočítají. Zavádějící proměnná výsledek ovlivní, i když ji máte změřenou.',
          co: 'Použijte model, do kterého kontrolované proměnné přidáte, například vícenásobnou regresi nebo ANCOVA. U mediace je přidejte do obou regresí.' };
      }],

      // --- etika
      ['eticka-komise', null, (L) => etickaKomise(L, 'kvai8', 'uszn2')],
      ['souhlas-rodice', null, (L) => (!L.ma('nezletili') || !L.poPlanu() || !L.prazdne('souhlas-rodice') ? null :
        { nadpis: 'Chybí souhlas zákonných zástupců', kotva: 'souhlas-rodice',
          videl: 'Ve vzorku jsou nezletilí, stav je sběr nebo dál a pole o souhlasu zákonných zástupců a dítěte je prázdné.',
          proc: 'Za nezletilé dává souhlas zákonný zástupce a podle věku i dítě samo.',
          co: 'Doplňte, jak jste souhlas získal/a. Pokud ho nemáte, sběr zastavte a proberte to s vedoucími. Pravidla své fakulty si ověřte.',
          coVedouci: 'Doplňte, jak jste souhlas získal/a. Pokud ho nemáte, sběr zastavte a hned se ozvěte, probereme to na konzultaci.' })],
      ['pred-sberem', null, (L) => predSberem(L, [...(L.t('t2hu2') ? ['ht57u'] : []), ...(L.s.g ? ['tlpr6'] : []), 'bod-val-srozumitelnost', 'wauns', 'suy8u', 'yabxz', '79kj1'],
        [['konec', 'kdy sběr ukončím'], ['vyrazeni-pravidla', 'Koho vyřadím a co udělám s chybějícími a odlehlými hodnotami']])],

      // --- záznam sběru
      ['pocty-sedi', null, (L) => {
        const z = pocet(L.t('zacalo')), vy = pocet(L.t('vyrazeno')), an = pocet(L.t('analyzovano'));
        if (![z, vy, an].every(Number.isFinite) || z - vy === an) return null;
        return { nadpis: 'Počty v záznamu sběru na sebe nenavazují', kotva: 'zacalo', videl: vy > z ? `Začalo ${z}, vyřazeno nebo nedokončilo ale ${vy}.` : `Začalo ${z}, vyřazeno nebo nedokončilo ${vy}, zbývá ${z - vy}. Analyzujete ale ${an}.`,
          proc: 'Kdo práci čte, čísla si sečte a nesoulad vypadá jako chyba v datech.',
          co: vy > z ? 'Zkontrolujte obě čísla. Do počtu lidí, kteří začali, patří i ti, které jste vyřadil/a nebo kteří nedokončili.' :
            'Doplňte, kde se rozdíl ztratil (například chybějící hodnoty v jedné proměnné), a čísla v práci uveďte tak, aby navazovala.' };
      }],
      ['vyrazeni', null, (L) => {
        const z = pocet(L.t('zacalo')), vy = pocet(L.t('vyrazeno'));
        if (!(z > 0) || !(vy / z > 0.2) || vy > z) return null;
        return { nadpis: 'Z analýzy vypadla víc než pětina participantů', kotva: 'vyrazeno', videl: `Vypadlo ${vy} z ${z} (${cz(100 * vy / z, 0)} %).`,
          proc: 'Když se lidé, kteří vypadli, liší od ostatních, analyzovaný vzorek už nemusí odpovídat tomu, koho jste chtěl/a zkoumat.',
          co: 'V práci uveďte, kolik lidí vypadlo v kterém kroku a proč, a srovnejte je s ostatními (věk, pohlaví, skóre, které máte).' };
      }],
      ['nejmensi', 'maly-vzorek', (L) => {
        const nm = pocet(L.t('nejmensi')), an = pocet(L.t('analyzovano')), k = platnaKalkulacka(L);
        if (!(nm > 1) || !k || k.d.rezim || !['t2', 'anova'].includes(k.d.test) || nm >= k.r.n) return null;
        // u dvou nestejných skupin záleží na harmonickém průměru, ne jen na té menší
        const n = k.d.test === 't2' && an > nm ? 2 * nm * (an - nm) / an : nm, sila = Power.power({ ...k.r.q, n }), cil = desetinne(k.d.power);
        if (!(sila < cil - 0.02)) return null;
        return { nadpis: 'V nejmenší skupině je méně lidí, než počítal výpočet síly testu', kotva: 'nejmensi',
          videl: `Nejmenší skupina má n = ${nm}, výpočet počítal s n = ${k.r.n} ${k.r.n2 && k.r.n2 !== k.r.n ? 'v menší skupině' : 'v každé skupině'}.`,
          proc: 'Srovnání s malou skupinou má nízkou sílu a odhad v ní je nepřesný.',
          co: 'V limitech napište, že srovnání s touto skupinou má nízkou sílu. O sloučení skupin rozhodujte jen podle obsahu a dřív, než uvidíte výsledky, a zapište ho do Odchylek od plánu.' };
      }],
      ['maly-vzorek', 'maly-vzorek', (L) => {
        // plánovaný počet v listu je i s rezervou, bez výpočtu se proto srovnává s tím, kolik lidí začalo
        const zacalo = pocet(L.t('zacalo')), p = potrebaPodleVypoctu(L), k = platnaKalkulacka(L), cil = p ? p.n : plan(L), an = !p && zacalo > 0 ? zacalo : pocet(L.t('analyzovano'));
        if (!L.t('analyzovano') || !(an > 0) || !(cil > 0) || an >= cil || (!p && jenPrevzata(L))) return null;
        const zKalkulacky = p && k && !k.d.rezim && p.n === k.r.nTotal && Sila.silaPri, sila = zKalkulacky ? Sila.silaPri(k.d, an) : null, chci = zKalkulacky ? desetinne(k.d.power) : null;
        if (zKalkulacky ? !(sila < chci - 0.02) : an >= 0.95 * cil) return null;            // tolerance 0,02 a 5 %: vlastní volba
        return { nadpis: 'Vzorek je menší, než počítal plán', kotva: p || !(zacalo > 0) ? 'analyzovano' : 'zacalo',
          videl: `${p || !(zacalo > 0) ? 'Analyzujete n =' : 'Začalo'} ${an}, ${p ? `${p.co} s N =` : 'plánovaný počet je'} ${cil}.${zKalkulacky ? ` Při stejném očekávaném efektu má test sílu asi ${cz(sila)} místo ${cz(chci)}.` : ''}`,
          proc: 'Nevýznamný výsledek pak může znamenat jen to, že vzorek nestačil.',
          co: 'Uveďte to v limitech a v interpretaci nevýznamného výsledku. Pokud jste výsledky ještě neviděl/a, můžete ve sběru pokračovat do plánovaného počtu.' };
      }],

      // --- interpretace
      ['nevyznamny', null, (L) => {
        const tvrdi = /(nemá|nemají|nebude mít|není|neexistuje|nejsou|žádn\S*)\s[^,]{0,40}(vliv|vztah|souvislost|rozdíl|efekt|účin)|(vliv|vztah|souvislost|rozdíl|efekt|účinek)\S*\s+(\S+\s+){0,4}(není|neexistuje|nejsou)(?!\p{L})|(^|[^\p{L}])(nesouvis|neovlivň|neovlivn|nepomáh|nefunguj|neúčin|ne(zhorš|zlepš|sniž|sníž|zvyš|zvýš|zmírň|působ|účinku)|(se|si)\s+(\S+\s+){0,5}neliš|neliší\s+se)/iu;
        const opatrne = /(neznamen|nemůž|nelze|nejde|nejd|nevyluč|vylouč|prokáz|neukáz|nebyl\S* (nalezen|zjišt|potvr)|signifikan|významn|naznač|pravděpodobn|(pouze|jen) |nepodař|nepotvr|nenaš|možn|mohl|může|nestač|síl[auy]|\bCI\b|interval|neplyn|opatrn|nevím|nezjist|nevyš|důkaz|menší než|větší než|jestli|zda)/i;
        const veta = vety(L.t('dq02i')).find((x) => tvrdi.test(x));
        if (!veta || opatrne.test(L.t('dq02i'))) return null;
        return { nadpis: 'Nevýznamný výsledek interpretujete jako důkaz, že vztah neexistuje', kotva: 'dq02i', videl: `V poli „Co budu tvrdit, když nevyjde“ je: „${zkrat(veta, 140)}“.`,
          proc: 'Test, který nevyjde, vztah nevyvrací. Mohl chybět dost velký vzorek nebo přesnější měření.',
          co: 'Napište, že se vztah nepodařilo prokázat, a uveďte velikost efektu s 95% CI. Z intervalu je vidět, jak velký efekt ještě vyloučit nejde.' };
      }],
    ],

    k: [
      // --- otázka, reflexivita, design
      ['kvanti-otazka', null, (L) => {
        const t = L.t('p8kn5').replace(/v souvislosti s|souvisejíc\S*/gi, '');
        if (!t || VNIMANI.test(t)) return null;
        const vztah = najdi(t, slovo('vliv|ovlivň|ovlivn|dopad|účin|závisí|závislost\\p{L}* (?:mezi|na tom)|souvis|rozdíl\\p{L}* (?:mezi|v)(?!\\p{L})|liší'));
        const cetnost = L.ma('p0mns') || !L.ma('nwoxw', 'be823', 'v4uo5', '72ao1', 'design-gdi') ? '' : najdi(t, slovo('jak často|nejčastěj|četnost|kolik (?:lidí|osob|student|studují|participant|procent|žáků|dětí)'));
        if (!vztah && !cetnost) return null;
        return { nadpis: 'Otázka zní jako otázka pro kvantitativní výzkum', kotva: 'p8kn5', videl: `V hlavní otázce je „${vztah || cetnost}“.`,
          proc: vztah ? 'Na rozdíl, souvislost nebo vliv odpovídá měření na větším vzorku. Kvalitativní výzkum popisuje, jak lidé něco prožívají a chápou.' :
            'Malý záměrně vybraný vzorek ukáže, jak lidé něco prožívají nebo chápou. Jak je to časté, z něj odhadnout nejde.',
          co: 'Ověřte, jestli se ptáte „Jak“ nebo „Co“. Pokud je slovo v otázce jen náhodou, upozornění odložte tlačítkem „Vím o tom“.' };
      }],
      ['vztah-k-tematu', null, (L) => (!L.poPlanu() || !L.prazdne('0fnn4') ? null :
        { nadpis: 'Chybí váš vztah k tématu', kotva: '0fnn4', videl: 'Stav je sběr nebo dál a pole „Můj vztah k tématu“ je prázdné.',
          proc: 'Váš vztah k tématu ovlivňuje, na co se v rozhovoru ptáte a co v datech vidíte.', co: 'Doplňte ho a v metodě popište, jak mohl ovlivnit sběr a interpretaci dat.' })],
      ['vic-designu', null, (L) => {
        const nazvy = [['nwoxw', 'tematická analýza'], ['be823', 'IPA'], ['design-gdi', 'GDI-QR'], ['v4uo5', 'zakotvená teorie'], ['p0mns', 'obsahová analýza'], ['72ao1', 'narativní analýza'], ['231c2', 'diskurzivní analýza']]
          .filter(([x]) => L.ma(x)).map(([, t]) => t);
        if (nazvy.length < 2 || L.t('0hliw') || !L.za('design')) return null;
        return { nadpis: 'Máte vybráno víc designů najednou', kotva: '0hliw', videl: `Zaškrtnuté designy: ${nazvy.join(', ')}. Pole „proč právě tento“ je prázdné.`,
          proc: 'Každý design má vlastní pravidla pro počet lidí, kódování i podobu výsledků. Bez vysvětlení nejde poznat, kterými se řídíte.',
          co: 'Nechte jeden design. Pokud potřebujete dva, napište do „proč právě tento“, na kterou dílčí otázku který z nich odpovídá.' };
      }],
      ['zdroj-postupu', null, (L) => (!L.ma('nwoxw', 'p0mns', 'be823', 'design-gdi', 'v4uo5', '72ao1', 'ayeim', '231c2', 'pins5') || !L.prazdne('q2y6p') || !L.za('design') ? null :
        { nadpis: 'Chybí zavedený postup analýzy', kotva: 'q2y6p', videl: 'Design je zaškrtnutý, pole „který zavedený postup použiji (zdroj)“ je prázdné.',
          proc: 'Bez popsaného postupu nejde posoudit, jestli jste ho dodržel/a.', co: 'Napište, podle kterého popsaného postupu analyzujete (autor, rok), a v metodě jeho kroky.' })],
      ['podoba-ta', null, (L) => (!L.ma('nwoxw') || L.ma('ta-reflexivni', 'ta-ramec', 'ta-shoda') || !L.poPlanu() ? null :
        { nadpis: 'Chybí podoba tematické analýzy', kotva: 'ta-reflexivni', videl: 'Design je tematická analýza a podoba není vybraná.',
          proc: 'Reflexivní analýza, analýza s kódovacím rámcem a analýza se shodou mezi kodéry mají různá pravidla pro kódy, témata i počet lidí, kteří kódují. Podle vybrané podoby se posuzuje kvalita postupu.',
          co: 'Vyberte podobu, podle které pracujete, a v metodě ji pojmenujte i se zdrojem.' })],
      ['dedukce', null, (L) => (!L.ma('be823', 'v4uo5') || !L.ma('m4jg7') || L.ma('l090f', 'w4fxr') ? null :
        { nadpis: 'Design počítá s kódy z dat, kódy máte deduktivní', kotva: 'm4jg7', videl: `Design je ${L.ma('be823') ? 'IPA' : 'zakotvená teorie'} a zaškrtnuté jsou jen deduktivní kódy.`,
          proc: 'Tyto designy staví na kódech, které vzniknou z výpovědí. Kódy stanovené předem k nim nesedí.', co: 'Změňte postup kódování, nebo design.' })],
      ['druha-cast', null, druhaCast],

      // --- participanti
      ['dvoji-role', null, (L) => {
        if (!L.vid('pf5mf') || !L.nezaskrtnuto('cuiim')) return null;
        const t = vety(`${L.t('pf5mf')}\n${L.t('m95rn')}`).filter((x) => !slovo('nezařa|nezn|vyřa|vylouč|kromě|mimo').test(x)).join('\n').replace(/přes (\S+\s+)?(znám|koleg|kamarád|přátel|spolužá)\S*/gi, '');
        const vztah = najdi(t, slovo('koleg|spolužá|kamarád|přátel(?!sk)|znám(?:í|é|ých|ým|ými|ého)(?!\\p{L})')) || najdi(t, slovo('(?:moj|moje|moji|mojí|mé|mí|mých|mým|mými|své|svých|svým|svými|svoj|vlastní|naš)\\p{L}* (?:\\p{L}+ )?(?:klient|pacient|žá[kc]|student|pracovišt|škol|třídy|tříd|firm|organizac|tým|odděl|rodin)')) || najdi(t, slovo('(?:kde|kter\\p{L}+) (?:pracuji|učím)'));
        if (!vztah) return null;
        return { nadpis: 'Zkoumáte lidi, které znáte nebo se kterými pracujete', kotva: 'cuiim', videl: `V polích o participantech a náboru je „${vztah}“ a bod o dvojí roli zaškrtnutý není.`,
          proc: 'Dvojí role ovlivní, co vám participanti řeknou, a může je dostat do nepříjemné situace.', co: 'Rozmyslete, kdo bude lidi oslovovat a kdo povede rozhovor, a popište to v metodě.' };
      }],
      ['ipa-pocet', null, (L) => {
        const t = L.t('g7yuk'), m = t.match(/(\d+)\s*(?:–|-|až)\s*\d+/), n = m ? Number(m[1]) : pocet(t);
        if (!L.ma('be823') || !(n > 8)) return null;                                        // mez 8: vlastní volba, doporučení pro tyto práce končí na šesti
        return { nadpis: 'IPA s velkým počtem participantů', kotva: 'g7yuk', videl: `Design je IPA a počet participantů je „${zkrat(t, 60)}“.`,
          proc: 'IPA rozebírá každý rozhovor zvlášť a do hloubky. Pro bakalářské a diplomové práce se doporučuje asi 3 až 6 participantů, u většího počtu na podrobný rozbor obvykle nezbude čas.',
          co: 'Zvažte menší počet, nebo jiný design, například tematickou analýzu. Když počet necháte, spočítejte v harmonogramu, kolik času vám zbude na každý rozhovor.' };
      }],
      ['ta-malo', null, (L) => {
        if (!L.ma('nwoxw') || L.ma('be823', 'ayeim') || !L.ma('kf7vl') || L.ma('8zoaq', 'data-otevrene', '0ejoo', 'zm9fq', 'nw0mc')) return null;
        const cisla = (t) => (bezTisicu(t).match(/\d+(?!\d|\s*(?:%|min|h))/g) || []).map(Number), hotovo = L.t('do') || L.poSberu();
        const n = Math.max(...(hotovo && L.t('rozhovoru') ? cisla(L.t('rozhovoru')) : cisla(L.t('g7yuk'))));
        if (!(n > 0 && n < 6)) return null;
        return { nadpis: 'Tematická analýza s malým počtem rozhovorů', kotva: hotovo && L.t('rozhovoru') ? 'rozhovoru' : 'g7yuk', videl: `Design je tematická analýza a rozhovorů je nejvýš ${n}.`,
          proc: 'Tematická analýza hledá, co se opakuje u různých lidí. Pro malé projekty se doporučuje 6 až 10 rozhovorů, pro diplomové práce 10 až 20.',
          co: 'Zvažte další rozhovory, nebo design, který s malým počtem lidí počítá, například IPA. Když počet necháte, uveďte důvod v metodě.' };
      }],
      ['saturace', 'saturace', (L) => {
        const ipa = L.ma('be823'), kde = ['pocet-zduvodneni', 'saturace'].find((x) => vety(L.t(x)).some((y) => /satur|nasycen/i.test(y) && !NEGACE.test(y)));
        if (!(ipa || L.ma('ta-reflexivni')) || !(L.ma('51wvr') || (kde && !L.ma('proc-sila')))) return null;
        return { nadpis: ipa ? 'Saturace se k IPA obvykle nehodí' : 'Saturace se k reflexivní tematické analýze nehodí', kotva: L.ma('51wvr') ? '51wvr' : kde,
          videl: `${ipa ? 'Design je IPA' : 'Vybral/a jste reflexivní tematickou analýzu'} a počet participantů nebo konec sběru zdůvodňujete saturací.`,
          proc: ipa ? 'Saturace znamená, že další rozhovory už nepřinášejí nic nového. IPA se soustředí na podrobný rozbor jednotlivých lidí, proto u ní saturace obvykle cílem není.' :
            'Reflexivní tematická analýza počítá s tím, že témata vytváříte vy a že další pohled na data může vždy přinést něco nového. Bod, od kterého už nic nového nepřijde, v ní proto určit nejde.',
          co: ipa ? 'Zdůvodněte počet tím, jak podrobně každý rozhovor rozeberete a jak podobnou zkušenost participanti mají.' :
            'Zdůvodněte počet informační silou vzorku: jak úzká je otázka, jakou zkušenost participanti mají a jak bohaté rozhovory čekáte.' };
      }],
      ['zakotvena', 'saturace', (L) => (!L.ma('v4uo5') || L.ma('51wvr') || !L.poPlanu() || /satur|nasycen/i.test(`${L.t('saturace')} ${L.t('pocet-zduvodneni')}`) ? null :
        { nadpis: 'Zakotvená teorie bez saturace', kotva: 'saturace', videl: 'Design je zakotvená teorie a saturace v listu není.',
          proc: 'V úplné zakotvené teorii se sběr střídá s analýzou, dokud další data ještě mění kategorie. Práce s předem daným počtem rozhovorů používá zkrácenou podobu.',
          co: 'Popište, jak jste poznal/a, že jsou kategorie propracované. Pokud jste nejdřív sebral/a všechna data a pak je analyzoval/a, napište, že jde o zkrácenou podobu a co to pro závěry znamená.' })],
      ['ukonceni', 'saturace', (L) => (!L.poSberu() || !L.prazdne('saturace') ? null :
        { nadpis: 'Chybí, kdy a proč jste sběr ukončil/a', kotva: 'saturace', videl: 'Stav je analýza nebo psaní a pole „Kdy a proč jsem sběr ukončil/a“ je prázdné.',
          proc: 'Podle důvodu se posuzuje, jestli data na otázku stačí.', co: 'Doplňte datum a důvod, například dosažený plánovaný počet nebo konec náboru.' })],
      ['kolik-sezenu', null, (L) => (!L.ma('ray0r') || L.ma('sro6i', '51wvr', 'proc-sila') || L.t('pocet-zduvodneni') || !L.za('participanti') ? null :
        { nadpis: 'Počet participantů určuje jen to, kolik jich seženete', kotva: 'ray0r', videl: 'V řádku „Proč tolik“ je zaškrtnuté jen „kolik seženu“.',
          proc: 'Z práce musí být poznat, proč počet stačí na zvolený design.', co: 'Zdůvodněte počet zvoleným designem nebo informační silou vzorku a uveďte zdroj.' })],

      // --- sběr
      ['zaznam', null, (L) => {
        if (!L.ma('kf7vl', '8zoaq') || !L.za('sber')) return null;
        const nahravka = L.ma('icx8n', 'tncye'), prepis = L.ma('hyujh');
        if (nahravka && prepis) return null;
        return { nadpis: 'Rozhovory bez nahrávky nebo doslovného přepisu', kotva: nahravka ? 'hyujh' : 'icx8n',
          videl: `Data jsou ${L.ma('kf7vl') ? 'rozhovory' : 'fokusní skupiny'}, ale zaškrtnuté není ${!nahravka && !prepis ? 'audio, video ani doslovný přepis' : !nahravka ? 'audio ani video' : 'doslovný přepis'}.`,
          proc: 'Bez nahrávky a doslovného přepisu nejde přesně citovat ani ukázat cestu k tématům.',
          co: 'Nahrávejte se souhlasem a přepisujte doslovně. Když nahrávat nejde, napište proč a jak výpovědi zaznamenáte.' };
      }],
      ['pozorovani', null, (L) => {
        const chybi = !L.ma('zm9fq') || !L.za('sber') ? [] : [['poz-co', 'co a kde pozorujete'], ['poz-role', 'vaše role'], ['poz-poznamky', 'kdy a jak zapisujete poznámky']].filter(([x]) => L.prazdne(x));
        return !chybi.length ? null : { nadpis: 'Pozorování není v listu popsané celé', kotva: chybi[0][0], videl: `Data jsou i z pozorování a chybí: ${chybi.map(([, t]) => t).join(', ')}.`,
          proc: 'Z práce musí být poznat, co jste mohl/a vidět, jak jste to zaznamenal/a a jak mohla vaše přítomnost ovlivnit, co se dělo.',
          co: 'Doplňte to dřív, než začnete pozorovat. S tím, kdo za místo odpovídá, domluvte i souhlas.' };
      }],
      ['navodny-scenar', null, (L) => {
        // úvodní a závěrečná otázka (vazba 0) smí být uzavřená
        const krajni = (i) => [].concat(L.s.s.o[i].v || []).includes(0);
        const zle = hlavniOtazky(L).map((q, i) => [i + 1, q && Scenar.kontrolaOtazky(q, krajni(i)).length]).filter(([, w]) => w), otazky = zle.length === 1 ? 'otázku' : 'otázky';
        return !zle.length ? null : { nadpis: zle.length === 1 ? 'Otázka scénáře může být návodná, uzavřená nebo dvojitá' : 'Některé otázky scénáře mohou být návodné, uzavřené nebo dvojité',
          kotva: 'kf7vl', videl: `Nástroj Scénář rozhovoru označil ${otazky} č. ${zle.map(([i]) => i).join(', ')}.`,
          proc: 'Taková otázka napoví odpověď nebo ji zúží. Odpovědi pak víc ukazují otázku než to, co participanti prožívají.', co: `Otevřete Scénář rozhovoru a ${otazky} přeformulujte.` };
      }],
      ['dlouhy-scenar', null, (L) => {
        const n = hlavniOtazky(L).filter(Boolean).length, min = pocet(L.t('bqd0f'));
        if (!L.ma('kf7vl') || n <= 17) return null;                                         // mez 17: vlastní volba podle nejdelšího vzorového scénáře ve zdrojích
        return { nadpis: 'Scénář má hodně hlavních otázek', kotva: 'kf7vl', videl: `Hlavních otázek ve scénáři je ${n}${min > 0 ? `, při délce ${min} min vychází na jednu asi ${cz(min / n, 0)} min` : ''}.`,
          proc: 'Dlouhý a podrobný scénář rozhovor svazuje a na doptávání nezbude čas. Na rozhovor obvykle stačí 5 až 10 hlavních otázek.', co: 'Slučte podobné otázky a konkrétnější přesuňte mezi doplňující.' };
      }],
      ['citace', null, (L) => (!L.ma('txt-internet') || !L.ma('cit-bez') ? null :
        { nadpis: 'Doslovné citace z internetu bez souhlasu', kotva: 'cit-bez', videl: 'Pracujete s příspěvky z internetu a chcete je citovat doslova bez souhlasu.',
          proc: 'Větu z příspěvku jde vložit do vyhledávače a najít účet, ze kterého pochází. Vynechané jméno proto člověka neochrání.',
          co: 'Příspěvky převyprávějte nebo popište souhrnně, případně si vyžádejte souhlas. Doslova jde obvykle citovat oficiální weby, novinové články a veřejně činné osoby v jejich roli.' })],

      // --- etika a záznam
      ['eticka-komise', null, (L) => etickaKomise(L, 'iig13', 'pf5mf')],
      ['pred-sberem', null, (L) => predSberem(L, ['pkwwq', 'k5j5c', 'bod-ot-vyzkousene', 'unuap', 'bod-poz-souhlas', 'ueogg'])],
      ['pocty-rozhovoru', null, (L) => {
        const o = pocet(L.t('osloveno')), n = pocet(L.t('odmitli')), r = pocet(L.t('rozhovoru'));
        if (![o, n, r].every(Number.isFinite) || r <= o - n) return null;
        return { nadpis: 'Rozhovorů je víc než lidí, kteří souhlasili', kotva: 'osloveno', videl: `Osloveno: ${o}, odmítlo: ${n}. Souhlasů tedy může být nejvýš ${Math.max(0, o - n)}, rozhovorů je ale ${r}.`,
          proc: 'Kdo práci čte, čísla si porovná a nesoulad vypadá jako chyba.', co: 'Opravte počty. Pokud jste s někým mluvil/a víckrát nebo se lidé hlásili sami, napište to k nim.' };
      }],

      // --- kvalita a interpretace
      ['kvalita-nic', 'kvalita', (L) => (!L.poSberu() || L.ma('0ilyj', 'i0wva', '5pklj', 'd93de', 'gcl9p', 'faiwd', 'nwck8', 'lrasa', 'mpbjh', 'kval-shoda') ? null :
        { nadpis: 'Chybí, jak zajišťujete kvalitu analýzy', kotva: 'nwck8', videl: 'Stav je analýza nebo psaní a v Zajištění kvality není zaškrtnuté nic.',
          proc: 'Bez toho nejde posoudit, jestli závěry stojí na datech, nebo hlavně na vašem očekávání.',
          co: 'Vyberte postupy, které opravdu použijete, a popište je v metodě.' })],
      ['auditni-stopa', 'kvalita', (L) => (!(L.poPlanu() || L.za('kvalita')) || !L.ma('0ilyj', 'i0wva', '5pklj', 'd93de', 'gcl9p', 'faiwd', 'lrasa', 'mpbjh', 'kval-shoda') || L.ma('nwck8', 'pgagq') ? null :
        { nadpis: 'Chybí auditní stopa', kotva: 'nwck8', videl: 'V Zajištění kvality není zaškrtnutá auditní stopa.',
          proc: 'Bez ní z práce nejde poznat, jak jste se od přepisů dostal/a ke kódům a tématům.', co: 'Do přílohy dejte ukázku: úryvek přepisu, jeho kódy a téma, do kterého patří.' })],
      ['tema-otazka', null, (L) => {
        if (L.ma('design-gdi', 'p0mns', 'ta-ramec', 'ta-shoda', '72ao1', '231c2')) return null;      // témata podle okruhů tam patří k postupu, nebo výsledkem témata nejsou
        const tm = L.s.tm, otazky = hlavniOtazky(L).filter(Boolean);
        const temata = [...L.t('pg6lv').split('\n').map((x) => x.trim()), ...(tm && Array.isArray(tm.u) ? tm.u.map((x) => (x && x.t !== 2 && typeof x.n === 'string' ? x.n : '')) : [])].filter(Boolean);
        const kmeny = (t) => [...new Set(t.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 4).map((w) => w.slice(0, 5)))];
        const shody = [];
        for (const tema of temata) {
          const kt = kmeny(tema);
          if (kt.length < 2) continue;
          const o = otazky.find((q) => { const kq = new Set(kmeny(q)); return kt.filter((x) => kq.has(x)).length / kt.length >= 2 / 3; });
          if (o) shody.push(`„${zkrat(tema)}“ a otázka „${zkrat(o)}“`);
        }
        return !shody.length ? null : { nadpis: 'Téma se skoro shoduje s otázkou ze scénáře', kotva: 'pg6lv', videl: `Téma ${shody.slice(0, 3).join('; ')}${shody.length > 3 ? ' …' : '.'}`,
          proc: 'Téma, které opakuje otázku, jen shrnuje odpovědi na ni. Neukáže, co výpovědi spojuje.',
          co: 'Hledejte, co se v odpovědích objevuje napříč otázkami. Pokud je shoda náhodná, upozornění odložte tlačítkem „Vím o tom“.' };
      }],
      ['zobecneni', null, (L) => {
        const veta = vety(L.t('20ioe')).find((x) => slovo('všichni|všech|všem|obecně|cel(?:á|é|ou) populac|v populaci').test(x) && slovo('platí|platit|zobecn|týkají|vypovíd|přenést|přenáš').test(x) && !NEGACE.test(x) && !slovo('jen|pouze|podobn|omez|ztěž|rezerv|problém|problemat|třeba|potřeb|by(?!\\p{L})').test(x));
        return !veta ? null : { nadpis: 'Závěr zobecňujete na lidi, které jste nezkoumal/a', kotva: '20ioe', videl: `V poli „Co smím tvrdit a o kom“ je: „${zkrat(veta, 140)}“.`,
          proc: 'Malý záměrně vybraný vzorek ukáže, jak lidé něco prožívají. Kolika lidí se to týká, z něj poznat nejde.',
          co: 'Napište, u koho jste to zjistil/a, a popište ho tak, aby šlo posoudit, kam se závěry dají přenést.' };
      }],
    ],

    p: [
      ['databaze', 'hledani', (L) => {
        const db = L.ma('db-PsycINFO', 'db-Web of Science', 'db-Scopus', 'db-PubMed') || L.t('db-jina'), gs = L.ma('db-Google Scholar'), prisne = L.ma(...SYSTEMATICKE);
        if (db || !(gs || (L.t('vyraz') && L.za('reserse')))) return null;
        return { nadpis: gs ? 'Hledáte jen v Google Scholar' : 'Chybí databáze', kotva: 'db-PsycINFO',
          videl: gs ? 'Z databází je zaškrtnutý jen Google Scholar.' : 'Klíčová slova jsou vyplněná, databáze ne.',
          proc: gs ? `Google Scholar řadí výsledky podle algoritmu, který není veřejný${prisne ? ', a hledání v něm nejde zopakovat.' : '. Nepoznáte tak, které práce jste minul/a.'}` : 'Bez názvu databáze nejde hledání posoudit ani zopakovat.',
          co: prisne ? 'Přidejte aspoň dvě odborné databáze, které pokrývají vaše téma (například PsycINFO a Web of Science).' : 'Přidejte aspoň jednu odbornou databázi (PsycINFO, Web of Science, Scopus, PubMed).' };
      }],
      ['jedna-databaze', 'hledani', (L) => {
        const db = [...['db-PsycINFO', 'db-Web of Science', 'db-Scopus', 'db-PubMed'].filter((x) => L.ma(x)).map(L.popisek), ...L.t('db-jina').split(/[,;\n]| a /).map((x) => x.trim()).filter(Boolean)];
        if (!L.ma(...SYSTEMATICKE) || db.length !== 1 || !L.za('reserse')) return null;
        return { nadpis: 'Hledáte jen v jedné odborné databázi', kotva: 'db-PsycINFO', videl: `Typ práce je ${nazevTypu(L)} a z odborných databází je v listu jen ${db[0]}.`,
          proc: 'Žádná databáze neobsahuje všechny časopisy, část vhodných studií proto v jediné nenajdete. Nástroj AMSTAR 2, kterým se systematické přehledy hodnotí, chce aspoň dvě (Shea et al., 2017).',
          co: 'Přidejte další odbornou databázi, která pokrývá vaše téma (například PsycINFO nebo Web of Science). Když to nejde, uveďte to v limitech.' };
      }],
      ['protokol', 'postup', (L) => {
        if (!L.ma(...SYSTEMATICKE) || !L.poSberu() || L.ma('protokol-sepsany', 'protokol-registrovany', 'protokol-ne') || L.t('protokol-kde')) return null;
        const chybi = [['vyraz', 'vyhledávací výraz'], ['zarazeni', 'kritéria zařazení'], ['udaje', 'co z každé studie zapíšete']].filter(([x]) => L.prazdne(x)).map(([, t]) => t);
        return !chybi.length ? null : { nadpis: 'Výběr studií běží bez sepsaného protokolu', kotva: 'protokol-sepsany',
          videl: `Stav je výběr a syntéza nebo dál, v řádku Protokol není zaškrtnuté nic a prázdné zůstává: ${chybi.join(', ')}.`,
          proc: 'Bez protokolu nejde poznat, která kritéria platila předem a co jste změnil/a až podle nalezených studií.',
          co: 'Zapište teď kritéria, která používáte, a do Odchylek od protokolu to, co se od začátku změnilo. V práci uveďte, že přehled nebyl registrovaný.' };
      }],
      ['udaje', 'postup', (L) => (!L.ma(...SYSTEMATICKE) || !L.poSberu() || !L.prazdne('udaje') ? null :
        { nadpis: 'Není určeno, co ze studií zapisujete', kotva: 'udaje', videl: 'Stav je výběr a syntéza nebo dál a pole „Co z každé studie zapíšu“ je prázdné.',
          proc: 'Když se rozhodujete až při čtení, zapíšete u prvních a posledních studií různé údaje a nepůjde je srovnat.',
          co: 'Sepište sloupce tabulky podle otázek přehledu a vyzkoušejte je na několika studiích. Potom projděte všechny.' })],
      ['popis-hledani', 'postup', (L) => {
        if (!L.ma(...SYSTEMATICKE) || !L.poSberu()) return null;
        const pocty = ['nalezeno', 'bez-duplicit', 'plne-texty', 'zarazeno'].filter((x) => L.prazdne(x));
        const chybi = [L.prazdne('vyraz') && ['vyraz', 'vyhledávací výraz'], L.prazdne('datum') && ['datum', 'datum posledního hledání'], L.prazdne('zarazeni') && ['zarazeni', 'kritéria zařazení'],
          L.ma(STAV.psani) && pocty.length && [pocty[0], `počty ve výběru studií (${pocty.map((x) => L.popisek(x)).join(', ')})`],
          L.ma('typ-metaanalýza') && !L.ma('ma-r', 'ma-d', 'ma-or') && L.prazdne('ma-jina') && ['ma-r', 'velikost efektu, kterou v metaanalýze spojujete']].filter(Boolean);
        return !chybi.length ? null : { nadpis: 'V popisu přehledu něco chybí', kotva: chybi[0][0], videl: `Stav je výběr a syntéza nebo dál a prázdné zůstává: ${chybi.map((x) => x[1]).join(', ')}.`,
          proc: 'Bez těchto údajů nejde přehled zopakovat ani posoudit, co mohl minout.', co: 'Doplňte je teď, dokud se dají dohledat, a uveďte je v metodě.' };
      }],
      ['vyraz', 'postup', (L) => {
        const db = L.ma('db-PsycINFO', 'db-Web of Science', 'db-Scopus', 'db-PubMed', 'db-Google Scholar');
        if (L.ma(...SYSTEMATICKE) || !L.prazdne('vyraz') || !(L.ma('typ-narativní') || db) || !(L.poSberu() || L.ma(STAV.sber) || L.za('reserse'))) return null;
        return { nadpis: 'Chybí klíčová slova', kotva: 'vyraz', videl: `${L.ma('typ-narativní') ? 'Typ je narativní přehled' : 'Databáze jsou zaškrtnuté'} a pole „Klíčová slova a vyhledávací výraz“ je prázdné.`,
          proc: 'I přehled, který není systematický, má popsat, kde a jak se hledalo. Jinak nejde posoudit, co mohl minout.', co: 'Zapište klíčová slova, databáze a datum hledání.' };
      }],
      ['vybira-sam', null, (L) => {
        if (!L.ma(...SYSTEMATICKE) || !L.ma('vybira-sam') || L.ma('vybira-dva', 'vybira-cast', 'vybira-vedouci')) return null;
        return { nadpis: 'Studie vybírá jen jeden člověk', kotva: 'vybira-sam', videl: `Typ práce je ${nazevTypu(L)} a studie vybíráte jen vy.`,
          proc: 'Jeden člověk snáz studii přehlédne: při třídění abstraktů minul 13 % vhodných studií, dva lidé 3 % (Gartlehner et al., 2020).',
          co: 'Domluvte se s někým, kdo nezávisle projde aspoň část záznamů, a uveďte, u kolika z nich jste rozhodli stejně. Pokud to nejde, napište do metody a limitů, že jste vybíral/a sám/sama.' };
      }],
      ['pocty', null, (L) => {
        const n = Object.fromEntries(['nalezeno', 'jine-zdroje', 'bez-duplicit', 'plne-texty', 'zarazeno'].map((x) => [x, pocet(L.t(x))])), jine = n['jine-zdroje'] || 0;
        // studie z jiných zdrojů mohou přibýt až po odstranění duplicit nebo rovnou jako plné texty
        const rada = ['nalezeno', 'bez-duplicit', 'plne-texty', 'zarazeno'].filter((x) => Number.isFinite(n[x]));
        const zle = rada.findIndex((x, i) => i > 0 && n[x] > n[rada[i - 1]] + (rada[i - 1] === 'plne-texty' ? 0 : jine));
        if (zle < 1) return null;
        const a = rada[zle - 1], b = rada[zle];
        return { nadpis: 'Počty ve výběru studií nenavazují', kotva: b, videl: `V kroku „${L.popisek(b)}“ je ${n[b]}, v kroku „${L.popisek(a)}“ jen ${n[a]}${jine && a !== 'plne-texty' ? ` a z jiných zdrojů ${jine}` : ''}.`,
          proc: 'V každém kroku výběru studií jen ubývá, další číslo proto nemůže být větší než předchozí.', co: 'Zkontrolujte počty a zapište, kolik studií jste v každém kroku vyřadil/a.' };
      }],
      ['kvalita', null, (L) => (!L.ma('typ-systematický', 'typ-metaanalýza') || !L.prazdne('kvalita') || !(L.za('kvalita') || L.poSberu()) ? null :
        { nadpis: 'Systematický přehled bez hodnocení kvality studií', kotva: 'kvalita', videl: 'Typ je systematický přehled nebo metaanalýza a pole „Čím hodnotím kvalitu studií“ je prázdné.',
          proc: 'Bez hodnocení kvality mají slabé a silné studie v interpretaci stejnou váhu.', co: 'Vyberte nástroj nebo kritéria hodnocení kvality a napište, jak s výsledkem naložíte.' })],
      ['malo-studii', null, (L) => {
        const n = pocet(L.t('zarazeno')), ne = slovo('nepouž|neplán|málo studií|nebud|nepoč|nedělá|nezkouším|vynech');
        const plati = (x, re) => vety(L.t(x)).some((y) => re.test(y) && !ne.test(y)) && !/málo studií/i.test(L.t(x));
        const egger = plati('ma-publikacni', /egger|test\S* asymetri/i), moderatory = plati('ma-heterogenita', /moderát|meta-?regres|podskupin/i);
        if (!L.ma('typ-metaanalýza') || !(n > 0 && n < 10) || !L.poSberu() || !(egger || moderatory)) return null;
        return { nadpis: 'Na Eggerův test nebo moderátory je málo studií', kotva: egger ? 'ma-publikacni' : 'ma-heterogenita',
          videl: `Zařazených článků: ${n}. V plánu ${egger && moderatory ? 'je test asymetrie i moderátory' : egger ? 'je test asymetrie' : 'jsou moderátory'}.`,
          proc: 'Test asymetrie trychtýřového grafu se doporučuje až od deseti studií a stejný počet se doporučuje na každý moderátor. S menším počtem test zkreslení nemusí odhalit a náhodný rozdíl může vypadat jako vliv moderátoru.',
          co: 'Popište slovně, které studie mohou chybět a čím se zařazené studie liší. Moderátory můžete navrhnout pro další výzkum.' };
      }],

      // --- návrh vlastního výzkumu
      ['navrh-efekt', null, (L) => {
        const t = L.t('n-kdo'), W = '[a-záčďéěíňóřšťúůýž]*';
        const stredni = t.match(new RegExp(`střední${W}\\s+(velikost${W}\\s+)?(efekt|účin|velikost)${W}|středně\\s+velk${W}\\s+(efekt|účin)${W}|(efekt|účin)${W}\\s+střední${W}|medium effect`, 'i')) || t.match(/\bd\s*=\s*0?[.,]50?(?!\d)|\bf\s*=\s*0?[.,]25(?!\d)/i);
        if (!L.ma('navrh') || !stredni || /metaanalý|meta-analý|\b(19|20)\d\d\b/i.test(t)) return null;
        return { nadpis: 'Velikost vzorku stojí na obecném „středním efektu“', kotva: 'n-kdo', videl: `V poli „Kdo, kolik a proč tolik“ je „${stredni[0].trim()}“ bez zdroje.`,
          proc: 'Střední efekt je obecná orientační hodnota a s vaším tématem nemusí souviset. Pokud je skutečný efekt menší, navržený vzorek ho nejspíš nezachytí.',
          co: 'Vezměte odhad z metaanalýzy nebo z velké podobné studie, případně určete nejmenší efekt, který by ještě měl význam. Odhad z jedné malé studie bývá nadhodnocený. K číslu napište zdroj.' };
      }],
      ['navrh-test', null, (L) => {
        const { hs, chybi } = L.ma('navrh') ? bezTestu(L.t('n-otazky'), L.t('n-analyza')) : { hs: [], chybi: [] };
        return !chybi.length || !L.po('n-analyza') ? null : { nadpis: 'Některá hypotéza návrhu nemá test', kotva: 'n-analyza', videl: `Hypotézy jsou ${hs.join(', ')}. V poli „Jak odpovím na každou otázku nebo hypotézu“ chybí ${chybi.join(', ')}.`,
          proc: 'Bez testu nejde z návrhu poznat, jak by se o hypotéze rozhodlo.', co: 'Ke každé hypotéze napište test a proměnné, které do něj vstupují.' };
      }],
      ['navrh-konec', null, (L) => {
        if (!L.ma('navrh') || !L.t('n-otazky') || !(L.ma(STAV.psani) || (L.t('n-kdo') && L.t('n-analyza') && (L.t('n-vysledky') || L.t('n-uskutecneni') || L.za('navrh'))))) return null;
        const chybi = ['n-vysledky', 'n-uskutecneni'].filter((x) => L.prazdne(x));
        return !chybi.length ? null : { nadpis: 'Návrh výzkumu není dokončený', kotva: chybi[0], videl: `Otázky návrhu jsou vyplněné, prázdné zůstalo: ${chybi.map((x) => `„${L.popisek(x)}“`).join(', ')}.`,
          proc: 'U návrhu bez dat se posuzuje, jestli by odpověděl na otázku, která z přehledu vyplynula, a jestli by se dal provést.',
          co: 'Ke každé hypotéze napište, co budete tvrdit, když ji výsledky podpoří a když ji nepodpoří. Sepište, koho a co byste k výzkumu potřeboval/a.' };
      }],
    ],
  };

  // ---------- výsledek ----------
  const klic = (x) => x.id || (x.kotva || '') + ':' + [...x.nadpis].reduce((a, z) => (a * 33 + z.charCodeAt(0)) >>> 0, 5381).toString(36);
  // Odložená upozornění: { klíč: důvod }. Autor/ka je má v listu (vu), vedoucí svoje jen v prohlížeči (vu:<id listu>).
  const vedouci = () => (CL.mojeIdentita() || {}).r === 'v';
  const mapaDuvodu = (u) => (u && typeof u === 'object' ? u : {});
  const zListu = (v) => mapaDuvodu((CL.stav[v].vu || {}).u);
  const vPameti = {};                               // id listu → { klíč: důvod }: ukázka se neukládá a prohlížeč může mít plné úložiště
  const zProhlizece = (v) => (vedouci() ? mapaDuvodu(vPameti[CL.stav[v].i] || CL.lsJson('vu:' + CL.stav[v].i, {})) : {});
  const odlozena = (v) => ({ ...zListu(v), ...zProhlizece(v) });
  const jeOdlozene = (v, x) => typeof odlozena(v)[klic(x)] === 'string';
  /** Odloží upozornění, bez důvodu ho vrátí. */
  function zapisDuvod(v, x, duvod) {
    const u = { ...(vedouci() ? zProhlizece(v) : zListu(v)) };
    if (duvod) u[klic(x)] = duvod; else delete u[klic(x)];
    if (!vedouci()) { CL.nastavData(v, 'vu', Object.keys(u).length ? { u } : null); return; }
    const { i } = CL.stav[v];
    if (!CL.jeUkazka(v) && CL.lsSet('vu:' + i, JSON.stringify(u))) delete vPameti[i]; else vPameti[i] = u;
    CL.emit('zmena', v, 'vu', 'vu');
  }

  /** Všechna upozornění pro verzi v, v pořadí listu, i odložená. */
  function nalezy(v = CL.aktivni) {
    const L = cteni(v), out = [], skupiny = {};
    for (const [id, skupina, fn] of PRAVIDLA[v] || []) {
      let r = null;
      try { r = fn(L); } catch (e) { console.warn(`Kontrola, pravidlo ${id}:`, e); }
      for (const x of [r].flat().filter(Boolean)) {
        const n = { id, ...x };
        n.kotva = L.id(n.kotva);
        if (!n.kotva || !L.vid(n.kotva)) n.kotva = undefined;                               // nález bez místa v listu se ukáže bez skoku
        if (skupina) {
          n.skupina = skupina;
          // odložené upozornění na DAG místo dalšímu nebere, v ostatních skupinách říkají pravidla totéž
          const ukazane = skupiny[skupina] || 0;
          if (ukazane >= (skupina === 'dag' ? DAG_NEJVYS : 1) && !(skupina === 'dag' && jeOdlozene(v, n))) continue;
          if (!(skupina === 'dag' && jeOdlozene(v, n))) skupiny[skupina] = ukazane + 1;
        }
        out.push(n);
      }
    }
    const kde = poradi[v].map((x) => x.id);
    return out.map((x) => [x, x.kotva ? kde.indexOf(x.kotva) : kde.length]).sort((a, b) => a[1] - b[1]).map(([x]) => x);
  }

  /** Co je v listu ještě prázdné, po oddílech: [{ id, nazev, cislo, pole: [{ id, nazev }], celkem, body, bodyCelkem }]. Skryté, nepovinné a před
      sběrem i to, co se vyplňuje až po něm, se vynechá. Skupina možností se počítá jako jedno pole, samotné zaškrtávátko vůbec. */
  function prazdne(v) {
    const s = CL.stav[v], L = cteni(v), out = [];
    const text = (id) => !!(s.t[id] || '').trim(), bezKonce = (t) => String(t || '').replace(/[\s:=]+$/, '');
    for (const z of Formular.seznamOddilu(v)) {
      const o = D.listy[v].oddily.find((x) => x.id === z.id);
      if (!o || o.id === 'prace' || (o.po && !L.poPlanu())) continue;
      const pole = [];
      let celkem = 0;
      const pocitej = (ano, id, nazev) => { celkem += 1; if (!ano) pole.push({ id, nazev: bezKonce(nazev) }); };
      for (const b of o.bloky) {
        if (!CL.viditelny(v, b) || (b.po && !L.poPlanu())) continue;
        if (b.b === 'pole') { if (!b.volitelne) pocitej(text(b.id), b.id, b.text); }
        else if (b.b === 'dag') pocitej(!!s.g, b.id, 'DAG');
        else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((p) => CL.nepovinny(v, p.id) || pocitej(text(p.id), p.id, p.text)));
        else if (b.b === 'radek') {
          const volby = b.prvky.filter((x) => x.b === 'check');
          if (volby.length > 1 && !b.volitelne) pocitej(volby.some((x) => s.c.has(x.id)), (volby.find((x) => CL.viditelny(v, x)) || volby[0]).id, b.popisek);
          for (const x of b.prvky) if (x.b === 'vstup' && !x.volitelne && CL.viditelny(v, x)) pocitej(text(x.id), x.id, x.text);
        }
      }
      out.push({ id: o.id, nazev: o.nadpis, cislo: z.cislo, pole, celkem, body: z.body, bodyCelkem: z.bodyCelkem });
    }
    return out;
  }
  const soucet = (p, fn) => p.reduce((a, x) => a + fn(x), 0);

  const nazevOddilu = (v, id) => { const e = CL.prvky[v].get(id); const o = e && Formular.seznamOddilu(v).find((x) => x.id === e.oddil); return !o ? '' : naMape() ? (Tabule.nazevKarty(o.id) || o.nazev) : (o.cislo ? `${o.cislo} · ` : '') + o.nazev; };
  /** Na mapě se plán říká plán a karty nemají čísla. */
  const naMape = () => document.documentElement.dataset.rezim === 'mapa';

  /** Tlačítko, které zapíše nadpis upozornění mezi věci k probrání; když už tam je, vede na to pole. */
  function kProbrani(v, text, rodic, vOkne) {
    const uz = () => (CL.stav[v].t[NEJISTY] || '').includes(text), popis = () => (uz() ? 'Je v poli „Kde si nejsem jistý/á“' : 'Probrat s vedoucími');
    const tl = h('button', { type: 'button', class: 'male', text: popis() }, rodic);
    tl.addEventListener('click', () => {
      if (uz()) { skok(v, NEJISTY, vOkne); return; }
      CL.nastavText(v, NEJISTY, [(CL.stav[v].t[NEJISTY] || '').trimEnd(), text].filter(Boolean).join('\n'));
      tl.textContent = popis();
    });
  }
  /** Skok na místo v listu; z okna na úzké obrazovce s nabídkou návratu k seznamu. */
  function skok(v, kam, vOkne) {
    if (vOkne) { Nastroje.zavri(); zpetNaSeznam(); }
    Formular.ukaz(v, kam);
  }

  const klicListu = (v) => `${v}:${CL.stav[v].i}`;
  function vykresli(v, box, vOkne) {
    box.innerHTML = '';
    box.dataset.list = klicListu(v);
    const vse = nalezy(v), n = vse.filter((x) => !jeOdlozene(v, x)), hotove = vse.filter((x) => jeOdlozene(v, x));
    if (CL.jePrazdny(v)) { h('p', { class: 'kontrola-souhrn', tabindex: '-1', text: 'V listu zatím není co kontrolovat.' }, box); return; }
    const p = prazdne(v), celkem = soucet(p, (x) => x.celkem), chybi = soucet(p, (x) => x.pole.length);
    h('p', { class: 'kontrola-souhrn', tabindex: '-1', text: n.length ? CL.tvar(n.length, 'upozornění', 'upozornění', 'upozornění') : 'Kontrola na nic neupozorňuje.' }, box);
    h('p', { class: 'poznamka', text: n.length ? 'Upozornění nemusí znamenat chybu. Rozhodnutí je na vás a na vedoucích.' :
      chybi > celkem / 2 ? `Vyplněná pole: ${celkem - chybi} z ${celkem}. Kontrola porovnává jen to, co v listu je, proto toho zatím moc nevidí.` :
        'Neznamená to, že je plán v pořádku. Kontrola hledá jen časté problémy, ostatní body projděte sami.' }, box);
    for (const x of n) {
      const k = h('section', { class: 'upozorneni' }, box);
      h('h3', { text: x.nadpis }, k);
      const kde = x.kotva && nazevOddilu(v, x.kotva);
      if (kde) h('p', { class: 'kde', text: kde }, k);
      h('p', { text: x.videl }, k);
      h('p', { text: x.proc }, k);
      h('p', { class: 'kontrola-co', text: x.co }, k);
      const tl = h('div', { class: 'kontrola-tlacitka' }, k);
      if (x.kotva && Formular.kotva(v, x.kotva)) h('button', { type: 'button', class: 'male', text: naMape() ? 'Ukázat' : 'Ukázat v listu' }, tl).addEventListener('click', () => skok(v, x.kotva, vOkne));
      if (x.akce) h('button', { type: 'button', class: 'male', text: x.akce.text }, tl).addEventListener('click', () => { if (vOkne) Nastroje.zavri(); x.akce.fn(v); });
      if (vedouci()) {                              // vedoucí: z upozornění komentář u místa, kterého se týká
        const b = h('button', { type: 'button', class: 'male', text: 'Přidat jako komentář' }, tl);
        b.addEventListener('click', () => { if (vOkne) Nastroje.zavri(); Komentare.novy(v, x.kotva || '*', `${x.nadpis}. ${x.videl} ${x.coVedouci || x.co}`, { text: 'Zpět ke kontrole listu', fn: () => spust(v) }); });
      } else if (CL.prvky[v].has(NEJISTY)) kProbrani(v, x.nadpis, tl, vOkne);
      h('button', { type: 'button', class: 'male', text: 'Vím o tom' }, tl).addEventListener('click', () => vimOTom(v, x, k, box, vOkne));
    }
    odlozene(v, hotove, box, vOkne);
    prehledPrazdnych(v, p, box, vOkne);
  }

  /** Sbalený přehled toho, co ještě není vyplněné: podle oddílů, se skokem na každé prázdné pole. Nic nehodnotí. */
  function prehledPrazdnych(v, p, box, vOkne) {
    const s = p.filter((x) => x.pole.length || (!naMape() && x.body < x.bodyCelkem));
    if (!s.length) return;
    const pole = soucet(s, (x) => x.pole.length), body = soucet(s, (x) => x.bodyCelkem - x.body);
    const casti = [pole && CL.tvar(pole, 'pole', 'pole', 'polí'), body && !naMape() && CL.tvar(body, 'bod', 'body', 'bodů')].filter(Boolean).join(', ');
    const d = h('details', { class: 'co-je-prazdne' }, box);
    h('summary', { text: `Co je ještě prázdné (${casti})` }, d);
    for (const o of s) {
      const r = h('div', { class: 'prazdny-oddil' }, d);
      const hl = h('p', { class: 'prazdny-hlava' }, r);
      h('button', { type: 'button', class: 'prazdny-skok nazev', text: naMape() ? Tabule.nazevKarty(o.id) || o.nazev : `${o.cislo ? `${o.cislo} · ` : ''}${o.nazev}` }, hl).addEventListener('click', () => skok(v, `o-${o.id}`, vOkne));
      if (o.body < o.bodyCelkem && !naMape()) h('span', { class: 'prazdny-body', text: `promyšlené body: ${o.body} z ${o.bodyCelkem}` }, hl);
      if (!o.pole.length) continue;
      const ul = h('ul', {}, r);
      for (const x of o.pole) h('button', { type: 'button', class: 'prazdny-skok', text: x.nazev.charAt(0).toUpperCase() + x.nazev.slice(1) }, h('li', {}, ul)).addEventListener('click', () => skok(v, x.id, vOkne));
    }
  }

  /** Upozornění, o kterém člověk ví: odloží ho s důvodem. Důvod autora/autorky uvidí i vedoucí, opačně ne. */
  function vimOTom(v, x, el, box, vOkne) {
    const tl = el.querySelector('.kontrola-tlacitka');
    tl.hidden = true;
    const f = h('form', { class: 'vim-o-tom' }, el);
    const id = 'vim-' + CL.noveId(4);
    h('label', { for: id, text: vedouci() ? 'Poznámka pro vás (autor/ka listu ji neuvidí)' : 'Proč to nevadí nebo jak s tím počítám' }, f);
    const inp = h('input', { type: 'text', id, maxlength: '300' }, f);
    const a = h('div', { class: 'kontrola-tlacitka' }, f);
    h('button', { type: 'submit', class: 'hlavni male', text: 'Odložit upozornění' }, a);
    h('button', { type: 'button', class: 'male', text: 'Zrušit' }, a).addEventListener('click', () => { f.remove(); tl.hidden = false; tl.querySelector('button').focus(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!inp.value.trim()) { inp.focus(); return; }
      zapisDuvod(v, x, inp.value.trim());
      vykresli(v, box, vOkne);
      box.querySelector('.kontrola-souhrn').focus({ preventScroll: true });
    });
    inp.focus();
  }
  function odlozene(v, hotove, box, vOkne) {
    if (!hotove.length) return;
    const d = h('details', { class: 'odlozene' }, box);
    h('summary', { text: `Odložená upozornění (${hotove.length})` }, d);
    for (const x of hotove) {
      const k = h('div', { class: 'odlozene-radek' }, d);
      h('b', { text: x.nadpis }, k);
      const cizi = vedouci() && zProhlizece(v)[klic(x)] === undefined;                       // vedoucí nevrací, co odložil/a autor/ka
      h('p', { text: (cizi ? 'Odložil/a autor/ka listu: ' : '') + odlozena(v)[klic(x)] }, k);
      if (!cizi) h('button', { type: 'button', class: 'male', text: 'Vrátit mezi upozornění' }, k).addEventListener('click', () => {
        zapisDuvod(v, x, '');
        vykresli(v, box, vOkne);
        box.querySelector('.kontrola-souhrn').focus({ preventScroll: true });
      });
    }
  }

  /** Na úzké obrazovce: po skoku na místo nabídne návrat k ostatním upozorněním. */
  function zpetNaSeznam() { setTimeout(() => CL.zprava('Upozornění kontroly', false, { text: 'Zpět na seznam', fn: () => spust() }), 50); }

  function spust(v = CL.aktivni) {
    if (Komentare.siroky) {
      const p = document.getElementById('panel-kontrola');
      p.innerHTML = '';
      vykresli(v, h('div', { class: 'kontrola-panel', tabindex: '-1' }, p), false);
      Komentare.ukazPanel('kontrola');
      p.firstChild.focus({ preventScroll: true });
      return;
    }
    const box = h('div', { class: 'kontrola' });
    vykresli(v, box, true);
    Nastroje.otevri(naMape() ? 'Kontrola plánu' : 'Kontrola listu', box);
  }

  let casovac = null, nacteno = false;              // nacteno: list se vyměnil nebo se vrátil krok, panel už neplatí
  /** Počet upozornění v rejstříku a otevřený panel se obnovují po změně listu. */
  function obnov() {
    clearTimeout(casovac);
    casovac = setTimeout(() => {
      const jinyStav = nacteno;
      nacteno = false;
      const v = CL.aktivni, n = CL.jePrazdny(v) ? 0 : nalezy(v).filter((x) => !jeOdlozene(v, x)).length;
      for (const id of ['pocet-kontroly', 'okraj-pocet-ko']) { const el = document.getElementById(id); if (el) el.textContent = n ? String(n) : ''; }
      const p = document.querySelector('#panel-kontrola:not([hidden]) .kontrola-panel'), uvnitr = !!p && p.contains(document.activeElement);
      if (!p || (uvnitr && !jinyStav && p.dataset.list === klicListu(v))) return;           // kdo je v panelu, tomu se po změně listu nepřekreslí
      const y = p.scrollTop, otevrene = ['.odlozene', '.co-je-prazdne'].filter((x) => p.querySelector(`${x}[open]`));
      vykresli(v, p, false);
      for (const x of otevrene) { const d = p.querySelector(x); if (d) d.open = true; }
      p.scrollTop = y;
      if (uvnitr) p.querySelector('.kontrola-souhrn').focus({ preventScroll: true });
    }, 600);
  }

  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Kolik lidí potřebuje srovnání dvou podmínek (kontrola listu).', 'Brysbaert, M. (2019). How many participants do we have to include in properly powered experiments? ' +
      'A tutorial of power analysis with reference tables. Journal of Cognition, 2(1), Article 16.', 'https://doi.org/10.5334/joc.72'],
    ['Síla testu pro interakci (kontrola listu).', 'Perugini, M., Gallucci, M., & Costantini, G. (2018). A practical primer to power analysis for simple experimental designs. ' +
      'International Review of Social Psychology, 31(1), Article 20.', 'https://doi.org/10.5334/irsp.181'],
    ['Počet lidí pro mediaci (kontrola listu).', 'Fritz, M. S., & MacKinnon, D. P. (2007). Required sample size to detect the mediated effect. ' +
      'Psychological Science, 18(3), 233–239.', 'https://doi.org/10.1111/j.1467-9280.2007.01882.x'],
    ['Reliabilita počítačových úloh při hledání souvislostí (kontrola listu).', 'Hedge, C., Powell, G., & Sumner, P. (2018). The reliability paradox: Why robust cognitive tasks ' +
      'do not produce reliable individual differences. Behavior Research Methods, 50(3), 1166–1186.', 'https://doi.org/10.3758/s13428-017-0935-1'],
    ['Počet lidí pro ověření nástroje (kontrola listu).', 'Mokkink, L. B., Prinsen, C. A. C., Patrick, D. L., Alonso, J., Bouter, L. M., de Vet, H. C. W., & Terwee, C. B. (2019). ' +
      'COSMIN Study Design checklist for patient-reported outcome measurement instruments (Version July 2019). COSMIN.', ''],
    ['Kolik studií mine jeden člověk při výběru (kontrola listu).', 'Gartlehner, G., Affengruber, L., Titscher, V., Noel-Storr, A., Dooley, G., Ballarini, N., & König, F. (2020). ' +
      'Single-reviewer abstract screening missed 13 percent of relevant studies: A crowd-based, randomized controlled trial. Journal of Clinical Epidemiology, 121, 20–28.', 'https://doi.org/10.1016/j.jclinepi.2020.01.005'],
    ['Kolik databází prohledat u systematického přehledu (kontrola listu).', 'Shea, B. J., Reeves, B. C., Wells, G., Thuku, M., Hamel, C., Moran, J., Moher, D., Tugwell, P., Welch, V., Kristjansson, E., & Henry, D. A. (2017). ' +
      'AMSTAR 2: A critical appraisal tool for systematic reviews that include randomised or non-randomised studies of healthcare interventions, or both. BMJ, 358, Article j4008.', 'https://doi.org/10.1136/bmj.j4008']);

  CL.modul({
    init() {
      CL.on('nacteno', () => { nacteno = true; });
      for (const u of ['dag-analyza', 'zmena', 'nacteno', 'verze']) CL.on(u, obnov);
    },
  });

  return { spust, nalezy, klic, odlozena, prazdne, pocet, planZTextu, bezTestu, PRAVIDLA };
})();
