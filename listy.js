/* Listy v tomto prohlížeči. Okno „Všechny listy“: seznam s hledáním, řazením, kopií odkazu a odebráním, přehled vyplnění po
   oddílech s uložením do CSV a vložení víc odkazů nebo souborů najednou (pro vedoucí s mnoha listy). Okno „Starší verze“.
   Do stavu listu nic nepřidává. V úložišti používá klíče jádra (list:<id>, hist:<id>, videno:<id>, meta, akt) a vlastní klíč
   listy = { p: 'seznam' | 'prehled', r: podle čeho se řadí, s: 1 | -1 }. */
'use strict';
window.Listy = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const STAVY = ['bzpar', 'jlxr3', 'ni6v0', 'z6bft'];        // políčka Stav: plán, sběr, analýza, psaní
  const ID = { jmeno: 'h48ld', nazev: 'n8f9a', vedouci: 'wcb1p', bp: '8j7kl', dp: '573ur', nejisty: 'uwawn' };
  const MAX_SOUBOR = 5e6;
  const DRUH = (v) => CL.NAZEV[v].split(' ')[0];              // Kvantitativní, Kvalitativní, Přehledová
  const abeceda = new Intl.Collator('cs', { sensitivity: 'base', numeric: true });
  const bezHacku = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const vedouci = () => (CL.mojeIdentita() || {}).r === 'v';
  const retezec = (x) => (typeof x === 'string' ? x : '');
  const otisk = (t) => {                                      // krátký stálý otisk textu (FNV-1a), základ odvozeného id listu
    let a = 0x811c9dc5, b = 0x1000193;
    for (let i = 0; i < t.length; i++) { a = Math.imul(a ^ t.charCodeAt(i), 0x01000193); b = Math.imul(b ^ t.charCodeAt(i), 0x5bd1e995); }
    return 'v' + ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 11);
  };

  // ---------- čtení a zápis uložených listů ----------
  /** Uložený list i: { v, s, kod }, nebo null, když v prohlížeči není nebo nejde přečíst. */
  async function nactiUlozeny(i) {
    const kod = CL.lsGet('list:' + i);
    if (!kod) return null;
    try { const o = await CL.dekoduj(kod); return { v: o.d, s: CL.zObjektu(o), kod }; } catch (_) { return null; }
  }
  function seznamListu() {
    let l = [];
    try { l = CL.listy(); } catch (_) { /* poškozený přehled v úložišti */ }
    return l.filter((x) => CL.VERZE.includes(x.d)).map((x) => ({ ...x, j: retezec(x.j), n: retezec(x.n), st: retezec(x.st), k: Number(x.k) || 0, z: Number(x.z) || 0 }));
  }
  const jmenoListu = (s) => pojmenuj({ j: (s.t[ID.jmeno] || '').trim().slice(0, 80), n: (s.t[ID.nazev] || '').trim().slice(0, 160) });
  const pojmenuj = (x) => x.j || (x.n ? `„${x.n}“` : 'list bez jména');

  // ---------- vyplnění listu bez formuláře ----------
  /** Zavolá fn, jako by v listu byl stav s (CL.viditelny a Kontrola čtou CL.stav), a hned vrátí původní stav. */
  function seStavem(v, s, fn) {
    const puvodni = CL.stav[v];
    CL.stav[v] = s;
    try { return fn(); } finally { CL.stav[v] = puvodni; }
  }
  /** Kolik je ve stavu s vyplněno po oddílech. Stejná pravidla jako Formular (rejstřík): pole a vstupy po jednom, skupina
      možností jako jedna položka, nepovinné a skryté se nepočítá. Oddíl Práce je v oddílech, ale ne v součtu. */
  function vyplneni(v, s) {
    return seStavem(v, s, () => {
      const out = { oddily: {}, vyplneno: 0, celkem: 0, body: 0, bodyCelkem: 0, probrat: 0 };
      const text = (id) => !!(s.t[id] || '').trim();
      for (const o of CL.D.listy[v].oddily) {
        if ((o.kdyz || o.krom) && !CL.viditelny(v, o)) continue;
        let celkem = 0, vyplneno = 0;
        const pocitej = (ano) => { celkem += 1; if (ano) vyplneno += 1; };
        for (const b of o.bloky) {
          if (!CL.viditelny(v, b)) continue;
          if (b.b === 'pole') { if (!b.volitelne) pocitej(text(b.id)); }
          else if (b.b === 'dag') pocitej(!!s.g);
          else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((p) => CL.nepovinny(v, p.id) || pocitej(text(p.id))));
          else if (b.b === 'radek') {
            const volby = b.prvky.filter((x) => x.b === 'check');
            if (volby.length > 1 && !b.volitelne) pocitej(volby.some((x) => s.c.has(x.id)));
            for (const x of b.prvky) if (x.b === 'vstup' && !x.volitelne && CL.viditelny(v, x)) pocitej(text(x.id));
          }
        }
        out.oddily[o.id] = { vyplneno, celkem };
        if (o.id !== 'prace') { out.vyplneno += vyplneno; out.celkem += celkem; }
        for (const x of o.body) {
          if (!CL.viditelny(v, x)) continue;
          out.bodyCelkem += 1;
          if (s.c.has(x.id)) out.body += 1;
          if (s.f.has(x.id)) out.probrat += 1;
        }
      }
      return out;
    });
  }
  /** Počet neodložených upozornění Kontroly. Pravidla čtou jen CL.stav, upozornění na DAG potřebují načtenou knihovnu (rozbor()). */
  function upozorneni(v, s) {
    try {
      return seStavem(v, s, () => { const odlozena = Kontrola.odlozena(v); return Kontrola.nalezy(v).filter((x) => odlozena[Kontrola.klic(x)] === undefined).length; });
    } catch (_) { return null; }
  }
  const rozbory = new Map();                                  // id listu → { klic, r }: rozbor se počítá znovu jen po změně listu nebo odložených upozornění
  async function rozbor(i) {
    const klic = `${CL.lsGet('list:' + i)}|${CL.lsGet('vu:' + i)}`, mam = rozbory.get(i);
    if (mam && mam.klic === klic) return mam.r;
    const u = await nactiUlozeny(i);
    if (u && u.s.g && window.DagEditor && DagEditor.nactiKnihovnu) { try { await DagEditor.nactiKnihovnu(); } catch (_) { /* bez knihovny se upozornění na DAG nepočítají */ } }
    const r = u && { ...vyplneni(u.v, u.s), upozorneni: upozorneni(u.v, u.s), vedouci: (u.s.t[ID.vedouci] || '').trim(),
      typ: [u.s.c.has(ID.bp) && 'bakalářská', u.s.c.has(ID.dp) && 'diplomová'].filter(Boolean).join(', '), nejisty: (u.s.t[ID.nejisty] || '').trim() };
    if (r) r.oddily.podminene = CL.D.listy[u.v].oddily.filter((o) => o.kdyz && r.oddily[o.id])      // oddíly, které otevírá design nebo typ práce, dohromady
      .reduce((a, o) => ({ vyplneno: a.vyplneno + r.oddily[o.id].vyplneno, celkem: a.celkem + r.oddily[o.id].celkem }), { vyplneno: 0, celkem: 0 });
    rozbory.set(i, { klic, r });
    return r;
  }

  // ---------- odkaz na uložený list ----------
  /** Kód listu pro odkaz; kód uložený při zavírání stránky bez komprese se zkrátí. */
  async function kodOdkazu(i) {
    const kod = CL.lsGet('list:' + i) || (CL.verzeListu(i)[0] || {}).s;
    if (!kod || kod[0] !== '0') return kod || '';
    try { const o = await CL.dekoduj(kod); return await CL.zakoduj(o.d, CL.zObjektu(o)); } catch (_) { return kod; }
  }
  const adresa = (kod) => location.href.split(/[?#]/)[0] + '#' + kod;

  // ---------- vložení víc odkazů a souborů ----------
  /** Všechny kódy listů v textu: [{ kod, okoli }]. Odkaz zalomený na víc řádků se zkouší složit, okolí je text před odkazem. */
  async function najdiListy(vlozeno) {
    const t = String(vlozeno || '').replace(/%23/g, '#').replace(/=\r?\n/g, '');
    const nalezy = [], videl = new Set();
    let minulyKonec = 0;
    const re = /(#\s*|(?:^|[\s"'<>;,(]))([01][A-Za-z0-9_-]{29,})/g;
    for (let m; (m = re.exec(t));) {
      if (!m[1].startsWith('#') && m[2].length < 80) continue;   // samotný kód bez odkazu se bere jen dost dlouhý
      const zkus = async (k) => { try { return await CL.dekoduj(k); } catch (_) { return null; } };
      let kod = m[2], konec = re.lastIndex, o = await zkus(kod);
      if (!o) {                                                 // pokračování na dalších řádcích, zkouší se od nejdelšího
        const casti = [];
        for (let slozeny = kod, od = konec, dal; casti.length < 400 && (dal = t.slice(od, od + 2000).match(/^[ \t]*\r?\n[>\s]*([A-Za-z0-9_-]+)/));) {
          slozeny += dal[1];
          od += dal[0].length;
          casti.push([slozeny, od]);
        }
        for (const [slozeny, od] of casti.reverse()) if ((o = await zkus(slozeny))) { kod = slozeny; konec = od; break; }
      }
      re.lastIndex = konec;
      const minuly = minulyKonec;
      minulyKonec = konec;
      if (videl.has(kod)) continue;
      videl.add(kod);
      const pred = t.slice(Math.max(minuly, m.index - 400), m.index + m[1].length).replace(/\S*#\s*$/, '').replace(/<[^>]*(>|$)/g, ' ')
        .split(/\r?\n/).map((x) => x.replace(/^[\s>:;,."')]+|[\s:;,"'<(–-]+$/g, '')).filter(Boolean).pop() || '';
      nalezy.push({ kod, o, okoli: pred.slice(-60) });
    }
    return nalezy;
  }
  /** Soubor se zálohou listu, nebo jiný textový soubor s odkazy (CSV z přehledu, uložený e-mail). */
  async function zeSouboru(f) {
    if (f.size > MAX_SOUBOR) return [{ o: null, okoli: `soubor ${f.name}`, proc: 'je příliš velký' }];
    let t;
    try { t = await f.text(); } catch (_) { return [{ o: null, okoli: `soubor ${f.name}`, proc: 'nejde přečíst' }]; }
    try {
      const data = JSON.parse(t);
      if (data && data.format === 'metodologicky-checklist' && data.list && CL.VERZE.includes(data.list.d)) {
        const o = { ...data.list };
        if (!o.z && data.ulozeno) o.z = Math.round(Date.parse(data.ulozeno) / 60000) || 0;
        delete o.o;
        return [{ o, okoli: `soubor ${f.name}` }];
      }
    } catch (_) { /* není to záloha listu, hledají se odkazy v textu */ }
    const n = await najdiListy(t);
    return n.length ? n : [{ o: null, okoli: `soubor ${f.name}`, proc: 'není v něm list ani odkaz na list' }];
  }

  /** Můžou dvě jména patřit stejnému člověku? Ano, když jsou všechna slova kratšího jména (nebo iniciály) i v delším. */
  function stejnaOsoba(a, b) {
    const x = bezHacku(a).match(/[a-z0-9]+/g) || [], y = bezHacku(b).match(/[a-z0-9]+/g) || [];
    if (!x.length || !y.length) return true;
    const [kratsi, delsi] = x.length <= y.length ? [x, y] : [y, x];
    return kratsi.every((s) => delsi.some((d) => d.startsWith(s) || s.startsWith(d)));
  }

  /** Uloží jeden vložený list. Vrátí { typ, jmeno, popis }; typ: pridany, zmeneny, stejny, starsi, chyba, preskoceny. */
  async function ulozVlozeny(v, s) {
    if (CL.UKAZKY.includes(s.i)) return { typ: 'preskoceny', jmeno: 'Ukázka vyplněného listu', popis: 'ukázka se neukládá' };
    const jmeno = jmenoListu(s);
    if (CL.jePrazdny(v, s)) return { typ: 'preskoceny', jmeno: 'Prázdný list', popis: 'není v něm nic vyplněné' };
    const stejny = !s.i && CL.stejnyPodleJmena(v, s);
    if (!s.i) s.i = CL.idZObsahu(v, s);
    let mam = await nactiUlozeny(s.i), varovani = '';
    if (mam && (mam.v !== v || !stejnaOsoba(mam.s.t[ID.jmeno], s.t[ID.jmeno]))) {
      // jeden list vznikl kopií druhého: uloží se zvlášť, jinak by jeden přepsal druhý
      varovani = `Tento list a list, který už tu je (${jmenoListu(mam.s)}), mají stejný původ, jeden asi vznikl kopií druhého. Uložily se zvlášť, ` +
        'aby jeden nepřepsal druhý. Vaše komentáře k tomuto listu si autor/ka převezme v nabídce Listy a soubory, položka „Převzít komentáře z jiného odkazu“.';
      s.i = otisk(`${s.i}|${v}|${bezHacku(s.t[ID.jmeno]).replace(/[^a-z0-9]+/g, ' ').trim()}`);
      mam = await nactiUlozeny(s.i);
    }
    const uloz = async (vysledny) => {
      const ok = CL.zapisKod(s.i, await CL.zakoduj(v, vysledny), !!mam || undefined);
      if (ok) { CL.zapisMeta(v, vysledny); CL.zapisPuvod(s); }
      // list, který je právě otevřený na stránce, se musí změnit i tam, jinak by ho další úprava vrátila zpátky
      if (ok && mam && CL.stav[v].i === s.i) CL.nastavStav(v, CL.zObjektu(CL.doObjektu(v, vysledny)), false, true);
      return ok;
    };
    const plno = { typ: 'chyba', jmeno, popis: 'do prohlížeče se nevešel, uvolněte místo odebráním jiných listů' };
    if (!mam) {
      if (!(await uloz(s))) return plno;
      CL.zapisZaklad(s.i, await CL.zakoduj(v, s));
      return { typ: 'pridany', jmeno, varovani: varovani || (stejny ? 'List stejného jména a názvu už tu je, uložily se oba.' : ''), popis: s.t[ID.nazev] ? `„${s.t[ID.nazev].trim()}“` : '' };
    }
    if (CL.obsah(v, mam.s) === CL.obsah(v, s)) return { typ: 'stejny', jmeno, varovani, popis: 'už tu je a nezměnil se' };

    // stejný list v jiné podobě: komentáře a vlajky se sečtou; když text změnily obě strany, platí novější a druhý zůstane ve starších verzích
    const p = await CL.porovnejPrijaty(v, mam.s, s), zOdkazu = p.text === 'o' || (p.text === 'ptat' && p.novejsi !== 'k');
    const vysledny = p.spolecne(zOdkazu ? s : mam.s);
    if (zOdkazu) CL.pridejVerzi(s.i, mam.kod, 'před vložením novějšího odkazu');
    else if (p.text === 'ptat') CL.pridejVerzi(s.i, await CL.zakoduj(v, s), 'text z odkazu');
    p.prijmi();
    const obe = p.text === 'ptat' ? `Text změnily obě strany: v listu je ${p.novejsi ? 'novější ' : ''}text ${zOdkazu ? 'z odkazu' : 'z prohlížeče'}, druhý najdete ve Starších verzích.` : '';
    if (CL.obsah(v, vysledny) === CL.obsah(v, mam.s)) {
      return { typ: 'starsi', jmeno, varovani: [varovani, obe].filter(Boolean).join(' '), popis: obe ? 'list zůstal, jak byl' : 'odkaz je starší, zůstává novější verze z prohlížeče' };
    }
    const zmena = CL.popisRozdilu(CL.rozdil(v, mam.s, vysledny));
    if (!(await uloz(vysledny))) return plno;
    return { typ: 'zmeneny', jmeno, varovani, popis: (zmena ? `změnilo se: ${zmena}.` : 'změnily se komentáře nebo vlajky.') +
      (obe ? ` ${obe}` : '') };
  }

  /** Vloží všechny nalezené listy po jednom a vrátí výsledky. */
  async function vlozVic(nalezy) {
    await CL.ulozVse();
    const out = [];
    for (const x of nalezy) {
      if (!x.o) { out.push({ typ: 'chyba', jmeno: x.okoli || (x.kod ? `odkaz …#${x.kod.slice(0, 12)}…` : 'odkaz'), popis: x.proc || 'odkaz je zkrácený nebo poškozený' }); continue; }
      for (const cast of [x.o, ...(x.o.o || [])]) {
        try { out.push(await ulozVlozeny(cast.d, CL.zObjektu(cast))); } catch (e) { console.warn('Vložení listu:', e); out.push({ typ: 'chyba', jmeno: x.okoli || 'odkaz', popis: 'list nejde přečíst' }); }
      }
    }
    await CL.ulozVse();                                       // adresa odpovídá i listu, který se změnil na stránce
    return out;
  }

  // ---------- odebrání z prohlížeče ----------
  /** Odebere list i jeho starší verze; vrátí funkci, která všechno vrátí. */
  async function odeber(x) {
    await CL.ulozVse();
    const klice = CL.KLICE_LISTU.map((k) => [k + x.i, CL.lsGet(k + x.i)]);
    const meta = CL.lsJson('meta', {})[x.i], akt = CL.lsJson('akt', {})[x.d] === x.i;
    const otevreny = CL.stav[x.d].i === x.i;
    const ukaz = (s) => { CL.nastavStav(x.d, s, false); if (x.d === CL.aktivni) CL.prepniVerzi(x.d); };
    CL.smazList(x.i);
    if (otevreny) ukaz(CL.zObjektu({ d: x.d }));              // jinak by ho další úprava na stránce zase uložila
    return async () => {
      for (const [k, val] of klice) if (val) CL.lsSet(k, val);
      CL.lsSet('meta', JSON.stringify({ ...CL.lsJson('meta', {}), [x.i]: meta }));       // záznam, jaký byl před odebráním
      if (akt) CL.nastavAkt(x.d, x.i);
      if (otevreny && CL.jePrazdny(x.d)) { const u = await nactiUlozeny(x.i); if (u) ukaz(u.s); }
    };
  }

  // ---------- okno Všechny listy ----------
  const PORADI_STAVU = new Map(CL.VERZE.flatMap((v) => STAVY.map((id, i) => [(CL.prvky[v].get(id) || {}).text, i])));
  const SLOUPCE = [['j', 'Jméno'], ['n', 'Pracovní název'], ['d', 'Druh'], ['st', 'Stav'], ['z', 'Poslední změna'], ['k', 'Komentáře']];
  let rozepsano = '';                                         // vložený text, který se ještě nepřidal (do zavření stránky)

  async function otevri(chci) {
    await CL.ulozVse();
    const ulozene = CL.lsJson('listy', {});
    const volba = { p: ['seznam', 'prehled'].includes(chci) ? chci : ulozene.p === 'prehled' ? 'prehled' : 'seznam',
      r: /^(j|n|d|st|z|k|c|u|o:\w+)$/.test(ulozene.r) ? ulozene.r : 'z', s: ulozene.s === 1 ? 1 : -1, hledej: '', druh: '', stav: '' };
    const zapamatuj = () => CL.lsSet('listy', JSON.stringify({ p: volba.p, r: volba.r, s: volba.s }));
    const odebrane = new Map();                               // id → { x: řádek, vrat }, ukazují se do zavření okna

    const box = h('div', { class: 'listy' });
    const horni = h('div', { class: 'listy-horni' }, box);
    const prepinac = h('fieldset', { class: 'listy-prepinac' }, horni);
    h('legend', { class: 'sr', text: 'Co se ukazuje' }, prepinac);
    for (const [p, t] of [['seznam', 'Seznam'], ['prehled', 'Přehled vyplnění']]) {
      const l = h('label', { class: 'volba' }, prepinac);
      const r = h('input', { type: 'radio', name: 'listy-pohled', value: p }, l);
      h('span', { text: t }, l);
      r.checked = volba.p === p;
      r.addEventListener('change', () => { volba.p = p; zapamatuj(); kresli(); });
    }
    const bCsv = CL.tlacitko('Uložit přehled (CSV)', 'stahnout', horni);
    bCsv.addEventListener('click', () => ulozCsv(vybrane().filter((x) => !x.odebrany && !x.prazdny)));
    const bVic = CL.tlacitko('Vložit víc odkazů', 'plus', horni);
    bVic.setAttribute('aria-expanded', 'false');
    bVic.setAttribute('aria-controls', 'listy-vlozeni');
    const vlozeni = h('section', { id: 'listy-vlozeni', class: 'listy-vlozeni', 'aria-label': 'Vložit víc odkazů', hidden: true }, box);
    const ukazVlozeni = (ano) => { vlozeni.hidden = !ano; bVic.setAttribute('aria-expanded', String(ano)); if (ano) vlozeni.querySelector('textarea').focus(); };
    bVic.addEventListener('click', () => ukazVlozeni(vlozeni.hidden));
    const zpracuj = vlozeniObsah(vlozeni, () => kresli());

    const filtry = h('div', { class: 'listy-filtry' }, box);
    const filtr = (popisek, el, trida) => { const d = h('div', { class: trida || null }, filtry); h('label', { for: el.id, text: popisek }, d); d.appendChild(el); return el; };
    const hledat = filtr('Hledat', h('input', { type: 'search', id: 'listy-hledat', autocomplete: 'off', placeholder: 'jméno nebo název' }), 'listy-hledat');
    const sDruh = filtr('Druh výzkumu', h('select', { id: 'listy-druh' }));
    const sStav = filtr('Stav', h('select', { id: 'listy-stav' }));
    const sRadit = filtr('Řadit podle', h('select', { id: 'listy-radit' }), 'listy-jen-uzky');
    hledat.addEventListener('input', () => { volba.hledej = hledat.value; kresli(); });
    sDruh.addEventListener('change', () => { volba.druh = sDruh.value; kresli(); });
    sStav.addEventListener('change', () => { volba.stav = sStav.value; kresli(); });
    sRadit.addEventListener('change', () => { [volba.r, volba.s] = [sRadit.value.split('|')[0], Number(sRadit.value.split('|')[1])]; zapamatuj(); kresli(); });
    for (const [t, val] of [['poslední změny', 'z|-1'], ['jména', 'j|1'], ['pracovního názvu', 'n|1'], ['druhu výzkumu', 'd|1'], ['stavu', 'st|1'], ['komentářů', 'k|-1'],
      ['vyplnění, nejméně první', 'c|1'], ['upozornění', 'u|-1']]) h('option', { value: val, text: t }, sRadit);
    const souhrn = h('p', { class: 'listy-souhrn poznamka', role: 'status', text: 'Načítám listy…' }, box);
    const telo = h('div', { class: 'listy-telo' }, box);

    let vsechny = [];
    /** Řádky po hledání a filtrech, seřazené; prázdné hodnoty vždy na konci. */
    function vybrane() {
      const slova = bezHacku(volba.hledej).split(/\s+/).filter(Boolean);
      const hodnota = (x) => {
        if (volba.r === 'd') return CL.VERZE.indexOf(x.d);
        if (volba.r === 'st') return PORADI_STAVU.has(x.st) ? PORADI_STAVU.get(x.st) : '';
        if (volba.r === 'c') return x.rozbor ? x.rozbor.vyplneno / (x.rozbor.celkem || 1) : '';
        if (volba.r === 'u') return x.rozbor && x.rozbor.upozorneni !== null ? x.rozbor.upozorneni : '';
        if (volba.r.startsWith('o:')) { const o = x.rozbor && x.rozbor.oddily[volba.r.slice(2)]; return o && o.celkem ? o.vyplneno / o.celkem : ''; }
        return x[volba.r] === undefined ? '' : x[volba.r];
      };
      return vsechny.filter((x) => (!volba.druh || x.d === volba.druh) && (!volba.stav || (x.st || '-') === volba.stav) &&
          slova.every((s) => bezHacku(`${x.j} ${x.n}`).includes(s)))
        .map((x) => [hodnota(x), x])
        .sort(([a, x], [b, y]) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0) ||
          volba.s * (typeof a === 'number' && typeof b === 'number' ? a - b : abeceda.compare(a, b)) || (y.z || 0) - (x.z || 0))
        .map(([, x]) => x);
    }

    function moznosti(select, polozky, hodnotaTed) {
      const klic = JSON.stringify(polozky);
      if (select.dataset.klic !== klic) {
        select.dataset.klic = klic;
        select.innerHTML = '';
        for (const [val, t] of polozky) h('option', { value: val, text: t }, select);
      }
      select.value = polozky.some(([val]) => val === hodnotaTed) ? hodnotaTed : '';
      return select.value;
    }

    let poradiKresleni = 0;
    async function kresli(fokus) {
      const ja = ++poradiKresleni;
      vsechny = seznamListu().filter((x) => !odebrane.has(x.i));
      for (const [, o] of odebrane) vsechny.push({ ...o.x, odebrany: o });
      const prehled = volba.p === 'prehled';
      if (prehled) {
        for (const x of vsechny) x.rozbor = x.odebrany || x.prazdny ? null : await rozbor(x.i);
        if (ja !== poradiKresleni) return;                    // mezitím se kreslí znovu
      }
      const zive = vsechny.filter((x) => !x.odebrany);
      const druhy = CL.VERZE.filter((v) => vsechny.some((x) => x.d === v));
      volba.druh = moznosti(sDruh, [['', 'všechny'], ...druhy.map((v) => [v, DRUH(v).toLowerCase()])], volba.druh);
      const stavy = [...new Set(vsechny.map((x) => x.st))].filter(Boolean).sort((a, b) => PORADI_STAVU.get(a) - PORADI_STAVU.get(b));
      volba.stav = moznosti(sStav, [['', 'všechny'], ...stavy.map((s) => [s, s]), ...(vsechny.some((x) => !x.st) ? [['-', 'neuvedený']] : [])], volba.stav);
      const vTe = volba.r === 'c' || volba.r === 'u' || volba.r.startsWith('o:');
      if (!prehled && vTe) { volba.r = 'z'; volba.s = -1; }
      const moje = vybrane();
      // hledání a filtry jen tam, kde k něčemu jsou
      filtry.hidden = vsechny.length < 4 && !volba.hledej && !volba.druh && !volba.stav;
      prepinac.hidden = !vsechny.length;
      bCsv.hidden = !prehled || !moje.some((x) => !x.odebrany && !x.prazdny);
      const radit = `${volba.r}|${volba.s}`;
      sRadit.value = [...sRadit.options].some((o) => o.value === radit) ? radit : '';
      for (const o of sRadit.options) if (/^[cu]\|/.test(o.value)) o.hidden = o.disabled = !prehled;
      souhrn.textContent = !zive.length ? '' : moje.length === vsechny.length ? `${CL.tvar(zive.length, 'list', 'listy', 'listů')} v tomto prohlížeči` :
        `Zobrazeno ${moje.filter((x) => !x.odebrany).length} z ${zive.length}`;

      const drzi = telo.contains(document.activeElement) ? document.activeElement.dataset.f : null;
      const nove = document.createDocumentFragment();
      if (!vsechny.length) prazdno(nove);
      else if (!moje.length) h('p', { class: 'listy-nic', text: 'Hledání a filtrům neodpovídá žádný list.' }, nove);
      else if (prehled) kresliPrehled(nove, moje); else kresliSeznam(nove, moje);
      telo.replaceChildren(nove);
      const cil = fokus || drzi;
      if (cil) { const el = telo.querySelector(`[data-f="${CSS.escape(cil)}"]`) || telo.querySelector('button') || document.getElementById('nastroj-titulek'); el.focus({ preventScroll: !fokus }); }
    }

    function prazdno(kam) {
      h('p', { class: 'listy-nic', text: 'V tomto prohlížeči zatím není žádný list. Uloží se sám, jakmile v něm něco vyplníte nebo otevřete odkaz na list.' }, kam);
    }

    // ---------- tabulky ----------
    function hlava(tab, sloupce) {
      const tr = h('tr', {}, h('thead', {}, tab));
      for (const [klic, t, trida] of sloupce) {
        const th = h('th', { scope: 'col', class: trida || null, 'aria-sort': volba.r === klic ? (volba.s > 0 ? 'ascending' : 'descending') : null }, tr);
        if (!klic) { h('span', { class: 'sr', text: t }, th); continue; }
        const b = h('button', { type: 'button', class: 'listy-radit', 'data-f': `r:${klic}` }, th);
        h('span', { text: t }, b);
        h('span', { class: 'listy-sipka', 'aria-hidden': 'true', text: volba.r === klic ? (volba.s > 0 ? '▲' : '▼') : '' }, b);
        b.addEventListener('click', () => {
          // čísla a časy začínají od největšího, texty a vyplnění od začátku
          if (volba.r === klic) volba.s = -volba.s; else { volba.r = klic; volba.s = ['z', 'k', 'u'].includes(klic) ? -1 : 1; }
          zapamatuj();
          kresli();
        });
      }
    }
    const bunka = (tr, popisek, t, trida) => { const td = h('td', { 'data-popis': popisek, class: [trida, t === '' ? 'nic' : ''].filter(Boolean).join(' ') || null }, tr); if (t !== undefined) h('span', { text: t === '' ? '–' : t }, td); return td; };
    /** Jméno otevírá list; v přehledu vyplnění (sNazvem) je pod ním název a tlačítko Otevřít tam není. */
    function jmeno(tr, x, sNazvem) {
      const td = h('th', { scope: 'row', class: 'listy-jmeno' }, tr), co = `${x.prazdny ? 'Obnovit' : 'Otevřít'}: ${pojmenuj(x)}`;
      const otevre = (attrs) => h('button', { type: 'button', 'aria-label': co, ...attrs }, td).addEventListener('click', () => otevriList(x));
      otevre({ class: 'odkazove listy-kdo', 'data-f': `${sNazvem ? 'o' : 'n'}:${x.i}`, text: x.j || 'bez jména' });
      const stitek = (text, barva = '') => h('span', { class: `listy-stitek ${barva}`.trim(), text }, td);
      if (x.prazdny) {
        stitek('vymazaný', 'seda');
        if (sNazvem) otevre({ class: 'male', text: 'Obnovit' });
      } else {
        const ted = CL.stav[x.d].i === x.i && x.d === CL.aktivni, videno = CL.lsJson('videno:' + x.i, null);
        if (ted) stitek('právě otevřený');
        else if (x.akt && !vedouci()) stitek('rozpracovaný', 'seda');
        if (!ted && videno && videno.s !== CL.lsGet('list:' + x.i)) stitek('změny od poslední návštěvy', 'zluta');
      }
      if (sNazvem) h('span', { class: 'listy-nazev', text: x.n || 'bez názvu' }, td);
    }
    function odebranyRadek(tb, x, sloupcu) {
      const td = h('td', { colspan: sloupcu, class: 'listy-odebrany' }, h('tr', { class: 'odebrany' }, tb));
      h('span', { text: `Odebráno z prohlížeče: ${pojmenuj(x)}. ` }, td);
      const b = h('button', { type: 'button', class: 'male', 'data-f': `v:${x.i}`, text: 'Vrátit zpět' }, td);
      b.addEventListener('click', async () => { await x.odebrany.vrat(); odebrane.delete(x.i); await kresli(`o:${x.i}`); CL.zprava(`List je zpátky: ${pojmenuj(x)}.`); });
    }

    function kresliSeznam(kam, radky) {
      const tab = h('table', { class: 'tabulka listy-tabulka' }, kam);
      hlava(tab, [...SLOUPCE, ['', 'Akce', 'listy-akce']]);
      const tb = h('tbody', {}, tab);
      for (const x of radky) {
        if (x.odebrany) { odebranyRadek(tb, x, 7); continue; }
        const tr = h('tr', {}, tb);
        jmeno(tr, x);
        bunka(tr, 'Pracovní název', x.n, 'listy-nazev-td');
        bunka(tr, 'Druh', DRUH(x.d));
        bunka(tr, 'Stav', x.st);
        bunka(tr, 'Poslední změna', x.z ? CL.kdy(x.z) : '', 'listy-kdy');
        const k = bunka(tr, 'Otevřené komentáře', x.k ? undefined : '', 'cislo');
        if (x.k) h('span', { class: 'pocet zluty', text: String(x.k) }, k);
        const a = h('td', { class: 'listy-akce' }, tr), kdo = pojmenuj(x);
        const tl = (t, f, fn, trida) => { const b = h('button', { type: 'button', class: ('male ' + (trida || '')).trim(), 'data-f': `${f}:${x.i}`, 'aria-label': `${t}: ${kdo}`, text: t }, a); b.addEventListener('click', fn); };
        tl(x.prazdny ? 'Obnovit' : 'Otevřít', 'o', () => otevriList(x));
        tl('Zkopírovat odkaz', 'k', () => kopiruj(x), 'tiche');
        tl('Odebrat', 'x', async () => { const vrat = await odeber(x); odebrane.set(x.i, { x, vrat }); kresli(`v:${x.i}`); }, 'tiche');
      }
      h('p', { class: 'poznamka', text: 'Odebrání smaže list i jeho starší verze jen z tohoto prohlížeče. Odkazy a soubory, které máte jinde, fungují dál.' }, kam);
    }

    function kresliPrehled(kam, radky) {
      const kontrola = radky.some((x) => x.rozbor && x.rozbor.upozorneni !== null);
      for (const v of CL.VERZE) {
        const moje = radky.filter((x) => x.d === v);
        if (!moje.length) continue;
        // sloupec mají jen oddíly, které někdo v tabulce má; víc různých oddílů podle designu se vejde do jednoho sloupce
        const pouzite = CL.D.listy[v].oddily.filter((o) => o.id !== 'prace' && moje.some((x) => x.rozbor && x.rozbor.oddily[o.id] && x.rozbor.oddily[o.id].celkem));
        const podle = pouzite.filter((o) => o.kdyz);
        const oddily = podle.length < 2 ? pouzite : pouzite.flatMap((o) => (!o.kdyz ? [o] : o === podle[0] ? [{ id: 'podminene', nadpis: v === 'p' ? 'Podle typu práce' : 'Podle designu' }] : []));
        const id = `listy-prehled-${v}`;
        h('h3', { id, text: `${CL.NAZEV[v]} (${moje.filter((x) => !x.odebrany).length})` }, kam);
        const posun = h('div', { class: 'listy-posun', tabindex: '0', role: 'region', 'aria-labelledby': id }, kam);
        const tab = h('table', { class: 'tabulka listy-tabulka listy-prehled' }, posun);
        const sloupce = [['j', 'Jméno a název'], ['st', 'Stav'], ['c', 'Vyplněno'], ...oddily.map((o) => [`o:${o.id}`, o.nadpis, 'uzky']),
          ...(kontrola ? [['u', 'Upozornění', 'uzky']] : []), ['k', 'Komentáře', 'uzky'], ['z', 'Změna']];
        hlava(tab, sloupce);
        const tb = h('tbody', {}, tab);
        for (const x of moje) {
          if (x.odebrany) { odebranyRadek(tb, x, sloupce.length); continue; }
          const tr = h('tr', {}, tb), r = x.rozbor;
          jmeno(tr, x, true);
          bunka(tr, 'Stav', x.st);
          const pocet = (popisek, p, trida) => {
            const td = bunka(tr, popisek, p && p.celkem ? `${p.vyplneno}/${p.celkem}` : '', ['cislo', trida, p && p.celkem && p.vyplneno >= p.celkem ? 'plne' : ''].filter(Boolean).join(' '));
            if (p && p.celkem) h('i', { class: 'listy-pruh', 'aria-hidden': 'true' }, td).style.setProperty('--podil', String(p.vyplneno / p.celkem));
          };
          pocet('Vyplněno', r, 'soucet');
          for (const o of oddily) pocet(o.nadpis, r && r.oddily[o.id]);
          if (kontrola) bunka(tr, 'Upozornění', r && r.upozorneni ? String(r.upozorneni) : r ? '0' : '', 'cislo');
          bunka(tr, 'Komentáře', String(x.k), 'cislo');
          bunka(tr, 'Změna', x.z ? CL.datum(x.z) : '', 'listy-kdy');
          if (!r && !x.prazdny) h('p', { class: 'chyba-text', text: 'List nejde přečíst.' }, tr.firstChild);
        }
      }
      h('p', { class: 'poznamka', text: 'Čísla říkají, kolik polí a skupin možností je vyplněných. O kvalitě textu nevypovídají.' +
        (kontrola ? ' Upozornění jsou stejná jako v Kontrole listu, odložená se nepočítají.' : '') }, kam);
    }

    N.otevri('Všechny listy', box, () => {
      document.getElementById('nastroj-dialog').classList.remove('listy-okno');
      if (odebrane.size) setTimeout(() => CL.zprava(`Z prohlížeče se odebralo: ${CL.tvar(odebrane.size, 'list', 'listy', 'listů')}.`, false,
        { text: 'Vrátit zpět', fn: async () => { for (const o of odebrane.values()) await o.vrat(); CL.zprava('Odebrané listy jsou zpátky.'); } }), 0);
    });
    document.getElementById('nastroj-dialog').classList.add('listy-okno');
    // soubory i text jde pustit kamkoli do okna
    box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('pretahuje'); });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('pretahuje'); });
    box.addEventListener('drop', (e) => {
      if (e.target.closest('textarea') && !e.dataTransfer.files.length) { box.classList.remove('pretahuje'); return; }
      e.preventDefault();
      box.classList.remove('pretahuje');
      ukazVlozeni(true);
      zpracuj(e.dataTransfer.getData('text'), [...e.dataTransfer.files]);
    });
    await kresli();
  }

  async function otevriList(x) {
    N.zavri();
    document.getElementById('formular').focus({ preventScroll: true });
    // vedoucí si cizím listem nepřepíše vlastní rozpracovaný
    try { await CL.otevriList(x.i, !vedouci()); } catch (_) { CL.zprava('List nejde přečíst. Zkuste odkaz nebo soubor, který máte uložený jinde.', true); return; }
    if (CL.stav[x.d].i !== x.i) return;                       // jádro už ohlásilo, proč se neotevřel
    if (x.prazdny) await CL.ulozHned(x.d);
    CL.zprava(x.prazdny ? 'Obnovila se poslední verze před vymazáním.' : `Otevřený list: ${pojmenuj(x)}`);
  }

  async function kopiruj(x) {
    if (CL.stav[x.d].i === x.i && (await Komentare.dopis(x.d)) === false) return;
    await CL.ulozVse();
    const kod = await kodOdkazu(x.i);
    if (!kod || !(await CL.doSchranky(adresa(kod)))) { CL.zprava('Odkaz se nepodařilo zkopírovat.', true); return; }
    const u = x.prazdny ? null : await nactiUlozeny(x.i);
    if (u) { CL.zapisMeta(u.v, u.s, { zk: Math.max(x.z, 1) }); CL.pridejVerzi(x.i, kod, CL.KOPIE); CL.emit('ulozeni', CL.stavUlozeni); }
    CL.zprava(`Odkaz je zkopírovaný: ${pojmenuj(x)}.`);
  }

  // ---------- část Vložit víc odkazů ----------
  function vlozeniObsah(box, poVlozeni) {
    h('p', { text: 'Vložte text s odkazy na listy, třeba celý e-mail nebo sloupec z tabulky. Odkazy si v něm stránka najde sama. ' +
      'Soubory se zálohou listu vyberte tlačítkem, nebo je do okna přetáhněte. Listy se uloží jen do tohoto prohlížeče.' }, box);
    const ta = h('textarea', { rows: 4, 'aria-label': 'Text s odkazy na listy', spellcheck: 'false', placeholder: 'https://…' }, box);
    ta.value = rozepsano;
    ta.addEventListener('input', () => { rozepsano = ta.value; });
    const tl = h('div', { class: 'dialog-tlacitka' }, box);
    const pridat = h('button', { type: 'button', class: 'hlavni', text: 'Přidat listy z textu' }, tl);
    const soubory = h('button', { type: 'button', text: 'Vybrat soubory' }, tl);
    const vstup = h('input', { type: 'file', multiple: true, accept: '.json,.txt,.csv,.html,.eml,application/json,text/plain', hidden: true }, tl);
    const vysl = h('div', { class: 'listy-vysledky', role: 'status', tabindex: '-1' }, box);
    let bezi = false;
    async function zpracuj(text, files) {
      if (bezi) return;
      bezi = true;
      vysl.textContent = 'Čtu listy…';
      try {
        const nalezy = text ? await najdiListy(text) : [];
        for (const f of files || []) nalezy.push(...await zeSouboru(f));
        const vysledky = await vlozVic(nalezy);
        if (text && text === ta.value && nalezy.length && !vysledky.some((x) => x.typ === 'chyba')) { ta.value = ''; rozepsano = ''; }
        vypisVysledky(vysl, vysledky);
        if (vysledky.length) poVlozeni();
      } catch (e) { console.warn('Vložení odkazů:', e); vysl.textContent = 'Listy se nepodařilo přidat.'; }
      bezi = false;
      vysl.focus({ preventScroll: true });
      vysl.scrollIntoView({ block: 'nearest' });
    }
    pridat.addEventListener('click', () => { if (ta.value.trim()) zpracuj(ta.value, []); else { vysl.textContent = 'Nejdřív vložte text s odkazy.'; ta.focus(); } });
    soubory.addEventListener('click', () => vstup.click());
    vstup.addEventListener('change', () => { const f = [...vstup.files]; vstup.value = ''; if (f.length) zpracuj('', f); });
    return zpracuj;
  }

  function vypisVysledky(box, vysledky) {
    box.innerHTML = '';
    if (!vysledky.length) { h('p', { class: 'vysledek', text: 'V textu není žádný odkaz na list. Odkaz má za znakem # dlouhý kód, zkontrolujte, jestli není zkrácený.' }, box); return; }
    const n = (typ) => vysledky.filter((x) => typ.includes(x.typ)).length;
    const casti = [['přidané', ['pridany']], ['změněné', ['zmeneny']], ['beze změny', ['stejny', 'starsi']], ['nečitelné', ['chyba']], ['přeskočené', ['preskoceny']]]
      .filter(([, t]) => n(t)).map(([t, typy]) => `${t}: ${n(typy)}`);
    h('p', { class: 'vysledek', text: casti.join(', ').replace(/^./, (c) => c.toUpperCase()) }, box);
    const STITEK = { pridany: 'přidaný', zmeneny: 'změněný', stejny: 'beze změny', starsi: 'beze změny', chyba: 'nečitelný', preskoceny: 'přeskočený' };
    const seznam = (co, kam) => {
      const ul = h('ul', { class: 'listy-vysledek' }, kam);
      for (const x of co) {
        const li = h('li', {}, ul);
        h('span', { class: `listy-stitek ${{ pridany: 'zelena', zmeneny: '', chyba: 'cervena' }[x.typ] ?? 'seda'}`.trim(), text: STITEK[x.typ] }, li);
        h('b', { text: x.jmeno }, li);
        if (x.popis) h('span', { text: x.popis }, li);
        if (x.varovani) h('p', { class: 'listy-varovani', text: x.varovani }, li);
      }
    };
    // nejdřív to, co potřebuje pozornost; u velkých dávek je zbytek sbalený
    const dulezite = vysledky.filter((x) => x.varovani || x.typ === 'chyba' || x.typ === 'zmeneny'), ostatni = vysledky.filter((x) => !dulezite.includes(x));
    if (dulezite.length) seznam(dulezite, box);
    if (ostatni.length > 8) { const d = h('details', {}, box); h('summary', { text: `${dulezite.length ? 'Ostatní' : 'Ukázat'} listy (${ostatni.length})` }, d); seznam(ostatni, d); } else if (ostatni.length) seznam(ostatni, box);
  }

  // ---------- CSV ----------
  /** Buňka pro Excel: text začínající znakem vzorce dostane apostrof (obsah píše někdo jiný), uvozovky se zdvojí. */
  function csvBunka(x) {
    if (typeof x === 'number') return String(x);
    let t = String(x === null || x === undefined ? '' : x);
    if (/^\s*[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }
  async function csv(radky) {
    // oddíly všech druhů výzkumu, které v přehledu jsou; stejně nazvaný oddíl má jeden sloupec
    const nadpisy = [...new Set(CL.VERZE.filter((v) => radky.some((x) => x.d === v)).flatMap((v) => CL.D.listy[v].oddily.filter((o) => o.id !== 'prace').map((o) => o.nadpis)))];
    const dve = (n) => String(n).padStart(2, '0');
    const cas = (z) => { if (!z) return ''; const d = new Date(z * 60000); return `${d.getFullYear()}-${dve(d.getMonth() + 1)}-${dve(d.getDate())} ${dve(d.getHours())}:${dve(d.getMinutes())}`; };
    const out = [['Jméno', 'Práce', 'Pracovní název', 'Vedoucí', 'Druh výzkumu', 'Stav', 'Poslední změna', 'Vyplněná pole', 'Polí celkem',
      ...nadpisy.map((x) => `${x} (vyplněno z celku)`), 'Promyšlené body', 'Bodů celkem', 'K probrání', 'Upozornění', 'Otevřené komentáře', 'Kde si nejsem jistý/á', 'Odkaz']];
    for (const x of radky) {
      const r = await rozbor(x.i);
      if (!r) { out.push([x.j, '', x.n, '', DRUH(x.d), x.st, cas(x.z), 'list nejde přečíst']); continue; }
      const podle = Object.fromEntries(CL.D.listy[x.d].oddily.map((o) => [o.nadpis, r.oddily[o.id]]));
      out.push([x.j, r.typ, x.n, r.vedouci, DRUH(x.d), x.st, cas(x.z), r.vyplneno, r.celkem,
        ...nadpisy.map((t) => (podle[t] && podle[t].celkem ? `${podle[t].vyplneno} z ${podle[t].celkem}` : '')),
        r.body, r.bodyCelkem, r.probrat, r.upozorneni === null ? '' : r.upozorneni, x.k, r.nejisty, adresa(await kodOdkazu(x.i))]);
    }
    return '\ufeff' + out.map((r) => r.map(csvBunka).join(';')).join('\r\n') + '\r\n';
  }
  async function ulozCsv(radky) {
    const d = new Date();
    CL.stahni(await csv(radky), `checklist-prehled-listu-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`, 'text/csv;charset=utf-8');
    CL.zprava(`Přehled je uložený (${CL.tvar(radky.length, 'list', 'listy', 'listů')}). Jsou v něm i odkazy, takže ho jde přetáhnout do tohoto okna na jiném počítači.`);
  }

  // ---------- okno Starší verze ----------
  async function starsi() {
    await CL.ulozVse();
    const v = CL.aktivni, s = CL.stav[v];
    const box = h('div', { class: 'starsi' });
    h('p', { text: 'Starší verze se uloží při první úpravě po otevření stránky, po zkopírování odkazu a před sloučením, obnovením nebo vymazáním listu; ' +
      'v prohlížeči zůstává posledních 15.' }, box);
    const verze = s.i && !CL.jeUkazka(v) ? CL.verzeListu(s.i) : [];
    if (!verze.length) {
      h('p', { class: 'vysledek', text: CL.jeUkazka(v) ? 'Ukázka se neukládá, starší verze proto nemá.' :
        'Tento list zatím starší verze nemá.' + (seznamListu().some((x) => x.prazdny) ? ' Vymazaný list obnovíte v okně Všechny listy.' : '') }, box);
      const t = h('div', { class: 'dialog-tlacitka' }, box);
      h('button', { type: 'button', text: 'Všechny listy' }, t).addEventListener('click', () => otevri('seznam'));
    }
    const ul = h('ol', { class: 'starsi-seznam' }, box);
    for (const [n, x] of verze.entries()) {
      const li = h('li', { class: 'starsi-verze' }, ul), id = `starsi-${n}`;
      const popis = h('div', {}, li);
      h('h3', { id, text: x.t ? CL.kdy(x.t).replace(/^d/, 'D') : 'Čas není známý' }, popis);
      let o = null, r = null;
      try {
        o = CL.zObjektu(CL.castPro(await CL.dekoduj(x.s), v));
        r = CL.popisRozdilu(CL.rozdil(v, o, s));
      } catch (_) { /* poškozená verze */ }
      h('p', { text: retezec(x.p).replace(/^./, (c) => c.toUpperCase()) || 'Uloženo automaticky' }, popis);
      h('p', { class: 'poznamka', text: !o ? 'Tato verze je poškozená a nejde přečíst.' : r ? `Od té doby se změnilo: ${r}` : 'Stejná jako současný list' }, popis);
      if (!o || !r) continue;
      const t = h('div', { class: 'starsi-akce' }, li);
      const obnov = async () => { N.zavri(); await CL.obnovVerzi(v, x.s); document.getElementById('formular').focus({ preventScroll: true }); };
      h('button', { type: 'button', class: 'male', 'aria-describedby': id, text: 'Ukázat rozdíly' }, t).addEventListener('click', () => {
        Porovnani.otevri({ v, strany: () => ({ a: o, b: s }), nazevA: 'Starší verze', nazevB: 'Teď v listu', casA: o.z || x.t, casB: s.z,
          tlacitka: [{ text: 'Zpět na seznam verzí', hlavni: true, fn: starsi }, { text: 'Obnovit starší verzi', fn: obnov }] });
      });
      h('button', { type: 'button', class: 'male', 'aria-describedby': id, text: 'Obnovit' }, t).addEventListener('click', obnov);
    }
    N.otevri('Starší verze', box);
  }

  // ---------- připojení ----------
  N.registruj({ verze: '*', skupina: 'vystupy', text: 'Přehled vyplnění listů', ikona: 'listy', poradi: 90, kdy: vedouci, akce: () => otevri('prehled') });
  CL.modul({
    init() {
      document.getElementById('moje-listy').addEventListener('click', () => otevri());
      document.getElementById('starsi-verze').addEventListener('click', starsi);
      CL.on('identita', () => CL.emit('oddily', CL.aktivni, false));   // Přehled vyplnění listů se v rejstříku ukáže jen vedoucím
    },
  });

  return { otevri, starsi, vyplneni, najdiListy, vlozVic, csv };
})();
