/* Otázky po jedné: karty oddílů, okno s jednou otázkou, pořadí a odložené otázky, komentáře u otázek, sdílení, nabídka Více.
   Plochu za otázkou kreslí jeden ze tří pohledů (pohled_mapa.js, pohled_cesta.js, pohled_etapy.js), všechno ostatní mají společné.
   Karty a otázky jsou v zakladni_otazky.json (window.OTAZKY), vykreslení otázky v otazky.js, Podrobnosti (zbytek oddílu)
   ukazuje pruvodce.js jako list vysunutý přes plochu. Stav plánu je dál jen v CL.stav; navíc si prohlížeč pamatuje otázky
   odložené tlačítkem „Doplním později“ (klíč odlozene:<id listu>). */
'use strict';
window.Tabule = (function () {
  const { h } = CL;
  const O = window.OTAZKY;
  const $ = (id) => document.getElementById(id);
  let K = [];                                                                    // karty listu
  let ted = null;                                                                // { k: id karty nebo 'prace', q: index otázky }
  let pole = '';                                                                 // pole otázky, ve kterém byl naposledy fokus
  let naposledy = '', otazka = null;
  /** Pohled, který kreslí plochu za otázkou: pohled_mapa.js, pohled_cesta.js, pohled_etapy.js. */
  const pohled = () => window.Pohledy[document.documentElement.dataset.pohled] || window.Pohledy.mapa;
  const zapnuto = () => !!(window.Pruvodce && Pruvodce.zapnuto);

  // ---------- karty, otázky a jejich stav ----------
  const PRACE = { id: 'prace', nazev: 'O práci', otazky: [{ id: 'prace-1', o: 'Jak se práce jmenuje a čí je?', pole: ['n8f9a', 'h48ld', 'wcb1p', '8j7kl', '573ur'], nepovinne: ['8j7kl'] }] };
  const vsechnyKarty = (v) => {
    const a = O[v].faze.flatMap((f, fi) => f.karty.map((id) => ({ ...Otazky.podle(v, O[v].karty.find((k) => k.id === id)), faze: fi })))
      .map((k) => ({ ...k, otazky: k.otazky.filter((q) => Otazky.videt(v, q)).map((q) => Otazky.podle(v, q)) })).filter((k) => k.otazky.length)
      .map((k) => ({ ...k, mimo: k.otazky.every((q) => !Otazky.patri(v, q)) }));
    return [...a.filter((k) => !k.mimo), ...a.filter((k) => k.mimo).map((k) => ({ ...k, faze: O[v].faze.length }))];
  };
  const karta = (id) => (id === 'prace' ? PRACE : K.find((k) => k.id === id));
  const stav = (q) => Otazky.stav(CL.aktivni, q);
  const vedouci = () => (CL.mojeIdentita() || {}).r === 'v';
  const mimo = (k, q) => k.mimo || (k.id !== 'prace' && !Otazky.patri(CL.aktivni, q));
  const zamcena = (k) => !!k.zamek && !vedouci() && !k.zamek.stav.some((id) => CL.stav[CL.aktivni].c.has(id)) && k.otazky.every((q) => stav(q) === 'prazdna');
  /** Hotová je i nepovinná otázka bez odpovědi; co k designu nepatří, se nepočítá. */
  const splnena = (k, q) => stav(q) === 'hotova' || (q.nepovinna && stav(q) === 'prazdna') || mimo(k, q);
  const hotova = (k) => k.otazky.every((q) => splnena(k, q));
  const otevrene = () => K.filter((k) => !zamcena(k));

  const vPameti = new Map();
  const klicO = () => CL.stav[CL.aktivni].i || CL.aktivni;
  function odlozene() {
    const i = klicO();
    if (!vPameti.has(i)) { const x = CL.lsJson('odlozene:' + i, []); vPameti.set(i, new Set(Array.isArray(x) ? x : [])); }
    return vPameti.get(i);
  }
  const ulozOdlozene = () => { if (CL.stav[CL.aktivni].i && !CL.jeUkazka(CL.aktivni)) CL.lsSet('odlozene:' + klicO(), JSON.stringify([...odlozene()])); };
  /** Otázka prošlá hlavním tlačítkem, ať s celou odpovědí, nebo bez ní: znovu se sama nenabídne, jen přes „Projít, co chybí“. */
  function odloz(q) { const s = odlozene(); if (s.has(q.id)) return; s.add(q.id); ulozOdlozene(); }
  /** Prázdný plán dostal první odpovědí id: odložené otázky patří k němu. */
  function prevezmiOdlozene() {
    const v = CL.aktivni, i = CL.stav[v].i, s = vPameti.get(v);
    if (!i || !s) return;
    vPameti.delete(v);
    s.forEach((x) => odlozene().add(x));
    ulozOdlozene();
  }
  const ceka = (q) => stav(q) !== 'hotova' && !odlozene().has(q.id) && Otazky.patri(CL.aktivni, q);
  /** Karta, na které pokračovat: první s otázkou, na kterou ještě nepřišla řada, potom první s odloženou. */
  const dalsiKarta = (od = -1) => { const a = otevrene(); return a.find((k) => K.indexOf(k) > od && k.otazky.some(ceka)) || a.find((k) => k.otazky.some(ceka)) || null; };
  /** Karta z daného výběru, u které pokračovat (hřbet fáze v pohledu Etapy). */
  const dalsiZ = (ktere) => ktere.find((k) => !zamcena(k) && k.otazky.some(ceka)) || ktere.find((k) => !zamcena(k)) || null;
  const chybi = () => otevrene().flatMap((k) => k.otazky.filter((q) => !splnena(k, q)).map((q) => ({ k, q })));

  // ---------- karta oddílu a co se ví o jejím stavu ----------
  /** Stav karty pro všechny pohledy: { zam, hot, zac, n, celkem, kom, zmena, popis (pro čtečku) }. */
  function stavKarty(k, kom = komentareKaret(CL.aktivni)) {
    const zam = zamcena(k), hot = !zam && !k.mimo && hotova(k), zac = !zam && !k.mimo && k.otazky.some((q) => stav(q) !== 'prazdna'), n = k.otazky.filter((q) => stav(q) === 'hotova').length;
    const zmen = zmenyListu(CL.aktivni), zmena = !!zmen.size && k.otazky.some((q) => q.pole.some((id) => zmen.has(id)));
    return { zam, hot, zac, n, celkem: k.otazky.length, kom: kom.get(k.id) || 0, zmena, popis: k.mimo ? ', k označenému designu nepatří' : zam ? ', zatím zavřené' : hot ? ', hotovo' : `, hotové otázky ${n} z ${k.otazky.length}` };
  }
  /** Tlačítko karty s náhledem odpovědí. */
  function kartaEl(k, rodic, { d = dalsiKarta(), kom, style = null } = {}) {
    const v = CL.aktivni, s = stavKarty(k, kom);
    const e = h('button', { type: 'button', 'data-karta': k.id, class: ['tb-karta', k.mimo ? 'mimo' : s.zam ? 'zamc' : s.hot ? 'hot' : k === d ? 'dalsi' : s.zac ? '' : 'prazdna'].join(' '), style }, rodic);
    const hl = h('span', { class: 'tb-knazev' }, e);
    h('b', { text: k.nazev }, hl);
    const st = h('span', { class: 'tb-kstav', 'aria-hidden': 'true' }, hl);
    if (s.hot) st.appendChild(Otazky.fajfkaObr()); else if (s.zam) st.appendChild(zamek()); else if (s.zac) st.textContent = `${s.n}/${s.celkem}`;
    if (s.zam) h('span', { class: 'tb-kobsah', text: k.zamek.text }, e); else e.appendChild(Otazky.nahled(v, k));
    const ch = s.zac && !s.hot && k.id !== 'mereni' ? k.otazky.map((q) => (mimo(k, q) ? '' : Otazky.chybi(v, q))).find(Boolean) : '';
    if (ch) h('span', { class: 'tb-kchybi', text: `chybí: ${ch}` }, e);
    if (s.zmena) h('span', { class: 'tb-kzmena', text: 'změněno' }, e);
    if (s.kom) h('span', { class: 'tb-kkom', text: CL.tvar(s.kom, 'komentář', 'komentáře', 'komentářů') }, e);
    h('span', { class: 'sr', text: s.popis }, hl);
    e.addEventListener('click', () => { if (!pohled().tazeno) otevri(k.id); });
    return e;
  }
  /** Překreslí, co je v prvku kde, a fokus vrátí na tutéž kartu. */
  function sFokusem(kde, fn) {
    const id = kde.contains(document.activeElement) ? document.activeElement.dataset.karta : null;
    fn();
    const e = id && kde.querySelector(`[data-karta="${CSS.escape(id)}"]`);
    if (e) e.focus({ preventScroll: true });
  }
  /** Fáze s kartami zleva doprava: [{ nazev, i, karty }]; poslední jsou karty, které k designu nepatří. */
  const faze = () => [...O[CL.aktivni].faze.map((f) => f.nazev), 'Jiný design'].map((nazev, i) => ({ nazev, i, karty: K.filter((k) => k.faze === i) })).filter((f) => f.karty.length);
  /** Celý plán v pohledech, které nemají mapu: všechny karty pohromadě, fáze vedle sebe. */
  function kresliPlan() {
    const p = $('tb-rada'), d = dalsiKarta(), kom = komentareKaret(CL.aktivni);
    sFokusem(p, () => {
      p.textContent = '';
      for (const f of faze()) {
        const sl = f.karty.length < 3 ? 1 : f.karty.length < 5 ? 2 : 3, s = h('section', { class: 'tb-pfaze', 'data-faze': f.i }, p);
        s.style.setProperty('--sl', sl);
        h('h2', { text: f.nazev }, s);
        const m = h('div', { class: 'tb-pkarty' }, s);
        f.karty.forEach((k) => kartaEl(k, m, { d, kom }));
      }
    });
    rozlozPlan();
  }
  /** Fáze stojí vedle sebe, dokud se na kartu vejde nejdelší název; v užším okně pod sebou. */
  function rozlozPlan() {
    const p = $('tb-rada'), n = [...p.children].reduce((a, e) => a + Number(e.style.getPropertyValue('--sl')), 0) || 1;
    p.classList.toggle('podsebou', innerWidth < 701 || innerWidth / n < 166);
    p.style.setProperty('--kf', `${Math.max(14, Math.min(16, (innerWidth - 130) / n / 11.4)).toFixed(1)}px`);
  }
  /** Karta, ze které se člověk vrací, bude v celém plánu vidět. */
  function srovnejPlan(e) { const p = $('tb-plan'), a = e.getBoundingClientRect(), b = p.getBoundingClientRect(); p.scrollTop += a.top - b.top - (p.clientHeight - a.height) / 2; }
  function kresli() {
    pohled().kresli();
    const d = dalsiKarta(), p = $('tb-pokracovat'), zacato = K.some((k) => k.otazky.some((q) => stav(q) !== 'prazdna'));
    p.textContent = '';
    h('span', { text: !d ? (chybi().length ? 'Projít, co chybí' : 'Sdílet plán') : zacato ? `Pokračovat: ${d.nazev}` : 'Začít otázkou' }, p);
    p.appendChild(CL.ikona('sipkaVpravo'));
  }
  const zamek = () => { const s = CL.ikona(''); s.innerHTML = '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'; return s; };
  // ---------- jedna otázka ----------
  async function odemkni(k) {
    const v = CL.aktivni;
    if (!await CL.potvrd({ nadpis: k.zamek.otazka, text: k.zamek.text, ano: k.zamek.ano, ne: 'Ještě ne' })) return false;
    if (v !== CL.aktivni) return false;
    CL.nastavCheck(v, k.zamek.oznaci, true);
    nactiKarty();
    return true;
  }
  async function otevri(id, qi) {
    samo = false;
    let k = karta(id);
    if (!k) return;
    if (id !== 'prace' && zamcena(k)) { if (!await odemkni(k)) return; k = karta(id); if (!k) return; }
    if (qi === undefined) { const v = CL.aktivni; qi = k.otazky.findIndex(ceka); if (qi < 0) qi = k.otazky.findIndex((q) => pocetKomentaru(v, q)); if (qi < 0) qi = k.otazky.findIndex((q) => !splnena(k, q)); if (qi < 0) qi = 0; }
    ukazOtazku(id, qi, !ted ? 0 : 2);
  }
  /** Vykreslí otázku hned; pohyb plochy a příchod okna jsou jen v CSS. smer: 0 bez posunu, ±1 v kartě, ±2 na jinou kartu. */
  function ukazOtazku(id, qi, smer = 0, fokus = true) {
    const v = CL.aktivni, k = karta(id);
    if (!k) return;
    if (otazka) otazka.dopis();
    qi = Math.max(0, Math.min(qi, k.otazky.length - 1));
    const q = k.otazky[qi], posledni = qi === k.otazky.length - 1, ed = $('tb-editor');
    if (!ted) hlidejZpet();
    if (!ted || ted.k !== id) plnyPredtim = !chybi().length;
    ted = { k: id, q: qi };
    pole = '';
    if (id !== 'prace') naposledy = id;
    ed.textContent = '';
    const hl = h('div', { class: 'tb-hl' }, ed), na = h('span', { class: 'tb-kde' }, hl);
    h('b', { text: k.nazev }, na);
    h('span', { class: 'tb-tecky' }, na);
    const zp = CL.tlacitko(pohled().zpet, '', hl, 'tb-namapu'); zp.prepend(mrizka()); zp.addEventListener('click', () => zavri());
    otazka = Otazky.vykresli(v, q);
    const el = otazka.el;
    if (smer) el.classList.add(smer > 0 ? 'posun' : 'posunZ', Math.abs(smer) > 1 ? 'daleko' : 'blizko');
    ed.appendChild(el);
    if (id !== 'prace' && mimo(k, q)) mimoDesign(el, v, k, q);
    h('div', { class: 'tb-komentare' + (otazka.vicPoli || ['mereni', 'testy'].includes(q.typ) ? ' vic' : '') }, el);
    drive(el, v, q);
    if (posledni && id !== 'prace') rozmyslet(el, v, k);
    const dole = h('div', { class: 'tb-ovl' }, ed);
    const lev = h('span', { class: 'tb-vlevo' }, dole);
    const pred = qi ? [id, qi - 1] : pohled().zpetVsude ? vedle(-1) : null;
    if (pred) { const b = h('button', { type: 'button', class: 'tb-zpet', text: 'Zpět' }, lev); b.addEventListener('click', () => ukazOtazku(pred[0], pred[1], pred[0] === id ? -1 : -2)); }
    if (id !== 'prace' && Pruvodce.maPodrobnosti(v, k.id)) { const b = h('button', { type: 'button', class: 'tb-tiche', id: 'tb-podrobnosti' }, lev); b.addEventListener('click', () => Pruvodce.podrobnosti(v, k.id)); }
    if (id !== 'prace' && !otazka.vicPoli) { const b = CL.tlacitko('Komentovat', 'bublina', lev, 'tb-komentovat'); b.addEventListener('click', () => Komentare.novy(v, q.pole.includes(pole) ? pole : anchor(v, q))); }
    const dal = h('button', { type: 'button', class: 'tb-hlavni', id: 'tb-dal' }, dole);
    dal.addEventListener('click', () => potvrd(id, qi));
    popisDal(); tecky();
    $('tabule').classList.add('uvnitr');
    $('tb-pokracovat').inert = true;
    pohled().otevreno(true);
    pohled().ukaz(k, qi, smer);
    hlava();
    soused();
    stin(el);
    Komentare.vykresli(v);
    // na počítači se dá rovnou psát, na dotykové obrazovce by vyskočila klávesnice
    if (fokus) (otazka.jedinePole && mys.matches ? otazka.jedinePole : el.querySelector('.tb-ot')).focus({ preventScroll: true });
  }
  const mys = window.matchMedia('(hover: hover) and (pointer: fine)');
  const mrizka = () => { const s = CL.ikona(''); s.innerHTML = '<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'; return s; };
  /** Tečky otázek v kartě: hotová plná, rozepsaná napůl, s komentářem žlutá. */
  let teckyKlic = '';
  function tecky() {
    const v = CL.aktivni, k = karta(ted.k), t = document.querySelector('#tb-editor .tb-tecky');
    if (!t) return;
    const klic = JSON.stringify([ted, k.otazky.map((q) => [q.id, stav(q), pocetKomentaru(v, q)])]);
    if (klic === teckyKlic && t.childElementCount) return;
    teckyKlic = klic;
    const fokus = t.contains(document.activeElement) ? [...t.children].indexOf(document.activeElement) : -1;
    t.textContent = '';
    if (k.otazky.length < 2) return;
    k.otazky.forEach((x, i) => {
      const s = stav(x), n = pocetKomentaru(v, x);
      const b = h('button', { type: 'button', class: [i === ted.q ? 'ted' : '', s === 'hotova' ? 'je' : s === 'cast' ? 'napul' : '', n ? 'kom' : ''].join(' ').trim(), 'aria-label': `Otázka ${i + 1} z ${k.otazky.length}: ${Otazky.nadpis(v, x)}, ${{ hotova: 'hotová', cast: 'rozepsaná', prazdna: 'bez odpovědi' }[s]}${n ? `, ${CL.tvar(n, 'komentář', 'komentáře', 'komentářů')}` : ''}`, 'aria-current': i === ted.q ? 'true' : null }, t);
      b.addEventListener('click', () => ukazOtazku(k.id, i, i > ted.q ? 1 : -1));
    });
    if (fokus >= 0 && t.children[fokus]) t.children[fokus].focus();
  }
  /** Otázka, která k označenému designu nepatří: proč tu je a jak odpovědi smazat. */
  function mimoDesign(el, v, k, q) {
    const b = h('div', { class: 'tb-mimo' });
    h('p', { text: k.mimo ? 'Tato karta k označenému designu nepatří. Zůstala tu, protože je vyplněná.' : 'Tato otázka k označenému designu nepatří. Zůstala tu, protože je vyplněná.' }, b);
    const tl = h('button', { type: 'button', class: 'tb-druhe', text: 'Smazat odpovědi' }, b);
    tl.addEventListener('click', () => {
      const ids = (k.mimo ? k.otazky : [q]).flatMap((x) => x.pole).filter((id) => !CL.patri(v, id));
      const vrat = CL.najednou(v, () => { for (const id of ids) { const d = Otazky.prvek(v, id).druh; if (d === 'dag') CL.nastavDag(v, ''); else if (d === 'check' || d === 'bod') CL.nastavCheck(v, id, false); else CL.nastavText(v, id, ''); } });
      zavri();
      CL.zprava('Odpovědi jsou smazané.', false, { text: 'Vrátit zpět', fn: vrat });
    });
    el.querySelector('.tb-telo').before(b);
  }

  // ---------- co se změnilo: proti poslední verzi od druhé strany a proti uzavřenému plánu ----------
  const zmeneno = {};
  const zmenyListu = (v) => zmeneno[v] || new Map();
  function drive(el, v, q) {
    const z = zmenyListu(v), box = h('div', { class: 'tb-drive' });
    const radek = (id, t) => { const p = h('p', {}, box), jm = otazka.vicPoli ? Otazky.nazevPole(v, q, id) : ''; h('b', { text: jm ? `${jm}: ` : '' }, p); p.append(t); };
    for (const id of q.pole) if (z.has(id)) { const s = z.get(id), d = (Otazky.prvek(v, id) || {}).druh; radek(id, d === 'check' || d === 'bod' ? (s ? `dřív zaškrtnuto „${Otazky.prvek(v, id).t}“` : `dřív nezaškrtnuto „${Otazky.prvek(v, id).t}“`) : d === 'dag' ? 'graf se změnil' : s ? `dřív „${CL.zkrat(s, 200)}“` : 'dřív prázdné'); }
    if (window.Plan) for (const x of Plan.zmeny(v)) if (x.ids.some((id) => q.pole.includes(id))) radek(x.ids[0], `v uzavřeném plánu „${CL.zkrat(x.stare || 'nevyplněno', 200)}“`);
    if (box.childElementCount) el.appendChild(box);
  }

  // ---------- zpět na telefonu zavře otázku (kde to prohlížeč umí) ----------
  let hlidac = null;
  function hlidejZpet() {
    if (!window.CloseWatcher || !window.matchMedia('(pointer: coarse)').matches) return;
    try { hlidac = new CloseWatcher(); hlidac.onclose = () => { hlidac = null; if (ted) zavri(); }; } catch (_) { hlidac = null; }
  }
  /** Komentář k otázce patří k jejímu hlavnímu poli, u možností k celému řádku. */
  function anchor(v, q) { const id = q.hlavni || q.pole.find((x) => Otazky.vidi(v, x)), e = Otazky.prvek(v, id); return e.druh === 'check' ? `r-${e.b.prvky.find((x) => x.id).id}` : id; }
  function popisDal() {
    const b = $('tb-dal');
    if (!b || !ted) return;
    const k = karta(ted.k), q = k.otazky[ted.q], prazdna = stav(q) === 'prazdna', posledni = ted.q === k.otazky.length - 1;
    const graf = prazdna && !!otazka && otazka.rozepsano();              // obě jména jsou napsaná, zbývá z nich udělat graf
    b.classList.toggle('odlozit', prazdna && !graf && ted.k !== 'prace');
    b.textContent = '';
    const pb = $('tb-podrobnosti');
    if (pb) { const n = komentareVPodrobnostech(CL.aktivni, k); pb.textContent = 'Podrobnosti' + (n ? ` (${CL.tvar(n, 'komentář', 'komentáře', 'komentářů')})` : ''); }
    const rz = document.querySelector('#tb-editor .tb-rozmyslet'), po = document.querySelector('#tb-editor .tb-nastroje');
    if (rz) rz.hidden = prazdna;                                      // k prázdné odpovědi není co rozmýšlet
    if (po && q.typ === 'dag') po.hidden = !CL.stav[CL.aktivni].g;
    h('span', { text: ted.k === 'prace' ? 'Hotovo' : graf ? 'Nakreslit' : prazdna ? 'Doplním později' : posledni ? 'Hotovo' : 'Dál' }, b);
    b.appendChild(CL.ikona('sipkaVpravo'));
  }
  let klik = 0;
  function potvrd(id, qi) {
    const t = performance.now();
    if (t - klik < 350) return;                                       // rychlý dvojklik se počítá jednou
    klik = t;
    if (id === 'prace') { zavri(); return; }
    if (otazka.rozepsano() && otazka.dopis()) return;
    const k = karta(id), q = k.otazky[qi];
    odloz(q);
    if (prochazi) { dalsiChybejici(k, q); return; }
    if (qi < k.otazky.length - 1) { ukazOtazku(id, qi + 1, 1); return; }
    const i = K.findIndex((x) => x.id === id);
    nactiKarty();
    const d = dalsiKarta(i), bylo = plnyPredtim, dal = otevrene().find((x) => K.indexOf(x) > i && !x.mimo);
    // hotovým plánem se jen prochází: po kartách dál, sdílení až po poslední
    if (d) otevri(d.id); else if (bylo && dal && pohled().sPlanem) ukazOtazku(dal.id, 0, 2); else { zavri(); if (!chybi().length && !(bylo && dal)) sdilet(); }
  }
  /** „Projít, co chybí“: jedna nedokončená otázka po druhé v pořadí mapy, po poslední zpátky na mapu. */
  let prochazi = null;
  function projdiChybejici() { prochazi = new Set(); const c = chybi()[0]; if (c) { prochazi.add(c.q.id); ukazOtazku(c.k.id, c.k.otazky.indexOf(c.q)); } else sdilet(); }
  function dalsiChybejici(k, q) {
    nactiKarty();
    const vse = K.flatMap((x) => x.otazky.map((y) => y.id)), od = vse.indexOf(q.id), c = chybi().find((x) => vse.indexOf(x.q.id) > od && !prochazi.has(x.q.id));
    if (c) { prochazi.add(c.q.id); const kk = karta(c.k.id); ukazOtazku(c.k.id, kk.otazky.findIndex((x) => x.id === c.q.id), c.k.id === k.id ? 1 : 2); return; }
    const n = chybi().length;
    zavri();
    if (n) CL.zprava(`Prošli jsme všechno, co chybí. Zbývá ${CL.tvar(n, 'odpověď', 'odpovědi', 'odpovědí')}.`); else sdilet();
  }
  /** Jedna otázka k rozmyšlení na konci karty; ostatní body jsou v Podrobnostech. */
  function rozmyslet(el, v, k) {
    const b = k.bod.find((x) => Otazky.vidi(v, x));
    if (!b) return;
    const box = h('div', { class: 'tb-rozmyslet' }, el);
    h('span', { class: 'tb-rz', text: 'Než půjdete dál' }, box);
    const r = h('div', { class: 'tb-rzradek' }, box);
    Otazky.fajfka(r, v, b, 'maly');
    const f = h('button', { type: 'button', class: 'tb-tiche' }, r);
    const popis = () => { const ano = CL.stav[v].f.has(b); f.textContent = ano ? 'K probrání s vedoucími' : 'Probrat s vedoucími'; f.setAttribute('aria-pressed', String(ano)); };
    f.addEventListener('click', () => { CL.nastavProbrat(v, b, !CL.stav[v].f.has(b)); popis(); });
    popis();
  }
  /** Spodní okraj se ztlumí, když jde obsah posunout. */
  function stin(el) {
    const f = () => el.classList.toggle('vic', el.scrollHeight - el.clientHeight - el.scrollTop > 6);
    el.addEventListener('scroll', f); el.addEventListener('animationend', f); el.addEventListener('input', f); el.addEventListener('click', () => requestAnimationFrame(f));
    if (window.ResizeObserver) { const r = new ResizeObserver(f); r.observe(el); for (const x of el.children) r.observe(x); }
  }
  function zrusHlidac() { if (hlidac) { hlidac.onclose = null; hlidac.destroy(); hlidac = null; } }
  function zavri(fokus = true) {
    prochazi = null;
    zrusHlidac();
    if (!ted) return;
    otazka.dopis();
    const id = ted.k === 'prace' ? naposledy : ted.k;
    ted = null; otazka = null;
    $('tabule').classList.remove('uvnitr');
    $('tb-pokracovat').inert = false;
    $('tb-editor').textContent = '';
    pohled().otevreno(false);
    nactiKarty(); hlava();
    requestAnimationFrame(() => { if (!ted) pohled().celek(); });
    Komentare.vykresli(CL.aktivni);
    const e = $('tabule').querySelector(`.tb-karta[data-karta="${CSS.escape(id)}"]`);
    if (fokus) (e || $('tb-pokracovat')).focus({ preventScroll: true });
    if (e && pohled().sPlanem) srovnejPlan(e);
  }
  /** Sousední otázka v pořadí mapy (šipky po stranách a na klávesnici). */
  function vedle(d) {
    if (!ted || ted.k === 'prace') return null;
    const vse = otevrene().flatMap((k) => k.otazky.map((_, i) => [k.id, i])), i = vse.findIndex(([k, q]) => k === ted.k && q === ted.q);
    return vse[i + d] || null;
  }
  function krokuj(d) { samo = false; const n = vedle(d); if (n) ukazOtazku(n[0], n[1], n[0] === ted.k ? d : 2 * d); }
  function soused() { $('tb-vlevo').hidden = !vedle(-1); $('tb-vpravo').hidden = !vedle(1); }

  // ---------- komentáře ----------
  const patriOtazce = (q, a) => q.pole.includes(a.replace(/^r-/, ''));
  /** Kam se kreslí karta komentáře k prvku a: k otevřené otázce, nebo nikam (null = pod prvek v listu). */
  function mistoKomentare(v, a) {
    if (a === '*') return zapnuto() && v === CL.aktivni ? $('tb-cely-plan') : null;
    if (!zapnuto() || !ted || v !== CL.aktivni || Pruvodce.otevrenePodrobnosti) return null;
    const q = karta(ted.k).otazky[ted.q];
    return patriOtazce(q, a) ? document.querySelector('#tb-editor .tb-komentare') : null;
  }
  const oddilKomentare = (v, a) => { const x = a.replace(/^r-/, ''); return a.startsWith('o-') ? a.slice(2) : (Otazky.prvek(v, x) || { o: {} }).o.id; };
  function komentareKaret(v) { const m = new Map(); for (const c of CL.stav[v].k) if (!c.z) { const id = K.find((k) => k.otazky.some((q) => patriOtazce(q, c.a))) || K.find((k) => k.id === oddilKomentare(v, c.a)); if (id) m.set(id.id, (m.get(id.id) || 0) + 1); } return m; }
  const pocetKomentaru = (v, q) => CL.stav[v].k.filter((c) => !c.z && patriOtazce(q, c.a)).length;
  /** Komentáře k celému plánu mají vlastní okno: na mapě pro ně není otázka. */
  function celyPlan() {
    const v = CL.aktivni, box = h('div', { class: 'tb-komentare vic', id: 'tb-cely-plan' });
    Nastroje.otevri('Komentář k celému plánu', box, () => { box.removeAttribute('id'); Komentare.vykresli(CL.aktivni); });
    Komentare.vykresli(v);
  }
  /** Na co se chce autor/ka zeptat; vedoucí to najdou v hlavičce. */
  function dotazy() {
    const v = CL.aktivni, box = h('div', { class: 'tb tb-sdilet' });
    h('p', { class: 'tb-dotazy', text: CL.stav[v].t.uwawn }, box);
    for (const id of CL.stav[v].f) { const e = Otazky.prvek(v, id); if (e) h('p', { class: 'tb-dotazy', text: `K probrání: ${e.t}` }, box); }
    const t = h('div', { class: 'lista-akci' }, box); CL.tlacitko('Odpovědět komentářem', 'bublina', t, 'hlavni').addEventListener('click', () => { Nastroje.zavri(); Pruvodce.podrobnosti(v, 'vyklad', { vse: true }); Komentare.novy(v, 'uwawn'); });
    Nastroje.otevri('Na co se chce autor/ka zeptat', box);
  }
  const komentareVPodrobnostech = (v, k) => CL.stav[v].k.filter((c) => !c.z && oddilKomentare(v, c.a) === k.id && !K.some((x) => x.otazky.some((q) => patriOtazce(q, c.a)))).length;

  // ---------- hlavička, sdílení, nabídka ----------
  function hlava() {
    const v = CL.aktivni, n = (CL.stav[v].t.n8f9a || '').trim(), b = $('tb-nazev');
    b.textContent = n || 'Pojmenovat práci';
    b.classList.toggle('nic', !n);
    const s = CL.stavUlozeni, u = $('tb-ulozeno');
    const ut = { ceka: 'Ukládám…', chyba: 'Nedaří se ukládat, zkopírujte si odkaz', ukazka: 'Ukázka, změny se neukládají' }[s.typ] || (CL.jePrazdny(v) ? '' : `Uloženo ${CL.cas(s.kdy || CL.tedMin())}`);
    if (u.textContent !== ut) { u.setAttribute('role', s.typ === 'chyba' ? 'alert' : 'none'); u.textContent = ut; }      // běžné ukládání čtečka nehlásí, chybu ano
    u.classList.toggle('chyba', s.typ === 'chyba');
    const cely = CL.stav[v].k.filter((c) => !c.z && c.a === '*').length, dotaz = vedouci() && !CL.jeUkazka(v) && (CL.stav[v].t.uwawn || '').trim();
    $('tb-cely').hidden = !cely; $('tb-cely').textContent = cely > 1 ? `Komentáře k plánu (${cely})` : 'Komentář k plánu';
    $('tb-dotazy').hidden = !dotaz;
    $('tb-oznam').hidden = !(ted && oznameni() && !$('pruh').dataset.ukazka);      // pod otevřenou otázkou není oznámení vidět
    document.querySelectorAll('input[name=tb-verze]').forEach((r) => { r.checked = r.value === v; });
    const k = CL.stav[v].k.filter((c) => !c.z).length;
    $('tb-pocet-k').textContent = k ? String(k) : '';
    $('tb-zpet').disabled = !CL.lzeZpet(v);
    $('tb-znovu').hidden = !CL.lzeZnovu(v);
  }
  function sdilet() {
    const v = CL.aktivni, jaVedu = vedouci(), ch = chybi(), box = h('div', { class: 'tb tb-sdilet' });
    if (ch.length && !jaVedu) {
      const dt = h('details', { class: 'tb-chybidet' }, box);
      h('summary', { text: ch.length === 1 ? 'V plánu ještě chybí jedna odpověď, poslat ho můžete i tak' : `V plánu ještě chybí ${CL.tvar(ch.length, 'odpověď', 'odpovědi', 'odpovědí')}, poslat ho můžete i tak` }, dt);
      const ul = h('ul', { class: 'tb-chybi' }, dt);
      const polozka = ({ k, q }) => { const b = h('button', { type: 'button' }, h('li', {}, ul)); h('b', { text: k.nazev }, b); h('span', { text: Otazky.nadpis(v, q) }, b); b.addEventListener('click', () => { Nastroje.zavri(); ukazOtazku(k.id, k.otazky.indexOf(q)); }); };
      ch.forEach(polozka);
    }
    if (!jaVedu && !CL.jeUkazka(v)) {
      const pole = (id, t, r) => { const d = h('div', { class: 'tb-cast' }, box); h('label', { class: 'tb-popisek', for: `tb-s-${id}`, text: t }, d); const e = h(r ? 'textarea' : 'input', { id: `tb-s-${id}`, rows: r || null, type: r ? null : 'text', autocomplete: 'off' }, d); e.value = CL.stav[v].t[id] || ''; e.addEventListener('input', () => CL.nastavText(v, id, e.value)); };
      const f = [...CL.stav[v].f].map((id) => [id, Otazky.prvek(v, id)]).filter(([, e]) => e);
      if (f.length) {
        const d = h('div', { class: 'tb-cast' }, box); h('div', { class: 'tb-popisek', text: 'Máte označené k probrání' }, d);
        for (const [id, e] of f) { const r = h('div', { class: 'tb-kprobrani' }, d); h('span', { text: e.t }, r); const b = h('button', { type: 'button', class: 'tb-krizek', 'aria-label': `Už neprobírat: ${e.t}`, text: '×' }, r); b.addEventListener('click', () => { CL.nastavProbrat(v, id, false); r.remove(); }); }
      }
      pole('uwawn', 'Na co se chcete vedoucích zeptat', 3);
      if (!(CL.stav[v].t.n8f9a || '').trim()) pole('n8f9a', 'Pracovní název');
      if (!(CL.stav[v].t.h48ld || '').trim()) pole('h48ld', 'Vaše jméno');
    }
    const t = h('div', { class: 'lista-akci' }, box), tl = (text, ikona, fn, trida) => CL.tlacitko(text, ikona, t, trida).addEventListener('click', fn);
    tl('Zkopírovat odkaz', 'odkaz', () => { Nastroje.zavri(); $('odkaz').click(); }, 'hlavni');
    tl(jaVedu ? 'Zkopírovat zprávu pro autora/autorku' : 'Zkopírovat zprávu pro vedoucí', 'kopirovat', () => { Nastroje.zavri(); $('zprava-vedouci').click(); });
    tl('Stáhnout pro Word', 'stahnout', () => $('stahnout-word').click());
    tl('Vytisknout nebo uložit PDF', 'tisk', () => { Nastroje.zavri(); Tisk.nahled(true); });
    Nastroje.otevri('Sdílet plán', box);
  }
  function vsechnyNastroje() {
    const v = CL.aktivni, box = h('div', { class: 'tb tb-seznam' });
    for (const [id, nazev] of [['nastroje', 'Nástroje'], ['vystupy', 'Výstupy']]) {
      const s = Nastroje.seznam(v).filter((n) => (n.skupina || 'nastroje') === id);
      if (!s.length) continue;
      h('h3', { text: nazev }, box);
      const m = h('div', { class: 'tb-mrizka' }, box);
      for (const n of s) CL.tlacitko(n.vNabidce || n.text, n.ikona, m, 'nastroj').addEventListener('click', () => { Nastroje.zavri(); n.akce(v); });
    }
    Nastroje.otevri('Všechny nástroje', box);
  }
  /** Listy a soubory: stejné akce jako nabídka v klasickém režimu. */
  function soubory() {
    const box = h('div', { class: 'tb tb-seznam' });
    let m = null;
    for (const e of document.querySelectorAll('#nabidka-soubor .nabidka-obsah > *')) {
      if (e.tagName === 'H2') { h('h3', { text: e.textContent }, box); m = h('div', { class: 'tb-mrizka' }, box); } else if (e.tagName === 'BUTTON' && !e.hidden) { const b = h('button', { type: 'button', text: e.textContent, class: e.classList.contains('maze') ? 'maze' : null }, m); b.addEventListener('click', () => { Nastroje.zavri(); e.click(); }); }
    }
    Nastroje.otevri('Listy a soubory', box);
  }

  // ---------- skoky odjinud (kontrola, hledání, komentáře, krok zpět) ----------
  /** Otevře otázku, ke které prvek patří. Vrátí false, když na mapě žádnou nemá. */
  function ukaz(v, id, fokus = true) {
    if (id === '*') { celyPlan(); return true; }
    const holy = id.replace(/^r-/, '');
    samo = false;
    nactiKarty();
    if (PRACE.otazky[0].pole.includes(holy)) { ukazOtazku('prace', 0, 0, false); zaostri(holy, fokus); return true; }
    const skupina = id.startsWith('r-') ? id : '';
    for (const k of K) for (let i = 0; i < k.otazky.length; i++) if (k.otazky[i].pole.includes(holy) && !(k.otazky[i].skryt || []).includes(holy)) {
      if (!(ted && ted.k === k.id && ted.q === i)) ukazOtazku(k.id, i, 0, false);
      zaostri(holy, fokus, skupina);
      return true;
    }
    return false;
  }
  function zaostri(id, fokus, skupina = '') {
    const ed = $('tb-editor'), e = ed.querySelector(`[data-id="${CSS.escape(id)}"]`), cil = skupina ? ed.querySelector(`[data-kotva="${CSS.escape(skupina)}"]`) : e ? e.closest('.tb-karticka, .tb-pilulka, .tb-bod, .tb-cast, .tb-dv, .tb-radek') || e : null;
    if (cil) { cil.scrollIntoView({ block: 'nearest' }); cil.classList.remove('tb-svit'); requestAnimationFrame(() => cil.classList.add('tb-svit')); setTimeout(() => cil.classList.remove('tb-svit'), 2400); }
    if (fokus) (e || ed.querySelector('.tb-ot')).focus({ preventScroll: true });
  }

  // ---------- překreslení ----------
  function nactiKarty() { K = vsechnyKarty(CL.aktivni); kresli(); }
  let ceka2 = 0, idListu = null;
  function obnov() {
    if (!zapnuto() || ceka2) return;
    ceka2 = requestAnimationFrame(() => {
      ceka2 = 0;
      if (!zapnuto()) return;
      if (idListu === '') prevezmiOdlozene();
      idListu = CL.stav[CL.aktivni].i || '';
      if (ted) {
        const id = ted.k, q = karta(id) && karta(id).otazky[ted.q];
        if (id !== 'prace') K = vsechnyKarty(CL.aktivni);
        const k = karta(id), i = k ? k.otazky.findIndex((x) => q && x.id === q.id) : -1;
        if (i < 0) { zavri(); return; }                               // otázka k designu už nepatří
        ted.q = i;
        if (otazka) otazka.obnov();
        // s odpovědí mohla v kartě přibýt nebo ubýt otázka: body k rozmyšlení patří jen k poslední
        const el = document.querySelector('#tb-editor .tb-otazka'), rz = el && el.querySelector('.tb-rozmyslet'), posledni = i === k.otazky.length - 1;
        if (el && id !== 'prace' && !!rz !== posledni) { if (rz) rz.remove(); else rozmyslet(el, CL.aktivni, k); }
        popisDal(); tecky(); soused(); kresli();
      } else nactiKarty();
      hlava();
    });
  }
  /** Nový list, jiný druh výzkumu nebo jiný pohled: na začátek. Mapa začíná celá, Cesta a Etapy rovnou otázkou; komu přišlo oznámení
      nebo cizí plán, ten uvidí nejdřív celý plán. */
  function znovu(kde = null, nechat = false) {
    if (!zapnuto()) return;
    zrusHlidac();
    idListu = CL.stav[CL.aktivni].i || '';
    if (ted) { ted = null; otazka = null; $('tabule').classList.remove('uvnitr'); $('tb-pokracovat').inert = false; $('tb-editor').textContent = ''; }
    naposledy = ''; prochazi = null; teckyKlic = '';
    if (!idListu && !nechat) vPameti.delete(CL.aktivni);
    zapojPohled();
    pohled().otevreno(false);
    nactiKarty(); hlava();
    pohled().celek(true);
    if (!pohled().zacniOtazkou) return;
    const k = (kde && karta(kde.k)) || (!vedouci() && !CL.jeUkazka(CL.aktivni) && !oznameni() ? dalsiKarta() : null);
    if (k) { ukazOtazku(k.id, kde ? kde.q : Math.max(0, k.otazky.findIndex(ceka)), 0, false); samo = !kde; }
  }
  const oznameni = () => [...$('tb-oznameni').children].some((e) => !e.hidden && e.childElementCount);
  let plnyPredtim = false;                                                       // plán byl celý už při otevření karty
  let samo = false;                                                              // otázku otevřela stránka sama a nikdo se jí zatím nedotkl
  let zapojeny = null;
  function zapojPohled() {
    const p = pohled();
    if (zapojeny === p) return;
    if (zapojeny && zapojeny.odpoj) zapojeny.odpoj();
    $('tb-plocha').textContent = ''; $('tb-plocha').removeAttribute('style'); $('tb-plocha').inert = false; $('tb-editor').removeAttribute('style'); $('tb-rada').textContent = '';
    const plan = $('tb-plan'); plan.hidden = !p.sPlanem; plan.inert = false;
    if (p.sPlanem) plan.prepend($('tb-oznameni')); else $('tb-plocha').before($('tb-oznameni'));      // v celém plánu se oznámení posouvá s kartami
    zapojeny = p;
    p.zapoj($('tb-plocha'));
  }
  /** Přepnutí vzhledu nechá otevřenou otázku; Mapa se ukáže celá, Cesta a Etapy vždycky s otázkou. */
  function zmenPohled() {
    if (otazka) otazka.dopis();
    const k = ted ? null : dalsiKarta() || K[0];
    znovu(k ? { k: k.id, q: Math.max(0, k.otazky.findIndex(ceka)) } : { ...ted }, true);
  }
  /** Odchod do klasického režimu; vrátí otázku, která byla otevřená, aby se k ní šlo vrátit. */
  function odejdi() { if (otazka) otazka.dopis(); zrusHlidac(); return ted ? { ...ted } : null; }
  const zacatek = () => (ted ? $('tb-editor').querySelector('.tb-ot') : $('tb-pokracovat')).focus({ preventScroll: true });

  CL.modul({
    init() {
      const p = (id, fn) => $(id).addEventListener('click', fn);
      p('tb-nazev', () => ukazOtazku('prace', 0));
      p('tb-sdilet', sdilet);
      p('tb-pokracovat', () => { const d = dalsiKarta(); if (d) otevri(d.id); else projdiChybejici(); });
      p('tb-oznam', () => zavri()); p('tb-cely', celyPlan); p('tb-dotazy', dotazy); p('tb-znovu', () => CL.krok(1));
      $('tb-editor').addEventListener('focusin', (e) => { if (e.target.dataset.id) pole = e.target.dataset.id; });
      $('tb-vlevo').appendChild(CL.ikona('sipkaVlevo')); $('tb-vpravo').appendChild(CL.ikona('sipkaVpravo'));
      p('tb-vlevo', () => krokuj(-1)); p('tb-vpravo', () => krokuj(1));
      p('tb-kontrola', () => Kontrola.spust()); p('tb-komentare-seznam', () => Komentare.otevri()); p('tb-vse', vsechnyNastroje); p('tb-soubory', soubory);
      p('tb-ukazka', () => window.open(`?ukazka=${CL.aktivni}`, '_blank', 'noopener')); p('tb-zpet', () => CL.krok(-1)); p('tb-klasicky', () => Pruvodce.nastav(false)); p('tb-ostrance', () => Uvod.oStrance());
      document.querySelectorAll('input[name=tb-verze]').forEach((r) => {
        r.addEventListener('change', () => CL.prepniVerzi(r.value));
        r.addEventListener('click', (e) => { if (e.detail > 0) setTimeout(() => { $('tb-vice').open = false; zacatek(); }, 0); });      // šipkami jde vybírat dál
      });
      document.addEventListener('keydown', (e) => {
        if (!zapnuto() || !ted || e.defaultPrevented || document.querySelector('dialog[open]') || Pruvodce.otevrenePodrobnosti || document.documentElement.classList.contains('nahled')) return;
        if (e.key === 'Escape' && !$('tb-vice').open && !e.target.closest('.komentar-pis')) { e.preventDefault(); zavri(); return; }
        if (e.target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'ArrowRight') krokuj(1); else if (e.key === 'ArrowLeft') krokuj(-1);
      });
      for (const u of ['pointerdown', 'keydown', 'click']) document.addEventListener(u, () => { samo = false; }, true);
      $('tb-editor').addEventListener('input', () => { if (ted) popisDal(); });
      // když oznámení přijde hned po otevření stránky, ukáže se místo první otázky
      new ResizeObserver(() => { if (!zapnuto()) return; if ($('tb-oznameni').offsetHeight && ted && samo) zavri(false); else hlava(); }).observe($('tb-oznameni'));
      let sirka = innerWidth;
      // jenVyska: na telefonu ji mění i klávesnice, pohled si řekne, jestli mu na výšce záleží
      const srovnej = (jenVyska) => { if (pohled().sPlanem) rozlozPlan(); pohled().velikost(ted && ted.k, jenVyska); };
      addEventListener('resize', () => { if (!zapnuto() || document.documentElement.classList.contains('nahled')) return; const jenVyska = innerWidth === sirka; sirka = innerWidth; srovnej(jenVyska); });
      CL.on('nahled', (ano) => { if (!ano && zapnuto()) srovnej(false); });
      CL.on('zmena', (v, typ) => { if (v === CL.aktivni) obnov(); });
      CL.on('zmeny', (v, m) => { zmeneno[v] = m && m.size ? new Map(m) : null; if (v === CL.aktivni && zapnuto()) { if (ted) ukazOtazku(ted.k, ted.q, 0, false); obnov(); } });
      CL.on('tb-rozbor', (v) => { if (v === CL.aktivni) obnov(); });
      // krok zpět nechá otázku otevřenou, jiný list vrátí na mapu
      CL.on('nacteno', (v) => { if (v === CL.aktivni) { if (idListu === (CL.stav[v].i || '')) obnov(); else znovu(); } });
      CL.on('ulozeni', () => { if (zapnuto()) hlava(); });
      CL.on('kroky', () => { if (zapnuto()) hlava(); });
      CL.on('identita', obnov);
    },
  });

  return { znovu, obnov, otevri, celyPlan, nazevKarty: (id) => (K.find((k) => k.id === id) || {}).nazev || '', ukaz, zavri, mistoKomentare, sdilet, zmenPohled, odejdi, zacatek, get naposledy() { return naposledy; }, stavKarty, komentareKaret: () => komentareKaret(CL.aktivni), hotova, kartaEl, kresliPlan, sFokusem, faze, zamek, dalsiZ, celek: () => pohled().celek(true), get ted() { return ted; }, maKartu: (id) => K.some((k) => k.id === id), karty: () => K, zamcena };
})();
