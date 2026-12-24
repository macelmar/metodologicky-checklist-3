/* Výběr testu: pár otázek k hypotéze a k datům vede k jednomu testu nebo modelu. K němu předpoklady a co dělat, když neplatí,
   velikost efektu s 95% CI, místo v jamovi (názvy z jamovi 28.13, modul jmv, česky i anglicky), příkaz v R, totéž jako lineární
   model a typ testu v kalkulačce síly. Co je mimo běžné testy, posílá k vedoucím.

   Stav: CL.stav[v].vt = { h: [{ k: 'H1', o, y, x, g, m, p }] }, prázdné klíče se neukládají
     o  na co se hypotéza ptá: r rozdíl skupin, s souvislost, p predikce s kontrolou, c změna v čase, i interakce, m mediace,
        h shoda s hodnotou, k rozložení kategorií, f faktorová struktura, x něco jiného
     y  závislá proměnná: k skóre, o ordinální, d dvě možnosti, n kategorie, p počty (u „f“ počet stupňů odpovědi: k 5 a víc, o 2 až 4)
     x  druhý údaj podle typu otázky (počet skupin, druhá proměnná, počet měření…), g skupiny u změny v čase
     m  uspořádání dat: n nezávislé, o opakované, s lidé ze společných tříd, týmů nebo od stejných terapeutů
     p  proměnné v testu (text studenta)
   Pro zapis.js: VyberTestu.uzel(v, 'H1') → vybraný test nebo null. */
