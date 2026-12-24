/* Rám nástrojů: okno nástroje, průběžné ukládání, hledání prvků listu, registr nástrojů (nabídka v rejstříku a tlačítka u polí).
   Nástroje samy jsou v dalších souborech a přidávají se přes Nastroje.registruj(). Prvky listu se hledají podle label a key
   z obsah_protokolu.py; když prvek chybí, nástroj se k listu nepřipojí, ale nic se nerozbije. */
'use strict';
window.Nastroje = (function () {
  const { h } = CL;
  const cislo = (x, d = 2) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');
  const parse = (s) => parseFloat(String(s).replace(',', '.').trim());
  // „v každé ze 3 skupin“, „v každé z 5 skupin“: ze před číslovkou, která se vyslovuje se s-, z-, š-, č- nebo dv-, tř-
  const zeSkupin = (k) => {
    const n = Math.round(k), ze = [2, 3, 4, 6, 7, 12, 13, 14, 16, 17].includes(n % 100 < 20 ? n % 100 : Math.floor(n / 10) % 10);
    return `${ze ? 'ze' : 'z'} ${n} skupin`;
  };

  // ---------- hledání prvků listu podle textu ----------
  const najdi = (v, test) => [...CL.prvky[v].values()].find(test);
  const vstupPodle = (v, label) => najdi(v, (e) => e.k === 'input' && (e.label || '').trim() === label);
  const policko = (v, text) => najdi(v, (e) => e.k === 'check' && (e.label || '').trim() === text);
  const polePodleKlice = (v, re) => najdi(v, (e) => e.k === 'field' && re.test(e.key || ''));
  const hodnota = (v, e) => (e ? (CL.stav[v].t[e.id] || '').trim() : '');

  // ---------- dialog nástroje ----------
  const dlg = () => document.getElementById('nastroj-dialog');
  const IKONA = {};                       // text nástroje → ikona (z registruj)

  /** Otevře okno nástroje. priZavreni se zavolá při každém zavření (Esc, ×, Hotovo), aby se rozdělaná práce uložila. */
  let poZavreni = null;
  function otevri(titulek, obsah, priZavreni) {
    const t = document.getElementById('nastroj-titulek');
    dokonci();                          // předchozí nástroj dopíše práci, i když se jeho okno teprve zavírá
    t.textContent = titulek;
    if (IKONA[titulek]) t.prepend(CL.ikona(IKONA[titulek]));
    dlg().classList.remove('mapa-dialog', 'velky');
    const box = document.getElementById('nastroj-obsah');
    box.innerHTML = '';
    box.appendChild(obsah);
    poZavreni = priZavreni || null;
    if (!dlg().open) dlg().showModal();
    dlg().scrollTop = 0;
    t.focus({ preventScroll: true });
  }

  /** Průběžné ukládání nástroje: vrátí funkci, která zavolá uloz() chvíli po poslední změně; při zavření okna a stránky hned. */
  const cekajici = new Set();
  function prubezne(uloz, pauza = 400) {
    let t = null;
    const hned = () => { if (t === null) return; clearTimeout(t); t = null; cekajici.delete(hned); uloz(); };
    return () => { clearTimeout(t); t = setTimeout(hned, pauza); cekajici.add(hned); };
  }
  const vyprazdnit = () => [...cekajici].forEach((fn) => fn());
  /** Nástroj dopíše rozdělanou práci do listu a uklidí po sobě. */
  function dokonci() { vyprazdnit(); const fn = poZavreni; poZavreni = null; if (fn) fn(); vyprazdnit(); }

  // tlačítka nástrojů v listu: vždy na vlastním řádku pod prvkem, ke kterému patří, vedle nich poslední výsledek
  const mista = [];                       // { v, n, b tlačítko, el poslední výsledek }
  function pridejTlacitko(v, kotvaId, n) {
    const k = kotvaId && Formular.kotva(v, kotvaId);
    if (!k) return;
    const karta = k.querySelector(':scope > .dag-tlacitka');
    let radek = karta;
    if (!karta) {
      const zaCim = k.closest('.radek') || k.closest('.mereni') || k.closest('.pole-blok') || k;
      radek = zaCim.nextElementSibling && zaCim.nextElementSibling.classList.contains('nastroj-radek') ? zaCim.nextElementSibling : null;
      if (!radek) { radek = h('div', { class: 'nastroj-radek no-print' }); zaCim.insertAdjacentElement('afterend', radek); }
    }
    const dvojice = h('span', { class: 'nastroj-dvojice' }, radek);      // výsledek se nezalomí pod cizí tlačítko
    const b = CL.tlacitkoNastroje(n.tlacitko || n.text, IKONA[n.text] || n.ikona, dvojice);
    b.addEventListener('click', (e) => { e.preventDefault(); n.akce(v); });
    mista.push({ v, n, b, el: n.vysledek ? h('span', { class: 'nastroj-vysledek' }, dvojice) : null });
  }
  /** Tlačítko nástroje, který k označenému designu nepatří, se v listu neukazuje (stejně jako v nabídce). */
  function obnovTlacitka(v) { for (const m of mista) if (m.v === v && m.n.kdy) { m.b.hidden = !m.n.kdy(v); if (m.el) m.el.hidden = m.b.hidden; } }
  function obnovVysledky(v) { for (const m of mista) if (m.v === v && m.el) { let t = ''; try { t = m.n.vysledek(v) || ''; } catch (_) { t = ''; } m.el.textContent = t; } }

  // ---------- registr nástrojů a nabídka v rejstříku ----------
  const NASTROJE = [];                    // registrují se v souborech nástrojů: { verze: 'q' | ['q','k'] | '*', text, ikona, akce(v), poradi, kotva(v) → id prvku, vysledek(v) → text u tlačítka, kdy(v) → bool, skupina: 'nastroje' | 'vystupy', vNabidce: 'text v nabídce, když má být jiný než název', jenTlacitko: true = není v nabídce }

  function nabidka() {
    const v = CL.aktivni;
    // jen nástroje, které k verzi a k označenému designu patří; pořadí podle listu (poradi)
    const seznam = NASTROJE.filter((n) => !n.jenTlacitko && (n.verze === v || n.verze === '*' || (Array.isArray(n.verze) && n.verze.includes(v))) && (!n.kdy || n.kdy(v)))
      .sort((a, b) => (a.poradi || 50) - (b.poradi || 50));
    for (const [id, skupina] of [['nastroje-nabidka', 'nastroje'], ['vystupy-nabidka', 'vystupy']]) {
      const box = document.getElementById(id), moje = seznam.filter((n) => (n.skupina || 'nastroje') === skupina);
      const klic = v + moje.map((n) => n.text).join('|');
      if (box.dataset.klic === klic) continue;
      box.dataset.klic = klic;
      box.innerHTML = '';
      for (const n of moje) CL.tlacitko(n.vNabidce || n.text, IKONA[n.text], box).addEventListener('click', () => { Navigace.zavriRejstrik(true); n.akce(CL.aktivni); });
    }
  }

  CL.modul({
    init() {
      document.querySelector('#nastroj-dialog .zavrit').addEventListener('click', () => dlg().close());
      dlg().addEventListener('close', () => { if (!dlg().open) dokonci(); });      // jeden nástroj otevřel druhý: uklidilo se už v otevri()
      for (const n of NASTROJE) {
        if (!n.kotva) continue;                      // nástroj bez místa v listu (jen v nabídce)
        for (const v of Array.isArray(n.verze) ? n.verze : n.verze === '*' ? CL.VERZE : [n.verze]) {
          const id = n.kotva(v);
          if (id) pridejTlacitko(v, id, n); else if (n.verze !== '*') console.warn('Nástroj bez místa v listu:', n.text);
        }
      }
      CL.on('verze', (v) => { nabidka(); obnovTlacitka(v); obnovVysledky(v); });
      CL.on('nacteno', (v) => { obnovTlacitka(v); obnovVysledky(v); });
      CL.on('zmena', (v, typ) => { if (typ === 't') return; obnovTlacitka(v); obnovVysledky(v); });
      CL.on('oddily', () => nabidka());
      CL.on('odchod', vyprazdnit);
      // na stránku se načítá jiný list: nástroj dopíše práci do toho dosavadního hned, ne až v události close
      CL.on('odchod-listu', () => { if (dlg().open) { dokonci(); dlg().close(); } });
    },
  });

  const proVerzi = (n, v) => n.verze === v || n.verze === '*' || (Array.isArray(n.verze) && n.verze.includes(v));
  /** Nástroj podle názvu, když k listu patří; bez těch, které jsou jen druhým tlačítkem. */
  const podle = (v, text) => NASTROJE.find((n) => n.text === text && !n.jenTlacitko && proVerzi(n, v) && (!n.kdy || n.kdy(v))) || null;
  /** Nástroje a výstupy, které k listu patří, v pořadí listu. */
  const seznam = (v) => NASTROJE.filter((n) => !n.jenTlacitko && proVerzi(n, v) && (!n.kdy || n.kdy(v))).sort((a, b) => (a.poradi || 50) - (b.poradi || 50));

  return {
    podle, seznam, otevri, zavri: () => dlg().close(), najdi, vstupPodle, policko, polePodleKlice, hodnota, cislo, parse, zeSkupin, prubezne,
    registruj: (n) => { NASTROJE.push(n); if (n.ikona) IKONA[n.text] = n.ikona; },
  };
})();
