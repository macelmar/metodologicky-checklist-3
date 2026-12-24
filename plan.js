/* Uzavřený plán: karta v listu (kvantitativní verze oddíl analyza, kvalitativní design, přehledová synteza;
   všechny tři jsou vidět u každého designu). Uzavřením se uloží
   jen datum. Když se pak změní pole, které do plánu patří, zapamatuje se jednou jeho původní hodnota; pole ji ukazuje pod sebou,
   karta změny vypisuje a připraví z nich řádek do Odchylek od plánu. Vrátí-li se pole k původnímu znění, záznam zmizí.
   Stav: CL.stav[v].pl = { d: minuty od 1970, z: { id: původní text | 0/1 u zaškrtnutí | kód DAGu } }. */
'use strict';
window.Plan = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const KARTA = { q: 'analyza', k: 'design', p: 'synteza' };          // oddíl, na jehož konci je karta
  // co do plánu nepatří: oddíly, které se vyplňují až po uzavření nebo nejsou rozhodnutím o výzkumu, a jednotlivá pole
  const MIMO_ODDILY = { q: ['prace', 'etika', 'zaznam', 'vyklad'], k: ['prace', 'reflexivita', 'etika', 'zaznam', 'kvalita', 'vyklad'], p: ['prace', 'navrh', 'vyklad'] };
  const MIMO_POLE = /^(research gap|potřebuji souhlas)/i;
  // co se zapisuje až při práci nebo co říká, jak je něco zařízené: jména prvků z CL.D.role
  const MIMO_ROLE = ['program', 'val-svoleni', 'val-licence', 'val-svoleni-co', 'datum', 'nalezeno', 'jine-zdroje', 'bez-duplicit', 'plne-texty', 'zarazeno',
    'duvody', 'odchylky', 'protokol-sepsany', 'protokol-registrovany', 'protokol-ne', 'protokol-kde'];
  const CO = {
    q: ['otázku, hypotézy, DAG, design, měření, vzorek nebo analýzu', 'Uzavřete ho dřív, než uvidíte výsledky.'],
    k: ['otázky, design, participanty nebo sběr dat', 'Uzavřete ho dřív, než začnete analyzovat.'],
    p: ['otázku, rešerši, výběr studií nebo syntézu', 'Uzavřete ho dřív, než začnete vybírat studie.'],
  };
  const SBER = 'jlxr3';                                             // Stav: sběr (u přehledu rešerše)
  const MAX = 220;                                                  // delší původní znění se na stránce zkrátí
  const dagId = (v) => (N.najdi(v, (e) => e.k === 'dag') || {}).id;
  const datum = (min) => CL.datum(min).replace(/ /g, '\u00a0');      // na stránce se datum neláme
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  // ---------- položky plánu: pole, vstup, skupina možností, DAG ----------
  const polozky = {};                     // verze → [{ id (kotva v listu), ids, druh: 'text'|'volby'|'dag', nazev, moznosti }]
  const podleId = {};                     // verze → Map id prvku → položka
  function najdiPolozky(v) {
    const out = [], mimoId = new Set(MIMO_ROLE.map((r) => (CL.D.role[v] || {})[r]).filter(Boolean));
    const mimo = (x) => mimoId.has(x.id) || MIMO_POLE.test(x.text || '');
    const text = (x, id = x.id) => { if (!x.po && !mimo(x)) out.push({ id, ids: [x.id], druh: 'text', prvek: x }); };
    for (const o of CL.D.listy[v].oddily) {
      if (o.po || MIMO_ODDILY[v].includes(o.id)) continue;
      for (const b of o.bloky) {
        if (b.b === 'pole') text(b);
        else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((x) => text(x)));
        else if (b.b === 'dag') out.push({ id: b.id, ids: [b.id], druh: 'dag' });
        else if (b.b === 'radek') {
          const volby = b.prvky.filter((x) => x.b === 'check' && !mimo(x));
          if (volby.length) out.push({ id: b.popisek ? `r-${b.prvky.find((x) => x.id).id}` : volby[0].id, ids: volby.map((x) => x.id), druh: 'volby', moznosti: volby });
          b.prvky.filter((x) => x.b === 'vstup').forEach((x) => text(x));
        }
      }
    }
    for (const p of out) p.nazev = velke(Formular.popis(v, p.id) || (p.prvek && p.prvek.text) || 'Pole');
    polozky[v] = out;
    podleId[v] = new Map(out.flatMap((p) => p.ids.map((id) => [id, p])));
  }

  /** Uzavřený plán, nebo null. Hodnoty z odkazu se převedou na typ, který k prvku patří. */
  function plan(v) {
    const p = CL.stav[v].pl;
    const d = p && Number(p.d);
    if (!Number.isFinite(d) || d <= 0 || d > 1e9) return null;
    const z = {};
    for (const [id, x] of Object.entries(p.z && typeof p.z === 'object' ? p.z : {})) {
      const pol = podleId[v].get(id);
      if (!pol || (pol.druh === 'volby' ? ![0, 1].includes(x) : typeof x !== 'string')) continue;
      z[id] = x;
    }
    return { d, z };
  }

  // ---------- DAG: srovnává se, co v něm je, ne rozmístění proměnných ----------
  function graf(kod) {
    const r = kod ? Dag.parse(kod) : null;
    if (!r || r.chyba) return { sipky: [], uzly: new Map(), kod: (kod || '').trim() };
    const sipky = r.graf.hrany.map((e) => (e.op === '<-' ? `${e.b} → ${e.a}` : e.op === '->' ? `${e.a} → ${e.b}` : `${[e.a, e.b].sort().join(` ${e.op === '<->' ? '↔' : e.op} `)}`));
    return { sipky: sipky.sort(), uzly: new Map([...r.graf.uzly.values()].map((u) => [u.name, [...u.role].sort().join()])), kod: '' };
  }
  const otiskDagu = (kod) => { const g = graf(kod); return JSON.stringify([g.sipky, [...g.uzly].sort(), g.kod]); };
  /** Čím se DAG v plánu lišil od dnešního. */
  function popisDagu(stary, ted) {
    if (!stary.trim()) return 'DAG nebyl nakreslený';
    const a = graf(stary), b = graf(ted), bez = (x, y) => x.filter((s) => !y.includes(s));
    const uzlyA = [...a.uzly.keys()], uzlyB = [...b.uzly.keys()];
    const casti = [['chyběla šipka', 'chyběly šipky', bez(b.sipky, a.sipky)], ['byla navíc šipka', 'byly navíc šipky', bez(a.sipky, b.sipky)],
      ['chyběla proměnná', 'chyběly proměnné', bez(uzlyB, uzlyA)], ['byla navíc proměnná', 'byly navíc proměnné', bez(uzlyA, uzlyB)],
      ['jinou roli měla proměnná', 'jinou roli měly proměnné', uzlyA.filter((u) => b.uzly.has(u) && a.uzly.get(u) !== b.uzly.get(u))]];
    return casti.filter(([, , x]) => x.length).map(([jedna, vic, x]) => `${x.length === 1 ? jedna : vic} ${x.join(', ')}`).join('; ') || 'jiný zápis';
  }

  // ---------- co se od uzavření změnilo ----------
  const hodnota = (v, druh, id) => (druh === 'volby' ? CL.stav[v].c.has(id) : druh === 'dag' ? CL.stav[v].g : CL.stav[v].t[id] || '');
  function stejne(v, druh, id, stara) {
    const ted = hodnota(v, druh, id);
    if (druh === 'volby') return ted === !!stara;
    return druh === 'dag' ? otiskDagu(ted) === otiskDagu(stara) : ted.trim() === stara.trim();
  }
  /** Co se vrátilo k původnímu znění, nemusí se pamatovat. */
  function uklid(v) {
    const p = plan(v);
    if (!p) return;
    const zbyva = Object.entries(p.z).filter(([id, x]) => !stejne(v, podleId[v].get(id).druh, id, x));
    if (zbyva.length < Object.keys(p.z).length) CL.stav[v].pl = { d: p.d, z: Object.fromEntries(zbyva) };
  }
  /** Změněné položky plánu: { …položka, stare: původní znění, ted: dnešní znění }. */
  function zmeny(v) {
    const p = plan(v);
    if (!p) return [];
    return polozky[v].filter((x) => x.ids.some((id) => id in p.z && !stejne(v, x.druh, id, p.z[id]))).map((x) => {
      const [id] = x.ids;
      if (x.druh === 'dag') return { ...x, stare: popisDagu(p.z[id], CL.stav[v].g), ted: CL.stav[v].g ? 'viz DAG v listu' : 'DAG není' };
      if (x.druh === 'volby') {
        const vyber = (bylo) => x.moznosti.filter((m) => bylo(m.id)).map((m) => m.text).join(', ');
        const tedMa = (i) => CL.stav[v].c.has(i);
        return { ...x, stare: vyber((i) => (i in p.z ? !!p.z[i] : tedMa(i))), ted: vyber(tedMa) };
      }
      const [stare, ted] = [p.z[id].trim(), hodnota(v, 'text', id).trim()];
      return { ...x, stare: x.prvek.druh ? jenZmeneneRadky(stare, ted) : stare, ted };
    });
  }
  /** U hypotéz a testů stačí ukázat řádky, které se změnily. */
  function jenZmeneneRadky(stare, ted) {
    if (!stare) return '';
    const t = Formular.rozdelHypotezy(ted), s = Formular.rozdelHypotezy(stare), radek = (r) => (r.h ? `${r.h}: ` : '') + r.x;
    const jine = s.filter((r) => !t.some((x) => x.h === r.h && x.x.trim() === r.x.trim())).map(radek);
    const nove = t.filter((r) => r.h && !s.some((x) => x.h === r.h)).map((r) => r.h);
    return [...jine, nove.length ? `${nove.join(', ')} v plánu ${nove.length === 1 ? 'nebyla' : 'nebyly'}` : ''].filter(Boolean).join('\n');
  }
  const zkrat = (t, n = MAX) => (t.length > n ? t.slice(0, n).trimEnd() + '…' : t);

  // ---------- odchylky: řádek v poli Odchylky od plánu (u přehledů od protokolu); kde pole není vidět, zápis v deníku ----------
  const poleOdchylek = (v) => {
    const id = (CL.D.role[v] || {}).odchylky, kotva = id && Formular.kotva(v, id);
    return kotva && !kotva.closest('[hidden]') ? CL.prvky[v].get(id) : null;
  };
  const DUVOD = 'Důvod:';
  const zacatek = (x) => `${x.nazev}: v plánu `;
  /** Zápis o změně položky v odchylkách nebo v deníku: null, nebo { duvod: je za ním napsaný důvod? }. Zápis sahá k dalšímu datu. */
  function zapsano(v, x) {
    const pole = poleOdchylek(v);
    const texty = [pole ? CL.stav[v].t[pole.id] || '' : '', ...(window.Denik ? Denik.zapisy(v).filter((z) => z.y === 'o').map((z) => z.x) : [])];
    const t = texty.filter((y) => y.includes(zacatek(x))).pop();
    if (t === undefined) return null;
    const muj = t.slice(t.lastIndexOf(zacatek(x))).split(/\n\d{1,2}\. \d{1,2}\. \d{4}/)[0], i = muj.lastIndexOf(DUVOD);
    return { duvod: i < 0 || !!muj.slice(i + DUVOD.length).trim() };
  }
  const nevyrizene = (v) => zmeny(v).filter((x) => { const z = zapsano(v, x); return !z || !z.duvod; });
  function zapis(v, x) {
    const stare = zkrat(x.stare.replace(/\s*\n\s*/g, '; '), 300);
    const bylo = x.druh === 'dag' ? stare : stare ? `bylo „${stare}“` : 'nebylo vyplněné';
    const pole = poleOdchylek(v), veta = `${zacatek(x)}${bylo}. ${DUVOD} `;
    if (pole) CL.nastavText(v, pole.id, [(CL.stav[v].t[pole.id] || '').trimEnd(), `${CL.datum(CL.tedMin())}, ${veta}`].filter(Boolean).join('\n'));
    else Denik.pridej(v, 'o', veta);
  }
  /** Přejde na místo, kam se píše důvod, s kurzorem za slovem „Důvod:“. */
  function kDuvodu(v, x) {
    const pole = poleOdchylek(v);
    if (!pole || !(CL.stav[v].t[pole.id] || '').includes(zacatek(x))) {
      const z = Denik.zapisy(v).filter((y) => y.x.includes(zacatek(x))).pop();
      Denik.denik(v, z && z.i);
      return;
    }
    Formular.ukaz(v, pole.id);
    const ta = Formular.ovladac(v, pole.id);
    const kde = ta.value.indexOf(DUVOD, ta.value.lastIndexOf(zacatek(x)));
    ta.selectionStart = ta.selectionEnd = kde < 0 ? ta.value.length : Math.min(ta.value.length, kde + DUVOD.length + 1);
  }

  // ---------- karta v listu ----------
  const karty = {};
  function vykresli(v) {
    const k = karty[v];
    if (!k) return;
    const p = plan(v), zm = zmeny(v);
    const sber = !p && CL.stav[v].c.has(SBER);
    // psaní do listu kartu většinou nemění; překreslit jen, když je co, a fokus uvnitř karty vrátit na stejné tlačítko
    const klic = JSON.stringify([p && p.d, sber, zm.map((x) => [x.id, x.stare, zapsano(v, x)])]);
    if (k.dataset.klic === klic) return;
    k.dataset.klic = klic;
    const fokus = k.contains(document.activeElement) ? document.activeElement.dataset.f || 'nadpis' : '';
    k.innerHTML = '';
    k.classList.toggle('uzavreny', !!p);
    const nadpis = h('h3', { tabindex: '-1', 'data-f': 'nadpis', text: p ? `Plán je uzavřený od ${datum(p.d)}` : 'Uzavření plánu' }, k);
    nadpis.prepend(CL.ikona(p ? 'fajfka' : 'listy'));
    if (!p) {
      if (sber) h('p', { class: 'plan-nabidka', text: `Stav práce je „${CL.prvky[v].get(SBER).text}“ a plán zatím není uzavřený. ${CO[v][1]}` }, k);
      h('p', { text: `Stránka si zapíše dnešní datum. Když potom změníte ${CO[v][0]}, ukáže u změněného pole původní znění.` }, k);
      h('p', { class: 'poznamka', text: 'Datum pochází z tohoto zařízení. Nezávislé datum dá předregistrace na OSF nebo AsPredicted.' }, k);
      h('button', { type: 'button', class: sber ? 'hlavni' : null, 'data-f': 'uzavrit', text: 'Uzavřít plán k dnešnímu dni' }, k).addEventListener('click', () => uzavri(v));
    } else {
      h('p', { text: zm.length ? `Od té doby se změnilo: ${CL.tvar(zm.length, 'položka', 'položky', 'položek')}.` : 'Od té doby se v něm nic nezměnilo.' }, k);
      if (zm.length) {
        const ul = h('ul', { class: 'plan-zmeny' }, k);
        for (const x of zm) radekZmeny(v, x, ul);
      }
      const pata = h('div', { class: 'plan-pata' }, k);
      h('span', { class: 'poznamka', text: 'Datum pochází ze zařízení, na kterém jste plán uzavřel/a.' }, pata);
      h('button', { type: 'button', class: 'odkazove', 'data-f': 'zrusit', text: 'Zrušit uzavření' }, pata).addEventListener('click', () => zrus(v));
    }
    if (fokus) (k.querySelector(`[data-f="${CSS.escape(fokus)}"]`) || nadpis).focus({ preventScroll: true });
  }
  function radekZmeny(v, x, ul) {
    const li = h('li', {}, ul);
    h('b', { text: x.nazev }, li);
    h('p', { text: x.stare ? `V plánu: ${zkrat(x.stare)}` : 'V plánu nebylo vyplněné.' }, li);
    const z = zapsano(v, x), a = h('div', { class: 'plan-akce' }, li);
    const tl = (text, fn) => h('button', { type: 'button', class: 'male', 'data-f': `${fn === ukaz ? 'u' : 'z'}-${x.id}`, 'aria-label': `${text}: ${x.nazev}`, text }, a).addEventListener('click', fn);
    const ukaz = () => Formular.ukaz(v, x.id);
    tl('Ukázat', ukaz);
    if (!z) tl(poleOdchylek(v) ? 'Zapsat do odchylek' : 'Zapsat do deníku', () => {
      zapis(v, x);
      obnov(v);                                     // hned, aby druhý klik nezapsal totéž podruhé
      CL.zprava(`${poleOdchylek(v) ? `Změna je v poli „${poleOdchylek(v).text}“` : 'Změna je v deníku'}. Doplňte k ní důvod.`, false, { text: 'Doplnit důvod', fn: () => kDuvodu(v, x) });
    });
    else if (!z.duvod) tl('Doplnit důvod', () => kDuvodu(v, x));
    else h('span', { class: 'plan-hotovo', text: 'Zapsáno i s důvodem' }, a).prepend(CL.ikona('fajfka'));
  }

  function uzavri(v) {
    if (!polozky[v].some((x) => x.ids.some((id) => (x.druh === 'text' ? hodnota(v, 'text', id).trim() : hodnota(v, x.druh, id))))) {
      CL.zprava('Plán je zatím prázdný, není co uzavřít.', true);
      return;
    }
    const uzavreny = { d: CL.tedMin(), z: {} }, vrat = CL.najednou(v, () => CL.nastavData(v, 'pl', uzavreny)), list = CL.stav[v].i;
    CL.zprava(`Plán je uzavřený k ${datum(uzavreny.d)}.`, false, { text: 'Vrátit zpět', fn: () => {
      if (CL.stav[v].i === list) CL.stav[v].pl = uzavreny;      // původní znění zapamatované mezitím by vrácení zabránilo
      vrat();
    } });
  }
  function zrus(v) {
    const vrat = CL.najednou(v, () => CL.nastavData(v, 'pl', null));
    CL.zprava('Uzavření plánu je zrušené, původní znění změněných polí se smazala.', false, { text: 'Vrátit zpět', fn: vrat });
  }

  // ---------- původní znění pod změněným polem ----------
  function vykresliRadky(v) {
    const p = plan(v);
    const zm = zmeny(v), klic = JSON.stringify([p && p.d, zm.map((x) => [x.id, x.stare])]);
    const root = document.querySelector(`#formular .verze[data-verze="${v}"]`);
    if (root.dataset.plan === klic) return;
    root.dataset.plan = klic;
    root.querySelectorAll('.v-planu').forEach((el) => el.remove());
    for (const x of zm) {
      const kotva = Formular.kotva(v, x.id);
      if (!kotva) continue;
      const radek = kotva.closest('.radek');                        // krátká pole v řádku: původní znění pod celým řádkem
      const el = h('p', { class: 'v-planu no-print' }, radek || kotva);
      const kde = radek && x.druh === 'text' && radek.querySelectorAll('.vstup, .volba').length > 1 ? `, ${x.prvek.text.replace(/\s*=$/, '')}` : '';
      h('b', { text: `V plánu z ${datum(p.d)}${kde}: ` }, el);
      const t = h('span', { text: zkrat(x.stare) || (x.druh === 'volby' ? 'nic neoznačeno' : 'nevyplněno') }, el);
      if (x.stare.length > MAX) {
        const b = h('button', { type: 'button', class: 'odkazove', text: 'Celé znění' }, el);
        b.addEventListener('click', () => { t.textContent = x.stare; t.tabIndex = -1; t.focus({ preventScroll: true }); b.remove(); });
      }
    }
  }

  let casovac = null;
  const obnov = (v) => { vykresliRadky(v); vykresli(v); };
  const obnovPozdeji = (v) => { clearTimeout(casovac); casovac = setTimeout(() => obnov(v), 250); };

  // ---------- tisk ----------
  function priloha(v) {
    const p = plan(v);
    if (!p) return null;
    const s = h('section'), zm = zmeny(v);
    h('h2', { text: 'Plán a skutečnost' }, s);
    h('p', { text: `Plán byl uzavřený ${CL.datum(p.d)} (datum podle zařízení, na kterém se uzavřel).${zm.length ? '' : ' Od té doby se v něm nic nezměnilo.'}` }, s);
    if (!zm.length) return s;
    const t = h('table', { class: 'plan-tisk' }, s);
    const hr = h('tr', {}, h('thead', {}, t));
    for (const x of ['Pole', 'V plánu', 'Skutečnost']) h('th', { text: x }, hr);
    const tb = h('tbody', {}, t);
    for (const x of zm) {
      const tr = h('tr', {}, tb);
      for (const y of [x.nazev, x.stare || 'nevyplněno', x.ted || 'nevyplněno']) h('td', { text: y }, tr);
    }
    return s;
  }

  N.registruj({ verze: '*', text: 'Uzavřený plán', ikona: 'listy', poradi: 70, akce: (v) => {
    if (window.Pruvodce && Pruvodce.zapnuto) Pruvodce.podrobnosti(v, KARTA[v]); else Navigace.jdi(KARTA[v]);
    Formular.posun(karty[v], 'center');
    karty[v].querySelector('h3').focus({ preventScroll: true });
  } });

  CL.modul({
    init() {
      for (const v of CL.VERZE) {
        najdiPolozky(v);
        const oddil = Formular.oddil(v, KARTA[v]);
        if (!oddil) continue;
        karty[v] = h('div', { class: 'plan-karta no-print', role: 'group', 'aria-label': 'Uzavření plánu' });
        oddil.insertBefore(karty[v], oddil.querySelector(':scope > .checklist'));
      }
      Tisk.priloha(priloha);
      // Původní hodnota se přidá do stavu přímo, bez nastavData: změna pole hned potom uloží obojí a je to jeden krok zpět.
      CL.on('pred-zmenou', (v, typ, id, stara) => {
        const p = plan(v), klic = typ === 'g' ? dagId(v) : id;
        if (!p || !podleId[v].has(klic) || klic in p.z) return;
        CL.stav[v].pl = { d: p.d, z: { ...p.z, [klic]: typ === 'c' ? Number(stara) : stara } };
      });
      CL.on('zmena', (v, typ) => {
        uklid(v);
        if (typ === 'pl') obnov(v); else obnovPozdeji(v);
      });
      CL.on('nacteno', (v) => { uklid(v); obnov(v); });
      CL.on('verze', obnov);
    },
  });

  return { zmeny, nevyrizene, plan };
})();
