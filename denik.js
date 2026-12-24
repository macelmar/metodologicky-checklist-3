/* Deník výzkumu (všechny verze listu): krátké datované zápisy, ze kterých jde vložit odchylky a podklady pro diskusi do listu
   a zkopírovat přehled použití AI. Stav: CL.stav[v].dn = { z: [{ i, d: 'RRRR-MM-DD', y: typ, x: text, n, u }], k }.
   Typy y: r rozhodnutí, o odchylka od plánu, k konzultace, p postřeh, a použití AI, d do diskuse. U použití AI je x to, k čemu
   nástroj posloužil, n název nástroje a u co se s výstupem stalo. Klíč k patří přípravě konzultace (konzultace.js).
   Rozepsaný zápis se ukládá průběžně jako poslední v seznamu, takže ho zavření okna ani stránky nesmaže. */
'use strict';
window.Denik = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  // typ → název a otázka, na kterou zápis odpovídá (popisek textového pole)
  const TYPY = {
    r: ['Rozhodnutí', 'Co jsem rozhodl/a a proč'],
    o: ['Odchylka od plánu', 'Co se proti plánu změnilo a proč'],
    k: ['Konzultace', 'Na čem jsme se domluvili'],
    p: ['Postřeh', 'Čeho jsem si všiml/a'],
    a: ['Použití AI', 'K čemu jsem nástroj použil/a'],
    d: ['Do diskuse', 'Co má zaznít v diskusi nebo v limitech'],
  };
  const VYSTUP = 'Co jsem s výstupem udělal/a';
  const DLOUHY = 500;                               // delší zápis: upozornění na délku odkazu

  // ---------- data ----------
  const text = (x, max = 3000) => (typeof x === 'string' ? x : '').slice(0, max);
  const maObsah = (z) => !!(z.x.trim() || (z.y === 'a' && ((z.n || '').trim() || (z.u || '').trim())));
  const dnes = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  /** '2027-02-14' → '14. 2. 2027' */
  const datum = (d) => (d ? d.split('-').reverse().map(Number).join('. ') : 'bez data');

  /** Zápisy z listu; list mohl přijít z cizího odkazu, proto se kontroluje každý klíč. */
  function zapisy(v) {
    const z = (CL.stav[v].dn || {}).z;
    return (Array.isArray(z) ? z : []).filter((x) => x && typeof x === 'object').map((x) => ({
      i: text(x.i, 20) || CL.noveId(4), d: /^\d{4}-\d\d-\d\d$/.test(x.d) ? x.d : '', y: Object.hasOwn(TYPY, x.y) ? x.y : 'p',
      x: text(x.x), n: text(x.n, 200), u: text(x.u) })).filter(maObsah);
  }
  function uloz(v, seznam) {
    const z = seznam.filter(maObsah).map(({ i, d, y, x, n, u }) => {
      const c = { i, d, y, x: x.trim() };
      if (y === 'a' && n.trim()) c.n = n.trim();
      if (y === 'a' && u.trim()) c.u = u.trim();
      return c;
    });
    const { k } = CL.stav[v].dn || {};
    const dn = { ...(z.length ? { z } : {}), ...(k ? { k } : {}) };
    CL.nastavData(v, 'dn', Object.keys(dn).length ? dn : null);
  }
  /** Přidá hotový zápis (volá konzultace.js a plan.js). */
  const pridej = (v, y, x, d = dnes()) => uloz(v, [...zapisy(v), { i: CL.noveId(4), d, y, x, n: '', u: '' }]);

  // ---------- výstupy ----------
  const jedenRadek = (t) => t.trim().replace(/\s*\n\s*/g, ' ');
  const veta = (t) => { const s = jedenRadek(t); return s && !/[.!?…]$/.test(s) ? s + '.' : s; };
  const CIL = {
    o: (v) => CL.prvky[v].get((CL.D.role[v] || {}).odchylky),
    d: (v) => N.polePodleKlice(v, /^Výklad 2\.1/),   // Co může závěry ohrozit (kvalitativní: Co smím tvrdit a o kom, přehled: Limity přehledu)
  };
  /** Pole v listu, které je zrovna vidět (odchylky od protokolu má jen systematický přehled), nebo undefined. */
  const cil = (v, y) => { const e = CIL[y](v), k = e && Formular.kotva(v, e.id); return k && !k.closest('[hidden]') ? e : undefined; };
  const radekDoListu = (z) => (z.y === 'o' ? `${datum(z.d)}: ` : '') + jedenRadek(z.x);

  /** Přidá do pole listu zápisy typu y, které v něm ještě nejsou. */
  function vlozDoListu(v, y, seznam) {
    const pole = CIL[y](v), ted = CL.stav[v].t[pole.id] || '';
    const nove = seznam.filter((z) => z.y === y && z.x.trim() && !jedenRadek(ted).includes(jedenRadek(z.x)));
    const ukaz = { text: 'Ukázat v listu', fn: () => { N.zavri(); Formular.ukaz(v, pole.id); } };
    if (!nove.length) { CL.zprava(`V poli „${pole.text}“ už všechny tyto zápisy jsou.`, false, ukaz); return; }
    CL.nastavText(v, pole.id, [ted.trimEnd(), ...podleData(nove).map(radekDoListu)].filter(Boolean).join('\n'));
    CL.zprava(`Do pole „${pole.text}“ ${nove.length === 1 ? 'přibyl 1 zápis' : nove.length < 5 ? `přibyly ${nove.length} zápisy` : `přibylo ${nove.length} zápisů`}.`, false, ukaz);
  }
  const podleData = (seznam) => seznam.map((z, i) => [z, i]).sort(([a, i], [b, j]) => a.d.localeCompare(b.d) || i - j).map(([z]) => z);

  /** Přehled použití AI jako věty pro prohlášení v práci. */
  const textAI = (seznam) => podleData(seznam.filter((z) => z.y === 'a'))
    .map((z) => [`${z.n.trim() || '[doplňte nástroj]'} (${datum(z.d)}): ${veta(z.x) || '[doplňte, k čemu]'}`, `${VYSTUP}: ${veta(z.u) || '[doplňte]'}`].join(' ')).join('\n');

  // ---------- okno ----------
  /** Otevře deník; s upravit = id otevře rovnou úpravu tohoto zápisu (volá plan.js, když chybí důvod změny). */
  function denik(v, upravit) {
    const seznam = zapisy(v);
    const prazdny = (y = 'r', d = dnes()) => ({ i: CL.noveId(4), d, y, x: '', n: '', u: '' });
    let novy = prazdny(), filtr = '', upravuji = seznam.find((z) => z.i === upravit) || null;
    const pozdeji = N.prubezne(() => uloz(v, [...seznam, novy]));

    const box = h('div', { class: 'denik' });
    const form = h('div', { class: 'denik-novy' }, box);
    h('p', { class: 'poznamka', text: 'Deník je součástí listu. Uvidí ho každý, komu pošlete odkaz, proto do něj nepište jména ani jiné údaje, podle kterých by šlo participanty poznat.' }, box);
    const filtry = h('div', { class: 'denik-filtry', role: 'group', 'aria-label': 'Které zápisy ukázat' }, box);
    const vystupy = h('div', { class: 'denik-vystupy' }, box);
    const misto = h('div', {}, box);

    /** Pole jednoho zápisu: typ, datum, text a u použití AI nástroj a výstup. Píše rovnou do objektu z. */
    function pole(kam, z) {
      const id = 'dn-' + CL.noveId(4);
      const typy = h('fieldset', { class: 'radek denik-typy' }, kam);
      h('legend', { class: 'sr', text: 'Typ zápisu' }, typy);
      const volby = h('div', { class: 'volby' }, typy);
      const m = h('div', { class: 'denik-pole' }, kam);
      const obal = (trida, popis, prvek) => {
        const o = h('div', { class: trida }, m);
        const lab = h('label', { for: `${id}-${trida}`, text: popis }, o);
        prvek.id = `${id}-${trida}`;
        o.appendChild(prvek);
        return { o, lab, prvek };
      };
      const den = obal('denik-datum', 'Datum', h('input', { type: 'date', value: z.d }));
      const co = obal('denik-text', '', h('textarea', { rows: 2, maxlength: '3000' }));
      const nastroj = obal('denik-nastroj', 'Nástroj a verze', h('input', { type: 'text', maxlength: '200', autocomplete: 'off' }));
      const vystup = obal('denik-vystup', VYSTUP, h('textarea', { rows: 2, maxlength: '3000' }));
      const delka = h('p', { class: 'poznamka denik-delka', hidden: true, text: 'Dlouhé zápisy prodlužují odkaz na list. Obvykle stačí jedna nebo dvě věty.' }, m);
      co.prvek.value = z.x;
      nastroj.prvek.value = z.n;
      vystup.prvek.value = z.u;
      const podleTypu = () => {
        co.lab.textContent = TYPY[z.y][1];
        m.classList.toggle('ai', z.y === 'a');
        nastroj.o.hidden = vystup.o.hidden = z.y !== 'a';
        delka.hidden = z.x.length + z.u.length < DLOUHY;
      };
      const zmena = () => { podleTypu(); Formular.roztahni(co.prvek); Formular.roztahni(vystup.prvek); pozdeji(); };
      for (const [y, [nazev]] of Object.entries(TYPY)) {
        const l = h('label', { class: 'volba' }, volby);
        const r = h('input', { type: 'radio', name: `${id}-typ`, value: y }, l);
        r.checked = y === z.y;
        h('span', { text: nazev }, l);
        r.addEventListener('change', () => { z.y = y; zmena(); });
      }
      den.prvek.addEventListener('change', () => { z.d = den.prvek.value || dnes(); den.prvek.value = z.d; zmena(); });
      co.prvek.addEventListener('input', () => { z.x = co.prvek.value; zmena(); });
      nastroj.prvek.addEventListener('input', () => { z.n = nastroj.prvek.value; zmena(); });
      vystup.prvek.addEventListener('input', () => { z.u = vystup.prvek.value; zmena(); });
      podleTypu();
      return { co: co.prvek, roztahni: () => { Formular.roztahni(co.prvek); Formular.roztahni(vystup.prvek); } };
    }

    function kresliNovy(fokus) {
      form.innerHTML = '';
      const p = pole(form, novy);
      const chyba = h('p', { class: 'chyba-text', role: 'alert', hidden: true, text: 'Nejdřív napište, co se má zapsat.' }, form);
      const pridat = CL.tlacitko('Zapsat do deníku', 'plus', form, 'hlavni');
      const zapis = () => {
        if (!maObsah(novy)) { chyba.hidden = false; p.co.focus(); return; }
        seznam.push(novy);
        if (filtr && filtr !== novy.y) filtr = '';
        novy = prazdny(novy.y, novy.d);
        pozdeji();
        kresliNovy(true);
        kresli();
        CL.zprava('Zápis je v deníku.');
      };
      pridat.addEventListener('click', zapis);
      form.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); zapis(); } };
      if (fokus) p.co.focus({ preventScroll: true });
      return p;
    }

    /** Filtry, výstupy a seznam podle vybraného typu. */
    function kresli() {
      const typy = Object.keys(TYPY).filter((y) => seznam.some((z) => z.y === y));
      if (filtr && !typy.includes(filtr)) filtr = '';
      filtry.innerHTML = '';
      filtry.hidden = typy.length < 2;
      for (const y of ['', ...typy]) {
        const n = seznam.filter((z) => !y || z.y === y).length;
        const b = h('button', { type: 'button', class: 'denik-filtr', 'data-typ': y, 'aria-pressed': String(filtr === y) }, filtry);
        h('span', { text: y ? TYPY[y][0] : 'Vše' }, b);
        h('span', { class: 'denik-pocet', text: String(n) }, b);
        b.addEventListener('click', () => { filtr = y; upravuji = null; kresli(); filtry.querySelector(`[data-typ="${y}"]`).focus({ preventScroll: true }); });
      }
      vystupy.innerHTML = '';
      const vystup = (y, popis, ikona, fn) => {
        if (typy.includes(y) && (!filtr || filtr === y)) CL.tlacitko(popis, ikona, vystupy, 'male').addEventListener('click', fn);
      };
      if (cil(v, 'o')) vystup('o', 'Vložit odchylky do listu', 'sipkaVpravo', () => vlozDoListu(v, 'o', seznam));
      if (cil(v, 'd')) vystup('d', `Vložit do pole „${cil(v, 'd').text}“`, 'sipkaVpravo', () => vlozDoListu(v, 'd', seznam));
      vystup('a', 'Zkopírovat přehled použití AI', 'kopirovat', async () => {
        const ok = await CL.doSchranky(textAI(seznam));
        CL.zprava(ok ? 'Přehled použití AI je zkopírovaný. Můžete ho vložit do prohlášení v práci.' : 'Přehled se nepodařilo zkopírovat.', !ok);
      });
      vystupy.hidden = !vystupy.children.length;

      misto.innerHTML = '';
      const ukazat = podleData(seznam.filter((z) => !filtr || z.y === filtr)).reverse();
      if (!seznam.length) h('p', { class: 'denik-prazdny', text: 'Deník je zatím prázdný. První zápis může být třeba to, co jste rozhodl/a na poslední konzultaci.' }, misto);
      else if (filtr === 'a') tabulkaAI(ukazat);
      else {
        const ul = h('ul', { class: 'denik-seznam' }, misto);
        for (const z of ukazat) {
          const li = h('li', { class: 'denik-zapis', 'data-i': z.i }, ul);
          if (upravuji === z) { uprava(li, z); continue; }
          h('span', { class: 'denik-kdy', text: datum(z.d) }, li);
          const co = h('div', { class: 'denik-co' }, li);
          h('span', { class: 'denik-typ', text: TYPY[z.y][0] + (z.y === 'a' && z.n.trim() ? `: ${z.n.trim()}` : '') }, co);
          if (z.x.trim()) h('p', { text: z.x }, co);
          if (z.y === 'a') h('p', { class: z.u.trim() ? null : 'poznamka', text: z.u.trim() ? `${VYSTUP}: ${z.u}` : `Doplňte: ${VYSTUP.toLowerCase()}` }, co);
          akce(li, z);
        }
      }
    }

    /** Tabulka použití AI: datum, nástroj, k čemu, co s výstupem. Na telefonu se skládá do karet. */
    function tabulkaAI(radky) {
      const t = h('table', { class: 'tabulka denik-ai' }, misto);
      const sloupce = ['Datum', 'Nástroj', 'K čemu', VYSTUP];
      const hr = h('tr', {}, h('thead', {}, t));
      for (const s of sloupce) h('th', { scope: 'col', text: s }, hr);
      h('span', { class: 'sr', text: 'Úpravy' }, h('th', { scope: 'col' }, hr));
      const tb = h('tbody', {}, t);
      for (const z of radky) {
        const tr = h('tr', { 'data-i': z.i }, tb);
        if (upravuji === z) { uprava(h('td', { colspan: '5' }, tr), z); continue; }
        [datum(z.d), z.n.trim(), z.x.trim(), z.u.trim()].forEach((x, i) =>
          h('td', { 'data-popis': sloupce[i], class: x ? null : 'denik-chybi', text: x || 'doplňte' }, tr));
        akce(h('td', {}, tr), z);
      }
    }

    function akce(kam, z) {
      const a = h('div', { class: 'denik-akce' }, kam);
      const kdo = `${TYPY[z.y][0].toLowerCase()} z ${datum(z.d)}`;
      h('button', { type: 'button', class: 'male upravit', text: 'Upravit', 'aria-label': `Upravit: ${kdo}` }, a)
        .addEventListener('click', () => { upravuji = z; kresli(); misto.querySelector(`[data-i="${CSS.escape(z.i)}"] textarea`).focus(); });
      const pryc = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': `Smazat: ${kdo}`, title: 'Smazat' }, a);
      pryc.appendChild(CL.ikona('krizek'));
      pryc.addEventListener('click', () => smaz(z));
    }
    function uprava(kam, z) {
      const u = h('div', { class: 'denik-uprava' }, kam);
      const p = pole(u, z);
      h('button', { type: 'button', class: 'hlavni male', text: 'Hotovo' }, u).addEventListener('click', () => {
        upravuji = null;
        if (!maObsah(z)) { smaz(z); return; }
        kresli();
        const b = misto.querySelector(`[data-i="${CSS.escape(z.i)}"] .upravit`);
        if (b) b.focus();
      });
      requestAnimationFrame(p.roztahni);
    }
    /** Smaže zápis; fokus přejde na sousední a zápis jde vrátit na stejné místo. */
    function smaz(z) {
      const kde = seznam.indexOf(z);
      const tlacitka = () => [...misto.querySelectorAll('.denik-akce .jen-ikona')];
      const poradi = tlacitka().findIndex((b) => b === document.activeElement);
      seznam.splice(kde, 1);
      pozdeji();
      kresli();
      const zbyla = tlacitka();
      (zbyla[Math.min(Math.max(poradi, 0), zbyla.length - 1)] || form.querySelector('textarea')).focus();
      if (!maObsah(z)) return;
      CL.zprava('Zápis je smazaný.', false, { text: 'Vrátit zpět', fn: () => {
        if (!box.isConnected) { uloz(v, [...zapisy(v), z]); return; }
        seznam.splice(kde, 0, z);
        pozdeji();
        kresli();
        const b = misto.querySelector(`[data-i="${CSS.escape(z.i)}"] .upravit`);
        if (b) b.focus();
      } });
    }

    const prvni = kresliNovy();
    kresli();
    N.otevri('Deník výzkumu', box);
    prvni.roztahni();
    const uprava1 = misto.querySelector('.denik-uprava .denik-text textarea');
    if (uprava1) { uprava1.focus(); uprava1.selectionStart = uprava1.value.length; return; }
    if (window.matchMedia('(pointer: fine)').matches) prvni.co.focus({ preventScroll: true });   // na telefonu by hned vyjela klávesnice
  }

  // ---------- tisk ----------
  function tabulkaTisk(nadpis, hlavicka, radky) {
    if (!radky.length) return null;
    const s = h('section');
    h('h2', { text: nadpis }, s);
    const t = h('table', { class: 'denik-tisk' }, s);
    const hr = h('tr', {}, h('thead', {}, t));
    for (const x of hlavicka) h('th', { text: x }, hr);
    const tb = h('tbody', {}, t);
    for (const r of radky) { const tr = h('tr', {}, tb); for (const x of r) h('td', { text: x }, tr); }
    return s;
  }
  const prilohaDenik = (v) => tabulkaTisk('Deník výzkumu', ['Datum', 'Typ', 'Zápis'],
    podleData(zapisy(v)).filter((z) => z.y !== 'a').map((z) => [datum(z.d), TYPY[z.y][0], z.x]));
  const prilohaAI = (v) => tabulkaTisk('Použití nástrojů AI', ['Datum', 'Nástroj', 'K čemu', VYSTUP],
    podleData(zapisy(v)).filter((z) => z.y === 'a').map((z) => [datum(z.d), z.n, z.x, z.u]));

  N.registruj({ verze: '*', text: 'Deník výzkumu', ikona: 'kniha', akce: denik, poradi: 90,
    kotva: (v) => (CIL.o(v) || {}).id,
    vysledek: (v) => { const n = zapisy(v).length; return n ? CL.tvar(n, 'zápis', 'zápisy', 'zápisů') : ''; } });
  CL.modul({ init() { Tisk.priloha(prilohaDenik); Tisk.priloha(prilohaAI); } });
  return { denik, zapisy, pridej, dnes, datum };
})();
