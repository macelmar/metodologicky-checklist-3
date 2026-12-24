/* Výstupy ke čtení: „Přehled listu“ (všechny verze) a „Otázky k obhajobě“ (když je ve Stavu označené psaní).
   Přehled skládá jen to, co je v listu: hlavička, Návaznost (jak na sebe části plánu navazují), list jako dokument
   (vyplněná pole, nevyplněná v jednom řádku, body, otevřené komentáře) a upozornění kontroly. Nic neukládá.
   Stejný obsah se vykreslí dvakrát: v okně s odkazy na místa v listu (o.zivy = true) a jako prostý text pro tisk
   (Prehled.sekce(v)). Tisk okna má vlastní cestu: sekce se vloží do #tisk > .tisk-okno a protokol se při něm skryje.
   Poznámky k otázkám k obhajobě jsou jen v paměti stránky, do listu ani do odkazu se nedostanou. */
'use strict';
window.Prehled = (function () {
  const { D, h } = CL;
  const N = window.Nastroje;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const dagInfo = {};                              // verze → výsledek analýzy DAGu (událost dag-analyza)
  const misto = {};                                // list → kde v okně člověk skončil, když skočil do listu
  const STAV = ['bzpar', 'jlxr3', 'ni6v0', 'z6bft'];   // plán, sběr, analýza, psaní
  const ROLE_KOMENTARE = { v: 'vedoucí', a: 'autor/ka listu' };

  // ---------- čtení stavu (data z odkazu můžou mít špatné typy) ----------
  const txt = (v, id) => (CL.stav[v].t[id] || '').trim();
  const ma = (v, id) => CL.stav[v].c.has(id);
  const role = (v, jmeno) => (D.role[v] || {})[jmeno];
  const str = (x) => (typeof x === 'string' ? x.trim() : typeof x === 'number' ? String(x) : '');
  const objekty = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
  const radky = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);
  const cislo = (v, id) => Kontrola.pocet(txt(v, id));                                       // počty čte stejně jako kontrola listu
  const oddilVidet = (v, id) => { const o = D.listy[v].oddily.find((x) => x.id === id); return !!o && CL.viditelny(v, o); };
  const popisVolby = (v, id) => (CL.prvky[v].get(id) || {}).text || '';
  const zaskrtnute = (v, ids) => ids.filter((id) => ma(v, id)).map((id) => popisVolby(v, id));
  /** Zaškrtnuté možnosti podle jmen z D.role, slovy. */
  const volbyRoli = (v, ...jmena) => zaskrtnute(v, jmena.map((j) => role(v, j)).filter(Boolean)).join(', ');
  const bezKonce = (t) => (t || '').replace(/[:=\s]+$/, '');
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const male = (t) => (/^.\p{Lu}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));   // DAG zůstane DAG
  const otevreneKomentare = (v, ids) => CL.stav[v].k.filter((c) => !c.z && (!ids || ids.includes(c.a)));

  function graf(v) {
    const kod = CL.stav[v].g;
    if (!kod) return null;
    try { const r = Dag.parse(kod); return r.graf || null; } catch (_) { return null; }
  }
  /** Tematická mapa (data čistí Mapa.nacti), nebo null. */
  function mapaTemat(v) { const m = Mapa.nacti(v); return m.u.length ? m : null; }

  // ---------- proměnné v DAGu a nástroje: shoda podle začátků slov, jen jako návrh ----------
  const VYCPAVKY = new Set(['na', 'do', 've', 'se', 'pro', 'pri', 'od', 'po', 'za', 'ke', 'ze', 'the', 'and', 'of']);
  const zjednodus = (t) => t.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const slova = (t) => zjednodus(t).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !VYCPAVKY.has(w)).slice(0, 2000);
  /** Dvě slova patří k sobě, když mají společný začátek aspoň ze dvou třetin kratšího z nich (spánek, spánku). */
  function podobna(a, b) {
    if (a === b) return true;
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n >= Math.max(3, Math.ceil(0.65 * Math.min(a.length, b.length)));
  }
  /** Je proměnná z DAGu zmíněná v textu? Všechna její slova, u tří a víc slov dvě třetiny. */
  function shoda(nazev, text) {
    const co = slova(nazev), kde = slova(text);
    if (!co.length || !kde.length) return false;
    const spojene = co.join('');
    // název psaný dohromady (CasNaInstagramu, PHQ9): stejná písmena od začátku některého slova
    if (spojene.length >= 4 && kde.some((_, i) => kde.slice(i, i + 8).join('').startsWith(spojene))) return true;
    const n = co.filter((w) => kde.some((x) => podobna(w, x))).length;
    return n >= (co.length <= 2 ? co.length : Math.ceil(co.length * 2 / 3));
  }
  /** Nástroje z okna Měřicí nástroje, potom z polí Měření: [{ co, cim, zp: závislá proměnná, z: odkud }]. */
  function nastroje(v) {
    const m = CL.stav[v].m;
    const out = objekty(m && m.n).map((x) => ({ co: str(x.konstrukt), cim: str(x.nazev), zp: x.role === 'zp', z: 'm' })).filter((x) => x.cim);
    for (const [k, n, zp] of [['ak5wy', '6x8dh', true], ['sfznq', 'axcqp', false]]) {
      const co = radky(txt(v, k)), cim = radky(txt(v, n));
      if (!cim.length) continue;
      if (co.length === cim.length) co.forEach((x, i) => out.push({ co: x, cim: cim[i], zp, z: 'l' }));
      else if (zp || cim.length === 1) out.push({ co: co.join(' '), cim: cim.join(', '), zp, z: 'l' });
      else cim.forEach((x) => out.push({ co: '', cim: x, zp, z: 'l' }));
    }
    return out;
  }
  /** Čím se proměnná měří; '' když se nic nenajde. */
  function cim(uzel, seznam, jedinaY) {
    for (const z of ['m', 'l']) {
      const moje = seznam.filter((x) => x.z === z);
      const nasel = moje.filter((x) => shoda(uzel.name, x.co) || shoda(uzel.name, x.cim));
      if (nasel.length) return [...new Set(nasel.map((x) => x.cim))].slice(0, 2).join('; ');
      const zp = moje.filter((x) => x.zp);
      if (jedinaY && uzel.role.has('outcome') && zp.length === 1) return zp[0].cim;
    }
    return '';
  }
  const ROLE_UZLU = [['exposure', 'prediktor'], ['outcome', 'závislá proměnná'], ['adjusted', 'kontrolovaná'], ['latent', 'neměřená'], ['selected', 'určuje, kdo je ve vzorku']];
  const roleUzlu = (u) => ROLE_UZLU.filter(([r]) => u.role.has(r)).map(([, t]) => t).join(', ');
  const poradiUzlu = (u) => { const i = ROLE_UZLU.findIndex(([r]) => u.role.has(r)); return i < 0 ? 9 : i; };

  // ---------- skoky z okna do listu ----------
  const klicListu = (v) => v + CL.stav[v].i;
  const obsahOkna = () => document.getElementById('nastroj-dialog');
  function odejdi(v, id) { misto[klicListu(v)] = { y: obsahOkna().scrollTop, id }; N.zavri(); }
  /** Zavře okno a ukáže místo v listu; skočí se hned, plynulý posun přes celý list by trval. */
  function doListu(v, id, fokus) {
    odejdi(v, id);
    Formular.ukaz(v, id, fokus);
    Formular.kotva(v, id).scrollIntoView({ behavior: 'instant', block: 'center' });
  }
  /** Tlačítko do oznámení, které okno zase otevře. Fokus jde nejdřív do pole v listu: tlačítko v oznámení zmizí a po zavření okna by neměl kam. */
  function zpatky(v, id, text = 'Zpět do přehledu', znovu = otevri) {
    return { text, fn: () => {
      const k = Formular.kotva(v, id), f = k && (k.querySelector('textarea, input') || k.querySelector('button'));
      if (f) f.focus({ preventScroll: true });
      znovu(v);
    } };
  }
  function jdi(v, id, text, znovu) {
    doListu(v, id, true);
    setTimeout(() => CL.zprava('Tady to je v listu.', false, zpatky(v, id, text, znovu)), 60);
  }
  /** Text, který v okně vede na místo v listu; v tisku obyčejný text. */
  function skok(o, rodic, id, text, trida = '') {
    const zivy = o.zivy && id && Formular.kotva(o.v, id);
    const el = h(zivy ? 'button' : 'span', { type: zivy ? 'button' : null, class: `pr-skok ${trida}`.trim(), 'data-skok': zivy ? id : null, title: zivy ? 'Ukázat v listu' : null, text }, rodic);
    if (zivy) el.addEventListener('click', () => jdi(o.v, id));
    return el;
  }
  const chybi = (o, rodic, id, text = 'chybí') => skok(o, rodic, id, text, 'pr-chybi');
  /** Vedoucí mohou komentovat přímo z přehledu: okno se zavře, komentář se píše u pole a po uložení se nabídne návrat. */
  function komentovat(o, rodic, id, popis) {
    const ja = CL.mojeIdentita();
    if (!o.zivy || !Formular.kotva(o.v, id) || !((ja && ja.r === 'v') || document.documentElement.classList.contains('komentovani'))) return;
    const b = CL.tlacitko('Komentovat', 'bublina', rodic, 'pr-komentovat');
    b.setAttribute('aria-label', `Komentovat: ${popis}`);
    b.addEventListener('click', () => { doListu(o.v, id, false); Komentare.novy(o.v, id, '', zpatky(o.v, id)); });
    rodic.classList.add('s-komentarem');
  }

  // ---------- komentáře ----------
  function komentar(o, rodic, c, sKotvou) {
    const el = h('div', { class: 'pr-komentar' }, rodic);
    const kdo = h('p', { class: 'pr-kdo' }, el);
    if (sKotvou && c.a !== '*') h('span', { text: `${Formular.popis(o.v, c.a) || 'Prvek, který v této verzi listu není'} · ` }, kdo);
    h('b', { text: c.n || 'bez jména' }, kdo);
    h('span', { text: ` ${[ROLE_KOMENTARE[c.r], c.t ? CL.datum(c.t) : ''].filter(Boolean).join(', ')}` }, kdo);
    if (c.x) h('p', { class: 'pr-text', text: c.x }, el);
    if (typeof c.s === 'string') h('p', { class: 'pr-text', text: `Návrh nového znění: ${c.s || '(prázdné pole)'}` }, el);
    for (const x of c.o || []) {
      const p = h('p', { class: 'pr-text pr-odpoved' }, el);
      h('b', { text: x.n || 'bez jména' }, p);
      h('span', { text: `: ${x.x}` }, p);
    }
    o.ukazane.add(c.i);
  }
  const komentare = (o, rodic, ids) => { for (const c of otevreneKomentare(o.v, ids)) komentar(o, rodic, c); };

  // ---------- 1. hlavička ----------
  function nadpis(o, rodic, text, klic) {
    return h('h3', { class: 'pr-nadpis', tabindex: o.zivy ? '-1' : null, 'data-cast': klic || null, text }, rodic);
  }
  function hlavicka(o, s) {
    const { v } = o, hl = h('div', { class: 'pr-hlava' }, s);
    const nazev = h('h3', { class: 'pr-nazev' }, hl);
    if (txt(v, 'n8f9a')) nazev.textContent = txt(v, 'n8f9a'); else chybi(o, nazev, 'n8f9a', 'pracovní název chybí');
    const dl = h('dl', { class: 'pr-udaje' }, hl);
    const udaj = (co, hodnota, id) => {
      const d = h('div', {}, dl);
      h('dt', { text: co }, d);
      const dd = h('dd', {}, d);
      if (hodnota) dd.textContent = hodnota; else chybi(o, dd, id);
    };
    udaj('Jméno', txt(v, 'h48ld'), 'h48ld');
    udaj('Práce', [ma(v, '8j7kl') && 'bakalářská', ma(v, '573ur') && 'diplomová'].filter(Boolean).join(', '), '8j7kl');
    udaj('Vedoucí', txt(v, 'wcb1p'), 'wcb1p');
    udaj('Stav', zaskrtnute(v, STAV).join(', '), 'bzpar');
    if (CL.stav[v].z) udaj('Poslední změna', CL.datum(CL.stav[v].z));
    const pl = CL.stav[v].pl;
    if (pl && Number.isFinite(pl.d) && pl.d > 0) udaj('Plán uzavřený', CL.datum(pl.d));
    return hl;
  }

  // ---------- 2. Návaznost ----------
  /** Tabulka, která se na telefonu složí do karet (název sloupce je pak nad buňkou). */
  function tabulka(rodic, sloupce, popis) {
    const t = h('table', { class: 'pr-tabulka', 'aria-label': popis }, rodic);
    const hr = h('tr', {}, h('thead', {}, t));
    for (const x of sloupce) h('th', { scope: 'col', text: x }, hr);
    const tb = h('tbody', {}, t);
    return { radek: () => { const tr = h('tr', {}, tb); return (i) => h('td', { 'data-sloupec': sloupce[i] }, tr); } };
  }
  /** „r = 0,20“ a „31. 3. 2027“ se nerozdělí na dva řádky. */
  const pevne = (t) => t.replace(/ ([=<>≤≥]) /g, '\u00a0$1\u00a0').replace(/(\d\.) (?=\d)/g, '$1\u00a0');
  const odstavec = (rodic, text) => h('p', { class: 'pr-text', text: pevne(text) }, rodic);
  /** Malý nadpis uvnitř buňky a pod ním text, nebo „chybí“. */
  function cast(o, rodic, nazev, text, id) {
    h('p', { class: 'pr-podnadpis', text: nazev }, rodic);
    if (text) odstavec(rodic, text); else chybi(o, h('p', {}, rodic), id);
  }
  /** Jednořádková tabulka části plánu. sloupce = [[název sloupce, [[podnadpis nebo '', text, id prvku, chybí-li: nepovinné]]]] */
  function souvislost(o, s, nazev, sloupce) {
    h('h4', { class: 'pr-mezinadpis', text: nazev }, s);
    const bunka = tabulka(s, sloupce.map(([x]) => x), nazev).radek();
    sloupce.forEach(([, casti], i) => {
      const td = bunka(i), videt = casti.filter(([, text, id, nepovinne]) => id && (text || !nepovinne));
      for (const [pod, text, id] of videt) {
        if (pod) cast(o, td, pod, text, id); else if (text) odstavec(td, text); else chybi(o, h('p', {}, td), id);
      }
    });
  }
  /** Pole, které může být po hypotézách (H1: …), nebo společné pro všechny. Vrátí funkci (h, i) → text. */
  function poHypotezach(v, id) {
    const casti = Formular.rozdelHypotezy(txt(v, id));
    if (!casti.some((x) => x.h)) return (hyp, i, prvni) => (!txt(v, id) ? '' : i ? `stejné jako u ${prvni}` : txt(v, id));
    return (hyp) => casti.filter((x) => x.h === hyp || !x.h).map((x) => x.x.trim()).filter(Boolean).join('\n');
  }

  function navaznostQ(o, s) {
    const { v } = o;
    const nalezene = Formular.rozdelHypotezy(txt(v, 't2hu2')).filter((r) => r.x.trim()).map((r, i) => ({ h: r.h || `H${i + 1}`, x: r.x.trim() }));
    const hypotezy = nalezene.length ? nalezene : [{ h: 'H1', x: '' }];
    const g = graf(v), uzly = g ? [...g.uzly.values()].slice(0, 60).sort((a, b) => poradiUzlu(a) - poradiUzlu(b)) : [];
    const seDagem = oddilVidet(v, 'dag'), sMerenim = oddilVidet(v, 'mereni');
    const zapsane = window.Zapis ? bezpecne(() => Zapis.vysledky(v), []) : [];
    const mereni = nastroje(v), jedinaY = uzly.filter((u) => u.role.has('outcome')).length === 1;
    const testy = Formular.rozdelHypotezy(txt(v, 'k8u8u')), spolecny = testy.filter((t) => !t.h).map((t) => t.x.trim()).filter(Boolean).join('\n');
    const vyjde = poHypotezach(v, 'pg6lv'), nevyjde = poHypotezach(v, 'dq02i');
    // v experimentu podle DAGu často není co kontrolovat a prázdné pole pak nechybí
    const dvojice = (dagInfo[v] && dagInfo[v].rozbor.dvojice) || [], nicKontrolovat = dvojice.length > 0 && dvojice.every((d) => d.nahodne && d.sady && d.sady.some((x) => !x.length));
    const kontroluji = txt(v, '09muw') || (nicKontrolovat ? 'Podle DAGu není potřeba kontrolovat žádnou proměnnou.' : '');
    const zminene = new Set();
    let vsechny = false, prirazeno = false;
    castiDesignuQ(o, s);
    if (s.querySelector('.pr-mezinadpis')) h('h4', { class: 'pr-mezinadpis', text: 'Hypotézy' }, s);
    // jen validace nástroje: DAG ani Měření se neukazují a nástroj je popsaný v tabulce nad hypotézami
    const sPromennymi = seDagem || sMerenim || !!CL.stav[v].g;
    const t = tabulka(s, ['Hypotéza', ...(sPromennymi ? [seDagem || CL.stav[v].g ? 'Proměnné v DAGu a čím je měřím' : 'Proměnné a čím je měřím'] : []),
      seDagem ? 'Test a kontrolované proměnné' : 'Test', zapsane.length ? 'Co budu tvrdit a co vyšlo' : 'Co budu tvrdit'], 'Návaznost podle hypotéz');
    hypotezy.forEach((hyp, i) => {
      const bunka = t.radek();
      // hypotéza: první řádek a pod ním důvod
      let td = bunka(0);
      if (hyp.x) {
        const [prvni, ...dalsi] = hyp.x.split('\n');
        const p = h('p', { class: 'pr-text' }, td);
        h('b', { class: 'pr-cislo-h', text: `${hyp.h} ` }, p);
        h('span', { text: prvni }, p);
        if (dalsi.length) h('p', { class: 'pr-text pr-drobne', text: pevne(dalsi.join('\n')) }, td);
      } else chybi(o, td, 't2hu2');
      // proměnné: ty, o kterých hypotéza mluví; když se žádná nenajde, celý DAG (jednou)
      if (sPromennymi) td = bunka(1);
      if (!sPromennymi) { /* bez sloupce */ } else if (!CL.stav[v].g) {
        if (seDagem) chybi(o, h('p', {}, td), 'whs83', 'DAG chybí');
        const moje = mereni.filter((x) => x.co && (hypotezy.length === 1 || shoda(x.co, hyp.x)));
        const ul = moje.length && h('ul', { class: 'pr-promenne' }, td);
        for (const x of moje.filter((y, j) => moje.findIndex((z) => shoda(z.co, y.co)) === j)) promenna(ul, x.co, x.zp ? 'závislá proměnná' : '', x.cim);
      } else if (!uzly.length) chybi(o, td, 'whs83', 'DAG se nepodařilo přečíst');
      else {
        let moje = hyp.x ? uzly.filter((u) => shoda(u.name, hyp.x)) : [];
        moje.forEach((u) => zminene.add(u.name));
        if (!moje.length && vsechny) h('p', { class: 'pr-drobne', text: `stejné jako u ${hypotezy[0].h}` }, td);
        else {
          if (!moje.length) { moje = uzly; vsechny = true; moje.forEach((u) => zminene.add(u.name)); }
          const ul = h('ul', { class: 'pr-promenne' }, td);
          for (const u of moje) {
            const c = u.role.has('latent') ? '' : cim(u, mereni, jedinaY);
            if (c) prirazeno = true;
            promenna(ul, u.name, roleUzlu(u), c);
          }
        }
      }
      if (!mereni.length && sMerenim) chybi(o, h('p', {}, td), '6x8dh', 'čím měřím: chybí');
      if (sPromennymi && !td.childNodes.length) h('p', { class: 'pr-drobne', text: i ? `stejné jako u ${hypotezy[0].h}` : 'žádný nástroj se k hypotéze nepodařilo přiřadit' }, td);
      // test a kontrolované proměnné
      td = bunka(sPromennymi ? 2 : 1);
      const muj = testy.filter((x) => x.h === hyp.h).map((x) => x.x.trim()).filter(Boolean).join('\n');
      if (muj) odstavec(td, muj);
      if (spolecny && !i) { if (hypotezy.length > 1) h('p', { class: 'pr-podnadpis', text: 'Pro všechny hypotézy' }, td); odstavec(td, spolecny); }
      else if (spolecny && !muj) h('p', { class: 'pr-drobne', text: `společné pro všechny, viz ${hypotezy[0].h}` }, td);
      if (!muj && !spolecny) chybi(o, h('p', {}, td), 'k8u8u');
      const doporuceny = window.VyberTestu ? bezpecne(() => VyberTestu.uzel(v, hyp.h), null) : null;
      if (doporuceny && doporuceny.nazev && !`${muj}\n${spolecny || ''}`.includes(doporuceny.nazev)) h('p', { class: 'pr-drobne', text: `Výběr testu: ${doporuceny.nazev}` }, td);
      if (seDagem || txt(v, '09muw')) cast(o, td, 'Kontroluji', kontroluji, '09muw');
      // co budu tvrdit
      td = bunka(sPromennymi ? 3 : 2);
      const vysledky = zapsane.filter((x) => x.h === hyp.h);
      if (vysledky.length) { h('p', { class: 'pr-podnadpis', text: 'Co vyšlo' }, td); for (const x of vysledky) odstavec(td, x.text); }
      cast(o, td, 'Když vyjde', vyjde(hyp.h, i, hypotezy[0].h), 'pg6lv');
      cast(o, td, 'Když nevyjde', nevyjde(hyp.h, i, hypotezy[0].h), 'dq02i');
    });
    const jine = zapsane.filter((x) => !hypotezy.some((y) => y.h === x.h));
    if (jine.length) h('p', { class: 'pr-pod', text: `Další výsledky: ${jine.map((x) => (x.h ? `${x.h}: ` : '') + pevne(x.text)).join('; ')}.` }, s);
    const pocet = vetaOPoctu(v);
    if (pocet) h('p', { class: 'pr-pod', text: pevne(pocet) }, s);
    const dalsi = uzly.filter((u) => !zminene.has(u.name));
    if (dalsi.length) h('p', { class: 'pr-pod', text: `Další proměnné v DAGu: ${dalsi.map((u) => u.name + (roleUzlu(u) ? ` (${roleUzlu(u)})` : '')).join(', ')}.` }, s);
    if (prirazeno) h('p', { class: 'pr-pod', text: 'Nástroje jsou k proměnným přiřazené jen podle podobnosti slov.' }, s);
  }
  /** Data nástroje mohla přijít z cizího odkazu: když se nepodaří přečíst, přehled se složí bez nich. */
  function bezpecne(fn, jinak) { try { return fn() || jinak; } catch (e) { console.warn('Přehled listu:', e); return jinak; } }
  /** Efekt, se kterým list počítá, a kolik lidí je na něj podle kalkulačky potřeba v analýze: { efekt, potreba }; co není, je null nebo NaN. */
  function vypocetLidi(v) {
    const efekt = window.Sila && Sila.efekt ? bezpecne(() => Sila.efekt(v), null) : null, stav = window.Sila && Sila.stav ? bezpecne(() => Sila.stav(v), null) : null;
    return { efekt, potreba: stav && stav.r && !stav.d.rezim && efekt && efekt.z === 'p' ? Number(stav.r.nTotal) : NaN };
  }
  function vetaOPoctu(v) {
    const { efekt, potreba } = vypocetLidi(v), casti = [], t = txt(v, '8zhyt').replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
    if (t) casti.push(/^\d+( \d{3})*$/.test(t) ? `Plánovaný počet participantů je ${t}.` : `Plánovaný počet participantů: ${t}.`);
    const presnost = txt(v, role(v, 'presnost-kolik'));
    if (presnost) casti.push(`Potřebná přesnost odhadu: ${presnost.replace(/\.$/, '')}.`);
    if (efekt && efekt.jak && efekt.jen) casti.push(`Test zachytí ${efekt.jak.replace(/^zachytí /, '')}.`);
    else if (efekt && efekt.jak) casti.push(`Počítá se s efektem ${efekt.jak}${potreba > 0 ? `, podle kalkulačky je na něj potřeba mít v analýze ${lidi(potreba)}` : ''}.`);
    return casti.join(' ');
  }
  /** Části plánu, které patří jen k některým designům: experiment, měření v čase, validace, smíšený výzkum. */
  function castiDesignuQ(o, s) {
    const { v } = o, r = (jm) => role(v, jm), p = (jm) => txt(v, r(jm)), videt = (id) => oddilVidet(v, id);
    const poli = (nazev, jm, nepovinne) => [nazev, p(jm), r(jm), nepovinne];
    const nabizi = (jm) => CL.viditelny(v, CL.prvky[v].get(r(jm)));      // pole, které list při tomhle designu skrývá, nemůže chybět
    if (videt('experiment')) {
      const srovnani = volbyRoli(v, 'exp-dvojice-vse', 'exp-dvojice-vybrane', 'exp-interakce'), jenDve = /^\D*[12]\D*$/.test(p('exp-pocet'));      // u dvou podmínek není co vybírat
      souvislost(o, s, 'Experiment', [
        ['Podmínky', [poli('', 'exp-podminky'), ['Srovnávací podmínka', volbyRoli(v, 'exp-srov-bez', 'exp-srov-jina', 'exp-srov-uroven', 'exp-srov-zadna'), r('exp-srov-bez')]]],
        ['Kdo je v které podmínce', [['', volbyRoli(v, 'exp-mezi', 'exp-uvnitr', 'exp-smisene'), r('exp-mezi')],
          ...(ma(v, r('exp-uvnitr')) ? [] : [poli('Zařazení', 'exp-prirazeni')]),
          ['Pořadí podmínek', volbyRoli(v, 'exp-poradi-vyvazene', 'exp-poradi-nahodne', 'exp-poradi-stejne'), r('exp-poradi-vyvazene'), !ma(v, r('exp-uvnitr')) && !ma(v, r('exp-smisene'))]]],
        ['Ověření manipulace', [poli('', 'exp-overeni')]],
        ...(srovnani || p('exp-korekce') || !jenDve ? [['Co srovnám', [['', srovnani, r('exp-dvojice-vse'), jenDve], poli('Korekce', 'exp-korekce', true)]]] : []),
      ]);
    }
    if (videt('cas')) {
      souvislost(o, s, 'Měření v čase', [
        ...(ma(v, r('design-intervence')) ? [['Intervence', [poli('', 'intervence-obsah')]]] : []),
        ['Kdy měřím a proč', [poli('', 'cas-odstupy'), poli('Schéma deníku', 'denik-schema', !ma(v, r('cas-denik')))]],
        ['Jak spojím záznamy', ['cas-kod', 'cas-kod-data'].filter(nabizi).map((jm) => poli('', jm))],
        ...(nabizi('cas-ubytek') ? [['Kolik lidí nedokončí (%)', [poli('', 'cas-ubytek')]]] : []),
      ]);
    }
    if (videt('validace')) {
      const co = volbyRoli(v, 'val-novy', 'val-preklad', 'val-zkracena', 'val-populace');
      souvislost(o, s, 'Validace nástroje', [
        ['Nástroj a konstrukt', [poli('', 'val-nastroj'), ['Ověřuji', co, r('val-novy')], poli('Konstrukt a struktura', 'val-konstrukt')]],
        ['K čemu se skóre použije', [['', [volbyRoli(v, 'val-pouziti-vyzkum', 'val-pouziti-jednotlivci'), p('val-pouziti')].filter(Boolean).join(': '), r('val-pouziti-vyzkum')]]],
        ['Důkazy', [['Validita', volbyRoli(v, 'val-d-obsah', 'val-d-procesy', 'val-d-struktura', 'val-d-vztahy', 'val-d-skupiny', 'val-d-kriterium', 'val-d-invariance'), r('val-d-obsah')],
          ['Reliabilita', volbyRoli(v, 'val-r-konzistence', 'val-r-retest', 'val-r-hodnotitele'), r('val-r-konzistence')], poli('Jak spojím test a retest', 'val-kod', !nabizi('val-kod')), poli('Čím srovnávám', 'val-srovnani', true)]],
        ['Analýza a počet lidí', [['Faktorová analýza', volbyRoli(v, 'val-efa', 'val-cfa'), r('val-efa'), !ma(v, r('val-d-struktura')) && !ma(v, r('val-d-invariance'))],
          poli('Podle čeho model přijmu', 'val-kriteria', !ma(v, r('val-d-struktura')) && !ma(v, r('val-d-invariance'))), poli('Kolik lidí na každou analýzu', 'val-n-analyzy')]],
      ]);
    }
    if (videt('propojeni')) {
      souvislost(o, s, 'Propojení obou částí', [
        ['Společná otázka', [poli('', 'smis-otazka'), poli('Proč obě části', 'smis-proc')]],
        ['Pořadí a participanti', [['Pořadí', [volbyRoli(v, 'smis-soubezne', 'smis-kvant-prvni', 'smis-kval-prvni'), p('smis-jine')].filter(Boolean).join(', '), r('smis-soubezne')],
          ['Participanti', volbyRoli(v, 'smis-lide-stejni', 'smis-lide-vybrani', 'smis-lide-jini'), r('smis-lide-stejni')]]],
        ['Kde výsledky spojím', [poli('', 'smis-spojeni')]],
      ]);
    }
  }
  function promenna(ul, nazev, roleText, mereno) {
    const li = h('li', {}, ul);
    h('b', { text: nazev }, li);
    if (roleText) h('span', { class: 'pr-role', text: ` ${roleText}` }, li);
    if (mereno) h('span', { class: 'pr-cim', text: mereno }, li);
  }

  /** Témata z mapy (ústřední pojem první), bez mapy z pole „Co zatím vidím“. */
  function temata(v) {
    const m = mapaTemat(v);
    if (m) return m.u.filter((p) => p.t !== 2).sort((a, b) => (b.t === 1) - (a.t === 1)).map((p) => p.n + (p.t === 1 ? ' (ústřední pojem)' : ''));
    return radky(txt(v, 'pg6lv'));
  }

  function navaznostK(o, s) {
    const { v } = o, dilci = Scenar.dilciOtazky(v);                                   // [{ n: číslo, x: text }]
    const scenar = Scenar.nacti(v).filter((x) => x.q.trim());                         // [{ q, v: [čísla dílčích otázek] nebo [0] úvodní }]
    const seznam = (rodic, polozky) => { const ul = h('ul', {}, rodic); for (const x of polozky) h('li', { text: x }, ul); };
    const oblast = (nazev) => { const d = h('div', { class: 'pr-hlavni' }, s); h('p', { class: 'pr-podnadpis', text: nazev }, d); return d; };
    const hl = oblast('Hlavní otázka');
    if (txt(v, 'p8kn5')) h('p', { class: 'pr-text pr-velke', text: txt(v, 'p8kn5') }, hl); else chybi(o, hl, 'p8kn5');
    if (ma(v, 'ayeim')) { const p = oblast('Případ'); if (txt(v, role(v, 'pripad'))) odstavec(p, txt(v, role(v, 'pripad'))); else chybi(o, p, role(v, 'pripad')); }
    if (ma(v, role(v, 'design-gdi'))) { const p = oblast('Domény'); if (txt(v, role(v, 'domeny'))) odstavec(p, txt(v, role(v, 'domeny'))); else chybi(o, p, role(v, 'domeny')); }
    if (ma(v, 'zm9fq')) { const p = oblast('Co a kde pozoruji'); if (txt(v, role(v, 'poz-co'))) odstavec(p, txt(v, role(v, 'poz-co'))); else chybi(o, p, role(v, 'poz-co')); }
    // scénář patří jen k rozhovorům a fokusním skupinám; u textů, odpovědí z dotazníku a pozorování by „chybí“ mátlo
    const druhDat = ['kf7vl', '8zoaq', role(v, 'data-otevrene'), 'zm9fq', '0ejoo', 'nw0mc'].filter((id) => ma(v, id));
    const seScenarem = scenar.length || !druhDat.length || ma(v, 'kf7vl') || ma(v, '8zoaq');
    const t = tabulka(s, ['Dílčí otázka', ...(seScenarem ? ['Otázky scénáře, které k ní patří'] : [])], 'Návaznost podle dílčích otázek');
    for (const d of dilci.length ? dilci : [null]) {
      const bunka = t.radek(), td = bunka(0);
      if (d) { const p = h('p', { class: 'pr-text' }, td); h('b', { class: 'pr-cislo-h', text: `VO${d.n} ` }, p); h('span', { text: d.x }, p); } else chybi(o, td, '1zam7');
      if (!seScenarem) continue;
      const td2 = bunka(1), moje = d ? scenar.filter((x) => x.v.includes(d.n)).map((x) => x.q) : [];
      if (moje.length) seznam(td2, moje); else chybi(o, td2, 'kf7vl', scenar.length && d ? 'žádná přiřazená otázka' : 'chybí');
    }
    const uvodni = scenar.filter((x) => x.v.includes(0)).map((x) => x.q);
    const volne = scenar.filter((x) => !x.v.includes(0) && !dilci.some((d) => x.v.includes(d.n))).map((x) => x.q);
    if (volne.length) seznam(oblast('Otázky scénáře bez dílčí otázky'), volne);
    if (uvodni.length) seznam(oblast('Úvodní a závěrečné otázky'), uvodni);
    const te = oblast('Témata'), nazvy = temata(v);
    if (nazvy.length) seznam(te, nazvy); else chybi(o, te, 'pg6lv');
  }

  /** Označené typy přehledu slovy; „jiný přehled“ jménem, které je v poli „který“. */
  function typyPrehledu() {
    const jiny = role('p', 'typ-jiny');
    return Object.keys(D.role.p).filter((k) => k.startsWith('typ-')).map((k) => role('p', k)).filter((id) => ma('p', id)).map((id) => (id === jiny && txt('p', role('p', 'typ-jiny-ktery'))) || popisVolby('p', id));
  }
  function navaznostP(o, s) {
    const { v } = o, r = (jm) => role(v, jm), p = (jm) => txt(v, r(jm)), videt = (id) => oddilVidet(v, id);
    const skupina = (zacatek, krome) => zaskrtnute(v, Object.keys(D.role.p).filter((k) => k.startsWith(zacatek) && k !== krome).map(r));
    const sVyberem = videt('vyber'), sUdaji = videt('udaje') || videt('kvalita');
    const bunka = tabulka(s, ['Otázka práce', 'Kde a čím hledám', ...(sVyberem ? ['Výběr studií'] : []), ...(sUdaji ? ['Údaje a kvalita'] : []), ...(videt('dukazy') ? ['Síla důkazů'] : []), 'Syntéza'],
      'Návaznost přehledu').radek();
    let i = 0, td = bunka(i++);
    if (txt(v, 'p8kn5')) odstavec(td, txt(v, 'p8kn5')); else chybi(o, h('p', {}, td), 'p8kn5');
    cast(o, td, 'Typ práce', typyPrehledu().join(', '), r('typ-narativní'));
    td = bunka(i++);
    cast(o, td, 'Databáze', [...skupina('db-', 'db-jina'), p('db-jina')].filter(Boolean).join(', '), r('db-PsycINFO'));
    cast(o, td, 'Vyhledávací výraz', p('vyraz'), r('vyraz'));
    if (sVyberem) {
      td = bunka(i++);
      const pocty = [['nalezeno', 'nalezeno'], ['jine-zdroje', 'z jiných zdrojů'], ['bez-duplicit', 'bez duplicit'], ['plne-texty', 'hledané plné texty'], ['zarazeno', 'zařazeno']].filter(([k]) => k !== 'jine-zdroje' || p(k));
      if (!pocty.some(([k]) => p(k))) chybi(o, td, r('nalezeno'));
      else {
        const ol = h('ol', { class: 'pr-pocty' }, td);
        for (const [k, t] of pocty) { const li = h('li', { text: `${t} ` }, ol); if (p(k)) h('b', { text: p(k) }, li); else chybi(o, li, r(k)); }
      }
    }
    if (sUdaji) {
      td = bunka(i++);
      if (videt('udaje')) cast(o, td, 'Co z každé studie zapíšu', p('udaje'), r('udaje'));
      if (videt('kvalita')) cast(o, td, 'Čím hodnotím kvalitu', p('kvalita'), r('kvalita'));
    }
    if (videt('dukazy')) { td = bunka(i++); if (p('sila-dukazu')) odstavec(td, p('sila-dukazu')); else chybi(o, td, r('sila-dukazu')); }
    td = bunka(i++);
    if (p('synteza')) odstavec(td, p('synteza')); else chybi(o, td, r('synteza'));
    const poli = (nazev, jm, nepovinne) => [nazev, p(jm), r(jm), nepovinne];
    if (videt('metaanalyza')) {
      souvislost(o, s, 'Metaanalýza', [
        ['Velikost efektu', [['', [volbyRoli(v, 'ma-r', 'ma-d', 'ma-or'), p('ma-jina')].filter(Boolean).join(', '), r('ma-r')]]],
        ['Model', [['', volbyRoli(v, 'ma-nahodne', 'ma-fixni'), r('ma-nahodne')], poli('Proč', 'ma-proc'), ['Z jedné studie', volbyRoli(v, 'ma-jeden', 'ma-vic'), r('ma-jeden')]]],
        ['Rozdíly mezi studiemi', [poli('', 'ma-heterogenita')]],
        ['Publikační zkreslení', [poli('', 'ma-publikacni')]],
      ]);
    }
    if (videt('navrh')) {
      souvislost(o, s, 'Návrh výzkumu', [
        ['Otázky a hypotézy', [poli('', 'n-otazky')]],
        ['Design a participanti', [['Design', [volbyRoli(v, 'n-kvant', 'n-kval'), p('n-design')].filter(Boolean).join(', '), r('n-kvant')], poli('Kdo, kolik a proč', 'n-kdo')]],
        ['Data a analýza', [poli('Čím', 'n-nastroje'), poli('Jak odpovím na otázky', 'n-analyza')]],
        ['Co budou znamenat výsledky', [poli('', 'n-vysledky')]],
      ]);
    }
  }

  function navaznost(o, s) {
    const box = h('div', { class: 'pr-cast' }, s);
    nadpis(o, box, 'Návaznost', 'navaznost');
    ({ q: navaznostQ, k: navaznostK, p: navaznostP })[o.v](o, box);
  }

  // ---------- 3. list jako dokument ----------
  /** Jedna položka: vlevo název (vede do listu), vpravo obsah a pod ním otevřené komentáře. */
  function polozka(o, s, { id, nazev, cil = id, ids = [id], siroka = false }, obsah) {
    const p = h('div', { class: 'pr-polozka' + (siroka ? ' siroka' : '') }, s);
    const co = h('div', { class: 'pr-co' }, p);
    skok(o, co, id, nazev, 'pr-stitek');
    komentovat(o, p, cil, nazev);
    const box = h('div', { class: 'pr-obsah' }, p);
    obsah(box);
    komentare(o, box, ids);
  }

  /** Projde bloky oddílu: vyplněné vykreslí, nevyplněné vrátí jako seznam { id, nazev, po }. */
  function bloky(o, s, od) {
    const { v } = o, prazdne = [];
    const nevyplneno = (id, nazev, x) => {
      if (otevreneKomentare(v, [id]).length) polozka(o, s, { id, nazev: velke(nazev) }, (b) => chybi(o, h('p', {}, b), id));
      else if (!x.volitelne && !CL.nepovinny(v, id)) prazdne.push({ id, nazev, po: !!x.po });
    };
    for (const b of od.bloky) {
      if (!CL.viditelny(v, b)) continue;
      if (b.b === 'pole') {
        if (txt(v, b.id)) polozka(o, s, { id: b.id, nazev: velke(bezKonce(b.text)) }, (box) => odstavec(box, txt(v, b.id)));
        else nevyplneno(b.id, bezKonce(b.text), b);
        if (b.id === 'pg6lv' && v === 'k') mapa(o, s);
      } else if (b.b === 'dag') {
        const g = graf(v);
        if (g) polozka(o, s, { id: b.id, nazev: 'DAG', siroka: true }, (box) => dag(o, box, g));
        else if (CL.stav[v].g) polozka(o, s, { id: b.id, nazev: 'DAG' }, (box) => chybi(o, h('p', {}, box), b.id, 'DAG se nepodařilo přečíst'));
        else nevyplneno(b.id, 'DAG', b);
      } else if (b.b === 'mrizka') mrizka(o, s, b, nevyplneno);
      else if (b.b === 'radek') radekVoleb(o, s, b, nevyplneno);
    }
    return prazdne;
  }

  function mrizka(o, s, b, nevyplneno) {
    const { v } = o;
    for (const r of b.radky) {
      const plna = r.pole.filter((x) => txt(v, x.id) || otevreneKomentare(v, [x.id]).length);
      const nazvy = r.pole.map((x, i) => b.sloupce[i].split(':')[0]);
      if (plna.length) {
        polozka(o, s, { id: r.pole[0].id, nazev: r.popisek, ids: r.pole.map((x) => x.id) }, (box) => {
          const m = h('div', { class: 'pr-dvojice' }, box);
          r.pole.forEach((x, i) => { cast(o, h('div', {}, m), nazvy[i], txt(v, x.id), x.id); });
        });
      } else r.pole.forEach((x, i) => nevyplneno(x.id, `${r.popisek}: ${nazvy[i].toLowerCase()}`, x));
    }
  }

  /** Řádek s možnostmi a krátkými poli: vybrané možnosti slovy, vyplněná pole s popiskem. */
  function radekVoleb(o, s, b, nevyplneno) {
    const { v } = o, vidim = b.prvky.filter((x) => x.id && CL.viditelny(v, x));
    const volby = vidim.filter((x) => x.b === 'check'), vstupy = vidim.filter((x) => x.b === 'vstup');
    const vybrane = volby.filter((x) => ma(v, x.id)), plne = vstupy.filter((x) => txt(v, x.id));
    const popisek = bezKonce(b.popisek);
    if (!popisek) {                                 // každý prvek je samostatný údaj
      for (const x of vybrane) polozka(o, s, { id: x.id, nazev: velke(x.text) }, (box) => odstavec(box, 'ano'));
      for (const x of vstupy) {
        if (txt(v, x.id)) polozka(o, s, { id: x.id, nazev: velke(bezKonce(x.text)) }, (box) => odstavec(box, txt(v, x.id)));
        else nevyplneno(x.id, bezKonce(x.text), x);
      }
      return;
    }
    const prvni = `r-${b.prvky.find((x) => x.id).id}`, ids = [prvni, ...vidim.map((x) => x.id)];
    if (vybrane.length || plne.length || otevreneKomentare(v, ids).length) {
      polozka(o, s, { id: prvni, nazev: popisek, ids }, (box) => {
        // krátké údaje (počty, data) jsou na jednom řádku, delší texty každý na svém
        const dlouhe = plne.length > 0 && plne.some((x) => txt(v, x.id).length > 30);
        let p = h('p', { class: 'pr-text' }, box);
        const casti = [...(vybrane.length ? [vybrane.map((x) => x.text).join(', ')] : []), ...plne];
        casti.forEach((x, i) => {
          if (i && dlouhe) p = h('p', { class: 'pr-text' }, box);
          else if (i) h('span', { class: 'pr-tecka', 'aria-hidden': 'true', text: ' · ' }, p);
          if (typeof x === 'string') { h('span', { text: x }, p); return; }
          h('span', { class: 'pr-drobne', text: `${bezKonce(x.text)}${dlouhe ? ': ' : ' '}` }, p);
          h('span', { text: pevne(txt(v, x.id)) }, p);
        });
        if (!casti.length) chybi(o, p, prvni);
      });
    }
    if (volby.length > 1 && !vybrane.length && !otevreneKomentare(v, ids).length) nevyplneno(prvni, popisek, b);
    for (const x of vstupy) if (!txt(v, x.id)) nevyplneno(x.id, `${popisek}: ${bezKonce(x.text)}`, x);
  }

  // ---------- obrázky: DAG a tematická mapa ----------
  function platno(o, box, popis, sirka) {
    const obal = h('div', { class: 'pr-graf' }, box);
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', popis);
    // v okně se úzký obrázek nezmenšuje pod čitelnou velikost, posouvá se do stran
    if (o.zivy) svg.style.minWidth = (window.innerWidth < 900 ? sirka : Math.min(sirka, 620)) + 'px';
    svg.style.maxWidth = Math.ceil(sirka) + 'px';
    obal.appendChild(svg);
    return svg;
  }
  function dag(o, box, g) {
    const sirka = o.zivy ? (window.innerWidth < 900 ? 520 : 760) : 475;
    const svg = platno(o, box, `DAG: ${g.hrany.map((x) => `${x.a} ${x.op} ${x.b}`).join(', ')}`, o.zivy ? sirka : 660);
    if (o.zivy) Dag.render(svg, g, sirka, Math.round(sirka * 0.44), { web: true }); else Dag.render(svg, g, sirka, 187);
    if (o.zivy) {
      const ul = h('ul', { class: 'dag-legenda' }, box);
      for (const [trida, t] of Dag.legenda(g)) h('span', { text: t }, h('li', { class: trida }, ul));
    }
    const info = dagInfo[o.v];
    if (info && info.web && (info.sady || info.varovani)) for (const x of info.web.split('\n')) h('p', { class: 'pr-drobne', text: x }, box);
    for (const w of (info && info.varovani) || []) h('p', { class: 'varovani', text: w }, box);
  }
  function mapa(o, s) {
    const m = mapaTemat(o.v);
    if (!m) return;
    polozka(o, s, { id: 'pg6lv', nazev: 'Tematická mapa', ids: [], siroka: true }, (box) => {
      const svg = platno(o, box, 'Tematická mapa: ' + m.u.map((p) => p.n).join(', '), 100);
      try {
        // na telefonu se mapa srovná do šířky okna (okraje okna a rámečku dohromady 38 px), jinak se posouvá do stran
        const uzka = o.zivy && window.innerWidth < 600, { w } = Mapa.staticka(svg, m, uzka ? window.innerWidth - 38 : 680, { uzka });
        svg.setAttribute('aria-label', 'Tematická mapa: ' + m.u.map((p) => p.n).join(', '));
        svg.style.maxWidth = w + 'px';
        svg.style.minWidth = o.zivy ? (window.innerWidth < 900 ? w : Math.min(w, 700)) + 'px' : '';
      } catch (_) { box.textContent = m.u.map((p) => p.n).join(', '); }
    });
  }

  // ---------- body k rozmyšlení ----------
  function body(o, s, od) {
    const { v } = o, vidim = od.body.filter((x) => CL.viditelny(v, x));
    const probrat = vidim.filter((x) => CL.stav[v].f.has(x.id));
    const okomentovane = vidim.filter((x) => !probrat.includes(x) && otevreneKomentare(v, [x.id]).length);
    const ostatni = vidim.filter((x) => !ma(v, x.id) && !probrat.includes(x) && !okomentovane.includes(x));
    for (const x of [...probrat, ...okomentovane]) {
      const jeProbrat = probrat.includes(x);
      const b = h('div', { class: 'pr-bod' + (jeProbrat ? ' probrat' : '') }, s);
      const r = h('div', { class: 'pr-bod-hlava' }, b);
      const st = h('span', { class: 'pr-bod-stitek' }, r);
      if (jeProbrat) st.appendChild(CL.ikona('vlajka'));
      h('span', { text: jeProbrat ? 'K probrání' : ma(v, x.id) ? 'Promyšleno' : 'Není zaškrtnuté' }, st);
      komentovat(o, r, x.id, x.t);
      skok(o, h('p', {}, b), x.id, x.t);
      komentare(o, b, [x.id]);
    }
    if (!ostatni.length) return;
    const text = `Body, které nejsou zaškrtnuté (${ostatni.length})`;
    const d = h(o.zivy ? 'details' : 'div', { class: 'pr-body' }, s);
    h(o.zivy ? 'summary' : 'p', { class: o.zivy ? null : 'pr-podnadpis', text }, d);
    const ul = h('ul', {}, d);
    for (const x of ostatni) skok(o, h('li', {}, ul), x.id, x.t);
  }

  function dokument(o, s) {
    const { v } = o, cisla = Object.fromEntries(Formular.seznamOddilu(v).map((x) => [x.id, x.cislo]));
    const box = h('div', { class: 'pr-cast pr-dokument' }, s);
    nadpis(o, box, 'Co je v listu', 'list');
    const poSberu = STAV.slice(1).some((id) => ma(v, id));
    for (const od of D.listy[v].oddily) {
      if (od.id === 'prace' || !CL.viditelny(v, od)) continue;
      const sek = h('div', { class: 'pr-oddil' }, box);
      const hl = h('h4', {}, sek);
      if (cisla[od.id]) h('span', { class: 'pr-cislo', text: `${cisla[od.id]} ` }, hl);
      skok(o, hl, `o-${od.id}`, od.nadpis);
      komentare(o, sek, [`o-${od.id}`]);
      const prazdne = bloky(o, sek, od);
      // co se vyplňuje až po sběru, se před ním jako chybějící neukazuje
      const ted = prazdne.filter((x) => poSberu || !(x.po || od.po));
      if (ted.length) {
        const p = h('p', { class: 'pr-nevyplneno' }, sek);
        h('span', { text: 'Nevyplněno: ' }, p);
        ted.forEach((x, i) => { if (i) h('span', { class: 'pr-carka', text: ', ' }, p); skok(o, p, x.id, male(x.nazev)); });
      }
      if (ted.length < prazdne.length) h('p', { class: 'pr-nevyplneno', text: `Zbytek se vyplňuje ${v === 'p' ? 'během výběru studií' : 'během sběru'} a po něm.` }, sek);
      body(o, sek, od);
    }
  }

  // ---------- 4. co probrat, upozornění kontroly, zbylé komentáře ----------
  /** Upozornění kontroly rozdělená na otevřená a odložená (i s důvodem). */
  function upozorneni(v) {
    if (CL.jePrazdny(v) || !window.Kontrola) return { otevrena: [], odlozena: [] };
    const u = Kontrola.odlozena(v), vse = Kontrola.nalezy(v).map((x) => ({ ...x, duvod: u[Kontrola.klic(x)] }));
    return { otevrena: vse.filter((x) => x.duvod === undefined), odlozena: vse.filter((x) => x.duvod !== undefined) };
  }
  function probrani(o, s) {
    const { v } = o, text = txt(v, 'uwawn');
    const flagy = D.listy[v].oddily.flatMap((x) => x.body).filter((x) => CL.stav[v].f.has(x.id));
    if (!text && !flagy.length) return;
    const box = h('div', { class: 'pr-cast pr-k-probrani' }, s);
    nadpis(o, box, 'K probrání', 'probrat');
    if (text) odstavec(box, text);
    if (flagy.length) { const ul = h('ul', {}, box); for (const x of flagy) skok(o, h('li', {}, ul), x.id, x.t); }
  }
  function kontrola(o, s, nalezy) {
    const { otevrena, odlozena } = nalezy;
    const box = h('div', { class: 'pr-cast pr-kontrola' }, s);
    nadpis(o, box, `Upozornění kontroly (${otevrena.length})`, 'kontrola');
    if (!otevrena.length) h('p', { class: 'pr-drobne', text: 'Kontrola na nic neupozorňuje.' }, box);
    for (const x of otevrena) {
      const d = h('div', { class: 'pr-nalez' }, box);
      skok(o, h('p', {}, d), x.kotva, x.nadpis, 'pr-stitek');
      if (x.videl) odstavec(d, x.videl);
    }
    if (!odlozena.length) return;
    const d = h(o.zivy ? 'details' : 'div', { class: 'pr-body' }, box);
    h(o.zivy ? 'summary' : 'p', { class: o.zivy ? null : 'pr-podnadpis', text: `Odložená upozornění (${odlozena.length})` }, d);
    const ul = h('ul', {}, d);
    for (const x of odlozena) { const li = h('li', {}, ul); skok(o, li, x.kotva, x.nadpis); if (str(x.duvod)) h('p', { class: 'pr-text pr-drobne', text: str(x.duvod) }, li); }
  }
  /** Komentáře, které nemají místo v dokumentu: k celému listu, k údajům o práci, ke skrytým prvkům. */
  function zbyleKomentare(o, s, ids, text) {
    const zbytek = otevreneKomentare(o.v, ids).filter((c) => !o.ukazane.has(c.i));
    if (!zbytek.length) return;
    const box = h('div', { class: 'pr-cast' }, s);
    nadpis(o, box, text);
    for (const c of zbytek) komentar(o, box, c, true);
  }

  // ---------- celý přehled ----------
  function sloz(v, zivy) {
    const o = { v, zivy, ukazane: new Set() };
    const s = h('section', { class: 'prehled' + (zivy ? '' : ' pr-tisk') });
    if (!zivy) { h('h2', { text: 'Přehled listu' }, s); h('p', { class: 'pr-drobne', text: `${D.nazev}: ${CL.NAZEV[v].toLowerCase()}` }, s); }
    if (CL.jePrazdny(v)) {
      const p = h('div', { class: 'pr-prazdny' }, s);
      h('p', { text: 'V listu zatím nic není. Co vyplníte, se objeví tady.' }, p);
      skok(o, p, 'p8kn5', 'Přejít k otázce', 'pr-tlacitko');
      return s;
    }
    const hl = hlavicka(o, s), nalezy = upozorneni(v);
    if (zivy) lista(o, hl, nalezy);
    zbyleKomentare(o, s, ['*', 'o-prace', ...D.listy[v].oddily[0].bloky.flatMap((b) => b.prvky || []).flatMap((x) => [x.id, `r-${x.id}`])], 'Komentáře k celému listu');
    navaznost(o, s);
    const m = h('div', { class: 'pr-mrizka' }, s);
    dokument(o, m);
    const vedle = h('div', { class: 'pr-vedle' }, m);
    probrani(o, vedle);
    kontrola(o, vedle, nalezy);
    zbyleKomentare(o, vedle, null, 'Další komentáře');
    return s;
  }

  /** Řádek pod hlavičkou: skoky uvnitř okna s počty a tlačítko tisku. */
  function lista(o, hl, nalezy) {
    const { v } = o, l = h('div', { class: 'pr-lista' }, hl);
    const naCast = (sel) => () => {
      const cil = document.querySelector(`#nastroj-obsah ${sel}`);
      if (!cil) return;
      Formular.posun(cil);
      if (cil.tabIndex < 0) cil.tabIndex = -1;
      cil.focus({ preventScroll: true });
    };
    const tl = (text, n, sel) => { const b = h('button', { type: 'button', class: 'male' }, l); h('span', { text }, b); if (n) h('span', { class: 'pr-pocet', text: String(n) }, b); b.addEventListener('click', naCast(sel)); };
    tl('Návaznost', 0, '[data-cast=navaznost]');
    tl('Co je v listu', 0, '[data-cast=list]');
    const probrat = CL.stav[v].f.size;
    if (probrat || txt(v, 'uwawn')) tl('K probrání', probrat, '[data-cast=probrat]');
    tl('Upozornění', nalezy.otevrena.length, '[data-cast=kontrola]');
    if (otevreneKomentare(v).length) tl('Komentáře', otevreneKomentare(v).length, '.pr-komentar');
    CL.tlacitko('Vytisknout přehled', 'tisk', l, 'male pr-vytisknout').addEventListener('click', () => tiskni(sekce(v), `Přehled listu ${txt(v, 'h48ld')}`));
  }

  const sekce = (v = CL.aktivni) => sloz(v, false);

  function otevri(v = CL.aktivni) {
    const d = obsahOkna();
    N.otevri('Přehled listu', sloz(v, true), () => { d.classList.remove('velky', 'prehled-dialog'); d.classList.add('stredni'); });
    d.classList.remove('stredni');
    d.classList.add('velky', 'prehled-dialog');
    // obrázek širší než okno začíná uprostřed a jde posouvat i z klávesnice
    d.querySelectorAll('.pr-graf').forEach((x) => {
      if (x.scrollWidth <= x.clientWidth + 1) return;
      x.scrollLeft = (x.scrollWidth - x.clientWidth) / 2;
      x.tabIndex = 0;
      x.setAttribute('role', 'group');
      x.setAttribute('aria-label', 'Obrázek jde posouvat do stran');
    });
    vratMisto(v);
  }
  /** Po návratu z listu pokračuje čtení tam, kde se přerušilo. */
  function vratMisto(v) {
    const m = misto[klicListu(v)];
    if (!m) return;
    delete misto[klicListu(v)];
    const d = obsahOkna(), okno = d.getBoundingClientRect();
    d.scrollTop = m.y;
    const cile = [...d.querySelectorAll('[data-skok]')].filter((x) => x.dataset.skok === m.id);
    const el = cile.find((x) => { const y = x.getBoundingClientRect().top; return y > okno.top + 40 && y < okno.bottom; }) || cile[0];
    if (el) el.focus({ preventScroll: true });
  }

  // ---------- tisk jednoho okna ----------
  let puvodniTitulek = null;
  /** Vytiskne jen předanou sekci; protokol v #tisk se při tom skryje (casti/prehled.css). */
  function tiskni(s, nazev) {
    const root = document.getElementById('tisk');
    root.querySelectorAll('.tisk-okno').forEach((x) => x.remove());
    h('div', { class: 'tisk-okno' }, root).appendChild(s);
    document.documentElement.classList.add('tisk-okna');
    if (puvodniTitulek === null) puvodniTitulek = document.title;
    document.title = nazev.trim();                  // název souboru při uložení do PDF
    window.print();
  }
  function poTisku() {
    if (puvodniTitulek === null) return;
    document.title = puvodniTitulek;
    puvodniTitulek = null;
    document.documentElement.classList.remove('tisk-okna');
    document.querySelectorAll('#tisk .tisk-okno').forEach((x) => x.remove());
  }

  // ==================== Otázky k obhajobě ====================
  const poznamky = {};                             // list → { klíč otázky: text }, jen v paměti stránky
  let nevytistene = false;                         // poznámky změněné od posledního tisku nebo kopie
  /** Citace z listu do otázky: jeden řádek, zkrácená, bez tečky na konci, vnitřní uvozovky jednoduché. */
  function uv(t, max = 170) {
    let s = t.trim().replace(/([.,;:!?…])?\s*\n\s*/g, (_, z) => (z ? z + ' ' : '; ')).replace(/\s+/g, ' ');
    if (s.length > max) { const i = s.lastIndexOf(' ', max); s = s.slice(0, i > max / 2 ? i : max).replace(/[\s,;:.–-]+$/, '') + '…'; }
    return `„${s.replace(/\.$/, '').replace(/„/g, '‚').replace(/[“”]/g, '‘')}“`;
  }
  const prvniOtazka = (t) => (t.match(/^[^?]*\?/) || [t.split('\n')[0]])[0];
  const lidi = (n) => (n === 1 ? '1 člověka' : n < 5 ? `${n} lidi` : `${n} lidí`);
  const seznamUv = (a) => a.slice(0, 4).map((x) => `„${x}“`).join(', ');

  /** Šablony: [klíč, místo v listu, přednost (1 první), text]. Prázdný text = data v listu nejsou, otázka se nepoloží. */
  function sablony(v) {
    const r = (jm) => role(v, jm), p = (jm) => txt(v, r(jm)), je = (jm) => ma(v, r(jm)), volby = (...jm) => volbyRoli(v, ...jm);
    const s = [];
    const pridej = (klic, id, prednost, text) => { if (text && id) s.push({ klic, id, prednost, text }); };
    const otazka = txt(v, 'p8kn5'), odchylky = r('odchylky');
    pridej('odpoved', 'p8kn5', 1, otazka && `Odpovězte jednou větou na svou hlavní otázku: ${uv(prvniOtazka(otazka), 260)}`);
    pridej('gap', 'gkw7a', 2, txt(v, 'gkw7a') && `Mezera v poznání je podle vás tato: ${uv(txt(v, 'gkw7a'))}. Čím ji vaše práce zaplňuje?`);
    if (v === 'q') {
      const experiment = ma(v, 'mbq2m') || ma(v, 'qze4h');
      const kauzalni = ma(v, '5a460') && ma(v, 'svusz') && !experiment && !je('design-intervence');
      const design = [...zaskrtnute(v, ['svusz', r('skupiny-existujici'), '5haqu', 'mbq2m', 'qze4h', r('design-intervence'), 'v4rrd']), p('design-jiny')].filter(Boolean);
      pridej('design', 'r-svusz', kauzalni ? 1 : 2, kauzalni ? 'Ptáte se na příčinu a měříte jen jednou. Na jakých předpokladech vaše odpověď stojí?' :
        design.length && `Design práce: ${design.join(', ')}. Proč jste zvolil/a právě tento?`);
      const lisi = txt(v, r('skupiny-lisi'));
      if (ma(v, 'qze4h') || je('skupiny-existujici')) {
        pridej('skupiny', r('skupiny-lisi'), 1, lisi ? `Srovnáváte skupiny, které nevznikly náhodně. Mohou se podle vás lišit i v tomto: ${uv(lisi)}. Jak jste s tím naložil/a?` :
          'Srovnáváte skupiny, které nevznikly náhodně. V čem dalším se mohou lišit?');
      }
      pridej('predpo', r('pred-po'), 1, je('pred-po') && (experiment ? je('exp-srov-zadna') : !['kontrolni', 'skupiny-existujici', 'skupiny-nahodne'].some(je)) && 'Měřil/a jste před a po bez kontrolní skupiny. Čím jiným se dá změna vysvětlit?');
      pridej('prevzata', r('data-prevzata'), 1, ma(v, r('data-prevzata')) && 'Pracujete s převzatými daty. Co víte o tom, jak vznikla?');
      pridej('dokumentace', r('data-dokumentace'), 2, je('data-dokumentace') && 'Údaje pocházejí z dokumentace, která nevznikla pro výzkum. Co v nich chybí a u koho?');
      pridej('puvod', r('data-puvod'), 2, p('data-puvod') && `O vzniku dat píšete: ${uv(p('data-puvod'))}. Co z toho omezuje vaše závěry?`);
      // experiment a kvaziexperiment
      const nevi = volby('exp-srov-bez', 'exp-srov-jina', 'exp-srov-uroven');
      pridej('srovnani', r('exp-srov-bez'), 1, experiment && nevi && `Srovnávací podmínka: ${nevi}. Čím jiným než tím, co jste záměrně měnil/a, by šel rozdíl vysvětlit?`);
      pridej('prirazeni', r('exp-prirazeni'), 2, p('exp-prirazeni') && `Do podmínek se participanti dostali takto: ${uv(p('exp-prirazeni'))}. Mohly se podmínky lišit už na začátku?`);
      pridej('poradi', r('exp-uvnitr'), 1, je('exp-uvnitr') && `Každý prošel všemi podmínkami${volby('exp-poradi-vyvazene', 'exp-poradi-nahodne', 'exp-poradi-stejne') ? `, pořadí: ${volby('exp-poradi-vyvazene', 'exp-poradi-nahodne', 'exp-poradi-stejne')}` : ''}. Jak mohla jedna podmínka ovlivnit tu další?`);
      pridej('overeni', r('exp-overeni'), 1, experiment && (p('exp-overeni') ? `Že manipulace zafungovala, ověřujete takto: ${uv(p('exp-overeni'))}. Co to ukázalo?` : ma(v, 'mbq2m') && 'Podle čeho víte, že manipulace zafungovala?'));
      // intervence a měření v čase
      pridej('intervence', r('intervence-obsah'), 1, p('intervence-obsah') && `Intervenci popisujete takto: ${uv(p('intervence-obsah'))}. Která její část podle vás působila?`);
      pridej('odstupy', r('cas-odstupy'), 2, p('cas-odstupy') && `Kdy měříte: ${uv(p('cas-odstupy'))}. Proč tento odstup odpovídá tomu, co zkoumáte?`);
      pridej('ubytek', r('cas-ubytek'), 1, p('cas-ubytek') && `Počítal/a jste, že nedokončí ${uv(p('cas-ubytek') + (/[%\p{L}]/u.test(p('cas-ubytek')) ? '' : ' %'))}. Kolik lidí opravdu odešlo a čím se lišili od ostatních?`);
      pridej('pilot', r('pilot'), 1, je('pilot') && 'Jde o pilotní studii. Podle čeho doporučíte, jestli má na ni navázat velká studie?');
      // validace nástroje
      const validita = volby('val-d-obsah', 'val-d-procesy', 'val-d-struktura', 'val-d-vztahy', 'val-d-skupiny', 'val-d-kriterium', 'val-d-invariance');
      pridej('validita', r('val-d-obsah'), 1, validita && `Validitu dokládáte takto: ${validita}. Který z těchto důkazů je nejslabší${p('val-pouziti') ? ` pro použití ${uv(p('val-pouziti'))}` : ''}?`);
      pridej('preklad', r('val-preklad'), 1, je('val-preklad') && 'Nástroj jste překládal/a. Podle čeho víte, že položky znamenají v češtině totéž co v originále?');
      pridej('kriteria-modelu', r('val-kriteria'), 1, p('val-kriteria') && `Model přijímáte podle těchto kritérií: ${uv(p('val-kriteria'))}. Co uděláte, když je splní jen některá?`);
      // smíšený výzkum
      pridej('smis-proc', r('smis-proc'), 2, p('smis-proc') && `Pro spojení obou částí uvádíte: ${uv(p('smis-proc'))}. Co byste bez druhé části nezjistil/a?`);
      pridej('smis-spojeni', r('smis-spojeni'), 1, p('smis-spojeni') && `Výsledky obou částí spojujete takto: ${uv(p('smis-spojeni'))}. V čem si odporují?`);
      pridej('smis-lide', r('smis-lide-vybrani'), 2, je('smis-lide-vybrani') && 'Do druhé části jste vybral/a lidi z první. Koho jste tím vynechal/a?');
      const hyp = Formular.rozdelHypotezy(txt(v, 't2hu2')).filter((x) => x.x.trim());
      pridej('teorie', 't2hu2', 2, hyp.length && `${hyp[0].h || 'H1'}: ${uv(hyp[0].x.split('\n')[0])}. O jakou teorii nebo studie se opírá?`);
      const g = graf(v), uzly = g ? [...g.uzly.values()] : [], jmena = (fn) => uzly.filter(fn).map((u) => u.name);
      const kontroluji = jmena((u) => u.role.has('adjusted')), latentni = jmena((u) => u.role.has('latent')), volne = jmena((u) => !u.role.size);
      pridej('kontroluji', 'whs83', 1, kontroluji.length ? `Podle DAGu kontrolujete ${seznamUv(kontroluji)}. Proč právě ${kontroluji.length > 1 ? 'tyto proměnné' : 'tuto proměnnou'}?` :
        txt(v, '09muw') && `Kontrolujete: ${uv(txt(v, '09muw'))}. Podle čeho jste to vybral/a?`);
      pridej('latentni', 'whs83', 1, latentni.length && (latentni.length > 1 ? `V DAGu máte neměřené proměnné ${seznamUv(latentni)}. Jak mohly výsledek ovlivnit?` : `V DAGu máte neměřenou proměnnou ${seznamUv(latentni)}. Jak mohla výsledek ovlivnit?`));
      pridej('volne', 'whs83', 2, kontroluji.length && volne.length && (volne.length > 1 ? `V DAGu jsou i proměnné ${seznamUv(volne)}, které nekontrolujete. Proč?` : `V DAGu je i proměnná ${seznamUv(volne)}, kterou nekontrolujete. Proč?`));
      const zp = nastroje(v).find((x) => x.zp);
      pridej('nastroj', '6x8dh', 2, zp && `Závislou proměnnou měříte nástrojem ${uv(zp.cim)}. Čím doložíte, že měří to, co má?`);
      pridej('populace', 'uszn2', 2, txt(v, 'uszn2') && `Zkoumal/a jste: ${uv(txt(v, 'uszn2'))}. Na koho dalšího se dají výsledky vztáhnout?`);
      pridej('efekt', '0qzhs', 1, txt(v, '0qzhs') && `Vzorek jste plánoval/a na efekt ${uv(txt(v, '0qzhs'))}. Z čeho ten odhad vychází?`);
      pridej('presnost', r('presnost-kolik'), 1, p('presnost-kolik') && `Vzorek jste plánoval/a na tuto přesnost odhadu: ${uv(p('presnost-kolik'))}. Jak široký 95% CI nakonec vyšel?`);
      const an = cislo(v, r('analyzovano')), zacalo = cislo(v, r('zacalo')), pryc = cislo(v, r('vyrazeno')), { potreba } = vypocetLidi(v), plan = Kontrola.planZTextu(txt(v, '8zhyt'));
      const vstoupilo = `Do výzkumu ${zacalo === 1 ? 'vstoupil' : zacalo < 5 ? 'vstoupili' : 'vstoupilo'} ${CL.tvar(zacalo, 'člověk', 'lidé', 'lidí')}`;
      // plánovaný počet je i s rezervou, srovnat ho jde jen s tím, kolik lidí začalo
      pridej('vzorek', r('analyzovano'), 1, an > 0 && (potreba > 0 ? an < potreba && `Analyzujete ${lidi(an)}, podle výpočtu síly testu jich bylo potřeba ${potreba}. Co to znamená pro interpretaci?` :
        zacalo > 0 && plan > zacalo && `${vstoupilo}, v plánu jich bylo ${plan}. Co to znamená pro interpretaci?`));
      pridej('vyrazeni', r('vyrazeno'), 1, pryc > 0 && zacalo > pryc && `${vstoupilo}, ${pryc} ${pryc === 1 ? 'nedokončil nebo jste ho vyřadil/a' : pryc < 5 ? 'nedokončili nebo jste je vyřadil/a' : 'nedokončilo nebo jste je vyřadil/a'}. Jak by výsledek vypadal, kdyby v analýze ${pryc === 1 ? 'zůstal' : 'zůstali'}?`);
      const vyslo = (window.Zapis ? bezpecne(() => Zapis.vysledky(v), []) : [])[0];
      pridej('vysledek', 'pg6lv', 1, vyslo && `${vyslo.h ? `U ${vyslo.h} vám vyšlo` : 'Vyšlo vám'} ${pevne(vyslo.text)}. Vysvětlete to vlastními slovy, bez čísel.`);
      const test = Formular.rozdelHypotezy(txt(v, 'k8u8u'))[0];
      pridej('test', 'k8u8u', 2, test && test.x.trim() && `${test.h ? `${test.h} ověřujete` : 'Hypotézy ověřujete'} takto: ${uv(test.x)}. Proč právě tímto postupem?`);
      pridej('odchylky', odchylky, 1, txt(v, odchylky) && `Od plánu jste se odchýlil/a: ${uv(txt(v, odchylky))}. Jak to mění vaše závěry?`);
      pridej('vyjde', 'pg6lv', 2, txt(v, 'pg6lv') && `Pro případ, že hypotéza vyjde, máte napsáno: ${uv(txt(v, 'pg6lv'))}. Co z toho platí po analýze?`);
      pridej('limity', '20ioe', 1, txt(v, '20ioe') && `Závěry podle vás může ohrozit: ${uv(txt(v, '20ioe'))}. Co z toho je nejvážnější?`);
    } else if (v === 'k') {
      const design = [...zaskrtnute(v, ['nwoxw', 'be823', r('design-gdi'), 'v4uo5', 'p0mns', '72ao1', 'ayeim', '231c2']), txt(v, 'xt85m')].filter(Boolean);
      pridej('vztah', '0fnn4', 1, txt(v, '0fnn4') && `Svůj vztah k tématu popisujete takto: ${uv(txt(v, '0fnn4'))}. Jak ovlivnil rozhovory a interpretaci?`);
      pridej('cekam', 'bi0pj', 1, txt(v, 'bi0pj') && `Čekal/a jste, že najdete: ${uv(txt(v, 'bi0pj'))}. Co vás v datech překvapilo?`);
      pridej('design', 'r-nwoxw', 2, design.length && `Design práce: ${design.join(', ')}. Proč jste zvolil/a právě tento?`);
      pridej('postup', 'q2y6p', 1, txt(v, 'q2y6p') && `Analyzujete podle postupu ${uv(txt(v, 'q2y6p'))}. Ukažte na jednom příkladu, jak jste podle něj postupoval/a.`);
      pridej('podoba', r('ta-reflexivni'), 1, je('ta-reflexivni') && 'Děláte reflexivní tematickou analýzu. Kde je v práci vidět, jak jste témata utvářel/a vy?');
      pridej('pripad', r('pripad'), 1, p('pripad') && `Případ popisujete takto: ${uv(p('pripad'))}. Co se z něj dá říct o jiných případech?`);
      pridej('domeny', r('domeny'), 2, p('domeny') && `Domény jsou: ${uv(p('domeny'))}. Co se do nich nevešlo?`);
      // fokusní skupiny, odpovědi z dotazníku, texty
      pridej('skupina', '8zoaq', 1, ma(v, '8zoaq') && 'Vedl/a jste fokusní skupiny. Co lidé možná neřekli, protože je slyšeli ostatní?');
      pridej('slozeni', r('fs-rozdeleni'), 2, p('fs-rozdeleni') && `Lidi do skupin jste rozdělil/a takto: ${uv(p('fs-rozdeleni'))}. Jak to ovlivnilo, o čem mluvili?`);
      pridej('odpovedi', r('data-otevrene'), 1, je('data-otevrene') && !je('ot-doptat') && 'Část dat jsou písemné odpovědi, na které se nešlo doptat. Co jste z nich proto nezjistil/a?');
      pridej('texty', r('txt-kriteria'), 1, p('txt-kriteria') && `Texty jste vybral/a podle těchto kritérií: ${uv(p('txt-kriteria'))}. Co se tím do analýzy nedostalo?`);
      pridej('pozorovani', r('poz-role'), 1, p('poz-role') && `Svou roli při pozorování popisujete takto: ${uv(p('poz-role'))}. Jak mohla vaše přítomnost změnit to, co se dělo?`);
      pridej('internet', r('txt-internet'), 1, je('txt-internet') && 'Pracujete s příspěvky z internetu. Jak jste zařídil/a, aby jejich autory nešlo dohledat?');
      pridej('smis', r('smis-je'), 2, je('smis-je') && 'Práce má i kvantitativní část. Co jste díky kvalitativní části zjistil/a navíc?');
      const rozhovoru = cislo(v, r('rozhovoru')), saturace = r('saturace');
      pridej('zduvodneni', r('pocet-zduvodneni'), 2, p('pocet-zduvodneni') && `Počet participantů zdůvodňujete takto: ${uv(p('pocet-zduvodneni'))}. Platí to i zpětně?`);
      pridej('pocet', txt(v, saturace) ? saturace : r('rozhovoru'), 1, txt(v, saturace) ? `O ukončení sběru píšete: ${uv(txt(v, saturace))}. Co by mohla přinést další data?` :
        rozhovoru > 0 && `Počet rozhovorů: ${rozhovoru}. Podle čeho jste poznal/a, že to stačí?`);
      const osloveno = cislo(v, r('osloveno')), odmitli = cislo(v, r('odmitli'));
      pridej('odmitli', r('odmitli'), 2, odmitli > 0 && osloveno > odmitli && `${je('vyber-samovyber') ? `Přihlášených bylo ${osloveno}` : `Oslovil/a jste ${lidi(osloveno)}`}, ${odmitli} z nich ${odmitli === 1 ? 'odmítl nebo odstoupil' : odmitli < 5 ? 'odmítli nebo odstoupili' : 'odmítlo nebo odstoupilo'}. Co to znamená pro vaše závěry?`);
      const m = mapaTemat(v), stred = m && m.u.find((p) => p.t === 1), te = m ? m.u.filter((p) => !p.t).map((p) => p.n) : [];
      pridej('stred', 'pg6lv', 2, stred && `Ústřední pojem vaší mapy je ${uv(stred.n)}. Kterými výpověďmi ho doložíte?`);
      pridej('hranice', 'pg6lv', 1, te.length > 1 && `V mapě máte témata ${uv(te[0])} a ${uv(te[1])}. Kde mezi nimi vede hranice?`);
      pridej('nesedi', 'dq02i', 1, txt(v, 'dq02i') && `Do témat vám nesedí: ${uv(txt(v, 'dq02i'))}. Jak jste s tím naložil/a?`);
      const kvalita = (D.listy.k.oddily.find((x) => x.id === 'kvalita') || { bloky: [] }).bloky.flatMap((b) => b.prvky || []).filter((x) => x.b === 'check');
      const vybrana = zaskrtnute(v, kvalita.map((x) => x.id));
      pridej('kvalita', kvalita.length && `r-${kvalita[0].id}`, 2, vybrana.length && `Kvalitu analýzy zajišťujete takto: ${vybrana.join(', ')}. Co se díky tomu v analýze změnilo?`);
      pridej('odchylky', odchylky, 2, txt(v, odchylky) && `Od plánu jste se odchýlil/a: ${uv(txt(v, odchylky))}. Jak to mění vaše závěry?`);
      pridej('prenos', '20ioe', 1, txt(v, '20ioe') && `O dosahu závěrů píšete: ${uv(txt(v, '20ioe'))}. Podle čeho čtenář pozná, jestli platí i jinde?`);
    } else {
      const seznamSe = je('typ-systematický') || je('typ-scoping') || je('typ-metaanalýza') || je('typ-jiny'), typ = typyPrehledu();
      pridej('typ', `r-${r('typ-narativní')}`, 2, typ.length && `Typ práce: ${typ.join(', ')}. Proč jste zvolil/a právě tento?`);
      const db = [...zaskrtnute(v, Object.keys(D.role.p).filter((k) => k.startsWith('db-') && k !== 'db-jina').map(r)), txt(v, r('db-jina'))].filter(Boolean);
      pridej('databaze', `r-${r('db-PsycINFO')}`, 1, db.length && `Prohledal/a jste: ${db.join(', ')}. Co jste tím mohl/a minout?`);
      pridej('vyraz', r('vyraz'), 1, txt(v, r('vyraz')) && `Hledal/a jste výrazem ${uv(txt(v, r('vyraz')))}. Která slova jste zvažoval/a a vynechal/a?`);
      pridej('datum', r('datum'), 2, p('datum') && `Naposledy jste hledal/a: ${p('datum')}. Co mohlo vyjít od té doby?`);
      const zarazeni = r('zarazeni'), synteza = r('synteza');
      pridej('protokol', r('protokol-sepsany'), 1, seznamSe && (p('odchylky') ? `Od protokolu jste se odchýlil/a: ${uv(p('odchylky'))}. Jak to mohlo změnit výsledek?` :
        je('protokol-registrovany') ? 'Protokol je registrovaný. V čem se od něj hotový přehled liší?' : je('protokol-ne') && 'Protokol jste neregistroval/a. Podle čeho čtenář pozná, co jste rozhodl/a předem?'));
      pridej('udaje', r('udaje'), 2, p('udaje') && `Z každé studie zapisujete: ${uv(p('udaje'))}. Který z těchto údajů ve studiích nejčastěji chyběl?`);
      pridej('dukazy', r('sila-dukazu'), 1, p('sila-dukazu') && `Dobře a slabě doložená tvrzení odlišujete takto: ${uv(p('sila-dukazu'))}. Které tvrzení v práci má nejslabší oporu?`);
      pridej('proti', r('typ-narativní'), 1, je('typ-narativní') && !seznamSe && 'U narativního přehledu záleží na tom, které studie do něj vyberete. Které studie mluví proti vašim závěrům?');
      // metaanalýza
      pridej('model', r('ma-nahodne'), 1, volby('ma-nahodne', 'ma-fixni') && `Model metaanalýzy: ${volby('ma-nahodne', 'ma-fixni')}. Co tím o studiích předpokládáte?`);
      pridej('heterogenita', r('ma-heterogenita'), 1, p('ma-heterogenita') && `Rozdíly mezi studiemi popisujete takto: ${uv(p('ma-heterogenita'))}. Čím je vysvětlujete?`);
      pridej('publikacni', r('ma-publikacni'), 2, p('ma-publikacni') && `Publikační zkreslení posuzujete takto: ${uv(p('ma-publikacni'))}. Jak by se souhrnný efekt změnil, kdyby chyběly studie s malým efektem?`);
      // návrh vlastního výzkumu
      pridej('n-otazky', r('n-otazky'), 1, p('n-otazky') && `V návrhu se ptáte: ${uv(p('n-otazky'))}. Co v přehledu k té otázce vede?`);
      pridej('n-kdo', r('n-kdo'), 1, p('n-kdo') && `Do navrženého výzkumu chcete získat: ${uv(p('n-kdo'))}. Proč by tolik lidí stačilo?`);
      pridej('n-vysledky', r('n-vysledky'), 2, p('n-vysledky') && `Možné výsledky návrhu interpretujete takto: ${uv(p('n-vysledky'))}. Který by zpochybnil vaše předpoklady?`);
      pridej('kriteria', zarazeni, 1, txt(v, zarazeni) && `Kritéria zařazení jsou: ${uv(txt(v, zarazeni))}. Které z nich výsledek ovlivnilo nejvíc?`);
      pridej('sam', r('vybira-sam'), 1, je('vybira-sam') && !je('vybira-dva') && !je('vybira-cast') && 'Studie jste vybíral/a sám/sama. Jak jste ověřil/a, že jste nic nevyřadil/a omylem?');
      const nalezeno = cislo(v, r('nalezeno')), zarazeno = cislo(v, r('zarazeno'));
      pridej('pocty', r('zarazeno'), 1, zarazeno > 0 && nalezeno > zarazeno && `Nalezeno ${nalezeno}, zařazeno ${zarazeno}. Ve kterém kroku jich ubylo nejvíc a proč?`);
      pridej('kvalita', r('kvalita'), 1, txt(v, r('kvalita')) && `Kvalitu studií hodnotíte takto: ${uv(txt(v, r('kvalita')))}. Jak se slabší studie projevily v závěrech?`);
      pridej('synteza', synteza, 2, txt(v, synteza) && `Studie spojujete takto: ${uv(txt(v, synteza))}. Jaké jiné uspořádání jste zvažoval/a?`);
      pridej('plyne', 'pg6lv', 2, txt(v, 'pg6lv') && `Z přehledu podle vás plyne: ${uv(txt(v, 'pg6lv'))}. Které studie to dokládají nejlépe?`);
      pridej('limity', '20ioe', 1, txt(v, '20ioe') && `Limity přehledu jsou podle vás: ${uv(txt(v, '20ioe'))}. Který z nich je nejvážnější?`);
    }
    return s;
  }
  /** Nejvýš deset otázek: přednost mají ty z konkrétních rozhodnutí, pořadí zůstává podle listu. */
  function otazky(v) {
    const vse = sablony(v), poradi = [...Formular.kotvy(v).keys()];
    const vybrane = new Set([...vse].sort((a, b) => a.prednost - b.prednost).slice(0, 10));
    return vse.filter((x) => vybrane.has(x)).sort((a, b) => poradi.indexOf(a.id) - poradi.indexOf(b.id));
  }

  function obhajoba(v = CL.aktivni) {
    const seznam = otazky(v), moje = poznamky[klicListu(v)] = poznamky[klicListu(v)] || {};
    const box = h('div', { class: 'obhajoba' });
    if (!seznam.length) h('p', { text: 'V listu zatím není nic, z čeho by šly otázky složit.' }, box);
    else {
      h('p', { class: 'poznamka', text: 'Otázky vycházejí z toho, co máte v listu. Poznámky se do listu ani do odkazu neukládají a zmizí, když ' +
        'stránku zavřete. Vytiskněte si je, nebo zkopírujte.' }, box);
    }
    const ol = h('ol', { class: 'ob-otazky' }, box);
    seznam.forEach((x, i) => {
      const li = h('li', {}, ol), id = `ob-${v}-${x.klic}`;
      h('p', { class: 'ob-otazka', id: `${id}-q`, text: x.text }, li);
      const r = h('div', { class: 'ob-radek' }, li);
      h('label', { for: id, text: 'Poznámky' }, r);
      const b = h('button', { type: 'button', class: 'odkazove', 'data-skok': x.id, 'aria-label': `Ukázat v listu místo k otázce ${i + 1}`, text: 'Ukázat v listu' }, r);
      b.addEventListener('click', () => jdi(v, x.id, 'Zpět k otázkám', obhajoba));
      const ta = h('textarea', { id, rows: 2, spellcheck: 'true', 'aria-describedby': `${id}-q` }, li);
      ta.value = moje[x.klic] || '';
      ta.addEventListener('input', () => { moje[x.klic] = ta.value; nevytistene = true; Formular.roztahni(ta); });
    });
    const l = h('div', { class: 'lista-akci' }, box);
    if (seznam.length) {
      CL.tlacitko('Vytisknout', 'tisk', l, 'hlavni').addEventListener('click', () => { nevytistene = false; tiskni(sekceObhajoby(v), `Otázky k obhajobě ${txt(v, 'h48ld')}`); });
      CL.tlacitko('Zkopírovat', 'kopirovat', l).addEventListener('click', async () => {
        const text = seznam.map((x, i) => `${i + 1}. ${x.text}${(moje[x.klic] || '').trim() ? `\n${moje[x.klic].trim()}` : ''}`).join('\n\n');
        const ok = await CL.doSchranky(text);
        if (ok) nevytistene = false;
        CL.zprava(ok ? 'Otázky s poznámkami jsou zkopírované.' : 'Zkopírovat se nepodařilo.', !ok);
      });
    }
    h('button', { type: 'button', text: 'Hotovo' }, l).addEventListener('click', () => N.zavri());
    N.otevri('Otázky k obhajobě', box);
    box.querySelectorAll('textarea').forEach(Formular.roztahni);
    vratMisto(v);
  }
  /** Otázky k tisku: poznámka, nebo linky na psaní. */
  function sekceObhajoby(v) {
    const s = h('section', { class: 'prehled pr-tisk obhajoba' }), moje = poznamky[klicListu(v)] || {};
    h('h2', { text: 'Otázky k obhajobě' }, s);
    h('p', { class: 'pr-drobne', text: [txt(v, 'h48ld'), txt(v, 'n8f9a')].filter(Boolean).join(' · ') }, s);
    const ol = h('ol', { class: 'ob-otazky' }, s);
    for (const x of otazky(v)) {
      const li = h('li', {}, ol);
      h('p', { class: 'ob-otazka', text: x.text }, li);
      if ((moje[x.klic] || '').trim()) odstavec(li, moje[x.klic].trim()); else for (let i = 0; i < 3; i++) h('div', { class: 't-linka' }, li);
    }
    return s;
  }

  N.registruj({ verze: '*', skupina: 'vystupy', text: 'Přehled listu', ikona: 'oko', poradi: 5, akce: otevri });
  N.registruj({ verze: '*', skupina: 'vystupy', text: 'Otázky k obhajobě', ikona: 'otaznik', poradi: 80, akce: obhajoba, kdy: (v) => ma(v, 'z6bft') });
  CL.modul({
    init() {
      CL.on('dag-analyza', (v, info) => { dagInfo[v] = info; });
      CL.on('tisk-po', poTisku);
      window.addEventListener('beforeunload', (e) => {
        if (nevytistene && Object.values(poznamky).some((x) => Object.values(x).some((t) => t.trim()))) { e.preventDefault(); e.returnValue = ''; }
      });
    },
  });

  return { otevri, sekce, obhajoba, otazky, tiskni, shoda };
})();
