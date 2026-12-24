/* Webový formulář protokolu výzkumu: oddíly z list_data.js (obsah_protokolu.py) v pořadí, jak výzkum probíhá.
   Oddíl = karta s číslem, nadpisem, vysvětlením (režim s průvodcem), bloky (pole, řádky s možnostmi a vstupy, měření, DAG,
   vysvětlivky) a body „Co si rozmyslet“. Oddíl, blok, možnost i bod mohou mít podmínku (CL.viditelny): ukážou se jen
   u designu, ke kterému patří. Vyplněné se neschovává.
   Každý vyplnitelný prvek je „kotva“ pro komentáře, zvýraznění změn a tlačítka nástrojů. Pole s druh="hypotezy" a
   druh="testy" se píšou po řádcích H1, H2…; ve stavu je to dál jeden text („H1: …\nH2: …“). */
'use strict';
window.Formular = (function () {
  const { D, h } = CL;
  const mapa = () => Object.fromEntries(CL.VERZE.map((v) => [v, new Map()]));
  const kotvy = mapa();        // id → obal prvku (komentáře, zvýraznění)
  const ovladace = mapa();     // id → textarea / input / checkbox / karta DAGu / řádkové pole
  const popisy = mapa();       // id → krátký popis prvku pro komentáře
  const oddily = Object.fromEntries(CL.VERZE.map((v) => [v, []]));      // { o, el, cislo, postup, bodyPocet }
  const podminene = Object.fromEntries(CL.VERZE.map((v) => [v, []]));   // { el, x }
  const VALIDACE = 'v4rrd';    // design „validace nástroje“ v kvantitativní verzi
  const klid = window.matchMedia('(prefers-reduced-motion: reduce)');

  function kotva(v, id, el, popis) {
    el.classList.add('kotva');
    el.dataset.kotva = id;
    kotvy[v].set(id, el);
    popisy[v].set(id, velke(popis || ''));
  }
  const podminka = (v, x, el) => { if (x.kdyz || x.krom) podminene[v].push({ el, x }); };
  const bezDvojtecky = (t) => (t || '').replace(/[:\s]+$/, '');
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  function sestav() {
    const root = document.getElementById('formular');
    for (const v of CL.VERZE) {
      const wrap = h('div', { class: 'verze', 'data-verze': v }, root);
      for (const o of D.listy[v].oddily) oddil(wrap, o, v);
    }
  }

  function oddil(wrap, o, v) {
    const s = h('section', { class: 'cast' + (o.po ? ' po-sberu' : ''), 'data-oddil': o.id, id: `oddil-${v}-${o.id}`,
      'aria-labelledby': `nadpis-${v}-${o.id}` }, wrap);
    const hl = h('div', { class: 'cast-hlava' }, s);
    const cislo = h('span', { class: 'cast-cislo', 'aria-hidden': 'true' }, hl);
    const n = h('h2', { id: `nadpis-${v}-${o.id}`, tabindex: '-1' }, hl);
    h('span', { text: o.nadpis }, n);
    if (o.po) h('span', { class: 'stitek-po', text: 'vyplňuje se během sběru a po něm' }, hl);
    if (o.pruvodce) h('p', { class: 'cast-uvod', text: o.pruvodce }, s);
    if (o.kdyz) h('p', { class: 'cast-mimo', hidden: true, text: 'Tento oddíl patří k designu nebo typu práce, který v listu není označený. Zůstává tu, protože je v něm něco vyplněné.' }, s);
    if (o.id === 'prace') h('div', { class: 'prevzit' }, s);
    kotva(v, `o-${o.id}`, hl, `Oddíl ${o.nadpis}`);
    for (const b of o.bloky) blok(s, b, v);
    const zaznam = { o, el: s, cislo };
    if (o.body.length) body(s, o, v, zaznam);
    oddily[v].push(zaznam);
    if (o.kdyz || o.krom) podminene[v].push({ el: s, x: o });
  }

  function blok(s, b, v) {
    let el = null;
    if (b.b === 'pole') { el = poleBlok(b, v); s.appendChild(el); }
    else if (b.b === 'radek') el = radek(s, b, v);
    else if (b.b === 'mrizka') el = mrizka(s, b, v);
    else if (b.b === 'dag') { el = dagKarta(b, v); s.appendChild(el); }
    else if (b.b === 'legenda') el = legenda(s, b);
    else if (b.b === 'text') el = h('p', { class: 'cast-text', text: b.t }, s);
    else if (b.b === 'podnadpis') el = h('h3', { class: 'podnadpis', text: b.t }, s);
    else if (b.b === 'diagram') el = h('div', { class: 'diagram-misto', 'data-diagram': b.co }, s);   // vyplní nástroj (tok.js)
    if (el) podminka(v, b, el);
    return el;
  }

  // ---------- příklad u pole ----------
  /** Tlačítko „Příklad“: ukáže, co je v tomhle poli v ukázce vyplněného listu. prikladValidace platí, když je označený design validace nástroje. */
  function priklad(kam, zaClen, b, v, popis) {
    if (!b.priklad) return;
    const t = h('button', { type: 'button', class: 'priklad-tl', 'aria-expanded': 'false', 'aria-label': `Příklad: ${popis}`, text: 'Příklad' }, kam);
    let box = null;
    t.addEventListener('click', (e) => {
      e.preventDefault();
      if (!box) {
        box = h('div', { class: 'priklad', hidden: true });
        h('p', { class: 'priklad-nadpis' }, box);
        h('p', { class: 'priklad-text' }, box);
        zaClen.insertAdjacentElement('afterend', box);
      }
      const validace = b.prikladValidace && CL.stav[v].c.has(VALIDACE);
      box.firstChild.textContent = validace ? 'Příklad z vymyšlené validační studie' : b.prikladNadpis || 'Z ukázky vyplněného listu';
      box.lastChild.textContent = validace ? b.prikladValidace : b.priklad;
      box.hidden = !box.hidden;
      t.setAttribute('aria-expanded', String(!box.hidden));
    });
  }

  // ---------- pole, řádky, měření ----------
  function textarea(b, v, attrs = {}) {
    const ta = h('textarea', { id: `w${v}-${b.id}`, rows: Math.max(1, Math.min(b.n || 2, 5)), spellcheck: 'true',
      placeholder: b.znacky ? b.znacky.join('\n') : null, ...attrs });
    ta.addEventListener('input', () => { roztahni(ta); CL.nastavText(v, b.id, ta.value); });
    ovladace[v].set(b.id, ta);
    return ta;
  }

  function stitek(obal, b, v, forId) {
    const hl = h('div', { class: 'pole-hlava' }, obal);
    const lab = h(forId ? 'label' : 'div', { for: forId, class: 'stitek', id: `s${v}-${b.id}` }, hl);
    lab.textContent = velke(b.text);
    const akce = h('div', { class: 'pole-akce' }, hl);
    if (b.napoveda) h('p', { class: 'napoveda', id: `n${v}-${b.id}`, text: b.napoveda }, obal);
    return akce;
  }

  function poleBlok(b, v) {
    const blokEl = h('div', { class: 'pole-blok' });
    const obal = h('div', { class: 'pole' + (b.po ? ' pole-po' : '') }, blokEl);
    const poRadcich = b.druh === 'hypotezy' || b.druh === 'testy';
    const akce = stitek(obal, b, v, poRadcich ? null : `w${v}-${b.id}`);
    const pole = poRadcich ? radkove(b, v) : textarea(b, v, b.napoveda ? { 'aria-describedby': `n${v}-${b.id}` } : {});
    obal.appendChild(pole);
    priklad(akce, obal, b, v, b.text);
    kotva(v, b.id, obal, b.text);
    return blokEl;
  }

  /** Řádek: skupina možností (zaškrtávátka) a krátká pole. vyber = 'jeden': nová volba zruší předchozí. */
  function radek(s, b, v) {
    const volby = b.prvky.filter((x) => x.b === 'check');
    const vstupy = b.prvky.filter((x) => x.b === 'vstup');
    const r = h('div', { class: 'radek' + (vstupy.length ? ' ma-vstupy' : ''), role: b.popisek ? 'group' : null }, s);
    const klic = `r-${b.prvky.find((x) => x.id).id}`;
    if (b.popisek) {
      const hl = h('div', { class: 'pole-hlava' }, r);
      const st = h('div', { class: 'stitek', id: `s${v}-${klic}` }, hl);
      st.textContent = bezDvojtecky(b.popisek);
      if (b.vyber === 'jeden') h('span', { class: 'sr', text: ' (jedna možnost)' }, st);
      h('div', { class: 'pole-akce' }, hl);
      r.setAttribute('aria-labelledby', `s${v}-${klic}`);
      kotva(v, klic, r, bezDvojtecky(b.popisek));
    }
    if (b.napoveda) {
      h('p', { class: 'napoveda', id: `n${v}-${klic}`, text: b.napoveda }, r);
      if (b.popisek) r.setAttribute('aria-describedby', `n${v}-${klic}`);
    }
    if (volby.length) {
      const box = h('div', { class: 'volby' }, r);
      for (const x of volby) volba(box, x, b, v, volby);
    }
    if (vstupy.length) {
      const box = h('div', { class: 'vstupy' }, r);
      for (const x of vstupy) vstup(box, x, b, v);
      if (b.prvky[0].b === 'vstup' && volby.length) r.classList.add('vstupy-prvni');
    }
    return r;
  }

  function volba(box, x, b, v, volby) {
    const lab = h('label', { class: 'volba' }, box);
    const c = h('input', { type: 'checkbox', id: `w${v}-${x.id}` }, lab);
    h('span', { text: x.text }, lab);
    if (x.napoveda) h('span', { class: 'volba-napoveda', text: x.napoveda }, lab);
    c.addEventListener('change', () => {
      if (c.checked && b.vyber === 'jeden') for (const y of volby) if (y.id !== x.id) CL.nastavCheck(v, y.id, false);
      CL.nastavCheck(v, x.id, c.checked);
    });
    ovladace[v].set(x.id, c);
    kotva(v, x.id, lab, (b.popisek ? bezDvojtecky(b.popisek) + ': ' : '') + x.text);
    podminka(v, x, lab);
  }

  function vstup(box, x, b, v) {
    const obal = h('div', { class: 'vstup', style: { flex: `${x.sirka || 1} 1 ${Math.min(420, Math.round((x.sirka || 1) * 140))}px` } }, box);
    const hl = h('div', { class: 'pole-hlava' }, obal);
    h('label', { for: `w${v}-${x.id}`, class: 'stitek', text: velke(x.text.replace(/\s*=\s*$/, '')) }, hl);
    const akce = h('div', { class: 'pole-akce' }, hl);
    // pole na delší odpověď roste s textem, ale zůstává jedním řádkem (bez Enteru)
    const jmeno = x.id === 'h48ld', dlouhe = !x.cislo && !jmeno && (x.sirka || 1) >= 2;
    const inp = h(dlouhe ? 'textarea' : 'input', { type: dlouhe ? null : 'text', rows: dlouhe ? 1 : null, id: `w${v}-${x.id}`, spellcheck: 'true', autocomplete: jmeno ? 'name' : 'off',
      inputmode: x.cislo ? 'numeric' : null, placeholder: x.zastupny || null }, obal);
    if (dlouhe) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) e.preventDefault(); });
    inp.addEventListener('input', () => {
      if (dlouhe) {
        if (inp.value.includes('\n')) inp.value = inp.value.replace(/\s*\n\s*/g, ' ');      // vložený text
        roztahni(inp);
      }
      CL.nastavText(v, x.id, inp.value);
    });
    ovladace[v].set(x.id, inp);
    if ((x.sirka || 1) >= 2) priklad(akce, obal, x, v, x.text);      // u krátkých údajů by příklad jen překážel
    kotva(v, x.id, obal, (b.popisek ? bezDvojtecky(b.popisek) + ': ' : '') + bezDvojtecky(x.text.replace(/\s*=\s*$/, '')));
    podminka(v, x, obal);
  }

  function mrizka(s, b, v) {
    const m = h('div', { class: 'mereni' }, s);
    h('div', { class: 'mereni-prazdne' }, m);
    for (const sl of b.sloupce) {
      const [nazev, ...zbytek] = sl.split(': ');
      const hd = h('div', { class: 'mereni-hlava' }, m);
      h('span', { class: 'stitek', text: nazev }, hd);
      if (zbytek.length) h('span', { class: 'napoveda', text: zbytek.join(': ') }, hd);
    }
    for (const r of b.radky) {
      h('div', { class: 'mereni-popis stitek', text: r.popisek }, m);
      r.pole.forEach((p, i) => {
        const [sloupec, ...zbytek] = b.sloupce[i].split(': '), popis = zbytek.join(': ');
        const blokEl = h('div', { class: 'pole-blok' }, m);
        const obal = h('div', { class: 'pole' }, blokEl);
        const hl = h('div', { class: 'pole-hlava' }, obal);
        h('span', { class: 'stitek mereni-uzky', text: sloupec, 'aria-hidden': 'true' }, hl);
        const akce = h('div', { class: 'pole-akce' }, hl);
        if (popis) h('p', { class: 'napoveda mereni-uzky', id: `n${v}-${p.id}`, text: popis }, obal);
        obal.appendChild(textarea(p, v, { 'aria-label': `${r.popisek}: ${sloupec.toLowerCase()}`, 'aria-describedby': popis ? `n${v}-${p.id}` : null }));
        priklad(akce, obal, p, v, `${r.popisek}: ${sloupec.toLowerCase()}`);
        kotva(v, p.id, obal, `${r.popisek}: ${sloupec.toLowerCase()}`);
      });
    }
    return m;
  }

  function legenda(s, b) {
    const box = h('div', { class: 'legenda' }, s);
    if (b.nadpis) h('p', { class: 'legenda-nadpis', text: b.nadpis }, box);
    for (const r of b.radky) {
      const p = h('p', {}, box);
      for (const [t, tucne] of r) h('span', { class: tucne ? 'b' : null, text: t.replace(/\s{2,}/g, '   ') }, p);
    }
    return box;
  }

  // ---------- body „Co si rozmyslet“: zaškrtnuto = promyšleno, vlajka = chci probrat ----------
  function body(s, o, v, zaznam) {
    const box = h('div', { class: 'checklist' }, s);
    const hl = h('div', { class: 'checklist-hlava' }, box);
    h('h3', { text: o.bodyNadpis }, hl);
    zaznam.bodyPocet = h('span', { class: 'checklist-pocet' }, hl);
    h('p', { class: 'checklist-navod', text: 'Zaškrtněte, co máte promyšlené. Vlajkou označíte, co chcete probrat s vedoucími.' }, box);
    const ul = h('ul', { class: 'body-seznam' }, box);
    for (const x of o.body) {
      const li = h('li', { class: 'bod' }, ul);
      const lab = h('label', {}, li);
      const c = h('input', { type: 'checkbox', id: `w${v}-${x.id}` }, lab);
      h('span', { text: x.t }, lab);
      c.addEventListener('change', () => CL.nastavCheck(v, x.id, c.checked));
      const f = h('button', { type: 'button', class: 'probrat', 'aria-pressed': 'false', 'aria-label': `Chci probrat: ${x.t}`, title: 'Chci probrat' }, li);
      f.appendChild(CL.ikona('vlajka'));
      h('span', { class: 'probrat-text', text: 'probrat' }, f);
      f.addEventListener('click', () => CL.nastavProbrat(v, x.id, !CL.stav[v].f.has(x.id)));
      ovladace[v].set(x.id, c);
      kotva(v, x.id, li, x.t);
      podminka(v, x, li);
    }
  }
  function ukazProbrat(v, id) {
    const li = kotvy[v].get(id);
    const b = li && li.querySelector('.probrat');
    if (!b) return;
    const ano = CL.stav[v].f.has(id);
    li.classList.toggle('k-probrani', ano);
    b.setAttribute('aria-pressed', String(ano));
  }

  // ---------- hypotézy a testy po řádcích ----------
  const RE_H = /^\s*(H\s?\d+[a-z]?)\s*[:.)]\s*(.*)$/;
  /** „H1: …\nH2: …“ → [{ h: 'H1', x: '…' }]; text před prvním H je řádek s h = ''. */
  function rozdelHypotezy(t) {
    const out = [];
    for (const radekT of (t || '').split('\n')) {
      const m = radekT.match(RE_H);
      if (m) out.push({ h: m[1].replace(/\s/g, ''), x: m[2] });
      else if (out.length) out[out.length - 1].x += '\n' + radekT;
      else if (radekT.trim()) out.push({ h: '', x: radekT });
    }
    for (const r of out) r.x = r.x.replace(/\s+$/, '');
    return out;
  }
  /** Text řádku bez čísla, které už stojí vedle něj: kdo do řádku H1 napíše „H1: Čím…“, nemá v listu „H1: H1: Čím…“. */
  const bezCisla = (r) => r.x.replace(/^\s*(H\s?\d+[a-z]?)\s*[:.)]\s*/, (cele, cislo) => (cislo.replace(/\s/g, '') === r.h ? '' : cele));
  const slozHypotezy = (radky) => [...radky.filter((r) => !r.h), ...radky.filter((r) => r.h)].map((r) => ({ h: r.h, x: bezCisla(r) })).filter((r) => r.x.trim())
    .map((r) => (r.h ? `${r.h}: ${r.x}` : r.x)).join('\n');
  const idDruhu = (v, druh) => { const e = [...CL.prvky[v].values()].find((x) => x.druh === druh); return e && e.id; };

  /** Řádkové pole. druh hypotezy: řádky H1…; druh testy: ke každé hypotéze řádek a řádek společný pro všechny. */
  function radkove(b, v) {
    const box = h('div', { class: 'radkove', role: 'group', 'aria-labelledby': `s${v}-${b.id}` });
    const testy = b.druh === 'testy';
    let radky = [];
    const uloz = () => CL.nastavText(v, b.id, slozHypotezy(radky));
    const dalsiH = () => `H${Math.max(0, ...radky.map((r) => parseInt(r.h.slice(1), 10) || 0)) + 1}`;

    function vykresli(fokus) {
      box.innerHTML = '';
      radky.forEach((r, i) => {
        const d = h('div', { class: 'radkove-radek' }, box);
        const stredId = `w${v}-${b.id}-${i}`;
        h('label', { class: 'radkove-h', for: stredId, text: r.h || (testy ? '' : 'H1') }, d);
        const stred = h('div', { class: 'radkove-stred' }, d);
        const popisek = r.popis || (testy && !r.h && radky.length > 1 ? 'Společné pro všechny hypotézy' : '');
        if (popisek) h('p', { class: 'radkove-popis', text: popisek }, stred);
        const ta = h('textarea', { id: stredId, rows: 1, 'aria-label': testy && !r.h ? (radky.length > 1 ? 'Společné pro všechny hypotézy' : velke(b.text)) : null, spellcheck: 'true',
          placeholder: testy ? (r.h || radky.length === 1 ? 'test nebo model a proměnné v něm' : 'co platí pro všechny hypotézy') : 'co čekám a z jaké teorie nebo studií to plyne' }, stred);
        ta.value = r.x;
        ta.addEventListener('input', () => {
          r.x = ta.value;
          if (!testy && !r.h) r.h = dalsiH();
          roztahni(ta);
          uloz();
        });
        if (!testy && radky.length > 1) {
          const pryc = h('button', { type: 'button', class: 'jen-ikona radkove-pryc', 'aria-label': `Odebrat ${r.h || 'hypotézu'}` }, d);
          pryc.appendChild(CL.ikona('krizek'));
          pryc.addEventListener('click', () => { radky.splice(i, 1); uloz(); vykresli(Math.min(i, radky.length - 1)); });
        }
      });
      if (!testy) {
        const pridat = CL.tlacitko('Přidat hypotézu', 'plus', box, 'male');
        pridat.addEventListener('click', () => {
          const r = rozdelHypotezy(slozHypotezy(radky));
          if (r.length > radky.length) radky = r;                     // víc hypotéz vložených do jednoho řádku
          radky.push({ h: dalsiH(), x: '' });
          vykresli(radky.length - 1);
        });
      } else if (!radky.some((r) => r.h)) {
        box.prepend(h('p', { class: 'napoveda', text: 'Až napíšete hypotézy, bude mít každá svůj řádek.' }));
      }
      box.querySelectorAll('textarea').forEach(roztahni);
      if (fokus !== undefined) { const t = box.querySelectorAll('textarea')[fokus]; if (t) t.focus(); }
    }

    /** Naplní řádky z textu ve stavu; u testů i podle hypotéz. */
    function napln(force) {
      const t = CL.stav[v].t[b.id] || '';
      if (!testy) {
        if (!force && slozHypotezy(radky) === t && radky.length) return;
        radky = rozdelHypotezy(t);
        if (!radky.length) radky = [{ h: 'H1', x: '' }];
      } else {
        const hyp = rozdelHypotezy(CL.stav[v].t[idDruhu(v, 'hypotezy')] || '').filter((r) => r.x.trim());
        const mam = rozdelHypotezy(t);
        const nove = hyp.map((r) => ({ h: r.h || 'H1', popis: r.x.split('\n')[0], x: (mam.find((m) => m.h === (r.h || 'H1')) || {}).x || '' }));
        for (const m of mam) if (m.h && !nove.some((n) => n.h === m.h)) nove.push({ h: m.h, x: m.x });   // test bez hypotézy se neztratí
        const spolecny = mam.filter((m) => !m.h).map((m) => m.x).join('\n');
        nove.push({ h: '', x: spolecny });
        const klic = (l) => JSON.stringify(l.map((r) => [r.h, r.popis || '', bezCisla(r).trim()]));      // mezera na konci při psaní není změna
        const stejne = klic(nove) === klic(radky);
        if (!force && stejne) return;
        radky = nove;
      }
      const maFokus = box.contains(document.activeElement);
      const poradi = maFokus ? [...box.querySelectorAll('textarea')].indexOf(document.activeElement) : -1;
      vykresli(poradi >= 0 ? poradi : undefined);
    }
    ovladace[v].set(b.id, { napln, prvek: box, focus: () => { const t = box.querySelector('textarea'); if (t) t.focus({ preventScroll: true }); } });
    return box;
  }

  function roztahni(ta) {
    if (!ta || !ta.offsetParent) return;          // skrytá verze: velikost se dopočítá při přepnutí
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + (ta.offsetHeight - ta.clientHeight) + 'px';
  }

  // ---------- DAG ----------
  function dagKarta(b, v) {
    const karta = h('div', { class: 'dag-karta' });
    const hl = h('div', { class: 'pole-hlava' }, karta);
    h('h3', { class: 'stitek', text: 'DAG: co podle mě co ovlivňuje' }, hl);
    h('div', { class: 'pole-akce' }, hl);
    const plocha = h('div', { class: 'dag-plocha' }, karta);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'dag-svg');
    svg.setAttribute('role', 'img');
    plocha.appendChild(svg);
    h('p', { class: 'dag-prazdny', text: 'DAG zatím není nakreslený. Začněte nástrojem Doplnit DAG, nebo ho nakreslete v editoru. Pro začátek stačí ' +
      'prediktor a závislá proměnná.' }, plocha);
    h('p', { class: 'poznamka dag-posuv', hidden: true, text: 'Graf pokračuje vpravo, posuňte ho do strany.' }, karta);
    h('ul', { class: 'dag-legenda' }, karta);
    h('div', { class: 'dag-analyza' }, karta);
    const tl = h('div', { class: 'dag-tlacitka' }, karta);
    const tb = CL.tlacitkoNastroje('Nakreslit DAG v editoru DAGitty', 'dag', tl);
    tb.addEventListener('click', () => CL.emit('dag-editor', v));
    plocha.addEventListener('click', () => CL.emit('dag-editor', v));
    const det = h('details', { class: 'dag-kod-web' }, karta);
    h('summary', { text: 'Kód pro dagitty.net' }, det);
    h('pre', {}, det);
    ovladace[v].set(b.id, karta);
    kotva(v, b.id, karta, 'DAG');
    return karta;
  }

  const dagPrvek = (v) => [...CL.prvky[v].values()].find((x) => x.k === 'dag');

  function vykresliDag(v) {
    const e = dagPrvek(v);
    if (!e) return;
    const karta = ovladace[v].get(e.id);
    const kod = CL.stav[v].g;
    const svg = karta.querySelector('.dag-svg');
    const leg = karta.querySelector('.dag-legenda');
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    leg.innerHTML = '';
    karta.classList.toggle('ma-kod', !!kod);
    CL.popisek(karta.querySelector('.dag-tlacitka .nastroj'), kod ? 'Upravit v editoru DAGitty' : 'Nakreslit DAG v editoru DAGitty');
    karta.querySelector('pre').textContent = kod || '';
    const plocha = karta.querySelector('.dag-plocha');
    for (const x of ['tabindex', 'role', 'aria-label']) plocha.removeAttribute(x);
    karta.querySelector('.dag-posuv').hidden = true;
    if (!kod) return;
    const res = Dag.parse(kod);
    if (res.chyba) return;
    const misto = plocha.clientWidth || 640;
    const sirka = Math.max(520, Math.min(760, misto));            // na telefonu se graf posouvá do stran, aby zůstal čitelný
    svg.style.width = sirka > misto ? sirka + 'px' : '';
    if (sirka > misto) {
      plocha.tabIndex = 0;
      plocha.setAttribute('role', 'region');
      plocha.setAttribute('aria-label', 'DAG, posouvá se do stran');
      karta.querySelector('.dag-posuv').hidden = false;
    }
    Dag.render(svg, res.graf, sirka, Math.round(Math.max(240, Math.min(380, sirka * 0.5))), { web: true });
    svg.setAttribute('aria-label', `DAG: ${res.graf.hrany.map((x) => `${x.a} ${x.op} ${x.b}`).join(', ')}`);
    for (const [trida, t] of Dag.legenda ? Dag.legenda(res.graf) : []) { const li = h('li', { class: trida }, leg); h('span', { text: t }, li); }
  }

  function dagAnalyza(v, info) {
    const e = dagPrvek(v);
    if (!e) return;
    const el = ovladace[v].get(e.id).querySelector('.dag-analyza');
    el.innerHTML = '';
    if (!info) return;
    for (const r of (info.web || '').split('\n').filter(Boolean)) h('p', { text: r }, el);
    for (const w of info.varovani || []) h('p', { class: 'varovani', text: w }, el);
  }

  // ---------- plnění ze stavu, viditelnost, postup ----------
  function nastavPrvek(v, id, el) {
    const e = CL.prvky[v].get(id);
    if (!e) return;
    if (el.napln) { el.napln(); return; }
    if (e.k === 'field' || e.k === 'input') {
      const val = CL.stav[v].t[id] || '';
      if (el.value !== val) el.value = val;
      if (el.tagName === 'TEXTAREA') roztahni(el);
    } else if (e.k === 'check') { el.checked = CL.stav[v].c.has(id); ukazProbrat(v, id); }
  }
  function nastavVse(v) {
    for (const [id, el] of ovladace[v]) nastavPrvek(v, id, el);
    vykresliDag(v);
    viditelnost(v);
    prevzit(v);
    if (window.ResizeObserver) return;
    roztahniVse();
  }
  const roztahniVse = () => document.querySelectorAll('#formular .verze.aktivni textarea').forEach(roztahni);

  let drzeno = false;                             // oddíl nebo blok, ve kterém se právě píše, zůstane vidět, dokud z něj člověk neodejde
  function viditelnost(v) {
    let zmena = false;
    drzeno = false;
    for (const { el, x } of podminene[v]) {
      let ano = CL.viditelny(v, x);
      if (!ano && !el.hidden && el.contains(document.activeElement) && document.activeElement.matches('textarea, input[type=text]')) { ano = true; drzeno = true; }
      if (el.hidden === ano) { el.hidden = !ano; zmena = true; }
      const mimo = el.querySelector && el.querySelector(':scope > .cast-mimo');
      if (mimo) mimo.hidden = CL.plati(v, x);
    }
    let n = 0;
    for (const z of oddily[v]) {
      if (z.o.id === 'prace') { z.cislo.textContent = ''; z.cislo.hidden = true; continue; }
      if (z.el.hidden) continue;
      n += 1;
      z.cislo.textContent = String(n);
    }
    if (zmena) roztahniVse();
    ukazPostup(v);
    CL.emit('oddily', v, zmena);
  }

  /** Kolik je v oddílu vyplněno: pole a vstupy po jednom, skupina možností jako jedna položka; samotné zaškrtávátko se nepočítá. */
  function postup(v, zaznam) {
    const { o } = zaznam, st = CL.stav[v];
    let celkem = 0, vyplneno = 0;
    const pocitej = (ano) => { celkem += 1; if (ano) vyplneno += 1; };
    for (const b of o.bloky) {
      if (!CL.viditelny(v, b)) continue;
      if (b.b === 'pole') { if (!b.volitelne) pocitej(!!(st.t[b.id] || '').trim()); }
      else if (b.b === 'dag') pocitej(!!st.g);
      else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((p) => CL.nepovinny(v, p.id) || pocitej(!!(st.t[p.id] || '').trim())));
      else if (b.b === 'radek') {
        const volby = b.prvky.filter((x) => x.b === 'check');
        if (volby.length > 1 && !b.volitelne) pocitej(volby.some((x) => st.c.has(x.id)));
        for (const x of b.prvky) if (x.b === 'vstup' && !x.volitelne && CL.viditelny(v, x)) pocitej(!!(st.t[x.id] || '').trim());
      }
    }
    const bodyO = o.body.filter((x) => CL.viditelny(v, x));
    return { celkem, vyplneno, body: bodyO.filter((x) => st.c.has(x.id)).length, bodyCelkem: bodyO.length,
      probrat: bodyO.filter((x) => st.f.has(x.id)).length,
      komentare: st.k.filter((k) => !k.z && ((CL.prvky[v].get(k.a) || {}).oddil === o.id || k.a === `o-${o.id}` ||
        (k.a.startsWith('r-') && (CL.prvky[v].get(k.a.slice(2)) || {}).oddil === o.id))).length };
  }
  function ukazPostup(v) {
    for (const z of oddily[v]) {
      if (!z.bodyPocet) continue;
      const p = postup(v, z);
      z.bodyPocet.closest('.checklist').hidden = !p.bodyCelkem;
      z.bodyPocet.textContent = `${p.body} z ${p.bodyCelkem}` + (p.probrat ? ` · probrat ${p.probrat}` : '');
    }
  }
  const seznamOddilu = (v) => oddily[v].filter((z) => !z.el.hidden)
    .map((z) => ({ id: z.o.id, nazev: z.o.nadpis, cislo: z.cislo.textContent, po: !!z.o.po, el: z.el, ...postup(v, z) }));

  /** V prázdném listu nabídne jméno, vedoucí a název z jiné vyplněné verze. */
  const SPOLECNE = ['h48ld', 'wcb1p', 'n8f9a', '8j7kl', '573ur'];
  function prevzit(v) {
    const box = document.querySelector(`#oddil-${v}-prace .prevzit`);
    if (!box) return;
    box.innerHTML = '';
    const zdroj = CL.VERZE.find((x) => x !== v && !CL.jeUkazka(x) && (CL.stav[x].t.h48ld || CL.stav[x].t.n8f9a));
    if (!zdroj || CL.jeUkazka(v) || SPOLECNE.some((id) => CL.stav[v].t[id] || CL.stav[v].c.has(id))) return;
    const b = h('button', { type: 'button', class: 'male', text: `Převzít jméno, vedoucí a název práce z listu „${CL.NAZEV[zdroj]}“` }, box);
    b.addEventListener('click', () => {
      for (const id of SPOLECNE) { if (CL.stav[zdroj].t[id]) CL.nastavText(v, id, CL.stav[zdroj].t[id]); if (CL.stav[zdroj].c.has(id)) CL.nastavCheck(v, id, true); }
      prevzit(v);
      ovladace[v].get('h48ld').focus({ preventScroll: true });
    });
  }

  function zmeny(v, mapaZmen) {
    for (const el of kotvy[v].values()) {
      el.classList.remove('zmeneno');
      el.querySelectorAll(':scope > .predtim').forEach((x) => x.remove());
    }
    for (const [id, stara] of mapaZmen) {
      const el = kotvy[v].get(id);
      if (!el) continue;
      el.classList.add('zmeneno');
      const e = CL.prvky[v].get(id);
      h('span', { class: 'predtim', text: e.k === 'check' ? (stara ? 'dřív zaškrtnuto' : 'dřív nezaškrtnuto') :
        e.k === 'dag' ? 'DAG se změnil' : (stara ? 'dřív: ' + (stara.length > 160 ? stara.slice(0, 160) + '…' : stara) : 'dřív prázdné') }, el);
    }
  }

  /** Posune stránku k prvku, zvýrazní ho a dá mu fokus. Použije ho kontrola, komentáře, změny i hledání. */
  function ukaz(v, id, fokus = true) {
    if (v !== CL.aktivni) CL.prepniVerzi(v);
    if (document.documentElement.classList.contains('nahled')) Tisk.nahled(false);
    const el = kotvy[v].get(id);
    if (!el) return false;
    if (window.Pruvodce && Pruvodce.ukazNaMape(v, id, fokus)) return true;      // prvek má na mapě svou otázku
    const sekce = el.closest('.cast');
    if (sekce && window.Pruvodce) Pruvodce.naOddil(sekce.dataset.oddil, el);
    posun(el, 'center');
    el.classList.remove('zvyrazneno');
    requestAnimationFrame(() => el.classList.add('zvyrazneno'));
    setTimeout(() => el.classList.remove('zvyrazneno'), 2600);
    if (fokus) {
      const f = el.querySelector('textarea, input') || el.querySelector('button');
      if (f) f.focus({ preventScroll: true });
    }
    return true;
  }
  /** Plynulý posun, pokud si uživatel nepřeje méně pohybu. */
  function posun(el, kam = 'start') { el.scrollIntoView({ behavior: klid.matches ? 'auto' : 'smooth', block: kam }); }

  CL.modul({
    init() {
      sestav();
      CL.on('nacteno', nastavVse);
      CL.on('verze', (v) => {
        document.querySelectorAll('#formular .verze').forEach((w) => w.classList.toggle('aktivni', w.dataset.verze === v));
        nastavVse(v);
        roztahniVse();
      });
      CL.on('zmena', (v, typ, id) => {
        if (typ === 't') {
          const el = ovladace[v].get(id);
          if (el) nastavPrvek(v, id, el);
          if (id === idDruhu(v, 'hypotezy')) { const t = ovladace[v].get(idDruhu(v, 'testy')); if (t) t.napln(); }
        } else if (typ === 'c') {
          const el = ovladace[v].get(id);
          if (el) el.checked = CL.stav[v].c.has(id);
        } else if (typ === 'f') ukazProbrat(v, id);
        else if (typ === 'g') vykresliDag(v);
        viditelnost(v);
      });
      document.getElementById('formular').addEventListener('focusout', () => { if (drzeno) setTimeout(() => viditelnost(CL.aktivni), 200); });
      CL.on('rezim', () => { roztahniVse(); vykresliDag(CL.aktivni); });      // text, který do oddílu přišel, když nebyl vidět
      CL.on('zmeny', zmeny);
      CL.on('ukaz', (v, id) => ukaz(v, id));
      CL.on('krok', (v, id) => { if (id) ukaz(v, id, false); });
      CL.on('dag-analyza', dagAnalyza);
      let sirka = window.innerWidth;
      window.addEventListener('resize', () => {
        if (window.innerWidth === sirka) return;
        sirka = window.innerWidth;
        roztahniVse();
        vykresliDag(CL.aktivni);
      });
    },
  });

  return {
    kotva: (v, id) => kotvy[v].get(id),
    kotvy: (v) => kotvy[v],
    ovladac: (v, id) => ovladace[v].get(id),
    popis: (v, id) => popisy[v].get(id) || '',
    oddil: (v, id) => document.getElementById(`oddil-${v}-${id}`),
    seznamOddilu, rozdelHypotezy, slozHypotezy, idDruhu, roztahni, roztahniVse, ukaz, posun, viditelnost,
  };
})();
