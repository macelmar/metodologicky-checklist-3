/* Rozvržení stránky: rejstřík oddílů a nástrojů vlevo (na telefonu se vysune zdola), pás s oddílem na telefonu,
   stav uložení v hlavičce, okraj vpravo (komentáře, kontrola), nabídky, hledání v listu. */
'use strict';
window.Navigace = (function () {
  const { h } = CL;
  const uzky = window.matchMedia('(max-width: 899px)');
  let sledovac = null;
  let ted = '';                                   // id oddílu, který je vidět

  // ---------- rejstřík oddílů ----------
  function rejstrik(v = CL.aktivni) {
    const ol = document.getElementById('oddily');
    const fokus = ol.contains(document.activeElement) ? document.activeElement.dataset.oddil : null;
    ol.innerHTML = '';
    const seznam = [...Formular.seznamOddilu(v)];
    if (document.querySelector(`#formular .harmonogram-cast[data-verze="${v}"]`)) {
      const gt = CL.stav[v].gt;
      seznam.push({ id: '*harmonogram', nazev: 'Harmonogram', cislo: '', celkem: 1, vyplneno: gt && gt.u && gt.u.length ? 1 : 0, body: 0, bodyCelkem: 0, probrat: 0, komentare: 0 });
    }
    for (const x of seznam) {
      const li = h('li', {}, ol);
      const stav = !x.vyplneno ? 'prazdny' : x.vyplneno >= x.celkem ? 'plny' : 'rozepsany';
      const b = h('button', { type: 'button', 'data-oddil': x.id, class: 'oddil-odkaz ' + stav, 'aria-current': x.id === ted ? 'true' : null }, li);
      h('span', { class: 'oddil-cislo', text: x.cislo || (x.id === '*harmonogram' ? '' : '') }, b);
      h('span', { class: 'oddil-nazev', text: x.nazev }, b);
      if (x.komentare) h('span', { class: 'oddil-komentare', text: String(x.komentare), title: `Otevřené komentáře: ${x.komentare}` }, b);
      const kruh = h('span', { class: 'oddil-stav', 'aria-hidden': 'true', title: x.celkem ? `Vyplněno ${x.vyplneno} z ${x.celkem} polí` : '' }, b);
      kruh.style.setProperty('--podil', x.celkem ? String(x.vyplneno / x.celkem) : '0');
      h('span', { class: 'sr', text: `, vyplněno ${x.vyplneno} z ${x.celkem}${x.komentare ? `, otevřené komentáře: ${x.komentare}` : ''}` }, b);
      b.addEventListener('click', () => jdi(x.id));
    }
    if (fokus) { const b = ol.querySelector(`[data-oddil="${CSS.escape(fokus)}"]`); if (b) b.focus({ preventScroll: true }); }
    pas(seznam);
  }

  const elOddilu = (id, v = CL.aktivni) => (id === '*harmonogram' ? document.querySelector(`#formular .harmonogram-cast[data-verze="${v}"]`) : Formular.oddil(v, id));

  /** Přejde na oddíl: v režimu s průvodcem na krok, v klasickém posunem stránky. */
  function jdi(id) {
    if (document.documentElement.classList.contains('nahled')) Tisk.nahled(false);
    zavriRejstrik(false);
    if (window.Pruvodce && Pruvodce.zapnuto) { Pruvodce.jdi(id); return; }
    const el = elOddilu(id);
    if (!el) return;
    Formular.posun(el);
    const n = el.querySelector('h2');
    if (n) n.focus({ preventScroll: true });
    oznac(id);
  }
  function oznac(id) {
    if (id === ted) return;
    ted = id;
    document.querySelectorAll('#oddily .oddil-odkaz').forEach((b) => {
      if (b.dataset.oddil === id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    pas();
  }

  /** Který oddíl je nahoře v okně (klasický režim). */
  function sleduj() {
    if (sledovac) sledovac.disconnect();
    const casti = [...document.querySelectorAll('#formular .verze.aktivni > .cast:not(.zaver)')];
    if (!casti.length) return;
    const videt = new Set();
    sledovac = new IntersectionObserver((zaznamy) => {
      for (const z of zaznamy) if (z.isIntersecting) videt.add(z.target); else videt.delete(z.target);
      const prvni = casti.find((c) => videt.has(c));
      if (prvni) oznac(prvni.classList.contains('harmonogram-cast') ? '*harmonogram' : prvni.dataset.oddil);
    }, { rootMargin: '-90px 0px -60% 0px' });
    casti.forEach((c) => sledovac.observe(c));
  }

  // ---------- pás s oddílem na telefonu ----------
  let posledniSeznam = [];
  function pas(seznam) {
    if (seznam) posledniSeznam = seznam;
    const i = posledniSeznam.findIndex((x) => x.id === ted), x = posledniSeznam[i];
    document.getElementById('pas-nazev').textContent = x ? (x.cislo ? `${x.cislo} · ` : '') + x.nazev : 'Oddíly';
    document.getElementById('pas-pocet').textContent = x && x.celkem ? `${x.vyplneno}/${x.celkem}` : '';
    document.getElementById('pas-zpet').disabled = i <= 0;
    document.getElementById('pas-dal').disabled = i < 0 || i >= posledniSeznam.length - 1;
  }
  const soused = (d) => { const i = posledniSeznam.findIndex((x) => x.id === ted) + d; if (posledniSeznam[i]) jdi(posledniSeznam[i].id); };

  function otevriRejstrik() {
    document.documentElement.classList.add('rejstrik-otevreny');
    document.getElementById('pas-oddily').setAttribute('aria-expanded', 'true');
    document.querySelectorAll('.hlavicka, .pas, .stred, .okraj, .paticka').forEach((el) => { el.inert = true; });
    const b = document.querySelector('#oddily [aria-current]') || document.querySelector('#oddily button');
    if (b) b.focus();
  }
  function zavriRejstrik(vratFokus = true) {
    if (!document.documentElement.classList.contains('rejstrik-otevreny')) return;
    document.documentElement.classList.remove('rejstrik-otevreny');
    document.getElementById('pas-oddily').setAttribute('aria-expanded', 'false');
    document.querySelectorAll('.hlavicka, .pas, .stred, .okraj, .paticka').forEach((el) => { el.inert = false; });
    if (vratFokus) document.getElementById('pas-oddily').focus({ preventScroll: true });
  }

  // ---------- skupina List v rejstříku ----------
  function nabidkaListu() {
    Nastroje.registruj({ verze: '*', skupina: 'vystupy', text: 'Tisk a PDF', ikona: 'tisk', poradi: 95, akce: () => Tisk.nahled(true) });
    const box = document.getElementById('list-nabidka');
    const p = (id, text, ikona, fn) => { const b = CL.tlacitko(text, ikona, box); b.id = id; b.addEventListener('click', () => { zavriRejstrik(true); fn(); }); return b; };
    const k = p('zkontrolovat', 'Zkontrolovat list', 'kontrola', () => Kontrola.spust());
    h('span', { class: 'pocet', id: 'pocet-kontroly' }, k);
    const ko = p('tl-komentare', 'Komentáře', 'bublina', () => Komentare.otevri());
    h('span', { class: 'pocet zluty', id: 'pocet-komentaru' }, ko);
    const kz = p('krok-zpet-uzky', 'Vrátit poslední změnu', 'zpet', () => CL.krok(-1));
    kz.classList.add('jen-uzky');
    const kn = p('krok-znovu-uzky', 'Zopakovat vrácenou změnu', 'znovu', () => CL.krok(1));
    kn.classList.add('jen-uzky');
    CL.on('kroky', () => { kz.disabled = !CL.lzeZpet(); kn.disabled = !CL.lzeZnovu(); });
    p('hledat', 'Najít v listu', 'lupa', hledani);
    p('ukazka-odkaz', 'Ukázka vyplněného listu', 'oko', () => window.open(`?ukazka=${CL.aktivni}`, '_blank', 'noopener'));
    p('jak', 'O stránce', 'otaznik', () => Uvod.oStrance());
  }

  // ---------- stav uložení ----------
  function stavUlozeni() {
    const box = document.getElementById('stav-ulozeni');
    const { typ, kdy } = CL.stavUlozeni;
    const kopie = CL.kopieAktualni();
    const radek1 = { ceka: 'Ukládám…', ulozeno: `Uloženo v prohlížeči, ${CL.cas(kdy || CL.tedMin())}`, chyba: 'Do prohlížeče se nedaří ukládat',
      ukazka: 'Ukázka, změny se neukládají' }[typ] || (CL.jePrazdny(CL.aktivni) ? 'List je prázdný' : '');
    const radek2 = typ === 'chyba' ? 'Zkopírujte si odkaz.' : typ === 'ukazka' || CL.jePrazdny(CL.aktivni) ? '' :
      kopie === null ? 'Odkaz zatím nemáte zkopírovaný' : kopie ? 'Zkopírovaný odkaz je aktuální' : 'Zkopírovaný odkaz je starší než list';
    box.classList.toggle('chyba', typ === 'chyba');
    if (box.dataset.t === radek1 + radek2) return;
    box.dataset.t = radek1 + radek2;
    box.innerHTML = '';
    if (radek1) h('span', { text: radek1 }, box);
    if (radek2) h('span', { class: kopie === false || typ === 'chyba' ? 'upozorni' : null, text: radek2 }, box);
    document.getElementById('odkaz').classList.toggle('ceka', kopie === false);
    document.getElementById('odkaz-stav').textContent = kopie === false ? ', zkopírovaný odkaz je starší než list' : '';
    document.getElementById('odkaz-starsi').hidden = kopie !== false;
  }

  // ---------- hledání v listu ----------
  const bezHacku = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function hledani() {
    const v = CL.aktivni;
    const box = h('div', { class: 'hledani' });
    h('label', { for: 'hledat-co', text: 'Pole, bod, nástroj nebo slovo z toho, co je vyplněné' }, box);
    const inp = h('input', { type: 'search', id: 'hledat-co', autocomplete: 'off' }, box);
    const stav = h('p', { class: 'sr', role: 'status' }, box);
    const ul = h('ul', { class: 'hledani-vysledky' }, box);
    const polozky = [];
    for (const x of Formular.seznamOddilu(v)) polozky.push({ t: (x.cislo ? x.cislo + ' · ' : '') + x.nazev, d: 'oddíl', fn: () => jdi(x.id) });
    for (const [id, e] of CL.prvky[v]) {
      const el = Formular.kotva(v, id);
      if (!el || el.closest('[hidden]')) continue;
      const nazev = Formular.popis(v, id), obsah = CL.stav[v].t[id] || '';
      polozky.push({ t: nazev.charAt(0).toUpperCase() + nazev.slice(1), d: obsah ? CL.zkrat(obsah.replace(/\s+/g, ' '), 90) : e.b === 'bod' ? 'bod k rozmyšlení' : 'prázdné', hledej: nazev + ' ' + obsah, fn: () => Formular.ukaz(v, id) });
    }
    for (const [kde, d] of [['nastroje', 'nástroj'], ['vystupy', 'výstup']])
      document.querySelectorAll(`#${kde}-nabidka button`).forEach((b) => polozky.push({ t: b.querySelector('.popisek').textContent, d, fn: () => b.click() }));
    function kresli() {
      const q = bezHacku(inp.value.trim());
      ul.innerHTML = '';
      const slova = q.split(/\s+/).filter(Boolean);
      const nalez = slova.length ? polozky.filter((p) => { const t = bezHacku(p.hledej || p.t); return slova.every((s) => t.includes(s)); }) : polozky.slice(0, 12);
      if (!nalez.length) h('li', { class: 'poznamka', text: 'Nic takového v listu není. Zkuste jiné slovo.' }, ul);
      stav.textContent = !slova.length ? '' : nalez.length ? CL.tvar(nalez.length, 'výsledek', 'výsledky', 'výsledků') : 'Nic takového v listu není.';
      for (const p of nalez.slice(0, 40)) {
        const b = h('button', { type: 'button' }, h('li', {}, ul));
        h('span', { class: 'hledani-t', text: p.t }, b);
        h('span', { class: 'hledani-d', text: p.d }, b);
        b.addEventListener('click', () => { Nastroje.zavri(); p.fn(); });
      }
    }
    inp.addEventListener('input', kresli);
    box.addEventListener('keydown', (e) => {
      const tl = [...ul.querySelectorAll('button')], i = tl.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (tl[i + 1] || tl[0] || inp).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? tl[i - 1] : inp).focus(); }
      else if (e.key === 'Enter' && e.target === inp && tl[0]) { e.preventDefault(); tl[0].click(); }
    });
    kresli();
    Nastroje.otevri('Najít v listu', box);
    inp.focus();
  }

  // ---------- rozbalovací nabídky (details): zavřít ostatní, po výběru a na Esc ----------
  function nabidky() {
    document.querySelectorAll('.nabidka').forEach((d) => {
      d.addEventListener('toggle', () => { if (d.open) document.querySelectorAll('.nabidka').forEach((o) => { if (o !== d) o.open = false; }); });
      // fokus se vrátí na nabídku dřív, než akce otevře okno: po jeho zavření pak nespadne na konec stránky
      d.addEventListener('click', (e) => { if (e.target.closest('.nabidka-obsah button')) { d.querySelector('summary').focus(); d.open = false; } }, true);
      d.addEventListener('focusout', (e) => { if (d.open && e.relatedTarget && !d.contains(e.relatedTarget)) d.open = false; });
    });
    document.addEventListener('click', (e) => { document.querySelectorAll('.nabidka[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const d = document.querySelector('.nabidka[open]');
      if (d) { e.preventDefault(); d.open = false; d.querySelector('summary').focus(); return; }
      if (!document.querySelector('dialog[open]')) zavriRejstrik();
    });
  }

  CL.modul({
    init() {
      nabidkaListu();
      nabidky();
      const ik = (id, n) => document.getElementById(id).appendChild(CL.ikona(n));
      ik('krok-zpet', 'zpet'); ik('krok-znovu', 'znovu'); ik('pas-zpet', 'sipkaVlevo'); ik('pas-dal', 'sipkaVpravo'); ik('rejstrik-zavrit', 'krizek');
      document.querySelector('#nabidka-soubor > summary').prepend(CL.ikona('listy'));
      const odkaz = document.getElementById('odkaz');
      odkaz.appendChild(CL.ikona('odkaz'));
      h('span', { class: 'odkaz-dlouhy', text: 'Zkopírovat odkaz' }, odkaz);
      h('span', { class: 'odkaz-kratky', text: 'Sdílet' }, odkaz);
      h('span', { class: 'sr', id: 'odkaz-stav' }, odkaz);
      document.getElementById('zprava-vedouci').before(h('p', { id: 'odkaz-starsi', class: 'nabidka-stav', hidden: true, text: 'Zkopírovaný odkaz je starší než list.' }));
      document.querySelector('#nastroj-dialog .zavrit').appendChild(CL.ikona('krizek'));
      document.getElementById('dag-titulek').prepend(CL.ikona('dag'));
      const po = document.getElementById('pas-oddily');
      h('span', { class: 'sr', text: ', oddíly a nástroje' }, po);
      po.addEventListener('click', otevriRejstrik);
      document.body.addEventListener('click', (e) => { if (e.target === document.body) zavriRejstrik(); });      // ztmavená plocha kolem rejstříku
      document.querySelector('.preskocit').addEventListener('click', (e) => {      // adresa s listem zůstane, jak je
        e.preventDefault();
        const f = document.getElementById('formular');
        f.focus({ preventScroll: true });
        Formular.posun(f);
      });
      document.getElementById('rejstrik-zavrit').addEventListener('click', () => zavriRejstrik());
      document.getElementById('pas-zpet').addEventListener('click', () => soused(-1));
      document.getElementById('pas-dal').addEventListener('click', () => soused(1));
      document.getElementById('nahled-zpet').addEventListener('click', () => Tisk.nahled(false));
      document.getElementById('o-strance').addEventListener('click', () => Uvod.oStrance());
      uzky.addEventListener('change', () => zavriRejstrik(false));
      CL.on('oddily', (v) => { if (v === CL.aktivni) rejstrik(v); });
      CL.on('verze', (v) => { ted = Formular.seznamOddilu(v)[0].id; rejstrik(v); sleduj(); });
      CL.on('zmena', (v, typ) => { if (v === CL.aktivni && (typ === 'k' || typ === 'gt')) rejstrik(v); });
      CL.on('rezim', () => { rejstrik(); sleduj(); });
      CL.on('ulozeni', stavUlozeni);
      CL.on('verze', stavUlozeni);
      CL.on('nacteno', (v) => { if (v === CL.aktivni) stavUlozeni(); });
      // výška lepicí hlavičky pro odsazení posunu (WCAG 2.4.11)
      const hl = document.querySelector('.hlavicka');
      const zmer = () => {
        const lep = [hl, document.getElementById('pas')].filter((el) => getComputedStyle(el).position === 'sticky' && getComputedStyle(el).display !== 'none');
        document.documentElement.style.setProperty('--hlavicka', `${lep.reduce((n, el) => n + el.offsetHeight, 0)}px`);
      };
      zmer();
      window.addEventListener('resize', zmer);
      if (window.ResizeObserver) new ResizeObserver(zmer).observe(hl);
      document.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); hledani(); }
      });
    },
  });

  return { jdi, zavriRejstrik, rejstrik, hledani, oznac, get ted() { return ted; } };
})();
