/* Tabulka studií: jedna karta na studii, na široké obrazovce tabulka; řazení, skupiny podle tématu, hledání, CSV, příloha k tisku.
   Stav: CL.stav[v].st = { r: [{ c citace (nebo jen DOI), d design, n vzorek, m míry, v hlavní výsledek, k kvalita,
   t témata oddělená čárkou, p poznámka }] }. Prázdné klíče se neukládají; řazení a hledání se neukládá.
   Na api.crossref.org se posílá jen DOI, a to až po stisku tlačítka. Tabulka je v odkazu na list, proto nástroj ukazuje jeho délku. */
'use strict';
window.Studie = (function () {
  const { h } = CL;
  const N = window.Nastroje;

  const SLOUPCE = [
    ['c', 'Citace', 'Citace podle APA 7, nebo jen DOI', ''],
    ['d', 'Design', 'Design', 'např. průřezová, experiment, rozhovory'],
    ['n', 'Vzorek', 'Vzorek', 'počet a kdo to byl'],
    ['m', 'Míry', 'Čím se měřilo', 'nástroje a jejich zkratky'],
    ['v', 'Hlavní výsledek', 'Hlavní výsledek', 'velikost efektu s 95% CI, u kvalitativní studie hlavní zjištění'],
    ['k', 'Kvalita', 'Kvalita', 'hodnocení podle vašeho nástroje nebo kritérií'],
    ['t', 'Téma', 'Témata, oddělená čárkou', 'podle čeho budete studie v textu spojovat'],
    ['p', 'Poznámka', 'Poznámka', ''],
  ];
  const NAZEV = Object.fromEntries(SLOUPCE.map(([k, n]) => [k, n]));
  const MAX = 500;

  // ---------- data ----------
  const slovo = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '').slice(0, 5000);
  /** Data z listu se správnými typy (odkaz mohl vzniknout kdekoli). */
  function cti(v) {
    const r = (CL.stav[v].st || {}).r;
    return (Array.isArray(r) ? r : []).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, MAX)
      .map((x) => Object.fromEntries(SLOUPCE.map(([k]) => [k, slovo(x[k])])));
  }
  const prazdna = () => Object.fromEntries(SLOUPCE.map(([k]) => [k, '']));
  const plna = (x) => SLOUPCE.some(([k]) => x[k].trim());
  function kUlozeni(r) {
    const out = r.filter(plna).map((x) => Object.fromEntries(SLOUPCE.filter(([k]) => x[k].trim()).map(([k]) => [k, x[k].trim()])));
    return out.length ? { r: out } : null;
  }
  const temata = (x) => { const bylo = new Set(); return x.t.split(/[,;\n]+/).map((t) => t.trim()).filter((t) => t && !bylo.has(t.toLowerCase()) && bylo.add(t.toLowerCase())); };
  /** Skupiny podle tématu: [{ nazev, r: [studie…] }] podle abecedy; studie s víc tématy je ve víc skupinách. */
  function skupiny(r) {
    const m = new Map();
    for (const x of r) for (const t of temata(x)) { const k = t.toLowerCase(); if (!m.has(k)) m.set(k, { nazev: t, r: [] }); m.get(k).r.push(x); }
    return [...m.values()].sort((a, b) => a.nazev.localeCompare(b.nazev, 'cs'));
  }

  // ---------- citace ----------
  /** Text je jen DOI (i jako odkaz)? Vrátí ho bez předpony, jinak ''. */
  function jenDoi(t) {
    const x = t.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').replace(/[.,;]$/, '');
    return /^10\.\d{4,9}\/\S+$/.test(x) ? x : '';
  }
  /** Krátké označení studie: „Kroenke et al., 2001“, u nenačteného DOI samotné DOI, jinak začátek citace. */
  function kratce(x) {
    const c = x.c.trim();
    if (!c) return 'Studie bez citace';
    if (jenDoi(c)) return `DOI ${jenDoi(c)}`;
    const k = window.Mereni && Mereni.kratkaCitace ? Mereni.kratkaCitace(c) : '';
    return k && k.length < 80 ? k : c.length > 70 ? c.slice(0, 70).trimEnd() + '…' : c;
  }
  const rok = (x) => { const m = /\((\d{4})/.exec(x.c) || /\b(19|20)\d\d\b/.exec(x.c); return m ? parseInt(m[1].length === 4 ? m[1] : m[0], 10) : 0; };

  /** Citace podle APA 7 z Crossrefu; posílá se jen DOI. Dotaz je společný s Měřicími nástroji. */
  async function nactiCitaci(doi) {
    if (!window.Mereni || !Mereni.nactiDoi) throw new Error('Načtení citace teď nefunguje, citaci napište.');
    return (await Mereni.nactiDoi(doi)).replace(/ Portico\.(?= https?:)/, '');
  }

  // ---------- CSV ----------
  /** Buňka pro Excel: text začínající = + - @ by Excel bral jako vzorec, proto dostane apostrof (čísla ne). */
  function bunka(t) {
    const x = /^[=+\-@\t]/.test(t) && !/^[+-]?[\d\s.,]+$/.test(t) ? `'${t}` : t;
    return /[";\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  }
  const doCsv = (r) => '\ufeff' + [SLOUPCE.map(([, n]) => n), ...r.map((x) => SLOUPCE.map(([k]) => x[k].trim()))]
    .map((radek) => radek.map(bunka).join(';')).join('\r\n') + '\r\n';
  /** Rozebere CSV; oddělovač (; , tabulátor) pozná z prvního řádku. */
  function zCsv(t) {
    const text = t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    const prvni = text.split('\n')[0].replace(/"[^"]*"/g, '');
    const odd = [';', '\t', ','].sort((a, b) => prvni.split(b).length - prvni.split(a).length)[0];
    const out = [[]];
    let b = '', uvnitr = false;
    for (let i = 0; i < text.length; i++) {
      const z = text[i];
      if (uvnitr) { if (z !== '"') b += z; else if (text[i + 1] === '"') { b += '"'; i++; } else uvnitr = false; }
      else if (z === '"' && !b) uvnitr = true;
      else if (z === odd) { out[out.length - 1].push(b); b = ''; }
      else if (z === '\n') { out[out.length - 1].push(b); b = ''; out.push([]); }
      else b += z;
    }
    out[out.length - 1].push(b);
    return out.filter((r) => r.some((x) => x.trim()));
  }
  const bezDiakritiky = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const HLAVICKY = { c: ['citace', 'citation', 'zdroj', 'reference', 'studie', 'study'], d: ['design'], n: ['vzorek', 'sample', 'n'], m: ['miry', 'cim se merilo', 'nastroje', 'measures'],
    v: ['hlavni vysledek', 'vysledek', 'vysledky', 'results', 'main result'], k: ['kvalita', 'quality'], t: ['tema', 'temata', 'theme', 'themes'], p: ['poznamka', 'poznamky'],
    doi: ['doi'], autor: ['author'], rok: ['publication year', 'year'], nazev: ['title'] };      // poslední řádek: export ze Zotera
  /** Studie z CSV: sloupce podle názvu v prvním řádku. Vrátí null, když první řádek názvy sloupců nemá. */
  function studieZCsv(t) {
    const radky = zCsv(t);
    if (!radky.length) return null;
    const hl = radky[0].map(bezDiakritiky);
    const kde = Object.fromEntries(Object.entries(HLAVICKY).map(([k, jmena]) => [k, hl.findIndex((x) => jmena.includes(x))]).filter(([, i]) => i >= 0));
    if (!('c' in kde) && !('doi' in kde) && !('nazev' in kde)) return null;
    return radky.slice(1, MAX + 1).map((r) => {
      const hod = (k) => (k in kde ? slovo(r[kde[k]]).trim().replace(/^'(?=[=+\-@])/, '') : '');
      const x = Object.fromEntries(SLOUPCE.map(([k]) => [k, hod(k)]));
      if (!x.c) x.c = hod('doi') || [hod('autor'), hod('rok') && `(${hod('rok')}).`, hod('nazev') && `${hod('nazev')}.`].filter(Boolean).join(' ');
      return x;
    }).filter(plna);
  }
  /** Soubor v UTF-8, nebo ve windows-1250 (tak ukládá CSV český Excel). */
  async function textSouboru(f) {
    const b = await f.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (_) { return new TextDecoder('windows-1250').decode(b); }
  }
  /** Podle čeho se pozná stejná studie: DOI z citace, jinak celá citace. */
  function stejna(x) {
    const m = /10\.\d{4,9}\/\S+/.exec(x.c);
    return (m ? m[0].replace(/[.,;)]+$/, '') : x.c.replace(/\s+/g, ' ').trim()).toLowerCase();
  }

  // ---------- okno nástroje ----------
  let rozepsaneDoi = '';                             // vložený seznam DOI, který se ještě nepřidal; přežije zavření okna
  function otevriStudie(v) {
    const data = { r: cti(v) }, idListu = CL.stav[v].i;
    const okno = document.getElementById('nastroj-dialog');
    const uloz = N.prubezne(() => { if (idListu && CL.stav[v].i !== idListu) return; CL.nastavData(v, 'st', kUlozeni(data.r)); delkaOdkazu(); });
    const tlacitka = new Map();                      // studie → její první tlačítko v tabulce (kvůli fokusu)
    let otevrena = null;                             // studie, jejíž karta je rozbalená
    let razeni = 'zapis', hledat = '', tema = '', zavreno = false, nacita = false, poradi = 0;

    const box = h('div', { class: 'st' });
    h('p', { class: 'poznamka', text: 'Ke každé studii, o kterou se práce opírá, zapište, co z ní potřebujete: design, vzorek, čím se měřilo, hlavní výsledek a téma. ' +
      'Stačí DOI, citaci stránka načte z Crossrefu (pošle se jen DOI).' }, box);
    const nahore = h('div', { class: 'dialog-tlacitka st-nahore' }, box);
    const pridat = CL.tlacitko('Přidat studii', 'plus', nahore, 'hlavni');
    const nacistVse = h('button', { type: 'button', hidden: true }, nahore);
    const prubeh = h('p', { class: 'poznamka', role: 'status' }, box);
    const vic = h('details', { class: 'st-vic' }, box);
    h('summary', { text: 'Přidat víc studií najednou' }, vic);
    const vicMrizka = h('div', { class: 'st-vic-mrizka' }, vic);
    const zDoi = h('div', {}, vicMrizka);
    h('label', { for: 'st-doi', text: 'Seznam DOI, každé na nový řádek' }, zDoi);
    const doiPole = h('textarea', { id: 'st-doi', rows: 3, spellcheck: 'false', placeholder: '10.xxxx/…' }, zDoi);
    doiPole.value = rozepsaneDoi;
    vic.open = !!rozepsaneDoi.trim();
    doiPole.addEventListener('input', () => { rozepsaneDoi = doiPole.value; });
    const doiPridat = h('button', { type: 'button', text: 'Přidat a načíst citace' }, h('div', { class: 'dialog-tlacitka' }, zDoi));
    const zTabulky = h('div', {}, vicMrizka);
    h('p', { class: 'st-popis', text: 'Tabulka z Excelu nebo ze Zotera (CSV)' }, zTabulky);
    h('p', { class: 'poznamka', text: 'V prvním řádku mají být názvy sloupců: Citace (nebo DOI), Design, Vzorek, Míry, Hlavní výsledek, Kvalita, Téma, Poznámka. Na pořadí a počtu sloupců nezáleží.' }, zTabulky);
    const soubor = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', hidden: true, 'aria-label': 'Soubor CSV s tabulkou studií' }, zTabulky);
    const nahrat = h('button', { type: 'button', text: 'Nahrát tabulku' }, h('div', { class: 'dialog-tlacitka' }, zTabulky));

    const souhrnBox = h('div', { class: 'vysledek st-souhrn', role: 'status', hidden: true }, box);
    const filtry = h('div', { class: 'st-filtry', hidden: true }, box);
    const pole = (popisek, el, id) => { const d = h('div', {}, filtry); h('label', { for: id, text: popisek }, d); el.id = id; d.appendChild(el); return el; };
    const hledatPole = pole('Hledat v tabulce', h('input', { type: 'search', autocomplete: 'off' }), 'st-hledat');
    const temaPole = pole('Téma', h('select'), 'st-tema');
    const raditPole = pole('Seřadit', h('select'), 'st-radit');
    for (const [k, t] of [['zapis', 'podle zápisu'], ['citace', 'podle citace'], ['rok', 'od nejnovější'], ['tema', 'do skupin podle tématu']]) h('option', { value: k, text: t }, raditPole);
    const zobrazeno = h('p', { class: 'poznamka st-zobrazeno', role: 'status' }, box);
    const seznam = h('div', { class: 'st-seznam' }, box);
    const delka = h('div', { class: 'st-delka' }, box);
    const pata = h('div', { class: 'lista-akci' }, box);
    h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata).addEventListener('click', N.zavri);
    const csv = CL.tlacitko('Stáhnout tabulku (CSV)', 'stahnout', pata);

    // ---------- seznam studií ----------
    function vyber() {
      const q = bezDiakritiky(hledat);
      const r = data.r.filter((x) => x === otevrena || ((!q || bezDiakritiky(SLOUPCE.map(([k]) => x[k]).join(' ')).includes(q)) &&
        (!tema || (tema === '-' ? !temata(x).length : temata(x).some((t) => t.toLowerCase() === tema)))));
      if (razeni === 'rok') r.sort((a, b) => rok(b) - rok(a));
      else if (razeni !== 'zapis') r.sort((a, b) => (!a.c.trim()) - (!b.c.trim()) || a.c.localeCompare(b.c, 'cs'));
      return r;
    }
    function kresli() {
      const r = vyber();
      seznam.innerHTML = '';
      tlacitka.clear();
      poradi = 0;
      if (r.length) {
        const sloupce = SLOUPCE.filter(([k]) => k === 'c' || data.r.some((x) => x[k].trim()));   // prázdné sloupce se neukazují
        const t = h('table', { class: 'tabulka st-tabulka' }, seznam);
        h('caption', { class: 'sr', text: 'Studie' }, t);
        const hr = h('tr', {}, h('thead', { hidden: !r.some((x) => x !== otevrena) }, t));
        for (const [k, n] of sloupce) h('th', { scope: 'col', class: `st-${k}`, text: k === 'c' ? 'Studie' : n }, hr);
        let kartaJe = false;
        const cast = (skupina, nadpis) => {
          const tb = h('tbody', {}, t);
          if (nadpis) h('th', { colspan: sloupce.length, scope: 'rowgroup', class: 'st-skupina', text: nadpis }, h('tr', {}, tb));
          for (const x of skupina) { radek(tb, x, sloupce, !kartaJe); if (x === otevrena) kartaJe = true; }
        };
        if (razeni === 'tema') {
          const sk = skupiny(r).filter((s) => !tema || tema === '-' || s.nazev.toLowerCase() === tema || s.r.includes(otevrena));
          for (const s of sk) cast(s.r, `${s.nazev}: ${CL.tvar(s.r.length, 'studie', 'studie', 'studií')}`);
          const bez = r.filter((x) => !temata(x).length);
          if (bez.length) cast(bez, `Bez tématu: ${CL.tvar(bez.length, 'studie', 'studie', 'studií')}`);
        } else cast(r);
        seznam.querySelectorAll('textarea').forEach(Formular.roztahni);
      }
      ukazSouhrn(r.length);
    }
    /** Řádek tabulky; rozbalená studie má místo řádku kartu (ve víc skupinách jen poprvé). */
    function radek(tb, x, sloupce, sKartou) {
      const tr = h('tr', { class: x === otevrena && sKartou ? 'st-karta-radek' : null }, tb);
      if (x === otevrena && sKartou) { karta(h('td', { colspan: sloupce.length, class: 'st-karta-bunka' }, tr), x); return; }
      for (const [k, n] of sloupce) {
        const td = h(k === 'c' ? 'th' : 'td', { class: `st-${k}`, 'data-l': n, scope: k === 'c' ? 'row' : null }, tr);
        if (k !== 'c') { td.textContent = k === 't' ? temata(x).join(', ') : x[k]; if (!x[k].trim()) td.classList.add('prazdna'); continue; }
        const b = h('button', { type: 'button', class: 'odkazove', title: 'Upravit studii', text: kratce(x) }, td);
        b.addEventListener('click', () => otevriKartu(x));
        if (!tlacitka.has(x)) tlacitka.set(x, b);
      }
    }
    function otevriKartu(x, nova) {
      otevrena = x;
      kresli();
      const k = seznam.querySelector('.st-karta');
      const cil = nova ? k.querySelector('textarea') : k.querySelector('h3');
      cil.focus({ preventScroll: true });
      k.querySelector('h3').scrollIntoView({ block: 'nearest' });      // odsazení od lepicí hlavičky a patky je ve stylu
    }
    function zavriKartu() {
      const x = otevrena;
      otevrena = null;
      if (!plna(x)) data.r = data.r.filter((y) => y !== x);
      kresli();
      (tlacitka.get(x) || pridat).focus();
    }

    // ---------- karta jedné studie ----------
    function karta(kam, x) {
      const k = h('div', { class: 'nastroj-karta st-karta', role: 'group' }, kam);
      const nadpis = h('h3', { tabindex: '-1', text: x.c.trim() ? kratce(x) : 'Nová studie' }, k);
      nadpis.id = 'st-karta-nadpis';
      k.setAttribute('aria-labelledby', nadpis.id);
      const zavrit = h('button', { type: 'button', class: 'jen-ikona rs-pryc', 'aria-label': 'Zavřít kartu', title: 'Zavřít kartu' }, k);
      zavrit.appendChild(CL.ikona('krizek'));
      zavrit.addEventListener('click', zavriKartu);
      const m = h('div', { class: 'st-karta-pole' }, k);
      let poCitaci = () => {};                       // po změně citace: nadpis karty a tlačítko pro DOI
      for (const [kl, , popisek, zastupny] of SLOUPCE) {
        const d = h('div', { class: ['c', 'v', 'p'].includes(kl) ? 'siroke' : null }, m), id = `st-${kl}-${poradi++}`;
        h('label', { for: id, text: popisek }, d);
        const ta = h('textarea', { id, rows: kl === 'c' || kl === 'v' ? 2 : 1, placeholder: zastupny || null, spellcheck: kl === 'c' ? 'false' : 'true' }, d);
        ta.value = x[kl];
        const zmena = () => { x[kl] = ta.value; popisCsv(); Formular.roztahni(ta); if (kl === 'c') poCitaci(); uloz(); };
        ta.addEventListener('input', zmena);
        if (kl === 'c') {
          const radekDoi = h('div', { class: 'dialog-tlacitka st-doi', hidden: true }, d);
          const nacti = h('button', { type: 'button', class: 'male', text: 'Načíst citaci z DOI' }, radekDoi);
          const hlaseni = h('p', { class: 'poznamka st-hlaseni', role: 'status' }, d);
          poCitaci = () => { radekDoi.hidden = !jenDoi(x.c); nadpis.textContent = x.c.trim() ? kratce(x) : 'Nová studie'; };
          nacti.addEventListener('click', async () => {
            const doi = jenDoi(x.c);
            nacti.disabled = true;
            hlaseni.textContent = 'Načítám z Crossrefu…';
            try {
              const c = await nactiCitaci(doi);
              if (jenDoi(x.c) !== doi) { hlaseni.textContent = ''; return; }          // mezitím se citace přepsala
              x.c = c;
              ta.value = c;
              Formular.roztahni(ta);
              poCitaci();
              if (!zavreno) uloz();
              hlaseni.textContent = 'Načteno. Zkontrolujte rok, ročník a stránky podle článku.';
              if (k.isConnected) ta.focus();
            } catch (e) { hlaseni.textContent = e.message; } finally { nacti.disabled = false; }
          });
          poCitaci();
        }
        if (kl === 't') {
          const mam = h('div', { class: 'st-temata' }, d);
          const ukazTemata = () => {
            const moje = temata(x).map((t) => t.toLowerCase());
            const dalsi = skupiny(data.r).filter((s) => !moje.includes(s.nazev.toLowerCase()) && s.r.some((y) => y !== x)).slice(0, 12);
            const text = dalsi.map((s) => s.nazev).join('|');
            if (mam.dataset.text === text) return;
            mam.dataset.text = text;
            mam.innerHTML = '';
            for (const s of dalsi) h('button', { type: 'button', class: 'male', 'aria-label': `Přidat téma ${s.nazev}`, text: `+ ${s.nazev}` }, mam).addEventListener('click', () => {
              ta.value = [...temata(x), s.nazev].join(', ');
              zmena();
              ukazTemata();
              ta.focus();
            });
          };
          ta.addEventListener('change', ukazTemata);
          ukazTemata();
        }
        if (kl === 'k' && v === 'p') {
          const cim = (CL.stav.p.t[CL.D.role.p.kvalita] || '').trim();
          if (cim) h('p', { class: 'poznamka st-hlaseni', text: `V listu máte: ${cim.length > 120 ? cim.slice(0, 120) + '…' : cim}` }, d);
        }
      }
      const tl = h('div', { class: 'dialog-tlacitka' }, k);
      h('button', { type: 'button', text: 'Zavřít kartu' }, tl).addEventListener('click', zavriKartu);
      h('button', { type: 'button', text: 'Odebrat studii' }, tl).addEventListener('click', () => odebrat(x));
    }
    function odebrat(x) {
      const i = data.r.indexOf(x), byla = plna(x);
      data.r.splice(i, 1);
      otevrena = null;
      uloz();
      kresli();
      pridat.focus();
      if (byla) CL.zprava('Studie je odebraná.', false, { text: 'Vrátit zpět', fn: () => { data.r.splice(i, 0, x); uloz(); kresli(); (tlacitka.get(x) || pridat).focus(); } });
    }

    // ---------- souhrn, témata, délka odkazu ----------
    const popisCsv = () => CL.popisek(csv, data.r.some(plna) ? 'Stáhnout tabulku (CSV)' : 'Stáhnout vzor (CSV)');
    function ukazSouhrn(videt) {
      const plne = data.r.filter(plna), sk = skupiny(plne), bez = plne.filter((x) => !temata(x).length).length;
      const text = [];
      if (plne.length) {
        const zarazeno = v === 'p' ? parseInt((CL.stav.p.t[CL.D.role.p.zarazeno] || '').replace(/\s/g, ''), 10) : NaN;
        text.push(`${CL.tvar(plne.length, 'studie', 'studie', 'studií')}${sk.length ? `, ${CL.tvar(sk.length, 'téma', 'témata', 'témat')}` : ''}${sk.length && bez ? `, ${CL.tvar(bez, 'studie', 'studie', 'studií')} bez tématu` : ''}.` +
          (Number.isFinite(zarazeno) && zarazeno !== plne.length ? ` Počet zařazených článků v listu je jiný: ${zarazeno}.` : ''));
        const jedna = sk.filter((s) => s.r.length === 1);
        if (jedna.length && plne.length > 1) text.push(`${jedna.length > 1 ? 'Témata' : 'Téma'} s jedinou studií: ${jedna.map((s) => s.nazev).join(', ')}.`);
      }
      const spolu = text.join('\n');
      if (souhrnBox.dataset.text !== spolu) {
        souhrnBox.dataset.text = spolu;
        souhrnBox.hidden = !text.length;
        souhrnBox.innerHTML = '';
        for (const t of text) h('p', { text: t }, souhrnBox);
      }
      // nabídka témat; vybrané téma, které zmizelo, se zruší
      const moznosti = [['', 'všechna'], ...sk.map((s) => [s.nazev.toLowerCase(), `${s.nazev} (${s.r.length})`]), ...(bez && sk.length ? [['-', `bez tématu (${bez})`]] : [])];
      const klic = JSON.stringify(moznosti);
      if (temaPole.dataset.klic !== klic) {
        temaPole.dataset.klic = klic;
        temaPole.innerHTML = '';
        for (const [k, t] of moznosti) h('option', { value: k, text: t }, temaPole);
        if (!moznosti.some(([k]) => k === tema)) { tema = ''; }
        temaPole.value = tema;
      }
      filtry.hidden = plne.length < 4 && !hledat && !tema;
      const filtr = hledat.trim() || tema;
      zobrazeno.innerHTML = '';
      if (filtr) {
        h('span', { text: videt ? `Zobrazeno ${videt} z ${data.r.length}. ` : 'Hledání neodpovídá žádná studie. ' }, zobrazeno);
        h('button', { type: 'button', class: 'odkazove', text: 'Ukázat všechny' }, zobrazeno).addEventListener('click', () => {
          hledat = ''; tema = ''; hledatPole.value = ''; temaPole.value = '';
          kresli();
          hledatPole.focus();
        });
      }
      const chybi = data.r.filter((x) => x !== otevrena && jenDoi(x.c)).length;
      nacistVse.hidden = nacita || !chybi;
      nacistVse.textContent = `Načíst ${CL.tvar(chybi, 'citaci', 'citace', 'citací')} z DOI`;
      popisCsv();
    }

    let mereni = 0;
    /** Délka odkazu slovy; od delšího odkazu nabídne zálohu do souboru. */
    async function delkaOdkazu() {
      const ja = ++mereni, tisice = (n) => String(Math.round(n / 100) * 100).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
      if (!CL.stav[v].st) { delka.innerHTML = ''; return; }
      const zaklad = (location.origin + location.pathname).length + 1;
      const [s, bez] = await Promise.all([CL.zakoduj(v), CL.zakoduj(v, { ...CL.stav[v], st: null })]);
      if (ja !== mereni || zavreno) return;
      const n = zaklad + s.length, tab = Math.max(0, s.length - bez.length), dlouhy = n > 8000;
      delka.innerHTML = '';
      h('p', { class: 'poznamka', text: `Tabulka je součástí odkazu na list. Odkaz má teď asi ${tisice(n)} znaků${n > 8000 ? `, to je ${CL.tvar(Math.round(n / 1800), 'normostrana', 'normostrany', 'normostran')} textu` : ''}. ` +
        `Tabulka z toho zabírá ${tisice(tab)}. ${dlouhy ? 'Tak dlouhý odkaz mohou některé e-mailové a chatovací aplikace zkrátit. Pošlete místo něj soubor se zálohou.' :
          'To je v pořádku.'}${n > 25000 || data.r.length > 40 ? ' Větší tabulku veďte raději v souboru: stáhněte ji jako CSV, pokračujte v Excelu a tady nechte studie, o které se práce opírá nejvíc.' : ''}` }, delka);
      if (dlouhy) h('button', { type: 'button', class: 'male', text: 'Uložit zálohu listu do souboru' }, delka).addEventListener('click', () => { const b = document.getElementById('ulozit-soubor'); if (b) b.click(); });
    }

    // ---------- přidávání, načítání, soubory ----------
    pridat.addEventListener('click', () => {
      if (otevrena && !plna(otevrena)) { seznam.querySelector('.st-karta textarea').focus(); return; }
      if (data.r.length >= MAX) { CL.zprava(`Tabulka pojme nejvýš ${MAX} studií.`, true); return; }
      const x = prazdna();
      data.r.push(x);
      otevriKartu(x, true);
    });
    /** Postupně načte citace ke všem studiím, které mají zatím jen DOI. */
    async function nactiVsechny() {
      const cekaji = data.r.filter((x) => jenDoi(x.c)), chyby = [];
      let konec = 'Citace jsou načtené. Zkontrolujte je podle článků.';
      nacita = true;
      nacistVse.hidden = true;
      for (const [i, x] of cekaji.entries()) {
        prubeh.textContent = `Načítám citace z Crossrefu: ${i + 1} z ${cekaji.length}.`;
        const doi = jenDoi(x.c);
        if (!doi) continue;                          // mezitím přepsaná citace
        try {
          const c = await nactiCitaci(doi);
          if (zavreno) return;
          if (jenDoi(x.c) === doi) { x.c = c; uloz(); poNacteni(x); }
        } catch (e) {
          if (zavreno) return;
          if (/neodpovídá/.test(e.message)) { konec = e.message; break; }
          chyby.push(doi);
        }
      }
      nacita = false;
      prubeh.textContent = chyby.length ? `Crossref nezná ${chyby.join(', ')}. Zkontrolujte DOI, nebo citaci napište.` : konec;
      // tabulka se překreslí, jen když v ní zrovna nikdo nepracuje
      if (otevrena || seznam.contains(document.activeElement)) ukazSouhrn(vyber().length); else kresli();
    }
    /** Načtená citace se ukáže v řádku i v otevřené kartě, fokus zůstane, kde je. */
    function poNacteni(x) {
      if (tlacitka.has(x)) tlacitka.get(x).textContent = kratce(x);
      if (x === otevrena) { const ta = seznam.querySelector('.st-karta textarea'); ta.value = x.c; ta.dispatchEvent(new Event('input')); }
    }
    nacistVse.addEventListener('click', () => { pridat.focus(); nactiVsechny(); });

    doiPridat.addEventListener('click', () => {
      const radky = doiPole.value.split(/[\n\s]+/).map((x) => x.trim()).filter(Boolean);
      const mam = new Set(data.r.map(stejna)), dobre = [], vadne = [];
      let dvakrat = 0;
      for (const x of radky) {
        const doi = jenDoi(x);
        if (!doi) { if (!/^doi:?$/i.test(x)) vadne.push(x); continue; }
        if (mam.has(doi.toLowerCase())) { dvakrat++; continue; }
        mam.add(doi.toLowerCase());
        dobre.push({ ...prazdna(), c: doi });
      }
      if (!dobre.length && !vadne.length && !dvakrat) { doiPole.focus(); return; }
      data.r.push(...dobre.slice(0, MAX - data.r.length));
      doiPole.value = rozepsaneDoi = vadne.join('\n');
      uloz();
      kresli();
      const zprava = [dobre.length ? `Přidáno: ${CL.tvar(dobre.length, 'studie', 'studie', 'studií')}.` : '', dvakrat ? `Už v tabulce: ${dvakrat}.` : '',
        vadne.length ? 'Co zůstalo v poli, není DOI. DOI má tvar 10.xxxx/…' : ''].filter(Boolean).join(' ');
      CL.zprava(zprava, !dobre.length && !!vadne.length);
      if (dobre.length && !nacita) nactiVsechny();
    });

    nahrat.addEventListener('click', () => soubor.click());
    soubor.addEventListener('change', async () => {
      const f = soubor.files[0];
      soubor.value = '';
      if (!f) return;
      if (f.size > 3e6) { CL.zprava('Soubor je příliš velký na tabulku studií.', true); return; }
      const nove = studieZCsv(await textSouboru(f));
      if (!nove) { CL.zprava(`V souboru chybí řádek s názvy sloupců, aspoň Citace nebo DOI. Názvy sloupců najdete v souboru z tlačítka „${csv.textContent.trim()}“. Soubor z Excelu uložte jako CSV.`, true); return; }
      if (!nove.length) { CL.zprava('V souboru nejsou žádné studie.', true); return; }
      const pred = data.r.map((x) => ({ ...x }));
      const kde = new Map(data.r.map((x, i) => [stejna(x), i]).filter(([k]) => k));
      const pribylo = nove.filter((x) => !kde.has(stejna(x)));
      const obsah = (x) => JSON.stringify(SLOUPCE.map(([k]) => x[k].trim()));
      const zmenene = nove.filter((x) => kde.has(stejna(x)) && obsah(x) !== obsah(data.r[kde.get(stejna(x))]));
      const prepsat = zmenene.length > 0 && await CL.potvrd({ nadpis: 'Některé studie už v tabulce máte', ano: 'Převzít ze souboru', ne: 'Nechat, co je tady',
        text: `V souboru ${zmenene.length === 1 ? 'je 1 studie, která' : zmenene.length < 5 ? `jsou ${zmenene.length} studie, které` : `je ${zmenene.length} studií, které`} v tabulce už ${zmenene.length === 1 ? 'je' : 'jsou'} a liší se. Které údaje mají platit?` });
      if (zavreno) return;
      if (!pribylo.length && !prepsat) { CL.zprava('Všechny studie ze souboru už v tabulce jsou, nic se nezměnilo.'); return; }
      if (prepsat) for (const x of zmenene) data.r[kde.get(stejna(x))] = x;
      data.r.push(...pribylo.slice(0, MAX - data.r.length));
      otevrena = null;
      uloz();
      kresli();
      nahrat.focus();
      CL.zprava([pribylo.length ? `Přidáno: ${CL.tvar(pribylo.length, 'studie', 'studie', 'studií')}.` : '', prepsat ? `Změněno: ${CL.tvar(zmenene.length, 'studie', 'studie', 'studií')}.` : ''].filter(Boolean).join(' '), false,
        { text: 'Vrátit zpět', fn: () => { data.r = pred; otevrena = null; uloz(); kresli(); nahrat.focus(); } });
    });
    csv.addEventListener('click', () => {
      CL.stahni(doCsv(data.r.filter(plna)), CL.nazevSouboru(v, 'csv', 'studie'), 'text/csv;charset=utf-8');
      CL.zprava('Tabulka je ve složce pro stažené soubory. Otevře ji Excel i LibreOffice a jde ji sem zase nahrát.');
    });

    let cekani = null;
    hledatPole.addEventListener('input', () => { hledat = hledatPole.value; clearTimeout(cekani); cekani = setTimeout(kresli, 150); });
    temaPole.addEventListener('change', () => { tema = temaPole.value; kresli(); });
    raditPole.addEventListener('change', () => { razeni = raditPole.value; kresli(); });

    N.otevri('Tabulka studií', box, () => { zavreno = true; okno.classList.remove('st-okno'); CL.zprava(''); });   // „Vrátit zpět“ platí jen v otevřeném okně
    okno.classList.add('st-okno');
    kresli();
    delkaOdkazu();
  }

  // ---------- příloha k tisku: na šířku, prázdné sloupce se vynechají, celé citace pod tabulkou ----------
  function priloha(v) {
    const r = cti(v).filter(plna);
    if (!r.length) return null;
    r.sort((a, b) => (!a.c.trim()) - (!b.c.trim()) || a.c.localeCompare(b.c, 'cs'));
    const s = h('section', { class: 'st-tisk' });
    h('h2', { text: 'Tabulka studií' }, s);
    const sloupce = SLOUPCE.filter(([k]) => k === 'c' || r.some((x) => x[k].trim()));
    const t = h('table', {}, s), hr = h('tr', {}, h('thead', {}, t)), tb = h('tbody', {}, t);
    for (const [k, n] of sloupce) h('th', { class: `st-${k}`, text: k === 'c' ? 'Studie' : n }, hr);
    for (const x of r) { const tr = h('tr', {}, tb); for (const [k] of sloupce) h('td', { class: `st-${k}`, text: k === 'c' ? kratce(x) : k === 't' ? temata(x).join(', ') : x[k].trim() }, tr); }
    const sk = skupiny(r);
    if (sk.length) h('p', { text: `Studie podle témat: ${sk.map((x) => `${x.nazev} (${x.r.length})`).join(', ')}.` }, s);
    const citace = r.filter((x) => x.c.trim() && kratce(x) !== x.c.trim() && !jenDoi(x.c));
    if (citace.length) { h('p', { class: 'meta', text: 'Zdroje' }, s); for (const x of citace) h('p', { class: 'st-zdroj', text: x.c.trim() }, s); }
    return s;
  }

  N.registruj({ verze: '*', text: 'Tabulka studií', ikona: 'tabulka', akce: otevriStudie, poradi: 17,
    kotva: (v) => (v === 'p' ? CL.D.role.p.synteza : null),       // Syntéza je vidět u všech typů přehledu
    vysledek: (v) => {
      const r = cti(v).filter(plna), sk = skupiny(r).length;
      return r.length ? `${CL.tvar(r.length, 'studie', 'studie', 'studií')}${sk ? `, ${CL.tvar(sk, 'téma', 'témata', 'témat')}` : ''}` : '';
    } });
  N.registruj({ verze: 'p', text: 'Tabulka studií', ikona: 'tabulka', akce: otevriStudie, jenTlacitko: true, kotva: () => CL.D.role.p.udaje });
  CL.modul({ init() { Tisk.priloha(priloha); } });
  return { otevri: otevriStudie, cti, skupiny, temata, kratce, doCsv, studieZCsv, jenDoi, NAZEV };
})();
