/* Metodologický checklist 2: jádro stránky. Stav listu, odkaz se stavem, ukládání v prohlížeči (víc listů) a do souboru,
   kroky zpět, starší verze, sloučení odkazů, „co je nového“. Formulář (formular.js), rozvržení (navigace.js), tisk (tisk.js),
   komentáře (komentare.js) a nástroje se připojují přes CL.modul() a události CL.on().
   Stav je jen v odkazu (část za #), v localStorage tohoto prohlížeče a v souboru, který si člověk uloží.
   Odkaz nese jednu verzi listu; odkaz na víc verzí má ostatní v klíči o (například ukázka vyplněného listu).
   Úložiště (předpona LS): list:<id> kód listu, hist:<id> starší verze, videno:<id> stav při poslední návštěvě,
   zaklad:<id> kód listu, který naposledy přišel odkazem, konzultace:<id> a vu:<id> příprava a odložená upozornění vedoucích,
   meta přehled listů, akt rozpracovaný list každé verze, ja jméno a role pro komentáře,
   rozepsane nedopsané komentáře, prevzato listy z první verze stránky už se nabízely, ostatní volby zobrazení. */
'use strict';
window.CL = (function () {
  const D = window.LIST_DATA;
  const VERZE = Object.keys(D.listy);             // q kvantitativní, k kvalitativní, p přehledová
  const NAZEV = Object.fromEntries(VERZE.map((v) => [v, D.listy[v].nazev]));
  const PARAM = { kvanti: 'q', kvali: 'k', prehled: 'p' };
  const LS = 'checklist2:';
  const LS_PREDCHOZI = 'pruvodce-checklist:';     // první verze stránky na stejné adrese; čte se jen při převzetí listů
  const UKAZKY = ['ukazka-q', 'ukazka-k', 'ukazka-p'];   // listy ukázky se do prohlížeče neukládají
  // data nástrojů: síla testu, scénář, předregistrace, měřicí nástroje, tematická mapa, odhad délky, harmonogram,
  // simulace síly testu z DAGu; rs rešerše, st tabulka studií, kd od úryvku k tématu, rz přehled rozhovorů, vy zápisy výsledků,
  // vt výběr testu, dn deník výzkumu, pl uzavřený plán, vu vyřízená upozornění, da odpovědi z nástroje Doplnit DAG
  const DATA_KLICE = ['p', 's', 'r', 'm', 'tm', 'od', 'gt', 'sp', 'rs', 'st', 'kd', 'rz', 'vy', 'vt', 'dn', 'pl', 'vu', 'da'];
  const ZNAME_KLICE = new Set(['l', 'd', 'i', 'z', 'zt', 'pv', 't', 'c', 'f', 'g', 'k', 'sm', 'o', ...DATA_KLICE]);
  const MAX_HISTORIE = 15;                        // starších verzí jednoho listu v prohlížeči
  const MAX_TEXT = 200000;                        // znaků v jednom poli; víc by odkaz neunesl
  const VELKY = 6e4;                              // znaků kódu; kvůli většímu cizímu listu se starší verze ostatních listů nemažou

  const stav = Object.fromEntries(VERZE.map((v) => [v, prazdny()]));
  const prvky = Object.fromEntries(VERZE.map((v) => [v, new Map()]));   // id → prvek (pole, vstup, políčko, DAG, bod)
  const moduly = [];
  const posluchaci = {};
  let aktivni = 'q';
  let posledniHash = '';
  let videnoKlic = null;                          // snímek „naposledy viděno“ otevřeného odkazu
  let spolu = new Set();                          // id listů, které přišly v jednom odkazu; dál se posílají také spolu
  // id listů, u kterých člověk ještě nevybral, jaký text zůstane → odkaz, který se po obnovení stránky otevře znovu, nebo '';
  // null = na stránce je text z odkazu a psaní do něj přepíše i list v prohlížeči (viz pripomenVyber)
  const nerozhodnute = new Map();
  const nezapsane = new Set();                    // id listů, které se naposledy nepodařilo uložit
  /** Verze, které jdou do odkazu spolu s verzí v. */
  const spoluS = (v) => (spolu.has(stav[v].i) ? VERZE.filter((x) => x !== v && !jePrazdny(x) && spolu.has(stav[x].i)) : []);

  function prazdny() {
    return { i: '', z: 0, zt: 0, t: {}, c: new Set(), f: new Set(), g: '', k: [], sm: [], ...Object.fromEntries(DATA_KLICE.map((k) => [k, null])),
      cizi: { t: {}, c: [], x: {} }, puvod: 0 };
  }
  const noveId = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');

  // prvky s id podle oddílů; k: field (víceřádkové pole), input (řádek), check (políčko i bod checklistu), dag
  const DRUH = { pole: 'field', vstup: 'input', check: 'check', dag: 'dag', bod: 'check' };
  for (const v of VERZE) {
    for (const o of D.listy[v].oddily) {
      const pridej = (b, extra = {}) => prvky[v].set(b.id, { ...b, ...extra, k: DRUH[b.b] || DRUH[extra.b], oddil: o.id });
      for (const b of o.bloky) {
        if (b.b === 'pole' || b.b === 'dag') pridej(b);
        else if (b.b === 'radek') b.prvky.filter((x) => x.id).forEach((x) => pridej(x, { popisek: b.popisek || '' }));
        else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((x) => pridej(x)));
      }
      for (const x of o.body) pridej({ ...x, b: 'bod', text: x.t, label: x.t, key: 'bod:' + x.t });
    }
  }

  // ---------- pomocné ----------
  function h(tag, attrs, parent) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'style') Object.assign(el.style, v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    if (parent) parent.appendChild(el);
    return el;
  }

  // ---------- ikony (čárové, 24 × 24, barvu berou z textu) a tlačítko nástroje ----------
  const IKONY = {
    dag: '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="12" cy="18.5" r="2.5"/>' +
      '<path d="M7.5 6h9M6.3 8.3l4.4 8M17.7 8.3l-4.4 8"/>',
    krivka: '<path d="M3.5 3.5v17h17"/><path d="M6.5 17c3.5 0 4.5-10 8-10.5 2-.3 3.5-.3 5.5-.5"/><path d="M6.5 9.5h13" stroke-dasharray="2 2.5"/>',
    kalkulacka: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><rect x="8" y="5.5" width="8" height="3.5" rx=".5"/>' +
      '<path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/>',
    meritko: '<rect x="2.5" y="7.5" width="19" height="9" rx="1.5"/><path d="M6.5 7.5v3M10.5 7.5v4.5M14.5 7.5v3M18.5 7.5v4.5"/>',
    dokument: '<path d="M14 2.5H7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-12z"/><path d="M14 2.5v5h5"/><path d="M9 14.5l2 2 4-4"/>',
    bublina: '<path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9l-5 4v-4H4A1.5 1.5 0 0 1 2.5 15V6A1.5 1.5 0 0 1 4 4.5z"/>' +
      '<path d="M7 9h10M7 12h6"/>',
    mapa: '<circle cx="12" cy="12" r="3"/><circle cx="4.5" cy="5" r="2"/><circle cx="19.5" cy="5" r="2"/><circle cx="4.5" cy="19" r="2"/>' +
      '<circle cx="19.5" cy="19" r="2"/><path d="M6 6.5l3.8 3.4M18 6.5l-3.8 3.4M6 17.5l3.8-3.4M18 17.5l-3.8-3.4"/>',
    hodiny: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    kalendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2.5v3M16 2.5v3"/><path d="M6.5 13h6M10 17h7.5"/>',
    nastroje: '<path d="M14.5 6.5a4 4 0 0 0 5 5l-8.5 8.5a2.1 2.1 0 0 1-3-3l8.5-8.5"/><path d="M14.5 6.5l2-2.5 3.5 3.5-2.5 2"/>' +
      '<path d="M4 4l4 4M4 4l1.5-1.5M8 8l1.5 1.5"/>',
    rozcestnik: '<path d="M12 21.5v-6M12 9.5v-7"/><path d="M4 9.5h13l3 3-3 3H4z"/>',
    lupa: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5.5 5.5"/>',
    zapis: '<path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M14.5 7.5l3 3M12 20h8"/>',
    tabulka: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9.5h18M3 14.7h18M9.5 4v16"/>',
    nit: '<circle cx="5" cy="5" r="2.2"/><circle cx="19" cy="12" r="2.2"/><circle cx="5" cy="19" r="2.2"/>' +
      '<path d="M7.2 5H13a3.5 3.5 0 0 1 3.5 3.5v1.3M16.7 14v1.5A3.5 3.5 0 0 1 13.2 19H7.2"/>',
    vetve: '<rect x="8" y="2.5" width="8" height="5" rx="1"/><rect x="2.5" y="16.5" width="8" height="5" rx="1"/>' +
      '<rect x="13.5" y="16.5" width="8" height="5" rx="1"/><path d="M12 7.5V12M6.5 16.5V12h11v4.5"/>',
    kniha: '<path d="M12 6.5C10 4.7 7 4 3 4v14.5c4 0 7 .7 9 2.5 2-1.8 5-2.5 9-2.5V4c-4 0-7 .7-9 2.5z"/><path d="M12 6.5V21"/>',
    odkaz: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/>' +
      '<path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
    zpet: '<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    znovu: '<path d="M15.5 5L20 9.5 15.5 14"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
    listy: '<rect x="7" y="3" width="13" height="16" rx="1.5"/><path d="M4 7v12.5A1.5 1.5 0 0 0 5.5 21H16"/><path d="M10.5 8h6M10.5 12h6"/>',
    vlajka: '<path d="M5 21.5V3.5"/><path d="M5 4.5c4-2.5 8 2 14 0v9c-6 2-10-2.5-14 0"/>',
    tisk: '<path d="M7 8.5V3h10v5.5"/><rect x="3" y="8.5" width="18" height="8.5" rx="1.5"/><path d="M7 14h10v7H7z"/>',
    oko: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    kontrola: '<path d="M3 6l1.7 1.7L8 4.4M3 13l1.7 1.7L8 11.4M3 20l1.7 1.7L8 18.4"/><path d="M11.5 6.5h9M11.5 13.5h9M11.5 20.5h9"/>',
    otaznik: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 1 1 3.7 2.7c-.8.4-1.2.9-1.2 1.8"/><path d="M12 16.8h.01"/>',
    fajfka: '<path d="M4.5 12.5l5 5 10-11"/>',
    krizek: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sipkaVpravo: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    sipkaVlevo: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    stahnout: '<path d="M12 3.5v12M7 11l5 5 5-5"/><path d="M4 20.5h16"/>',
    kopirovat: '<rect x="8.5" y="8.5" width="12" height="12" rx="1.5"/><path d="M5.5 15.5h-1A1.5 1.5 0 0 1 3 14V4.5A1.5 1.5 0 0 1 4.5 3H14a1.5 1.5 0 0 1 1.5 1.5v1"/>',
  };
  function ikona(nazev) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'ikona');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.innerHTML = IKONY[nazev] || '';
    return s;
  }
  /** Tlačítko s ikonou a textem v .popisek. */
  function tlacitko(text, nazevIkony, rodic, trida = '') {
    const b = h('button', { type: 'button', class: trida || null }, rodic);
    if (nazevIkony) { b.classList.add('s-ikonou'); b.appendChild(ikona(nazevIkony)); }
    h('span', { class: 'popisek', text }, b);
    return b;
  }
  /** Tlačítko, které otevírá nástroj: oranžové, s ikonou; text je v .popisek (mění se přes popisek()). */
  const tlacitkoNastroje = (text, nazevIkony, rodic, trida = '') => tlacitko(text, nazevIkony, rodic, ('nastroj ' + trida).trim());
  const popisek = (b, text) => { b.querySelector('.popisek').textContent = text; };

  /** Text pro čtečku: oblast role=status je v okně nebo na stránce předem prázdná a text přijde až v dalším kroku, jinak by ho
      čtečka nemusela ohlásit. */
  function proCtecku(kam, text) {
    const o = kam.querySelector(':scope > .ctecka') || h('div', { class: 'sr ctecka no-print', role: 'status' }, kam);
    clearTimeout(proCtecku.t);
    o.textContent = '';
    if (text) proCtecku.t = setTimeout(() => { o.textContent = text; }, 100);
  }

  let fokusPredZpravou = null;                    // odkud přišel fokus na tlačítko oznámení; po zavření se tam vrátí
  /** Krátké oznámení dole na obrazovce. akce = { text, fn } přidá tlačítko (například Vrátit zpět). */
  function zprava(text, chyba, akce) {
    const z = document.getElementById('zprava');
    clearTimeout(zprava.t);
    if (!text) {
      const mel = z.contains(document.activeElement), kam = fokusPredZpravou;
      z.hidden = true;
      z.innerHTML = '';
      if (mel) (kam && kam.isConnected && kam.offsetParent ? kam : document.getElementById('formular')).focus({ preventScroll: true });
      return;
    }
    const okna = document.querySelectorAll('dialog[open]');
    const kam = okna.length ? okna[okna.length - 1] : document.body;
    if (z.parentNode !== kam) kam.appendChild(z);
    z.innerHTML = '';
    z.hidden = false;
    z.classList.toggle('chyba', !!chyba);
    h('span', { text }, z);
    if (akce) h('button', { type: 'button', text: akce.text }, z).addEventListener('click', () => { zprava(''); akce.fn(); });
    if (chyba || akce) h('button', { type: 'button', class: 'zavrit-zpravu', 'aria-label': 'Zavřít oznámení', text: '×' }, z)
      .addEventListener('click', () => zprava(''));
    proCtecku(kam, text);
    // dokud na oznámení někdo ukazuje nebo je na jeho tlačítku fokus, nezmizí
    const odpocet = () => { zprava.t = setTimeout(() => { if (z.matches(':hover') || z.contains(document.activeElement)) odpocet(); else zprava(''); },
      chyba ? 15000 : akce ? 12000 : 6000); };
    odpocet();
  }

  let frontaPruhu = [];                           // pruhy, které čekají, až člověk odpoví na otázku
  /** Pruh nad listem s textem a tlačítky. otazka = true: než na ni člověk odpoví, další pruhy počkají ve frontě. */
  function pruh(text, tlacitka, otazka = false) {
    const box = document.getElementById('pruh');
    if (!box.hidden && box.dataset.otazka) { frontaPruhu.push([text, tlacitka, otazka]); return; }
    schovejPruh();
    if (otazka) box.dataset.otazka = '1';
    box.hidden = false;
    h('p', { text }, box);
    proCtecku(document.body, text);
    const t = h('div', { class: 'pruh-tlacitka' }, box);
    for (const b of tlacitka) {
      const el = h('button', { type: 'button', class: b.hlavni ? 'hlavni' : null, text: b.text }, t);
      el.addEventListener('click', () => {
        if (!b.zustat) { schovejPruh(); Pruvodce.zaostriObsah(); }
        if (b.akce) b.akce();
        if (!b.zustat && box.hidden && frontaPruhu.length) pruh(...frontaPruhu.shift());
      });
    }
  }
  function schovejPruh() {
    const box = document.getElementById('pruh');
    box.hidden = true;
    box.innerHTML = '';
    delete box.dataset.otazka;
    delete box.dataset.ukazka;
  }
  /** Zavře pruh i všechny, které čekají: patřily k listu, který už na stránce není. */
  function zavriPruh() { frontaPruhu = []; schovejPruh(); }

  let zrusDotaz = null;                           // odpoví na otevřený dotaz „ne“, když se list pod ním vymění za jiný
  /** Dotaz v okně stránky místo confirm(); vrátí Promise<boolean>. */
  function potvrd({ nadpis, text, ano, ne = 'Zrušit', maze = false }) {
    return new Promise((hotovo) => {
      const d = h('dialog', { class: 'no-print maly', 'aria-labelledby': 'potvrd-nadpis' }, document.body);
      h('h2', { id: 'potvrd-nadpis', text: nadpis }, d);
      if (text) h('p', { text }, d);
      const t = h('div', { class: 'dialog-tlacitka' }, d);
      const bAno = h('button', { type: 'button', class: maze ? 'hlavni maze' : 'hlavni', text: ano }, t);
      const bNe = h('button', { type: 'button', text: ne }, t);
      let odpoved = false;
      bAno.addEventListener('click', () => { odpoved = true; d.close(); });
      bNe.addEventListener('click', () => d.close());
      d.addEventListener('close', () => {
        const z = document.getElementById('zprava');
        if (d.contains(z)) document.body.appendChild(z);      // oznámení, které se mezitím přesunulo do dotazu, s ním nezmizí
        d.remove();
        zrusDotaz = null;
        hotovo(odpoved);
      });
      zrusDotaz = () => { hotovo(false); d.close(); };
      d.showModal();
      (maze ? bNe : bAno).focus();
    });
  }

  /** Zkopíruje text do schránky; v prohlížeči bez přístupu ke schránce zkusí starší postup. Vrátí true/false. */
  async function doSchranky(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* zkusí se execCommand */ }
    const kam = document.querySelector('dialog[open]') || document.body;
    const ta = h('textarea', { class: 'sr', readonly: true }, kam);
    ta.value = text;
    const fokus = document.activeElement;
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    if (fokus && fokus.focus) fokus.focus({ preventScroll: true });
    return ok;
  }

  /** Stáhne obsah jako soubor. */
  function stahni(obsah, nazev, typ) {
    const blob = obsah instanceof Blob ? obsah : new Blob([obsah], { type: typ });
    const a = h('a', { href: URL.createObjectURL(blob), download: nazev }, document.body);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /** Název souboru z názvu práce nebo jména: malá písmena bez diakritiky. */
  function nazevSouboru(v, pripona, co = '') {
    const zaklad = (stav[v].t.h48ld || stav[v].t.n8f9a || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return ['checklist', { q: 'kvanti', k: 'kvali', p: 'prehled' }[v], co, zaklad, new Date().toISOString().slice(0, 10)].filter(Boolean).join('-') + '.' + pripona;
  }

  const on = (udalost, fn) => { (posluchaci[udalost] = posluchaci[udalost] || []).push(fn); };
  const emit = (udalost, ...args) => { for (const fn of posluchaci[udalost] || []) fn(...args); };

  const tedMin = () => Math.round(Date.now() / 60000);
  const datum = (min) => {
    const d = new Date(min * 60000);
    return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
  };
  const cas = (min) => { const d = new Date(min * 60000); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  /** Čas s předložkou: „v 8:05“, „ve 14:20“. */
  const vCas = (min) => `${[2, 3, 4, 12, 13, 14, 20, 21, 22, 23].includes(new Date(min * 60000).getHours()) ? 've' : 'v'} ${cas(min)}`;
  const datumCas = (min) => `${datum(min)} ${vCas(min)}`;
  /** Dnešní čas jen hodinou, starší datem. */
  const kdy = (min) => (datum(min) === datum(tedMin()) ? `dnes ${vCas(min)}` : datumCas(min));
  /** Tvar podstatného jména podle počtu: tvar(3, 'pole', 'pole', 'polí') → „3 pole“. */
  const tvar = (n, jeden, dva, pet) => `${n} ${n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet}`;
  /** Text na jeden řádek, delší než n znaků zkrácený na konci slova. */
  function zkrat(t, n) {
    const s = String(t || '').trim().replace(/\s+/g, ' ');
    return s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,;:–-]+$/, '')}…` : s;
  }

  // ---------- změny stavu ----------
  const zalozene = new Set();                      // listy založené v tomto okně (vlastní, i když má člověk roli vedoucí)
  const MIMO_TEXT = ['k', 'f', 'vu', 'dn'];         // komentáře, vlajky, odložená upozornění a deník text listu nemění
  /** Čas změny je teď. U listu ze starší verze stránky, která čas poslední změny textu (zt) neznala, se při změně mimo text zapíše
      dosavadní z: novější text být nemůže. */
  function zapisCas(s, text) {
    if (!text && !s.zt) s.zt = s.z;
    s.z = tedMin();
    if (text) s.zt = s.z;
  }
  function zmenil(v, typ, id, uzivatel = true) {
    if (uzivatel) {
      if (!stav[v].i) { stav[v].i = noveId(); zalozene.add(stav[v].i); }
      zapisCas(stav[v], !MIMO_TEXT.includes(typ));
      zapisKrok(v, `${typ}:${id}`);
    }
    emit('zmena', v, typ, id);
    ulozPozdeji(v);
  }

  function nastavText(v, id, val) {
    if ((stav[v].t[id] || '') === val) return;
    if (val.length > MAX_TEXT) zprava('Text v poli je delší, než stránka uloží (200 000 znaků). Zkraťte ho, nebo část uložte jinam.', true);
    emit('pred-zmenou', v, 't', id, stav[v].t[id] || '');
    if (val) stav[v].t[id] = val; else delete stav[v].t[id];
    zmenil(v, 't', id);
  }
  function nastavCheck(v, id, ano) {
    if (stav[v].c.has(id) === ano) return;
    emit('pred-zmenou', v, 'c', id, !ano);
    if (ano) stav[v].c.add(id); else stav[v].c.delete(id);
    zmenil(v, 'c', id);
  }
  /** Příznak „chci probrat“ u bodu. */
  function nastavProbrat(v, id, ano) {
    if (stav[v].f.has(id) === ano) return;
    if (ano) stav[v].f.add(id); else stav[v].f.delete(id);
    zmenil(v, 'f', id);
  }
  function nastavDag(v, kod) {
    if (stav[v].g === kod) return;
    emit('pred-zmenou', v, 'g', 'dag', stav[v].g);
    stav[v].g = kod;
    zmenil(v, 'g', 'dag');
  }
  function nastavData(v, klic, hodnota) {
    if (JSON.stringify(stav[v][klic]) === JSON.stringify(hodnota)) return;
    stav[v][klic] = hodnota;
    zmenil(v, klic, klic);
  }

  function jePrazdny(v, s = stav[v]) {
    return !Object.keys(s.t).length && !s.c.size && !s.f.size && !s.g && !s.k.length && !DATA_KLICE.some((k) => s[k]) &&
      !Object.keys(s.cizi.t).length && !s.cizi.c.length && !Object.keys(s.cizi.x).length;
  }
  /** Má se oddíl, blok, možnost nebo bod ukázat? kdyz = [id…] ukáže se, když je zaškrtnutá aspoň jedna z možností;
      krom = { je: [id…], neni: [id…] } skryje se, když je zaškrtnuté některé „je“ a žádné „neni“. */
  function plati(v, x) {
    const c = stav[v].c;
    if (x.kdyz && !x.kdyz.some((id) => c.has(id))) return false;
    if (x.krom && x.krom.je.some((id) => c.has(id)) && !(x.krom.neni || []).some((id) => c.has(id))) return false;
    return true;
  }
  /** Prediktory v Měření: když podmínky vytváří výzkum sám (experiment, kvaziexperiment, intervence), nemusí tam být co psát. */
  function nepovinny(v, id) {
    const c = stav[v].c, t = stav[v].t, pole = ['sfznq', 'axcqp'];
    return v === 'q' && pole.includes(id) && !pole.some((x) => (t[x] || '').trim()) && ['mbq2m', 'qze4h', (D.role.q || {})['design-intervence']].some((x) => c.has(x));
  }
  /** Všechna id uvnitř oddílu, bloku nebo prvku. */
  function idUvnitr(x) {
    if (x.bloky) return [...x.bloky.flatMap(idUvnitr), ...x.body.map((b) => b.id)];
    if (x.prvky) return x.prvky.flatMap(idUvnitr);
    if (x.radky && x.b === 'mrizka') return x.radky.flatMap((r) => r.pole.map((p) => p.id));
    return x.id ? [x.id] : [];
  }
  const maObsah = (v, x) => idUvnitr(x).some((id) => stav[v].t[id] || stav[v].c.has(id) || stav[v].f.has(id) ||
    (prvky[v].get(id).k === 'dag' && stav[v].g) || stav[v].k.some((k) => (k.a === id || k.a === `r-${id}`) && !k.z)) ||
    !!(x.bloky && stav[v].k.some((k) => k.a === `o-${x.id}` && !k.z));
  /** Vyplněné se neschovává, ani když podmínka přestane platit. */
  const viditelny = (v, x) => plati(v, x) || maObsah(v, x);
  // id prvku → oddíl, blok a prvek, na kterých záleží, jestli k označenému designu patří
  const mista = Object.fromEntries(VERZE.map((v) => [v, new Map(D.listy[v].oddily.flatMap((o) => [
    ...o.bloky.flatMap((b) => (b.prvky ? b.prvky.flatMap((x) => idUvnitr(x).map((id) => [id, [o, b, x]])) : idUvnitr(b).map((id) => [id, [o, b]]))),
    ...o.body.map((x) => [x.id, [o, x]])]))]));
  /** Patří prvek k označenému designu? (viditelny vrátí true i pro vyplněné pole, které k němu už nepatří) */
  const patri = (v, id) => (mista[v].get(id) || []).every((x) => plati(v, x));
  /** Nadpisy oddílů, ve kterých je vyplněné něco, co k označenému designu nepatří. */
  const mimoDesign = (v) => D.listy[v].oddily.filter((o) => idUvnitr(o).some((id) => !patri(v, id) &&
    (stav[v].t[id] || stav[v].c.has(id) || (prvky[v].get(id).k === 'dag' && stav[v].g)))).map((o) => o.nadpis);

  const jeUkazka = (v) => UKAZKY.includes(stav[v].i);

  // ---------- kroky zpět a znovu (jen v paměti stránky, pro každou verzi zvlášť) ----------
  const kroky = Object.fromEntries(VERZE.map((v) => [v, { zpet: [], znovu: [], ted: '', klic: '', kdy: 0 }]));
  const otisk = (v) => JSON.stringify(doObjektu(v));
  const MAX_KROKU = 80;
  let hromada = null;                              // { v, n } během najednou(): všechny změny jsou jeden krok
  function zapisKrok(v, klic) {
    const k = kroky[v], ted = otisk(v), t = Date.now();
    const dalsi = hromada && hromada.v === v && hromada.n++ > 0;
    // psaní do jednoho pole bez delší pauzy je jeden krok
    if (!dalsi && !(klic.startsWith('t:') && klic === k.klic && t - k.kdy < 2500)) {
      k.zpet.push(k.ted || JSON.stringify({ l: D.verze, d: v }));
      if (k.zpet.length > MAX_KROKU) k.zpet.shift();
    }
    k.znovu = [];
    k.ted = ted;
    k.klic = klic;
    k.kdy = t;
    emit('kroky', v);
  }
  /** Po načtení jiného listu se kroky počítají znovu; ponechat = true přidá načtení jako krok (vymazání, obnovení verze). */
  function novyZaklad(v, ponechat) {
    const k = kroky[v];
    if (!ponechat) k.zpet = [];
    else if (k.ted) { k.zpet.push(k.ted); if (k.zpet.length > MAX_KROKU) k.zpet.shift(); }
    k.znovu = [];
    k.ted = otisk(v);
    k.klic = '';
    emit('kroky', v);
  }
  function krok(smer) {
    const v = aktivni, k = kroky[v];
    const odkud = smer < 0 ? k.zpet : k.znovu, kam = smer < 0 ? k.znovu : k.zpet;
    if (!odkud.length) return false;
    const pred = stav[v];
    kam.push(k.ted || otisk(v));
    const cil = odkud.pop();
    stav[v] = zObjektu(JSON.parse(cil));
    if (!stav[v].i && !UKAZKY.includes(pred.i)) stav[v].i = pred.i;       // vrácení až k prázdnému listu nezakládá jiný list
    k.ted = cil;
    k.klic = '';
    const { zmeny } = casZmeny(v, pred);
    emit('nacteno', v);
    emit('kroky', v);
    ulozPozdeji(v);
    const prvni = [...zmeny.keys()][0];
    emit('krok', v, prvni || null);
    return true;
  }
  /** Po vrácení kroku: čas změny je teď. Bez toho by druhá strana považovala vrácený text za starší. Vrátí rozdíl proti stavu pred. */
  function casZmeny(v, pred) {
    const r = rozdil(v, pred, stav[v]);
    zapisCas(stav[v], r.zmeny.size || r.nastroje.some((k) => !MIMO_TEXT.includes(k)));
    return r;
  }
  /** Provede změny ve fn() jako jeden krok zpět. Vrátí funkci, která vezme zpátky právě tyto změny, i když člověk mezitím udělal
      něco jiného nebo přepnul verzi; co od té doby sám přepsal, nechá být. Pro „Vrátit zpět“ v oznámení. */
  function najednou(v, fn, psani = '') {
    const pred = JSON.parse(otisk(v)), vnejsi = hromada;
    // psaní těsně předtím zůstane samostatným krokem; psaní do téhož místa bez delší pauzy (psani = jeho jméno) je krok jeden
    if (!vnejsi) { hromada = { v, n: psani && kroky[v].klic === psani && Date.now() - kroky[v].kdy < 2500 ? 1 : 0 }; kroky[v].klic = ''; }
    try { fn(); } finally { if (!vnejsi) hromada = null; }
    kroky[v].klic = psani;
    const po = JSON.parse(otisk(v));
    let hotovo = false;
    return () => { if (hotovo) return false; hotovo = true; return vezmiZpet(v, pred, po); };
  }
  function vezmiZpet(v, pred, po) {
    const cil = JSON.parse(otisk(v)), stejne = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    if ((cil.i || '') !== (po.i || '')) { zprava('Vrátit to nejde, na stránce je teď jiný list.', true); return false; }
    let nechano = 0, vraceno = 0;
    const slovnik = (a, b, c) => {                 // a = před, b = po, c = teď; vrátí c bez změn mezi a a b
      const out = { ...c };
      for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (stejne(a[id], b[id])) continue;
        if (!stejne(b[id], c[id])) { nechano++; continue; }
        vraceno++;
        if (a[id] === undefined) delete out[id]; else out[id] = a[id];
      }
      return out;
    };
    cil.t = slovnik(pred.t || {}, po.t || {}, cil.t || {});
    for (const k of ['c', 'f']) {
      const mnozina = (o) => Object.fromEntries((o[k] || '').match(/.{5}/g)?.map((id) => [id, 1]) || []);
      cil[k] = Object.keys(slovnik(mnozina(pred), mnozina(po), mnozina(cil))).sort().join('');
    }
    const komentare = (o) => Object.fromEntries((o.k || []).map((x) => [x.i, x])), sm = (o) => Object.fromEntries((o.sm || []).map((i) => [i, 1]));
    const kk = slovnik(komentare(pred), komentare(po), komentare(cil)), poradi = [...(pred.k || []), ...(cil.k || [])].map((x) => x.i);
    cil.k = [...new Set(poradi)].filter((i) => kk[i]).map((i) => kk[i]);
    cil.sm = Object.keys(slovnik(sm(pred), sm(po), sm(cil)));
    const zbytek = (o) => Object.fromEntries(['g', ...DATA_KLICE].filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    const z = slovnik(zbytek(pred), zbytek(po), zbytek(cil));
    for (const k of ['g', ...DATA_KLICE]) if (z[k] === undefined) delete cil[k]; else cil[k] = z[k];
    if (nechano && !vraceno) { zprava('Vrátit už to nejde, mezitím jste to změnil/a.', true); return false; }
    if (pred.i && pred.i !== po.i) cil.i = pred.i;           // vymazaná ukázka je po vrácení zase ukázka
    const zacatek = stav[v];
    stav[v] = zObjektu(cil);
    const { zmeny } = casZmeny(v, zacatek);
    zapisKrok(v, 'vratit');
    emit('nacteno', v);
    ulozPozdeji(v);
    const prvni = [...zmeny.keys()][0];
    if (v === aktivni) emit('krok', v, prvni || null);
    if (nechano) zprava('Vráceno. Co jste mezitím přepsal/a, zůstalo.');
    return true;
  }
  const lzeZpet = (v = aktivni) => kroky[v].zpet.length > 0;
  const lzeZnovu = (v = aktivni) => kroky[v].znovu.length > 0;

  // ---------- odkaz: JSON → deflate-raw → base64url ----------
  const b64url = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64url = (s) => {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  };
  /** Prožene data proudem; nad max bajtů skončí chybou (podvržený odkaz by jinak zahltil prohlížeč). */
  async function proud(bytes, stream, max = Infinity) {
    const cti = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const kusy = [];
    let n = 0;
    for (;;) {
      const { done, value } = await cti.read();
      if (done) break;
      n += value.length;
      if (n > max) { cti.cancel(); throw new Error('příliš velké'); }
      kusy.push(value);
    }
    const out = new Uint8Array(n);
    let i = 0;
    for (const k of kusy) { out.set(k, i); i += k.length; }
    return out;
  }
  /** Najde v textu možné kódy listu: celý odkaz i s okolním textem, tečkou nebo závorkou za ním, zalomený odkaz i samotný kód. */
  function najdiKody(vlozeno) {
    let t = String(vlozeno || '').trim();
    try { t = decodeURIComponent(t); } catch (_) { /* text se samostatným % */ }
    const i = t.indexOf('#');
    if (i >= 0) t = t.slice(i + 1);
    // kód do prvního bílého znaku; zalomený do prvního prázdného řádku; zalomený i s prázdnými řádky
    const bezUvozeni = t.replace(/^[ \t]*(>[ \t]*)+/gm, '');
    const moznosti = [t, bezUvozeni.split(/\r?\n[ \t]*\r?\n/)[0].replace(/\s+/g, ''), bezUvozeni.replace(/[\r\n\t]+/g, '')]
      .map((x) => (x.match(/^\s*([01][A-Za-z0-9_-]{8,})/) || [])[1]).filter(Boolean);
    return [...new Set(moznosti)];
  }
  /** První z možných kódů, který jde přečíst: { kod, o }, nebo null. */
  async function prectiKod(vlozeno) {
    for (const kod of najdiKody(vlozeno)) { try { return { kod, o: await dekoduj(kod) }; } catch (_) { /* zkusí se další */ } }
    return null;
  }

  /** Stav jedné verze jako prostý objekt (klíče co nejkratší kvůli délce odkazu). */
  function doObjektu(v, s = stav[v]) {
    const o = { l: D.verze, d: v };
    if (s.i) o.i = s.i;
    if (s.z) o.z = s.z;
    if (s.zt) o.zt = s.zt;
    if (s.puvod) o.pv = s.puvod;                   // číslo verze stránky, ve které list vznikl; vysvětlení převodu uvidí i ten, komu se list vrátí
    const t = { ...s.cizi.t, ...s.t };
    if (Object.keys(t).length) o.t = t;
    const c = [...s.c, ...s.cizi.c].sort();
    if (c.length) o.c = c.join('');
    if (s.f.size) o.f = [...s.f].sort().join('');
    if (s.g) o.g = s.g;
    if (s.k.length) o.k = s.k;
    if (s.sm.length) o.sm = s.sm;
    for (const k of DATA_KLICE) if (s[k]) o[k] = s[k];
    return { ...s.cizi.x, ...o };
  }

  const text = (x, max = MAX_TEXT) => (typeof x === 'string' ? x : x === null || x === undefined ? '' : String(x)).slice(0, max);
  const cisloNebo0 = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  /** Komentář k celému řádku se hlásí k jeho první možnosti (r-<id>). Když ji nová verze listu přesunula, najde řádek, kde je teď. */
  function kotvaRadku(v, a) {
    const id = a.startsWith('r-') && a.slice(2);
    if (!id || !prvky[v].has(id)) return a;
    for (const o of D.listy[v].oddily) for (const b of o.bloky) {
      if (b.b === 'radek' && b.prvky.some((x) => x.id === id)) return b.popisek ? `r-${b.prvky.find((x) => x.id).id}` : id;
    }
    return a;
  }
  /** Komentář z odkazu: jen známé klíče a správné typy (odkaz mohl vzniknout kdekoli). */
  function komentar(x) {
    if (!x || typeof x !== 'object') return null;
    const c = { i: text(x.i, 40) || noveId(6), a: text(x.a, 40) || '*', n: text(x.n, 120), r: x.r === 'v' ? 'v' : 'a', t: cisloNebo0(x.t),
      u: cisloNebo0(x.u), x: text(x.x), z: [0, 1, 2, 3].includes(x.z) ? x.z : 0,
      o: (Array.isArray(x.o) ? x.o : []).slice(0, 200).filter((o) => o && typeof o === 'object')
        .map((o) => ({ i: text(o.i, 40) || noveId(6), n: text(o.n, 120), r: o.r === 'v' ? 'v' : 'a', t: cisloNebo0(o.t), x: text(o.x) })) };
    if (typeof x.s === 'string') c.s = text(x.s);
    return c;
  }

  function zObjektu(o) {
    const v = o.d, s = prazdny();
    const ids = prvky[v];
    s.puvod = cisloNebo0(o.pv) || (cisloNebo0(o.l) < D.verze ? cisloNebo0(o.l) : 0);       // list ze starší verze stránky (viz prevod.js)
    s.i = text(o.i, 40);
    s.z = cisloNebo0(o.z);
    s.zt = cisloNebo0(o.zt);                      // poslední změna textu; z je poslední změna čehokoli, i komentářů
    const t = { ...(o.t && typeof o.t === 'object' ? o.t : {}) };
    // pole, která byla na listu v28 na dvou řádcích: druhý řádek se připojí k prvnímu
    for (const [stare, nove] of Object.entries((D.pripojit || {})[v] || {})) {
      if (!t[stare]) continue;
      t[nove] = [t[nove], t[stare]].filter(Boolean).join('\n');
      delete t[stare];
    }
    for (const [id, val] of Object.entries(t)) {
      if (!text(val)) continue;
      if (ids.has(id) && ['field', 'input'].includes(ids.get(id).k)) s.t[id] = text(val); else s.cizi.t[id] = text(val);
    }
    const c = text(o.c);
    for (let i = 0; i + 5 <= c.length; i += 5) {
      const id = c.slice(i, i + 5);
      if (ids.has(id) && ids.get(id).k === 'check') s.c.add(id); else s.cizi.c.push(id);
    }
    const f = text(o.f);
    for (let i = 0; i + 5 <= f.length; i += 5) if (ids.has(f.slice(i, i + 5))) s.f.add(f.slice(i, i + 5));
    s.g = text(o.g, 50000);
    s.k = (Array.isArray(o.k) ? o.k : []).slice(0, 1000).map(komentar).filter(Boolean);
    for (const k of s.k) k.a = ((D.pripojit || {})[v] || {})[k.a] || kotvaRadku(v, k.a);
    s.sm = (Array.isArray(o.sm) ? o.sm : []).map((x) => text(x, 40)).slice(-200);
    for (const k of DATA_KLICE) s[k] = o[k] && typeof o[k] === 'object' ? o[k] : null;
    for (const [k, val] of Object.entries(o)) if (!ZNAME_KLICE.has(k)) s.cizi.x[k] = val;   // data z novější verze stránky
    return s;
  }

  /** Zakóduje verzi v; dalsi = verze listu, které se do odkazu přidají (klíč o). */
  async function zakoduj(v, s, dalsi = []) {
    const o = doObjektu(v, s);
    if (dalsi.length) o.o = dalsi.length === 1 ? doObjektu(dalsi[0]) : dalsi.map((x) => doObjektu(x));
    const bytes = new TextEncoder().encode(JSON.stringify(o));
    if (typeof CompressionStream === 'function') return '1' + b64url(await proud(bytes, new CompressionStream('deflate-raw')));
    return '0' + b64url(bytes);
  }
  /** Bez komprese, zato hned: pro zavření stránky dřív, než doběhne odložené uložení. */
  const zakodujHned = (v) => '0' + b64url(new TextEncoder().encode(JSON.stringify(doObjektu(v))));

  async function dekoduj(hash) {
    const fmt = hash[0], data = unb64url(hash.slice(1)), max = 4e6;
    let bytes;
    if (fmt === '1') bytes = await proud(data, new DecompressionStream('deflate-raw'), max);
    else if (fmt === '0' && data.length <= max) bytes = data;
    else throw new Error('neznámý formát nebo příliš velké');
    const o = JSON.parse(new TextDecoder().decode(bytes));
    if (!o || !VERZE.includes(o.d)) throw new Error('chybí verze listu');
    // další verze v klíči o: jedna (objekt) nebo víc (pole); normalizuje se na pole
    o.o = (Array.isArray(o.o) ? o.o : o.o ? [o.o] : []).filter((x) => x && VERZE.includes(x.d) && x.d !== o.d);
    if (!o.o.length) delete o.o;
    return o;
  }
  /** Z odkazu (i z odkazu na víc verzí) vybere část pro verzi v; když ji nemá, vrátí první verzi. */
  const castPro = (o, v) => (o.d !== v && o.o && o.o.find((x) => x.d === v)) || o;

  function nastavStav(v, s, oznamitVerzi = true, jakoKrok = false) {
    stav[v] = s;
    novyZaklad(v, jakoKrok);
    const nezarazeno = Object.keys(s.cizi.t).length + s.cizi.c.length;
    if (oznamitVerzi && nezarazeno && !s.puvod) {
      zprava(`Odkaz vznikl z jiné verze listu. Počet vyplněných položek, které tady nemají své místo: ` +
        `${nezarazeno}. V odkazu zůstávají.`, true);
    }
    emit('nacteno', v);
  }

  // ---------- úložiště prohlížeče ----------
  // Ukládá se až po potvrzení oznámení v úvodním okně (klíč POTVRZENI). Ukládání je nezbytné pro funkci, kterou uživatel
  // používá (rozpracovaný list), proto se nedá odmítnout, jen vzít na vědomí. Nová verze oznámení = nový klíč.
  const POTVRZENI = 'uvod-v4';
  let potvrzenoTed = false;                         // platí i v prohlížeči bez úložiště, jinak by se okno otevíralo dokola
  const potvrzeno = () => { if (potvrzenoTed) return true; try { return !!localStorage.getItem(LS + POTVRZENI); } catch (_) { return false; } };
  const potvrdUvod = () => { potvrzenoTed = true; try { localStorage.setItem(LS + POTVRZENI, '1'); } catch (_) { /* bez localStorage */ } };
  const lsGet = (k) => { try { return localStorage.getItem(LS + k); } catch (_) { return null; } };
  const lsJson = (k, jinak) => { try { return JSON.parse(lsGet(k)) || jinak; } catch (_) { return jinak; } };
  const lsDel = (k) => { try { localStorage.removeItem(LS + k); } catch (_) { /* bez localStorage */ } };
  /** Zapíše do úložiště; když je plné, uvolní starší verze listů (uvolnit = false: nechá je být) a zkusí to znovu.
      Vrátí, jestli se to povedlo. */
  function lsSet(k, val, uvolnit = true) {
    if (!potvrzeno()) return false;
    for (let pokus = 0; pokus < 6; pokus++) {
      try { localStorage.setItem(LS + k, val); return true; } catch (_) { if (!uvolnit || !uvolniMisto(k)) return false; }
    }
    return false;
  }
  let hlasenoUvolneni = false;
  function uvolniMisto(krome) {
    try {
      // poslední verze vymazaného listu je jeho jediná kopie, ta zůstává
      const postradatelne = (x) => JSON.parse(localStorage.getItem(x)).length > 1 || localStorage.getItem(x.replace(':hist:', ':list:'));
      const hist = Object.keys(localStorage).filter((x) => x.startsWith(LS + 'hist:') && x !== LS + krome && postradatelne(x))
        .sort((a, b) => localStorage.getItem(b).length - localStorage.getItem(a).length);
      if (!hist.length) return false;
      const z = JSON.parse(localStorage.getItem(hist[0]));
      if (z.length > 1) localStorage.setItem(hist[0], JSON.stringify(z.slice(Math.ceil(z.length / 2)))); else localStorage.removeItem(hist[0]);
      if (!hlasenoUvolneni) {
        hlasenoUvolneni = true;
        setTimeout(() => zprava('Úložiště prohlížeče je plné, proto se smazala část starších verzí listů. Místo uvolníte v okně Všechny listy.', true), 1500);
      }
      return true;
    } catch (_) { return false; }
  }

  // přehled listů v tomto prohlížeči: { id: { d, j jméno, n název, st stav práce, k otevřené komentáře, z změna, zk čas a zh otisk
  // zkopírovaného odkazu, pr z které verze stránky list je, ptat 1 = v listu je text z odkazu, aniž ho člověk vybral } }
  const meta = () => lsJson('meta', {});
  const akt = () => lsJson('akt', {});
  function nastavAkt(v, i) { const a = akt(); if (i) a[v] = i; else delete a[v]; lsSet('akt', JSON.stringify(a)); }
  /** Zapamatuje si, že list vznikl ve starší verzi stránky (pr); 0 = vysvětlení už člověk zavřel. */
  function zapisPuvod(s) {
    const m = meta();
    if (!s.puvod || !s.i || UKAZKY.includes(s.i) || (m[s.i] && m[s.i].pr !== undefined)) return;
    m[s.i] = { ...(m[s.i] || {}), pr: s.puvod };
    lsSet('meta', JSON.stringify(m));
  }
  const STAVY_PRACE = ['bzpar', 'jlxr3', 'ni6v0', 'z6bft'];
  function zapisMeta(v, s = stav[v], dalsi = {}) {
    if (!s.i || UKAZKY.includes(s.i)) return;
    const m = meta();
    const st = STAVY_PRACE.filter((id) => s.c.has(id)).pop();
    m[s.i] = { ...(m[s.i] || {}), prazdny: undefined, d: v, j: (s.t.h48ld || '').trim().slice(0, 80), n: (s.t.n8f9a || '').trim().slice(0, 160),
      st: st && prvky[v].get(st) ? prvky[v].get(st).text : '', k: s.k.filter((c) => !c.z).length, z: s.z,
      ...(dalsi.zk ? { zh: kratkyOtisk(obsah(v, s)) } : {}), ...dalsi };
    lsSet('meta', JSON.stringify(m));
  }

  // ---------- ukládání: odkaz v adresním řádku, úložiště, snímek „viděno“ ----------
  const cekaji = new Set();
  let ulozCasovac = null;
  let zapsano = {};                                 // id listu → kód, o kterém tohle okno ví, že je v úložišti
  let stavUlozeni = { typ: '', kdy: 0 };            // '' nic, 'ceka', 'ulozeno', 'chyba', 'ukazka'
  const neulozeno = () => VERZE.some((v) => !jePrazdny(v) && nezapsane.has(stav[v].i));
  let hlasenaChyba = false;
  function nastavUlozeni(typ) {
    if (typ === 'ulozeno' && neulozeno()) typ = 'chyba';      // jiná verze listu se uložila, některá ale ne
    stavUlozeni = { typ, kdy: tedMin() };
    emit('ulozeni', stavUlozeni);
    if (typ === 'ulozeno') hlasenaChyba = false;
    if (typ !== 'chyba' || hlasenaChyba) return;
    hlasenaChyba = true;
    zprava('Do prohlížeče se nedaří ukládat. Zkopírujte si odkaz, jinak se změny ztratí.', true, { text: 'Zkopírovat odkaz', fn: zkopirujOdkaz });
  }
  /** Zapíše kód listu do úložiště a zapamatuje si, že ho zapsalo tohle okno. Kvůli velkému cizímu listu se místo neuvolňuje. */
  function zapisKod(i, kod, uvolnit = kod.length < VELKY) {
    const ok = lsSet('list:' + i, kod, uvolnit);
    if (ok) { zapsano[i] = kod; nezapsane.delete(i); } else nezapsane.add(i);
    return ok;
  }

  /** Kód listu, který naposledy přišel od druhé strany. */
  const zapisZaklad = (i, kod) => lsSet('zaklad:' + i, kod, kod.length < VELKY);

  function ulozPozdeji(v) {
    cekaji.add(v);
    clearTimeout(ulozCasovac);
    ulozCasovac = setTimeout(ulozVse, 500);
    nastavUlozeni(jeUkazka(v) ? 'ukazka' : 'ceka');
  }
  async function ulozCekajici() {
    clearTimeout(ulozCasovac);
    ulozCasovac = null;
    const verze = VERZE.filter((v) => cekaji.has(v) || (!jePrazdny(v) && nezapsane.has(stav[v].i)));      // co se neuložilo, zkusí znovu
    cekaji.clear();
    for (const v of verze) await ulozList(v);
  }
  async function ulozVse() { await ulozCekajici(); await obnovAdresu(); }
  /** Uloží jednu verzi hned (i když se nic nezměnilo) a obnoví odkaz v adresním řádku. */
  async function ulozHned(v = aktivni) { cekaji.add(v); await ulozVse(); }

  async function ulozList(v) {
    const s = stav[v];
    if (jeUkazka(v)) { nastavUlozeni('ukazka'); return; }
    if (!potvrzeno()) return;
    if (jePrazdny(v)) {
      if (s.i && lsGet('list:' + s.i)) {
        lsDel('list:' + s.i);
        const m = meta();
        if (verzeListu(s.i).length && m[s.i]) { m[s.i].prazdny = 1; m[s.i].z = tedMin(); lsSet('meta', JSON.stringify(m)); } else smazList(s.i);
      }
      nastavUlozeni('');
      return;
    }
    if (!s.i) s.i = noveId();
    const kod = await zakoduj(v);
    if (stav[v] !== s) return;                      // mezitím se načetl jiný list
    ulozKod(v, s, kod);
  }
  function ulozKod(v, s, kod) {
    const dosud = lsGet('list:' + s.i);
    if (dosud && dosud !== kod && dosud !== zapsano[s.i]) {
      // první změna od otevření stránky, nebo list mezitím uložilo jiné okno
      pridejVerzi(s.i, dosud, zapsano[s.i] ? 'změna z jiného okna' : 'před úpravami');
      if (zapsano[s.i]) zprava('Tento list se mezitím změnil v jiném okně prohlížeče. Verzi z jiného okna najdete ve Starších verzích.');
    }
    const ok = zapisKod(s.i, kod, !!dosud || zalozene.has(s.i) || kod.length < VELKY);
    if (ok) {
      zapisMeta(v, s, nerozhodnute.get(s.i) === null ? { ptat: 1 } : {});
      lsSet('videno:' + s.i, JSON.stringify({ t: tedMin(), s: kod }), kod.length < VELKY);
      videnoKlic = null;                            // vlastní uložení je novější než stav při otevření odkazu
      const a = akt()[v];
      if (a !== s.i && (zalozene.has(s.i) || (!(a && lsGet('list:' + a)) && !jsemVedouci()))) nastavAkt(v, s.i);
    } else if (dosud) zapsano[s.i] = dosud;
    nastavUlozeni(ok ? 'ulozeno' : 'chyba');
  }

  let adresa = 0;
  let oteviraSe = null;                             // odkaz, který se právě načítá; do té doby se adresa nepřepisuje
  // kód listu na stránce i s listy, které s ním přišly v jednom odkazu (pro zkopírovaný odkaz), a stav listu, ke kterému patří
  let kSdileni = { v: '', kod: '', ted: '' };
  const odkazListu = () => location.href.split('#')[0] + '#' + (kSdileni.v === aktivni ? kSdileni.kod : '');
  /** Kód samotného listu na stránce; '' když se poslední změna ještě ukládá nebo když je v odkazu víc listů. */
  const kodListu = (v) => (kSdileni.v === v && !spoluS(v).length && kSdileni.ted === otisk(v) ? kSdileni.kod : '');
  async function obnovAdresu() {
    const ja = ++adresa, v = aktivni, prazdna = jePrazdny(v), dalsi = prazdna ? [] : spoluS(v), ted = otisk(v);
    const kod = prazdna ? '' : await zakoduj(v, undefined, dalsi);
    // listy, které se nepodařilo uložit, drží jen adresa: nese i ty, které teď na stránce nejsou vidět
    const navic = VERZE.filter((x) => x !== v && !dalsi.includes(x) && !jePrazdny(x) && nezapsane.has(stav[x].i));
    const vse = !navic.length ? kod : prazdna ? await zakoduj(navic[0], undefined, navic.slice(1)) : await zakoduj(v, undefined, [...dalsi, ...navic]);
    if (ja !== adresa || v !== aktivni || oteviraSe) return;
    kSdileni = { v, kod, ted };
    posledniHash = vse;
    zapisAdresu();
  }
  /** Zapíše do adresy poslední kód a k němu do historie: vlastni = listy, u kterých smí po obnovení stránky platit novější verze
      z prohlížeče (adresu napsala stránka a o textu se nerozhoduje), spolu = co se posílá v jednom odkazu, ptat = { i, kod } odkaz,
      na jehož text se stránka po obnovení zeptá znovu. */
  function zapisAdresu() {
    const ids = VERZE.map((x) => stav[x].i).filter(Boolean), vlastni = ids.filter((i) => !nerozhodnute.has(i));
    const i = ids.find((x) => nerozhodnute.get(x)), ptat = i && { i, kod: nerozhodnute.get(i) };
    try { history.replaceState({ vlastni, spolu: [...spolu], ptat }, '', location.pathname + location.search + (posledniHash ? '#' + posledniHash : '')); } catch (_) { /* limit prohlížeče */ }
  }

  /** Zavření nebo skrytí stránky dřív, než doběhne odložené uložení. */
  function ulozPriOdchodu() {
    emit('odchod');                                 // nástroje dopíšou rozdělanou práci do stavu
    if (!potvrzeno()) return;
    for (const v of cekaji) if (!jePrazdny(v) && !jeUkazka(v) && stav[v].i) ulozKod(v, stav[v], zakodujHned(v));
    oznacVideno();
  }

  // ---------- starší verze listu ----------
  const KOPIE = 'zkopírovaný odkaz', CIZI_TEXT = 'text ';      // „text z odkazu“, „text ze souboru“: znění, které psal někdo jiný
  /** Uloží starší verzi listu. Verze, která už tam je, se jen přesune na konec. Zkopírované odkazy se vyřazují naposled: podle nich
      stránka pozná, že druhá strana text listu neměnila. ptatSe = verze se ukládá jen kvůli otázce, který text zůstane (klíč n):
      odkaz z ní vzniknout nemohl, společným základem proto není. */
  function pridejVerzi(i, kod, popis, ptatSe = false) {
    const vse = lsJson('hist:' + i, []), stejna = vse.find((x) => x.s === kod), z = vse.filter((x) => x !== stejna);
    const kopie = stejna && stejna.p === KOPIE;                  // u zkopírovaného odkazu zůstane čas, kdy se kopíroval
    z.push({ t: kopie && popis !== KOPIE ? stejna.t : tedMin(), p: kopie ? KOPIE : popis, s: kod, ...(ptatSe && (!stejna || stejna.n) ? { n: 1 } : {}) });
    while (z.length > MAX_HISTORIE) z.splice(Math.max(0, z.slice(0, -1).findIndex((x) => x.p !== KOPIE)), 1);
    lsSet('hist:' + i, JSON.stringify(z));
  }
  const verzeListu = (i) => lsJson('hist:' + i, []).slice().reverse();
  /** Obnoví starší verzi; současný stav se předtím uloží mezi starší verze a jde vrátit krokem zpět. */
  async function obnovVerzi(v, kod) {
    const s = zObjektu(castPro(await dekoduj(kod), v));
    if (!jePrazdny(v) && !jeUkazka(v)) pridejVerzi(stav[v].i, await zakoduj(v), 'před obnovením starší verze');
    s.sm = [...new Set([...s.sm, ...stav[v].sm])];
    s.k = slucKomentare(s.k, stav[v].k, s.sm);
    s.z = s.zt = tedMin();
    const vrat = najednou(v, () => nastavStav(v, s, false, true));
    await ulozHned(v);
    zprava('Starší verze je obnovená, komentáře zůstaly.', false, { text: 'Vrátit zpět', fn: vrat });
  }

  // ---------- listy v prohlížeči ----------
  function listy() {
    const m = meta(), a = akt();
    return Object.entries(m).map(([i, x]) => ({ i, ...x, akt: a[x.d] === i })).sort((x, y) => (y.z || 0) - (x.z || 0));
  }
  /** List verze v se nepodařilo uložit a otevřením jiného by zmizel: zeptá se. */
  const smiOpustit = async (v) => jePrazdny(v) || !nezapsane.has(stav[v].i) || potvrd({ nadpis: 'List není uložený', ano: 'Otevřít jiný list', ne: 'Zůstat tady', maze: true,
    text: 'List, který je na stránce, se do prohlížeče nepodařilo uložit. Když otevřete jiný, zůstane jen v odkazu nebo souboru, který máte uložený jinde.' });
  async function otevriList(i, jakoSvuj = true) {
    await ulozVse();
    const kod = lsGet('list:' + i) || (verzeListu(i)[0] || {}).s;      // vymazaný list: poslední starší verze
    if (!kod) { zprava('Tento list v prohlížeči není.', true); return; }
    const o = await dekoduj(kod);
    if (!(await smiOpustit(o.d))) return;
    nerozhodnute.delete(i);
    nastavStav(o.d, zObjektu(o));
    if (jakoSvuj) nastavAkt(o.d, i);
    zavriPruh();
    prepniVerzi(o.d);
    window.scrollTo({ top: 0 });
    // co se v listu změnilo přes „Vložit víc odkazů“ od poslední návštěvy
    const nove = await odNavstevy(o.d, i);
    if (!nove || stav[o.d].i !== i) return;
    videnoKlic = { i, kod };
    const r = nove.rozdil(stav[o.d]);
    if (jeRozdil(r)) ukazZmeny(o.d, r, `${nove.od} se v listu změnilo:`); else { oznacVideno(); pripomenVyber(o.d); }
  }
  /** Klíče úložiště, které patří jednomu listu. */
  const KLICE_LISTU = ['list:', 'hist:', 'videno:', 'zaklad:', 'konzultace:', 'vu:', 'polozene:', 'odlozene:'];
  function smazList(i) {
    for (const k of KLICE_LISTU) lsDel(k + i);
    delete zapsano[i];
    const m = meta();
    const v = m[i] && m[i].d;
    delete m[i];
    lsSet('meta', JSON.stringify(m));
    if (v && akt()[v] === i) nastavAkt(v, '');
  }
  /** Prázdný list verze v; současný zůstane mezi listy v prohlížeči. */
  async function novyList(v = aktivni) {
    await ulozVse();
    if (!(await smiOpustit(v))) return;
    const pred = stav[v], mel = !jePrazdny(v) && !jeUkazka(v) && !nezapsane.has(pred.i);
    nastavAkt(v, '');
    nastavStav(v, prazdny());
    prepniVerzi(v);
    window.scrollTo({ top: 0 });
    zprava(mel ? 'Otevřel se prázdný list. Předchozí najdete v nabídce Listy a soubory.' : 'Otevřel se prázdný list.', false,
      mel ? { text: 'Otevřít předchozí', fn: () => otevriList(pred.i) } : null);
  }
  async function vymaz() {
    const v = aktivni;
    if (jePrazdny(v)) return;
    if (!jeUkazka(v)) pridejVerzi(stav[v].i, await zakoduj(v), 'před vymazáním');
    const i = stav[v].i;
    const s = prazdny();
    s.i = jeUkazka(v) ? '' : i;                     // stejný list, jen prázdný: starší verze k němu dál patří; po ukázce vlastní list
    const vrat = najednou(v, () => nastavStav(v, s, false, true));
    await ulozHned(v);
    zprava('List je prázdný.', false, { text: 'Vrátit zpět', fn: vrat });
  }
  /** Smaže z tohoto prohlížeče vše, co si stránka uložila; list v adresním řádku zůstane. */
  async function smazData() {
    if (!(await potvrd({ nadpis: 'Smazat data z tohoto prohlížeče?', ano: 'Smazat všechno', maze: true,
      text: 'Smažou se všechny listy uložené v tomto prohlížeči i jejich starší verze, jméno pro komentáře a volby. Odkazy na listy ale ' +
        'zůstanou v historii prohlížeče a jde je z ní znovu otevřít. Na sdíleném počítači proto smažte i historii prohlížeče. ' +
        `Listy v odkazech a souborech, které máte uložené jinde, zůstanou.${predchoziListy().length ? ' Listy z předchozí verze stránky zůstanou.' : ''}` }))) return;
    cekaji.clear();
    nezapsane.clear();
    clearTimeout(ulozCasovac);
    try { Object.keys(localStorage).filter((k) => k.startsWith(LS)).forEach((k) => localStorage.removeItem(k)); } catch (_) { /* */ }
    potvrzenoTed = false;
    videnoKlic = null;
    history.replaceState(null, '', location.pathname);
    location.reload();
  }

  // ---------- převzetí listů z první verze stránky (stejná adresa, jiná předpona v úložišti) ----------
  function predchoziListy() {
    try { return VERZE.filter((v) => localStorage.getItem(LS_PREDCHOZI + v)); } catch (_) { return []; }
  }
  /** Uloží listy z první verze stránky mezi listy v tomto prohlížeči. Vrátí { n: kolik jich přibylo, neslo: kolik se nevešlo,
      moje: { verze: id rozpracovaného listu } }. */
  async function prevezmiPredchozi() {
    const moje = {};
    let n = 0, neslo = 0;
    try {
      const ja = localStorage.getItem(LS_PREDCHOZI + 'ja');
      if (ja && !lsGet('ja')) lsSet('ja', ja);
      const zdroje = VERZE.map((v) => [localStorage.getItem(LS_PREDCHOZI + v), true]);
      for (const k of Object.keys(localStorage).filter((x) => x.startsWith(LS_PREDCHOZI + 'videno:'))) {
        try { zdroje.push([JSON.parse(localStorage.getItem(k)).s, false]); } catch (_) { /* poškozený snímek */ }
      }
      for (const [kod, muj] of zdroje) {
        if (!kod) continue;
        try {
          const o = await dekoduj(kod);
          const s = zObjektu(o);
          if (!s.i) s.i = idZObsahu(o.d, s);
          if (UKAZKY.includes(s.i) || jePrazdny(o.d, s)) continue;
          if (lsGet('list:' + s.i)) {               // třeba už přišel odkazem od vedoucích: sloučí se jako vložený odkaz
            const [x] = muj ? await Listy.vlozVic([{ o }]) : [];
            if (x && x.typ === 'zmeneny') n++;
            continue;
          }
          if (!lsSet('list:' + s.i, await zakoduj(o.d, s))) { neslo++; continue; }
          lsSet('videno:' + s.i, JSON.stringify({ t: tedMin(), s: kod }));
          zapisMeta(o.d, s);
          zapisPuvod(s);
          if (muj) moje[o.d] = s.i;
          n++;
        } catch (_) { /* poškozený list přeskočit */ }
      }
    } catch (_) { /* bez localStorage */ }
    return { n, neslo, moje };
  }
  async function prevzitListy() {
    await ulozVse();
    const { n, neslo, moje } = await prevezmiPredchozi();
    if (neslo) { zprava('Do prohlížeče se nedaří ukládat, listy z předchozí verze stránky se nepodařilo převzít všechny.', true); if (!n) return; }
    lsSet('prevzato', '1');
    if (!n) { zprava('Listy z předchozí verze stránky už tu jsou.'); return; }
    // na stránce se převzatý list otevře, jen když tam ještě není nic napsané (zaškrtnutý design z úvodního okna nevadí)
    const volne = Object.keys(moje).filter((v) => !Object.keys(stav[v].t).length && !stav[v].k.length && !stav[v].g && !DATA_KLICE.some((k) => stav[v][k]));
    for (const v of volne) {
      if (zalozene.has(stav[v].i) && stav[v].c.size < 2 && !stav[v].f.size) smazList(stav[v].i);      // jen design z úvodního okna: v seznamu by zbyl list bez jména
      nastavAkt(v, moje[v]);
      nastavStav(v, prazdny());
    }
    await nactiZProhlizece();
    if (volne.length) prepniVerzi(volne.includes(aktivni) ? aktivni : volne[0]);
    if (neslo) return;
    const zbyva = Object.keys(moje).find((v) => !volne.includes(v));
    zprava(`Převzato: ${tvar(n, 'list', 'listy', 'listů')}. Všechny najdete v nabídce Listy a soubory.`, false,
      !volne.length && zbyva ? { text: 'Otevřít převzatý list', fn: () => otevriList(moje[zbyva]) } : null);
  }

  // ---------- rozdíly mezi dvěma stavy (co je nového) ----------
  function rozdil(v, pred, ted) {
    const zmeny = new Map();                      // id → stará hodnota (text, true/false, kód DAGu)
    const ids = new Set([...Object.keys(pred.t), ...Object.keys(ted.t)]);
    for (const id of prvky[v].keys()) if (ids.has(id) && (pred.t[id] || '') !== (ted.t[id] || '')) zmeny.set(id, pred.t[id] || '');
    for (const id of new Set([...pred.c, ...ted.c])) if (pred.c.has(id) !== ted.c.has(id)) zmeny.set(id, pred.c.has(id));
    const dagId = [...prvky[v].values()].find((e) => e.k === 'dag');
    if ((pred.g || '') !== (ted.g || '') && dagId) zmeny.set(dagId.id, pred.g || '');
    const stare = new Map(pred.k.map((x) => [x.i, x.z])), odpovediPred = new Set(pred.k.flatMap((x) => (x.o || []).map((o) => o.i)));
    const noveOdpovedi = (x) => (x.o || []).filter((o) => !odpovediPred.has(o.i)).length;
    const noveKomentare = ted.k.reduce((n, x) => n + (stare.has(x.i) ? 0 : 1) + noveOdpovedi(x), 0);
    const poradi = [...prvky[v].keys()], misto = (x) => poradi.indexOf(x.a.replace(/^r-/, ''));
    // id komentářů, které jsou nové nebo mají novou odpověď: otevřené první, v pořadí listu
    const nove = ted.k.filter((x) => !stare.has(x.i) || noveOdpovedi(x)).sort((a, b) => !!a.z - !!b.z || misto(a) - misto(b)).map((x) => x.i);
    const vyrizene = ted.k.filter((x) => x.z && stare.has(x.i) && stare.get(x.i) !== x.z).map((x) => ({ i: x.i, z: x.z }));
    const vlajky = [...ted.f].filter((id) => !pred.f.has(id)).length;
    const nastroje = DATA_KLICE.filter((k) => JSON.stringify(pred[k]) !== JSON.stringify(ted[k]));
    return { zmeny, noveKomentare, nove, vyrizene, vlajky, nastroje };
  }
  const jeRozdil = (r) => !!(r && (r.zmeny.size || r.noveKomentare || r.vyrizene.length || r.vlajky || r.nastroje.length));

  function popisRozdilu(r) {
    const casti = [];
    const pole = [...r.zmeny.values()].filter((x) => typeof x === 'string').length;
    const body = [...r.zmeny.values()].filter((x) => typeof x === 'boolean').length;
    if (pole) casti.push(tvar(pole, 'pole', 'pole', 'polí'));
    if (body) casti.push(tvar(body, 'zaškrtnutí', 'zaškrtnutí', 'zaškrtnutí'));
    const k = r.noveKomentare;
    if (k) casti.push(tvar(k, 'nový komentář nebo odpověď', 'nové komentáře nebo odpovědi', 'nových komentářů nebo odpovědí'));
    const stavy = (z) => r.vyrizene.filter((x) => x.z === z).length;
    if (stavy(2)) casti.push(tvar(stavy(2), 'přijatý návrh', 'přijaté návrhy', 'přijatých návrhů'));
    if (stavy(3)) casti.push(tvar(stavy(3), 'odmítnutý návrh', 'odmítnuté návrhy', 'odmítnutých návrhů'));
    if (stavy(1)) casti.push(tvar(stavy(1), 'vyřešený komentář', 'vyřešené komentáře', 'vyřešených komentářů'));
    if (r.vlajky) casti.push(tvar(r.vlajky, 'nová vlajka „chci probrat“', 'nové vlajky „chci probrat“', 'nových vlajek „chci probrat“'));
    if (r.nastroje.length) casti.push(tvar(r.nastroje.length, 'nástroj', 'nástroje', 'nástrojů'));
    return casti.join(', ');
  }

  /** Tlačítko do oznámení, které ukáže první z nových komentářů. */
  const ukazKomentar = (v, nove) => (nove.length ? { text: 'Ukázat', fn: () => Komentare.ukaz(v, nove[0]) } : null);
  /** Tlačítko pruhu, které prochází místa v listu. Pruh při skoku odjede z obrazovky, další skok proto nabídne i oznámení dole. */
  function prochazej(kam) {
    let n = -1;
    const dalsi = () => {
      n = (n + 1) % kam.length;
      kam[n]();
      if (kam.length > 1) zprava(`Ukázáno ${n + 1} z ${kam.length}.`, false, n + 1 < kam.length ? { text: 'Další', fn: dalsi } : null);
    };
    return dalsi;
  }
  /** Pruh s výčtem změn. Hlavní tlačítko prochází změněná místa a za nimi nové komentáře. */
  function ukazZmeny(v, r, uvodVety) {
    emit('zmeny', v, r.zmeny);
    if (!jeRozdil(r)) return;
    const pole = r.zmeny.size, kam = [...[...r.zmeny.keys()].map((id) => () => emit('ukaz', v, id)), ...r.nove.map((i) => () => Komentare.ukaz(v, i))];
    pruh(`${uvodVety} ${popisRozdilu(r)}.${pole ? ' Změněná místa jsou v listu zvýrazněná.' : ''}`, [
      kam.length ? { text: pole ? 'Ukázat další změnu' : kam.length > 1 ? 'Ukázat další komentář' : 'Ukázat komentář', hlavni: true, zustat: true, akce: prochazej(kam) } : null,
      r.vyrizene.length ? { text: 'Ukázat vyřízené komentáře', hlavni: !kam.length, zustat: true, akce: () => emit('vyrizene', v, r.vyrizene.map((x) => x.i)) } : null,
      { text: pole ? 'Skrýt zvýraznění' : 'Rozumím', hlavni: !kam.length && !r.vyrizene.length, akce: () => { emit('zmeny', v, new Map()); oznacVideno(); } },
    ].filter(Boolean));
  }
  /** List, který v tomto prohlížeči ještě nebyl: co je nového, se říct nedá, pruh ukáže otevřené komentáře. Na telefonu a v režimu
      s průvodcem by jinak o komentářích v ostatních oddílech nikdo nevěděl. */
  function pruhKomentaru(v) {
    const otevrene = new Set(stav[v].k.filter((c) => !c.z).map((c) => c.i)), n = otevrene.size;
    if (!n) return;
    const kam = rozdil(v, prazdny(), stav[v]).nove.filter((i) => otevrene.has(i)).map((i) => () => Komentare.ukaz(v, i));      // v pořadí listu
    // „v odkazu“: ten se nemění, věta platí i potom, co člověk komentáře vyřídí
    pruh(`V odkazu ${n > 1 && n < 5 ? 'jsou' : 'je'} ${tvar(n, 'otevřený komentář', 'otevřené komentáře', 'otevřených komentářů')}.`, [
      { text: n > 1 ? 'Ukázat další komentář' : 'Ukázat komentář', hlavni: true, zustat: true, akce: prochazej(kam) },
      { text: 'Rozumím' },
    ]);
  }
  /** Poslední návštěva listu: { od: začátek věty, rozdil(ted): co je od ní nového }, nebo null. Autor/ka listu vidí jen komentáře
      a vlajky, vedoucí (iPole) i změněná pole. */
  async function odNavstevy(v, i) {
    const videno = lsJson('videno:' + i, null), pred = videno && await ctiKod(v, videno.s);
    if (!pred) return null;
    return { od: `Od vaší poslední návštěvy (${datum(videno.t)})`, rozdil: (ted, iPole = jsemVedouci()) => {
      const r = rozdil(v, pred, ted);
      return iPole ? r : { ...r, zmeny: new Map(), nastroje: [] };
    } };
  }

  function oznacVideno() {
    if (!videnoKlic) return;
    lsSet('videno:' + videnoKlic.i, JSON.stringify({ t: tedMin(), s: videnoKlic.kod }), videnoKlic.kod.length < VELKY);
    videnoKlic = null;
  }

  // ---------- slučování ----------
  function slucKomentare(a, b, smazane = []) {
    const mapa = new Map(), pryc = new Set(smazane);
    for (const x of [...a, ...b]) {
      if (pryc.has(x.i)) continue;
      const dosud = mapa.get(x.i);
      if (!dosud) { mapa.set(x.i, JSON.parse(JSON.stringify(x))); continue; }
      const novejsi = (x.u || x.t) > (dosud.u || dosud.t) ? x : dosud;
      const odpovedi = new Map();
      for (const o of [...(dosud.o || []), ...(x.o || [])]) odpovedi.set(o.i, o);
      mapa.set(x.i, { ...JSON.parse(JSON.stringify(novejsi)), o: [...odpovedi.values()].sort((p, q) => p.t - q.t) });
    }
    return [...mapa.values()].sort((p, q) => p.t - q.t);
  }

  /** Id listu, který ho v odkazu nemá (verze 27 a 28): odvozené z obsahu, aby stejný odkaz otevřel pokaždé stejný list. */
  function idZObsahu(v, s) {
    const t = obsah(v, s);
    let a = 0x811c9dc5, b = 0x1000193;
    for (let i = 0; i < t.length; i++) { a = Math.imul(a ^ t.charCodeAt(i), 0x01000193); b = Math.imul(b ^ t.charCodeAt(i), 0x5bd1e995); }
    return 'v' + ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 11);
  }
  /** Obsah listu k porovnání, bez časů změny; jenText = bez komentářů a dalšího, co se slučuje samo (viz doplnky). Na pořadí
      vyplňování nezáleží. */
  function obsah(v, s, jenText = false) {
    const o = doObjektu(v, s);
    for (const k of ['z', 'zt', 'l', 'pv', ...(jenText ? ['sm', ...MIMO_TEXT] : [])]) delete o[k];
    if (o.t) o.t = Object.fromEntries(Object.entries(o.t).sort(([a], [b]) => (a < b ? -1 : 1)));
    return JSON.stringify(o);
  }
  /** Krátký otisk textu (FNV-1a, 32 bitů). */
  function kratkyOtisk(t) {
    let a = 0x811c9dc5;
    for (let i = 0; i < t.length; i++) a = Math.imul(a ^ t.charCodeAt(i), 0x01000193);
    return (a >>> 0).toString(36);
  }

  // Vlajky, odložená upozornění, zápisy deníku a příprava konzultace se slučují po jednom a o textu listu nerozhodují.
  const slovnik = (x) => (x && typeof x === 'object' ? x : {});
  function doplnky(s) {
    const dn = slovnik(s.dn);
    return Object.fromEntries([...[...s.f].map((id) => ['f:' + id, 1]), ...Object.entries(slovnik(slovnik(s.vu).u)).map(([id, x]) => ['u:' + id, x]),
      ...(Array.isArray(dn.z) ? dn.z : []).filter(Boolean).map((z) => ['z:' + (z.i || JSON.stringify(z)), z]), ...(dn.k ? [['k:', dn.k]] : [])]);
  }
  function nastavDoplnky(s, d) {
    const cast = (p) => Object.entries(d).filter(([k]) => k.startsWith(p)).map(([k, x]) => [k.slice(2), x]);
    const u = cast('u:'), z = cast('z:').map(([, x]) => x);
    s.f = new Set(cast('f:').map(([id]) => id));
    s.vu = u.length ? { u: Object.fromEntries(u) } : null;
    s.dn = z.length || d['k:'] ? { ...(z.length ? { z } : {}), ...(d['k:'] ? { k: d['k:'] } : {}) } : null;
  }
  /** Co od společného základu z změnila jen jedna strana, platí; když obě, platí a (list z prohlížeče). Zápis deníku
      zmizí, jen když ho člověk smazal tady, druhá strana mu ho smazat nemůže. */
  function slucDoplnky(a, b, z) {
    const out = {}, stejne = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = stejne(a[id], z[id]) ? b[id] : a[id], platny = x === undefined && id.startsWith('z:') ? a[id] : x;
      if (platny !== undefined) out[id] = platny;
    }
    return out;
  }
  /** Uzavřený plán (pl) nezmizí, když ho má jen jedna strana, ledaže ho druhá od společného základu sama zrušila; původní znění
      polí se u stejného plánu sečtou. */
  function slucPlan(s, druhy, zaklad) {
    if (druhy.pl && (!s.pl || !s.pl.d)) { if (!(zaklad && zaklad.pl && zaklad.pl.d === druhy.pl.d)) s.pl = JSON.parse(JSON.stringify(druhy.pl)); }
    else if (druhy.pl && s.pl.d === druhy.pl.d) s.pl = { ...s.pl, z: { ...(druhy.pl.z || {}), ...(s.pl.z || {}) } };
  }

  async function ctiKod(v, kod) {
    try { return kod ? zObjektu(castPro(await dekoduj(kod), v)) : null; } catch (_) { return null; }
  }
  /** Čí text je novější: 'k' = a (z prohlížeče), 'o' = b (z odkazu), '' = z časů to nejde poznat. Starší verze stránky čas poslední
      změny textu (zt) neznaly, ví se jen to, že text není novější než z. */
  function novejsiText(a, b) {
    const x = a.zt || a.z, y = b.zt || b.z;
    if (!x || !y) return '';
    return b.zt && x < y ? 'o' : a.zt && y < x ? 'k' : '';
  }
  /** Společný základ listu v prohlížeči a listu z odkazu: z mých starších verzí a z listu, který přišel naposledy, ten, který se od
      odkazu liší nejméně; ze stejných nejstarší. Text z odkazu ani moje verze uložená kvůli otázce (n) základ nejsou. */
  async function najdiZaklad(v, zOdkazu, prijaty) {
    let nej = null, nejmin = Infinity;
    const zkus = (s) => {
      if (!s) return;
      const r = rozdil(v, s, zOdkazu), n = r.zmeny.size + r.nastroje.filter((k) => !MIMO_TEXT.includes(k)).length;
      if (n < nejmin || (n === nejmin && s.z < nej.z)) { nej = s; nejmin = n; }
    };
    for (const x of lsJson('hist:' + zOdkazu.i, [])) if (!x.n && !String(x.p).startsWith(CIZI_TEXT)) zkus(await ctiKod(v, x.s));
    zkus(prijaty);
    return nej;
  }
  /** Porovná list z prohlížeče (koncept) se stejným listem, který přišel odkazem nebo v souboru. Vrátí
      { text: čí text platí ('stejny', 'k' z prohlížeče, 'o' z odkazu, 'ptat' změnily ho obě strany), novejsi, zaklad, smazane,
        spolecne(s): list s textem s a s komentáři a doplňky z obou stran, prijmi(): zapamatuje si odkaz jako naposledy přijatý }. */
  async function porovnejPrijaty(v, koncept, zOdkazu) {
    const prijaty = await ctiKod(v, lsGet('zaklad:' + zOdkazu.i)), zaklad = await najdiZaklad(v, zOdkazu, prijaty);
    const [tk, to, tp, tz] = [koncept, zOdkazu, prijaty, zaklad].map((s) => s && obsah(v, s, true)), novejsi = novejsiText(koncept, zOdkazu);
    const text = tk === to ? 'stejny'
      : tp === to ? 'k'                             // druhá strana text od minula nezměnila
      : tp === tk && novejsi ? novejsi              // tady se od minula nezměnil: platí novější
      : tz === to ? 'k'                             // odkaz nese moji starší verzi
      : tz === tk && (novejsi === 'o' || (koncept.zt && koncept.zt === zOdkazu.zt)) ? 'o'      // text tady je pořád ten, ze kterého odkaz vznikl (práce na dvou počítačích, i v téže minutě)
      : tp !== tk ? 'ptat'
      : zOdkazu.zt || zOdkazu.z >= (prijaty.zt || prijaty.z) ? 'o' : 'k';      // odkaz ze starší verze stránky: novější je ten změněný později
    const smazane = [...new Set([...koncept.sm, ...zOdkazu.sm])], komentare = slucKomentare(koncept.k, zOdkazu.k, smazane);
    const spojene = slucDoplnky(doplnky(koncept), doplnky(zOdkazu), zaklad ? doplnky(zaklad) : {});
    const spolecne = (s) => {
      const n = zObjektu(doObjektu(v, s));
      n.k = JSON.parse(JSON.stringify(komentare));
      n.sm = [...smazane];
      nastavDoplnky(n, spojene);
      slucPlan(n, s === koncept ? zOdkazu : koncept, zaklad);
      n.puvod = koncept.puvod;                      // kdo už vysvětlení převodu zavřel, neuvidí ho znovu
      return n;
    };
    const kod = await zakoduj(v, zOdkazu);
    const prijmi = () => { if (text !== 'k' || (tp === to && zOdkazu.z >= prijaty.z)) zapisZaklad(zOdkazu.i, kod); };
    return { text, novejsi, zaklad, smazane, spolecne, prijmi };
  }

  /** Dá sloučený list na stránku a uloží ho; krokem zpět se jde vrátit k tomu, co bylo před ním. */
  function pouzijSloucene(v, s) {
    zapisCas(s, false);
    nerozhodnute.delete(s.i);
    nastavStav(v, s, false, true);
    zapisMeta(v, s, { ptat: undefined });
    ulozHned(v);
  }
  /** Člověk psal do textu z odkazu a nevybral, který text zůstane: po dalším otevření listu se dozví, kde je ten jeho. */
  function pripomenVyber(v = aktivni) {
    const { i } = stav[v];
    if (!i || !(meta()[i] || {}).ptat || nerozhodnute.has(i) || !document.getElementById('pruh').hidden) return;
    const vyrizeno = () => { if (stav[v].i === i) zapisMeta(v, stav[v], { ptat: undefined }); };
    pruh('Když jste naposledy otevřel/a odkaz na tento list, nevybral/a jste, který text zůstane. Na stránce je text z odkazu, váš dřívější text je ve Starších verzích.', [
      { text: 'Otevřít Starší verze', hlavni: true, akce: () => { vyrizeno(); Listy.starsi(); } },
      { text: 'Nechat text z odkazu', akce: vyrizeno },
    ], true);
  }
  /** Komentáře, které druhá strana smazala: v listu už nejsou, člověk se to dozví a může je vrátit. */
  function hlasSmazane(v, i, zmizele, puvod) {
    const n = zmizele.length;
    if (!n) return;
    pruh(`V ${puvod} ${n === 1 ? 'je smazaný' : n < 5 ? 'jsou smazané' : 'je smazaných'} ${tvar(n, 'komentář', 'komentáře', 'komentářů')}. Ve vašem listu už také ${n === 1 ? 'není' : 'nejsou'}.`, [
      { text: 'Rozumím', hlavni: true },
      { text: n === 1 ? 'Vrátit komentář' : 'Vrátit komentáře', akce: () => {
        const s = stav[v];
        if (s.i !== i) return;
        s.k = slucKomentare(s.k, zmizele.map((c) => ({ ...c, i: noveId(6) })));      // s novým id, jinak by ho příští odkaz zase smazal
        emit('nacteno', v);
        zmenil(v, 'k', null);
      } },
    ], true);
  }

  /** Otevřený odkaz nebo soubor patří ke stejnému listu, jaký je v prohlížeči, a liší se. Komentáře, vlajky a deník se sečtou hned;
      o textu rozhodne člověk, jen když ho změnily obě strany. Vrátí null (není co slučovat), { ptam: true }, nebo { text: čí platí, zprava, akce }. */
  async function slucSProhlizecem(v, zOdkazu, puvod, coNoveho = '', hash = '') {
    const i = zOdkazu.i, naStrance = stav[v].i === i, kod = i && lsGet('list:' + i), koncept = await ctiKod(v, kod);
    if (!koncept || obsah(v, koncept) === obsah(v, zOdkazu)) return null;
    const { text, novejsi, zaklad, smazane, spolecne, prijmi } = await porovnejPrijaty(v, koncept, zOdkazu);
    if (naStrance && stav[v].i !== i) return null;                // mezitím se otevřel jiný list
    const zOdkaz = puvod === 'odkazu', odkud = zOdkaz ? 'z odkazu' : 'ze souboru';
    const zmizele = koncept.k.filter((c) => smazane.includes(c.i)), nz = zmizele.length;
    if (text !== 'ptat') {
      if (text === 'o') { pridejVerzi(i, kod, `před otevřením ${puvod}`); zapsano[i] = kod; }
      const s = spolecne(text === 'o' ? zOdkazu : koncept), { nove } = rozdil(v, koncept, s), n = nove.length;
      prijmi();
      if (zOdkaz && stav[v].i === i) kroky[v].ted = JSON.stringify(doObjektu(v, koncept));      // krok zpět povede k listu z prohlížeče
      pouzijSloucene(v, s);
      hlasSmazane(v, i, zmizele, puvod);
      const vety = [n ? `${odkud.replace(/^z/, 'Z')} ${n === 1 ? 'přibyl 1 komentář nebo odpověď' : n < 5 ? `přibyly ${n} komentáře nebo odpovědi` : `přibylo ${n} komentářů nebo odpovědí`}.` : '',
        { k: 'Text listu zůstal váš novější.', o: `Text listu je ${odkud}.` }[text]].filter(Boolean);
      return { text, zprava: vety.join(' ') || 'Komentáře, vlajky a deník jsou spojené z obou verzí.', akce: ukazKomentar(v, nove) };
    }

    // text změnily obě strany: obě znění zůstanou ve starších verzích, na stránce je novější a v prohlížeči ten dosavadní
    pridejVerzi(i, kod, `před otevřením ${puvod}`, true);
    pridejVerzi(i, await zakoduj(v, zOdkazu), CIZI_TEXT + odkud);
    const moje = spolecne(koncept), druhe = spolecne(zOdkazu), kodMuj = await zakoduj(v, moje);
    if (zapisKod(i, kodMuj)) zapisMeta(v, moje);
    const tady = stav[v].i !== i ? '' : zOdkaz && novejsi !== 'k' ? 'o' : 'k';
    if (tady) { nerozhodnute.set(i, tady === 'k' ? hash : null); nastavStav(v, tady === 'k' ? moje : druhe, false); }
    /** Jedna z obou verzí s tím, co člověk mezitím na stránce dopsal: text patří k té, která na ní je, ostatní k oběma. */
    const verze = (co) => {
      const s = co === 'k' ? moje : druhe, x = stav[v];
      if (x.i !== i) return s;
      if (tady === co) return x;
      const n = zObjektu(doObjektu(v, s));
      n.k = JSON.parse(JSON.stringify(x.k));
      n.sm = [...x.sm];
      nastavDoplnky(n, doplnky(x));
      return n;
    };
    const uschovej = async (s, puvodni, popis) => { if (obsah(v, s, true) !== obsah(v, puvodni, true)) pridejVerzi(i, await zakoduj(v, s), popis); };
    const hotovo = (s, zpravaText) => { prijmi(); pouzijSloucene(v, s); hlasSmazane(v, i, zmizele, puvod); zprava(zpravaText); };
    const znamo = koncept.zt && zOdkazu.zt, kz = koncept.zt || koncept.z, oz = zOdkazu.zt || zOdkazu.z;
    const casVerze = (z, ktera) => (z ? datumCas(z) : 'není známá') + (novejsi === ktera ? ' (novější)' : '');
    const nazevListu = (koncept.t.n8f9a || '').trim();
    pruh(`${coNoveho ? coNoveho + ' ' : ''}${zOdkaz && spolu.size ? NAZEV[v] + ': tento' : 'Tento'} ${zOdkaz ? 'odkaz' : 'soubor'} patří k listu` +
      `${nazevListu ? ` „${nazevListu}“` : ''}, který máte uložený v tomto prohlížeči, ale text se liší (${popisRozdilu(rozdil(v, moje, druhe)) || 'data nástrojů'}). ` +
      `Poslední změna v ${puvod}: ${casVerze(oz, 'o')}, v prohlížeči: ${casVerze(kz, 'k')}. ` +
      `Komentáře jsou spojené z obou verzí${nz ? `, kromě smazaných v ${puvod} (${nz})` : ''}.${tady ? ` Na stránce je teď text ${tady === 'k' ? 'z prohlížeče' : odkud}.` : ''} ` +
      'Vyberte, který zůstane; druhý najdete ve Starších verzích.', [
      { text: 'Vybrat po polích', hlavni: true, akce: () => Porovnani.otevri({ v, strany: () => ({ a: verze('k'), b: verze('o') }), zaklad,
        nazevA: 'V prohlížeči', nazevB: `V ${puvod}`, casA: znamo ? kz : 0, casB: znamo ? oz : 0,
        hotovo: async (s) => {
          await uschovej(verze('k'), koncept, `před otevřením ${puvod}`);
          await uschovej(verze('o'), zOdkazu, CIZI_TEXT + odkud);
          s.zt = tedMin();
          hotovo(s, 'Sloučeno: vybraný text a všechny komentáře jsou v listu.');
        } }) },
      { text: 'Text z prohlížeče' + (novejsi === 'k' ? ' (novější)' : ''), akce: async () => {
        const s = verze('k');
        await uschovej(verze('o'), zOdkazu, CIZI_TEXT + odkud);
        hotovo(s, 'Zůstal text z prohlížeče, komentáře jsou z obou verzí.');
      } },
      { text: `Text ${odkud}${novejsi === 'o' ? ' (novější)' : ''}`, akce: async () => {
        const s = verze('o');
        await uschovej(verze('k'), koncept, `před otevřením ${puvod}`);
        hotovo(s, `Zůstal text ${odkud}, komentáře jsou z obou verzí.`);
      } },
    ], true);
    return { ptam: true };
  }

  // ---------- načtení z odkazu, z prohlížeče, ze souboru ----------
  async function nactiZOdkazu() {
    const surovy = location.hash.slice(1);
    if (!surovy || surovy === posledniHash || /^(formular|oddil-)/.test(surovy)) return false;
    const ja = oteviraSe = {}, historie = history.state || {};
    // o textu tohoto odkazu člověk ještě nerozhodl: otevře se znovu odkaz (jeho text z prohlížeče je uložený), ať se stránka zeptá
    const ptat = historie.ptat && lsGet('list:' + historie.ptat.i) ? historie.ptat.kod : '';
    const nalez = await prectiKod(ptat || surovy);
    if (oteviraSe !== ja) return false;             // mezitím se otevřel další odkaz
    if (!nalez) {
      oteviraSe = null;
      zapisAdresu();
      vadnyOdkaz = true;
      return false;
    }
    if (!prvniNacteni) {
      // otevřená okna dopíšou práci do listu, ke kterému patří, a zavřou se
      emit('odchod-listu');
      await DagEditor.zavriSUlozenim();
      await ulozCekajici();
      if (oteviraSe !== ja) return false;
    }
    const { kod: hash, o } = nalez, v = o.d;
    posledniHash = hash;
    zavriPruh();                                    // oznámení k předchozímu odkazu už neplatí
    const casti = [o, ...(o.o || [])].map((x) => [x.d, zObjektu(x)]);
    for (const [d, s] of casti) if (!s.i && !jePrazdny(d, s)) { s.i = idZObsahu(d, s); s.bezId = true; }
    spolu = new Set(historie.spolu || (casti.length > 1 ? casti.map(([, s]) => s.i).filter(Boolean) : []));
    // obnovení stránky dřív, než se poslední změna dostala do adresy: platí verze uložená v prohlížeči, pokud adresu napsala stránka
    const nav = (performance.getEntriesByType('navigation')[0] || {}).type;
    if (prvniNacteni && ['reload', 'back_forward'].includes(nav)) {
      for (const c of casti) {
        const kod = (historie.vlastni || []).includes(c[1].i) && lsGet('list:' + c[1].i);
        if (!kod) continue;
        try { const ulozeny = zObjektu(await dekoduj(kod)); if (ulozeny.z >= c[1].z) c[1] = ulozeny; } catch (_) { /* poškozený list: platí odkaz */ }
      }
    }
    for (const [d, s] of casti) nastavStav(d, s, d === v);
    oteviraSe = null;
    prepniVerzi(v, false);
    await poOtevreniOdkazu(casti, hash);
    return true;
  }

  let vadnyOdkaz = false, prvniNacteni = true;
  function hlasVadnyOdkaz() {
    if (!vadnyOdkaz) return;
    vadnyOdkaz = false;
    pruh('Odkaz se nepodařilo přečíst: je zkrácený nebo poškozený. Zkopírujte ho znovu celý, nebo požádejte o soubor se zálohou listu. ' +
      (jePrazdny(aktivni) ? '' : 'Pod tímto oznámením je list uložený v tomto prohlížeči.'), [
      { text: 'Vložit odkaz znovu', hlavni: true, akce: () => vlozeniOdkazu('Otevřít odkaz', 'Vložte celý odkaz na list.', otevriVlozeny) },
      { text: 'Zavřít' },
    ]);
  }
  async function otevriVlozeny(vlozeno) {
    const kody = najdiKody(vlozeno), nalez = await prectiKod(vlozeno);
    if (!kody.length) { zprava('Ve vloženém textu není odkaz na list.', true); return; }
    const kod = nalez ? nalez.kod : kody[0];        // poškozený kód ohlásí nactiZOdkazu
    if (kod === posledniHash) { zprava('Tento odkaz už máte otevřený.'); return; }
    location.hash = kod;
  }

  /** Uložení otevřených listů do prohlížeče, co je nového, sloučení. Volá se i po potvrzení úvodního okna. */
  let otevrenyOdkaz = null;
  async function poOtevreniOdkazu(casti, hash) {
    otevrenyOdkaz = null;
    if (casti.some(([, s]) => UKAZKY.includes(s.i))) { nastavUlozeni('ukazka'); return; }
    if (!potvrzeno()) { otevrenyOdkaz = [casti, hash]; return; }
    let hotovo = false;
    // verze, která je na stránce, první: na ni se člověka zeptá dřív než na ostatní
    for (const [v, s] of [...casti].sort((a, b) => (b[0] === aktivni) - (a[0] === aktivni))) {
      if (!s.i) s.i = noveId();
      zapisPuvod(s);
      const hlavni = v === aktivni, mam = !!lsGet('list:' + s.i), kod = await zakoduj(v, s), nove = hlavni && await odNavstevy(v, s.i);
      if (hlavni) videnoKlic = { i: s.i, kod };
      const zLinku = nove && nove.rozdil(s);
      const slouceno = await slucSProhlizecem(v, s, 'odkazu', jeRozdil(zLinku) ? `${nove.od} se změnilo: ${popisRozdilu(zLinku)}.` : '', hash);
      if (!mam) {
        const mujList = akt()[v], stejny = s.bezId && stejnyPodleJmena(v, s);
        if (!zapisKod(s.i, kod)) continue;          // list je jen v odkazu
        zapisZaklad(s.i, kod);
        zapisMeta(v, s);
        if (!mujList && !jsemVedouci()) nastavAkt(v, s.i);      // list, který člověk jen komentuje, není jeho rozpracovaný
        if (hlavni && stejny) {
          pruh(`V tomto prohlížeči už je list stejného jména a názvu${stejny.z ? ` (změněný ${datumCas(stejny.z)})` : ''}. Je to tentýž list?`, [
            { text: 'Spojit s ním', hlavni: true, akce: () => spojSListem(v, s.i, stejny.i) },
            { text: 'Nechat zvlášť' },
          ], true);
          hotovo = true;
        } else if (hlavni && mujList && mujList !== s.i && lsGet('list:' + mujList)) {
          const m = meta()[mujList] || {};
          pruh(`Otevřel se list z odkazu. Váš rozpracovaný list${m.n ? ` „${m.n}“` : ''} zůstává uložený v tomto prohlížeči.`, [
            { text: 'Rozumím', hlavni: true },
            { text: 'Otevřít můj list', akce: () => otevriList(mujList) },
          ]);
          hotovo = true;
        }
      }
      // co je nového, se počítá až ze sloučeného listu: starší odkaz text nezmění. Když text přepsala druhá strana, ukáže se kde.
      const r = nove && !hotovo ? nove.rozdil(stav[v], jsemVedouci() || !!(slouceno && slouceno.text === 'o')) : null;
      if (slouceno && slouceno.ptam) { if (r) emit('zmeny', v, r.zmeny); }
      else if (jeRozdil(r)) ukazZmeny(v, r, `${nove.od} se v listu změnilo:`);
      else if (slouceno) zprava(slouceno.zprava, false, slouceno.akce);
      else if (!mam && hlavni && !hotovo) { oznacVideno(); pruhKomentaru(v); }
    }
    nastavUlozeni('ulozeno');
    if (!videnoKlic || !document.getElementById('pruh').hidden) return;
    oznacVideno();
  }

  /** Uložený list stejného jména a názvu jako list, který přišel odkazem bez id (verze 27 a 28): nejspíš ten samý. */
  function stejnyPodleJmena(v, s) {
    const j = (s.t.h48ld || '').trim().slice(0, 80), n = (s.t.n8f9a || '').trim().slice(0, 160);
    return j && n ? listy().find((x) => x.i !== s.i && x.d === v && x.j === j && x.n === n && !x.prazdny) : undefined;
  }
  /** List z odkazu bez id (i) je tentýž jako uložený list „kam“: dostane jeho id a sloučí se s ním. */
  async function spojSListem(v, i, kam) {
    if (stav[v].i !== i) return;
    const s = zObjektu(doObjektu(v));
    cekaji.delete(v);
    smazList(i);
    s.i = kam;
    nastavStav(v, s, false);
    const slouceno = await slucSProhlizecem(v, s, 'odkazu');
    if (!slouceno) await ulozHned(v); else if (slouceno.zprava) zprava(slouceno.zprava, false, slouceno.akce);
  }

  /** Pruh ukázky, dokud je ukázka na stránce: změny se neukládají, jde ji použít jako základ vlastního listu (bez jména a komentářů). */
  function pruhUkazky() {
    const box = document.getElementById('pruh');
    if (!jeUkazka(aktivni) || !potvrzeno()) { if (box.dataset.ukazka) zavriPruh(); return; }
    if (box.dataset.ukazka || box.dataset.otazka) return;
    pruh('Prohlížíte si ukázku: vyplněný list smyšlené práce. Můžete v ní cokoli vyzkoušet, změny se neuloží.', [
      { text: 'Začít vlastní list', hlavni: true, akce: () => opustUkazku(null) },
      { text: 'Použít ukázku jako základ', akce: zUkazky },
    ]);
    box.dataset.ukazka = '1';
  }
  /** Místo ukázky vlastní rozpracované listy; ve verzi na stránce list s, když je zadaný. */
  async function opustUkazku(s) {
    const v = aktivni;
    for (const x of VERZE) if (jeUkazka(x)) nastavStav(x, x === v && s ? s : prazdny());
    await nactiZProhlizece();
    prepniVerzi(v);
  }
  async function zUkazky() {
    const v = aktivni, s = zObjektu(doObjektu(v));
    s.i = noveId();
    zalozene.add(s.i);
    s.k = [];
    delete s.t.h48ld; delete s.t.wcb1p;
    s.puvod = 0;
    s.z = s.zt = tedMin();
    await opustUkazku(s);
    await ulozHned(v);
    zprava('Ukázka je uložená jako váš list. Přepište ji vlastním obsahem.');
  }

  /** Do prázdných verzí načte rozpracované listy z prohlížeče. */
  async function nactiZProhlizece() {
    const a = akt();
    for (const v of VERZE) {
      if (!a[v] || !jePrazdny(v)) continue;
      const kod = lsGet('list:' + a[v]);
      if (!kod) { stav[v].i = a[v]; continue; }     // vymazaný list: co se do něj napíše, patří k němu i ke starším verzím
      try { nastavStav(v, zObjektu(await dekoduj(kod)), false); } catch (_) { /* poškozený list přeskočit */ }
    }
  }

  function ulozSoubor() {
    const v = aktivni;
    if (jePrazdny(v)) { zprava('List je prázdný, není co uložit.', true); return; }
    const data = { format: 'metodologicky-checklist', verzeListu: D.verze, ulozeno: new Date().toISOString(), list: doObjektu(v) };
    stahni(JSON.stringify(data, null, 1), nazevSouboru(v, 'json'), 'application/json');
    zprava('Soubor je uložený ve složce pro stažené soubory.');
  }

  async function nactiSoubor(file) {
    let o, ulozenoKdy;
    try {
      const data = JSON.parse(await file.text());
      o = data.list;
      ulozenoKdy = data.ulozeno;
      if (data.format !== 'metodologicky-checklist' || !o || !VERZE.includes(o.d)) throw new Error('formát');
    } catch (_) { zprava('Soubor se nepodařilo přečíst. Je to soubor uložený z této stránky?', true); return; }
    await ulozVse();
    const v = o.d, s = zObjektu(o);
    if (!s.i) s.i = idZObsahu(v, s);
    if (!s.z && ulozenoKdy) s.z = Math.round(Date.parse(ulozenoKdy) / 60000) || 0;   // soubor ze starší verze stránky
    if (s.i !== stav[v].i) {
      // list, ke kterému soubor patří, se otevře dřív, než se stránka zeptá na rozdíly
      if (!(await smiOpustit(v))) return;
      if (lsGet('list:' + s.i)) { try { await otevriList(s.i); } catch (_) { /* poškozený list: platí soubor */ } }
    }
    zapisPuvod(s);
    const slouceno = await slucSProhlizecem(v, s, 'souboru');
    if (!slouceno) { nastavStav(v, s); if (!UKAZKY.includes(s.i)) nastavAkt(v, s.i); }
    prepniVerzi(v);
    if (slouceno) { if (slouceno.zprava) zprava(slouceno.zprava, false, slouceno.akce); return; }
    await ulozHned(v);
    zprava('List je načtený ze souboru.');
  }

  /** Z vloženého textu (celý odkaz, nebo jen část za #) vybere list pro aktivní verzi. */
  async function zTextuOdkazu(vlozeno) {
    const nalez = await prectiKod(vlozeno);
    if (!nalez) throw new Error('není čitelný');
    const o = castPro(nalez.o, aktivni);
    if (o.d !== aktivni) throw new Error('jiná verze');
    return zObjektu(o);
  }

  async function porovnatSOdkazem(vlozeno) {
    let s;
    try { s = await zTextuOdkazu(vlozeno); } catch (_) { zprava('Ve vloženém textu není čitelný odkaz na tuto verzi listu.', true); return; }
    const v = aktivni;
    if (s.i && stav[v].i && s.i !== stav[v].i) zprava('Vložený odkaz je k jinému listu.', true);
    const r = rozdil(v, s, stav[v]);
    if (!jeRozdil(r)) { zprava('Proti vloženému odkazu se nic nezměnilo.'); return; }
    ukazZmeny(v, r, 'Proti vloženému odkazu se v listu změnilo:');
  }

  async function sloucitSOdkazem(vlozeno) {
    let s;
    try { s = await zTextuOdkazu(vlozeno); } catch (_) { zprava('Ve vloženém textu není čitelný odkaz na tuto verzi listu.', true); return; }
    const v = aktivni;
    if (s.i && stav[v].i && s.i !== stav[v].i && !(await potvrd({ nadpis: 'Odkaz je k jinému listu', ano: 'Převzít komentáře',
      text: 'Vložený odkaz patří k jinému listu, než máte otevřený. Přesto z něj převzít komentáře?' }))) return;
    const pred = zObjektu(doObjektu(v));
    stav[v].sm = [...new Set([...stav[v].sm, ...s.sm])];
    stav[v].k = slucKomentare(stav[v].k, s.k, stav[v].sm);
    emit('nacteno', v);
    zmenil(v, 'k', null);
    const { noveKomentare: n, nove } = rozdil(v, pred, stav[v]);
    zprava(n ? `Z vloženého odkazu přibylo: ${tvar(n, 'nový komentář nebo odpověď', 'nové komentáře nebo odpovědi', 'nových komentářů nebo odpovědí')}.`
      : 'Ve vloženém odkazu nejsou žádné nové komentáře ani odpovědi.', false, ukazKomentar(v, nove));
  }

  // ---------- identita pro komentáře (jen v tomto prohlížeči) ----------
  let identitaTed = null;
  function mojeIdentita() { return lsJson('ja', null) || identitaTed; }
  const jsemVedouci = () => (mojeIdentita() || {}).r === 'v';
  function nastavIdentitu(n, r) { identitaTed = { n, r }; lsSet('ja', JSON.stringify({ n, r })); emit('identita', identitaTed); }

  // ---------- ovládání ----------
  /** Je v odkazu, který si člověk naposledy zkopíroval, i poslední změna? null = ještě nekopíroval. */
  function kopieAktualni(v = aktivni) {
    const s = stav[v];
    if (jePrazdny(v) || jeUkazka(v)) return true;
    const m = meta()[s.i];
    if (!m || !m.zk) return null;
    return m.zh ? m.zh === kratkyOtisk(obsah(v, s)) : m.zk >= s.z;
  }
  async function poKopirovani(v) {
    if (jeUkazka(v) || jePrazdny(v)) return;
    zapisMeta(v, stav[v], { zk: stav[v].z || tedMin() });
    if (potvrzeno()) pridejVerzi(stav[v].i, await zakoduj(v), KOPIE);
    emit('ulozeni', stavUlozeni);
  }

  /** Zeptá se na rozepsané komentáře ve verzích, které půjdou do odkazu; false = zatím nekopírovat. */
  async function smiKopirovat(verze) {
    for (const v of verze) if ((await Komentare.dopis(v)) === false) return false;
    return true;
  }
  const vyjmenuj = (verze) => verze.map((x) => NAZEV[x].toLowerCase()).join(', ');
  async function zkopirujOdkaz() {
    if (!(await smiKopirovat([aktivni, ...spoluS(aktivni)]))) return;
    await ulozVse();
    const v = aktivni, moje = [v, ...spoluS(v)], url = odkazListu();
    if (jePrazdny(v)) { zprava('List je prázdný, odkaz by nic neobsahoval.', true); return; }
    // na telefonu systémová nabídka sdílení, jinak schránka
    let poslano = false;
    if (navigator.share && window.matchMedia('(pointer: coarse) and (max-width: 899px)').matches) {
      try { await navigator.share({ title: D.nazev, url }); poslano = true; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    if (!poslano && !(await doSchranky(url))) { zprava('Odkaz se nepodařilo zkopírovat. Zkopírujte ho z adresního řádku.', true); return; }
    for (const x of moje) await poKopirovani(x);
    const mimo = VERZE.filter((x) => !moje.includes(x) && !jePrazdny(x) && nezapsane.has(stav[x].i));
    if (mimo.length) zprava(`Odkaz je zkopírovaný. Do prohlížeče se neuložil a v odkazu není: ${vyjmenuj(mimo)}. Přepněte se tam a zkopírujte i ten.`, true);
    else if (moje.length > 1) zprava(`Odkaz je zkopírovaný. Jsou v něm tyto listy: ${vyjmenuj(moje)}.`);
    else if (!poslano) zprava(jsemVedouci() ? 'Odkaz je zkopírovaný i s komentáři v listu. Pošlete ho autorovi/autorce listu.' : 'Odkaz je zkopírovaný. Uložte si ho, nebo ho pošlete vedoucím.');
  }

  async function zkopirujObe() {
    const plne = VERZE.filter((x) => !jePrazdny(x)), prvni = jePrazdny(aktivni) ? plne[0] : aktivni;
    if (plne.length < 2) {
      zprava('Společný odkaz jde zkopírovat, až budou vyplněné aspoň dvě verze: kvantitativní, kvalitativní nebo přehledová.', true);
      return;
    }
    if (!(await smiKopirovat(plne))) return;
    await ulozVse();
    const kod = await zakoduj(prvni, undefined, plne.filter((x) => x !== prvni));
    if (!(await doSchranky(location.href.split('#')[0] + '#' + kod))) { zprava('Odkaz se nepodařilo zkopírovat. Povolte stránce přístup ke schránce a zkuste to znovu.', true); return; }
    for (const v of plne) await poKopirovani(v);
    zprava(`Společný odkaz je zkopírovaný. Obsahuje každou vyplněnou verzi (${plne.map((x) => ({ q: 'kvantitativní', k: 'kvalitativní', p: 'přehledovou' }[x])).join(', ')}). Kdo ho otevře, přepne mezi nimi nahoře.`);
  }

  /** Text zprávy s odkazem. Autor/ka listu píše, v jakém stavu list je a co chce probrat, vedoucí, kolik je v něm otevřených komentářů. */
  async function zkopirujZpravu() {
    if (!(await smiKopirovat([aktivni, ...spoluS(aktivni)]))) return;
    await ulozVse();
    const v = aktivni, t = stav[v].t;
    if (jePrazdny(v)) { zprava('List je prázdný, zpráva by nic neobsahovala.', true); return; }
    const st = STAVY_PRACE.filter((id) => stav[v].c.has(id)).map((id) => prvky[v].get(id).text)[0];
    const nejiste = [...(t.uwawn || '').split('\n').map((x) => x.replace(/^\s*[-–•*]\s*/, '').trim()).filter(Boolean), ...[...stav[v].f].map((id) => (prvky[v].get(id) || {}).text).filter(Boolean)];
    const nazev = (t.n8f9a || '').trim();
    const casti = jsemVedouci() ? ['Dobrý den,', '',
      `posílám odkaz na váš list${nazev ? ` k práci „${nazev}“` : ''} s komentáři (otevřené komentáře: ${stav[v].k.filter((c) => !c.z).length}). ` +
        'Odkaz otevřete ve stejném prohlížeči, ve kterém list vyplňujete, komentáře se do něj přidají.', '', odkazListu(), '', mojeIdentita().n] : ['Dobrý den,', '',
      `posílám odkaz na svůj Metodologický checklist${nazev ? ` k práci „${nazev}“` : ''} (${NAZEV[v].toLowerCase()}${st ? `, stav: ${st}` : ''}).`,
      nejiste.length ? ['Na konzultaci potřebuji probrat:', ...nejiste.map((x) => `- ${x}`)].join('\n') : '', '', odkazListu(), '', (t.h48ld || '').trim()];
    if (await doSchranky(casti.filter((x, i, a) => x || (i && a[i - 1])).join('\n'))) {
      for (const x of [v, ...spoluS(v)]) await poKopirovani(x);
      zprava('Zpráva s odkazem je zkopírovaná. Vložte ji do e-mailu a upravte.');
    } else zprava('Zprávu se nepodařilo zkopírovat.', true);
  }

  function prepniVerzi(v, aktualizovatOdkaz = true) {
    if (cekaji.size) ulozVse();
    aktivni = v;
    document.documentElement.dataset.verze = v;
    document.querySelectorAll('input[name="verze"]').forEach((r) => { r.checked = r.value === v; });
    document.title = `${D.nazev}: ${NAZEV[v].toLowerCase()}`;
    lsSet('posledni', v);
    emit('verze', v);
    emit('kroky', v);
    nastavUlozeni(jeUkazka(v) ? 'ukazka' : jePrazdny(v) || !potvrzeno() ? '' : 'ulozeno');      // před potvrzením úvodu se nic neukládá
    if (aktualizovatOdkaz) obnovAdresu();
  }

  function vlozeniOdkazu(nadpis, popis, akce) {
    const dlg = document.getElementById('vlozit-odkaz');
    dlg.querySelector('h2').textContent = nadpis;
    dlg.querySelector('p').textContent = popis;
    const ta = dlg.querySelector('textarea');
    ta.value = '';
    dlg.showModal();
    dlg.querySelector('.ok').onclick = () => { dlg.close(); akce(ta.value); };
    dlg.querySelector('.zrusit').onclick = () => dlg.close();
  }

  /** Krátký odkaz ?ukazka (nebo ?ukazka=k): načte ukázku vyplněného listu ze souboru ukazka.txt a dá ji do odkazu za #.
      Odkaz s # má přednost, aby se úpravy ukázky po obnovení stránky neztratily. */
  let kodUkazky = null;
  async function nactiKodUkazky() {
    if (!kodUkazky) {
      kodUkazky = fetch('ukazka.txt', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => t.trim());
      kodUkazky.catch(() => { kodUkazky = null; });
    }
    return kodUkazky;
  }
  async function ukazka() {
    const parametry = new URLSearchParams(location.search);
    if (parametry.has('z')) {                       // značka odkazu z PDF (tisk.js)
      parametry.delete('z');
      const q = parametry.toString();
      history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    }
    if (!parametry.has('ukazka') || location.hash.length > 1) return;
    try {
      let kod = await nactiKodUkazky();
      const chci = parametry.get('ukazka');
      if (VERZE.includes(chci)) {                   // požadovaná verze první, ostatní za ní
        const o = await dekoduj(kod);
        const casti = [o, ...(o.o || [])].map((x) => ({ ...x, o: undefined }));
        const prvni = casti.find((x) => x.d === chci);
        if (prvni) kod = '0' + b64url(new TextEncoder().encode(JSON.stringify({ ...prvni, o: casti.filter((x) => x !== prvni) })));
      }
      parametry.delete('ukazka');
      const zbytek = parametry.toString();
      history.replaceState(null, '', location.pathname + (zbytek ? '?' + zbytek : '') + '#' + kod);
    } catch (_) {
      zprava('Ukázku vyplněného listu se nepodařilo načíst.', true);
    }
  }

  /** Ctrl+S: řekne, jak na tom list opravdu je. */
  function ohlasUlozeni() {
    if (jeUkazka(aktivni)) zprava('Ukázka se neukládá. Vlastní list z ní založíte tlačítkem „Použít ukázku jako základ“.');
    else if (jePrazdny(aktivni)) zprava('List je prázdný, není co uložit.');
    else if (nezapsane.has(stav[aktivni].i)) zprava('Do prohlížeče se nedaří ukládat. Zkopírujte si odkaz, nebo list uložte do souboru.', true);
    else zprava('List je uložený v tomto prohlížeči.');
  }
  function klavesy(e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (k === 's') { e.preventDefault(); ulozVse().then(ohlasUlozeni); return; }
    // v rozepsaném poli má Zpět prohlížeč, který vrací jednotlivá slova
    if (e.target.closest && e.target.closest('textarea, input[type=text], input[type=search]')) return;
    if (k === 'z') { e.preventDefault(); krok(e.shiftKey ? 1 : -1); } else if (k === 'y') { e.preventDefault(); krok(1); }
  }

  const cizi = new Set();                          // verze změněné v jiném okně, zatímco je tady otevřené okno nástroje
  /** Stejný list se změnil v jiném okně prohlížeče. Když tady není nic neuloženého, načte se; jinak platí tohle okno a druhou
      verzi uloží ulozKod mezi starší verze. */
  async function zJinehoOkna(v) {
    if (document.querySelector('dialog[open]')) { cizi.add(v); return; }
    cizi.delete(v);
    const i = stav[v].i, kod = lsGet('list:' + i), mojePrace = () => cekaji.has(v) || nezapsane.has(i) || nerozhodnute.has(i);
    if (!kod || kod === zapsano[i] || mojePrace()) return;
    let s;
    try { s = zObjektu(await dekoduj(kod)); } catch (_) { return; }
    if (stav[v].i !== i || mojePrace()) return;
    zapsano[i] = kod;
    nastavStav(v, s, false, true);
    if (v === aktivni) { obnovAdresu(); zprava('Načetly se změny z jiného okna prohlížeče.'); }
  }

  async function start() {
    for (const m of moduly) if (m.init) m.init();
    document.querySelectorAll('input[name="verze"]').forEach((r) => r.addEventListener('change', () => prepniVerzi(r.value)));
    const klik = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    klik('odkaz', zkopirujOdkaz);
    klik('odkaz-obe', zkopirujObe);
    klik('zprava-vedouci', zkopirujZpravu);
    klik('vytisknout', () => window.print());
    klik('novy-list', () => novyList());
    klik('vymazat', vymaz);
    klik('prevzit-predchozi', prevzitListy);
    klik('smazat-data', smazData);
    klik('ulozit-soubor', ulozSoubor);
    klik('krok-zpet', () => krok(-1));
    klik('krok-znovu', () => krok(1));
    on('kroky', () => {
      const zp = document.getElementById('krok-zpet'), zn = document.getElementById('krok-znovu'), fokus = document.activeElement;
      zp.disabled = !lzeZpet();
      zn.disabled = !lzeZnovu();
      if (fokus === zp && zp.disabled) zn.focus(); else if (fokus === zn && zn.disabled) zp.focus();      // vypnuté tlačítko by fokus ztratilo
    });
    const popisZpravy = () => { document.getElementById('zprava-vedouci').textContent = `Zkopírovat zprávu pro ${jsemVedouci() ? 'autora/autorku listu' : 'vedoucí'}`; };
    popisZpravy();
    on('identita', popisZpravy);
    on('nacteno', (v) => { if (v === aktivni) pruhUkazky(); });
    on('odchod-listu', () => { if (zrusDotaz) zrusDotaz(); });
    on('verze', pruhUkazky);
    const oznameni = document.getElementById('zprava');
    oznameni.addEventListener('focusin', (e) => { if (e.relatedTarget && !oznameni.contains(e.relatedTarget)) fokusPredZpravou = e.relatedTarget; });
    const vstup = document.getElementById('soubor-vstup');
    klik('nacist-soubor', () => vstup.click());
    vstup.addEventListener('change', () => { if (vstup.files[0]) nactiSoubor(vstup.files[0]); vstup.value = ''; });
    klik('porovnat', () => vlozeniOdkazu('Porovnat s jiným odkazem',
      'Vložte starší odkaz na tento list. Stránka zvýrazní, co se od té doby změnilo.', porovnatSOdkazem));
    klik('sloucit', () => vlozeniOdkazu('Převzít komentáře z jiného odkazu',
      'Vložte odkaz, ve kterém jsou komentáře (například od vedoucích). Text listu zůstane, komentáře se přidají.', sloucitSOdkazem));
    window.addEventListener('hashchange', async () => { await nactiZOdkazu(); hlasVadnyOdkaz(); });
    window.addEventListener('pagehide', ulozPriOdchodu);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ulozPriOdchodu(); });
    window.addEventListener('beforeunload', (e) => {
      if (neulozeno()) { e.preventDefault(); e.returnValue = ''; }      // list, který je jen na stránce, by se zavřením ztratil
    });
    // něco se změnilo v jiném okně tohoto prohlížeče
    window.addEventListener('storage', (e) => {
      if (e.key === LS + POTVRZENI && !e.newValue) {      // „Smazat data z tohoto prohlížeče“: i tady znovu úvodní okno, list zůstane v adrese
        potvrzenoTed = false;
        emit('odchod');
        cekaji.clear();
        nezapsane.clear();
        clearTimeout(ulozCasovac);
        obnovAdresu().then(() => location.reload());
        return;
      }
      const v = VERZE.find((x) => stav[x].i && e.key === LS + 'list:' + stav[x].i);
      if (v && e.newValue) zJinehoOkna(v);
    });
    document.addEventListener('close', () => setTimeout(() => [...cizi].forEach(zJinehoOkna), 0), true);
    document.addEventListener('keydown', klavesy);
    window.addEventListener('beforeprint', () => emit('tisk-pred', aktivni));
    window.addEventListener('afterprint', () => emit('tisk-po', aktivni));
    await nactiZProhlizece();
    await ukazka();
    const posledni = lsGet('posledni') || 'q';
    const param = PARAM[new URLSearchParams(location.search).get('verze')];
    const zOdkazu = await nactiZOdkazu();
    prvniNacteni = false;
    on('start', hlasVadnyOdkaz);
    if (!zOdkazu) prepniVerzi(param || (VERZE.includes(posledni) ? posledni : 'q'), !location.hash);
    emit('start', { zOdkazu, potvrzeno: potvrzeno() });
    pripomenVyber();
  }
  /** Po potvrzení úvodního okna: uložit, co se mezitím vyplnilo nebo otevřelo z odkazu. */
  async function poPotvrzeni() {
    document.getElementById('prevzit-predchozi').hidden = !predchoziListy().length;
    if (VERZE.some(jeUkazka)) { pruhUkazky(); return; }
    if (otevrenyOdkaz) await poOtevreniOdkazu(...otevrenyOdkaz);
    for (const v of VERZE) if (!jePrazdny(v) && !jeUkazka(v) && !lsGet('list:' + stav[v].i)) await ulozHned(v);
    // když je nad listem jiné oznámení, nabídne se převzetí až při další návštěvě; v nabídce Listy a soubory je pořád
    if (!lsGet('prevzato') && predchoziListy().length && document.getElementById('pruh').hidden) {
      pruh('V tomto prohlížeči máte rozpracovaný list z předchozí verze stránky. Převzít ho sem? V předchozí verzi zůstane beze změny.', [
        { text: 'Převzít', hlavni: true, akce: prevzitListy },
        { text: 'Nepřebírat', akce: () => lsSet('prevzato', '1') },
      ]);
    } else if (jsemVedouci() && jePrazdny(aktivni) && listy().length) {
      pruh(`Listy uložené v tomto prohlížeči: ${listy().length}.`, [
        { text: 'Otevřít přehled', hlavni: true, akce: () => Listy.otevri('prehled') },
        { text: 'Zavřít' },
      ]);
    }
  }

  document.addEventListener('DOMContentLoaded', start);

  return {
    D, VERZE, NAZEV, LS, UKAZKY, stav, prvky, DATA_KLICE, h, zprava, pruh, zavriPruh, potvrd, doSchranky, stahni, nazevSouboru,
    on, emit, datum, cas, datumCas, kdy, tvar, zkrat, tedMin, noveId,
    modul: (m) => moduly.push(m),
    get aktivni() { return aktivni; },
    get odkazListu() { return odkazListu(); },
    get stavUlozeni() { return stavUlozeni; },
    nastavText, nastavCheck, nastavProbrat, nastavDag, nastavData, zmenil, jePrazdny, jeUkazka, plati, viditelny, nepovinny, maObsah, patri, mimoDesign, krok, najednou, lzeZpet, lzeZnovu,
    zakoduj, dekoduj, castPro, doObjektu, zObjektu, nastavStav, ulozHned, ulozVse, prepniVerzi, rozdil, jeRozdil, popisRozdilu, slucKomentare,
    listy, otevriList, smazList, novyList, zUkazky, pridejVerzi, KOPIE, otevriVlozeny, verzeListu, obnovVerzi, kopieAktualni, poKopirovani, ulozSoubor, KLICE_LISTU, zapisKod, zapisZaklad, zapisMeta, zapisPuvod, idZObsahu, obsah, porovnejPrijaty, stejnyPodleJmena, kodListu, nastavAkt, nactiKodUkazky, vlozeniOdkazu,
    mojeIdentita, nastavIdentitu, lsGet, lsSet, lsJson, potvrzeno, potvrdUvod, poPotvrzeni, ikona, tlacitko, tlacitkoNastroje, popisek,
  };
})();
