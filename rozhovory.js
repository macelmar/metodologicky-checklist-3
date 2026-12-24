/* Přehled rozhovorů (kvalitativní verze): jeden řádek na rozhovor, součty, co čeká na přepis a okódování, graf nových kódů
   a vložení počtů do oddílu Záznam sběru. Jména participantů sem nepatří, všechno je v odkazu na list.
   Stav: CL.stav[v].rz = { r: [{ k kód, d datum RRRR-MM-DD, m minut, n nahráno, p přepsáno, o okódováno (1), c nových kódů,
   z poznámka }] }; nevyplněné klíče chybí. Rozhovor s datem v budoucnu se počítá jako naplánovaný. */
'use strict';
window.Rozhovory = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { vstupPodle, policko, hodnota } = N;
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ---------- čtení stavu (data mohou být z cizího odkazu) ----------
  const text = (x, max) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '').slice(0, max);
  const cele = (x, max) => { const n = typeof x === 'number' || (typeof x === 'string' && x.trim()) ? Math.round(Number(x)) : NaN; return n >= 0 && n <= max ? n : null; };
  const datum = (x) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) ? x : '');
  function nacti(v) {
    const s = CL.stav[v].rz;
    return (s && Array.isArray(s.r) ? s.r : []).filter((x) => x && typeof x === 'object').slice(0, 200).map((x) => ({
      k: text(x.k, 40), d: datum(x.d), m: cele(x.m, 999) || null, n: !!x.n, p: !!x.p, o: !!x.o, c: cele(x.c, 9999), z: text(x.z, 2000),
    }));
  }
  /** Zpět do stavu: jen vyplněné klíče. */
  function doStavu(r) {
    const out = r.map((x) => {
      const y = {};
      if (x.k.trim()) y.k = x.k.trim();
      if (x.d) y.d = x.d;
      if (x.m) y.m = x.m;
      for (const k of ['n', 'p', 'o']) if (x[k]) y[k] = 1;
      if (x.c !== null) y.c = x.c;
      if (x.z.trim()) y.z = x.z.trim();
      return y;
    }).filter((y) => Object.keys(y).length);
    return out.length ? { r: out } : null;
  }

  // ---------- součty ----------
  const dnes = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const cesky = (d) => d.split('-').reverse().map(Number).join('. ');
  const casem = (min) => [Math.floor(min / 60) ? `${Math.floor(min / 60)} h` : '', min % 60 || min < 60 ? `${min % 60} min` : ''].filter(Boolean).join(' ');
  const rozpeti = (a, b) => (a === b ? String(a) : `${a}–${b}`);
  const vcelku = (t) => t.replace(/–/g, '\u2060–\u2060');             // rozpětí se nezalomí mezi řádky
  const ceka = (n) => (n >= 2 && n <= 4 ? 'čekají' : 'čeká');
  const pocetRozhovoru = (n) => CL.tvar(n, 'rozhovor', 'rozhovory', 'rozhovorů');

  function soucty(r) {
    const dnesek = dnes(), probehle = r.filter((x) => !x.d || x.d <= dnesek);
    const minuty = probehle.map((x) => x.m).filter(Boolean), data = probehle.map((x) => x.d).filter(Boolean).sort();
    return { probehle, planovane: r.length - probehle.length, celkem: minuty.reduce((a, b) => a + b, 0), pocetDelek: minuty.length,
      delka: minuty.length ? rozpeti(Math.min(...minuty), Math.max(...minuty)) : '', od: data[0] || '', do: data[data.length - 1] || '',
      prepsat: probehle.filter((x) => x.n && !x.p), okodovat: probehle.filter((x) => x.p && !x.o) };
  }
  /** Věty souhrnu; hodiny přepisu z tempa, které si člověk zadal v Odhadu časové náročnosti. */
  function vety(v, r) {
    const s = soucty(r), out = [];
    if (s.celkem) out.push(s.pocetDelek > 1 ? `Celkem ${casem(s.celkem)}, délka jednoho rozhovoru ${s.delka} min.` : `Délka ${s.delka} min.`);
    if (s.prepsat.length) {
      const min = s.prepsat.reduce((a, x) => a + (x.m || 0), 0), bez = s.prepsat.filter((x) => !x.m).length;
      const f = Scenar.rozsah((CL.stav[v].od || {}).prepis);
      let t = `Na přepis ${ceka(s.prepsat.length)} ${pocetRozhovoru(s.prepsat.length)}${min ? ` (${casem(min)} nahrávek)` : ''}.`;
      if (f && min) t += ` Podle vašeho odhadu ${rozpeti(...f).replace(/\./g, ',')} h na hodinu nahrávky to zabere asi ${rozpeti(...f.map((x) => Math.max(1, Math.round(x * min / 60))))} h.`;
      if (bez) t += min ? ` U ${bez} z nich chybí délka, v součtu ${bez === 1 ? 'není' : 'nejsou'}.` : ' Chybí délka nahrávek.';
      out.push(t);
    }
    if (s.okodovat.length) out.push(`Na okódování ${ceka(s.okodovat.length)} ${CL.tvar(s.okodovat.length, 'přepis', 'přepisy', 'přepisů')}.`);
    return out.map(vcelku);
  }
  const nadpisSouctu = (s) => pocetRozhovoru(s.probehle.length) + (s.planovane ? ` a ${CL.tvar(s.planovane, 'naplánovaný', 'naplánované', 'naplánovaných')}` : '');

  // ---------- graf nových kódů ----------
  const maGraf = (r) => r.filter((x) => x.c !== null).length >= 2;
  /** misto = šířka, do které se má graf vejít; pod 30 px na sloupec se místo zmenšování posouvá do stran. */
  function graf(r, misto = 660) {
    const krok = Math.max(30, Math.min(54, Math.floor((misto - 20) / r.length))), sirka = r.length * krok + 20, vyska = 180, dole = 148, nahore = 26;
    const max = Math.max(1, ...r.map((x) => x.c || 0));
    const s = document.createElementNS(SVGNS, 'svg');
    const prvek = (tag, a, t) => { const e = document.createElementNS(SVGNS, tag); for (const [k, x] of Object.entries(a)) e.setAttribute(k, x); if (t !== undefined) e.textContent = t; s.appendChild(e); return e; };
    for (const [k, x] of Object.entries({ viewBox: `0 0 ${sirka} ${vyska}`, width: sirka, height: vyska, role: 'img', class: 'rz-svg',
      'aria-label': 'Nové kódy v jednotlivých rozhovorech: ' + r.map((y, i) => `${y.k || i + 1} ${y.c === null ? 'nevyplněno' : y.c}`).join(', ') })) s.setAttribute(k, x);
    r.forEach((x, i) => {
      const stred = 10 + krok * i + krok / 2, vys = x.c ? Math.max(3, (dole - nahore) * x.c / max) : 0, y = dole - vys, z = Math.min(4, vys);
      if (vys) prvek('path', { d: `M${stred - 12} ${dole}V${y + z}q0 ${-z} ${z} ${-z}h${24 - 2 * z}q${z} 0 ${z} ${z}V${dole}z`, class: 'rz-sloupec' });
      prvek('text', { x: stred, y: y - 7, class: x.c === null ? 'rz-prazdne' : 'rz-hodnota' }, x.c === null ? '–' : x.c);
      const kod = x.k.trim() || String(i + 1), znaku = Math.floor(krok / 7.5);
      prvek('text', { x: stred, y: dole + 20, class: 'rz-kod' }, kod.length > znaku ? kod.slice(0, znaku - 1) + '…' : kod);
    });
    prvek('line', { x1: 10, x2: 10 + krok * r.length, y1: dole + 0.5, y2: dole + 0.5, class: 'rz-osa' });
    return s;
  }
  /** Co graf říká a co ne; podle designu a postupu, které jsou v listu. */
  function kSaturaci(v) {
    const ipa = policko(v, 'IPA'), postup = hodnota(v, vstupPodle(v, 'který zavedený postup použiji (zdroj)'));
    const jinak = ' Počet participantů zdůvodněte jinak, například tím, jak široká je otázka a jak bohaté jsou rozhovory (Malterud et al., 2016).';
    const reflexivni = ((CL.D.role || {})[v] || {})['ta-reflexivni'];
    if (/reflexiv/i.test(postup) || (reflexivni && CL.stav[v].c.has(reflexivni))) return 'Reflexivní tematická analýza se saturací nepracuje (Braun & Clarke, 2021). Graf ukazuje jen to, jak kódy přibývaly.' + jinak;
    if (ipa && CL.stav[v].c.has(ipa.id)) return 'IPA rozebírá do hloubky malý počet rozhovorů a se saturací obvykle nepracuje. Graf ukazuje jen to, jak kódy přibývaly.' + jinak;
    return 'Když další rozhovory nepřinášejí nové kódy, je to jedno z možných znamení, že dat je dost. Záleží i na tom, jak různí jsou vaši ' +
      'participanti a jak podrobně kódujete. Některé přístupy, například reflexivní tematická analýza (Braun & Clarke, 2021) a IPA, se saturací nepracují.';
  }

  // ---------- vložení počtů do listu ----------
  /** Přehled nerozlišuje rozhovory a skupiny: 's' = v listu jsou jen skupiny, 'obe' = obojí, počty si člověk rozdělí sám. */
  const druhSetkani = (v) => (!CL.stav[v].c.has('8zoaq') ? 'r' : CL.stav[v].c.has('kf7vl') ? 'obe' : 's');
  function doListu(v, r) {
    const s = soucty(r), pole = (jmeno) => CL.prvky[v].get(((CL.D.role || {})[v] || {})[jmeno]);
    const pocet = { r: 'rozhovoru', s: 'pocet-skupin' }[druhSetkani(v)];
    const kam = [
      [pocet && pole(pocet), s.probehle.length ? String(s.probehle.length) : ''],
      [pole('delka'), s.delka],
      [pole('od'), s.od ? cesky(s.od) : ''], [pole('do'), s.do ? cesky(s.do) : ''],
    ].filter(([e, t]) => e && t && hodnota(v, e) !== t);
    if (!kam.length) return null;
    return { id: kam[0][0].id, vrat: CL.najednou(v, () => { for (const [e, t] of kam) CL.nastavText(v, e.id, t); }) };
  }

  // ---------- okno nástroje ----------
  /** Kód bez číslice, který začíná velkým písmenem, může být jméno. */
  const jakoJmeno = (k) => /^[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ][a-záčďéěíňóřšťúůýž]{2,}/.test(k.trim()) && !/\d/.test(k) && !/^(pilot|participant|respondent|skupina|rozhovor)/i.test(k.trim());
  function dalsiKod(r) {
    const m = r.length && r[r.length - 1].k.match(/^(.*?)(\d+)\s*$/);
    let predpona = m ? m[1] : 'P', n = m ? +m[2] + 1 : r.length + 1;
    while (r.some((x) => x.k.trim() === predpona + n)) n++;
    return predpona + n;
  }

  function prehled(v) {
    const r = nacti(v);
    const radky = new Map();                         // rozhovor → { el, den: pole s datem }
    let vratit = false;
    const uloz = N.prubezne(() => CL.nastavData(v, 'rz', doStavu(r)));

    const box = h('div', { class: 'rozhovory-okno' });
    h('p', { class: 'poznamka', id: 'rz-jmena', text: 'Místo jmen pište kódy, třeba P1. Všechno, co sem napíšete, je v odkazu na list, proto ' +
      'sem nepatří ani údaje, podle kterých jde člověka poznat.' }, box);
    const varovani = h('p', { class: 'upozorneni-otazky', role: 'status' }, box);
    const souhrn = h('div', { class: 'vysledek' }, box);
    const akce = h('div', { class: 'scenar-akce' }, box);
    const vlozit = CL.tlacitko('Vložit počty do listu', 'zapis', akce);
    const seradit = CL.tlacitko('Seřadit podle data', 'kalendar', akce);
    const tab = h('table', { class: 'tabulka rz-tab' }, box);
    const hl = h('tr', {}, h('thead', {}, tab));
    for (const t of ['Kód', 'Datum', 'Minut', 'Nahráno', 'Přepsáno', 'Okódováno', 'Nových kódů', 'Poznámka']) h('th', { scope: 'col', text: t }, hl);
    h('span', { class: 'sr', text: 'Odebrat' }, h('td', {}, hl));
    const tb = h('tbody', {}, tab);
    const prazdno = h('p', { class: 'rz-prazdno', text: 'Zatím tu není žádný rozhovor. Po každém rozhovoru přidejte řádek.' }, box);
    const kody = h('div', { class: 'rz-graf' }, box);
    const pata = h('div', { class: 'lista-akci' }, box);
    const hotovo = h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata);
    const pridat = CL.tlacitko('Přidat rozhovor', 'plus', pata);

    function obnov() {
      const s = soucty(r);
      for (const el of [souhrn, akce, tab]) el.hidden = !r.length;
      prazdno.hidden = !!r.length;
      souhrn.innerHTML = '';
      h('div', { class: 'scenar-pocet', text: nadpisSouctu(s) }, souhrn);
      for (const t of vety(v, r)) h('div', { text: t }, souhrn);
      const data = r.map((x) => x.d).filter(Boolean);
      seradit.hidden = data.every((d, i) => !i || data[i - 1] <= d);
      const jmena = r.map((x) => x.k.trim()).filter(jakoJmeno), dvakrat = r.map((x) => x.k.trim()).filter((k, i, a) => k && a.indexOf(k) < i);
      const hlaseni = jmena.length ? `„${jmena[0]}“ vypadá jako jméno. Pokud je skutečné, nahraďte ho kódem.` : dvakrat.length ? `Kód ${dvakrat[0]} je tu dvakrát.` : '';
      if (varovani.textContent !== hlaseni) varovani.textContent = hlaseni;
      varovani.hidden = !hlaseni;
      kody.innerHTML = '';
      if (maGraf(s.probehle)) {
        h('h3', { text: 'Nové kódy v jednotlivých rozhovorech' }, kody);
        h('div', { class: 'rz-posun', tabindex: '0', role: 'group', 'aria-label': 'Graf nových kódů' }, kody).appendChild(graf(s.probehle, kody.clientWidth || undefined));
        h('p', { class: 'poznamka', text: kSaturaci(v) }, kody);
      }
    }

    function radek(x) {
      const el = h('tr', { tabindex: '-1' }), pole = [];
      const bunka = (trida) => h('td', { class: trida }, el);
      /** Vstup s popiskem: na počítači popisuje sloupec záhlaví, na telefonu je popisek nad polem. */
      const vstup = (popis, trida, tag, attrs, hodnotaPole, zapis) => {
        const td = bunka(trida), id = 'rz-' + CL.noveId(6);
        h('label', { for: id, text: popis }, td);
        const i = h(tag, { id, autocomplete: 'off', ...attrs }, td);
        i.value = hodnotaPole;
        i.addEventListener('input', () => { zapis(i); uloz(); obnov(); });
        pole.push([i, popis]);
        return i;
      };
      const cislo = (i, delka) => { const c = i.value.replace(/\D/g, '').slice(0, delka); if (c !== i.value) i.value = c; return c === '' ? null : +c; };
      const volba = (popis, klic) => {
        const lab = h('label', { class: 'volba rz-volba' }, bunka('rz-ano'));
        const i = h('input', { type: 'checkbox' }, lab);
        h('span', { text: popis }, lab);
        i.checked = x[klic];
        i.addEventListener('change', () => { x[klic] = i.checked; uloz(); obnov(); });
        pole.push([i, popis]);
      };
      vstup('Kód', 'rz-k', 'input', { type: 'text', maxlength: 40, placeholder: 'P1', 'aria-describedby': 'rz-jmena' }, x.k, (i) => { x.k = i.value; popis(); });
      const den = vstup('Datum', 'rz-d', 'input', { type: 'date', max: '2099-12-31' }, x.d, (i) => { x.d = datum(i.value); });
      vstup('Minut', 'rz-m', 'input', { type: 'text', inputmode: 'numeric' }, x.m || '', (i) => { x.m = cislo(i, 3) || null; });
      volba('Nahráno', 'n');
      volba('Přepsáno', 'p');
      volba('Okódováno', 'o');
      vstup('Nových kódů', 'rz-c', 'input', { type: 'text', inputmode: 'numeric' }, x.c === null ? '' : x.c, (i) => { x.c = cislo(i, 4); });
      vstup('Poznámka', 'rz-z', 'textarea', { rows: 1, spellcheck: 'true' }, x.z, (i) => { x.z = i.value; Scenar.roste(i); });
      const pryc = h('button', { type: 'button', class: 'jen-ikona' }, bunka('rz-pryc'));
      pryc.appendChild(CL.ikona('krizek'));
      h('span', { text: 'Odebrat' }, pryc);
      pryc.addEventListener('click', () => odeber(x));
      function popis() {
        const jm = x.k.trim() || 'bez kódu';
        for (const [i, p] of pole) i.setAttribute('aria-label', `${p}, rozhovor ${jm}`);
        pryc.setAttribute('aria-label', `Odebrat rozhovor ${jm}`);
        el.setAttribute('aria-label', `Rozhovor ${jm}`);
      }
      popis();
      radky.set(x, { el, den });
      return el;
    }
    const vloz = (x, i) => tb.insertBefore(radky.has(x) ? radky.get(x).el : radek(x), tb.children[i] || null);
    const roztahni = () => tb.querySelectorAll('textarea').forEach(Scenar.roste);
    const poZmeneSirky = () => { roztahni(); obnov(); };

    function odeber(x) {
      const i = r.indexOf(x), jen = JSON.stringify(doStavu([{ ...x, k: '' }])) === 'null';     // řádek, ve kterém je jen kód
      r.splice(i, 1);
      radky.get(x).el.remove();
      uloz();
      obnov();
      if (r.length) radky.get(r[Math.min(i, r.length - 1)]).el.focus({ preventScroll: true }); else pridat.focus();
      if (jen) return;
      vratit = true;
      CL.zprava(`Rozhovor ${x.k.trim() || 'bez kódu'} je odebraný.`, false, { text: 'Vrátit zpět', fn: () => {
        vratit = false;
        if (!box.isConnected) return;
        const kam = Math.min(i, r.length);
        r.splice(kam, 0, x);
        vloz(x, kam);
        uloz();
        obnov();
        roztahni();
        radky.get(x).el.scrollIntoView({ block: 'nearest' });
        radky.get(x).el.focus({ preventScroll: true });
      } });
    }

    pridat.addEventListener('click', () => {
      const x = { k: dalsiKod(r), d: '', m: null, n: false, p: false, o: false, c: null, z: '' };
      r.push(x);
      vloz(x, r.length - 1);
      uloz();
      obnov();
      roztahni();
      radky.get(x).el.scrollIntoView({ block: 'nearest' });
      radky.get(x).den.focus({ preventScroll: true });       // kód je předvyplněný, další na řadě je datum
    });
    seradit.addEventListener('click', () => {
      r.sort((a, b) => (a.d || '9999').localeCompare(b.d || '9999'));
      r.forEach((x) => tb.appendChild(radky.get(x).el));
      uloz();
      obnov();
      radky.get(r[0]).el.focus({ preventScroll: true });
    });
    vlozit.addEventListener('click', () => {
      const zmena = doListu(v, r), zvlast = druhSetkani(v) === 'obe' ? ' Počet rozhovorů a počet skupin doplňte zvlášť, přehled je nerozlišuje.' : '';
      if (!zmena) { CL.zprava(soucty(r).probehle.length ? `Tyto údaje už v listu jsou.${zvlast}` : 'Zatím žádný rozhovor neproběhl.'); return; }
      vratit = false;
      N.zavri();
      Formular.ukaz(v, zmena.id, false);
      CL.zprava(`Údaje z přehledu rozhovorů jsou v listu.${zvlast}`, false, { text: 'Vrátit zpět', fn: zmena.vrat });
    });
    hotovo.addEventListener('click', () => N.zavri());

    r.forEach(vloz);
    obnov();
    N.otevri('Přehled rozhovorů', box, () => {
      window.removeEventListener('resize', poZmeneSirky);
      if (vratit) CL.zprava('');                      // tlačítko Vrátit zpět by patřilo k zavřenému oknu
    });
    window.addEventListener('resize', poZmeneSirky);
    poZmeneSirky();
  }

  // ---------- příloha k tisku ----------
  function priloha(v) {
    const r = nacti(v);
    if (!r.length) return null;
    const s = h('section', { class: 'rz-priloha' }), sou = soucty(r);
    h('h2', { text: 'Přehled rozhovorů' }, s);
    h('p', { text: [nadpisSouctu(sou) + '.', ...vety(v, r)].join(' ') }, s);
    const t = h('table', {}, s), hl = h('tr', {}, h('thead', {}, t)), tb = h('tbody', {}, t);
    for (const x of ['Kód', 'Datum', 'Minut', 'Nahráno', 'Přepsáno', 'Okódováno', 'Nových kódů', 'Poznámka']) h('th', { text: x }, hl);
    for (const x of r) {
      const tr = h('tr', {}, tb);
      for (const y of [x.k, x.d && cesky(x.d).replace(/ /g, '\u00a0'), x.m || '', x.n ? 'ano' : '', x.p ? 'ano' : '', x.o ? 'ano' : '', x.c === null ? '' : x.c, x.z]) h('td', { text: String(y) }, tr);
    }
    if (maGraf(sou.probehle)) {
      const g = h('div', { class: 'rz-graf' }, s);
      h('p', { text: 'Nové kódy v jednotlivých rozhovorech' }, g);
      g.appendChild(graf(sou.probehle));
    }
    return s;
  }

  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Saturace a reflexivní tematická analýza', 'Braun, V., & Clarke, V. (2021). To saturate or not to saturate? Questioning data saturation as a useful ' +
      'concept for thematic analysis and sample-size rationales. Qualitative Research in Sport, Exercise and Health, 13(2), 201–216.', 'https://doi.org/10.1080/2159676X.2019.1704846'],
    ['Zdůvodnění počtu participantů v kvalitativním výzkumu', 'Malterud, K., Siersma, V. D., & Guassora, A. D. (2016). Sample size in qualitative interview studies: ' +
      'Guided by information power. Qualitative Health Research, 26(13), 1753–1760.', 'https://doi.org/10.1177/1049732315617444']);
  N.registruj({ verze: 'k', text: 'Přehled rozhovorů', ikona: 'tabulka', akce: prehled, poradi: 70,
    kotva: (v) => ((CL.D.role || {})[v] || {}).rozhovoru, kdy: (v) => Scenar.maRozhovory(v) || nacti(v).length > 0,
    vysledek: (v) => {
      const r = nacti(v), s = soucty(r);
      return r.length ? nadpisSouctu(s) + (s.prepsat.length ? `, na přepis ${ceka(s.prepsat.length)} ${s.prepsat.length}` : '') : '';
    } });
  CL.modul({ init() { Tisk.priloha(priloha); } });
  return { prehled, nacti };
})();
