/* DAG v editoru DAGitty: editor v okně a most mezi ním a listem. Rozbor DAGu: co podle něj kontrolovat, texty pod DAGem
   a pravidla pro kontrolu listu. Sady ke kontrole počítá knihovna DAGitty, zbytek čisté funkce nad Dag.parse(). */
'use strict';
window.DagEditor = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { najdi, vstupPodle, policko, polePodleKlice, hodnota, cislo, parse, otevri, zavri } = N;

  let editorVerze = 'q', editor = null, knihovna = null, vlozeny = '', nacteny = false;      // nacteny = v editoru už je DAG z listu
  const dlgEditor = () => document.getElementById('dag-dialog');

  function hlaseniEditoru(text, chyba) {
    const out = document.getElementById('dag-hlaseni');
    out.textContent = text || '';
    out.classList.toggle('chyba', !!chyba);
  }

  /** Editor běží v iframe se sandboxem (dagitty/most.js); vrátí funkci posli(typ, kod) → Promise s odpovědí. */
  function nactiEditor() {
    if (editor) return editor;
    const ifr = document.getElementById('dag-editor');
    const cekaji = new Map();
    editor = new Promise((hotovo, chyba) => {
      const casovac = setTimeout(() => chyba(new Error('editor se nenačetl')), 15000);
      const posli = (typ, kod) => new Promise((ano, ne) => {
        const id = CL.noveId(6);
        const t = setTimeout(() => { cekaji.delete(id); ne(new Error('editor neodpověděl')); }, 8000);
        cekaji.set(id, (d) => { clearTimeout(t); if (d.ok) ano(d); else ne(new Error(d.chyba)); });
        ifr.contentWindow.postMessage({ most: 'dagitty', id, typ, kod }, '*');
      });
      window.addEventListener('message', (e) => {
        const d = e.data || {};
        if (e.source !== ifr.contentWindow || d.most !== 'dagitty') return;
        if (d.typ === 'pripraven') { clearTimeout(casovac); hotovo(posli); }
        else if (d.typ === 'esc') zavriEditor();
        else if (cekaji.has(d.id)) { const fn = cekaji.get(d.id); cekaji.delete(d.id); fn(d); }
      });
      ifr.src = 'dagitty/editor.html';
    });
    editor.catch(() => { editor = null; });
    return editor;
  }

  async function otevriEditor(v) {
    editorVerze = v;
    vlozeny = '';
    nacteny = false;
    hlaseniEditoru('Načítám editor…');
    dlgEditor().showModal();
    let posli;
    try { posli = await nactiEditor(); } catch (_) { hlaseniEditoru('Editor DAGitty se nepodařilo načíst. Zkuste stránku obnovit.', true); return; }
    try {
      await posli('nacti', Dag.proDagitty(CL.stav[v].g));
      vlozeny = (await posli('vrat')).kod;
      hlaseniEditoru('');
    } catch (_) { hlaseniEditoru('Uložený kód se do editoru nepodařilo načíst. Zkontrolujte ho v poli Model code.', true); }
    nacteny = true;
  }

  /** Vloží DAG z editoru do listu. Vrátí false, když je v kódu chyba (okno zůstane otevřené). */
  async function vlozZEditoru() {
    let kod;
    try { kod = (await (await nactiEditor())('vrat')).kod; } catch (err) {
      // parser DAGitty bere bez uvozovek jen písmena bez diakritiky, číslice, _ a tečku
      hlaseniEditoru('Kód v poli Model code obsahuje chybu. Názvy s diakritikou nebo s mezerou musí být v uvozovkách, ' +
        'například "Věk". Hlášení editoru: ' + (err && err.message ? err.message : err), true);
      return false;
    }
    if (kod !== vlozeny) CL.nastavDag(editorVerze, kod);
    vlozeny = kod;
    dlgEditor().close();
    const res = kod ? Dag.parse(kod) : null;
    if (res && res.chyba) CL.zprava('Kód je uložený, ale graf se nepodařilo vykreslit: ' + res.chyba, true);
    return true;
  }
  /** Esc a „Zavřít“: když se DAG změnil, zeptá se, jestli ho vložit. */
  async function zavriEditor() {
    let kod = vlozeny;
    try { kod = (await (await nactiEditor())('vrat')).kod; } catch (_) { /* rozepsaný kód s chybou */ }
    if (kod !== vlozeny && await CL.potvrd({ nadpis: 'Vložit změny do listu?', text: 'DAG v editoru se liší od toho, který je v listu.', ano: 'Vložit do listu', ne: 'Zahodit změny' })) { vlozZEditoru(); return; }
    if (dlgEditor().open) dlgEditor().close();
  }

  /** Na stránku se načítá jiný list: změny z editoru se zapíší do listu, ke kterému patří, a okno se zavře bez ptaní. */
  async function zavriSUlozenim() {
    if (!dlgEditor().open) return;
    if (nacteny) {
      try {
        const { kod } = await (await nactiEditor())('vrat');
        if (kod !== vlozeny) CL.nastavDag(editorVerze, kod);
        vlozeny = kod;
      } catch (_) { /* rozepsaný kód s chybou: v listu zůstane DAG, jaký byl */ }
    }
    dlgEditor().close();
  }

  function nastavEditorDialog() {
    document.getElementById('dag-pouzit').addEventListener('click', vlozZEditoru);
    document.getElementById('dag-odebrat').addEventListener('click', () => {
      const v = editorVerze, vrat = CL.najednou(v, () => CL.nastavDag(v, ''));
      dlgEditor().close();
      CL.zprava('DAG je odebraný z listu.', false, { text: 'Vrátit zpět', fn: vrat });
    });
    document.getElementById('dag-zrusit').addEventListener('click', zavriEditor);
    dlgEditor().addEventListener('cancel', (e) => { e.preventDefault(); zavriEditor(); });
  }

  function nactiKnihovnu() {
    if (window.GraphAnalyzer) return Promise.resolve();
    if (!knihovna) {
      knihovna = new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'dagitty/js/dagitty.js';
        s.onload = res;
        s.onerror = rej;
        document.head.appendChild(s);
      });
    }
    return knihovna;
  }

  // ---------- rozbor DAGu: čisté funkce bez stránky (testy běží v Node) ----------
  const MAX_ROZBOR = { uzlu: 40, hran: 120 };         // nad limit se sady nepočítají, aby cizí odkaz stránku nezastavil
  const MAX_SAD = 100;                                // víc sad knihovna nehledá
  const NEZNAME = 'Neznámé společné příčiny';         // uzly, které zakládá nástroj Doplnit DAG
  const drive = (y) => `${y} dříve`;
  const uv = (x) => `„${x}“`;                         // názvy proměnných se nedají skloňovat, proto v uvozovkách
  /** „A“, „B“ a „C“ */
  const vycet = (pole, a = 'a') => (pole.length < 2 ? pole.map(uv).join('') : `${pole.slice(0, -1).map(uv).join(', ')} ${a} ${uv(pole[pole.length - 1])}`);

  // porovnání názvu proměnné s textem na listu: bez diakritiky a velikosti písmen, slova podle prvních pěti písmen
  const bezDiakritiky = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const slova = (s) => bezDiakritiky(String(s || '').normalize('NFC').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')).split(/[^a-z0-9]+/).filter(Boolean);
  function stejneSlovo(a, b) {
    if (a === b) return true;
    const [k, d] = a.length <= b.length ? [a, b] : [b, a];
    if (k.length < 3) return false;
    return k.length >= 5 ? k.slice(0, 5) === d.slice(0, 5) : d.startsWith(k) && d.length - k.length <= 2;
  }
  /** Je proměnná v textu? Stačí jedno společné slovo; s vsechna = true musí být všechna. Zkratky do dvou písmen jen celé. */
  function vTextu(nazev, text, vsechna = false) {
    const vse = slova(nazev), dlouha = vse.filter((w) => w.length >= 3), moje = dlouha.length ? dlouha : vse, v = slova(text);
    if (!moje.length) return false;
    const je = (w) => v.some((x) => stejneSlovo(w, x));
    return vsechna ? moje.every(je) : moje.some(je);
  }

  /** Graf pro výpočty: šipky jako dvojice názvů, obousměrná šipka nahrazená neměřenou společnou příčinou. */
  function grafProRozbor(kod) {
    const res = Dag.parse(kod);
    if (res.chyba) return { chyba: 'kod' };
    const role = new Map([...res.graf.uzly.values()].map((u) => [u.name, new Set(u.role)]));
    const hrany = [];
    let bezSmeru = res.graf.typ === 'graph';
    for (const e of res.graf.hrany) {
      const [ma, mb] = e.marks;
      if (ma === 'sipka' && mb === 'sipka') {
        let n = `Neznámá příčina (${e.a}, ${e.b})`;
        while (role.has(n)) n += ' 2';
        role.set(n, new Set(['latent']));
        hrany.push([n, e.a], [n, e.b]);
      } else if (mb === 'sipka' && !ma) hrany.push([e.a, e.b]);
      else if (ma === 'sipka' && !mb) hrany.push([e.b, e.a]);
      else bezSmeru = true;
    }
    return { role, hrany, uzly: [...role.keys()], pocet: res.graf.uzly.size, sipek: res.graf.hrany.length, cyklus: res.graf.varovani.length > 0, bezSmeru };
  }

  /** Předci (nahoru) nebo potomci (dolů) proměnné; bez = proměnné, přes které se nejde. */
  function dosah(hrany, start, nahoru, bez = []) {
    const s = new Set(), fronta = [start];
    while (fronta.length) {
      const u = fronta.pop();
      for (const [a, b] of hrany) {
        const [z, d] = nahoru ? [b, a] : [a, b];
        if (z === u && d !== start && !s.has(d) && !bez.includes(d)) { s.add(d); fronta.push(d); }
      }
    }
    return s;
  }

  const razeni = (a, b) => a.localeCompare(b, 'cs');
  /** Graf pro knihovnu DAGitty s náhradními názvy: na názvech proměnných tak výpočet nezávisí. */
  function doKnihovny(g, x, y, { merene = false, kontrola = [] } = {}) {
    const radky = g.uzly.map((n, i) => {
      const r = n === x ? ['exposure'] : n === y ? ['outcome'] : [];
      if (!r.length && g.role.get(n).has('latent') && !merene) r.push('latent');
      if (!r.length && kontrola.includes(n)) r.push('adjusted');
      return `v${i}${r.length ? ` [${r.join(',')}]` : ''}`;
    });
    const id = new Map(g.uzly.map((n, i) => [n, `v${i}`]));
    return window.GraphParser.parseGuess(`dag {\n${radky.join('\n')}\n${g.hrany.map(([a, b]) => `${id.get(a)} -> ${id.get(b)}`).join('\n')}\n}`);
  }
  /** Dostatečné sady (od nejmenší); volby jako u doKnihovny, primy = pro přímý efekt. */
  function najdiSady(g, x, y, volby = {}) {
    const A = window.GraphAnalyzer, kg = doKnihovny(g, x, y, volby), bez = volby.kontrola || [];
    const sady = volby.primy ? A.listMsasDirectEffect(kg) : A.listMsasTotalEffect(kg, undefined, undefined, MAX_SAD);
    return sady.slice(0, MAX_SAD).map((s) => s.map((u) => g.uzly[Number(u.id.slice(1))]).filter((n) => !bez.includes(n)).sort(razeni))
      .sort((a, b) => a.length - b.length || razeni(a.join(), b.join()));
  }
  const staci = (g, x, y, kontrola) => window.GraphAnalyzer.isAdjustmentSet(doKnihovny(g, x, y, { kontrola }));

  /** Co je v grafu vidět o jedné dvojici prediktor (x) a závislá proměnná (y). */
  function rozborDvojice(g, x, y) {
    const jeLatent = (n) => g.role.get(n).has('latent');
    const predciX = dosah(g.hrany, x, true), predciY = dosah(g.hrany, y, true), potomciX = dosah(g.hrany, x, false), potomciY = dosah(g.hrany, y, false);
    const M = [...potomciX].filter((n) => predciY.has(n)).sort(razeni);
    const bezX = dosah(g.hrany, y, true, [x]);
    const spolecnePriciny = [...predciX].filter((n) => n !== y && bezX.has(n)).sort(razeni);
    // společné příčiny mediátoru a Y kromě prediktoru; patří mezi ně i ostatní mediátory
    const spolecneM = {};
    for (const m of M) {
      const kY = dosah(g.hrany, y, true, [x, m]);
      spolecneM[m] = [...dosah(g.hrany, m, true, [x])].filter((n) => n !== y && kY.has(n)).sort(razeni);
    }
    const jenJedna = g.uzly.filter((n) => n !== x && n !== y && !M.includes(n) && !spolecnePriciny.includes(n) && (predciX.has(n) || bezX.has(n)) && !predciX.has(y)).sort(razeni);
    const d = { x, y, M, spolecnePriciny, spolecneM, jenJedna, smer: predciY.has(x) ? 'x-y' : predciX.has(y) ? 'y-x' : 'zadny',
      nemerene: spolecnePriciny.filter(jeLatent), vyber: g.uzly.filter((n) => n !== x && n !== y && g.role.get(n).has('selected')).sort(razeni),
      sady: null, vicSad: false, castecna: null, vyberZkresluje: false, primy: null, nemereneM: {} };
    for (const m of M) d.nemereneM[m] = spolecneM[m].filter(jeLatent);
    if (!window.GraphAnalyzer || g.uzly.length > MAX_ROZBOR.uzlu || g.hrany.length > MAX_ROZBOR.hran) return d;
    d.sady = d.smer === 'y-x' ? [] : najdiSady(g, x, y);
    if (d.vyber.length && d.smer !== 'y-x') {           // ve vzorku jsou jen vybraní lidé: podle DAGu je to totéž jako kontrola
      const merene = !d.sady.length;                    // když sada není kvůli neměřené proměnné, zkouší se výběr bez ní
      const s = najdiSady(g, x, y, { kontrola: d.vyber, merene });
      if (!s.length) d.vyberZkresluje = d.sady.length > 0 || najdiSady(g, x, y, { merene }).length > 0;
      else if (!merene) d.sady = s;
    }
    d.vicSad = d.sady.length >= MAX_SAD;
    if (!d.sady.length && d.smer !== 'y-x') {           // úplná sada není: co z ní jde změřit a co ne
      const jineNez = (s) => s.filter((n) => jeLatent(n) && !spolecnePriciny.includes(n)).length;
      const s = najdiSady(g, x, y, { merene: true }).map((v) => ({ merene: v.filter((n) => !jeLatent(n)), nemerene: v.filter(jeLatent), jine: jineNez(v) }))
        .sort((a, b) => a.nemerene.length - b.nemerene.length || a.jine - b.jine || a.merene.length - b.merene.length)[0];
      if (s) d.castecna = { merene: s.merene, nemerene: s.nemerene };
    }
    // mediační analýza: v modelu jsou všechny měřené mediátory, primy = co se k nim musí kontrolovat navíc
    if (M.length) d.primy = najdiSady(g, x, y, { primy: true, kontrola: M.filter((m) => !jeLatent(m)) });
    d.zakazane = { potomciY: [...potomciY], potomciM: [...new Set(M.flatMap((m) => [...dosah(g.hrany, m, false)]))].filter((n) => n !== y && !M.includes(n) && !potomciY.has(n)) };
    return d;
  }

  /** Co je špatně na tom, že se kontroluje S. Vrátí [{ typ, n: [názvy], chybi: [názvy] }]; prázdné pole = v pořádku. */
  function posudKontrolu(g, d, S, mediace) {
    const out = [], { x, y } = d;
    if (!d.sady || d.smer === 'y-x') return out;
    let zbytek = S.filter((n) => n !== x && n !== y && g.role.has(n));
    const vyber = (typ, test) => { const n = zbytek.filter(test); zbytek = zbytek.filter((z) => !n.includes(z)); return n.length ? [{ typ, n, chybi: [] }] : []; };
    out.push(...vyber('nemerena', (n) => g.role.get(n).has('latent')));
    const med = vyber('mediator', (n) => d.M.includes(n));
    if (!mediace) out.push(...med);
    out.push(...vyber('potomekY', (n) => d.zakazane.potomciY.includes(n)), ...vyber('potomekM', (n) => d.zakazane.potomciM.includes(n)));
    if (!zbytek.length || !d.sady.length || staci(g, x, y, zbytek)) return out;
    const collider = zbytek.filter((n) => staci(g, x, y, zbytek.filter((z) => z !== n)));
    if (collider.length) return [...out, { typ: 'collider', n: [collider[0]], chybi: [] }];
    const chybi = d.sady.map((s) => s.filter((n) => !zbytek.includes(n))).filter((c) => staci(g, x, y, [...zbytek, ...c])).sort((a, b) => a.length - b.length)[0];
    return [...out, { typ: 'nestaci', n: zbytek, chybi: chybi || [] }];
  }

  /** Proměnné z DAGu, které jsou v poli „kontroluji“. „X → Y: A, B“ platí jen pro tu dvojici, „spánek nekontroluji“ se přeskočí.
      vse = false: něco v poli se v DAGu nenašlo (jiný název), stránka pak netvrdí, že kontrola nestačí. */
  function kontrolovaneZPole(uzly, text, d) {
    const out = new Set();
    let vse = true;
    for (const cast of String(text || '').split(/[;\n]/)) {
      const m = cast.match(/^(.*?)(?:→|->)(.*?):(.*)$/);
      if (m && !(vTextu(d.x, m[1], true) && vTextu(d.y, m[2], true))) continue;
      for (const kus of (m ? m[3] : cast).split(/[,+]/).filter((k) => k.trim())) {
        if (/nekontrol|nepat|nejde|ned[aá]m|\bbez\b|\bkrom/i.test(kus)) continue;
        const nalezene = uzly.filter((n) => vTextu(n, kus, true));
        if (!nalezene.length) vse = false;
        for (const n of nalezene) if (n !== d.x && n !== d.y) out.add(n);
      }
    }
    return { n: [...out].sort(razeni), vse };
  }

  const RE_MEDIACE = /medi(a[čc]|át|uj|ov)|zprostředk|(ne)?přím(ý|ého|ému|ém|ým) (vliv|efekt)/i;
  /** Odpovědi z nástroje Doplnit DAG pro dvojici x, y (CL.stav[v].da). Data z odkazu jsou cizí vstup, proto se všechno ověřuje.
      { x, y, n: 1 náhodně / 0 ne, b: 1 nic ho neovlivňuje, s: proč není neznámá společná příčina, o: proč ne opačný směr, m: { mediátor: proč }, u: […], c: { proměnná: 'a' | 'n' } } */
  function odpovedi(da, x, y, jedina) {
    const p = (da && Array.isArray(da.p) ? da.p : []).filter((o) => o && typeof o === 'object');
    const stejne = (a, b) => bezDiakritiky(a).trim() === bezDiakritiky(b).trim();
    const o = p.find((r) => stejne(r.x, x) && stejne(r.y, y)) || (jedina && p.length === 1 ? p[0] : null) || {};
    const t = (k) => (typeof o[k] === 'string' ? o[k] : undefined);
    const obj = (k) => (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? o[k] : {});
    return { n: o.n === 1 || o.n === 0 ? o.n : undefined, b: o.b === 1 ? 1 : 0, s: t('s'), o: t('o'), m: obj('m'), c: obj('c'),
      u: Array.isArray(o.u) ? o.u.filter((q) => typeof q === 'string') : undefined };
  }

  /** Celý rozbor DAGu. moznosti: { mediace, nahodne a uvnitr (z oddílu Design; uvnitr = každý projde všemi podmínkami), da (odpovědi z nástroje), kontroluji (text pole) }.
      První dvojice X a Y je i přímo ve výsledku (M, spolecnePriciny, smer, sady, castecna…), všechny jsou v poli dvojice. */
  function rozbor(kod, moznosti = {}) {
    const g = grafProRozbor(kod || '');
    if (g.chyba) return { stav: 'kod', dvojice: [], X: [], Y: [] };
    const sRoli = (r) => g.uzly.filter((n) => g.role.get(n).has(r)).sort(razeni);
    const X = sRoli('exposure'), Y = sRoli('outcome').filter((n) => !X.includes(n));
    const vysl = { stav: 'ok', X, Y, uzly: g.uzly, pocet: g.pocet, sipek: g.sipek, nemerene: sRoli('latent'), kontrolovane: sRoli('adjusted'), vyber: sRoli('selected'),
      dvojice: [], M: [], spolecnePriciny: [], smer: '', sady: null, castecna: null };
    if (!X.length || !Y.length) return { ...vysl, stav: 'bezXY' };
    if (g.bezSmeru) return { ...vysl, stav: 'bezSmeru' };
    if (g.cyklus) return { ...vysl, stav: 'cyklus' };
    if (g.uzly.length > MAX_ROZBOR.uzlu || g.hrany.length > MAX_ROZBOR.hran) return { ...vysl, stav: 'velky' };
    const pary = X.flatMap((x) => Y.map((y) => [x, y])).slice(0, 12);
    vysl.dvojice = pary.map(([x, y]) => {
      const d = rozborDvojice(g, x, y), o = odpovedi(moznosti.da, x, y, pary.length === 1);
      d.odpovedi = o;
      // podle Designu je náhodně přiřazený jen jediný prediktor; u víc prediktorů to říká až odpověď v nástroji Doplnit DAG
      d.nahodne = o.n === undefined ? !!moznosti.nahodne && X.length === 1 : o.n === 1;
      d.nahodneNevim = !!moznosti.nahodne && X.length > 1 && o.n === undefined && !o.b && !X.some((q) => q !== x && Y.some((r) => odpovedi(moznosti.da, q, r).n === 1));
      d.neovlivnitelne = !!o.b;
      d.primeRodice = g.hrany.filter(([, b]) => b === x).map(([a]) => a).sort(razeni);
      d.rodiceVyberu = d.vyber.length ? g.hrany.filter(([, b]) => b === d.vyber[0]).map(([a]) => a).sort(razeni) : [];
      d.kontrola = [];
      const vDagu = vysl.kontrolovane.filter((n) => n !== x && n !== y), pole = kontrolovaneZPole(g.uzly, moznosti.kontroluji, d);
      const posudky = new Map();                       // stejný nález z DAGu i z pole se ukáže jednou
      for (const [kde, S, vse] of [['pole', pole.n, pole.vse], ['dag', vDagu, true]]) {
        if (!S.length) continue;
        for (const p of posudKontrolu(g, d, S, moznosti.mediace)) {
          if (p.typ === 'nestaci' && !vse) continue;
          const k = JSON.stringify([p.typ, p.n, p.chybi]);
          if (posudky.has(k)) posudky.get(k).kde = 'oboje'; else posudky.set(k, { ...p, kde });
        }
      }
      d.kontrola = [...posudky.values()];
      return d;
    });
    const { M, spolecnePriciny, smer, sady, castecna } = vysl.dvojice[0];
    return { ...vysl, M, spolecnePriciny, smer, sady, castecna };
  }

  // ---------- věty pod DAGem ----------
  const MAX_UKAZAT = 4;                               // tolik sad se vypíše, další se jen zmíní
  const mnozstvi = (n, jedna, vic) => (n.length > 1 ? vic : jedna);
  function vetaKontroly(p, d) {
    const kde = { pole: `V poli „kontroluji“ máte ${vycet(p.n)}.`, dag: `V DAGu máte jako ${mnozstvi(p.n, 'kontrolovanou proměnnou', 'kontrolované proměnné')} ${vycet(p.n)}.`,
      oboje: `Kontrolujete ${vycet(p.n)}.` }[p.kde];
    if (p.typ === 'nemerena') return `${kde} V DAGu ${mnozstvi(p.n, 'je označená jako neměřená, kontrolovat ji', 'jsou označené jako neměřené, kontrolovat je')} proto nejde.`;
    if (p.typ === 'mediator') {
      return `${kde} Leží na cestě ${uv(d.x)} → ${uv(d.y)} (${mnozstvi(p.n, 'mediátor', 'mediátory')}). Kontrola skryje část celkového efektu. ` +
        `Pokud v mediační analýze odhadujete přímý efekt, ${mnozstvi(p.n, 'je mediátor', 'jsou mediátory')} v modelu správně.`;
    }
    if (p.typ === 'potomekY') return `${kde} Podle DAGu ${mnozstvi(p.n, 'je to následek', 'jsou to následky')} závislé proměnné ${uv(d.y)}. Kontrola odhad efektu zkreslí.`;
    if (p.typ === 'potomekM') return `${kde} Podle DAGu ${mnozstvi(p.n, 'je to následek', 'jsou to následky')} mediátoru. Kontrola skryje část celkového efektu.`;
    if (p.typ === 'collider') return `${kde} Je to collider a jeho kontrola otevírá zkreslující cestu mezi ${uv(d.x)} a ${uv(d.y)}.`;
    return `${kde} Pro efekt ${uv(d.x)} → ${uv(d.y)} to podle DAGu nestačí.${p.chybi.length ? ` Chybí ${vycet(p.chybi)}.` : ''}`;
  }

  /** Text pod DAG pro jednu dvojici: { web, tisk }. */
  function vetyDvojice(d, moznosti) {
    const X = uv(d.x), Y = uv(d.y), efekt = `efekt ${X} → ${Y}`, odst = [], web = [];
    const vyberem = d.vyberZkresluje ? `Zkreslení ${d.nahodne ? 'tím, kdo studii nedokončil' : 'výběrem vzorku'} (${vycet(d.vyber)})${d.nahodne ? ',' : ''} kontrola proměnných ` +
      `${d.sady.length ? 'neodstraní, popište ho v „Co může závěry ohrozit“.' : 'také neodstraní.'}` : '';
    let tisk;
    if (d.smer === 'y-x') {
      return { web: [`V DAGu vede cesta šipek od ${Y} k ${X}, tedy opačně, než předpokládá hypotéza. Vliv ${X} na ${Y} podle něj odhadnout nejde. Zkontrolujte směr šipek.`],
        tisk: `nejde určit, šipky vedou od ${Y} k ${X}` };
    }
    if (d.nahodne && d.primeRodice.length) {
      const ji = mnozstvi(d.primeRodice, 'ji', 'je');
      return { web: [`${moznosti.uvnitr ? `Každý projde všemi podmínkami, v DAGu do ${X}` : `${X} přiřazujete náhodně, v DAGu do ní`} ale ${mnozstvi(d.primeRodice, 'vede šipka', 'vedou šipky')} od ${vycet(d.primeRodice)}. ` +
        `Odeberte ${ji} v ${moznosti.vNastroji ? 'kroku Začátek' : 'nástroji Doplnit DAG'}. Dokud tam ${mnozstvi(d.primeRodice, 'je', 'jsou')}, stránka neurčí, co kontrolovat.`],
        tisk: `do ${moznosti.uvnitr ? 'podmínky' : 'náhodně přiřazené proměnné'} ${X} ${mnozstvi(d.primeRodice, 'vede v DAGu šipka', 'vedou v DAGu šipky')}` };
    }
    if (d.smer === 'zadny') web.push(`V DAGu od ${X} k ${Y} šipky nevedou. Tvrdíte tím, že ${X} na ${Y} vliv nemá.`);
    if (d.sady.length === 1 && !d.sady[0].length) {
      let t = `Podle DAGu pro ${efekt} nemusíte kontrolovat žádnou proměnnou`;
      if (d.nahodne) t += moznosti.uvnitr ? ', protože každý projde všemi podmínkami.' : `, protože ${X} přiřazujete náhodně.`;
      else if (d.nahodneNevim) {
        t += `. Platí to, když ${X} přiřazujete náhodně. Který z prediktorů to je, zaškrtněte v ${moznosti.vNastroji ? 'kroku Začátek' : 'nástroji Doplnit DAG v kroku Začátek'}.`;
      }
      else if (d.neovlivnitelne || (d.odpovedi.s || '').trim()) t += '.';
      else t += `. Platí to jen tehdy, když nic neovlivňuje obě proměnné zároveň. Ověřte to ${moznosti.vNastroji ? 'v kroku Společné příčiny' : 'nástrojem Doplnit DAG'}.`;
      web.push(t);
      tisk = 'nic';
    } else if (d.sady.length) {
      const ukaz = d.sady.slice(0, MAX_UKAZAT), dalsi = d.sady.length > MAX_UKAZAT;
      web.push(d.sady.length === 1 ? `Podle DAGu stačí pro ${efekt} kontrolovat: ${d.sady[0].join(', ')}.` :
        `Podle DAGu stačí pro ${efekt} kontrolovat jednu z těchto sad: ${ukaz.map((s) => `{${s.join(', ')}}`).join('; ')}.${dalsi ? ' Existují i další sady.' : ''}`);
      if (!d.vyberZkresluje) web.push('Platí to, pokud v DAGu žádná společná příčina nechybí.');
      tisk = d.sady.length === 1 ? d.sady[0].join(', ') : ukaz.map((s) => `{${s.join(', ')}}`).join(' nebo ') + (dalsi ? ' nebo další sada' : '');
    } else {
      const { merene, nemerene } = d.castecna || { merene: [], nemerene: [] };
      if (nemerene.length) {
        const proc = `, protože obě proměnné ovlivňuje něco, co neměříte: ${nemerene.join(', ')}.`;
        if (merene.length) odst.push(`Pro ${efekt} podle DAGu kontrolujte aspoň: ${merene.join(', ')}.`);
        web.push(merene.length ? `Bez zkreslení ho ani potom odhadnout nejde${proc}` : `Podle DAGu ${efekt} bez zkreslení odhadnout nejde${proc}`,
          `Bez náhodného přiřazení to tak bývá často. ${mnozstvi(nemerene, 'Proměnnou', 'Proměnné')} v DAGu nechte a zbylé zkreslení popište v „Co může závěry ohrozit“.`);
        tisk = `${merene.length ? `${merene.join(', ')}; zkreslení zůstává kvůli` : 'bez zkreslení odhadnout nejde kvůli'}: ${nemerene.join(', ')}`;
      } else {
        web.push(`Podle DAGu ${efekt} bez zkreslení odhadnout nejde, žádná sada měřených proměnných nestačí.`);
        tisk = 'nejde, žádná sada nestačí';
      }
    }
    odst.push(web.join(' '));
    if (vyberem) { odst.push(vyberem); tisk += d.nahodne ? '; zůstává zkreslení tím, kdo studii nedokončil' : '; zůstává zkreslení výběrem vzorku'; }
    if (moznosti.mediace && d.M.length) {               // věta o přímém efektu jen s mediační hypotézou
      const zle = d.M.filter((m) => d.nemereneM[m].length), nemereny = d.M.filter((m) => moznosti.latentni.includes(m));
      if (nemereny.length) odst.push(`Efekt přes ${vycet(nemereny)} odhadnout nejde, v DAGu to máte jako ${mnozstvi(nemereny, 'neměřenou proměnnou', 'neměřené proměnné')}.`);
      else if (zle.length) {
        odst.push(`Přímý efekt a efekt přes ${vycet(zle)} podle DAGu bez zkreslení odhadnout nejde, protože ${uv(zle[0])} a ${Y} mají neměřenou společnou příčinu: ${d.nemereneM[zle[0]].join(', ')}.`);
      } else if (d.primy && d.primy.length) {
        const navic = d.primy[0];
        odst.push(`Pro přímý efekt patří do modelu ${mnozstvi(d.M, 'mediátor', 'mediátory')} (${d.M.join(', ')})` +
          `${navic.length ? ` a ${mnozstvi(navic, 'kontrolovaná proměnná', 'kontrolované proměnné')} (${navic.join(', ')})` : ''}.`);
      }
    }
    return { web: odst, tisk };
  }

  /** Výsledek pro kartu DAGu, tisk a kontrolu: { web, tisk, sady, castecna, varovani, rozbor }. */
  function analyzaDagu(kod, moznosti = {}) {
    const r = rozbor(kod, moznosti), jen = (web) => ({ web, tisk: '', sady: null, castecna: null, varovani: [], rozbor: r });
    if (r.stav === 'kod') return null;
    if (r.stav === 'bezXY') {                          // bez varovani: přehled a tisk podle toho poznají, že není co ukázat
      const co = r.X.length ? 'závislou proměnnou (Y)' : r.Y.length ? 'prediktor (X)' : 'prediktor (X) a závislou proměnnou (Y)';
      return { ...jen(`Až v DAGu označíte ${co}, ukáže se tady, co podle něj kontrolovat.`), varovani: undefined };
    }
    if (r.stav === 'bezSmeru') return jen('Některá čára v DAGu nemá směr. Doplňte ho, potom stránka určí, co kontrolovat.');
    if (r.stav === 'cyklus') return jen('Šipky v DAGu vedou dokola, proto nejde určit, co kontrolovat. Opačný směr zakreslíte jako dřívější hodnotu proměnné, přidá ji nástroj Doplnit DAG.');
    if (r.stav === 'velky') return jen(`DAG je větší než ${MAX_ROZBOR.uzlu} proměnných nebo ${MAX_ROZBOR.hran} šipek, stránka proto neurčuje, co kontrolovat. Proměnné se stejnými šipkami můžete spojit do jedné.`);
    if (!r.dvojice[0].sady) return jen('');              // knihovna se ještě nenačetla
    const vety = r.dvojice.map((d) => vetyDvojice(d, { mediace: moznosti.mediace, latentni: r.nemerene, vNastroji: moznosti.vNastroji, uvnitr: moznosti.uvnitr }));
    const vic = r.dvojice.length > 1;
    return { web: vety.flatMap((x) => x.web).join('\n'), tisk: vety.map((x, i) => (vic ? `${r.dvojice[i].x} → ${r.dvojice[i].y}: ` : '') + x.tisk).join('; '),
      sady: r.sady, castecna: r.castecna, varovani: [...new Set(r.dvojice.flatMap((d) => d.kontrola.map((p) => vetaKontroly(p, d))))], rozbor: r };
  }

  /** Upozornění kontroly listu k DAGu podle důležitosti. vstup: moznosti rozboru + { popis: jen popisná otázka, mereni, maPrediktor, limity }.
      Vrátí [{ id, nadpis, videl, proc, co, kotva: 'dag'|'mereni'|'limity', krok }]. */
  function pravidla(kod, vstup = {}) {
    if (!kod) return [];
    const info = analyzaDagu(kod, vstup);
    if (!info || info.rozbor.stav !== 'ok' || !info.rozbor.sady) return [];
    const r = info.rozbor, limity = vstup.limity || '', nalezy = [];
    /** Přidá upozornění pro první dvojici, která podmínku splní: od každého pravidla nejvýš jedno. */
    const pravidlo = (id, kotva, krok, fn) => { for (const d of r.dvojice) { const n = fn(d); if (n) { nalezy.push({ id, kotva, krok, ...n }); return; } } };
    const maDuvod = (d) => !!(d.odpovedi.s || '').trim();
    const pozorovaci = (d) => !vstup.popis && !d.nahodne && !d.nahodneNevim && !d.neovlivnitelne && d.smer !== 'y-x' && !maDuvod(d);

    pravidlo('bezSpolecnePriciny', 'dag', 'priciny', (d) => {
      if (!pozorovaci(d) || d.spolecnePriciny.length) return null;
      const jenM = r.uzly.every((n) => n === d.x || n === d.y || d.M.includes(n));
      return { nadpis: 'V DAGu není nic, co by ovlivňovalo prediktor i závislou proměnnou',
        videl: jenM ? `V DAGu jsou jen proměnné ${vycet([d.x, ...d.M, d.y])}.` :
          `Žádná proměnná v DAGu neovlivňuje ${uv(d.x)} a zároveň ${uv(d.y)}.${d.jenJedna.length ? ` Jen jednu z nich ovlivňuje: ${d.jenJedna.map(uv).join(', ')}.` : ''}`,
        proc: (d.smer === 'x-y' ? `DAG bez společné příčiny tvrdí, že žádná neexistuje a že celá souvislost mezi ${uv(d.x)} a ${uv(d.y)} je vliv ${uv(d.x)}.` :
          `DAG bez šipky i bez společné příčiny tvrdí, že ${uv(d.x)} a ${uv(d.y)} spolu nesouvisí.`) + ' U dat bez náhodného přiřazení je to velmi silný předpoklad.',
        co: 'Otevřete nástroj Doplnit DAG a projděte krok Společné příčiny. Zakreslete i to, co nezměříte. Když prediktor nic z toho, co zkoumáte, ovlivnit nemůže (například věk), zaškrtněte to v kroku Začátek.' };
    });
    pravidlo('bezNemerene', 'dag', 'priciny', (d) => {
      if (!pozorovaci(d) || !d.spolecnePriciny.length || r.nemerene.length) return null;
      return { nadpis: 'V DAGu není žádná neměřená proměnná',
        videl: `${uv(d.x)} i ${uv(d.y)} v DAGu ovlivňuje: ${d.spolecnePriciny.map(uv).join(', ')}. Jako neměřená v něm není označená žádná proměnná.`,
        proc: `DAG tím tvrdí, že měříte všechno, co ovlivňuje ${uv(d.x)} i ${uv(d.y)}. Neměřená společná příčina vztah zkresluje, i když ji nezakreslíte.`,
        co: 'Projděte v nástroji Doplnit DAG krok Společné příčiny a přidejte i to, co neměříte nebo neumíte pojmenovat. Když máte přesvědčivý důvod, proč nic takového není, upozornění odložte tlačítkem „Vím o tom“.' };
    });
    if (info.varovani.length) {
      nalezy.push({ id: 'kontrolaZkresluje', kotva: 'dag', krok: 'souhrn', nadpis: 'DAG: kontrola některé proměnné může výsledek zkreslit', videl: info.varovani.join(' '),
        proc: 'Kontrola mediátoru skryje část celkového efektu. Kontrola collideru může vytvořit vztah, který mezi proměnnými není.',
        co: 'Porovnejte pole „kontroluji (podle DAGu)“ a kontrolované proměnné v DAGu s tím, co stránka radí pod DAGem.' });
    }
    pravidlo('nemerenaMimoLimity', 'limity', 'souhrn', (d) => {
      const U = (d.castecna && d.castecna.nemerene.length ? d.castecna.nemerene : d.nemerene);
      if (vstup.popis || d.nahodne || d.sady.length || d.smer === 'y-x' || !U.length || /neměřen/i.test(limity)) return null;
      const zNastroje = (n) => n === NEZNAME || n === drive(d.y) || n.startsWith('Neznám');
      if (U.some((n) => (zNastroje(n) ? /neměř|opačn|dřív/i.test(limity) : vTextu(n, limity)))) return null;
      return { nadpis: 'Neměřená proměnná z DAGu chybí v tom, co může závěry ohrozit',
        videl: `Podle DAGu zkresluje vztah ${uv(d.x)} a ${uv(d.y)} to, co neměříte: ${U.map(uv).join(', ')}. V poli „Co může závěry ohrozit“ o tom nic není.`,
        proc: 'Proměnnou v DAGu nechte. Kdybyste ji smazal/a, zkreslení by zůstalo a z práce by to nebylo poznat.',
        co: 'Zvažte, jestli ji nejde změřit, nebo kontrolovat proměnnou, přes kterou působí. Pokud ne, napište ji do „Co může závěry ohrozit“ a v závěru pište o souvislosti.' };
    });
    pravidlo('kontrolaBezMereni', 'mereni', 'souhrn', (d) => {
      const sady = sadyDvojice(d);
      if (!vstup.maPrediktor || !sady.length || d.vicSad) return null;
      const chybi = sady.map((s) => s.filter((n) => !vTextu(n, vstup.mereni || ''))).sort((a, b) => a.length - b.length)[0];
      if (!chybi.length) return null;
      const vic = chybi.length > 1;
      return { nadpis: vic ? 'Podle DAGu máte kontrolovat proměnné, které nejsou v Měření' : 'Podle DAGu máte kontrolovat proměnnou, která není v Měření',
        videl: `DAG doporučuje kontrolovat ${vycet(chybi)}. V oddílu Měření ${vic ? 'tyto proměnné nejsou' : 'tato proměnná není'}.`,
        proc: 'Kontrolovat jde jen to, co změříte, a po sběru už proměnnou obvykle nedoplníte.',
        co: `Přidejte ${vic ? 'je' : 'ji'} do Měření, nebo ${vic ? 'je' : 'ji'} v DAGu označte jako ${vic ? 'neměřené' : 'neměřenou'} a stránka ukáže, co to znamená pro závěr. Pokud ${vic ? 'je' : 'ji'} v Měření máte pod jiným názvem, upozornění odložte tlačítkem „Vím o tom“.` };
    });
    if (vstup.mediace) {
      pravidlo('mediatorBezSpolecnePriciny', 'dag', 'mediator', (d) => {
        const m = d.M.find((q) => !d.spolecneM[q].length && !String(d.odpovedi.m[q] || '').trim());
        if (!m) return null;
        return { nadpis: 'Mediátor a závislá proměnná nemají v DAGu kromě prediktoru žádnou společnou příčinu',
          videl: `Testujete mediaci přes ${uv(m)}. Kromě ${uv(d.x)} v DAGu není nic, co by ovlivňovalo ${uv(m)} a zároveň ${uv(d.y)}.`,
          proc: 'Mediační analýza předpokládá, že společné příčiny mediátoru a závislé proměnné měříte a kontrolujete. Když některá chybí, je odhad přímého i nepřímého efektu zkreslený. Platí to i v experimentu, protože mediátor lidem náhodně nepřiřazujete.',
          co: 'Projděte v nástroji Doplnit DAG krok Mediátor. Proměnné, které změříte, přidejte do modelu, neměřené napište do „Co může závěry ohrozit“.' };
      });
    }
    pravidlo('vyberZkresluje', 'limity', 'vyber', (d) => {
      if (!d.vyberZkresluje || /výběr|nábor|účast|návratnost|dokonč|odchod|odeš|odejd/i.test(limity)) return null;
      if (d.nahodne) {
        return { nadpis: 'Odchod lidí ze studie může srovnání podmínek zkreslit', videl: `To, kdo studii dokončí (${uv(d.vyber[0])}), v DAGu ovlivňuje ${vycet(d.rodiceVyberu)}.`,
          proc: 'Náhodné zařazení vyrovná podmínky jen na začátku. Když z každé odejdou jiní lidé, zbylé skupiny srovnatelné nejsou a kontrola měřených proměnných to podle DAGu neodstraní.',
          co: 'Sledujte, kolik lidí v které podmínce odešlo a proč, analyzujte je v podmínce, do které byli zařazeni, a rozdíl popište v „Co může závěry ohrozit“.' };
      }
      return { nadpis: 'Způsob, jakým se lidé do studie dostanou, může vztah zkreslit',
        videl: d.rodiceVyberu.length > 1 ? `Proměnná ${uv(d.vyber[0])} je v DAGu collider: vedou do ní šipky od ${uv(d.x)} i ${uv(d.y)} nebo od proměnných, které s nimi souvisejí.` :
          `To, kdo je ve vzorku (${uv(d.vyber[0])}), v DAGu ovlivňuje ${vycet(d.rodiceVyberu)}.`,
        proc: 'Ve vzorku jsou jen lidé, kteří se zúčastnili. Mezi nimi může být vztah, který v populaci není, a kontrola měřených proměnných ho podle DAGu neodstraní.',
        co: `Rozmyslete, jestli jde participanty získat cestou, která s ${uv(d.x)} ani ${uv(d.y)} nesouvisí. Pokud ne, napište to do „Co může závěry ohrozit“.` };
    });
    return nalezy;
  }

  // ---------- co k DAGu říká zbytek listu ----------
  const ID = { limity: '20ioe', kontroluji: '09muw', mereni: ['ak5wy', '6x8dh', 'sfznq', 'axcqp'], mediace: ['p8kn5', 't2hu2', 'k8u8u'] };
  const textPole = (v, id) => String(CL.stav[v].t[id] || '').trim();
  const zaskrtnuto = (v, id) => !!id && CL.stav[v].c.has(id);
  /** Přiřazují se participanti náhodně podle oddílu Design? Existující skupiny a kvaziexperiment to vylučují. */
  function nahodneZDesignu(v) {
    const id = (t) => (policko(v, t) || {}).id;
    if (zaskrtnuto(v, 'qze4h') || zaskrtnuto(v, id('srovnávám existující skupiny'))) return false;
    return zaskrtnuto(v, 'mbq2m') || zaskrtnuto(v, id('přiřazuji náhodně'));
  }
  function vstupZListu(v) {
    const m = CL.stav[v].m, nastroje = (m && Array.isArray(m.n) ? m.n : []).filter((x) => x && typeof x === 'object');
    return { mediace: RE_MEDIACE.test(ID.mediace.map((id) => textPole(v, id)).join('\n')), nahodne: nahodneZDesignu(v), uvnitr: zaskrtnuto(v, 'mbq2m') && zaskrtnuto(v, ((CL.D.role || {})[v] || {})['exp-uvnitr']), da: CL.stav[v].da, kontroluji: textPole(v, ID.kontroluji),
      popis: zaskrtnuto(v, 'd0fj8') && !zaskrtnuto(v, 'ybjni') && !zaskrtnuto(v, '5a460'),
      mereni: [...ID.mereni.map((id) => textPole(v, id)), ...nastroje.map((x) => `${x.konstrukt || ''} ${x.nazev || ''}`)].filter((x) => x.trim()).join('\n'),
      maPrediktor: !!(textPole(v, 'sfznq') || textPole(v, 'axcqp') || nastroje.some((x) => x.role !== 'zp' && `${x.konstrukt || ''}${x.nazev || ''}`.trim())),
      limity: textPole(v, ID.limity) };
  }
  const idDagu = (v) => (najdi(v, (e) => e.k === 'dag') || {}).id;

  // ---------- karta DAGu ----------
  const kartaDagu = (v) => { const id = idDagu(v); return id ? Formular.kotva(v, id) : null; };
  const posledni = {};                                // verze → otisk naposledy ukázaného výsledku
  async function obnovAnalyzu(v, jenZmenu = false) {
    const kod = CL.stav[v].g;
    if (!kod) { posledni[v] = ''; CL.emit('dag-analyza', v, null); return; }
    try { await nactiKnihovnu(); } catch (_) { return; }
    if (CL.stav[v].g !== kod) return;                   // mezitím se DAG změnil, přijde nový výsledek
    const info = analyzaDagu(kod, vstupZListu(v));
    const otisk = JSON.stringify([kod, info, hodnota(v, vstupPodle(v, 'kontroluji (podle DAG)'))]);
    if (jenZmenu && posledni[v] === otisk) return;
    posledni[v] = otisk;
    // tlačítka v kartě vzniknou znovu: kdo na některém stál, zůstane na stejném místě
    const karta = document.querySelector(`#formular .verze[data-verze="${v}"] .dag-analyza`);
    const poradi = karta ? [...karta.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    CL.emit('dag-analyza', v, info);
    if (karta) tlacitkaVlozit(v, info, karta);
    if (poradi >= 0) { const b = karta.querySelectorAll('button'); if (b.length) b[Math.min(poradi, b.length - 1)].focus({ preventScroll: true }); }
  }

  /** Co pro dvojici kontrolovat: sady, které stačí, jinak to měřené z nejlepší neúplné sady. Do náhodně přiřazené proměnné nic
      nevede; dokud tam v DAGu šipka je, sada se neurčuje. */
  const sadyDvojice = (d) => (d.nahodne && d.primeRodice.length ? [] : d.sady.length ? d.sady : d.castecna && d.castecna.merene.length ? [d.castecna.merene] : []);
  /** Sady, které jde vložit do pole „kontroluji (podle DAGu)“: [{ text }]. U víc dvojic jeden text pro všechny. */
  function sadyKVlozeni(info) {
    const dv = info && info.rozbor ? info.rozbor.dvojice.filter((d) => d.sady) : [];
    const zDvojice = (d) => sadyDvojice(d).filter((s) => s.length).slice(0, MAX_UKAZAT);
    if (dv.length === 1) return zDvojice(dv[0]).map((s) => ({ text: s.join(', ') }));
    const casti = dv.map((d) => [d, zDvojice(d)[0]]).filter(([, s]) => s);
    return casti.length ? [{ text: casti.map(([d, s]) => `${d.x} → ${d.y}: ${s.join(', ')}`).join('; ') }] : [];
  }
  function vlozKontrolu(v, text) {
    const pole = vstupPodle(v, 'kontroluji (podle DAG)');
    if (!pole) return;
    if (textPole(v, pole.id) === text) { CL.zprava('V poli „kontroluji (podle DAGu)“ už to je.'); return; }
    const vrat = CL.najednou(v, () => CL.nastavText(v, pole.id, text));
    CL.zprava('Doplněno do pole „kontroluji (podle DAGu)“ v Plánu analýzy.', false, { text: 'Vrátit zpět', fn: vrat });
  }
  function tlacitkaVlozit(v, info, karta) {
    const pole = vstupPodle(v, 'kontroluji (podle DAG)'), sady = pole ? sadyKVlozeni(info).filter((s) => s.text.toLowerCase() !== hodnota(v, pole).toLowerCase()) : [];      // co už v poli je, se nenabízí
    if (!sady.length) return;
    const box = h('p', { class: 'dag-vlozit' }, karta);
    for (const s of sady) h('button', { type: 'button', class: 'male', text: `Vložit „${s.text}“ do pole „kontroluji (podle DAGu)“` }, box).addEventListener('click', () => vlozKontrolu(v, s.text));
  }

  // dva krátké texty pod DAGem; obrázky se kreslí při prvním otevření
  const SIRKY = 'dag {\n"nosit u sebe sirky" [exposure,pos="0,1"]\n"rakovina plic" [outcome,pos="1.6,1"]\n"nosit u sebe sirky" -> "rakovina plic"\n';
  function vysvetlivky(karta) {
    const box = h('div', { class: 'dag-vysvetlivky' });
    const oddil = (nadpis) => { const d = h('details', {}, box); h('summary', { text: nadpis }, d); return h('div', { class: 'dag-vysvetleni' }, d); };
    const a = oddil('Proč na chybějící proměnné záleží');
    h('p', { text: 'Lidé, kteří u sebe nosí sirky, mají nejspíš častěji rakovinu plic. DAG, ve kterém jsou jen sirky a rakovina, tvrdí, že rakovinu způsobují sirky, a podle něj nemusíte kontrolovat nic.' }, a);
    const obr1 = h('div', { class: 'dag-priklad' }, a);
    h('p', { text: 'Když do DAGu přidáte kouření, povedou od něj šipky k oběma proměnným: kdo kouří, nosí sirky častěji a také častěji onemocní. DAG pak radí kontrolovat kouření.' }, a);
    const obr2 = h('div', { class: 'dag-priklad' }, a);
    h('p', { text: 'Data jsou v obou případech stejná, změnil se jen předpoklad v DAGu. Proto do něj patří i proměnné, které nezměříte: ukazují, jaké jiné vysvětlení výsledku zbývá.' }, a);
    h('p', { class: 'poznamka', text: 'Příklad z manuálu DAGitty (Textor, 2023).' }, a);
    a.parentNode.addEventListener('toggle', () => {
      if (obr1.firstChild) return;
      for (const [kam, kod, popis] of [[obr1, `${SIRKY}}`, 'DAG: nosit u sebe sirky → rakovina plic'],
        [obr2, `${SIRKY}"kouření" [pos="0.8,0.35"]\n"kouření" -> "nosit u sebe sirky"\n"kouření" -> "rakovina plic"\n}`, 'DAG: kouření → nosit u sebe sirky, kouření → rakovina plic, nosit u sebe sirky → rakovina plic']]) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', popis);
        kam.appendChild(svg);
        Dag.render(svg, Dag.parse(kod).graf, 440, 130, { web: true, maxH: 170 });
      }
    });
    const b = oddil('Co do DAGu patří a co může zůstat stranou');
    const seznam = (nadpis, body) => { h('p', { class: 'dag-vysvetleni-nadpis', text: nadpis }, b); const ul = h('ul', {}, b); for (const t of body) h('li', { text: t }, ul); };
    seznam('Do DAGu patří:', ['společné příčiny prediktoru a závislé proměnné,', 'společné příčiny mediátoru a závislé proměnné a společné příčiny prediktoru a mediátoru,',
      'mediátor, když o něm máte hypotézu nebo ho chcete kontrolovat,', 'účast ve studii, když ji ovlivňují aspoň dvě proměnné z DAGu,', 'neměřené a neznámé společné příčiny.']);
    seznam('Stranou může zůstat:', ['proměnná, která ovlivňuje jen jednu proměnnou v DAGu, protože vztah nezkresluje (v experimentu ji přidejte, když ji změříte před zařazením a dáte do modelu),', 'mediátor, který vás nezajímá: pro celkový efekt stačí šipka od prediktoru k závislé proměnné,',
      'důsledek závislé proměnné, pokud ho nekontrolujete a nevybíráte podle něj participanty.']);
    h('p', { text: 'Moderátor v DAGu být nemusí. Pokud ho nakreslíte, vede od něj šipka k závislé proměnné. Že se vliv prediktoru podle moderátoru liší, DAG ukázat neumí, napište to do hypotézy.' }, b);
    const kod = karta.querySelector(':scope > .dag-kod-web');
    if (kod) kod.before(box); else karta.appendChild(box);
  }

  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Co do DAGu patří a co kontrolovat', 'Rohrer, J. M. (2018). Thinking clearly about correlations and causation: Graphical causal models for observational data. Advances in Methods and Practices in Psychological Science, 1(1), 27–42.', 'https://doi.org/10.1177/2515245917745629'],
    ['Neměřené proměnné v DAGu a jak uvádět, co jste kontroloval/a', 'Tennant, P. W. G., Murray, E. J., Arnold, K. F., Berrie, L., Fox, M. P., Gadd, S. C., Harrison, W. J., Keeble, C., Ranker, L. R., Textor, J., Tomova, G. D., Gilthorpe, M. S., & Ellison, G. T. H. (2021). Use of directed acyclic graphs (DAGs) to identify confounders in applied health research: Review and recommendations. International Journal of Epidemiology, 50(2), 620–632.', 'https://doi.org/10.1093/ije/dyaa213'],
    ['Příklad se sirkami a význam šipek', 'Textor, J. (2023). Drawing and analyzing causal DAGs with DAGitty [User manual for version 3.1].', 'https://dagitty.net/manual-3.x.pdf'],
    ['Moderátory, mediátory a výběr vzorku v DAGu', 'Digitale, J. C., Martin, J. N., & Glymour, M. M. (2022). Tutorial on directed acyclic graphs. Journal of Clinical Epidemiology, 142, 264–267.', 'https://doi.org/10.1016/j.jclinepi.2021.08.001']);

  /** DAG se u některých designů na listu neukazuje (validační studie, popisná otázka), pak ani jeho nástroje. */
  const dagNaListu = (v) => { const k = kartaDagu(v), o = k && k.closest('.cast'); return !!k && !(o && o.hidden) && !k.hidden; };
  N.registruj({ verze: 'q', text: 'DAG v editoru DAGitty', ikona: 'dag', akce: (v) => otevriEditor(v), poradi: 10, kdy: dagNaListu });
  CL.modul({
    init() {
      nastavEditorDialog();
      for (const v of CL.VERZE) { const k = kartaDagu(v); if (k) vysvetlivky(k); }
      CL.on('dag-editor', otevriEditor);
      CL.on('verze', (v) => obnovAnalyzu(v));
      CL.on('nacteno', (v) => obnovAnalyzu(v));
      // výsledek závisí i na hypotézách, Designu a poli „kontroluji“; při psaní se počká na pauzu
      let casovac = null;
      CL.on('zmena', (v, typ) => {
        if (typ === 'g') { clearTimeout(casovac); obnovAnalyzu(v); } else if (['t', 'c', 'da'].includes(typ) && CL.stav[v].g) {
          clearTimeout(casovac);
          casovac = setTimeout(() => obnovAnalyzu(v, true), 350);
        }
      });
    },
  });
  return { otevriEditor, zavriSUlozenim, analyzaDagu, nactiKnihovnu, rozbor, pravidla, vstupZListu, odpovedi, sadyDvojice, sadyKVlozeni, vlozKontrolu, kartaDagu, idDagu, dagNaListu, vTextu, slova,
    bezDiakritiky, uv, vycet, drive, NEZNAME, MAX_ROZBOR, RE_MEDIACE };
})();
