/* Komentáře k listu: karty v okraji vedle formuláře (na úzké obrazovce pod prvkem), odpovědi, vyřešení, návrhy nového znění
   pole, komentáře k oddílu a k celému listu. Tlačítka „Komentovat“ u prvků se ukážou až po zapnutí komentování (vedoucím
   hned), aby při vyplňování nepřekážela. Komentáře jsou součástí stavu, tedy odkazu a souboru.
   Komentář: {i, a (id prvku, 'r-<id>' řádek možností, 'o-<oddíl>' oddíl, '*' celý list), n (jméno), r ('v' vedoucí,
   'a' autor/ka listu), t, u (minuty od 1970), x (text), s (navržené znění, volitelně), z (0 otevřený, 1 vyřešený,
   2 návrh přijat, 3 návrh odmítnut), o (odpovědi)}. */
'use strict';
window.Komentare = (function () {
  const { h } = CL;
  const ROLE = { v: 'vedoucí', a: 'autor/ka listu' };
  // na mapě okraj není: komentáře jsou u otázky, nebo pod prvkem v Podrobnostech
  const okno = window.matchMedia('(min-width: 1240px)');
  const siroky = { get matches() { return okno.matches && document.documentElement.dataset.rezim !== 'mapa'; }, addEventListener: (...a) => okno.addEventListener(...a) };
  const videt = (sel) => { const e = [...document.querySelectorAll(sel)]; return e.find((x) => x.offsetParent) || e[0] || null; };
  let ukazatVyresene = false;
  let aktivni = null;
  let komentuji = false;                         // tlačítka „Komentovat“ u prvků
  let rozpracovany = null;                       // { v, a, klic, poUlozeni } nový komentář, který se právě píše
  let ukazane = new Set();                       // vyřízené komentáře ukázané z přehledu změn, i bez volby „Ukazovat vyřešené“
  const odpovedi = new Set();                    // klíče odpovědí, které se právě píšou

  const komentare = (v) => CL.stav[v].k;
  const kotva = (v, a) => (a === '*' ? null : Formular.kotva(v, a) || null);
  const popis = (v, a) => (a === '*' ? 'Celý list' : Formular.popis(v, a) || zrusene(v, a) || 'Prvek, který v této verzi listu není');
  /** Komentář k bodu, který byl jen ve starší verzi stránky: jeho tehdejší znění. */
  const zrusene = (v, a) => { const x = Object.values(CL.D.stare || {}).map((s) => ((s[v] || {}).jine || {})[a]).find((y) => y && y[0]); return x ? `${x[0]} (v listu už není)` : ''; };
  const jeTextove = (v, a) => { const e = CL.prvky[v].get(a); return e && (e.k === 'field' || e.k === 'input'); };
  const zmena = (v) => CL.zmenil(v, 'k', null);
  const sloupec = () => document.getElementById('komentare');
  const maJmeno = () => !!(CL.mojeIdentita() || {}).n;                     // role z úvodního okna může být i bez jména
  /** Čas změny komentáře: vždy pozdější než předchozí, i když jdou hodiny druhé strany napřed. */
  const casZmeny = (c) => Math.max(CL.tedMin(), (c.u || c.t || 0) + 1);
  const poradiKotev = (v) => { const p = new Map([...Formular.kotvy(v).keys()].map((a, i) => [a, i])); return (a) => (p.has(a) ? p.get(a) : -1); };

  // ---------- rozepsané komentáře a odpovědi (jen v tomto prohlížeči, klíč rozepsane) ----------
  // Zůstanou i po zavření stránky, dokud je člověk neuloží nebo nezahodí. 'list|kotva' → { x text, s návrh znění } nový komentář,
  // 'list|o:id komentáře' → { x } odpověď. List je id listu, u prázdného listu bez id jeho verze.
  const rozepsane = new Map(Object.entries(CL.lsJson('rozepsane', {})).filter(([, r]) => r && typeof r.x === 'string'));
  const bezId = new Map();                       // verze, jejíž list začínal bez id → id, které dostal (null = zatím žádné)
  const klicR = (v, a) => `${CL.stav[v].i || v}|${a}`;
  /** Klíč z oznámení, které vzniklo dřív, než prázdný list dostal id. */
  const nynejsi = (klic) => { const i = klic.indexOf('|'), id = bezId.get(klic.slice(0, i)); return id ? id + klic.slice(i) : klic; };
  const maText = (r) => !!r && (!!r.x.trim() || r.s !== undefined);
  function zapisR(klic, r) {
    rozepsane.delete(klic);
    if (maText(r)) rozepsane.set(klic, r);
    if (CL.UKAZKY.includes(klic.split('|')[0])) return;                  // ukázka se neukládá
    const vse = CL.lsJson('rozepsane', {});      // znovu z úložiště: zapisovat mohlo i jiné okno
    delete vse[klic];
    if (maText(r)) vse[klic] = r;
    CL.lsSet('rozepsane', JSON.stringify(Object.fromEntries(Object.entries(vse).slice(-30))));
  }
  /** Co je v listu rozepsané: [[kotva nebo 'o:id komentáře', { x, s }]]; odpovědi jen ke komentářům, které v listu jsou. */
  const rozepsaneListu = (v) => [...rozepsane].filter(([k]) => k.startsWith(klicR(v, ''))).map(([k, r]) => [k.slice(k.indexOf('|') + 1), r])
    .filter(([a]) => !a.startsWith('o:') || komentare(v).some((c) => c.i === a.slice(2)));
  /** Prázdný list dostal první změnou id: rozepsané komentáře se k němu přepíšou. */
  function prevezmiRozepsane(v) {
    const moje = [...rozepsane].filter(([k]) => k.startsWith(v + '|')), pise = rozpracovany && rozpracovany.v === v;
    if (!moje.length && !pise) return;
    for (const [k, r] of moje) { zapisR(k, null); zapisR(nynejsi(k), r); }
    if (pise) rozpracovany.klic = nynejsi(rozpracovany.klic);
    vykresli(v);
  }
  /** Rozepsané komentáře k listům, které v prohlížeči už nejsou, se smažou. */
  function uklidRozepsane() {
    const otevrene = CL.VERZE.map((v) => CL.stav[v].i || v);
    for (const k of [...rozepsane.keys()]) {
      const i = k.split('|')[0];
      if (!otevrene.includes(i) && !CL.VERZE.includes(i) && !CL.lsGet('list:' + i) && !CL.lsGet('hist:' + i)) zapisR(k, null);
    }
  }
  const poleR = (klic) => videt(`.komentar textarea[data-klic="${CSS.escape(klic)}"]`);
  /** Vrátí se k rozepsanému komentáři, nebo k odpovědi (a = 'o:id komentáře'). */
  function dopsat({ v, a, klic, poUlozeni }) {
    if (v !== CL.aktivni) CL.prepniVerzi(v);
    if (klicR(v, a) !== nynejsi(klic)) return;   // mezitím se otevřel jiný list
    if (!a.startsWith('o:')) { novy(v, a, '', poUlozeni); return; }
    odpovedi.add(klic);
    ukazPanel('komentare');
    vykresli(v);
    const ta = poleR(klic);
    if (ta) ta.focus();
  }
  /** Oznámení, že nedopsaný text zůstal schovaný, a cesta zpátky k němu. */
  function hlasRozepsany(p) {
    if (!maText(rozepsane.get(p.klic))) return;
    if (p.a.startsWith('o:')) CL.zprava('Odpověď zůstala rozepsaná.', false, { text: 'Vrátit se k ní', fn: () => dopsat(p) });
    else CL.zprava(`Komentář zůstal rozepsaný: ${CL.zkrat(popis(p.v, p.a), 60)}`, false, { text: 'Vrátit se k němu', fn: () => dopsat(p) });
  }
  /** „Zrušit“ a „Zahodit“ rozepsaný text smažou, vrátit ho jde z oznámení. */
  function zahod(p) {
    const r = rozepsane.get(p.klic);
    zapisR(p.klic, null);
    vykresli(p.v);
    if (r) CL.zprava(p.a.startsWith('o:') ? 'Rozepsaná odpověď je zahozená.' : 'Rozepsaný komentář je zahozený.', false,
      { text: 'Vrátit zpět', fn: () => { zapisR(nynejsi(p.klic), r); dopsat(p); } });
  }

  /** Před zkopírováním odkazu: rozepsané komentáře v něm nejsou, dokud je člověk neuloží. Vrátí false, když se kopírovat nemá. */
  async function dopis(v) {
    const r = rozepsaneListu(v);
    if (!r.length || !maJmeno()) return true;
    const co = await zeptejSe(v, r);
    if (co === 'ulozit') ulozRozepsane(v, r);
    return !!co;
  }
  let zrusDotaz = null;                          // zavře okno s rozepsanými texty, když se list pod ním vymění za jiný
  /** Okno s výčtem rozepsaných textů; vrátí 'ulozit', 'bez', nebo '' (zatím nekopírovat, i Esc). */
  function zeptejSe(v, r) {
    return new Promise((hotovo) => {
      const [nadpis, otazka, bez] = r.length > 1 ? [`Rozepsané komentáře a odpovědi: ${r.length}`, 'V odkazu zatím nebudou. Uložit je do listu?', 'Zkopírovat bez nich'] :
        r[0][0].startsWith('o:') ? ['Máte rozepsanou odpověď', 'V odkazu zatím nebude. Uložit ji do listu?', 'Zkopírovat bez ní'] :
          ['Máte rozepsaný komentář', 'V odkazu zatím nebude. Uložit ho do listu?', 'Zkopírovat bez něj'];
      const d = h('dialog', { class: 'no-print maly', 'aria-labelledby': 'dopis-nadpis' }, document.body);
      h('h2', { id: 'dopis-nadpis', text: nadpis }, d);
      for (const [a, x] of r) {
        const c = a.startsWith('o:') && komentare(v).find((y) => y.i === a.slice(2));
        const p = h('div', { class: 'rozepsany-vycet' }, d);
        h('span', { text: c ? `Odpověď, ${popis(v, c.a)}` : popis(v, a) }, p);
        h('p', { text: CL.zkrat(x.x.trim() || `Návrh nového znění: ${x.s || '(prázdné pole)'}`, 160) }, p);
      }
      h('p', { text: otazka }, d);
      const t = h('div', { class: 'dialog-tlacitka' }, d);
      let co = '';
      const tl = (text, vysledek, trida) => { const b = h('button', { type: 'button', class: trida, text }, t); b.addEventListener('click', () => { co = vysledek; d.close(); }); return b; };
      const ulozit = tl('Uložit a zkopírovat', 'ulozit', 'hlavni');
      tl(bez, 'bez');
      tl('Zatím nekopírovat', '');
      d.addEventListener('close', () => { const z = document.getElementById('zprava'); if (z && d.contains(z)) document.body.appendChild(z); d.remove(); zrusDotaz = null; hotovo(co); });
      zrusDotaz = () => { hotovo(''); d.close(); };
      d.showModal();
      ulozit.focus();
    });
  }
  function ulozRozepsane(v, r) {
    const ja = CL.mojeIdentita(), t = CL.tedMin();
    CL.najednou(v, () => {
      for (const [a, x] of r) {
        const c = a.startsWith('o:') && komentare(v).find((y) => y.i === a.slice(2)), klic = klicR(v, a);
        if (c) { c.o = [...(c.o || []), { i: CL.noveId(6), n: ja.n, r: ja.r, t, x: x.x.trim() }]; c.u = casZmeny(c); }
        else komentare(v).push({ i: CL.noveId(6), a, n: ja.n, r: ja.r, t, u: t, x: x.x.trim(), z: 0, o: [], ...(x.s !== undefined ? { s: x.s } : {}) });
        zapisR(klic, null);
        odpovedi.delete(klic);
        if (rozpracovany && rozpracovany.klic === klic) rozpracovany = null;
      }
      zmena(v);
    });
  }

  // ---------- identita ----------
  function identitaForm(box, hotovo, zrus) {
    const ja = CL.mojeIdentita() || { n: '', r: '' };
    const f = h('form', { class: 'identita', novalidate: true }, box);
    h('p', { class: 'poznamka', text: 'U komentářů bude vaše jméno a role. Uvidí je každý, kdo dostane odkaz na list nebo soubor se zálohou.' }, f);
    const id = 'ja-' + CL.noveId(4);
    h('label', { for: id, class: 'stitek', text: 'Jméno nebo iniciály' }, f);
    const jm = h('input', { type: 'text', id, autocomplete: 'name' }, f);
    jm.value = ja.n;
    const chyba = h('p', { class: 'chyba-text', role: 'alert' }, f);
    const fs = h('fieldset', { class: 'identita-role' }, f);
    h('legend', { class: 'sr', text: 'Role' }, fs);
    const role = {};
    for (const [r, t] of [['a', 'vyplňuji list'], ['v', 'vedu práci']]) {
      const l = h('label', {}, fs);
      role[r] = h('input', { type: 'radio', name: id + '-role', value: r }, l);
      h('span', { text: t }, l);
    }
    if (role[ja.r]) role[ja.r].checked = true;
    const akce = h('div', { class: 'komentar-akce' }, f);
    h('button', { type: 'submit', class: 'hlavni', text: 'Pokračovat' }, akce);
    if (zrus) h('button', { type: 'button', text: 'Zrušit' }, akce).addEventListener('click', zrus);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!jm.value.trim()) { chyba.textContent = 'Napište jméno nebo iniciály.'; jm.focus(); return; }
      if (!role.v.checked && !role.a.checked) { chyba.textContent = 'Vyberte, jestli list vyplňujete, nebo vedete práci.'; role.a.focus(); return; }
      CL.nastavIdentitu(jm.value.trim(), role.v.checked ? 'v' : 'a');
      hotovo();
    });
    return jm;
  }
  function zmenIdentitu() {
    const box = h('div');
    identitaForm(box, () => { Nastroje.zavri(); CL.zprava('Jméno a role pro komentáře jsou změněné.'); }, () => Nastroje.zavri());
    Nastroje.otevri('Jméno a role pro komentáře', box);
  }

  // ---------- karty ----------
  function karta(v, c) {
    const el = h('article', { class: 'komentar' + (c.z ? ' vyreseny' : '') + (aktivni === c.i ? ' aktivni' : ''), 'data-id': c.i,
      'aria-label': `Komentář: ${popis(v, c.a)}, ${c.n}` });
    const k = h('button', { type: 'button', class: 'komentar-kotva', title: 'Ukázat v listu' }, el);
    h('span', { text: popis(v, c.a) }, k);
    k.addEventListener('click', (e) => { e.stopPropagation(); ukaz(v, c, true); });
    hlavicka(el, c);
    if (c.x) h('div', { class: 'komentar-text', text: c.x }, el);
    if (c.s !== undefined && c.s !== null) {
      const n = h('div', { class: 'navrh' }, el);
      h('div', { class: 'navrh-nadpis', text: 'Návrh nového znění' }, n);
      h('div', { class: 'navrh-text', text: c.s || '(prázdné pole)' }, n);
      if (c.z === 2) h('div', { class: 'navrh-stav', text: 'Návrh přijat.' }, n);
      if (c.z === 3) h('div', { class: 'navrh-stav', text: 'Návrh odmítnut.' }, n);
    }
    for (const o of c.o || []) {
      const od = h('div', { class: 'odpoved' }, el);
      hlavicka(od, o);
      h('div', { class: 'komentar-text', text: o.x }, od);
    }
    if (c.z === 1) h('div', { class: 'navrh-stav', text: 'Vyřešeno' }, el);
    const akce = h('div', { class: 'komentar-akce' }, el);
    const tl = (text, fn, hlavni) => { const b = h('button', { type: 'button', class: hlavni ? 'hlavni' : null, text }, akce); b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
    const zavri = (z, zprava, navic = () => {}) => {
      const vrat = CL.najednou(v, () => { navic(); c.z = z; c.u = casZmeny(c); zmena(v); });
      naPrvek(v, c.a);
      CL.zprava(zprava, false, { text: 'Vrátit zpět', fn: vrat });
    };
    if (c.s !== undefined && c.s !== null && !c.z && jeTextove(v, c.a)) {
      tl('Přijmout návrh', () => zavri(2, 'Návrh je v listu.', () => CL.nastavText(v, c.a, c.s)), true);
      tl('Odmítnout', () => zavri(3, 'Návrh je odmítnutý.'));
    }
    const klic = klicR(v, 'o:' + c.i), rozepsana = rozepsane.get(klic);
    if (rozepsana && !odpovedi.has(klic)) akce.before(h('div', { class: 'navrh-stav', text: `Rozepsaná odpověď: ${CL.zkrat(rozepsana.x.trim(), 120)}` }));
    tl(rozepsana ? 'Dopsat odpověď' : 'Odpovědět', () => odpovedet(v, c, el, akce)).classList.add('odpovedet');
    if (!c.z) tl('Vyřešit', () => zavri(1, 'Komentář je vyřešený.'));
    else tl('Otevřít znovu', () => { c.z = 0; c.u = casZmeny(c); zmena(v); naKartu(c.i); });
    const ja = CL.mojeIdentita();
    if (maJmeno() && ja.n.toLowerCase() === (c.n || '').toLowerCase()) {
      tl('Smazat', () => {
        const vrat = CL.najednou(v, () => { CL.stav[v].k = komentare(v).filter((x) => x.i !== c.i); CL.stav[v].sm.push(c.i); zmena(v); });
        naPrvek(v, c.a);
        CL.zprava('Komentář je smazaný.', false, { text: 'Vrátit zpět', fn: vrat });
      });
    }
    el.addEventListener('click', () => ukaz(v, c, false));
    if (odpovedi.has(klic)) odpovedet(v, c, el, akce, false);        // psaní odpovědi přežije překreslení
    return el;
  }

  function hlavicka(el, c) {
    const hl = h('div', { class: 'komentar-hlava' }, el);
    const kdo = h('span', {}, hl);
    h('b', { text: c.n || 'bez jména' }, kdo);
    h('span', { class: 'role', text: ROLE[c.r] || '' }, kdo);
    h('span', { text: CL.datum(c.t) }, hl);
  }

  /** Fokus po práci s komentářem: na kartu, nebo na viditelné tlačítko u prvku. Do pole s textem autora nebo autorky nikdy. */
  function naKartu(i, co = '.komentar-kotva') {
    const b = videt(`.komentar[data-id="${CSS.escape(i)}"] ${co}`);
    if (b) b.focus({ preventScroll: true });
  }
  function naPrvek(v, a) {
    const otazka = document.querySelector('.uvnitr .tb-ot');
    if (otazka && !Pruvodce.otevrenePodrobnosti) { otazka.focus({ preventScroll: true }); return; }
    const k = kotva(v, a), videt = (e) => e && e.offsetParent && getComputedStyle(e).visibility !== 'hidden';
    const tl = k ? [...k.querySelectorAll('button')].filter(videt) : [];
    const cil = tl.find((e) => e.matches('.pridat-komentar, .komentar-znacka')) || tl[0] ||
      [document.querySelector('#okraj .prepni-komentovani'), document.getElementById('tl-komentare'), document.getElementById('pas-oddily')].find(videt) ||
      document.getElementById('formular');
    cil.focus({ preventScroll: true });
  }

  function odpovedet(v, c, el, akce, fokus = true) {
    const p = { v, a: 'o:' + c.i, klic: klicR(v, 'o:' + c.i) };
    odpovedi.add(p.klic);
    akce.hidden = true;
    const box = h('div', { class: 'komentar-pis' }, el);
    // Esc odpověď jen zavře a text nechá, Zrušit ho zahodí
    const zavri = () => { odpovedi.delete(p.klic); vykresli(v); naKartu(c.i, '.odpovedet'); };
    const zrus = () => { odpovedi.delete(p.klic); zahod(p); naKartu(c.i, '.odpovedet'); };
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); zavri(); hlasRozepsany(p); } });
    if (!maJmeno()) {
      const jm = identitaForm(box, () => { const ta = poleR(p.klic); if (ta) ta.focus(); }, zrus);      // karty mezitím překreslila událost identita
      if (fokus) jm.focus();
      rozmisti();
      return;
    }
    const ta = h('textarea', { rows: 2, 'aria-label': 'Odpověď', 'data-klic': p.klic }, box);
    ta.value = (rozepsane.get(p.klic) || { x: '' }).x;
    ta.addEventListener('input', () => zapisR(p.klic, { x: ta.value }));
    const a = h('div', { class: 'komentar-akce' }, box);
    h('button', { type: 'button', class: 'hlavni', text: 'Přidat odpověď' }, a).addEventListener('click', (e) => {
      e.stopPropagation();
      if (!ta.value.trim()) { ta.focus(); return; }
      const ja = CL.mojeIdentita();
      zapisR(p.klic, null);
      odpovedi.delete(p.klic);
      c.o = c.o || [];
      c.o.push({ i: CL.noveId(6), n: ja.n, r: ja.r, t: CL.tedMin(), x: ta.value.trim() });
      c.u = casZmeny(c);
      zmena(v);
      naKartu(c.i);
      CL.zprava('Odpověď je v listu. Aby ji druhá strana viděla, pošlete nový odkaz.');
    });
    h('button', { type: 'button', text: 'Zrušit' }, a).addEventListener('click', (e) => { e.stopPropagation(); zrus(); });
    if (fokus) ta.focus();
    rozmisti();
  }

  /** Karta s novým komentářem, který se právě píše. */
  function editor(p) {
    const { v, a, klic } = p, r = rozepsane.get(klic) || { x: '' };
    const el = h('div', { class: 'komentar aktivni', role: 'group', 'aria-label': `Nový komentář: ${popis(v, a)}` });
    h('div', { class: 'komentar-kotva', text: popis(v, a) }, el);
    const box = h('div', { class: 'komentar-pis' }, el);
    // Esc editor jen zavře a text nechá, Zrušit ho zahodí
    const zavri = () => { rozpracovany = null; vykresli(v); naPrvek(v, a); };
    const zrus = () => { rozpracovany = null; zahod(p); naPrvek(v, a); };
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); zavri(); hlasRozepsany(p); } });
    if (!maJmeno()) { identitaForm(box, () => { const ta = poleR(klic); if (ta) ta.focus(); }, zrus); return el; }
    const ta = h('textarea', { rows: 3, placeholder: 'Komentář', 'aria-label': 'Komentář', 'data-klic': klic }, box);
    ta.value = r.x;
    let navrh = null;
    const zapis = () => zapisR(klic, { x: ta.value, ...(navrh && !navrh.hidden ? { s: navrh.value } : {}) });
    ta.addEventListener('input', zapis);
    if (jeTextove(v, a)) {
      const lab = h('label', { class: 'volba' }, box);
      const ch = h('input', { type: 'checkbox' }, lab);
      h('span', { text: 'Navrhnout nové znění pole' }, lab);
      ch.checked = r.s !== undefined;
      navrh = h('textarea', { rows: 3, 'aria-label': 'Navržené znění', 'data-klic': klic + '|s', hidden: !ch.checked }, box);
      navrh.value = r.s || '';
      navrh.addEventListener('input', zapis);
      ch.addEventListener('change', () => {
        navrh.hidden = !ch.checked;
        if (ch.checked) { navrh.value = navrh.value || CL.stav[v].t[a] || ''; navrh.focus(); }
        zapis();
        rozmisti();
      });
    }
    const akce = h('div', { class: 'komentar-akce' }, box);
    h('button', { type: 'button', class: 'hlavni', text: 'Uložit komentář' }, akce).addEventListener('click', () => {
      const maNavrh = navrh && !navrh.hidden;
      if (!ta.value.trim() && !maNavrh) { ta.focus(); return; }
      const ja = CL.mojeIdentita();
      const c = { i: CL.noveId(6), a, n: ja.n, r: ja.r, t: CL.tedMin(), u: CL.tedMin(), x: ta.value.trim(), z: 0, o: [] };
      if (maNavrh) c.s = navrh.value;
      zapisR(klic, null);
      rozpracovany = null;
      aktivni = c.i;
      komentare(v).push(c);
      zmena(v);
      naKartu(c.i);
      CL.zprava('Komentář je v listu. Aby ho druhá strana viděla, pošlete nový odkaz.', false, p.poUlozeni);
    });
    h('button', { type: 'button', text: 'Zrušit' }, akce).addEventListener('click', zrus);
    if (CL.mojeIdentita().r === 'v') casteNabidka(v, a, ta, box);
    return el;
  }

  /** Karta s rozepsaným komentářem, který se teď nepíše: připomene ho a nabídne návrat. */
  function odlozeny(p, r) {
    const el = h('div', { class: 'komentar rozepsany', role: 'group', 'aria-label': `Rozepsaný komentář: ${popis(p.v, p.a)}` });
    h('div', { class: 'komentar-kotva', text: popis(p.v, p.a) }, el);
    h('div', { class: 'komentar-hlava', text: 'Rozepsaný komentář, v listu ještě není' }, el);
    h('div', { class: 'komentar-text', text: CL.zkrat(r.x.trim() || `Návrh nového znění: ${r.s || '(prázdné pole)'}`, 160) }, el);
    const akce = h('div', { class: 'komentar-akce' }, el);
    h('button', { type: 'button', text: 'Dopsat' }, akce).addEventListener('click', () => dopsat(p));
    h('button', { type: 'button', text: 'Zahodit' }, akce).addEventListener('click', () => { zahod(p); naPrvek(p.v, p.a); });
    return el;
  }

  // ---------- moje časté komentáře (jen v tomto prohlížeči, klíč caste: [{ a: oddíl, x: text }]) ----------
  const caste = () => CL.lsJson('caste', []);
  const oddilPrvku = (v, a) => (a.startsWith('o-') ? a.slice(2) : (CL.prvky[v].get(a.replace(/^r-/, '')) || {}).oddil || '');
  function casteNabidka(v, a, ta, box) {
    const d = h('details', { class: 'caste' }, box);
    h('summary', { text: 'Moje časté komentáře' }, d);
    const telo = h('div', {}, d);
    const o = oddilPrvku(v, a);
    function kresli() {
      telo.innerHTML = '';
      const vse = caste().map((x, i) => ({ ...x, i })).sort((p, q) => (q.a === o) - (p.a === o));
      const uloz = h('button', { type: 'button', class: 'male', text: 'Uložit rozepsaný mezi časté' }, telo);
      uloz.addEventListener('click', () => {
        const x = ta.value.trim();
        if (!x) { ta.focus(); return; }
        if (!caste().some((c) => c.x === x)) CL.lsSet('caste', JSON.stringify([...caste(), { a: o, x }].slice(-80)));
        kresli();
        rozmisti();
      });
      if (!vse.length) h('p', { class: 'poznamka', text: 'Zatím žádné. Uložte si sem připomínky, které píšete opakovaně.' }, telo);
      for (const c of vse) {
        const r = h('div', { class: 'caste-radek' }, telo);
        h('button', { type: 'button', class: 'caste-text', text: c.x }, r).addEventListener('click', () => {
          ta.value = [ta.value.trim(), c.x].filter(Boolean).join('\n');
          ta.dispatchEvent(new Event('input'));
          ta.focus();
        });
        const pryc = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': 'Odebrat z častých' }, r);
        pryc.appendChild(CL.ikona('krizek'));
        pryc.addEventListener('click', () => { CL.lsSet('caste', JSON.stringify(caste().filter((_, i) => i !== c.i))); kresli(); rozmisti(); });
      }
    }
    kresli();
    d.addEventListener('toggle', rozmisti);
  }

  /** Otevře nový komentář u prvku; text ho předvyplní (například z upozornění kontroly), poUlozeni { text, fn } je tlačítko v oznámení po uložení. */
  function novy(v, a, text = '', poUlozeni = null) {
    const pred = rozpracovany, klic = klicR(v, a), mam = rozepsane.get(klic) || { x: '' };
    if (text && !mam.x.includes(text)) zapisR(klic, { ...mam, x: [mam.x, text].filter(Boolean).join('\n') });
    rozpracovany = { v, a, klic, poUlozeni };
    aktivni = null;
    ukazPanel('komentare');
    if (a === '*' && document.documentElement.dataset.rezim === 'mapa') Tabule.celyPlan();
    const k = kotva(v, a), r = k && k.offsetParent !== null ? k.getBoundingClientRect() : null;
    if (k && (!r || r.top < 80 || r.bottom > window.innerHeight)) Formular.ukaz(v, a, false);      // prvek mimo obrazovku nebo v jiném kroku
    vykresli(v);
    const el = document.querySelector('.komentar.novy');
    if (!el) return;                             // komentář patří k verzi listu, která není na obrazovce
    el.querySelector('textarea, input').focus({ preventScroll: true });
    if (!siroky.matches) Formular.posun(el, 'center');
    if (pred && pred.klic !== klic) hlasRozepsany(pred);
  }

  function ukaz(v, c, posunout) {
    aktivni = c.i;
    document.querySelectorAll('.komentar').forEach((el) => el.classList.toggle('aktivni', el.dataset.id === c.i));
    document.querySelectorAll('.kotva.aktivni-komentar').forEach((el) => el.classList.remove('aktivni-komentar'));
    // okno s komentáři k celému plánu by další komentář zakrylo
    if (posunout && c.a !== '*' && document.querySelector('dialog[open] #tb-cely-plan')) Nastroje.zavri();
    if (posunout && c.a === '*' && document.documentElement.dataset.rezim === 'mapa') Tabule.celyPlan();
    else if (posunout) { if (!Formular.ukaz(v, c.a, false)) window.scrollTo({ top: 0 }); }
    // na mapě je komentář pod odpovědí: posune se do okna a dostane fokus
    const naMape = posunout && document.querySelector(`.tb-komentare .komentar[data-id="${CSS.escape(c.i)}"]`);
    if (naMape) { naMape.scrollIntoView({ block: 'nearest' }); const b = naMape.querySelector('button'); if (b) requestAnimationFrame(() => b.focus({ preventScroll: true })); }
    const k = kotva(v, c.a);
    if (k) k.classList.add('aktivni-komentar');
    rozmisti();
  }

  /** Skočí na komentář podle id, i na vyřešený (nový komentář z odkazu, vyřízené komentáře). */
  function ukazKomentar(v, i) {
    const c = komentare(v).find((x) => x.i === i);
    if (!c) return;
    if (v !== CL.aktivni) CL.prepniVerzi(v);
    aktivni = i;
    ukazPanel('komentare');
    vykresli(v);
    ukaz(v, c, true);
    naKartu(i);
  }

  /** Další otevřený komentář v pořadí listu. */
  function dalsi(smer = 1) {
    const v = CL.aktivni;
    const poradi = poradiKotev(v);
    const otevrene = komentare(v).filter((c) => !c.z).sort((a, b) => poradi(a.a) - poradi(b.a));
    if (!otevrene.length) { CL.zprava('V listu nejsou otevřené komentáře.'); return; }
    const i = otevrene.findIndex((c) => c.i === aktivni);
    const c = otevrene[(i + smer + otevrene.length) % otevrene.length];
    ukaz(v, c, true);
    naKartu(c.i);
  }

  // ---------- vykreslení a rozmístění ----------
  function vykresli(v) {
    if (v !== CL.aktivni) return;
    const psal = document.activeElement && document.activeElement.closest('.komentar textarea[data-klic]');      // překreslení nesmí přerušit psaní
    const misto = psal && [psal.dataset.klic, psal.selectionStart, psal.selectionEnd];
    sloupec().innerHTML = '';
    document.querySelectorAll('.komentare-inline').forEach((el) => el.remove());
    document.querySelectorAll('#formular .komentar-znacka').forEach((el) => el.remove());
    for (const el of Formular.kotvy(v).values()) el.classList.remove('ma-komentar', 'aktivni-komentar');
    const vse = komentare(v).filter((c) => ukazatVyresene || !c.z || c.i === aktivni || ukazane.has(c.i) || rozepsane.has(klicR(v, 'o:' + c.i)));
    const karty = vse.map((c) => ({ a: c.a, el: karta(v, c) }));
    for (const [a, r] of rozepsaneListu(v)) {
      const p = { v, a, klic: klicR(v, a) };
      if (!a.startsWith('o:') && !(rozpracovany && rozpracovany.klic === p.klic)) karty.push({ a, el: odlozeny(p, r) });
    }
    if (rozpracovany && rozpracovany.v === v) { const el = editor(rozpracovany); el.classList.add('novy'); karty.push({ a: rozpracovany.a, el }); }
    // Tab a čtečka jdou stejně jako karty na obrazovce, podle listu
    const poradi = poradiKotev(v);
    karty.sort((x, y) => poradi(x.a) - poradi(y.a));
    const pocty = new Map();
    for (const c of komentare(v)) if (!c.z && kotva(v, c.a)) pocty.set(c.a, (pocty.get(c.a) || 0) + 1);
    for (const [a, n] of pocty) {
      const k = kotva(v, a);
      k.classList.add('ma-komentar');
      const b = h('button', { type: 'button', class: 'komentar-znacka', text: CL.tvar(n, 'komentář', 'komentáře', 'komentářů') }, mistoAkci(k));
      b.addEventListener('click', (e) => {
        e.preventDefault();
        ukazPanel('komentare');
        ukaz(v, komentare(v).find((c) => c.a === a && !c.z), false);
        const f = document.querySelector('.komentar.aktivni .komentar-kotva');
        if (f) { f.focus({ preventScroll: true }); if (!siroky.matches) Formular.posun(f, 'center'); }
      });
    }
    const otevrene = komentare(v).filter((c) => !c.z).length;
    const poc = document.getElementById('pocet-komentaru');
    if (poc) poc.textContent = otevrene ? String(otevrene) : '';
    document.getElementById('okraj-pocet-k').textContent = otevrene ? String(otevrene) : '';
    const oKomentarich = document.getElementById('komentare-prazdno');
    oKomentarich.textContent = otevrene ? 'Komentáře jsou vedle svých polí. Projdete je šipkami.' : 'V listu nejsou otevřené komentáře.';
    oKomentarich.hidden = !otevrene && karty.length > 0;
    document.getElementById('komentare-projit').hidden = !otevrene;
    if (siroky.matches) {
      for (const k of karty) { k.el.dataset.kotva = k.a; sloupec().appendChild(k.el); }
      rozmisti();
    } else {
      for (const k of karty) {
        const naMape = window.Tabule && Tabule.mistoKomentare(v, k.a);
        if (naMape) { (naMape.querySelector(':scope > .komentare-inline') || h('div', { class: 'komentare-inline' }, naMape)).appendChild(k.el); continue; }
        const cil = kotva(v, k.a);
        const obal = cil ? cil.closest('.pole, .radek, .dag-karta, .bod, .cast-hlava, .vstup') || cil : null;
        let box = obal && obal.nextElementSibling && obal.nextElementSibling.classList.contains('komentare-inline') ? obal.nextElementSibling : null;
        if (!box) {
          box = h(obal && obal.tagName === 'LI' ? 'li' : 'div', { class: 'komentare-inline' });
          if (obal) obal.insertAdjacentElement('afterend', box);
          else document.querySelector(`#formular .verze[data-verze="${v}"]`).prepend(box);
        }
        box.appendChild(k.el);
      }
    }
    const pole = misto && poleR(nynejsi(misto[0]));
    if (pole) { pole.focus({ preventScroll: true }); pole.setSelectionRange(misto[1], misto[2]); }
  }

  function rozmisti() {
    if (!siroky.matches) return;
    const s = sloupec(), form = document.getElementById('formular'), v = CL.aktivni;
    if (!s || s.offsetParent === null) return;
    const zaklad = s.getBoundingClientRect().top;
    const karty = [];
    for (const el of s.children) {
      const k = kotva(v, el.dataset.kotva);
      const skryty = k && k.offsetParent === null;      // prvek v jiném kroku průvodce nebo skrytý podmínkou
      el.style.display = skryty ? 'none' : '';
      if (!skryty) karty.push({ el, y: k ? k.getBoundingClientRect().top - zaklad : 0, a: el.classList.contains('aktivni') });
    }
    karty.sort((a, b) => a.y - b.y);
    // aktivní karta stojí u svého prvku; karty nad ní se odsunou nahoru, pod ní dolů
    const ia = karty.findIndex((k) => k.a);
    const vysky = new Map(karty.map((k) => [k, k.el.offsetHeight + 10])), vyska = (k) => vysky.get(k);      // všechny najednou, dokud se nic neposunulo
    if (ia > 0) {
      let strop = Math.max(0, karty[ia].y);
      let celkem = 0;
      for (let i = 0; i < ia; i++) celkem += vyska(karty[i]);
      strop = Math.max(strop, celkem);
      karty[ia].top = strop;
      let dole = strop;
      for (let i = ia - 1; i >= 0; i--) { karty[i].top = Math.min(karty[i].y, dole - vyska(karty[i])); dole = karty[i].top; }
      if (dole < 0) { let t = 0; for (let i = 0; i < ia; i++) { karty[i].top = Math.max(t, karty[i].top); t = karty[i].top + vyska(karty[i]); } }
    }
    let dole = 0;
    karty.forEach((k, i) => {
      if (k.top === undefined || i > ia) k.top = Math.max(k.y, dole);
      k.top = Math.max(k.top, dole);
      k.el.style.top = k.top + 'px';
      dole = k.top + vyska(k);
    });
    s.style.height = Math.max(dole, form.offsetHeight - 60) + 'px';
  }

  // ---------- tlačítka „Komentovat“ u prvků ----------
  function mistoAkci(el) {
    if (el.classList.contains('bod') || el.classList.contains('cast-hlava')) return el;
    return el.querySelector(':scope > .pole-hlava > .pole-akce') || el;
  }
  function tlacitka() {
    for (const v of CL.VERZE) {
      for (const [id, el] of Formular.kotvy(v)) {
        if (el.classList.contains('volba')) continue;      // možnosti se komentují za celý řádek
        const b = h('button', { type: 'button', class: 'pridat-komentar', 'aria-label': `Komentovat: ${Formular.popis(v, id)}` }, mistoAkci(el));
        b.appendChild(CL.ikona('bublina'));
        h('span', { text: 'Komentovat' }, b);
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); novy(v, id); });
      }
    }
  }
  function nastavKomentovani(ano) {
    komentuji = ano;
    document.documentElement.classList.toggle('komentovani', ano);
    document.querySelectorAll('.prepni-komentovani').forEach(popisPrepinac);
    rozmisti();
  }
  /** Krátký text, aby se tlačítko v úzkém okraji nezalomilo; celý má čtečka. */
  function popisPrepinac(b) {
    CL.popisek(b, komentuji ? 'Ukončit' : 'Komentovat list');
    b.setAttribute('aria-label', komentuji ? 'Ukončit komentování' : 'Komentovat list');
    b.setAttribute('aria-pressed', String(komentuji));
  }

  // ---------- okraj vpravo: záložky Komentáře a Kontrola ----------
  function okraj() {
    const o = document.getElementById('okraj');
    const hl = h('div', { class: 'okraj-hlava' }, o);
    const zal = h('div', { class: 'okraj-zalozky', role: 'tablist', 'aria-label': 'Okraj listu' }, hl);
    for (const [id, t, pocet] of [['komentare', 'Komentáře', 'okraj-pocet-k'], ['kontrola', 'Kontrola listu', 'okraj-pocet-ko']]) {
      const b = h('button', { type: 'button', role: 'tab', id: `zal-${id}`, 'aria-controls': `panel-${id}`, 'aria-selected': 'false' }, zal);
      h('span', { text: t }, b);
      h('span', { class: 'pocet' + (id === 'komentare' ? ' zluty' : ''), id: pocet }, b);
      b.addEventListener('click', () => { if (id === 'kontrola') Kontrola.spust(); else ukazPanel('komentare'); });
    }
    zal.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const t = [...zal.children], i = t.indexOf(document.activeElement);
      t[(i + 1) % 2].focus();
    });
    const pk = h('div', { id: 'panel-komentare', role: 'tabpanel', 'aria-labelledby': 'zal-komentare' }, o);
    const ovl = h('div', { class: 'komentare-ovladani' }, pk);
    ovladani(ovl);
    h('p', { id: 'komentare-prazdno', class: 'poznamka' }, pk);
    h('div', { id: 'komentare', class: 'komentare-sloupec' }, pk);
    h('div', { id: 'panel-kontrola', role: 'tabpanel', 'aria-labelledby': 'zal-kontrola', hidden: true }, o);
    ukazPanel('komentare');
  }
  function ovladani(box, vOkne = false) {
    const k = CL.tlacitko('', 'bublina', box, 'male prepni-komentovani');
    popisPrepinac(k);
    k.addEventListener('click', () => { nastavKomentovani(!komentuji); if (vOkne) Nastroje.zavri(); });
    const p = h('div', { class: 'projit' }, box);
    if (!vOkne) p.id = 'komentare-projit';
    const zp = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': 'Předchozí komentář' }, p), dl = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': 'Další komentář' }, p);
    zp.appendChild(CL.ikona('sipkaVlevo')); dl.appendChild(CL.ikona('sipkaVpravo'));
    zp.addEventListener('click', () => { if (vOkne) Nastroje.zavri(); dalsi(-1); });
    dl.addEventListener('click', () => { if (vOkne) Nastroje.zavri(); dalsi(1); });
    const d = h('details', { class: 'nabidka vice' }, box);
    h('summary', { text: 'Více' }, d);
    const n = h('div', { class: 'nabidka-obsah' }, d);
    const tl = (text, fn) => h('button', { type: 'button', text }, n).addEventListener('click', () => { if (vOkne) Nastroje.zavri(); fn(); });
    tl('Komentář k celému listu', () => novy(CL.aktivni, '*'));
    tl('Změnit jméno a roli', zmenIdentitu);
    const volba = (text, hodnota, fn) => { const l = h('label', {}, n); const c = h('input', { type: 'checkbox' }, l); c.checked = hodnota; h('span', { text }, l); c.addEventListener('change', () => fn(c.checked)); };
    volba('Ukazovat vyřešené', ukazatVyresene, (x) => { ukazatVyresene = x; CL.lsSet('vyresene', x ? '1' : '0'); vykresli(CL.aktivni); });
  }
  function ukazPanel(ktery) {
    for (const id of ['komentare', 'kontrola']) {
      const ano = id === ktery;
      document.getElementById(`zal-${id}`).setAttribute('aria-selected', String(ano));
      document.getElementById(`zal-${id}`).tabIndex = ano ? 0 : -1;
      document.getElementById(`panel-${id}`).hidden = !ano;
    }
    if (ktery === 'komentare') rozmisti();
  }

  /** Položka „Komentáře“ v rejstříku: na široké obrazovce okraj, jinak okno se seznamem. */
  function otevri() {
    const v = CL.aktivni;
    if (siroky.matches) { ukazPanel('komentare'); if (komentare(v).some((c) => !c.z)) dalsi(1); else document.querySelector('#okraj .prepni-komentovani').focus(); return; }
    const box = h('div', { class: 'komentare-okno' });
    ovladani(h('div', { class: 'komentare-ovladani' }, box), true);
    const otevrene = komentare(v).filter((c) => !c.z);
    if (!otevrene.length) h('p', { class: 'poznamka', text: 'V listu nejsou otevřené komentáře.' }, box);
    const ul = h('ul', { class: 'hledani-vysledky' }, box);
    const radek = (a, text, fn) => {
      const b = h('button', { type: 'button' }, h('li', {}, ul));
      h('span', { class: 'hledani-t', text: popis(v, a) }, b);
      h('span', { class: 'hledani-d', text }, b);
      b.addEventListener('click', () => { Nastroje.zavri(); fn(); });
    };
    for (const [a, r] of rozepsaneListu(v)) {
      const c = komentare(v).find((x) => a === 'o:' + x.i);
      radek(c ? c.a : a, `${c ? 'Rozepsaná odpověď' : 'Rozepsaný komentář'}: ${CL.zkrat(r.x || 'návrh nového znění', 100)}`, () => dopsat({ v, a, klic: klicR(v, a) }));
    }
    for (const c of otevrene) radek(c.a, `${c.n}: ${CL.zkrat(c.x || 'návrh nového znění', 100)}`, () => ukaz(v, c, true));
    Nastroje.otevri('Komentáře', box);
  }

  function priloha(v) {
    const vse = komentare(v);
    if (!vse.length) return null;
    const s = h('section');
    h('h2', { text: 'Komentáře' }, s);
    for (const c of vse) {
      const k = h('div', { class: 'komentar-tisk', 'data-id': c.i }, s);
      const stavText = c.z === 1 ? ', vyřešeno' : c.z === 2 ? ', návrh přijat' : c.z === 3 ? ', návrh odmítnut' : '';
      h('div', { class: 'kotva-tisk', text: `${popis(v, c.a)} · ${c.n} (${ROLE[c.r] || ''}), ${CL.datum(c.t)}${stavText}` }, k);
      if (c.x) h('p', { text: c.x }, k);
      if (c.s !== undefined && c.s !== null) h('p', { text: `Návrh nového znění: ${c.s || '(prázdné)'}` }, k);
      for (const o of c.o || []) h('p', { text: `${o.n} (${ROLE[o.r] || ''}), ${CL.datum(o.t)}: ${o.x}` }, k);
    }
    return s;
  }

  CL.modul({
    init() {
      ukazatVyresene = CL.lsGet('vyresene') === '1';
      okraj();
      tlacitka();
      const sledujId = (v) => { const { i } = CL.stav[v]; if (!i) bezId.set(v, null); else if (bezId.get(v) !== i) bezId.delete(v); };
      CL.on('nacteno', (v) => {                                    // krok zpět nechá psaní otevřené, jiný list ho zavře
        sledujId(v);
        if (rozpracovany && rozpracovany.v === v && rozpracovany.klic !== klicR(v, rozpracovany.a)) rozpracovany = null;
        vykresli(v);
      });
      CL.on('odchod-listu', () => { if (zrusDotaz) zrusDotaz(); });
      CL.on('verze', (v) => {
        sledujId(v);
        const p = rozpracovany && rozpracovany.v !== v ? rozpracovany : null;
        if (p) rozpracovany = null;
        vykresli(v);
        if (p) hlasRozepsany(p);
      });
      CL.on('vyrizene', (v, ids) => { ukazane = new Set(ids); ukazKomentar(v, ids[0]); });      // „Ukázat vyřízené komentáře“ v přehledu změn
      CL.on('zmena', (v, typ) => {
        if (bezId.get(v) === null && CL.stav[v].i) { bezId.set(v, CL.stav[v].i); prevezmiRozepsane(v); }
        if (typ === 'k') vykresli(v); else rozmisti();
      });
      CL.on('rezim', () => vykresli(CL.aktivni));
      CL.on('oddily', (v, zmenilo) => { if (zmenilo) rozmisti(); });
      CL.on('identita', (ja) => { if (ja && ja.r === 'v') nastavKomentovani(true); vykresli(CL.aktivni); });
      CL.on('start', () => { const ja = CL.mojeIdentita(); if (ja && ja.r === 'v') nastavKomentovani(true); uklidRozepsane(); });
      siroky.addEventListener('change', () => vykresli(CL.aktivni));
      window.addEventListener('resize', rozmisti);
      if (window.ResizeObserver) new ResizeObserver(() => rozmisti()).observe(document.getElementById('formular'));
      Tisk.priloha(priloha);
    },
  });

  return { novy, ukaz: ukazKomentar, dopis, vykresli, rozmisti, otevri, ukazPanel, dalsi, zmenIdentitu, identitaForm, nastavKomentovani, get siroky() { return siroky.matches; } };
})();
