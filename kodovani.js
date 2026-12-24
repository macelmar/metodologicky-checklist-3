/* Od úryvku k tématu (kvalitativní verze). Na několika anonymizovaných úryvcích student ukáže cestu úryvek → kódy → téma.
   Témata nabízí tematická mapa a pole „Co zatím vidím“, přehled dole řadí úryvky podle témat. Tabulka se tiskne v přílohách
   a jde stáhnout jako CSV.

   Stav: CL.stav.k.kd = { r: [{ u: úryvek, k: kódy (oddělené čárkou nebo řádkem), t: téma, p: poznámka, o: kód participanta }] },
   prázdné hodnoty se neukládají (kratší odkaz). */
'use strict';
window.Kodovani = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const NAZEV = 'Od úryvku k tématu';
  const KLICE = ['u', 'k', 't', 'p', 'o'];
  const DLOUHY = 600;                             // znaků; delší úryvek dostane upozornění

  // ---------- data ----------
  /** Řádky ze stavu. Data z odkazu mohou mít špatné typy: z každého řádku se vezmou jen texty. */
  function nacti(v) {
    const kd = CL.stav[v].kd;
    const text = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '').slice(0, 5000);
    return (kd && Array.isArray(kd.r) ? kd.r : []).filter((x) => x && typeof x === 'object').slice(0, 200)
      .map((x) => Object.fromEntries(KLICE.map((k) => [k, text(x[k])])));
  }
  const vyplneny = (x) => KLICE.some((k) => x[k].trim());
  function zapis(v, radky) {
    const r = radky.filter(vyplneny).map((x) => Object.fromEntries(KLICE.filter((k) => x[k].trim()).map((k) => [k, x[k].trim()])));
    CL.nastavData(v, 'kd', r.length ? { r } : null);
  }

  const rozdel = (t) => t.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
  const stejne = (t) => t.trim().replace(/\s+/g, ' ').toLocaleLowerCase('cs');       // „Únik“ a „únik “ je jedno téma
  /** Různé hodnoty bez ohledu na velikost písmen, v pořadí výskytu. */
  function ruzne(texty) {
    const m = new Map();
    for (const t of texty) if (t.trim() && !m.has(stejne(t))) m.set(stejne(t), t.trim().replace(/\s+/g, ' '));
    return [...m.values()];
  }

  /** Témata z mapy: nejdřív témata, pak podtémata a ústřední pojem. */
  function zMapy(v, jenTemata) {
    const m = window.Mapa ? Mapa.nacti(v) : { u: [] };
    return [0, 2, 1].filter((t) => !jenTemata || t === 0).flatMap((t) => m.u.filter((p) => p.t === t).map((p) => p.n));
  }
  /** Témata z pole „Co zatím vidím“: text před dvojtečkou nebo krátký řádek; věty se vynechají. */
  function zPole(v) {
    const out = [];
    for (const radek of N.hodnota(v, N.polePodleKlice(v, /^Výklad 1\.1/)).split('\n')) {
      const t = radek.replace(/^\s*(?:[-–•*]|\d+[.)])\s*/, '').trim();
      if (!t || /\s[→↔—]\s/.test(t)) continue;
      const m = t.match(/^([^:]{2,60}):\s*(.*)$/);
      if (m && /^ústřední pojem$/i.test(m[1])) out.push(m[2]);
      else if (m && /^další podtémata$/i.test(m[1])) out.push(...rozdel(m[2]));
      else if (m) out.push(m[1]);
      else if (t.length <= 50 && !/[.!?]$/.test(t)) out.push(t);
    }
    return out;
  }

  /** Úryvky seskupené podle tématu: [{ tema, radky, kody: [[kód, počet]], lidi }]; bez tématu na konci. */
  function podleTemat(radky) {
    const skupiny = new Map();
    for (const x of radky.filter((r) => r.u.trim() || r.k.trim() || r.t.trim())) {
      const kl = stejne(x.t);
      if (!skupiny.has(kl)) skupiny.set(kl, { tema: x.t.trim(), radky: [] });
      skupiny.get(kl).radky.push(x);
    }
    const out = [...skupiny.values()];
    for (const s of out) {
      const kody = new Map();
      for (const x of s.radky) for (const k of ruzne(rozdel(x.k))) { const kl = stejne(k); kody.set(kl, [k, (kody.get(kl) || [k, 0])[1] + 1]); }
      s.kody = [...kody.values()].sort((a, b) => b[1] - a[1]);
      s.lidi = ruzne(s.radky.map((x) => x.o)).length;
      s.bezKodu = s.radky.filter((x) => !x.o.trim()).length;
    }
    return out.sort((a, b) => !a.tema - !b.tema);
  }
  const uryvky = (n) => CL.tvar(n, 'úryvek', 'úryvky', 'úryvků');
  function pocty(radky) {
    const r = radky.filter((x) => x.u.trim());
    if (!r.length) return '';
    const t = ruzne(r.map((x) => x.t)).length, l = ruzne(r.map((x) => x.o)).length;
    return [uryvky(r.length), t && CL.tvar(t, 'téma', 'témata', 'témat'), l && CL.tvar(l, 'participant', 'participanti', 'participantů')].filter(Boolean).join(', ');
  }

  // ---------- upozornění na údaje, podle kterých jde člověka poznat ----------
  const PRIJMENI = /(ová|ský|ská|cký|cká|ný|ná|ák|ek|ík|ka|ec|ič|áš|eš|ář)$/;
  /** Dvě slova s velkým písmenem za sebou. Na začátku věty jen tehdy, když druhé zní jako příjmení. */
  function jmena(t) {
    const out = [];
    for (const m of t.matchAll(/(\p{Lu}\p{Ll}+)(?=\s+(\p{Lu}\p{Ll}+))/gu)) {
      if (m.index && /\p{L}/u.test(t[m.index - 1])) continue;
      const pred = t.slice(0, m.index).replace(/\s+$/, '');
      if ((pred && !/[.!?…:„“"–-]$/.test(pred)) || PRIJMENI.test(m[2])) out.push(`${m[1]} ${m[2]}`);
    }
    return ruzne(out);
  }
  /** Vrátí [{ t: text, vazne: údaj tu nemá být }]. */
  function kontrola(x) {
    const vse = `${x.u}\n${x.p}\n${x.o}`, out = [];
    const nalez = (re, co) => { const m = vse.match(re); if (m) out.push({ vazne: true, t: `${co}: „${m[0].trim()}“. Odstraňte údaj z listu.` }); };
    nalez(/[^\s@„“"(]+@[^\s@]+\.[a-zA-Z]{2,}/, 'E-mail');
    nalez(/\b\d{6}\/\d{3,4}\b/, 'Nejspíš rodné číslo');
    nalez(/(?:\+\d{1,3}[ -]?)?\b\d{3}[ -]?\d{3}[ -]?\d{3}\b/, 'Nejspíš telefonní číslo');
    nalez(/(?:https?:\/\/|www\.)\S+|(?:^|\s)@[\w.]{3,}/, 'Odkaz nebo jméno profilu');
    const j = jmena(vse);
    if (j.length) out.push({ t: `Možné jméno nebo místo: ${j.slice(0, 3).map((y) => `„${y}“`).join(', ')}. Pokud podle něj jde člověka poznat, nahraďte ho obecným označením.` });
    if (x.u.length > DLOUHY) out.push({ t: `Úryvek má ${x.u.length} znaků. Stačí věta nebo dvě, na kterých je kód vidět.` });
    return out;
  }

  // ---------- okno ----------
  function otevri(v) {
    const radky = nacti(v);
    if (!radky.length) radky.push(Object.fromEntries(KLICE.map((k) => [k, ''])));
    const uloz = N.prubezne(() => zapis(v, radky));
    const box = h('div', { class: 'kodovani' });
    h('p', { class: 'poznamka', text: 'Na několika krátkých úryvcích ukažte cestu od slov participantů ke kódům a tématům. Úryvky nejdřív anonymizujte: ' +
      'jsou součástí odkazu na list a uvidí je každý, komu ho pošlete.' }, box);
    const nabidka = h('datalist', { id: 'kd-temata' }, box);
    const lide = h('datalist', { id: 'kd-lide' }, box);
    const hlava = h('div', { class: 'kod-radek kod-hlava', 'aria-hidden': 'true' }, box);
    for (const [t, n] of [['Úryvek', 'anonymizovaná slova participanta'], ['Kódy', 'oddělte je čárkou'], ['Téma', 'kam kódy patří'], ['Poznámka', 'co k tomu vedlo'], ['', '']]) {
      const d = h('div', {}, hlava);
      h('b', { text: t }, d);
      h('span', { text: n }, d);
    }
    const seznam = h('div', {}, box);
    const pridat = CL.tlacitko('Přidat úryvek', 'plus', box, 'kod-pridat');
    const prehled = h('section', { class: 'kod-prehled', 'aria-labelledby': 'kd-prehled' }, box);
    const tl = h('div', { class: 'lista-akci' }, box);
    const hotovo = h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, tl);
    const csv = CL.tlacitko('Stáhnout tabulku (CSV)', 'stahnout', tl);

    function pole(rodic, x, i, klic, nadpis, prvek, attrs) {
      const d = h('div', { class: `kod-pole kod-${klic}` }, rodic);
      const id = `kd-${i}-${klic}`;
      h('label', { for: id, text: nadpis }, d);
      const e = h(prvek, { id, 'data-klic': klic, autocomplete: 'off', ...attrs }, d);
      e.value = x[klic];
      e.addEventListener('input', () => {
        x[klic] = e.value;
        if (prvek === 'textarea') Formular.roztahni(e);
        zmena();
      });
      return d;
    }
    let zmena = () => {};
    function prekresli(fokus) {
      seznam.innerHTML = '';
      radky.forEach((x, i) => {
        const r = h('div', { class: 'kod-radek', role: 'group', 'aria-label': `Úryvek ${i + 1}` }, seznam);
        h('div', { class: 'kod-cislo', text: `Úryvek ${i + 1}`, 'aria-hidden': 'true' }, r);
        const du = pole(r, x, i, 'u', 'Úryvek', 'textarea', { rows: 3, 'aria-describedby': `kd-${i}-pozor` });
        const kdo = pole(du, x, i, 'o', 'Participant (kód)', 'input', { type: 'text', placeholder: 'P1', maxlength: '40', list: 'kd-lide' });
        pole(r, x, i, 'k', 'Kódy', 'textarea', { rows: 3 });
        pole(r, x, i, 't', 'Téma', 'input', { type: 'text', list: 'kd-temata', maxlength: '120' });
        pole(r, x, i, 'p', 'Poznámka', 'textarea', { rows: 3 });
        const pozor = h('div', { class: 'kod-pozor', id: `kd-${i}-pozor`, 'aria-live': 'polite' }, r);
        const zkontroluj = () => {
          const k = kontrola(x), otisk = JSON.stringify(k);
          if (pozor.dataset.otisk === otisk) return;
          pozor.dataset.otisk = otisk;
          pozor.innerHTML = '';
          for (const w of k) h('p', { class: w.vazne ? 'varovani' : 'upozorneni-otazky', text: w.t }, pozor);
        };
        zkontroluj();
        r.addEventListener('input', zkontroluj);
        kdo.querySelector('input').addEventListener('change', nabidky);
        const a = h('div', { class: 'kod-akce' }, r);
        const tlac = (klic, text, znak, zakazano, fn) => {
          const b = h('button', { type: 'button', 'data-klic': klic, 'aria-label': text, title: text, text: znak, disabled: zakazano }, a);
          if (!znak) b.appendChild(CL.ikona('krizek'));
          b.addEventListener('click', fn);
        };
        const presun = (kam) => { radky.splice(kam, 0, radky.splice(i, 1)[0]); prekresli([kam, kam < i ? 'nahoru' : 'dolu']); zmena(); };
        tlac('nahoru', 'Posunout nahoru', '↑', i === 0, () => presun(i - 1));
        tlac('dolu', 'Posunout dolů', '↓', i === radky.length - 1, () => presun(i + 1));
        tlac('pryc', 'Odebrat úryvek', '', false, () => odeber(i));
      });
      seznam.querySelectorAll('textarea').forEach(Formular.roztahni);
      if (fokus) {
        const r = seznam.children[fokus[0]];
        (r.querySelector(`[data-klic=${fokus[1]}]:not(:disabled)`) || r.querySelector('.kod-akce button:not(:disabled)')).focus();
      }
    }
    function odeber(i) {
      const [x] = radky.splice(i, 1);
      if (!radky.length) radky.push(Object.fromEntries(KLICE.map((k) => [k, ''])));
      prekresli([Math.min(i, radky.length - 1), 'u']);
      zmena();
      if (!vyplneny(x)) return;
      CL.zprava('Úryvek je odebraný.', false, { text: 'Vrátit zpět', fn: () => {
        if (radky.length === 1 && !vyplneny(radky[0])) radky.pop();
        radky.splice(Math.min(i, radky.length), 0, x);
        prekresli([radky.indexOf(x), 'u']);
        zmena();
      } });
    }

    /** Nabídka témat a kódů participantů pro pole s našeptáváním. */
    function nabidky() {
      const napln = (dl, hodnoty) => { dl.innerHTML = ''; for (const t of hodnoty) h('option', { value: t }, dl); };
      napln(nabidka, ruzne([...zMapy(v), ...zPole(v), ...radky.map((x) => x.t)]));
      napln(lide, ruzne([...(window.Rozhovory ? Rozhovory.nacti(v).map((x) => x.k) : []), ...radky.map((x) => x.o)]));      // kódy z Přehledu rozhovorů
    }

    function vykresliPrehled() {
      const skupiny = podleTemat(radky);
      const temata = ruzne(radky.map((x) => x.t));
      const jeTu = new Set(temata.map(stejne)), jeVMape = new Map(zMapy(v).map((t) => [stejne(t), t]));
      for (const s of skupiny) s.tema = jeVMape.get(stejne(s.tema)) || s.tema;       // psaní podle mapy
      const bezUryvku = temata.length ? zMapy(v, true).filter((t) => !jeTu.has(stejne(t))) : [];
      const mimoMapu = temata.filter((t) => !jeVMape.has(stejne(t)));
      const otisk = JSON.stringify([skupiny, bezUryvku, mimoMapu]);
      if (prehled.dataset.otisk === otisk) return;
      prehled.dataset.otisk = otisk;
      prehled.innerHTML = '';
      prehled.hidden = !skupiny.length;
      if (!skupiny.length) return;
      h('h3', { id: 'kd-prehled', text: 'Přehled podle témat' }, prehled);
      const ul = h('ul', {}, prehled);
      for (const s of skupiny) {
        const li = h('li', { class: s.tema ? null : 'bez-tematu' }, ul);
        h('b', { text: s.tema || 'Zatím bez tématu' }, li);
        h('span', { class: 'kod-pocet', text: uryvky(s.radky.length) + (s.lidi ? ` od ${CL.tvar(s.lidi, 'participanta', 'participantů', 'participantů')}` : '') +
          (s.lidi && s.bezKodu ? ` (u ${s.bezKodu} chybí kód participanta)` : '') }, li);
        if (s.kody.length) h('span', { class: 'kod-kody', text: 'Kódy: ' + s.kody.map(([k, n]) => (n > 1 ? `${k} (${n}×)` : k)).join(', ') }, li);
      }
      if (bezUryvku.length) h('p', { class: 'poznamka', text: `Témata z mapy, ke kterým tu úryvek není: ${bezUryvku.join(', ')}.` }, prehled);
      if (mimoMapu.length && window.Mapa) {
        const d = h('div', { class: 'kod-mimo' }, prehled);
        h('p', { class: 'poznamka', text: `V tematické mapě ${mimoMapu.length === 1 ? 'chybí téma' : 'chybí témata'}: ${mimoMapu.join(', ')}.` }, d);
        const b = h('button', { type: 'button', class: 'male', text: 'Přidat do mapy' }, d);
        b.addEventListener('click', () => {
          const vrat = CL.najednou(v, () => Mapa.pridejPojmy(v, mimoMapu));
          vykresliPrehled();
          pridat.focus({ preventScroll: true });
          CL.zprava(mimoMapu.length === 1 ? 'Téma je v tematické mapě.' : 'Témata jsou v tematické mapě.', false,
            { text: 'Vrátit zpět', fn: () => { vrat(); vykresliPrehled(); } });
        });
      }
    }

    let casovac = null;
    zmena = () => {
      uloz();
      csv.disabled = !radky.some(vyplneny);
      clearTimeout(casovac);
      casovac = setTimeout(() => { vykresliPrehled(); if (document.activeElement.dataset.klic !== 't') nabidky(); }, 300);
    };
    pridat.addEventListener('click', () => { radky.push(Object.fromEntries(KLICE.map((k) => [k, '']))); prekresli([radky.length - 1, 'u']); });
    hotovo.addEventListener('click', () => N.zavri());
    csv.addEventListener('click', () => CL.stahni(tabulkaCsv(radky), CL.nazevSouboru(v, 'csv', 'uryvky'), 'text/csv;charset=utf-8'));

    nabidky();
    vykresliPrehled();
    csv.disabled = !radky.some(vyplneny);
    N.otevri(NAZEV, box, () => { clearTimeout(casovac); zapis(v, radky); CL.zprava(''); });      // „Vrátit zpět“ platí jen v otevřeném okně
    prekresli();                                      // až po otevření: výšku polí jde změřit jen ve viditelném okně
    if (window.innerWidth >= 900 && !vyplneny(radky[0])) seznam.querySelector('textarea').focus({ preventScroll: true });
  }

  // ---------- CSV a příloha ----------
  /** CSV pro český Excel: středník, BOM. Buňka začínající =, +, - nebo @ dostane apostrof, aby ji tabulkový program nespočítal jako vzorec. */
  function tabulkaCsv(radky) {
    const bunka = (t) => `"${(/^\s*[=+\-@\t\r]/.test(t) ? "'" : '') + t.replace(/"/g, '""')}"`;
    const r = [['Participant', 'Úryvek', 'Kódy', 'Téma', 'Poznámka'],
      ...radky.filter(vyplneny).map((x) => [x.o, x.u, rozdel(x.k).join(', '), x.t, x.p].map((t) => t.trim()))];
    return '\uFEFF' + r.map((x) => x.map(bunka).join(';')).join('\r\n') + '\r\n';
  }

  function priloha(v) {
    const r = nacti(v).filter((x) => x.u.trim() || x.k.trim() || x.t.trim() || x.p.trim());
    if (!r.length) return null;
    const s = h('section', { class: 'kod-tisk' });
    h('h2', { text: NAZEV }, s);
    if (pocty(r)) h('p', { class: 'meta', text: pocty(r) + '.' }, s);
    // sloupec, který nikdo nevyplnil, se netiskne
    const sloupce = [['o', 'Kdo'], ['u', 'Úryvek'], ['k', 'Kódy'], ['t', 'Téma'], ['p', 'Poznámka']].filter(([k]) => r.some((x) => x[k].trim()));
    const t = h('table', {}, s);
    const hr = h('tr', {}, h('thead', {}, t));
    for (const [k, n] of sloupce) h('th', { scope: 'col', class: `kod-s-${k}`, text: n }, hr);
    const tb = h('tbody', {}, t);
    for (const x of r) {
      const tr = h('tr', {}, tb);
      for (const [k] of sloupce) h('td', { text: k === 'k' ? rozdel(x.k).join(', ') : x[k].trim() }, tr);
    }
    return s;
  }

  N.registruj({ verze: 'k', text: NAZEV, ikona: 'nit', akce: otevri, poradi: 74,
    kotva: (v) => (N.policko(v, 'auditní stopa') || {}).id,
    vysledek: (v) => pocty(nacti(v)) });
  CL.modul({ init() { Tisk.priloha(priloha); } });
  return { otevri, nacti, podleTemat, kontrola, tabulkaCsv };
})();
