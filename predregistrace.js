/* Koncept předregistrace (kvantitativní verze): osm otázek AsPredicted (verze otázek 2.00), odpovědi se dají převzít z listu.
   Stav: CL.stav[v].r = { a: [8 odpovědí], z?: [8 otisků textu z listu, ke kterému se odpověď psala, '' = neznámý] }.
   Podle otisku stránka pozná, že se list od té doby změnil. Odpověď se nikdy nepřepíše sama.
   Styly jsou v casti/mereni.css. */
'use strict';
window.Predregistrace = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { najdi, vstupPodle, policko, polePodleKlice, hodnota } = N;

  const PREREG = [
    ['Byla už pro tuto studii sebrána nějaká data?', 'Have any data been collected for this study already?'],
    ['Jaká je hlavní výzkumná otázka nebo testovaná hypotéza?', "What's the main question being asked or hypothesis being tested in this study?"],
    ['Popište hlavní závislé proměnné a jak je budete měřit.', 'Describe the key dependent variable(s) specifying how they will be measured.'],
    ['Kolik bude podmínek a jak se do nich rozdělí participanti?', 'How many and which conditions will participants be assigned to?'],
    ['Popište přesně, jaké analýzy provedete k hlavní otázce nebo hypotéze.', 'Specify exactly which analyses you will conduct to examine the main question/hypothesis.'],
    ['Popište přesně, jak určíte a ošetříte odlehlé hodnoty a podle jakých pravidel vyřadíte pozorování.',
      'Describe exactly how outliers will be defined and handled, and your precise rule(s) for excluding observations.'],
    ['Kolik pozorování sesbíráte, nebo co určí velikost vzorku? Rozhodnutí nemusíte zdůvodňovat, ale popište přesně, jak počet určíte.',
      'How many observations will be collected or what will determine sample size? No need to justify decision, but be precise about exactly how the number will be determined.'],
    ['Chcete předregistrovat ještě něco dalšího (například vedlejší analýzy, proměnné sbírané pro explorační účely, neobvyklé analýzy)?',
      'Anything else you would like to pre-register? (e.g., secondary analyses, variables collected for exploratory purposes, unusual analyses planned?)'],
  ];
  const POCET = PREREG.length;

  // ---------- co je k otázkám v listu ----------
  /** Osm textů složených z vyplněných polí listu, každý údaj na svém řádku s popiskem; '' když v listu nic není. */
  function zListu(v) {
    const role = (CL.D.role && CL.D.role[v]) || {};
    const prvek = (jmeno) => CL.prvky[v].get(role[jmeno]);
    const patri = (e) => !!e && CL.patri(v, e.id);        // vyplněné z jiného designu, než je označený, do odpovědí nejde
    const jen = (e) => (patri(e) ? hodnota(v, e) : '');
    const text = (jmeno) => jen(prvek(jmeno));
    const vstup = (label) => jen(vstupPodle(v, label));
    const pole = (re) => jen(polePodleKlice(v, re));
    const ma = (e) => patri(e) && CL.stav[v].c.has(e.id);
    const ano = (jmeno) => ma(prvek(jmeno));
    /** Zaškrtnuté možnosti podle jmen rolí, slovy z listu. */
    const volby = (...jmena) => jmena.filter(ano).map((j) => prvek(j).text).join(', ');
    /** Zaškrtnuté možnosti jednoho řádku listu podle jeho popisku. */
    const radekVoleb = (popisek) => [...CL.prvky[v].values()].filter((e) => e.k === 'check' && (e.popisek || '').startsWith(popisek) && ma(e)).map((e) => e.text).join(', ');
    /** Řádky „Popisek: hodnota“ jen z toho, co je vyplněné; popisek '' = hodnota sama, víc řádků začíná pod popiskem. */
    const radky = (...dvojice) => dvojice.filter(([, t]) => t).map(([p, t]) => (p ? `${p}:${t.includes('\n') ? '\n' : ' '}${t}` : t)).join('\n');

    /** Konstrukt a nástroj po řádcích. Když počty řádků nesedí, nechá obě pole vcelku, aby dvojice nespojila špatně. */
    function mereni(co, popisek) {
      const k = pole(new RegExp(`^Měření – ${co} – konstrukt`)), n = pole(new RegExp(`^Měření – ${co} – nástroj`));
      const kr = k.split('\n').map((x) => x.trim()).filter(Boolean), nr = n.split('\n').map((x) => x.trim()).filter(Boolean);
      if (!kr.length || !nr.length || kr.length !== nr.length) return radky([popisek, k], [k ? 'Nástroj' : popisek, n]);
      // řádek vložený z Měřicích nástrojů konstrukt už obsahuje: „osamělost: UCLA-3“
      const dvojice = kr.map((x, i) => { const bez = x.replace(/ \([^()]*\)$/, ''); return nr[i].startsWith(bez) ? nr[i].replace(bez, x) : `${x}: ${nr[i]}`; });
      return dvojice.length === 1 ? dvojice[0] : dvojice.join('\n');
    }
    /** Nástroje daných rolí z okna Měřicí nástroje, když je pole v listu prázdné. */
    const zNastroju = (...jake) => Mereni.nacti(v).filter((x) => jake.includes(x.role)).map((x) => [x.konstrukt, [x.nazev, Mereni.kratkaCitace(x.zdroj)].filter(Boolean).join(', '),
      x.skala].map((t) => t.trim()).filter(Boolean).join(': ')).filter(Boolean).join('\n');

    const prevzata = ano('data-prevzata') && radky(['Používám převzatá data', volby('data-dokumentace', 'data-verejne', 'data-projekt') || 'ano'],
      ['Kdo, kdy a k čemu data sbíral', text('data-puvod')], ['Kdo mi data poskytne a za jakých podmínek', text('data-pristup')], ['V jaké podobě je dostanu', text('data-podoba')]);

    const otazka = radky(['', pole(/^Hlavní otázka/)], ['', pole(/^Hypotézy/)]);

    const zavisle = radky(['', mereni('Závislá proměnná', 'Závislá proměnná') || zNastroju('zp')], ['Skóre a reliabilita', text('skore')],
      ['Součástí měření je i', volby('m-test', 'm-uloha', 'm-pristroj', 'm-posuzovatel', 'otevrene')], ['Skóre testu a kdo testuje', text('test-skore')],
      ['Počet pokusů v každé podmínce na člověka', text('pokusy')],
      ['Ověřovaný nástroj', text('val-nastroj') || zNastroju('over')], ['Ověřuji', volby('val-novy', 'val-preklad', 'val-zkracena', 'val-populace')], ['Počet položek', text('val-polozky')],
      ['Konstrukt a očekávaná struktura', text('val-konstrukt')], ['Srovnávací nástroje, skupiny a kritérium', text('val-srovnani') || zNastroju('srov')]);

    const podminky = radky(['Design', [[radekVoleb('Design'), text('design-jiny')].filter(Boolean).join(': '), ano('pilot') && 'pilotní studie'].filter(Boolean).join(', ')],
      ['Podle čeho poznám, kdo do které skupiny patří', text('skupiny-kriterium')], ['Skupiny páruji podle', ano('paruji') ? text('paruji-podle') : ''],
      ['Skupiny a měření', radekVoleb('Skupiny a měření')], ['Podmínky', text('exp-podminky')], ['Počet podmínek', text('exp-pocet')],
      ['Srovnávací podmínka', volby('exp-srov-bez', 'exp-srov-jina', 'exp-srov-uroven', 'exp-srov-zadna')],
      ['Kolika podmínkami projde jeden člověk', volby('exp-mezi', 'exp-uvnitr', 'exp-smisene')], ['Jak se participanti do podmínek dostanou', text('exp-prirazeni')],
      ['Zařazuji celé třídy, skupiny nebo pracoviště', ano('exp-celky') ? (text('exp-celky-n') ? `v každé podmínce ${text('exp-celky-n')}` : 'ano') : ''],
      ['Pořadí podmínek', volby('exp-poradi-vyvazene', 'exp-poradi-nahodne', 'exp-poradi-stejne')],
      ['Kdo neví, o kterou podmínku jde', volby('exp-nevi-participanti', 'exp-nevi-sber', 'exp-nevi-hodnoceni', 'exp-nevi-nikdo')],
      ['Obsah intervence a kontrolní skupina', text('intervence-obsah')], ['Kdy měřím a proč právě tehdy', text('cas-odstupy')], ['Podle čeho v datech poznám záznamy téhož člověka a kolika lidem některé měření chybí', text('cas-kod-data')], ['Deník', ano('cas-denik') || text('denik-schema') ? text('denik-schema') || 'ano' : '']);

    const analyza = radky(['', jen(najdi(v, (e) => e.druh === 'testy' || /^Analýza – linka 1$/.test(e.key || '')))],
      ['Kontrolované proměnné', vstup('kontroluji (podle DAG)')],
      ['Co mezi podmínkami srovnám', volby('exp-dvojice-vse', 'exp-dvojice-vybrane', 'exp-interakce')], ['Korekce na počet srovnání', text('exp-korekce')],
      ['Faktorová analýza', volby('val-efa', 'val-cfa', 'val-oddelene', 'val-rozdeleni')], ['Metoda odhadu', text('val-estimator')],
      ['Důkazy validity', volby('val-d-obsah', 'val-d-procesy', 'val-d-struktura', 'val-d-vztahy', 'val-d-skupiny', 'val-d-kriterium', 'val-d-invariance')],
      ['Invarianci ověřím', text('val-inv-skupiny')], ['Reliabilita', volby('val-r-konzistence', 'val-r-retest', 'val-r-hodnotitele')], ['Odstup mezi měřeními a proč takový', text('val-odstup')], ['Jak spojím obě měření téhož člověka', text('val-kod')],
      ['Podle čeho model přijmu', text('val-kriteria')], ['Slabé položky', text('val-slabe')], ['Program', text('program')]);

    // pole o vyřazení: podle role, dokud ji obsah listu nemá, podle textu
    const vyrazeniPole = prvek('vyrazeni-pravidla') || najdi(v, (e) => e.k === 'field' && (e.label || '').trim() === 'Koho vyřadím a co udělám s chybějícími a odlehlými hodnotami');
    const vyrazeni = radky(['', jen(vyrazeniPole)], ['Kolik použitelných pokusů nebo záznamu musí člověk mít', text('pokusy-min')],
      ['Zpracování záznamu a co z něj vyřadím', text('signal')]);

    let vypocet = '';
    try { vypocet = Sila.nesedi(v) ? '' : Sila.vety(v).join(' '); } catch (_) { vypocet = ''; }      // výpočet jen k číslům, která v listu opravdu jsou
    const proc = [...['výpočet síly testu', 'podle literatury', 'kolik seženu'].map((t) => policko(v, t)), prvek('presnost')].filter(ma).map((e) => e.text).join(', ');
    const pocet = radky(['Plánovaný počet participantů', vstup('počet n =')], ['Proč tolik', proc], ['Jak přesný odhad potřebuji', text('presnost-kolik')],
      ['Velikost efektu', vypocet ? '' : vstup('velikost efektu')], ['Výpočet síly testu', vypocet], ['Z čeho odhad efektu vychází', vypocet.includes(text('zdroj-efektu')) ? '' : text('zdroj-efektu')],
      ['Kolik lidí potřebuje každá analýza', text('val-n-analyzy')], ['Kolik lidí asi nedokončí všechna měření', text('cas-ubytek') && text('cas-ubytek').replace(/^\d+$/, '$& %')], ['Kdy sběr ukončím', text('konec')], ['Koho zkoumám', pole(/^Vzorek – kdo/)],
      ['Výběr', volby('vyber-nahodny', 'vyber-kvotni', 'vyber-prilezitostny', 'vyber-samovyber', 'vyber-snehova')], ['Ve vzorku', volby('nezletili', 'skupinove')],
      ['Kde a jak participanty oslovím', text('oslovim')], ['Způsob sběru', vstup('způsob sběru (online, papír, osobně…)')], ['Počet tříd, škol nebo týmů', text('trid-pocet')]);

    const dalsi = radky(['Průzkumné (explorační) analýzy', text('pruzkumne')], ['Jak vyhodnotím otevřené odpovědi', text('otevrene-postup')],
      ['Ověření manipulace', text('exp-overeni')], ['Kvalitativní část', ano('smis-je') ? [volby('smis-soubezne', 'smis-kvant-prvni', 'smis-kval-prvni') || text('smis-jine'),
        volby('smis-lide-stejni', 'smis-lide-vybrani', 'smis-lide-jini')].filter(Boolean).join(', ') || 'ano' : ''],
      ['Otázka, na kterou odpoví až obě části dohromady', text('smis-otazka')], ['Kde a jak výsledky obou částí spojím', text('smis-spojeni')]);
    const ostatni = mereni('Prediktory', 'Prediktory a kontrolované proměnné') || zNastroju('pred', 'kontr', 'jina');

    return [prevzata || '', otazka, zavisle, podminky, analyza, vyrazeni, pocet,
      [dalsi, ostatni && `Prediktory a kontrolované proměnné, jak je měřím:\n${ostatni.replace(/^Prediktory a kontrolované proměnné:\s/, '')}`].filter(Boolean).join('\n')];
  }

  /** Upozornění k otázkám podle listu: { číslo otázky od nuly: text }. */
  function poznamky(v) {
    const out = {};
    const stav = ['sběr', 'analýza', 'psaní'].filter((t) => { const e = policko(v, t); return e && CL.stav[v].c.has(e.id); });
    if (stav.length) out[0] = `V listu máte označený stav „${stav.join('“ a „')}“. Do odpovědi patří, kolik dat je sebraných ve chvíli, kdy předregistraci odesíláte.`;
    const pole = (druh) => CL.stav[v].t[Formular.idDruhu(v, druh)] || '', { hs, chybi: bez } = Kontrola.bezTestu(pole('hypotezy'), pole('testy'));
    if (hs.length > 1 && bez.length) out[4] = `V plánu analýzy v listu chybí test pro ${bez.join(', ')}.`;
    return out;
  }

  // ---------- čtení a ukládání (data mohou být z cizího odkazu) ----------
  const jenText = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
  const osm = (x) => Array.from({ length: POCET }, (_, i) => jenText(Array.isArray(x) ? x[i] : ''));
  function nacti(v) { const r = CL.stav[v].r; return { a: osm(r && r.a), z: osm(r && r.z) }; }
  const rovnat = (t) => t.replace(/\s+/g, ' ').trim();
  /** Krátký otisk textu (FNV-1a), stačí k poznání, že se text změnil. */
  function otisk(t) {
    let x = 2166136261;
    for (const zn of rovnat(t)) x = Math.imul(x ^ zn.codePointAt(0), 16777619) >>> 0;
    return x.toString(36).slice(-5);
  }

  const roste = (ta) => { const d = ta.closest('dialog'), y = d ? d.scrollTop : 0; Formular.roztahni(ta); if (d) d.scrollTop = y; };

  // ---------- okno nástroje ----------
  function predregistrace(v) {
    const data = nacti(v), list = zListu(v), pozn = poznamky(v);
    const karty = [];                                // { ta, listBox, ukazany } podle otázek
    let vratit = false;                              // je vidět oznámení s tlačítkem Vrátit
    const uloz = N.prubezne(() => {
      const a = data.a.map((x) => x.trim()), z = data.z.map((x, i) => (a[i] ? x : ''));
      CL.nastavData(v, 'r', !a.some(Boolean) ? null : z.some(Boolean) ? { a, z } : { a });
    });

    const box = h('div', { class: 'prg-okno' });
    h('p', { class: 'poznamka', text: 'Osm otázek formuláře AsPredicted (aspredicted.org, verze otázek 2.00). Text pro AsPredicted nebo OSF se píše anglicky, ' +
      'tady si odpovědi připravíte česky.' }, box);
    const mimo = Metoda.vetaMimoDesign(v);
    if (mimo) h('p', { class: 'poznamka', text: mimo }, box);
    const hlava = h('div', { class: 'prg-hlava' }, box);
    const pocet = h('span', { class: 'prg-pocet', role: 'status' }, hlava);
    const doplnit = CL.tlacitko('Doplnit prázdné odpovědi z listu', 'plus', hlava);

    /** Vztah odpovědi a listu: '' nic k řešení, 'prazdna' list má text a odpověď chybí, 'vlastni' odpověď psaná se znalostí
        dnešního listu, 'zmena' list se od napsání odpovědi změnil, 'jina' liší se a neví se, co bylo dřív. */
    function vztah(i) {
      const a = rovnat(data.a[i]), l = rovnat(list[i]);
      if (!l || a === l) return '';
      if (!a) return 'prazdna';
      return data.z[i] === otisk(l) ? 'vlastni' : data.z[i] ? 'zmena' : 'jina';
    }
    const POPIS = { prazdna: 'V listu je k tomu:', vlastni: 'Odpověď se od listu liší.', zmena: 'List se od napsání odpovědi změnil. Teď je v něm:', jina: 'V listu je teď něco jiného.' };

    function ukazList(i) {
      const k = karty[i], druh = vztah(i);
      if (k.druh === druh) return;
      const melFokus = k.listBox.contains(document.activeElement);
      if (k.druh === undefined || druh === 'prazdna' || druh === 'zmena') k.ukazany = druh === 'prazdna' || druh === 'zmena';
      k.druh = druh;
      vykresliList(i);
      if (melFokus) k.ta.focus({ preventScroll: true });
    }
    function vykresliList(i) {
      const k = karty[i], b = k.listBox;
      b.innerHTML = '';
      b.className = 'prg-list' + (k.druh && k.ukazany ? ' cely' : '') + (k.druh === 'zmena' ? ' zmena' : '');
      if (!k.druh) return;
      if (k.ukazany) {
        h('div', { class: 'prg-list-radek prg-list-popis', text: k.druh === 'jina' || k.druh === 'vlastni' ? 'V listu je:' : POPIS[k.druh] }, b);
        h('p', { class: 'prg-list-text', text: list[i] }, b);
      }
      const r = h('div', { class: 'prg-list-radek' }, b);
      if (!k.ukazany) h('span', { text: POPIS[k.druh] }, r);
      const tl = (t, popis, fn, trida = 'odkazove') => {
        const x = h('button', { type: 'button', class: trida, text: t, 'aria-label': `${t}: ${popis} ${i + 1}` }, r);
        x.addEventListener('click', fn);
        return x;
      };
      const prepni = () => { k.ukazany = !k.ukazany; vykresliList(i); b.querySelector('[data-prepni]').focus({ preventScroll: true }); };
      tl('Převzít z listu', 'odpověď', () => prevzit(i), 'male');
      if (k.druh !== 'prazdna') tl(k.ukazany ? 'Skrýt text z listu' : 'Ukázat text z listu', 'otázka', prepni).dataset.prepni = '1';
      if (k.druh === 'zmena' || k.druh === 'jina') {
        tl('Nechat svou odpověď', 'odpověď', () => { data.z[i] = otisk(list[i]); uloz(); k.ukazany = false; ukazList(i); });
      }
    }

    function nastav(i, text, z) {
      data.a[i] = karty[i].ta.value = text;
      data.z[i] = z;
      roste(karty[i].ta);
      ukazList(i);
    }
    function prevzit(i) {
      const puvodni = data.a[i], puvodniZ = data.z[i], text = list[i];
      nastav(i, text, otisk(text));
      zmena();
      karty[i].ta.focus({ preventScroll: true });
      karty[i].ta.closest('.prg-otazka').scrollIntoView({ block: 'nearest' });
      if (!puvodni.trim()) return;
      nabidniVratit(`Odpověď ${i + 1} je přepsaná textem z listu.`, () => {
        if (data.a[i] !== text) return;                        // mezitím upravená
        nastav(i, puvodni, puvodniZ);
        karty[i].ta.focus({ preventScroll: true });
      });
    }
    function nabidniVratit(text, fn) {
      vratit = true;
      CL.zprava(text, false, { text: 'Vrátit zpět', fn: () => { vratit = false; if (box.isConnected) { fn(); zmena(); } } });
    }

    function ukazSouhrn() {
      const p = data.a.filter((x) => x.trim()).length, jde = list.filter((t, i) => t && !data.a[i].trim()).length;
      pocet.textContent = `Vyplněno ${p} z ${POCET}`;
      doplnit.hidden = !jde;
      for (const b of kopie) b.disabled = !p;
    }
    function zmena() { uloz(); ukazSouhrn(); }

    PREREG.forEach(([cz, en], i) => {
      const d = h('div', { class: 'prg-otazka' }, box), id = `prg-${i}`;
      const lab = h('label', { for: id }, d);
      h('span', { text: `${i + 1}.` }, lab);
      h('span', { text: cz }, lab);
      const telo = h('div', { class: 'prg-telo' }, d);
      h('p', { class: 'poznamka', lang: 'en', id: `${id}-en`, text: en }, telo);
      const ta = h('textarea', { id, rows: 2, spellcheck: 'true', 'aria-describedby': `${id}-en` }, telo);
      ta.value = data.a[i];
      if (pozn[i]) h('p', { class: 'upozorneni-otazky', text: pozn[i] }, telo);
      const listBox = h('div', { class: 'prg-list' }, telo);
      karty.push({ ta, listBox, druh: undefined, ukazany: false });
      ta.addEventListener('input', () => {
        const pred = karty[i].druh;
        data.a[i] = ta.value;
        // píše se s dnešním listem před očima; hlášený rozdíl zůstane, dokud ho člověk nevyřeší
        if (!ta.value.trim()) data.z[i] = ''; else if (pred !== 'zmena' && pred !== 'jina' && list[i]) data.z[i] = otisk(list[i]);
        roste(ta);
        ukazList(i);
        zmena();
      });
    });

    const kop = h('div', { class: 'prg-kopie' }, box);
    h('h3', { text: 'Zkopírovat jako text' }, kop);
    h('p', { class: 'poznamka', text: 'Odpovědi se zkopírují tak, jak jsou, bez překladu.' }, kop);
    const radekKopii = h('div', { class: 'dialog-tlacitka' }, kop);
    const kopie = [false, true].map((anglicky) => {
      const b = CL.tlacitko(anglicky ? 'S anglickými otázkami' : 'S českými otázkami', 'kopirovat', radekKopii);
      b.addEventListener('click', async () => {
        const text = PREREG.map(([cz, en], i) => `${i + 1}) ${anglicky ? en : cz}\n${data.a[i].trim() || '–'}`).join('\n\n');
        if (await CL.doSchranky(text)) CL.zprava('Předregistrace je zkopírovaná.'); else CL.zprava('Kopírování se nepodařilo.', true);
      });
      return b;
    });
    const pata = h('div', { class: 'lista-akci' }, box);
    h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata).addEventListener('click', () => N.zavri());

    doplnit.addEventListener('click', () => {
      const doplnene = [];
      list.forEach((t, i) => { if (t && !data.a[i].trim()) { nastav(i, t, otisk(t)); doplnene.push(i); } });
      zmena();
      if (!doplnene.length) return;
      karty[doplnene[0]].ta.focus({ preventScroll: true });
      karty[doplnene[0]].ta.closest('.prg-otazka').scrollIntoView({ block: 'nearest' });
      nabidniVratit(`Z listu ${doplnene.length === 1 ? 'je doplněná' : doplnene.length < 5 ? 'jsou doplněné' : 'je doplněných'} ${CL.tvar(doplnene.length, 'odpověď', 'odpovědi', 'odpovědí')}.`, () => {
        for (const i of doplnene) if (data.a[i] === list[i]) nastav(i, '', '');
        karty[doplnene[0]].ta.focus({ preventScroll: true });
      });
    });

    PREREG.forEach((_, i) => ukazList(i));
    ukazSouhrn();
    const roztahniVse = () => karty.forEach((k) => roste(k.ta));
    N.otevri('Koncept předregistrace', box, () => {
      window.removeEventListener('resize', roztahniVse);
      if (vratit) CL.zprava('');                     // tlačítko Vrátit by patřilo k zavřenému oknu
    });
    window.addEventListener('resize', roztahniVse);
    roztahniVse();
  }

  // ---------- příloha k tisku: jen zodpovězené otázky ----------
  function prilohaPrereg(v) {
    const { a } = nacti(v);
    if (!a.some((x) => x.trim())) return null;
    const s = h('section');
    h('h2', { text: 'Koncept předregistrace (otázky AsPredicted 2.00)' }, s);
    PREREG.forEach(([cz], i) => {
      if (!a[i].trim()) return;
      h('p', { class: 'prg-tisk-otazka', text: `${i + 1}. ${cz}` }, s);
      h('p', { class: 'prg-tisk-odpoved', text: a[i].trim() }, s);
    });
    return s;
  }

  N.registruj({ verze: 'q', text: 'Koncept předregistrace', ikona: 'dokument', akce: predregistrace, poradi: 60,
    kotva: (v) => (najdi(v, (e) => /^Analýza – linka 1$/.test(e.key || '')) || {}).id,
    vysledek: (v) => { const p = nacti(v).a.filter((x) => x.trim()).length; return p ? `${CL.tvar(p, 'odpověď', 'odpovědi', 'odpovědí')} z ${POCET}` : ''; } });
  CL.modul({ init() { Tisk.priloha(prilohaPrereg, 'Koncept předregistrace'); } });
  return { predregistrace, zListu, nacti, otisk };
})();
