/* Tisk a PDF: skládá list ze stavu v CL do dokumentu na A4, sama nic v listu nemění. Tři podoby:
   'vse' vyplněný list (popisek a pod ním text, prázdná pole jedním řádkem „Nevyplněno“), 'kons' výběr na konzultaci,
   'prazdny' list s linkami na psaní rukou. Vlevo (na úzké obrazovce nahoře) se zaškrtává, co se vytiskne; volba zůstává
   v prohlížeči v klíči tisk = { p: podoba, vse: {klíč: 0|1}, kons: …, prazdny: … }, kde jsou jen odchylky od výchozího stavu.
   Oddíl je tabulka, protože prohlížeč umí opakovat její záhlaví: když oddíl pokračuje na další stránce, je tam znovu nadpis.
   Jméno, název práce a čísla stránek jsou v okrajích @page, které se zapíšou těsně před tiskem.
   Přílohy přidávají nástroje: Tisk.priloha(fn, nazev); fn(v) vrátí section s h2, nebo null. */
'use strict';
window.Tisk = (function () {
  const { D, h } = CL;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const prilohyFn = [];                               // { fn, nazev }
  const dagInfo = {};                                 // verze → výsledek analýzy DAGu
  const siroky = window.matchMedia('(min-width: 1100px)');
  const NAZEV_PRACE = 'n8f9a', JMENO = 'h48ld', NEJISTY = 'uwawn';
  // oddíly na konzultaci; k nim se přidají oddíly, které patří jen k označenému designu
  const KONZULTACE = { q: ['otazka', 'design', 'hypotezy', 'dag', 'vzorek', 'analyza'], k: ['otazka', 'design', 'participanti', 'kvalita'],
    p: ['otazka', 'reserse', 'vyber', 'synteza'] };

  const hodnota = (v, id) => (typeof CL.stav[v].t[id] === 'string' ? CL.stav[v].t[id] : '').trim();
  const zaskrtnuto = (v, id) => CL.stav[v].c.has(id);
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const bezDvojtecky = (t) => (t || '').replace(/[\s:=]+$/, '');
  /** Popisek pole v tisku: bez dvojtečky a bez závorky s příklady (jamovi, R, SPSS…). */
  const popisek = (t) => bezDvojtecky((t || '').replace(/\s*\([^)]*…\)/g, ''));
  const vNahledu = () => document.documentElement.classList.contains('nahled');

  // ---------- co se tiskne ----------
  let volba = { p: 'vse', vse: {}, kons: {}, prazdny: {} };
  function nactiVolbu() {
    const o = CL.lsJson('tisk', null);
    if (!o || typeof o !== 'object') return;
    volba.p = o.p === 'kons' ? 'kons' : 'vse';
    for (const p of ['vse', 'kons', 'prazdny']) volba[p] = Object.fromEntries(Object.entries(o[p] && typeof o[p] === 'object' ? o[p] : {}).filter(([, y]) => y === 0 || y === 1).slice(0, 60));
  }
  const ulozVolbu = () => CL.lsSet('tisk', JSON.stringify({ ...volba, p: volba.p === 'kons' ? 'kons' : 'vse' }));
  /** Podoba tisku. Prázdný list se tiskne s linkami; tisk mimo náhled (Ctrl+P) nikdy nezkrátí list na konzultaci. */
  const podoba = (v) => (CL.jePrazdny(v) ? 'prazdny' : vNahledu() ? volba.p : 'vse');
  function vychozi(v, p, klic) {
    if (p === 'prazdny') return klic === 'protokol' || klic === 'body';
    // odkaz nese celý list, i komentáře a přílohy, které se netisknou
    if (klic === 'odkaz') return (!CL.stav[v].k.length || zapnuto(v, p, 'komentare')) && !(p === 'vse' && sekce.v === v && sekce.casti.some((x) => !zapnuto(v, p, x.klic)));
    return p !== 'kons' || ['protokol', 'body', 'komentare'].includes(klic);
  }
  function zapnuto(v, p, klic) {
    const x = volba[p][klic];
    return x === undefined ? vychozi(v, p, klic) : !!x;
  }
  function nastav(v, p, klic, ano) {
    if (ano === vychozi(v, p, klic)) delete volba[p][klic]; else volba[p][klic] = ano ? 1 : 0;
    ulozVolbu();
  }

  // ---------- čísla komentářů ----------
  /** Kotva komentáře → pořadí v listu. */
  const poradiKotev = Object.fromEntries(CL.VERZE.map((v) => {
    const out = ['*'];
    for (const o of D.listy[v].oddily) {
      out.push('o-' + o.id);
      for (const b of o.bloky) {
        if (b.b === 'radek') { const x = b.prvky.filter((y) => y.id); if (x.length) out.push('r-' + x[0].id, ...x.map((y) => y.id)); }
        else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((y) => out.push(y.id)));
        else if (b.id) out.push(b.id);
      }
      out.push(...o.body.map((x) => x.id));
    }
    return [v, new Map(out.map((a, i) => [a, i]))];
  }));
  /** Map id komentáře → číslo podle místa v listu; stejná čísla jsou u popisků i v příloze Komentáře. */
  function cislaKomentaru(v, jenOtevrene = false) {
    const kde = (c) => { const i = poradiKotev[v].get(c.a); return i === undefined ? Infinity : i; };
    const vse = CL.stav[v].k.filter((c) => !jenOtevrene || !c.z).map((c) => [kde(c), c])
      .sort(([a, x], [b, y]) => (a === b ? x.t - y.t : a < b ? -1 : 1));
    return new Map(vse.map(([, c], i) => [c.i, i + 1]));
  }
  /** Číslo v kroužku; spojovací znak před ním brání tomu, aby zůstalo samo na dalším řádku. */
  function krouzek(n, kam) {
    if (kam) kam.append('\u2060');
    return h('span', { class: 't-cislo', role: 'img', 'aria-label': `komentář ${n}`, text: String(n) }, kam);
  }

  // ---------- části dokumentu ----------
  // c = { v, p podoba, body, protokol, cisla: Map kotva → [čísla komentářů] }
  const znacky = (c, a, kam) => { for (const n of c.cisla.get(a) || []) krouzek(n, kam); };
  function policko(c, id, text, kam) {
    const s = h('span', { class: 't-volba' }, kam);
    h('span', { class: 't-check' + (c.p !== 'prazdny' && zaskrtnuto(c.v, id) ? ' ano' : ''), role: 'img',
      'aria-label': c.p !== 'prazdny' && zaskrtnuto(c.v, id) ? 'zaškrtnuto' : 'nezaškrtnuto' }, s);
    h('span', { text }, s);
    return s;
  }
  function linky(n, popisky, kam) {
    const box = h('div', { class: 't-linky' }, kam);
    for (let i = 0; i < n; i++) h('div', { class: 't-linka', text: (popisky && popisky[i]) || '' }, box);
  }
  const stitek = (c, a, text, kam) => { const s = h('div', { class: 't-stitek', text }, kam); znacky(c, a, s); return s; };
  /** Text pole; hypotézy a testy po řádcích s označením H1, H2… */
  function textPole(b, val, kam) {
    const radky = b.druh === 'hypotezy' || b.druh === 'testy' ? Formular.rozdelHypotezy(val) : [];
    if (!radky.some((r) => r.h)) { h('div', { class: 't-text', text: val }, kam); return; }
    for (const r of radky) {
      const d = h('div', { class: 't-hyp' }, kam);
      h('b', { text: r.h }, d);
      h('span', { class: 't-text', text: r.x }, d);
    }
  }

  /** Blok vyplněného listu → { el, kratky, chybi: [{ t, a }] }; el = null, když v něm nic není.
      nazevVoleb = popisek k políčkům na řádku, který žádný nemá (BP a DP v oddílu Práce). */
  function vyplneny(c, b, nazevVoleb = '') {
    const { v } = c, chybi = [];
    if (b.b === 'pole') {
      const val = hodnota(v, b.id);
      if (!val) return { chybi: b.volitelne ? [] : [{ t: popisek(b.text), a: [b.id] }] };
      const el = h('div', { class: 't-pole' });
      stitek(c, b.id, velke(popisek(b.text)), el);
      textPole(b, val, el);
      return { el, chybi };
    }
    if (b.b === 'radek') {
      const vidi = b.prvky.filter((x) => x.id && CL.viditelny(v, x)), volby = vidi.filter((x) => x.b === 'check'), vstupy = vidi.filter((x) => x.b === 'vstup');
      const zvolene = volby.filter((x) => zaskrtnuto(v, x.id)), udaje = vstupy.filter((x) => hodnota(v, x.id));
      // „který:“ a „jiná“ jen doplňují možnost, prázdné nevadí
      const prazdne = vstupy.filter((x) => !hodnota(v, x.id) && !x.volitelne && !b.volitelne && !/^(který|jin[ýáé])/.test(x.text));
      const nazev = popisek(b.popisek), rada = 'r-' + ((b.prvky.find((x) => x.id) || {}).id || '');
      if (!nazev) {
        const el = h('div', { class: 't-udaje' });
        for (const x of udaje) { const p = h('div', { class: 't-pole' }, el); stitek(c, x.id, velke(popisek(x.text)), p); h('div', { class: 't-text', text: hodnota(v, x.id) }, p); }
        if (nazevVoleb && zvolene.length) { const p = h('div', { class: 't-pole' }, el); stitek(c, rada, nazevVoleb, p); h('div', { text: zvolene.map((x) => x.text).join(', ') }, p); }
        else for (const x of zvolene) znacky(c, x.id, policko(c, x.id, x.text, h('div', { class: 't-pole t-sam' }, el)));
        return { el: el.childNodes.length ? el : null, kratky: true, chybi: prazdne.map((x) => ({ t: popisek(x.text), a: [x.id] })) };
      }
      if (!zvolene.length && !udaje.length) return { chybi: !b.volitelne && (volby.length > 1 || prazdne.length) ? [{ t: nazev, a: [rada, ...vidi.map((x) => x.id)] }] : [] };
      const el = h('div', { class: 't-udaje' }), p = h('div', { class: 't-pole' }, el);
      const st = stitek(c, rada, nazev, p);
      for (const x of vidi) znacky(c, x.id, st);
      const box = h('div', { class: 't-hodnoty' }, p);
      if (zvolene.length) h('span', { text: zvolene.map((x) => x.text).join(', ') }, box);
      for (const x of udaje) {
        const u = h('span', {}, box);
        h('span', { class: 't-co', text: popisek(x.text) + (/=\s*$/.test(x.text) ? ' = ' : ': ') }, u);
        u.append(hodnota(v, x.id));
      }
      if (volby.length > 1 && !zvolene.length && !b.volitelne) chybi.push({ t: nazev, a: [] });
      if (prazdne.length) chybi.push({ t: `${nazev}: ${prazdne.map((x) => popisek(x.text)).join(', ')}`, a: [] });
      return { el, kratky: true, chybi };
    }
    if (b.b === 'mrizka') {
      const radky = b.radky.filter((r) => r.pole.some((p) => hodnota(v, p.id)));
      for (const r of b.radky) for (const p of r.pole) if (!hodnota(v, p.id) && !CL.nepovinny(v, p.id)) chybi.push({ t: p.text, a: [p.id] });
      if (!radky.length) return { chybi };
      const t = h('table', { class: 't-mereni' }), hr = h('tr', {}, h('thead', {}, t)), tb = h('tbody', {}, t);
      h('td', {}, hr);
      for (const sl of b.sloupce) h('th', { scope: 'col', text: sl.split(':')[0] }, hr);
      for (const r of radky) {
        const tr = h('tr', {}, tb);
        h('th', { scope: 'row', text: r.popisek }, tr);
        for (const p of r.pole) { const td = h('td', {}, tr); h('span', { text: hodnota(v, p.id) }, td); if (hodnota(v, p.id)) znacky(c, p.id, td); }
      }
      return { el: t, chybi };
    }
    if (b.b === 'dag') {
      const el = dag(c, b);
      return { el, chybi: el ? [] : [{ t: 'DAG', a: [b.id] }] };
    }
    return { chybi };                                 // vysvětlivky a texty na obrazovku do vyplněného listu nepatří
  }

  function dag(c, b) {
    const { v } = c, res = CL.stav[v].g ? Dag.parse(CL.stav[v].g) : null;
    if (!res || res.chyba || !res.graf.uzly.size) return null;
    const box = h('div', { class: 't-pole t-dag' });
    stitek(c, b.id, 'Co podle mě co ovlivňuje', box);
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'DAG: ' + res.graf.hrany.map((e) => `${e.a} ${e.op} ${e.b}`).join(', '));
    box.appendChild(svg);
    Dag.render(svg, res.graf, 500, Math.min(c.p === 'kons' ? 165 : 230, 90 + 14 * res.graf.uzly.size));
    const info = dagInfo[v];
    if (info && info.tisk) { const k = h('p', {}, box); h('b', { text: 'Kontrolovat podle DAGitty: ' }, k); h('span', { text: info.tisk }, k); }
    for (const w of (info && info.varovani) || []) { const k = h('p', { class: 't-pozor' }, box); h('b', { text: 'Pozor: ' }, k); h('span', { text: w }, k); }
    return box;
  }

  /** Blok prázdného listu: popisek a linky na psaní. */
  function naPsani(c, b) {
    const { v } = c;
    if (b.b === 'pole') { const p = h('div', { class: 't-pole' }); stitek(c, b.id, velke(b.text), p); linky(Math.max(b.n || 2, 1), b.znacky, p); return p; }
    if (b.b === 'radek') {
      const r = h('div', { class: 't-radek' + (b.popisek ? ' s-popiskem' : '') });
      if (b.popisek) h('span', { class: 't-stitek', text: bezDvojtecky(b.popisek) }, r);
      const box = h('div', { class: 't-moznosti' }, r);
      for (const x of b.prvky) {
        if (!x.id || !CL.viditelny(v, x)) continue;
        if (x.b === 'check') policko(c, x.id, x.text, box);
        else h('span', { class: [!b.popisek && 't-stitek', x.text.length < 60 && 't-nedelit'].filter(Boolean).join(' ') || null, text: b.popisek ? x.text : velke(x.text) }, h('span', { class: 't-vstup', style: { flexGrow: String(x.sirka || 1) } }, box));
      }
      return r;
    }
    if (b.b === 'mrizka') {
      const t = h('table', { class: 't-mereni na-psani' }), hr = h('tr', {}, h('thead', {}, t)), tb = h('tbody', {}, t);
      h('td', {}, hr);
      for (const sl of b.sloupce) h('th', { scope: 'col', text: sl }, hr);
      for (const r of b.radky) { const tr = h('tr', {}, tb); h('th', { scope: 'row', text: r.popisek }, tr); for (const p of r.pole) linky(p.n || 2, null, h('td', {}, tr)); }
      return t;
    }
    if (b.b === 'dag') { const p = h('div', { class: 't-pole' }); stitek(c, b.id, 'Co podle mě co ovlivňuje', p); h('div', { class: 't-ramec' }, p); return p; }
    if (b.b === 'legenda') {
      const l = h('div', { class: 't-legenda' });
      for (const r of b.radky) { const p = h('p', {}, l); for (const [t, tucne] of r) h(tucne ? 'b' : 'span', { text: t }, p); }
      return l;
    }
    return b.b === 'podnadpis' ? h('h3', { text: b.t }) : null;
  }

  function nevyplneno(c, chybi, kam) {
    if (!chybi.length) return;
    const p = h('p', { class: 't-nevyplneno', text: 'Nevyplněno: ' }, kam);
    chybi.forEach((x, i) => { h('span', { text: x.t }, p); for (const a of x.a) znacky(c, a, p); p.append(i < chybi.length - 1 ? '; ' : '.'); });
  }
  function body(c, seznam, kam) {
    const ul = h('ul', { class: 't-body-seznam' }, kam);
    for (const x of seznam) {
      const s = policko(c, x.id, x.t, h('li', {}, ul)).lastChild;
      if (c.p !== 'prazdny' && CL.stav[c.v].f.has(x.id)) { s.append(' '); h('b', { class: 't-probrat', text: 'probrat' }, s); }
      znacky(c, x.id, s);
    }
  }

  /** Oddíl jako tabulka: záhlaví s nadpisem se opakuje na každé stránce, kam oddíl pokračuje. */
  function oddil(c, nadpis, kotva, kam) {
    const t = h('table', { class: 't-oddil', role: 'presentation' });
    znacky(c, kotva, h('h2', { text: nadpis }, h('td', {}, h('tr', {}, h('thead', {}, t)))));
    const tb = h('tbody', {}, t);
    return { pridej: (el, volne) => { h('td', {}, h('tr', { class: volne ? 'volny' : null }, tb)).appendChild(el); if (!t.parentNode) kam.appendChild(t); return el; } };
  }
  /** Bloky oddílu pod sebe; krátké údaje jdou vedle sebe, dokud se vejdou na řádek. Vrátí, co chybí. */
  function bloky(c, o, s, vynech) {
    const chybi = [];
    let udaje = null, podnadpis = null;
    for (const b of o.bloky) {
      if (!CL.viditelny(c.v, b) || (b.id && vynech.includes(b.id))) continue;
      if (c.p === 'prazdny') { const el = naPsani(c, b); if (el) s.pridej(el); continue; }
      if (b.b === 'podnadpis') { podnadpis = b.t; continue; }
      const r = vyplneny(c, b);
      chybi.push(...r.chybi);
      if (!r.el) continue;
      if (podnadpis) { s.pridej(h('h3', { text: podnadpis })); podnadpis = null; udaje = null; }
      if (r.kratky && udaje && udaje.textContent.length + r.el.textContent.length < 130) { udaje.append(...r.el.childNodes); continue; }
      s.pridej(r.el, r.el.textContent.length > 1100);
      udaje = r.kratky ? r.el : null;
    }
    return chybi;
  }

  // ---------- celý list ----------
  function hlava(c, kam) {
    const { v } = c, prace = D.listy[v].oddily.find((o) => o.id === 'prace'), hl = h('header', { class: 't-hlava' }, kam);
    const nahore = h('div', { class: 't-nahore' }, hl);
    if (c.p !== 'prazdny') h('span', { text: c.p === 'kons' ? 'Podklad na konzultaci' : D.nazev }, nahore);
    h('span', { text: D.listy[v].nazev }, nahore);
    h('span', { text: `vytištěno ${CL.datum(CL.tedMin())}` }, nahore);
    const nazev = c.p === 'prazdny' ? '' : hodnota(v, NAZEV_PRACE);
    const h1 = h('h1', { text: nazev || D.nazev }, hl);
    znacky(c, '*', h1);
    znacky(c, NAZEV_PRACE, h1);
    if (!prace) return;
    if (c.p === 'prazdny') { for (const b of prace.bloky) { const el = naPsani(c, b); if (el) hl.appendChild(el); } return; }
    znacky(c, 'o-prace', h1);
    const udaje = h('div', { class: 't-udaje' }, hl), chybi = [];
    for (const b of prace.bloky) {
      if (!CL.viditelny(v, b)) continue;
      if (b.prvky && b.prvky.some((x) => x.id === NAZEV_PRACE)) { if (!nazev) chybi.push({ t: 'pracovní název', a: [] }); continue; }
      const r = vyplneny(c, b, prace.nadpis);
      chybi.push(...r.chybi);
      if (r.el) udaje.append(...(r.kratky ? r.el.childNodes : [r.el]));
    }
    if (c.p !== 'kons') nevyplneno(c, chybi, hl);
    if (zapnuto(v, c.p, 'odkaz')) h('a', { class: 't-odkaz', href: adresaListu(v), target: '_blank', rel: 'noopener', text: 'Otevřít tento list na webu' }, h('p', {}, hl));
  }

  function vykresli(v) {
    const list = document.querySelector(`#tisk .verze[data-verze="${v}"] .tisk-list`), p = podoba(v), jeKons = p === 'kons';
    const c = { v, p, protokol: zapnuto(v, p, 'protokol'), body: zapnuto(v, p, 'body'), cisla: new Map() };
    if (p !== 'prazdny' && zapnuto(v, p, 'komentare') && sekceKomentaru(v)) {
      const cisla = cislaKomentaru(v, jeKons);
      for (const k of [...CL.stav[v].k].sort((a, b) => cisla.get(a.i) - cisla.get(b.i))) if (cisla.has(k.i)) c.cisla.set(k.a, [...(c.cisla.get(k.a) || []), cisla.get(k.i)]);
    }
    list.innerHTML = '';
    list.dataset.podoba = p;
    hlava(c, list);
    const oddily = oddilyTisku(v);
    if (jeKons) kProbrani(c, oddily, list);
    oddily.forEach((o, i) => {
      if (jeKons && !naKonzultaci(v, o)) return;
      const s = oddil(c, `${i + 1} · ${o.nadpis}`, 'o-' + o.id, list);
      if (c.protokol) {
        const chybi = bloky(c, o, s, jeKons ? [NEJISTY] : []);
        if (chybi.length) { const box = h('div'); nevyplneno(c, chybi, box); s.pridej(box); }
      }
      const seznam = c.body && !jeKons ? o.body.filter((x) => CL.viditelny(v, x)) : [];
      if (seznam.length) { const box = s.pridej(h('div', { class: 't-body' })); h('h3', { text: o.bodyNadpis }, box); body(c, seznam, box); }
    });
  }
  const oddilyTisku = (v) => D.listy[v].oddily.filter((o) => o.id !== 'prace' && CL.viditelny(v, o));
  const naKonzultaci = (v, o) => KONZULTACE[v].includes(o.id) || !!o.kdyz;
  /** Na konzultaci nahoře: pole Kde si nejsem jistý/á a body označené vlajkou. */
  function kProbrani(c, oddily, list) {
    const s = oddil(c, 'K probrání', '', list), b = oddily.flatMap((o) => o.bloky).find((x) => x.id === NEJISTY);
    const r = c.protokol && b ? vyplneny(c, b) : {};
    if (r.el) s.pridej(r.el);
    const probrat = c.body ? oddily.flatMap((o) => o.body).filter((x) => CL.stav[c.v].f.has(x.id)) : [];
    if (!probrat.length) return;
    const box = s.pridej(h('div', { class: 't-pole' })), ul = h('ul', { class: 't-probrat-seznam' });
    h('div', { class: 't-stitek', text: 'Body s vlajkou' }, box);
    box.appendChild(ul);
    for (const x of probrat) znacky(c, x.id, h('li', { text: x.t }, ul));
  }

  // ---------- přílohy ----------
  let sekce = { v: '', casti: [] };                   // poslední složené přílohy: [{ klic, nazev, el }]
  /** Zavolá všechny nástroje; vadná data jednoho z nich nezastaví tisk. */
  function slozPrilohy(v) {
    const casti = [];
    for (const { fn, nazev } of prilohyFn) {
      let el = null;
      try { el = fn(v); } catch (e) { console.warn('Přílohu se nepodařilo složit:', nazev || '', e); }
      if (!el) continue;
      const n = nazev || (el.querySelector('h2') || {}).textContent || 'Příloha';
      el.querySelectorAll('table').forEach(sirkySloupcu);
      casti.push({ klic: n === 'Komentáře' ? 'komentare' : 'x:' + n.replace(/\s*\(.*/, ''), nazev: n, el });
    }
    casti.sort((a, b) => (b.klic === 'komentare') - (a.klic === 'komentare'));
    sekce = { v, casti };
    return casti;
  }
  const sekceKomentaru = (v) => sekce.v === v && sekce.casti.find((x) => x.klic === 'komentare');

  /** Sloupce tabulky podle obsahu: každý aspoň na nejdelší slovo, zbytek místa podle délky textu. Tabulky s vlastními šířkami se nemění. */
  function sirkySloupcu(t) {
    if (t.className || t.querySelector('th[class], col')) return;
    const n = Math.max(0, ...[...t.rows].map((r) => r.cells.length));
    if (n < 2) return;
    const texty = Array.from({ length: n }, (_, i) => [...t.rows].map((r) => (r.cells[i] ? r.cells[i].textContent : '')));
    const slovo = texty.map((x) => Math.min(18, Math.max(3, ...x.join(' ').split(/[ \t\n]+/).map((s) => s.length))) + 3.5);
    const navic = texty.map((x, i) => Math.max(0, Math.min(60, Math.max(...x.map((s) => s.length))) - slovo[i]));
    const zbyva = Math.max(0, 112 - slovo.reduce((a, b) => a + b, 0)), celkem = navic.reduce((a, b) => a + b, 0) || 1;
    const sirky = slovo.map((s, i) => s + (zbyva * navic[i]) / celkem), soucet = sirky.reduce((a, b) => a + b, 0);
    const cg = h('colgroup');
    for (const s of sirky) h('col', { style: { width: `${((100 * s) / soucet).toFixed(1)}%` } }, cg);
    t.prepend(cg);
  }

  /** Komentáře v pořadí listu a s čísly; na konzultaci jen otevřené. */
  function ocislujKomentare(v, el, jenOtevrene) {
    const k = CL.stav[v].k, karty = [...el.querySelectorAll('.komentar-tisk')], cisla = cislaKomentaru(v, jenOtevrene);
    if (karty.length !== k.length) return;
    const poradi = karty.map((x, i) => [cisla.get(x.dataset.id || k[i].i), x]).sort((a, b) => (a[0] || 0) - (b[0] || 0));
    for (const [n, x] of poradi) {
      if (!n) { x.remove(); continue; }
      if (!x.querySelector('.t-cislo')) x.prepend(krouzek(n));
      el.appendChild(x);
    }
  }

  function prilohaDag(v) {
    const kod = Dag.proDagitty(CL.stav[v].g);
    if (!kod || !kod.trim() || Dag.parse(kod).chyba) return null;
    const s = h('section', { class: 't-kod' });
    h('h2', { text: 'Kód DAGu pro dagitty.net' }, s);
    const radky = kod.trim().split('\n').map((x) => x.trim()).filter(Boolean);
    h('pre', { text: kod.includes('//') ? radky.join('\n') : radky.join('; ').replace(/\{; /g, '{ ').replace(/; \}/g, ' }') }, s);
    return s;
  }

  const boxPriloh = (v) => document.querySelector(`#tisk .verze[data-verze="${v}"] .prilohy`);
  function vlozPrilohy(v, prvky) {
    const box = boxPriloh(v);
    box.innerHTML = '';
    box.hidden = !prvky.length;
    if (!prvky.length) return;
    let nadpis = null;                                // komentáře patří hned za list, teprve za nimi jsou přílohy
    for (const el of prvky) {
      if (el.querySelector('.komentar-tisk')) el.classList.add('komentare-tisk'); else nadpis = nadpis || h('h1', { text: 'Přílohy' }, box);
      box.appendChild(el);
    }
  }
  /** Všechny přílohy bez ohledu na volby tisku; bere si je odsud i soubor pro Word (word.js). */
  function obnovPrilohy(v) { vlozPrilohy(v, slozPrilohy(v).map((x) => x.el)); }
  function prilohyDoTisku(v) {
    const p = podoba(v);
    if (p === 'prazdny') { vlozPrilohy(v, []); return; }
    const vybrane = sekce.casti.filter((x) => zapnuto(v, p, x.klic)).map((x) => x.el);
    const kom = sekceKomentaru(v);
    if (kom && vybrane.includes(kom.el)) { ocislujKomentare(v, kom.el, p === 'kons'); if (!kom.el.querySelector('.komentar-tisk')) vybrane.shift(); }
    const d = zapnuto(v, p, 'dag') && prilohaDag(v);
    if (d) vybrane.splice(kom && vybrane[0] === kom.el ? 1 : 0, 0, d);
    vlozPrilohy(v, vybrane);
  }

  function obnov(v) {
    slozPrilohy(v);
    vykresli(v);
    prilohyDoTisku(v);
    if (vNahledu()) panel(v);
  }

  // ---------- odkaz na list v PDF ----------
  /** Celá adresa listu. Dotaz ?z=pdf ji odliší od otevřené stránky, jinak z ní Chromium udělá odkaz uvnitř PDF a zahodí ji. */
  function adresaListu(v) {
    // adresní řádek může nést i jiné listy, do PDF jde jen tenhle; bez komprese, když zkrácený kód zrovna není
    const kod = CL.kodListu(v) || '0' + btoa(Array.from(new TextEncoder().encode(JSON.stringify(CL.doObjektu(v))), (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${location.href.split(/[?#]/)[0]}?z=${location.search === '?z=pdf' ? 'pdf2' : 'pdf'}#${kod}`;
  }

  // ---------- okraje stránek a název souboru: jen na dobu tisku ----------
  const zkrat = (t, max) => { const s = t.replace(/\s+/g, ' ').trim(); if (s.length <= max) return s; const i = s.lastIndexOf(' ', max); return s.slice(0, i > max / 2 ? i : max).replace(/[\s,;:.–-]+$/, '') + '…'; };
  /** Text do CSS: uvozovky, zpětná lomítka a řídicí znaky se zapíší kódem, aby hodnota nemohla řetězec ukončit. */
  const doCss = (t) => '"' + t.replace(/[\u0000-\u001f\u007f"\\<>]/g, (z) => `\\${(z.charCodeAt(0) || 32).toString(16)} `) + '"';
  function okrajeStranek(v) {
    const p = podoba(v), prazdny = p === 'prazdny', druh = CL.NAZEV[v].toLowerCase();
    const kdo = prazdny ? `${D.nazev}, ${druh}` : [zkrat(hodnota(v, JMENO), 40), zkrat(hodnota(v, NAZEV_PRACE), 70)].filter(Boolean).join(' · ') || `${D.nazev}, ${druh}`;
    const o = [`${D.nazev}, verze listu ${D.verze}`, D.autor && `autor ${D.autor}`].filter(Boolean).join(', ');
    const pismo = 'font: 8pt Arial, "Liberation Sans", Helvetica, sans-serif; color: #4D586D; vertical-align: top; padding-top: 4mm;';
    h('style', { id: 'tisk-stranky', text: `@page { size: A4 portrait; margin: 14mm 16mm 17mm; @bottom-left { content: ${doCss(kdo)}; ${pismo} white-space: nowrap; }
      @bottom-right { content: "strana " counter(page) " z " counter(pages); ${pismo} white-space: nowrap; } }
      @page :first { @bottom-left { content: ${doCss(o)}; } }` }, document.head);
  }
  let puvodniTitulek = null;
  function nazevProSoubor(v) {
    const p = podoba(v), d = new Date(), dnes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const jmeno = zkrat(hodnota(v, JMENO), 50).replace(/[\u0000-\u001f\\/:*?"<>|…]+/g, ' ').trim(), druh = CL.NAZEV[v].toLowerCase();
    if (p === 'prazdny') return `Metodologický checklist, ${druh}, prázdný`;
    return [p === 'kons' ? 'Podklad na konzultaci' : 'Metodologický checklist', jmeno, druh, dnes].filter(Boolean).join(', ');
  }
  /** Některé nástroje tisknou jen své okno (třídy html.tisk-…): do jejich tisku se nezasahuje. */
  const jinyTisk = () => /(^|\s)tisk-/.test(document.documentElement.className);
  function predTiskem(v) {
    poTisku();
    if (jinyTisk()) return;
    obnov(v);
    okrajeStranek(v);
    puvodniTitulek = document.title;
    document.title = nazevProSoubor(v);
  }
  function poTisku() {
    const s = document.getElementById('tisk-stranky');
    if (s) s.remove();
    if (puvodniTitulek !== null) document.title = puvodniTitulek;
    puvodniTitulek = null;
  }

  // ---------- náhled ----------
  let misto = 0, odkud = null;                        // posun stránky a prvek s fokusem před otevřením náhledu
  const okno = {};                                    // části panelu: nadpis, odhad, volby, tlacitka, popis, polozky

  function sestav() {
    const root = document.getElementById('tisk');
    for (const v of CL.VERZE) {
      const wrap = h('div', { class: 'verze', 'data-verze': v }, root);
      h('div', { class: 'tisk-list' }, wrap);
      h('div', { class: 'prilohy', hidden: true }, wrap);
    }
    const lista = document.getElementById('nahled-lista'), zpet = document.getElementById('nahled-zpet');
    lista.setAttribute('role', 'region');
    lista.setAttribute('aria-labelledby', 'nahled-nadpis');
    okno.nadpis = h('h2', { id: 'nahled-nadpis', tabindex: '-1', text: 'Tisk a PDF' });
    lista.prepend(okno.nadpis);
    zpet.innerHTML = '';
    zpet.classList.add('s-ikonou');
    zpet.appendChild(CL.ikona('sipkaVlevo'));
    h('span', { text: 'Zpět' }, zpet).appendChild(h('span', { class: 'nahled-zpet-kam', text: ' k vyplňování' }));
    okno.volby = h('details', { class: 'nahled-volby' }, lista);
    okno.odhad = h('span', { class: 'nahled-odhad', role: 'status' });
    const s = h('summary', {}, okno.volby);
    h('b', { text: 'Co vytisknout' }, s);
    s.appendChild(okno.odhad);
    const telo = h('div', { class: 'nahled-telo' }, okno.volby), skupina = h('div', { class: 'nahled-podoby', role: 'group', 'aria-label': 'Podoba tisku' }, telo);
    okno.tlacitka = {};
    for (const [p, t] of [['vse', 'Vše'], ['kons', 'Na konzultaci'], ['prazdny', 'Prázdný list k vyplnění rukou']]) {
      const b = okno.tlacitka[p] = h('button', { type: 'button', text: t }, skupina);
      b.addEventListener('click', () => {
        volba.p = p;
        volba[p] = {};
        ulozVolbu();
        obnov(CL.aktivni);
        window.scrollTo(0, 0);
      });
    }
    okno.popis = h('p', { class: 'poznamka' }, telo);
    okno.polozky = h('div', {}, telo);
    const rozevri = () => { okno.volby.open = siroky.matches; s.tabIndex = siroky.matches ? -1 : 0; if (vNahledu()) meritko(); };
    rozevri();
    siroky.addEventListener('change', rozevri);
    s.addEventListener('click', (e) => { if (siroky.matches) e.preventDefault(); });      // v širokém okně je panel otevřený pořád
  }

  /** Co jde v dané podobě zaškrtnout: [nadpis skupiny, [[klíč, text, poznámka]]]; nabízí se jen to, co v listu je. */
  function nabidka(v, p) {
    if (p === 'prazdny') return [['', [['body', 'Body Co si rozmyslet']]]];
    const kons = p === 'kons', k = CL.stav[v].k, komentaru = kons ? k.filter((c) => !c.z).length : k.length, probrat = CL.stav[v].f.size;
    return [['', [
      ['protokol', kons ? 'Hlavní části protokolu' : 'Protokol'],
      (!kons || probrat) && ['body', kons ? `Body s vlajkou (${probrat})` : 'Body Co si rozmyslet'],
      sekceKomentaru(v) && komentaru && ['komentare', `${kons ? 'Otevřené komentáře' : 'Komentáře'} (${komentaru})`],
      ['odkaz', 'Odkaz na tento list', 'Kdo ho otevře, uvidí celý list, i to, co tady není zaškrtnuté (komentáře, deník a další přílohy).'],
    ].filter(Boolean)],
    ['Přílohy', [...sekce.casti.filter((x) => x.klic !== 'komentare').map((x) => [x.klic, x.nazev]), prilohaDag(v) && ['dag', 'Kód DAGu']].filter(Boolean)]];
  }
  /** Panel: podoba tisku, zaškrtávátka a odhad počtu stran. */
  function panel(v) {
    const p = podoba(v), prazdnyList = CL.jePrazdny(v), skupiny = nabidka(v, p);
    const upraveno = p === 'vse' && skupiny.some(([, polozky]) => polozky.some(([klic]) => !zapnuto(v, p, klic)));
    for (const [q, b] of Object.entries(okno.tlacitka)) {
      b.setAttribute('aria-pressed', String(q === p && !(q === 'vse' && upraveno)));
      b.disabled = prazdnyList && q !== 'prazdny';
    }
    okno.popis.textContent = prazdnyList ? 'List je zatím prázdný, vytisknou se linky na psaní.' : p === 'prazdny' ? 'Místo textů budou linky na psaní.' : p === 'vse' ? '' :
      `Vytisknou se oddíly: ${oddilyTisku(v).filter((o) => naKonzultaci(v, o)).map((o) => o.nadpis).join(', ')}. K tomu pole „Kde si nejsem jistý/á“, body s vlajkou a otevřené komentáře.`;
    okno.popis.hidden = !okno.popis.textContent;
    const fokus = document.activeElement && document.activeElement.dataset.klic;
    okno.polozky.innerHTML = '';
    for (const [nadpis, polozky] of skupiny) {
      if (!polozky.length) continue;
      const f = h('fieldset', {}, okno.polozky);
      h('legend', { class: nadpis ? null : 'sr', text: nadpis || 'Části listu' }, f);
      for (const [klic, text, pozn] of polozky) {
        const l = h('label', {}, f), i = h('input', { type: 'checkbox', 'data-klic': klic }, l), t = h('span', { text }, l);
        if (pozn) h('small', { text: pozn }, t);
        i.checked = zapnuto(v, p, klic);
        i.addEventListener('change', () => { nastav(v, p, klic, i.checked); obnov(v); });
      }
    }
    if (fokus) { const f = [...okno.polozky.querySelectorAll('input')].find((i) => i.dataset.klic === fokus); if (f) f.focus({ preventScroll: true }); }
    okno.odhad.innerHTML = '';
    // název podoby je v širokém panelu vidět na tlačítku, na užší obrazovce jsou volby zavřené
    h('span', { class: upraveno ? null : 'nahled-ktera', text: `${upraveno ? 'vlastní výběr' : okno.tlacitka[p].textContent.replace(/ k .*/, '').toLowerCase()}, ` }, okno.odhad);
    okno.odhad.append(`asi ${CL.tvar(pocetStran(v), 'strana', 'strany', 'stran')}`);
  }

  /** Odhad počtu stran: projde části, které se nedělí, a počítá, kdy se další nevejde na stránku. Místa, kde podle odhadu
      začíná nová stránka, označí v náhledu čarou. */
  function pocetStran(v) {
    const wrap = document.querySelector(`#tisk .verze[data-verze="${v}"]`), z = Number(document.documentElement.style.getPropertyValue('--z')) || 1;
    const MM = (96 / 25.4) * z, vyska = 266 * MM;
    let stran = 1, zacatek = null, odsazeni = 0, predtim = false;
    for (const box of wrap.children) {
      if (box.hidden) continue;
      // jednotky, které se nedělí: záhlaví, řádky oddílů, příloha s obrázkem celá, jinak její odstavce a řádky tabulek
      const casti = [...box.querySelectorAll('header, .t-oddil > tbody > tr, h1, section:has(svg), section:not(:has(svg)) > :not(table), section:not(:has(svg)) > table tr')]
        .filter((el) => el.offsetHeight && !(el.tagName === 'H1' && el.closest('header')));
      for (const el of casti) {
        const r = el.getBoundingClientRect(), t = el.closest('.t-oddil'), hlava = t ? t.tHead.getBoundingClientRect().height : 0;
        const naSirku = !!el.closest('.st-tisk'), zlom = naSirku !== predtim;       // tabulka studií jde na vlastní stránky na šířku
        predtim = naSirku;
        const vrch = r.top + odsazeni, spodek = r.bottom + odsazeni;
        if (zacatek === null) zacatek = vrch;
        if (!zlom && spodek - zacatek <= vyska * (naSirku ? 0.9 : 1)) continue;
        stran++;
        // nadpis jde na novou stránku s tím, co je pod ním
        const nadpis = el.previousElementSibling && /^H[12]$/.test(el.previousElementSibling.tagName) ? el.previousElementSibling : null;
        zacatek = nadpis ? nadpis.getBoundingClientRect().top + odsazeni : vrch - hlava;
        const kam = nadpis || (t && !el.previousElementSibling ? t.tHead.rows[0].cells[0] : el.tagName === 'TR' ? el.cells[0] : el);
        kam.classList.add('nova-strana');
        kam.dataset.strana = stran;
        while (spodek - zacatek > vyska) { stran++; zacatek += vyska; }
      }
      // přílohy začínají hned za protokolem, v náhledu je ale mezi nimi okraj obou listů
      const dalsi = box.nextElementSibling;
      if (dalsi && !dalsi.hidden && casti.length) odsazeni -= dalsi.getBoundingClientRect().top - casti[casti.length - 1].getBoundingClientRect().bottom + (14 - 6) * MM;
    }
    return stran;
  }

  function nahled(ano) {
    if (ano === vNahledu()) return;
    const v = CL.aktivni;
    if (ano) { misto = window.scrollY; odkud = document.activeElement; }
    document.documentElement.classList.toggle('nahled', ano);
    document.getElementById('nahled-lista').hidden = !ano;
    if (ano) {
      if (volba.p === 'prazdny') volba.p = 'vse';
      meritko();
      obnov(v);
      window.scrollTo(0, 0);
      okno.nadpis.focus({ preventScroll: true });
      return;
    }
    window.scrollTo(0, misto);
    CL.emit('nahled', false);
    // zpátky na tlačítko, které náhled otevřelo; na telefonu je v zavřeném rejstříku, proto lišta s oddíly
    const cil = [odkud, document.getElementById('pas-oddily'), document.getElementById('formular')]
      .find((el) => el && el !== document.body && el.isConnected && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden');
    if (cil) cil.focus({ preventScroll: true });
  }
  /** Stránka A4 se zmenší na šířku, která zbývá vedle panelu. */
  function meritko() {
    const panelSirka = siroky.matches ? document.getElementById('nahled-lista').offsetWidth + 48 : 16;
    document.documentElement.style.setProperty('--z', String(Math.min(1, (document.documentElement.clientWidth - panelSirka) / 794)));
  }

  CL.modul({
    init() {
      nactiVolbu();
      sestav();
      window.addEventListener('resize', () => { if (vNahledu()) meritko(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && vNahledu() && !document.querySelector('dialog[open]')) { e.preventDefault(); nahled(false); } });
      const znovu = (v) => { if (vNahledu() && v === CL.aktivni) obnov(v); };
      CL.on('verze', (v) => {
        document.querySelectorAll('#tisk .verze').forEach((w) => w.classList.toggle('aktivni', w.dataset.verze === v));
        znovu(v);
      });
      CL.on('nacteno', znovu);
      CL.on('zmena', znovu);
      CL.on('dag-analyza', (v, info) => { dagInfo[v] = info; znovu(v); });
      CL.on('tisk-pred', predTiskem);
      CL.on('tisk-po', poTisku);
    },
  });

  return { priloha: (fn, nazev) => prilohyFn.push({ fn, nazev }), obnovPrilohy, nahled, cislaKomentaru };
})();