'use strict';
window.VyberTestu = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const klid = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- otázky ----------
  const ZAVISLA = [['k', 'skóre nebo měřená veličina', 'součet nebo průměr položek, počet správných odpovědí v testu, reakční čas'], ['o', 'pořadí nebo jedna položka na škále', 'například souhlas 1–5'],
    ['d', 'dvě možnosti', 'například ano / ne'], ['n', 'víc kategorií bez pořadí', 'například typ školy'], ['p', 'počet událostí', 'kolikrát se něco stalo za určitou dobu, například počet hádek za týden']];
  const JEDNOU = [['n', 'jednou'], ['o', 'víckrát', 'deník, opakovaná měření, víc pokusů'], ['s', 'jednou, ale lidé patří do společných celků', 'třídy, týmy, klienti stejných terapeutů']];
  const O_CO = ['o', 'Na co se hypotéza ptá', [['r', 'rozdíl mezi skupinami nebo podmínkami'], ['s', 'souvislost dvou proměnných'],
    ['p', 'vliv nebo predikce s kontrolou dalších proměnných'], ['c', 'změna v čase'], ['i', 'interakce, moderace', 'liší se vztah podle třetí proměnné?'],
    ['m', 'mediace', 'jde vliv přes další proměnnou?'], ['h', 'shoda s určitou hodnotou'], ['k', 'rozložení kategorií'], ['f', 'faktorová struktura dotazníku'], ['x', 'něco jiného']]];
  const Y = ['y', 'Jaká je závislá proměnná', ZAVISLA];
  const KOLIKRAT = ['m', 'Kolikrát je jeden člověk v datech', JEDNOU];

  /** Otázky v pořadí, jak se ptají, podle dosavadních odpovědí: [klíč, text, [[hodnota, popis, nápověda]]]. */
  function otazky(a) {
    const dal = {
      r: () => [Y, ['x', 'Kolik skupin nebo podmínek srovnáváte', [['2', 'dvě'], ['3', 'tři a víc'], ['f', 'víc faktorů najednou', 'například 2 × 2']]],
        ['m', 'Kdo ve skupinách nebo podmínkách je', [['n', 'v každé jiní lidé'], ['o', a.x === 'f' ? 'aspoň u jednoho faktoru titíž lidé' : 've všech titíž lidé nebo spárované dvojice'],
          ['s', 'v každé jiní, ale patří do společných celků', 'třídy, týmy, klienti stejných terapeutů']]]],
      s: () => [['y', 'Jaká je první proměnná', ZAVISLA], ['x', 'Jaká je druhá proměnná', ZAVISLA], KOLIKRAT],
      p: () => [Y, ['x', 'Co hypotéza testuje', [['1', 'jeden prediktor'], ['v', 'víc prediktorů společně', 'přidají něco navíc k ostatním?']]], KOLIKRAT],
      c: () => [Y, ['x', 'Kolikrát měříte', [['2', 'dvakrát'], ['3', 'třikrát a víckrát']]],
        ['g', 'Srovnáváte změnu mezi skupinami', [['0', 'ne, mám jednu skupinu'], ['r', 'ano, do skupin zařazuji náhodně'], ['e', 'ano, skupiny už existují']]],
        ['m', 'Pracujete s celými třídami, týmy nebo klienty stejných terapeutů', [['n', 'ne'], ['s', 'ano']]]],
      i: () => [Y, ['x', 'Jaké jsou obě proměnné, jejichž kombinace vás zajímá', [['g', 'obě jsou skupiny nebo podmínky'], ['s', 'aspoň jedna je skóre nebo měřená veličina']]], KOLIKRAT],
      m: () => [Y, KOLIKRAT],
      h: () => [['y', 'Co s hodnotou srovnáváte', [['k', 'průměr skóre', 'například s normou nebo středem škály'], ['o', 'ordinální odpovědi'], ['d', 'podíl odpovědí „ano“'], ['n', 'podíly tří a víc kategorií']]]],
      k: () => [['x', 'Co srovnáváte', [['1', 'jednu proměnnou s očekávaným rozložením'], ['2', 'dvě proměnné mezi sebou']]],
        ['y', a.x === '2' ? 'Kolik kategorií mají proměnné' : 'Kolik má kategorií', [['d', a.x === '2' ? 'každá má dvě kategorie' : 'dvě'], ['n', a.x === '2' ? 'aspoň jedna má tři kategorie nebo víc' : 'tři a víc']]],
        ...(a.x === '2' ? [['m', 'Kolikrát je jeden člověk v datech', [['n', 'jednou'], ['o', 'dvakrát', 'stejná otázka před a po'], JEDNOU[2]]]] : [])],
      f: () => [['x', 'Co o struktuře víte', [['c', 'znám ji a chci ji ověřit'], ['e', 'teprve ji hledám'], ['i', 'znám ji a srovnávám ji mezi skupinami'], ['l', 'znám ji a srovnávám ji mezi opakovanými měřeními']]],
        ...(a.x === 'l' ? [] : [['y', 'Kolik stupňů mají odpovědi na položky', [['k', '5 a víc'], ['o', '2 až 4']]]])],
      x: () => [['x', 'Co je tomu nejblíž', [['a', 'za jak dlouho něco nastane', 'například odchod z léčby'], ['t', 'dlouhá řada měření v čase', 'časová řada, případová studie jednoho člověka'],
        ['s', 'model s latentními proměnnými (SEM)'], ['p', 'shoda posuzovatelů'], ['r', 'test-retest reliabilita', 'stejní lidé vyplní nástroj dvakrát'],
        ['w', 'vnitřní konzistence škály'], ['j', 'nic z toho']]]],
    }[a.o];
    return [O_CO, ...(dal ? dal() : [])];
  }

  /** Nechá jen odpovědi, které na otázky pasují; vrátí { a, hotovo }. */
  function projdi(z) {
    const a = {};
    for (;;) {
      const q = otazky(a).find(([k]) => !(k in a));
      if (!q) return { a, hotovo: true };
      if (!q[2].some(([hodnota]) => hodnota === z[q[0]])) return { a, hotovo: false };
      a[q[0]] = z[q[0]];
    }
  }

  /** Klíč první otázky bez odpovědi, nebo undefined. */
  const dalsiOtazka = (z) => { const { a } = projdi(z); return (otazky(a).find(([k]) => !(k in a)) || [])[0]; };

  // ---------- testy a modely ----------
  const JEDNOU_V_DATECH = 'Každý člověk je v datech jednou a odpovědi lidí na sobě nezávisejí.';
  const BEZ_KALKULACKY = 'Kalkulačka na stránce tento model nepočítá.';
  const PORADOVY = 'Pořadové testy bývají o něco slabší, proto přidejte rezervu.';
  const GAMLJ = 'Modul GAMLj3 se do jamovi přidává přes Moduly › knihovna jamovi (jamovi library).';
  const REZIDUA = 'Rezidua mají zhruba normální rozložení a podobný rozptyl po celé délce a žádná odlehlá hodnota výsledek neurčuje.';
  const T_NEZ = ['T-Testy › T-test pro nezávislé výběry', 'T-Tests › Independent Samples T-Test'];
  const T_PAR = ['T-Testy › T-test párových vzorků', 'T-Tests › Paired Samples T-Test'];
  const T_JED = ['T-Testy › T-test jednoho vzorku', 'T-Tests › One Sample T-Test'];
  const LINREG = ['Regrese › Lineární regrese', 'Regression › Linear Regression'];
  const RMANOVA = ['ANOVA › ANOVA s opakovanými měřeními', 'ANOVA › Repeated Measures ANOVA'];
  const KONTING = ['Frekvence › Kontingenční tabulky › Nezávislé výběry', 'Frequencies › Contingency Tables › Independent Samples'];
  const MIXED = ['Linear Models › GAMLj3 › Linear Mixed Model'];
  const GMIXED = ['Linear Models › GAMLj3 › Generalized Mixed Model'];
  const GZLM = ['Linear Models › GAMLj3 › Generalized Linear Model'];

  // ---------- části společné víc modelům ----------
  const jeBlok = (a) => a.o === 'p' && a.x === 'v';                 // hypotéza o víc prediktorech společně
  const jeInterakce = (a) => a.o === 'i' || (a.o === 'r' && a.x === 'f') || (a.o === 'c' && a.g !== '0');
  /** Která část modelu odpovídá na hypotézu (u jednoho prediktoru je to vidět z názvu proměnné). */
  const coTestuje = (a) => (jeInterakce(a) ? ' Hypotézu testuje koeficient interakce.' : a.o === 'c' ? ' Hypotézu testuje koeficient času.' : '');
  /** Souvislost dvou proměnných: typ té, která je v modelu prediktor, když závislá má typ y. */
  const typPrediktoru = (a, y) => (a.o !== 's' ? '' : a.y === y ? a.x : a.y);
  /** Má prediktor tři a víc kategorií? Pak je potřeba i test celého prediktoru. */
  const viceKategorii = (a, y) => (a.o === 'r' && a.x === '3') || typPrediktoru(a, y) === 'n';
  const BLOK = 'Zajímá vás, co skupina prediktorů přidá k ostatním. Srovnáte model bez nich a model s nimi testem poměru věrohodností.';
  const BLOK_PLATI = 'Oba modely počítáte ze stejných lidí. Kdo má některý údaj prázdný, vypadne z obou.';
  const BLOK_JAMOVI = 'V Konstruktéru modelů (Model Builder) dejte kontrolované proměnné do bloku 1 a testované prediktory do bloku 2. ';
  const BLOK_GAMLJ = ' V části Model Comparison zaškrtněte Activate a do pole Nested Model dejte jen kontrolované proměnné.';
  const blokEfekt = (co) => `χ² testu poměru věrohodností s df a p a ${co} jednotlivých prediktorů s 95% CI.`;
  /** Pravá strana vzorce u modelů pro nezávislé lidi. */
  const prediktory = (a) => (a.o === 'p' ? 'prediktor + kontrolovana' : jeInterakce(a) ? 'prediktor * moderator' : 'prediktor');
  /** Dva modely, bez testovaných prediktorů a s nimi; model(jméno, vzorec) vrátí příkaz, konec = co za srovnáním. */
  const srovnani = (model, konec) => `${model('model_1', 'kontrolovana')}\n${model('model_2', 'kontrolovana + x1 + x2')}\n${konec}`;

  /** Smíšený model podle odpovědí: příkazy v R a co z nich plyne pro text. Náhodný sklon má to, co se u jednoho člověka
      nebo uvnitř jedné třídy mění; bez něj vychází test příliš často významný (Heisig a Schaeffer, 2019). */
  function smisenyModel(a, logit) {
    const { o, x, g, m } = a, cas = o === 'c', trida = m === 's', blok = jeBlok(a), inter = jeInterakce(a);
    const kategorie = viceKategorii(a, logit ? 'd' : 'k');
    // víc hodnot od jednoho člověka: prediktor se dělí na průměr člověka a odchylku od něj
    const deli = m === 'o' && (o === 'p' || (o === 's' && !kategorie) || (o === 'i' && x === 's'));
    const kod = [], rozdel = (p) => kod.push(`data$${p}_prumer <- ave(data$${p}, data$id, FUN = function(x) mean(x, na.rm = TRUE))`, `data$${p}_odchylka <- data$${p} - data$${p}_prumer`);
    let pevna, nahodna = trida ? '(1 | trida)' : '(1 | id)';
    if (cas) {
      kod.push('# cas je číslo: 0, 1, 2…');
      pevna = g === '0' ? 'cas' : 'cas * skupina';
      if (trida) nahodna = `(1 + cas | trida) + ${x === '3' && !logit ? '(1 + cas | trida:id)' : '(1 | trida:id)'}`;
      else if (!logit) nahodna = '(1 + cas | id)';
    } else if (deli) {
      kod.push('# prediktor zapište čísly, dvě možnosti jako 0 a 1');
      for (const p of blok ? ['x1', 'x2'] : ['prediktor']) rozdel(p);
      pevna = blok ? 'kontrolovana + x1_odchylka + x1_prumer + x2_odchylka + x2_prumer' : inter ? 'prediktor_odchylka * moderator + prediktor_prumer * moderator' :
        `prediktor_odchylka + prediktor_prumer${o === 'p' ? ' + kontrolovana' : ''}`;
      nahodna = blok ? '(1 + x1_odchylka + x2_odchylka || id)' : '(1 + prediktor_odchylka | id)';
    } else {
      pevna = blok ? 'kontrolovana + x1 + x2' : prediktory(a);
      // vliv prediktoru, který se liší i uvnitř tříd, bývá v každé třídě jiný: bez sklonu vychází test falešně významný i v 18 % případů
      if (trida && (inter || (!logit && !kategorie && (o === 's' || (o === 'p' && !blok))))) nahodna = '(1 + prediktor | trida)';
    }
    const model = (jmeno, co) => (logit ? `${jmeno} <- lme4::glmer(odpoved ~ ${co} + ${nahodna}, data = data, family = binomial)` : `${jmeno} <- lmerTest::lmer(skore ~ ${co} + ${nahodna}, data = data)`);
    const interval = (jmeno) => (logit ? `exp(confint(${jmeno}, parm = "beta_", method = "Wald"))` : `confint(${jmeno}, parm = "beta_")`);
    if (blok) kod.push(model('model_1', 'kontrolovana'), model('model_2', pevna), 'anova(model_1, model_2)', interval('model_2'));
    else kod.push(model('model', pevna), ...(kategorie ? [logit ? 'drop1(model, test = "Chisq")' : 'anova(model)'] : []), 'summary(model)', interval('model'));
    return { r: kod.join('\n'), deli, blok, inter, cas, trida, kategorie, sklon: nahodna.includes('1 +'), plati: sklonPlati(a, { deli, blok, inter, cas, trida, logit }) };
  }
  /** Co k náhodným sklonům patří do „Co musí platit“. */
  function sklonPlati(a, { deli, blok, inter, cas, trida, logit }) {
    const y = logit ? 'odpoved' : 'skore';
    if (cas) {
      if (!trida) return logit ? [] : ['Lidé se mohou měnit různě rychle, proto má v modelu každý člověk vlastní vliv času (náhodný sklon).'];
      return [a.x === '3' && !logit ? 'Lidé i třídy se mohou měnit různě rychle, proto má v modelu každý člověk i každá třída vlastní vliv času (náhodný sklon).' :
        'Třídy se mohou měnit různě rychle, proto má v modelu každá třída vlastní vliv času (náhodný sklon).'];
    }
    if (deli) {
      return ['Prediktor, který se u člověka mění, je rozdělený na jeho průměr a odchylku od něj. Jinak se smíchají rozdíly mezi lidmi a změny uvnitř nich (Hoffman, 2015).',
        'Vliv prediktoru se může mezi lidmi lišit, proto má každý člověk v modelu vlastní sklon.',
        inter ? `Jako prediktor zapište tu z obou proměnných, která se u jednoho člověka mění. Když se nemění žádná, model je ${y} ~ prediktor * moderator + (1 | id).` :
          `Prediktor, který má každý člověk stále stejný (například věk), se nerozděluje${blok ? ', do modelu ho zapište přímo a bez náhodného sklonu.' : `. Model je pak ${y} ~ ${prediktory(a)} + (1 | id).`}`];
    }
    if (inter && trida) return ['Jako prediktor zapište tu z obou proměnných, která se liší i uvnitř tříd. Její vliv se může mezi třídami lišit, proto má v modelu každá třída vlastní sklon. Když se uvnitř tříd neliší žádná, použijte (1 | trida).'];
    if (trida && !logit && a.o !== 'r' && !blok && !viceKategorii(a, 'k')) return ['Vliv prediktoru se může mezi třídami lišit, proto má v modelu každá třída vlastní sklon. Když se prediktor liší jen mezi třídami, použijte (1 | trida).'];
    if (trida) return ['Když se prediktor liší i uvnitř tříd a jeho vliv může být v každé třídě jiný, patří do modelu náhodný sklon: (1 + prediktor | trida).'];
    return ['Když má člověk ke každé hodnotě prediktoru víc odpovědí, patří do modelu i náhodný sklon: (1 + prediktor | id).'];
  }
  const MERENI = 'model <- "\n  faktor1 =~ p1 + p2 + p3\n  faktor2 =~ p4 + p5 + p6\n"\n';

  /* nazev = co se zapíše do listu, proc = proč právě tento test, plati = co musí platit, jinak = co když ne, efekt = co uvést,
     kde = [česky, anglicky] v jamovi, volby = co tam zaškrtnout, r = příkazy v R, model = totéž jako lineární model,
     sila = { t: test v power.js, u, ost, text }, zapis = typ v nástroji Zápis výsledku, interakce = true, když hypotézu testuje koeficient interakce */
  const TESTY = {
    welch: () => ({ nazev: 'Welchův t-test',
      proc: 'Srovnáváte průměry dvou skupin a v každé jsou jiní lidé. Welchova varianta nevyžaduje, aby měly skupiny stejný rozptyl, proto se doporučuje jako výchozí (Delacre et al., 2017).',
      plati: [JEDNOU_V_DATECH, 'V žádné skupině nejsou odlehlé hodnoty, které by posunuly její průměr, a v malých skupinách není rozložení silně zešikmené.'],
      jinak: 'Při odlehlých hodnotách nebo silném zešikmení použijte t-test s useknutými průměry (Yuen, v jamovi modul Walrus) nebo Mannův-Whitneyho test, který srovnává pořadí hodnot.',
      efekt: 'Rozdíl průměrů s 95% CI v bodech škály a Cohenovo d s 95% CI.',
      kde: T_NEZ, volby: 'Zaškrtněte Welchův (Welch’s), Průměrný rozdíl (Mean difference) a Velikost efektu (Effect size), u obou i interval spolehlivosti. Studentův test odškrtněte.',
      r: 't.test(skore ~ skupina, data = data)\neffectsize::cohens_d(skore ~ skupina, data = data, pooled_sd = FALSE)',
      model: 'Regrese skore ~ skupina, kde je skupina zapsaná jako 0 a 1: koeficient b je rozdíl průměrů. Běžná regrese odpovídá Studentovu t-testu. S robustní standardní chybou HC2 vyjde stejná chyba odhadu jako u Welchova testu.',
      sila: { t: 't2' }, zapis: 'ti' }),
    parovy: () => ({ nazev: 'Párový t-test',
      proc: 'Srovnáváte dvě hodnoty téhož člověka (nebo spárované dvojice). Test počítá s rozdílem uvnitř každé dvojice.',
      plati: ['Dvojice měření patří ke stejnému člověku a hodnoty různých lidí na sobě nezávisejí.', 'Mezi rozdíly nejsou výrazně odlehlé hodnoty a v malém vzorku nejsou silně zešikmené.'],
      jinak: 'Použijte Wilcoxonův párový test nebo párový t-test s useknutými průměry (modul Walrus).',
      efekt: 'Průměrný rozdíl s 95% CI a Cohenovo d pro párová data (dz) s 95% CI.',
      kde: T_PAR, volby: 'Zaškrtněte Průměrný rozdíl (Mean difference) a Velikost efektu (Effect size) s intervaly. Kladné t znamená vyšší hodnoty v proměnné zadané jako první. V příkazu pro R je to měření po.',
      r: 't.test(data$po, data$pred, paired = TRUE)\neffectsize::cohens_d(data$po, data$pred, paired = TRUE)',
      model: 'Regrese bez prediktoru na rozdílech, (po − pred) ~ 1: konstanta je průměrný rozdíl.', sila: { t: 't1' }, zapis: 'tp' }),
    anova1: () => ({ nazev: 'Welchova jednofaktorová ANOVA',
      proc: 'Srovnáváte průměry tří a více skupin a v každé jsou jiní lidé. Welchova varianta nevyžaduje stejné rozptyly. F-test řekne jen to, že se některé průměry liší, proto předem určete, které dvojice srovnáte.',
      plati: [JEDNOU_V_DATECH, 'V žádné skupině nejsou odlehlé hodnoty, které by posunuly její průměr, a v malých skupinách není rozložení silně zešikmené.'],
      jinak: 'Použijte Kruskalův-Wallisův test nebo robustní ANOVU s useknutými průměry (modul Walrus).',
      efekt: 'Rozdíly průměrů u srovnávaných dvojic s 95% CI (Gamesův-Howellův test) a η² nebo ω² s CI.',
      kde: ['ANOVA › Jednosměrná ANOVA', 'ANOVA › One-Way ANOVA'], volby: 'V části Rozptyly (Variances) vyberte Welchovu variantu, v Post-Hoc testech Games-Howell. Velikost efektu tu jamovi nevypisuje, dopočítá ji nástroj Zápis výsledku.',
      r: 'oneway.test(skore ~ skupina, data = data)\nrstatix::games_howell_test(data, skore ~ skupina)',
      model: 'Regrese skore ~ skupina, kde je skupina zapsaná pomocí několika proměnných s hodnotami 0 a 1. F-test celé regrese je běžná (Fisherova) ANOVA.', sila: { t: 'anova' }, zapis: 'F' }),
    rm: () => ({ nazev: 'ANOVA s opakovanými měřeními',
      proc: 'Srovnáváte tři a víc hodnot od stejných lidí. Předem určete, které dvojice měření srovnáte.',
      plati: ['Hodnoty různých lidí na sobě nezávisejí.', 'Rozdíly mezi všemi dvojicemi měření mají podobný rozptyl (sfericita). Greenhousova-Geisserova korekce s porušením počítá, proto ji použijte rovnou.', 'Nikomu nechybí žádné měření, jinak z analýzy vypadne celý.'],
      jinak: 'Když některá měření chybějí, použijte lineární smíšený model. U silně zešikmených dat Friedmanův test.',
      efekt: 'Rozdíly mezi měřeními s 95% CI a zobecněné nebo parciální η² s CI.',
      kde: RMANOVA, volby: 'Zaškrtněte korekci sfericity Greenhouse-Geisser a zobecněné η² (Generalised η²).',
      r: 'afex::aov_ez("id", "skore", data, within = "mereni")', model: 'Smíšený model skore ~ mereni + (1 | id), kde má každý člověk vlastní průměr.',
      sila: { t: 't1', text: 'ANOVU s opakovanými měřeními kalkulačka nepočítá. Když hypotéza míří na jednu dvojici měření, spočítejte ji jako párový t-test.' }, zapis: 'F' }),
    lmm: (a) => {
      const s = smisenyModel(a, false), denik = !s.trida;
      return { nazev: 'Lineární smíšený model',
        proc: `${denik ? 'Od každého člověka máte víc hodnot a ty jsou si podobnější než hodnoty různých lidí.' : 'Lidé ze stejné třídy, týmu nebo od stejného terapeuta jsou si podobnější než lidé z různých celků.'} ` +
          `Smíšený model s tím počítá, běžný test by nejistotu podcenil.${s.blok ? ` ${BLOK}` : ''}`,
        plati: ['V modelu jsou všechny úrovně, na kterých si data mohou být podobná (člověk, třída, škola).', 'Závislosti jsou zhruba lineární a rezidua mají zhruba normální rozložení.', ...s.plati, ...(s.blok ? [BLOK_PLATI] : [])],
        jinak: denik ? 'Když se model nespočítá, zjednodušte ho podle předem napsaného pravidla. Poraďte se o něm s vedoucími.' : 'S méně než asi 10 třídami nebo týmy se rozdíly mezi nimi odhadují špatně (Hoffman, 2015). Poraďte se s vedoucími dřív, než začnete se sběrem.',
        efekt: s.blok ? blokEfekt('koeficienty b') : s.kategorie ? 'F-test celého prediktoru a koeficienty b s 95% CI. Každý z nich je rozdíl jedné kategorie proti referenční.' : 'Koeficient b s 95% CI v bodech škály.', kde: MIXED,
        volby: `${GAMLJ} Do pole Cluster dejte proměnnou, která označuje ${denik ? 'člověka' : 'třídu nebo tým'}.` +
          `${s.deli ? ' Odchylku přidejte v části Random Effects i jako náhodný sklon.' : s.sklon ? ' Prediktor přidejte v části Random Effects i jako náhodný sklon.' : ''}${s.blok ? BLOK_GAMLJ : ''}`,
        r: s.r, model: `Je to regrese, která má navíc pro ${denik ? 'každého člověka' : 'každou třídu'} vlastní konstantu${s.sklon ? ' a vlastní sklon prediktoru' : ''}.`,
        sila: { text: `${BEZ_KALKULACKY} ${denik ? 'Záleží na počtu lidí i na počtu měření u každého z nich.' : 'Záleží hlavně na počtu tříd nebo týmů.'} Počet zdůvodněte simulací a poraďte se s vedoucími.` },
        ...(s.blok ? {} : { zapis: 'b' }) };
    },
    mw: () => ({ nazev: 'Mannův-Whitneyho U test',
      proc: 'Srovnáváte ordinální odpovědi dvou skupin s různými lidmi. Test pracuje s pořadím hodnot, proto nepotřebuje stejné vzdálenosti mezi stupni škály.',
      plati: [JEDNOU_V_DATECH, 'Odpovědi jde seřadit od nejnižší po nejvyšší.'], jinak: 'Když potřebujete zohlednit další proměnné, použijte ordinální logistickou regresi.',
      efekt: 'Pořadová biseriální korelace (rank biserial) s 95% CI a četnosti odpovědí v obou skupinách.',
      kde: T_NEZ, volby: 'Zaškrtněte Mannovo-Whitneyho U a Velikost efektu. Interval k ní jamovi nevypisuje, spočítá ho R.',
      r: 'wilcox.test(as.numeric(odpoved) ~ skupina, data = data)\neffectsize::rank_biserial(as.numeric(odpoved) ~ skupina, data = data)',
      model: 'Na stejnou otázku odpovídá ordinální logistická regrese odpoved ~ skupina, do které jde přidat i další prediktory.',
      sila: { t: 't2', text: `Tento test kalkulačka nemá. Orientačně použijte t-test pro dvě nezávislé skupiny. ${PORADOVY}` } }),
    wil: () => ({ nazev: 'Wilcoxonův párový test',
      proc: 'Srovnáváte dvě ordinální odpovědi téhož člověka. Test pracuje s pořadím rozdílů.',
      plati: ['Dvojice odpovědí patří ke stejnému člověku a odpovědi různých lidí na sobě nezávisejí.', 'Rozdíly jde seřadit podle velikosti a jsou rozložené zhruba souměrně.'],
      jinak: 'Když rozdíly nejde seřadit podle velikosti, použijte znaménkový test: spočítejte, kolik lidí si polepšilo a kolik pohoršilo.', efekt: 'Pořadová biseriální korelace (rank biserial) s 95% CI.',
      kde: T_PAR, volby: 'Zaškrtněte Wilcoxonův test (Wilcoxon rank) a Velikost efektu. Interval k ní jamovi nevypisuje, spočítá ho R.',
      r: 'wilcox.test(data$po, data$pred, paired = TRUE)\neffectsize::rank_biserial(data$po, data$pred, paired = TRUE)', model: '',
      sila: { t: 't1', text: `Tento test kalkulačka nemá. Orientačně použijte párový t-test. ${PORADOVY}` } }),
    kw: () => ({ nazev: 'Kruskalův-Wallisův test',
      proc: 'Srovnáváte ordinální odpovědi tří a více skupin s různými lidmi. Test pracuje s pořadím hodnot a řekne jen to, že se některé skupiny liší.',
      plati: [JEDNOU_V_DATECH, 'Odpovědi jde seřadit od nejnižší po nejvyšší.'], jinak: 'Když potřebujete zohlednit další proměnné, použijte ordinální logistickou regresi.',
      efekt: 'ε² s CI a u srovnávaných dvojic pořadová biseriální korelace s 95% CI.',
      kde: ['ANOVA › Neparametrické › Jednosměrná ANOVA (Kruskal-Wallis)', 'ANOVA › Non-Parametric › One-Way ANOVA (Kruskal-Wallis)'], volby: 'Zaškrtněte Velikost efektu a párová srovnání (DSCF nebo Dunn).',
      r: 'kruskal.test(as.numeric(odpoved) ~ skupina, data = data)\neffectsize::rank_epsilon_squared(as.numeric(odpoved) ~ skupina, data = data)', model: 'Na stejnou otázku odpovídá ordinální logistická regrese odpoved ~ skupina.',
      sila: { t: 'anova', text: `Tento test kalkulačka nemá. Orientačně použijte jednofaktorovou ANOVU. ${PORADOVY}` } }),
    fried: () => ({ nazev: 'Friedmanův test',
      proc: 'Srovnáváte tři a víc ordinálních odpovědí od stejných lidí. Test pracuje s pořadím hodnot u každého člověka.',
      plati: ['Každý má všechna měření a odpovědi různých lidí na sobě nezávisejí.', 'Odpovědi jde seřadit od nejnižší po nejvyšší.'], jinak: 'Když některá měření chybějí, poraďte se s vedoucími o ordinálním smíšeném modelu.',
      efekt: 'Kendallovo W s 95% CI a rozdíly u srovnávaných dvojic.',
      kde: ['ANOVA › Neparametrické › ANOVA s opakovanými měřeními (Friedman)', 'ANOVA › Non-Parametric › Repeated Measures ANOVA (Friedman)'], volby: 'Zaškrtněte párová srovnání (Durbin-Conover). Kendallovo W jamovi nevypisuje, spočítá ho R.',
      r: 'friedman.test(odpoved ~ mereni | id, data = data)\neffectsize::kendalls_w(odpoved ~ mereni | id, data = data)', model: '',
      sila: { text: 'Tento test kalkulačka nemá. Když hypotéza míří na jednu dvojici měření, vyjděte z párového t-testu a přidejte rezervu.' } }),
    chi: (a) => ({ nazev: 'Chí-kvadrát test nezávislosti',
      proc: 'Obě proměnné jsou kategorie. Test srovnává četnosti v tabulce s těmi, které by vyšly, kdyby spolu proměnné nesouvisely.',
      plati: ['Každý člověk je v tabulce jen jednou.', 'Očekávané četnosti jsou aspoň v 80 % políček větší než 5 a nikde menší než 1.'],
      jinak: 'U malých četností použijte Fisherův exaktní test.', efekt: 'Cramérovo V s 95% CI a u dvou skupin rozdíl podílů s 95% CI.',
      kde: KONTING, volby: 'Zaškrtněte χ², Phi a Cramerovo V a předpokládané počty (Expected counts). U tabulky 2 × 2 i rozdíl v poměrech (Difference in proportions).',
      r: 'tabulka <- table(data$skupina, data$odpoved)\nchisq.test(tabulka, correct = FALSE)\neffectsize::cramers_v(tabulka, adjust = FALSE, alternative = "two.sided")',
      model: a.y === 'd' || a.x === 'd' ? 'Na stejnou otázku odpovídá logistická regrese s kategoriálním prediktorem. Unese i další proměnné.' : 'Na stejnou otázku odpovídá multinomiální logistická regrese s kategoriálním prediktorem.',
      sila: { t: 'chisq', text: 'Stupně volnosti: (počet řádků − 1) × (počet sloupců − 1).' }, zapis: 'c' }),
    mcn: () => ({ nazev: 'McNemarův test',
      proc: 'Stejní lidé odpověděli dvakrát na stejnou otázku s možnostmi ano a ne. Test srovnává, kolik lidí změnilo odpověď z ano na ne a kolik z ne na ano.',
      plati: ['Dvojice odpovědí patří ke stejnému člověku a odpovědi různých lidí na sobě nezávisejí.', 'Odpověď změnilo dost lidí. Kdo odpověděl dvakrát stejně, do testu nepřispívá.'],
      jinak: 'Když odpověď změnilo jen pár lidí, použijte přesnou (binomickou) verzi testu.', efekt: 'Rozdíl podílů před a po s 95% CI, případně poměr šancí s 95% CI.',
      kde: ['Frekvence › Kontingenční tabulky › Párové vzorky (McNemarův test)', 'Frequencies › Contingency Tables › Paired Samples (McNemar test)'], volby: 'Do řádků dejte první měření, do sloupců druhé.',
      r: 'tabulka <- table(data$pred, data$po)\nmcnemar.test(tabulka)\neffectsize::cohens_g(tabulka)', model: '', sila: { text: `${BEZ_KALKULACKY} Záleží na tom, kolik lidí odpověď změní.` } }),
    lmmancova: () => ({ ...TESTY.lmm({ o: 'r', y: 'k', x: '2', m: 's' }), nazev: 'Lineární smíšený model s kontrolou počátečního skóre',
      proc: 'Do skupin zařazujete náhodně celé třídy nebo týmy. Model srovná konečné skóre skupin, zohlední počáteční skóre a počítá s tím, že lidé ze stejné třídy jsou si podobnější než lidé z různých tříd.',
      plati: ['Do skupin se zařazovalo náhodně.', 'V modelu jsou všechny úrovně, na kterých si data mohou být podobná (třída, škola).', 'Konečné skóre roste s počátečním zhruba lineárně a v obou skupinách podobně strmě.', REZIDUA,
        'Když náhodně zařazujete jednotlivé lidi uvnitř tříd, může zásah v každé třídě působit jinak. Do modelu pak patří náhodný sklon: (1 + skupina | trida).'],
      efekt: 'Rozdíl skupin po zohlednění počátečního skóre (b) s 95% CI v bodech škály.', r: 'model <- lmerTest::lmer(po ~ pred + skupina + (1 | trida), data = data)\nsummary(model)\nconfint(model, parm = "beta_")' }),
    glmm: (a) => {
      const s = smisenyModel(a, true);
      return { nazev: `Smíšená logistická regrese${s.inter ? ` s interakcí${s.cas ? ' skupina × čas' : ''}` : ''}`, radit: true,
        proc: 'Závislá proměnná má dvě možnosti a hodnoty v datech na sobě závisejí (stejní lidé nebo společné třídy). Smíšený model počítá s obojím.' +
          (s.blok ? ` ${BLOK}` : coTestuje(a)),
        plati: ['V modelu jsou všechny úrovně, na kterých si data mohou být podobná.', 'Obě odpovědi se vyskytují dost často.', ...s.plati, ...(s.blok ? [BLOK_PLATI] : [])], jinak: 'Model se s málo daty nemusí spočítat. Domluvte si předem, co uděláte.',
        efekt: s.blok ? blokEfekt('poměry šancí') : s.inter ? 'Poměr šancí (OR) pro interakci s 95% CI a předpovězené pravděpodobnosti ve skupinách.' :
          s.kategorie ? 'χ² test celého prediktoru a poměry šancí (OR) jednotlivých kategorií proti referenční s 95% CI.' : 'Poměr šancí (OR) s 95% CI.',
        kde: GMIXED, volby: `${GAMLJ}${s.sklon ? ` ${s.cas ? 'Čas' : s.deli ? 'Odchylku' : 'Prediktor'} přidejte v části Random Effects i jako náhodný sklon.` : ''}${s.blok ? BLOK_GAMLJ : ''}`,
        r: s.r, model: '', sila: { text: `${BEZ_KALKULACKY} Počet lidí zdůvodněte simulací.` } };
    },
    pears: () => ({ nazev: 'Pearsonova korelace',
      proc: 'Ptáte se, jak těsně spolu souvisejí dvě měřené veličiny. Korelace nic neříká o tom, co je příčina.',
      plati: [JEDNOU_V_DATECH, 'Vztah je zhruba lineární. Ověřte ho na bodovém grafu.', 'Výsledek nestojí na několika odlehlých hodnotách.'],
      jinak: 'Když vztah není přímka, ale jedna proměnná s druhou soustavně roste nebo klesá, použijte Spearmanovu korelaci.', efekt: 'r s 95% CI.',
      kde: ['Regrese › Korelační matice', 'Regression › Correlation Matrix'], volby: 'Zaškrtněte Pearsonův koeficient a Intervaly spolehlivosti (Confidence intervals).', r: 'cor.test(data$x, data$y)',
      model: 'Regrese s jedním prediktorem: když obě proměnné standardizujete, je koeficient β roven r a p-hodnota je stejná.', sila: { t: 'r' }, zapis: 'r' }),
    spear: () => ({ nazev: 'Spearmanova korelace',
      proc: 'Aspoň jedna z proměnných je ordinální nebo počet. Spearmanův koeficient pracuje s pořadím a zachytí každý vztah, ve kterém jedna proměnná s druhou soustavně roste nebo klesá.',
      plati: [JEDNOU_V_DATECH, 'Vztah nemění směr. Ověřte ho na grafu.'], jinak: 'Když vztah nejdřív roste a pak klesá, korelace ho nepopíše. Použijte regresi, která se zakřivením počítá.', efekt: 'ρ (rs) s 95% CI.',
      kde: ['Regrese › Korelační matice', 'Regression › Correlation Matrix'], volby: 'Zaškrtněte Spearman. Interval jamovi počítá jen k Pearsonovu r, pro Spearmanovo ho spočítá R.',
      r: 'cor.test(data$x, data$y, method = "spearman", exact = FALSE)\ncorrelation::cor_test(data, "x", "y", method = "spearman")', model: 'Pearsonova korelace spočítaná z pořadí hodnot.',
      sila: { t: 'r', text: `Tento test kalkulačka nemá. Orientačně použijte Pearsonovu korelaci. ${PORADOVY}` } }),
    lin: (a) => {
      const blok = jeBlok(a);
      return { nazev: 'Vícenásobná lineární regrese',
        proc: blok ? 'Zajímá vás, co skupina prediktorů přidá k ostatním. Srovnáte model bez nich a model s nimi.' :
          'Zajímá vás vztah jednoho prediktoru se závislou proměnnou, když jsou ostatní proměnné v modelu stejné. Které proměnné kontrolovat, vyčtete z DAGu.',
        plati: ['Vztahy jsou zhruba lineární.', REZIDUA, JEDNOU_V_DATECH, 'Prediktory spolu nesouvisejí tak silně, že by jejich vliv nešel oddělit (kolinearita, VIF).', ...(blok ? [BLOK_PLATI] : [])],
        jinak: 'Při nestejném rozptylu reziduí použijte robustní standardní chyby (HC3). U zakřiveného vztahu přidejte do modelu zakřivení.',
        efekt: blok ? 'Změna R² (ΔR²) s F-testem a koeficienty jednotlivých prediktorů s 95% CI.' : 'Koeficient b s 95% CI v bodech škály, případně i standardizované β s 95% CI.',
        kde: LINREG, volby: (blok ? BLOK_JAMOVI : '') +
          'V části Modelové koeficienty (Model Coefficients) zaškrtněte intervaly, v Kontrole předpokladů (Assumption Checks) grafy reziduí a kolinearitu.',
        r: blok ? 'model_1 <- lm(skore ~ kontrolovana, data = data)\nmodel_2 <- lm(skore ~ kontrolovana + x1 + x2, data = data)\nanova(model_1, model_2)\nconfint(model_2)' :
          'model <- lm(skore ~ prediktor + kontrolovana, data = data)\nsummary(model)\nconfint(model)\nlmtest::coeftest(model, vcov = sandwich::vcovHC(model, type = "HC3"))',
        model: '', sila: { t: 'f2', text: blok ? 'Zadejte, kolik prediktorů testujete a kolik jich je v modelu navíc.' : 'Testujete jeden prediktor. Do pole s dalšími prediktory napište, kolik proměnných kontrolujete.' }, zapis: blok ? 'F' : 'b' };
    },
    logr: (a) => ({ nazev: 'Binární logistická regrese',
      proc: jeBlok(a) ? `Závislá proměnná má dvě možnosti. ${BLOK}` : 'Závislá proměnná má dvě možnosti. Model odhaduje, jak se s prediktorem mění šance na jednu z nich, když jsou ostatní proměnné v modelu stejné.',
      plati: [JEDNOU_V_DATECH, 'Měřené prediktory mají lineární vztah k logaritmu šance.', 'V méně časté kategorii je dost lidí. Hrubé vodítko je aspoň 10 na každý prediktor (Vittinghoff et al., 2005).', ...(jeBlok(a) ? [BLOK_PLATI] : [])],
      jinak: 'S malým počtem lidí v jedné kategorii uberte prediktory a poraďte se s vedoucími.', efekt: jeBlok(a) ? blokEfekt('poměry šancí') : 'Poměr šancí (OR) s 95% CI, k němu předpovězené pravděpodobnosti.',
      kde: ['Regrese › Logistická regrese › 2 výsledné kategorie (Binomiální)', 'Regression › Logistic Regression › 2 Outcomes (Binomial)'], volby: (jeBlok(a) ? BLOK_JAMOVI : '') + 'Zaškrtněte Odds ratio s intervalem (v české verzi „Poměr pravděpodobnosti“, správně je to poměr šancí).',
      r: jeBlok(a) ? srovnani((jmeno, co) => `${jmeno} <- glm(odpoved ~ ${co}, data = data, family = binomial)`, 'anova(model_1, model_2, test = "LRT")\nexp(cbind(OR = coef(model_2), confint(model_2)))') :
        `model <- glm(odpoved ~ ${prediktory(a)}, data = data, family = binomial)\nsummary(model)\nexp(cbind(OR = coef(model), confint(model)))`,
      model: 'Lineární model pro logaritmus šance.', sila: { text: `${BEZ_KALKULACKY} Vyjděte z počtu lidí v méně časté kategorii a zdůvodněte ho simulací.` } }),
    ordr: (a) => ({ nazev: 'Ordinální logistická regrese',
      proc: `Závislá proměnná má seřazené stupně. Model s nimi počítá jako s pořadím a unese víc prediktorů.${jeBlok(a) ? ` ${BLOK}` : ''}`,
      plati: [JEDNOU_V_DATECH, 'Vliv prediktoru je na všech stupních škály podobný (proporcionální šance).', ...(jeBlok(a) ? [BLOK_PLATI] : [])], jinak: 'Když se vliv mezi stupni liší, použijte multinomiální logistickou regresi.',
      efekt: jeBlok(a) ? blokEfekt('poměry šancí') : 'Poměr šancí (OR) s 95% CI.', kde: ['Regrese › Logistická regrese › Řadové výsledky', 'Regression › Logistic Regression › Ordinal Outcomes'], volby: `${jeBlok(a) ? BLOK_JAMOVI : ''}Zaškrtněte Odds ratio s intervalem.`,
      r: jeBlok(a) ? srovnani((jmeno, co) => `${jmeno} <- ordinal::clm(factor(odpoved, ordered = TRUE) ~ ${co}, data = data)`, 'anova(model_1, model_2)\nordinal::nominal_test(model_2)\nexp(confint(model_2))') :
        `model <- ordinal::clm(factor(odpoved, ordered = TRUE) ~ ${prediktory(a)}, data = data)\nsummary(model)\nordinal::nominal_test(model)\nexp(confint(model))`,
      model: '', sila: { text: `${BEZ_KALKULACKY} Počet lidí zdůvodněte simulací.` } }),
    multr: (a) => ({ nazev: 'Multinomiální logistická regrese',
      proc: `Závislá proměnná má tři a víc kategorií bez pořadí. Model srovnává každou kategorii s jednou referenční.${jeBlok(a) ? ` ${BLOK}` : ''}`,
      plati: [JEDNOU_V_DATECH, 'V každé kategorii je dost lidí, protože pro každou kromě referenční se odhadují zvláštní koeficienty.', ...(jeBlok(a) ? [BLOK_PLATI] : [])], jinak: 'Málo obsazené kategorie slučte, jen když to dává smysl a rozhodnete to předem.',
      efekt: jeBlok(a) ? blokEfekt('poměry šancí') : 'Poměry šancí (OR) s 95% CI pro každou kategorii proti referenční.', kde: ['Regrese › Logistická regrese › N Výsledky (Multinomiální)', 'Regression › Logistic Regression › N Outcomes (Multinomial)'], volby: `${jeBlok(a) ? BLOK_JAMOVI : ''}Zvolte referenční kategorii a zaškrtněte Odds ratio s intervalem.`,
      r: jeBlok(a) ? srovnani((jmeno, co) => `${jmeno} <- nnet::multinom(kategorie ~ ${co}, data = data)`, 'anova(model_1, model_2)\nexp(confint(model_2))') :
        `model <- nnet::multinom(kategorie ~ ${prediktory(a)}, data = data)\nsummary(model)\nexp(confint(model))`, model: '', sila: { text: `${BEZ_KALKULACKY} Počet lidí zdůvodněte simulací.` } }),
    pois: (a) => ({ nazev: 'Negativně binomická regrese',
      proc: 'Počty událostí nemohou být záporné a bývají zešikmené. Tento model navíc počítá s tím, že jsou mezi lidmi větší rozdíly, než dovoluje Poissonova regrese.' + (jeBlok(a) ? ` ${BLOK}` : ''),
      plati: [JEDNOU_V_DATECH, 'U všech počítáte události za stejně dlouhou dobu. Když ne, přidá se do modelu délka sledování (offset).', ...(jeBlok(a) ? [BLOK_PLATI] : [])],
      jinak: 'Když je rozptyl podobný průměru, stačí Poissonova regrese. Když má většina lidí nulu, poraďte se s vedoucími.', efekt: jeBlok(a) ? blokEfekt('poměry počtů') : 'Poměr počtů (IRR, exp b) s 95% CI.',
      kde: GZLM, volby: `${GAMLJ} Vyberte Negative Binomial.${jeBlok(a) ? BLOK_GAMLJ : ''}`,
      r: jeBlok(a) ? srovnani((jmeno, co) => `${jmeno} <- MASS::glm.nb(pocet ~ ${co}, data = data)`, 'anova(model_1, model_2)\nexp(cbind(IRR = coef(model_2), confint(model_2)))') :
        `model <- MASS::glm.nb(pocet ~ ${prediktory(a)}, data = data)\n${viceKategorii(a, 'p') ? 'drop1(model, test = "Chisq")\n' : ''}summary(model)\nexp(cbind(IRR = coef(model), confint(model)))`,
      model: 'Lineární model pro logaritmus počtu.', sila: { text: `${BEZ_KALKULACKY} Počet lidí zdůvodněte simulací.` } }),
    onet: () => ({ nazev: 'Jednovýběrový t-test',
      proc: 'Srovnáváte průměr svého vzorku s jednou předem danou hodnotou. Do listu napište, odkud hodnota je (norma, střed škály).',
      plati: [JEDNOU_V_DATECH, 'V datech nejsou odlehlé hodnoty, které by posunuly průměr, a v malém vzorku není rozložení silně zešikmené.'], jinak: 'Použijte jednovýběrový Wilcoxonův test.',
      efekt: 'Rozdíl od hodnoty s 95% CI a Cohenovo d s 95% CI.', kde: T_JED, volby: 'Zapište Testovanou hodnotu (Test value) a zaškrtněte Průměrný rozdíl a Velikost efektu s intervaly.',
      r: 't.test(data$skore, mu = 50)\neffectsize::cohens_d(data$skore, mu = 50)', model: 'Regrese bez prediktoru, (skore − 50) ~ 1: konstanta je rozdíl od hodnoty.', sila: { t: 't1' }, zapis: 't1' }),
    onew: () => ({ nazev: 'Jednovýběrový Wilcoxonův test',
      proc: 'Srovnáváte ordinální odpovědi s jednou předem danou hodnotou, například se středem škály.', plati: [JEDNOU_V_DATECH, 'Odchylky od hodnoty jde seřadit podle velikosti a jsou rozložené zhruba souměrně.'],
      jinak: 'Použijte binomický test: kolik lidí odpovědělo nad hodnotou a kolik pod ní.', efekt: 'Pořadová biseriální korelace (rank biserial) s 95% CI.',
      kde: T_JED, volby: 'Zapište Testovanou hodnotu a zaškrtněte Wilcoxonův test (Wilcoxon rank).', r: 'wilcox.test(data$odpoved, mu = 3)\neffectsize::rank_biserial(data$odpoved, mu = 3)', model: '',
      sila: { t: 't1', text: `Tento test kalkulačka nemá. Orientačně použijte t-test pro jeden výběr. ${PORADOVY}` } }),
    binom: () => ({ nazev: 'Binomický test',
      proc: 'Srovnáváte podíl jedné ze dvou možností s předem danou hodnotou.', plati: [JEDNOU_V_DATECH, 'Srovnávaný podíl máte daný předem (náhoda, údaj z populace).'], jinak: 'Když je v datech od každého člověka víc odpovědí, poraďte se s vedoucími o smíšené logistické regresi.',
      efekt: 'Podíl s 95% CI.', kde: ['Frekvence › Testy poměru jednoho vzorku › 2 výsledné kategorie (Binomický test)', 'Frequencies › One Sample Proportion Tests › 2 Outcomes (Binomial test)'], volby: 'Zapište Testovací hodnotu a zaškrtněte Intervaly spolehlivosti.',
      r: 'binom.test(sum(data$odpoved == "ano"), nrow(data), p = 0.5)', model: '', sila: { t: 'chisq', text: 'Kalkulačka binomický test nemá. Orientačně použijte chí-kvadrát test s df = 1.' } }),
    gof: () => ({ nazev: 'Chí-kvadrát test dobré shody',
      proc: 'Srovnáváte četnosti kategorií jedné proměnné s podíly, které čekáte. Očekávané podíly určete předem a napište, odkud jsou.',
      plati: [JEDNOU_V_DATECH, 'Očekávané četnosti jsou aspoň v 80 % kategorií větší než 5 a nikde menší než 1.'], jinak: 'U malých četností použijte přesný (multinomický) test nebo p-hodnotu ze simulace.',
      efekt: 'Podíly kategorií s 95% CI a Cohenovo w s CI.', kde: ['Frekvence › Testy poměru jednoho vzorku › N Výsledky (χ² test dobré shody)', 'Frequencies › One Sample Proportion Tests › N Outcomes (χ² Goodness of fit)'], volby: 'Do Předpokládaných podílů (Expected Proportions) zapište očekávané podíly.',
      r: 'chisq.test(table(data$kategorie), p = c(0.5, 0.3, 0.2))', model: '', sila: { t: 'chisq', text: 'Stupně volnosti: počet kategorií − 1.' }, zapis: 'c' }),
    ancova: () => ({ nazev: 'ANCOVA (konečné skóre podle skupiny, kontrola počátečního skóre)',
      proc: 'Skupiny vznikly náhodně, takže se před zásahem lišily jen náhodou. Kontrola počátečního skóre dá přesnější odhad efektu než srovnání změn (van Breukelen, 2006).',
      plati: ['Do skupin se zařazovalo náhodně.', 'Konečné skóre roste s počátečním zhruba lineárně a v obou skupinách podobně strmě.', JEDNOU_V_DATECH, REZIDUA],
      jinak: 'Když se strmost mezi skupinami liší, přidejte interakci skupina × počáteční skóre a popište, u koho zásah účinkoval.', efekt: 'Rozdíl skupin po zohlednění počátečního skóre (b) s 95% CI.',
      kde: ['ANOVA › ANCOVA', 'ANOVA › ANCOVA'], volby: 'Závislá proměnná je konečné skóre, kovariáta počáteční. Rozdíl s intervalem najdete snáz v lineární regresi se stejnými proměnnými.',
      r: 'model <- lm(po ~ pred + skupina, data = data)\nsummary(model)\nconfint(model)', model: 'ANCOVA je lineární regrese po ~ pred + skupina.', 
      sila: { t: 't2', text: 'Kalkulačka ANCOVA nepočítá. Použijte t-test pro dvě nezávislé skupiny a jako d zadejte rozdíl skupin po zásahu dělený směrodatnou odchylkou skóre. ' +
        'ANCOVA potřebuje stejně lidí nebo méně, zhruba (1 − r²)krát tolik, kde r je korelace obou měření (Borm et al., 2007).' }, zapis: 'b' }),
    zmena: () => ({ nazev: 'Srovnání změny mezi skupinami (interakce skupina × čas)',
      proc: 'Skupiny existovaly už před zásahem a mohly se od začátku lišit. Srovnejte, o kolik se změnila každá z nich. Kontrola počátečního skóre by tu mohla efekt zkreslit (van Breukelen, 2006).',
      plati: ['Bez zásahu by se obě skupiny změnily stejně. Data to neověří, zdůvodněte to v práci.', JEDNOU_V_DATECH, 'Mezi rozdíly po − před nejsou výrazně odlehlé hodnoty.'],
      jinak: 'Když měly skupiny na začátku hodně různé skóre, část změny může být regrese k průměru (krajní hodnoty se při druhém měření obvykle přiblíží průměru). Uveďte to v limitech a poraďte se s vedoucími.', efekt: 'Rozdíl změn mezi skupinami s 95% CI a Cohenovo d s 95% CI.',
      kde: T_NEZ, volby: 'Vytvořte vypočtenou proměnnou (Computed variable) po − před a srovnejte ji Welchovým testem. Totéž ukáže řádek interakce v ANOVĚ s opakovanými měřeními. Tři a víc skupin srovnejte Jednosměrnou ANOVOU.',
      r: 'data$zmena <- data$po - data$pred\nt.test(zmena ~ skupina, data = data)\neffectsize::cohens_d(zmena ~ skupina, data = data, pooled_sd = FALSE)', model: 'Regrese (po − pred) ~ skupina: koeficient b je rozdíl změn.',
      sila: { t: 't2', text: 'Velikost efektu d je tu rozdíl změn dělený směrodatnou odchylkou změny.' }, zapis: 'ti' }),
    lmmcas: (a) => {
      const s = smisenyModel(a, false);
      return { nazev: a.g === '0' ? 'Lineární smíšený model s vlivem času' : 'Lineární smíšený model s interakcí skupina × čas',
        proc: `Od každého člověka máte víc měření${s.trida ? ' a lidé patří do společných tříd nebo týmů' : ''}. Smíšený model využije i lidi, kterým některé měření chybí. ${a.g === '0' ? 'Hypotézu testuje koeficient času.' : 'Hypotézu testuje interakce: mění se skupiny různě?'}`,
        plati: ['V modelu jsou všechny úrovně, na kterých si data mohou být podobná (člověk, třída).', ...s.plati, 'Tvar změny v čase odpovídá datům. Podívejte se na graf jednotlivých lidí.', 'Chybějící měření jde vysvětlit údaji, které v datech máte.'],
        jinak: 'Když se složitější model nespočítá, postupujte podle předem napsaného pravidla, jak ho zjednodušíte. Poraďte se o něm s vedoucími.', efekt: `Koeficient ${a.g === '0' ? 'času' : 'interakce'} b s 95% CI a graf průměrů s intervaly.`,
        kde: MIXED, volby: `${GAMLJ} Do pole Cluster dejte kód člověka${s.trida ? ' a třídu' : ''}. V části Random Effects přidejte čas i jako náhodný sklon.`,
        r: s.r, model: 'Je to regrese, která má navíc vlastní konstantu pro každého člověka a vlastní vliv času pro každého člověka nebo třídu.',
        sila: { text: `${BEZ_KALKULACKY} Počet lidí zdůvodněte simulací a poraďte se s vedoucími.` }, zapis: 'b', interakce: a.g !== '0' };
    },
    anova2: () => ({ nazev: 'Dvoufaktorová ANOVA, test interakce',
      proc: 'Zajímá vás, jestli se efekt jedné skupiny nebo podmínky liší podle druhé. Hypotézu testuje řádek interakce, hlavní efekty na ni neodpovídají.',
      plati: [JEDNOU_V_DATECH, REZIDUA, 'V každé kombinaci podmínek je dost lidí.'], jinak: 'Při nestejných rozptylech použijte regresi s interakcí a robustními standardními chybami (HC3).',
      efekt: 'U čtyř skupin (2 × 2) rozdíl rozdílů s 95% CI, jinak parciální η² interakce s CI a rozdíly uvnitř skupin.', kde: ['ANOVA › ANOVA', 'ANOVA › ANOVA'], volby: 'Zaškrtněte dílčí η² (Partial η²) a grafy marginálních průměrů.',
      r: 'model <- lm(skore ~ faktor_a * faktor_b, data = data)\nanova(model)\nemmeans::emmeans(model, pairwise ~ faktor_a | faktor_b)', model: 'Regrese skore ~ faktor_a * faktor_b. U 2 × 2 je koeficient součinu rozdíl rozdílů.',
      sila: { t: 'f2', ost: '2', text: 'U 2 × 2 testujete jeden prediktor (interakci) a v modelu jsou dva další. Interakce, která je proti hlavnímu efektu poloviční, potřebuje asi 16krát víc lidí (Gelman et al., 2020).' }, zapis: 'F' }),
    mixa: () => ({ nazev: 'Smíšená ANOVA, test interakce',
      proc: 'Aspoň jeden faktor měříte u stejných lidí opakovaně. Hypotézu testuje řádek interakce.', plati: ['Hodnoty různých lidí na sobě nezávisejí a nikomu nechybí žádné měření.', 'Sfericita, když má opakovaný faktor tři a víc úrovní. Použijte rovnou Greenhousovu-Geisserovu korekci.', REZIDUA],
      jinak: 'Když některá měření chybějí, použijte lineární smíšený model.', efekt: 'Rozdíl rozdílů s 95% CI a zobecněné nebo parciální η² interakce s CI.', kde: RMANOVA, volby: 'Opakovaný faktor zapište do Faktorů opakovaných měření, skupiny do Between Subject Factors (v české verzi „Mezioborové faktory“).',
      r: 'afex::aov_ez("id", "skore", data, between = "skupina", within = "mereni")\n# oba faktory u stejných lidí: místo between a within zadejte within = c("faktor_a", "faktor_b")', model: 'Smíšený model skore ~ skupina * mereni + (1 | id).',
      sila: { t: 't2', text: 'Smíšenou ANOVU kalkulačka nepočítá. U dvou skupin a dvou měření spočítejte t-test na změnách: d je rozdíl změn dělený směrodatnou odchylkou změny.' }, zapis: 'F' }),
    mod: () => ({ nazev: 'Lineární regrese s interakcí (moderace)',
      proc: 'Zajímá vás, jestli se vztah prediktoru se závislou proměnnou liší podle moderátoru. Hypotézu testuje koeficient součinu obou proměnných.',
      plati: ['Vztahy jsou zhruba lineární, i pro různé hodnoty moderátoru.', REZIDUA, JEDNOU_V_DATECH], jinak: 'Při nestejném rozptylu reziduí použijte robustní standardní chyby (HC3).',
      efekt: 'Koeficient interakce b s 95% CI a sklony pro několik hodnot moderátoru s 95% CI. Centrování prediktorů test interakce nemění, jen usnadní čtení ostatních koeficientů (Hayes, 2022).',
      kde: LINREG, volby: 'Interakci přidejte v Konstruktéru modelů (Model Builder): označte obě proměnné a vložte je společně. Sklony pro hodnoty moderátoru spočítá modul medmod (Moderation) nebo GAMLj3.',
      r: 'model <- lm(skore ~ prediktor * moderator, data = data)\nsummary(model)\nconfint(model)\ninteractions::sim_slopes(model, pred = prediktor, modx = moderator, confint = TRUE)', model: '',
      sila: { t: 'f2', ost: '2', text: 'Testujete jeden prediktor (součin). V modelu jsou navíc prediktor, moderátor a kontrolované proměnné. Interakce bývají menší než hlavní efekty a potřebují víc lidí.' }, zapis: 'b', interakce: true }),
    intjine: (a) => {
      const druh = { d: ['Binární logistická regrese', 'logr'], o: ['Ordinální logistická regrese', 'ordr'], n: ['Multinomiální logistická regrese', 'multr'], p: ['Negativně binomická regrese', 'pois'] }[a.y];
      const zaklad = TESTY[druh[1]](a);
      return { ...zaklad, nazev: `${druh[0]} s interakcí`, radit: true,
        proc: `Hypotézu testuje součin prediktoru a moderátoru. ${a.y === 'p' ? 'Interakce se tu testuje v poměrech počtů a v samotných počtech může vypadat jinak' : 'Interakce se tu testuje na škále šancí a v pravděpodobnostech může vypadat jinak'}, proto interpretaci proberte s vedoucími.` };
    },
    lmmint: (a) => {
      const zaklad = TESTY.lmm(a);
      return { ...zaklad, nazev: 'Lineární smíšený model s interakcí', proc: zaklad.proc + coTestuje(a),
        efekt: 'Koeficient interakce b s 95% CI a sklony nebo rozdíly pro několik hodnot moderátoru.', interakce: true };
    },
    med: () => ({ nazev: 'Mediační analýza (nepřímý efekt s bootstrapovým intervalem)',
      proc: 'Dvě regrese: mediátor podle prediktoru a závislá proměnná podle mediátoru i prediktoru. Hypotézu testuje nepřímý efekt, součin obou koeficientů.',
      plati: ['Prediktor předchází mediátoru a ten závislé proměnné. Jednorázový dotazník to doložit neumí.', 'V obou regresích jsou společné příčiny mediátoru a závislé proměnné, které měříte. Najdete je v DAGu.', 'Žádná neměřená proměnná neovlivňuje zároveň mediátor a závislou proměnnou. Zakreslete ji do DAGu.', 'Platí i předpoklady lineární regrese.'],
      jinak: 'U jednorázového měření popište nepřímý efekt jako souvislost a pořadí proměnných uveďte v limitech.', efekt: 'Nepřímý efekt a × b s 95% bootstrapovým CI, k němu přímý a celkový efekt.',
      kde: ['medmod › jAMM › GLM Mediation Model'], volby: 'Modul jAMM se do jamovi přidává přes Moduly › knihovna jamovi (jamovi library). Zvolte bootstrapové intervaly.',
      r: 'model <- "\n  M ~ a * X + kontrolovana\n  Y ~ b * M + c * X + kontrolovana\n  neprimy := a * b\n  celkovy := a * b + c\n"\nfit <- lavaan::sem(model, data = data, se = "bootstrap", bootstrap = 5000)\nlavaan::parameterEstimates(fit, boot.ci.type = "perc")',
      model: 'Jsou to dva lineární modely: M ~ X + kontrolované a Y ~ M + X + kontrolované.', sila: { t: 'r', text: `${BEZ_KALKULACKY} Simulace z DAGu testuje jen celkový efekt. V kalkulačce proto zadejte slabší z obou vztahů a sílu 0,90, aby test zachytil oba.` } }),
    cfa: (a) => ({ nazev: a.y === 'k' ? 'Konfirmační faktorová analýza (CFA, robustní ML)' : 'Konfirmační faktorová analýza (CFA, WLSMV)',
      proc: `Ověřujete, jestli data odpovídají struktuře, kterou máte určenou předem. ${a.y === 'k' ? 'Položky s 5 a více stupni a souměrným rozložením jde odhadovat jako spojité s robustní korekcí' : 'Položky s méně než 5 stupni odhadujte jako ordinální'} (Rhemtulla et al., 2012).`,
      plati: [JEDNOU_V_DATECH, 'Struktura je dána předem a nevznikla ze stejných dat.', 'Faktory mají dost položek. Samostatný faktor jde odhadnout až od tří.'], jinak: 'Když model nesedí, uveďte to. Úpravy podle modifikačních indexů jsou průzkumné a ověřují se na nových datech.',
      efekt: 'Standardizované zátěže s 95% CI, korelace faktorů a shoda modelu: χ², CFI, RMSEA s 90% CI a SRMR.',
      kde: ['Faktor › Redukce dat › Konfirmační faktorová analýza', 'Factor › Data Reduction › Confirmatory Factor Analysis'], volby: a.y === 'k' ? 'jamovi počítá běžnou metodu ML bez robustní korekce, tu má R.' : 'jamovi odhaduje jen metodou ML pro spojité položky. Pro položky s málo stupni použijte R.',
      r: `${MERENI}fit <- lavaan::cfa(model, data = data, ${a.y === 'k' ? 'estimator = "MLR"' : 'ordered = TRUE'})\nsummary(fit, fit.measures = TRUE, standardized = TRUE)`,
      model: '', sila: { text: `${BEZ_KALKULACKY} Kolik lidí je potřeba, záleží na síle zátěží a počtu položek na faktor.` } }),
    efa: (a) => ({ nazev: 'Explorační faktorová analýza (EFA)',
      proc: 'Strukturu teprve hledáte. Kolik faktorů položky tvoří, vyjde z dat, proto je výsledek návrh, který se ověřuje na jiném vzorku.',
      plati: ['Položky spolu souvisejí dost silně (KMO, Bartlettův test).', JEDNOU_V_DATECH, 'Předem víte, podle čeho určíte počet faktorů. Doporučuje se paralelní analýza.'], jinak: 'Když položky téměř nesouvisejí, faktorová analýza nemá co najít. Zkontrolujte reverzní položky a překlad.',
      efekt: 'Zátěže všech položek, korelace faktorů a podíl vysvětleného rozptylu.', kde: ['Faktor › Redukce dat › Průzkumná faktorová analýza', 'Factor › Data Reduction › Exploratory Factor Analysis'], volby: 'Počet faktorů podle paralelní analýzy (Based on parallel analysis), rotace oblimin, protože faktory spolu obvykle souvisejí.',
      r: `polozky <- data[, c("p1", "p2", "p3", "p4", "p5", "p6")]\npsych::fa.parallel(polozky, fa = "fa"${a.y === 'o' ? ', cor = "poly"' : ''})\npsych::fa(polozky, nfactors = 2, rotate = "oblimin"${a.y === 'o' ? ', cor = "poly"' : ''})`, model: '', sila: { text: `${BEZ_KALKULACKY} Kolik lidí je potřeba, záleží na síle zátěží a počtu položek na faktor.` } }),
    inv: (a) => {
      const model = (jmeno, stejne) => `${jmeno} <- lavaan::cfa(model, data = data, group = "skupina"${stejne ? `, group.equal = ${stejne}` : ''}, ${a.y === 'o' ? 'ordered = TRUE' : 'estimator = "MLR"'})\n`;
      return { nazev: 'Test invariance měření (vícevýběrová CFA)', radit: true,
        proc: `Ověřujete, jestli nástroj měří ve skupinách totéž. ${a.y === 'o' ? 'Postupně se srovnávají modely se stejnou strukturou, stejnými prahy a zátěžemi a nakonec i stejnými intercepty (Wu & Estabrook, 2016).' :
          'Postupně se srovnávají modely se stejnou strukturou, stejnými zátěžemi a stejnými intercepty.'}`,
        plati: [JEDNOU_V_DATECH, 'Samotná CFA sedí v každé skupině.', 'V každé skupině je dost lidí na vlastní CFA.'], jinak: 'Když plná invariance neplatí, zkuste částečnou a průměry skupin srovnávejte opatrně.',
        efekt: 'Shoda každého modelu a změna CFI a RMSEA mezi kroky.', kde: null, volby: 'V základní nabídce jamovi tento test není. Použijte R.',
        r: MERENI + model('konfiguralni') + (a.y === 'o' ? model('prahy', 'c("thresholds", "loadings")') + model('intercepty', 'c("thresholds", "loadings", "intercepts")') + 'lavaan::lavTestLRT(konfiguralni, prahy, intercepty)' :
          model('metricky', '"loadings"') + model('skalarni', 'c("loadings", "intercepts")') + 'lavaan::lavTestLRT(konfiguralni, metricky, skalarni)'),
        model: '', sila: { text: BEZ_KALKULACKY } };
    },
    icc: () => ({ nazev: 'Vnitrotřídní korelace (ICC) mezi prvním a druhým měřením',
      proc: 'Zajímá vás, jak podobné skóre dostane stejný člověk při druhém měření. ICC pro absolutní shodu klesne i tehdy, když se skóre všech lidí posune. Pearsonova korelace takový posun neukáže.',
      plati: ['Obě měření jdou spojit podle kódu.', 'Měřená vlastnost se mezi měřeními nezměnila.'], jinak: 'Když se vlastnost mezi měřeními mohla změnit, vyjde ICC nižší, i kdyby nástroj měřil přesně. Napište to k výsledku.',
      efekt: 'ICC pro absolutní shodu s 95% CI. Hypotézu „aspoň 0,70“ podpoří, když je i dolní mez intervalu nad 0,70.', kde: null, volby: 'V základní nabídce jamovi ICC není. Použijte R.',
      r: 'psych::ICC(data[, c("mereni1", "mereni2")])\n# řádek ICC2: absolutní shoda, jedno měření', model: '', sila: { text: BEZ_KALKULACKY } }),
    omega: () => ({ nazev: 'Omega a alfa s 95% CI',
      proc: 'Odhadujete, jak přesně škála měří. Počítejte je pro každou podškálu zvlášť.',
      plati: [JEDNOU_V_DATECH, 'Položky podškály měří jeden konstrukt. Ověří to CFA.', 'Reverzní položky jsou přepólované.'], jinak: 'Když položky měří víc věcí najednou, omega ani alfa celé škály přesnost nevystihnou. Počítejte je po podškálách.',
      efekt: 'Omega s 95% CI pro každou podškálu, k ní alfa.', kde: ['Faktor › Analýza škály › Analýza spolehlivosti', 'Factor › Scale Analysis › Reliability Analysis'],
      volby: 'Zaškrtněte McDonaldovo ω a Cronbachovo α a otočte reverzní položky. Interval spočítá R.',
      r: 'polozky <- data[, c("p1", "p2", "p3")]\npsych::alpha(polozky)\nMBESS::ci.reliability(polozky, type = "omega")', model: '', sila: { text: BEZ_KALKULACKY } }),
  };

  /** Mimo běžné testy: stránka řekne, na co se zeptat. */
  const porada = (nazev, proc) => ({ nazev: nazev.charAt(0).toUpperCase() + nazev.slice(1), radit: true, jen: true, proc });
  const VAZBY = { o: 'smíšený model pro ordinální data', n: 'smíšený model pro kategorie', p: 'smíšený model pro počty' };
  const smiseny = (a) => porada(VAZBY[a.y] || 'smíšený model', 'Hodnoty v datech na sobě závisejí (stejní lidé nebo společné třídy) a závislá proměnná není běžné skóre. Na taková data jsou smíšené modely, jejichž volba záleží na podrobnostech.' + (jeBlok(a) ? ' Hypotézu testuje srovnání modelu bez testovaných prediktorů a s nimi.' : coTestuje(a)));

  /** Test podle odpovědí: [klíč v TESTY, věta navíc] nebo hotový uzel. */
  function vyber(a) {
    const { o, y, x, g, m } = a, souvislost = (co) => `Souvislost ${co} je totéž co rozdíl mezi skupinami.`;
    if (o === 'x') return {
      a: porada('analýza přežití (například Coxova regrese)', 'Lidé, u kterých událost do konce sledování nenastala, mají neúplný údaj a běžné testy s ním počítat neumějí.'),
      t: porada('analýza časové řady nebo případová studie jednoho člověka', 'Měření jdoucí po sobě na sobě závisejí a běžné testy s tím nepočítají.'),
      s: porada('strukturní model (SEM)', 'U strukturního modelu rozhodují detaily: měřicí část, odhad, počet lidí a srovnávané modely.'),
      p: porada('shoda posuzovatelů', 'U skóre se počítá vnitrotřídní korelace (ICC), u kategorií Cohenovo kappa. Uveďte je s 95% CI.'), r: ['icc'], w: ['omega'],
      j: porada('analýza mimo běžné testy', 'Popište vedoucím jednou větou, co má hypotéza ukázat a jak vypadá jeden řádek v datech.'),
    }[x];
    if (o === 'f') return x === 'l' ? porada('longitudinální invariance měření', 'Stejní lidé odpověděli víckrát, proto musí být všechna měření v jednom modelu a rezidua téže položky spolu smějí souviset. Vícevýběrová CFA je jen pro různé lidi.') : [{ c: 'cfa', e: 'efa', i: 'inv' }[x]];
    if (o === 'h') return [{ k: 'onet', o: 'onew', d: 'binom', n: 'gof' }[y]];
    if (o === 'k') {
      if (x === '1') return [y === 'd' ? 'binom' : 'gof'];
      if (m === 'n') return ['chi'];
      return y === 'd' ? [m === 'o' ? 'mcn' : 'glmm'] : smiseny({ y: 'n' });
    }
    if (o === 'm') return y === 'k' && m === 'n' ? ['med'] : porada('mediační analýza pro tento typ dat', 'Běžná mediace počítá se skóre a s nezávislými lidmi. U jiných dat se nepřímý efekt odhaduje jiným postupem.');
    if (o === 'i' || (o === 'r' && x === 'f')) {
      if (m === 'n') return y === 'k' ? [x === 's' ? 'mod' : 'anova2'] : ['intjine'];
      if (y === 'k') return [m === 'o' && x !== 's' ? 'mixa' : 'lmmint'];
      return y === 'd' ? ['glmm'] : smiseny(a);
    }
    if (o === 's') {
      const dvojice = [y, x].sort().join('');                      // abecedně: d, k, n, o, p
      if (m !== 'n') return dvojice.includes('k') ? ['lmm'] : dvojice.includes('d') ? ['glmm'] : smiseny({ y: ['o', 'p', 'n'].find((q) => dvojice.includes(q)) });
      return { kk: ['pears'], ko: ['spear'], oo: ['spear'], kp: ['spear'], op: ['spear'], pp: ['spear'], dk: ['welch', souvislost('skóre se dvěma kategoriemi')], kn: ['anova1', souvislost('skóre s kategoriemi')],
        do: ['mw', souvislost('ordinální proměnné se dvěma kategoriemi')], no: ['kw', souvislost('ordinální proměnné s kategoriemi')], dd: ['chi'], dn: ['chi'], nn: ['chi'], dp: ['pois', souvislost('počtu s kategoriemi')], np: ['pois', souvislost('počtu s kategoriemi')] }[dvojice];
    }
    if (o === 'p') {
      if (m !== 'n') return y === 'k' ? ['lmm'] : y === 'd' ? ['glmm'] : smiseny(a);
      return [{ k: 'lin', o: 'ordr', d: 'logr', n: 'multr', p: 'pois' }[y]];
    }
    if (o === 'c') {
      if (y === 'k') {
        if (m === 's' && x === '2' && g === 'r') return ['lmmancova'];
        if (m === 's' || (x === '3' && g !== '0')) return ['lmmcas'];
        return [g === 'r' ? 'ancova' : g === 'e' ? 'zmena' : x === '2' ? 'parovy' : 'rm'];
      }
      if (y === 'd') return [g === '0' && x === '2' && m === 'n' ? 'mcn' : 'glmm'];
      return y === 'o' && g === '0' && m === 'n' ? [x === '2' ? 'wil' : 'fried'] : smiseny(a);
    }
    if (m === 's') return y === 'k' ? ['lmm'] : y === 'd' ? ['glmm'] : smiseny(a);
    if (y === 'd' && m === 'o') return [x === '2' ? 'mcn' : 'glmm'];
    if ((y === 'n' || y === 'p') && m === 'o') return smiseny(a);
    return [{ k2n: 'welch', k2o: 'parovy', k3n: 'anova1', k3o: 'rm', o2n: 'mw', o2o: 'wil', o3n: 'kw', o3o: 'fried' }[y + x + m] || (y === 'p' ? 'pois' : 'chi')];
  }
  /** Odpovědi → vybraný test se všemi texty, nebo null, dokud nejsou všechny. */
  function test(z) {
    const { a, hotovo } = projdi(z || {});
    if (!hotovo) return null;
    const t = vyber(a);
    if (!Array.isArray(t)) return t;
    const uzel = TESTY[t[0]](a);
    return { ...uzel, klic: t[0], proc: t[1] ? `${t[1]} ${uzel.proc}` : uzel.proc };
  }

  // ---------- čtení stavu a listu (data mohou být z cizího odkazu) ----------
  const text = (x, max) => (typeof x === 'string' ? x.slice(0, max) : '');
  function nacti(v) {
    const s = CL.stav[v].vt, out = [];
    for (const z of s && Array.isArray(s.h) ? s.h.slice(0, 40) : []) {
      const k = z && typeof z === 'object' ? text(z.k, 8) : '';
      if (!k || out.some((r) => r.k === k)) continue;
      out.push({ k, ...projdi(z).a, ...(text(z.p, 300).trim() ? { p: text(z.p, 300) } : {}) });
    }
    return out;
  }
  const maOdpoved = (z) => !!(z && (z.o || (z.p || '').trim()));
  /** Hypotézy z listu [{ h: 'H1', x: text }]; bez hypotéz prázdné pole. */
  const hypotezy = (v) => Formular.rozdelHypotezy(CL.stav[v].t[Formular.idDruhu(v, 'hypotezy')] || '').filter((r) => r.x.trim()).map((r) => ({ h: r.h || 'H1', x: r.x }));
  const radkyTestu = (v) => Formular.rozdelHypotezy(CL.stav[v].t[Formular.idDruhu(v, 'testy')] || '');
  const vListu = (v, k) => ((radkyTestu(v).find((r) => r.h === k) || {}).x || '').trim();
  const uzel = (v, k) => test(nacti(v).find((z) => z.k === k));
  const nazevDoListu = (t) => t.nazev + (t.jen ? ', probrat s vedoucími' : '');

  // co k volbě testu říká zbytek listu; role chybějícího prvku se bere jako nezaškrtnutá
  const role = (v, jmeno) => ((CL.D.role && CL.D.role[v]) || {})[jmeno];
  const ma = (v, ...jmena) => jmena.some((j) => CL.stav[v].c.has(role(v, j)));
  /** Odpovědi, které už říká oddíl Experiment: počet podmínek a to, že jsou v každé jiní lidé. */
  function zDesignu(v, a) {
    if (a.o !== 'r') return {};
    const pocet = String(CL.stav[v].t[role(v, 'exp-pocet')] || '').trim(), n = parseInt(pocet, 10);
    return { ...(/^\d+\s*[×x*]\s*\d+/i.test(pocet) ? { x: 'f' } : n === 2 ? { x: '2' } : n > 2 ? { x: '3' } : {}), ...(ma(v, 'exp-mezi') && !ma(v, 'exp-uvnitr', 'exp-smisene', 'exp-celky') ? { m: 'n' } : {}) };
  }
  /** Skupiny srovnané jen po zásahu, i když se měří i před ním: odpovědi, které vedou k testu s počátečním skóre, nebo null. */
  const sPocatecnim = (v, t) => (t.klic === 'welch' && ma(v, 'pred-po') && ma(v, 'kontrolni', 'exp-mezi', 'exp-smisene') && !ma(v, 'exp-uvnitr') ?
    { o: 'c', x: '2', g: ma(v, 'skupiny-nahodne') || (CL.stav[v].c.has('mbq2m') && !ma(v, 'skupiny-existujici') && !CL.stav[v].c.has('qze4h')) ? 'r' : 'e' } : null);
  /** Co má student v listu kontrolovat, když vybraná korelace nic kontrolovat neumí; jinak ''. */
  function nekontroluje(v, t) {
    const co = String(CL.stav[v].t['09muw'] || '').trim();
    return ['pears', 'spear'].includes(t.klic) && co && !/^(nic|žádn|nemus|nebudu|nekontrol|ne$|0$|[-–—]$)/i.test(co) ? co : '';
  }

  /** Zapíše text do řádku hypotézy k v poli s testy; pripsat = za dosavadní text. */
  function zapisKHypoteze(v, k, co, pripsat) {
    const radky = radkyTestu(v), poradi = hypotezy(v).map((r) => r.h);
    let r = radky.find((y) => y.h === k);
    if (!r) { r = { h: k, x: '' }; radky.push(r); }
    r.x = pripsat && r.x.trim() ? `${r.x.trim()}\n${co}` : co;
    // společný řádek (bez H) musí být první, jinak by ho formulář přečetl jako pokračování poslední hypotézy
    const misto = (y) => (y.h ? (poradi.includes(y.h) ? poradi.indexOf(y.h) : 1000) : -1);
    radky.sort((a, b) => misto(a) - misto(b));
    CL.nastavText(v, Formular.idDruhu(v, 'testy'), Formular.slozHypotezy(radky));
  }

  // ---------- okno ----------
  function otevriVyber(v, naKterou) {
    const hyp = hypotezy(v), data = nacti(v);
    // hypotézy z listu a k nim odpovědi, jejichž hypotéza už v listu není
    const seznam = hyp.length ? [...hyp] : [{ h: 'H1', x: '' }];
    for (const z of data) if (!seznam.some((r) => r.h === z.k)) seznam.push({ h: z.k, x: '' });
    const odpoved = (k) => { let z = data.find((r) => r.k === k); if (!z) { z = { k }; data.push(z); } return z; };
    let ted = seznam.some((r) => r.h === naKterou) ? naKterou : (seznam.find((r) => !test(odpoved(r.h))) || seznam[0]).h;
    const zExperimentu = new Set();                                // 'H1 x' = odpověď předvyplněná podle oddílu Experiment
    let vratit = false;                                            // je vidět oznámení, které umí vrátit jen otevřené okno
    const uloz = N.prubezne(() => {
      const h2 = data.filter(maOdpoved).map((z) => { const { a } = projdi(z), p = (z.p || '').trim(); return { k: z.k, ...a, ...(p ? { p } : {}) }; });
      CL.nastavData(v, 'vt', h2.length ? { h: h2 } : null);
    });

    const box = h('div', { class: 'vt' });
    h('p', { class: 'poznamka', text: 'Odpovězte na pár otázek o hypotéze a o datech. Pomůcka pokrývá běžné testy v závěrečných pracích, výběr proberte s vedoucími.' }, box);
    const prepinac = h('div', { class: 'vt-hypotezy', role: 'group', 'aria-label': 'Hypotéza' }, box);
    const zneni = h('p', { class: 'vt-zneni' }, box);
    const souhrn = h('div', { class: 'vt-souhrn', hidden: true }, box);        // hotové odpovědi v jedné větě, otázky jsou schované
    const kOtazky = h('div', { class: 'vt-otazky' }, box);
    const kVysledek = h('div', { class: 'vt-vysledek' }, box);
    const hlas = h('p', { class: 'sr', role: 'status' }, box);
    const pata = h('div', { class: 'lista-akci' }, box);
    // dokud vybraný test není v plánu, je hlavní tlačítko patky jeho vložení: samotné zavření by ho do plánu nezapsalo
    let vlozTed = null;
    const hotovoTl = h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata), zavritTl = h('button', { type: 'button', text: 'Zavřít bez vložení', hidden: true }, pata);
    hotovoTl.addEventListener('click', () => { if (vlozTed) vlozTed(); else N.zavri(); });
    zavritTl.addEventListener('click', () => N.zavri());
    const nastavPatku = (text, fn) => { vlozTed = fn || null; hotovoTl.textContent = text; zavritTl.hidden = !fn; };
    const dalsi = h('button', { type: 'button' }, pata);
    dalsi.addEventListener('click', () => { prepni(dalsi.dataset.h); prepinac.querySelector('[aria-pressed=true]').focus(); });

    function ukazHypotezy() {
      prepinac.hidden = seznam.length < 2;
      if (prepinac.children.length !== seznam.length) {
        for (const r of seznam) {
          const b = h('button', { type: 'button', class: 'vt-h' }, prepinac);
          b.addEventListener('click', () => prepni(r.h));
        }
      }
      seznam.forEach((r, i) => {
        const b = prepinac.children[i], hotovo = !!test(odpoved(r.h));
        b.innerHTML = '';
        h('span', { text: r.h }, b);
        if (hotovo) b.appendChild(CL.ikona('fajfka'));
        b.setAttribute('aria-pressed', String(r.h === ted));
        b.setAttribute('aria-label', r.h + (hotovo ? ', test vybraný' : ''));
      });
      const bez = seznam.find((r) => r.h !== ted && !test(odpoved(r.h)));
      dalsi.hidden = !bez || !test(odpoved(ted));
      if (bez) { dalsi.dataset.h = bez.h; dalsi.textContent = `Vybrat test pro ${bez.h}`; }
    }

    function ukazZneni() {
      const r = seznam.find((y) => y.h === ted);
      zneni.innerHTML = '';
      if (r.x) {
        h('b', { text: `${r.h} ` }, zneni);
        h('span', { text: r.x.split('\n')[0] }, zneni);
      } else if (hyp.length) h('span', { text: `${r.h} už v hypotézách v listu není.` }, zneni);
      else {
        h('span', { text: 'V listu zatím nejsou hypotézy. ' }, zneni);
        h('button', { type: 'button', class: 'odkazove', text: 'Napsat hypotézy' }, zneni).addEventListener('click', () => { N.zavri(); Formular.ukaz(v, Formular.idDruhu(v, 'hypotezy')); });
      }
    }

    /** Otázky: při změně odpovědi se překreslí jen ty za ní, aby fokus zůstal na vybrané možnosti. */
    function ukazOtazky(od = 0) {
      const z = odpoved(ted), { a } = projdi(z), vse = otazky(a);
      while (kOtazky.children.length > od) kOtazky.lastChild.remove();
      for (let i = od; i < vse.length; i++) {
        const [klic, popis, volby] = vse[i];
        const f = h('fieldset', { class: 'radek vt-otazka' }, kOtazky);
        h('legend', { class: 'stitek', text: popis }, f);
        const v1 = h('div', { class: 'volby' }, f);
        for (const [hodnota, t, napoveda] of volby) {
          const l = h('label', { class: 'volba' }, v1);
          const r = h('input', { type: 'radio', name: `vt-${klic}`, value: hodnota }, l);
          h('span', { text: t }, l);
          if (napoveda) h('span', { class: 'volba-napoveda', text: napoveda }, l);
          r.checked = a[klic] === hodnota;
          r.addEventListener('change', () => {
            z[klic] = hodnota;
            zExperimentu.delete(`${z.k} ${klic}`);
            const po = projdi(z).a;                                // odpovědi, které k nové volbě nepasují, zmizí
            for (const k of ['o', 'y', 'x', 'g', 'm']) if (!(k in po)) delete z[k];
            const znamo = zDesignu(v, z);                          // předvyplní, co už je v oddílu Experiment
            for (let q = dalsiOtazka(z); q && znamo[q] !== undefined; q = dalsiOtazka(z)) { z[q] = znamo[q]; delete znamo[q]; zExperimentu.add(`${z.k} ${q}`); }
            uloz();
            ukazOtazky(i + 1);
            ukazVysledek();
            ukazHypotezy();
            // další otázka nebo vybraný test má být vidět, ale co je na obrazovce, zůstane na místě
            const nova = test(z) ? kVysledek.querySelector('.vysledek') : kOtazky.children[i + 1];
            if (nova) nova.scrollIntoView({ block: 'nearest', behavior: klid.matches ? 'auto' : 'smooth' });
          });
        }
        if (!(klic in a)) break;
        if (zExperimentu.has(`${z.k} ${klic}`)) h('p', { class: 'poznamka', text: 'Vyplněno podle oddílu Experiment.' }, f);
      }
    }

    function ukazVysledek() {
      const z = odpoved(ted), t = test(z);
      kVysledek.innerHTML = '';
      hlas.textContent = t ? `Vybraný test: ${t.nazev}` : '';
      nastavPatku('Hotovo');
      if (!t) return;
      const hl = h('div', { class: 'vysledek' }, kVysledek);
      h('p', { class: 'vt-uvod', text: t.jen ? 'Toto proberte s vedoucími' : 'K hypotéze a datům se hodí' }, hl);
      h('p', { class: 'velke', text: t.nazev }, hl);
      h('p', { text: t.proc }, hl);
      const kontroluji = nekontroluje(v, t), jinak = sPocatecnim(v, t);
      if (kontroluji) h('p', { class: 'vt-radit', text: `V listu máte kontrolovat: ${kontroluji}. Korelace počítá jen se dvěma proměnnými. Když chcete zohlednit i další, zvolte „vliv nebo predikce s kontrolou dalších proměnných“.` }, hl);
      if (jinak) {
        h('p', { class: 'vt-radit', text: 'Podle oddílu Design měříte i před zásahem. Počáteční skóre do srovnání přidáte přes volbu „změna v čase“.' }, hl);
        h('button', { type: 'button', class: 'male', text: 'Vybrat změnu v čase' }, hl).addEventListener('click', () => { Object.assign(z, jinak); uloz(); prekresli(); souhrn.querySelector('button').focus({ preventScroll: true }); });
      }
      if (t.radit && !t.jen) h('p', { class: 'vt-radit', text: 'Tento model je náročnější na výpočet i interpretaci. Proberte ho s vedoucími dřív, než ho dáte do plánu.' }, hl);
      vlozeni(z, t);
      if (!t.jen) podrobnosti(t);
      h('button', { type: 'button', class: 'odkazove', text: `Smazat odpovědi pro ${z.k}` }, kVysledek).addEventListener('click', () => {
        const kopie = { ...z };
        for (const k of ['o', 'y', 'x', 'g', 'm', 'p']) delete z[k];
        uloz();
        prekresli();
        const prvni = kOtazky.querySelector('input');
        prvni.focus({ preventScroll: true });
        kOtazky.scrollIntoView({ block: 'nearest' });
        vratit = true;
        CL.zprava(`Odpovědi pro ${z.k} jsou smazané.`, false, { text: 'Vrátit zpět', fn: () => { vratit = false; Object.assign(z, kopie); if (box.isConnected) { uloz(); prepni(z.k); } } });
      });
    }

    /** Vložení do listu: název testu a proměnné, které student napsal; co v řádku už je, se bez volby nepřepíše. */
    function vlozeni(z, t) {
      const karta = h('div', { class: 'nastroj-karta vt-vlozit' }, kVysledek);
      const id = 'vt-' + CL.noveId(4);
      h('label', { for: id, text: 'Proměnné, které do testu vstoupí' }, karta);
      const inp = h('input', { type: 'text', id, autocomplete: 'off', maxlength: '300', 'aria-describedby': id + 'n' }, karta);
      h('p', { class: 'poznamka', id: id + 'n', text: 'Závislá proměnná, skupiny nebo prediktory a co kontrolujete. Do plánu se zapíšou za název testu.' }, karta);
      inp.value = z.p || '';
      const dosud = h('div', { class: 'vt-dosud' }, karta), akce = h('div', { class: 'vt-akce' }, karta);
      const text1 = () => nazevDoListu(t) + (inp.value.trim() ? `: ${inp.value.trim()}` : '');
      function stav(fokus) {
        const ted1 = vListu(v, z.k), stejny = ted1.split('\n').includes(text1());
        dosud.innerHTML = '';
        akce.innerHTML = '';
        if (ted1) { h('p', { class: 'vt-dosud-popis', text: `U ${z.k} je teď v listu` }, dosud); h('p', { class: 'vt-dosud-text', text: ted1 }, dosud); }
        nastavPatku('Hotovo');
        const tl = (popis, hlavni, pripsat) => {
          const zapsat = () => {
            const vrat = CL.najednou(v, () => zapisKHypoteze(v, z.k, text1(), pripsat));
            stav(true);
            vratit = false;
            CL.zprava(`Test je zapsaný u ${z.k}.`, false, { text: 'Vrátit zpět', fn: () => { vrat(); if (karta.isConnected) stav(true); } });
          };
          if (hlavni) { nastavPatku(popis, zapsat); return; }                  // jediné vložení je v patce, kde je pořád vidět
          h('button', { type: 'button', text: popis }, akce).addEventListener('click', zapsat);
        };
        if (stejny) {
          const b = h('button', { type: 'button', text: 'Ukázat v listu' }, akce);
          b.addEventListener('click', () => { N.zavri(); Formular.ukaz(v, Formular.idDruhu(v, 'testy')); });
        } else if (!ted1) tl(`Vložit k hypotéze ${z.k}`, true, false);
        else { tl('Připsat za dosavadní text', false, true); tl('Nahradit dosavadní text', false, false); }
        if (fokus) (akce.querySelector('button') || hotovoTl).focus({ preventScroll: true });
      }
      inp.addEventListener('input', () => { z.p = inp.value; uloz(); stav(); });
      stav();
    }

    function podrobnosti(t) {
      const dl = h('div', { class: 'vt-popis' }, kVysledek);
      const radek = (nadpis) => { const r = h('section', { class: 'vt-radek' }, dl); h('h3', { text: nadpis }, r); return h('div', {}, r); };
      const ul = h('ul', {}, radek('Co musí platit'));
      for (const x of t.plati) h('li', { text: x }, ul);
      h('p', { text: t.jinak }, radek('Když to neplatí'));
      h('p', { text: t.efekt }, radek('Co uvést ve výsledcích'));
      const j = radek('V jamovi');
      if (t.kde) {
        h('p', { class: 'vt-cesta', text: t.kde[0] }, j);
        if (t.kde[1] && t.kde[1] !== t.kde[0]) h('p', { class: 'poznamka', text: `anglicky: ${t.kde[1]}` }, j);
      }
      if (t.volby) h('p', { text: t.volby }, j);
      const r = radek('V R');
      h('pre', { class: 'vt-kod', tabindex: '0', 'aria-label': 'Příkazy v R', text: t.r }, r);
      const kop = CL.tlacitko('Zkopírovat příkazy', 'kopirovat', r, 'male');
      kop.addEventListener('click', async () => { const ok = await CL.doSchranky(t.r); CL.zprava(ok ? 'Příkazy jsou ve schránce. Názvy proměnných nahraďte svými.' : 'Zkopírovat se nepodařilo. Označte text a zkopírujte ho ručně.', !ok); });
      if (t.model) h('p', { text: t.model }, radek('Jako lineární model'));
      kolikLidi(t, radek('Kolik lidí'));
    }

    /** Vazba na kalkulačku síly: prázdná se otevře s tímto testem, vyplněná se nemění. */
    function kolikLidi(t, kam) {
      const s = t.sila || {}, vKalk = s.t && window.Power && Power.tests.find((y) => y.id === s.t);
      const jiny = /kalkulačka (nemá|nepočítá)|^Kalkulačka/i.test(s.text || '');
      h('p', { text: [vKalk && !jiny ? `V kalkulačce síly testu tomu odpovídá volba „${vKalk.label}“.` : '', s.text || ''].filter(Boolean).join(' ') }, kam);
      if (!vKalk || !window.Sila) return;
      CL.tlacitkoNastroje('Otevřít kalkulačku', 'kalkulacka', kam).addEventListener('click', () => {
        const p = CL.stav[v].p, k = ted;
        if (!p) CL.nastavData(v, 'p', { test: s.t, ...(s.u ? { u: s.u } : {}), ...(s.ost ? { ost: s.ost } : {}) });
        Sila.silaTestu(v);
        if (p && p.test !== s.t) CL.zprava(`V kalkulačce je teď jiný test. K ${k} patří volba „${vKalk.label}“.`);
      });
    }

    /** U hypotézy s vybraným testem se otázky sbalí, aby byl test hned vidět. */
    function sbal(ano) {
      souhrn.hidden = !ano;
      kOtazky.hidden = ano;
      if (!ano) return;
      souhrn.innerHTML = '';
      h('p', { text: `Odpovědi: ${odpovediText(odpoved(ted))}.` }, souhrn);
      h('button', { type: 'button', class: 'male', text: 'Změnit odpovědi' }, souhrn).addEventListener('click', () => { sbal(false); kOtazky.querySelector('input:checked').focus(); });
    }
    function prekresli() { ukazHypotezy(); ukazZneni(); ukazOtazky(); ukazVysledek(); sbal(!!test(odpoved(ted))); }
    function prepni(k) { ted = k; prekresli(); }

    prekresli();
    N.otevri('Výběr testu', box, () => { if (vratit) CL.zprava(''); });
  }

  // ---------- příloha k tisku ----------
  /** Odpovědi jednou větou; možnosti, které dávají smysl jen vedle otázky, mají vlastní znění. */
  const ZNENI = { m: { n: 'každý člověk je v datech jednou', o: 'stejní lidé opakovaně', s: 'lidé ze společných tříd, týmů nebo od stejných terapeutů' },
    g: { 0: 'jedna skupina', r: 'skupiny vznikly náhodně', e: 'skupiny už existují' }, cx: { 2: 'dvě měření', 3: 'tři a víc měření' }, rx: { 2: 'dvě skupiny nebo podmínky', 3: 'tři a víc skupin nebo podmínek' } };
  function odpovediText(z) {
    const { a } = projdi(z);
    return otazky(a).filter(([k]) => k in a).map(([k, , volby]) => (ZNENI[k] || ZNENI[a.o + k] || {})[a[k]] || volby.find(([hodnota]) => hodnota === a[k])[1]).join('; ');
  }
  function priloha(v) {
    const radky = nacti(v).map((z) => [z, test(z)]).filter(([, t]) => t);
    if (!radky.length) return null;
    const s = h('section');
    h('h2', { text: 'Výběr testu' }, s);
    const tab = h('table', {}, s), hl = h('tr', {}, h('thead', {}, tab)), tb = h('tbody', {}, tab);
    for (const x of ['Hypotéza', 'Podle čeho', 'Test nebo model', 'Co uvést ve výsledcích']) h('th', { text: x }, hl);
    for (const [z, t] of radky) {
      const r = h('tr', {}, tb);
      for (const x of [z.k, odpovediText(z), nazevDoListu(t) + (z.p ? `: ${z.p.trim()}` : ''), t.efekt || '']) h('td', { text: x }, r);
    }
    return s;
  }

  // ---------- zdroje ----------
  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Výběr testu: předpoklady běžných testů a postup v jamovi.', 'Navarro, D. J., & Foxcroft, D. R. (2025). Learning statistics with jamovi: A tutorial for beginners in statistical analysis. Open Book Publishers.', 'https://doi.org/10.11647/OBP.0333'],
    ['Výběr testu: neparametrické testy a chí-kvadrát.', 'Coolican, H. (2019). Research methods and statistics in psychology (7th ed.). Routledge.', 'https://doi.org/10.4324/9781315201009'],
    ['Výběr testu: logistická regrese, počty a opakovaná měření.', 'Vittinghoff, E., Glidden, D. V., Shiboski, S. C., & McCulloch, C. E. (2005). Regression methods in biostatistics: Linear, logistic, survival, and repeated measures models. Springer.', 'https://doi.org/10.1007/b138825'],
    ['Výběr testu: Welchův t-test jako výchozí.', 'Delacre, M., Lakens, D., & Leys, C. (2017). Why psychologists should by default use Welch’s t-test instead of Student’s t-test. International Review of Social Psychology, 30(1), 92–101.', 'https://doi.org/10.5334/irsp.82'],
    ['Výběr testu: kontrola počátečního skóre, nebo srovnání změn.', 'van Breukelen, G. J. P. (2006). ANCOVA versus change from baseline: More power in randomized studies, more bias in nonrandomized studies. Journal of Clinical Epidemiology, 59(9), 920–925.', 'https://doi.org/10.1016/j.jclinepi.2006.02.007'],
    ['Výběr testu a kalkulačka: počet lidí pro ANCOVA.', 'Borm, G. F., Fransen, J., & Lemmens, W. A. J. G. (2007). A simple sample size formula for analysis of covariance in randomized clinical trials. Journal of Clinical Epidemiology, 60(12), 1234–1238.', 'https://doi.org/10.1016/j.jclinepi.2007.02.006'],
    ['Výběr testu: t-test, ANOVA a ANCOVA jako lineární model.', 'Judd, C. M., McClelland, G. H., & Ryan, C. S. (2017). Data analysis: A model comparison approach to regression, ANOVA, and beyond (3rd ed.). Routledge.', 'https://doi.org/10.4324/9781315744131'],
    ['Výběr testu: mediace a moderace.', 'Hayes, A. F. (2022). Introduction to mediation, moderation, and conditional process analysis: A regression-based approach (3rd ed.). Guilford Press.', ''],
    ['Výběr testu: smíšené modely.', 'Brown, V. A. (2021). An introduction to linear mixed-effects modeling in R. Advances in Methods and Practices in Psychological Science, 4(1).', 'https://doi.org/10.1177/2515245920960351'],
    ['Výběr testu: náhodné sklony ve smíšených modelech.', 'Heisig, J. P., & Schaeffer, M. (2019). Why you should always include a random slope for the lower-level variable involved in a cross-level interaction. European Sociological Review, 35(2), 258–279.', 'https://doi.org/10.1093/esr/jcy053'],
    ['Výběr testu: rozdíly mezi lidmi a změny uvnitř nich.', 'Hoffman, L. (2015). Longitudinal analysis: Modeling within-person fluctuation and change. Routledge.', 'https://doi.org/10.4324/9781315744094'],
    ['Výběr testu: kolik lidí potřebuje interakce.', 'Gelman, A., Hill, J., & Vehtari, A. (2020). Regression and other stories. Cambridge University Press.', 'https://doi.org/10.1017/9781139161879'],
    ['Výběr testu: odhad CFA podle počtu stupňů odpovědi.', 'Rhemtulla, M., Brosseau-Liard, P. É., & Savalei, V. (2012). When can categorical variables be treated as continuous? A comparison of robust continuous and categorical SEM estimation methods under suboptimal conditions. Psychological Methods, 17(3), 354–373.', 'https://doi.org/10.1037/a0029315'],
    ['Výběr testu: invariance měření u položek s málo stupni.', 'Wu, H., & Estabrook, R. (2016). Identification of confirmatory factor analysis models of different levels of invariance for ordered categorical outcomes. Psychometrika, 81(4), 1014–1045.', 'https://doi.org/10.1007/s11336-016-9506-0']);

  N.registruj({ verze: 'q', text: 'Výběr testu', ikona: 'rozcestnik', akce: (v) => otevriVyber(v), poradi: 55,
    kotva: (v) => Formular.idDruhu(v, 'testy'),
    vysledek: (v) => { const m = nacti(v).filter((z) => test(z)); return m.length === 1 ? `${m[0].k}: ${test(m[0]).nazev}` : m.length ? `vybráno pro ${m.map((z) => z.k).join(', ')}` : ''; } });
  CL.modul({ init() { Tisk.priloha((v) => (v === 'q' ? priloha(v) : null)); } });
  return { otevri: otevriVyber, uzel, test, otazky, projdi, hypotezy, vListu };
})();
