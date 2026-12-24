/* Dva režimy stránky. Po otázkách (tabule.js): karty a jedna otázka po druhé, zbytek oddílu se otevře jako Podrobnosti; vypadat může
   jako Mapa, Cesta, nebo Etapy (pohled_*.js, <html data-pohled>). V kódu se tenhle režim jmenuje mapa. Klasický režim:
   celý list najednou s rejstříkem vlevo. V obou je týž formulář a týž stav; v mapě je formulář schovaný a Podrobnosti ukážou
   jeden jeho oddíl jako list vysunutý přes mapu. Režim se volí v úvodním okně, v nabídce Více a v rejstříku. */
'use strict';
window.Pruvodce = (function () {
  const { h } = CL;
  const $ = (id) => document.getElementById(id);
  const koren = document.documentElement;
  let zapnuto = null;                 // null = zatím nerozhodnuto (rozhodne se po načtení listu); true = mapa
  let zaver = null, otevreny = '', odkud = null;
  let kdeBylo = null;                 // { i id listu, ted } otázka otevřená před přepnutím do klasického režimu
  let zAdresy = false;                // vzhled přišel v adrese: ukázat ho, i když tu dřív byl klasický režim

  /** Oddíly listu a harmonogram: { id, el }. */
  function kroky(v = CL.aktivni) {
    const k = Formular.seznamOddilu(v).map((x) => ({ id: x.id, nazev: x.nazev, el: x.el }));
    const g = document.querySelector(`#formular .harmonogram-cast[data-verze="${v}"]`);
    if (g) k.push({ id: '*harmonogram', nazev: 'Harmonogram', el: g });
    return k;
  }

  function vykresli() {
    const v = CL.aktivni;
    koren.dataset.rezim = zapnuto ? 'mapa' : 'klasicky';
    koren.dataset.pruvodce = zapnuto ? '1' : '0';
    $('tabule').hidden = !zapnuto;
    const r = document.querySelector(`input[name=rezim][value=${zapnuto ? 'mapa' : 'klasicky'}]`);
    if (r) r.checked = true;
    popisPohled();
    // oznámení (výběr verze, ukázka, list z odkazu) jsou v obou režimech na očích
    const kam = zapnuto ? $('tb-oznameni') : document.querySelector('.stred');
    if ($('pruh').parentElement !== kam) kam.prepend($('pruh'), $('prevod'));
    zaver.remove();
    document.querySelector(`#formular .verze[data-verze="${v}"]`).appendChild(zaver);
    zaver.hidden = zapnuto;
    if (!zapnuto) vykresliZaver(v);
    oddilVidet(v);
  }
  /** V mapě je vidět jen otevřený oddíl, v klasickém režimu všechny. */
  function oddilVidet(v) {
    document.querySelectorAll('#formular .pruvodce-skryto').forEach((el) => el.classList.remove('pruvodce-skryto'));
    if (zapnuto) kroky(v).forEach((k) => { if (k.id !== otevreny) k.el.classList.add('pruvodce-skryto'); });
  }

  /** Závěr listu v klasickém režimu: kontrola, odkaz, tisk. */
  function vykresliZaver(v) {
    const vedouci = (CL.mojeIdentita() || {}).r === 'v';
    zaver.innerHTML = '';
    h('h2', { text: 'Co dál' }, zaver);
    h('p', { text: vedouci && !CL.jeUkazka(v) ? 'List i komentáře se ukládají do tohoto prohlížeče. Autor/ka listu komentáře uvidí, až zkopírujete odkaz a pošlete ho.' :
      (CL.jeUkazka(v) ? 'Prohlížíte ukázku, změny se neukládají. ' : 'List se ukládá do tohoto prohlížeče. ') + 'Pro sebe i pro vedoucí si zkopírujte odkaz, který celý list obsahuje. ' +
      'Starší odkaz se nemění, takže po další práci zkopírujte nový. ' +
      (v === 'p' ? 'K listu se vraťte, až začnete hledat a vybírat zdroje.' : 'K listu se vraťte, až začnete sbírat data.') }, zaver);
    const t = h('div', { class: 'dialog-tlacitka' }, zaver);
    const tl = (text, ikona, fn, trida) => CL.tlacitko(text, ikona, t, trida).addEventListener('click', fn);
    tl('Zkopírovat odkaz', 'odkaz', () => $('odkaz').click(), 'hlavni');
    tl(`Zkopírovat zprávu pro ${vedouci ? 'autora/autorku listu' : 'vedoucí'}`, 'kopirovat', () => $('zprava-vedouci').click());
    tl('Zkontrolovat list', 'kontrola', () => Kontrola.spust());
    tl('Vytisknout nebo uložit PDF', 'tisk', () => Tisk.nahled(true));
  }

  // ---------- Podrobnosti: zbytek jednoho oddílu nad mapou ----------
  /** Id prvků, které mají na mapě svou otázku. DAG v Podrobnostech zůstává: je u něj rozbor a editor. */
  const naMape = (v) => new Set(Tabule.karty().flatMap((k) => k.otazky.flatMap((q) => q.pole)).filter((id) => (Otazky.prvek(v, id) || {}).druh !== 'dag'));
  /** Je v oddílu něco, na co se karta neptá? */
  function maPodrobnosti(v, oddil) {
    const m = naMape(v), o = CL.D.listy[v].oddily.find((x) => x.id === oddil), k = Tabule.karty().find((x) => x.id === oddil);
    if (!o) return false;
    const bod = k && k.bod.find((x) => Otazky.vidi(v, x));                 // ten je vidět přímo na kartě
    return oddil === 'dag' || [...CL.prvky[v].keys()].some((id) => { const e = Otazky.prvek(v, id); return e && e.o === o && id !== bod && !m.has(id) && Otazky.vidi(v, id); });
  }
  function skryjZMapy(v, el, ano) {
    document.querySelectorAll('#formular .tb-skryto').forEach((x) => x.classList.remove('tb-skryto'));
    if (!ano) return;
    for (const id of naMape(v)) {
      const k = Formular.kotva(v, id);
      if (k && el.contains(k)) (k.closest('.mereni') || k.closest('.pole-blok') || k).classList.add('tb-skryto');
    }
    // řádek, ze kterého nic nezbylo
    el.querySelectorAll('.radek').forEach((r) => { if (![...r.querySelectorAll('.volba, .vstup')].some((x) => !x.hidden && !x.classList.contains('tb-skryto'))) r.classList.add('tb-skryto'); });
  }
  /** vse: ukázat i pole, která mají svou otázku na mapě (odpověď na komentář, hledání). */
  function podrobnosti(v, oddil, { vse = false } = {}) {
    const k = kroky(v).find((x) => x.id === oddil);
    if (!k) return;
    if (!otevreny) odkud = document.activeElement;
    otevreny = oddil;
    oddilVidet(v);
    skryjZMapy(v, k.el, !vse);
    $('tb-list-nazev').textContent = `Podrobnosti: ${Tabule.nazevKarty(oddil) || k.nazev}`;
    koren.classList.add('tb-list');
    koren.classList.toggle('tb-vse', vse);
    $('tabule').inert = true;
    CL.emit('rezim');
    const o = document.querySelector('.obsah');
    o.scrollTop = 0;
    $('tb-list-nazev').focus({ preventScroll: true });
  }
  function zavriPodrobnosti() {
    if (!otevreny) return;
    otevreny = '';
    koren.classList.remove('tb-list');
    $('tabule').inert = false;
    skryjZMapy(CL.aktivni, null, false);
    oddilVidet(CL.aktivni);
    Tabule.obnov();
    CL.emit('rezim');
    if (odkud && odkud.isConnected && odkud.offsetParent) odkud.focus({ preventScroll: true }); else { const e = document.querySelector('#tb-editor .tb-ot'); if (e) e.focus({ preventScroll: true }); }
    odkud = null;
  }

  /** Skok na prvek: v mapě na jeho otázku. Vrátí false, když tam žádnou nemá, nebo když jsou otevřené Podrobnosti s tímto prvkem. */
  function ukazNaMape(v, id, fokus) {
    if (!zapnuto) return false;
    const e = Otazky.prvek(v, id.replace(/^r-/, ''));
    if (!e || e.druh === 'bod' && !naMape(v).has(id)) return false;
    if (otevreny === e.o.id && !(Formular.kotva(v, id) || document.body).closest('.tb-skryto')) return false;
    if (!Tabule.ukaz(v, id, fokus)) return false;
    if (otevreny) zavriPodrobnosti();
    return true;
  }
  /** Oddíl s prvkem el bude vidět (kontrola, komentáře, hledání); v mapě se otevřou Podrobnosti. */
  function naOddil(id, el) {
    if (!zapnuto) return;
    const skryty = !!el && !!el.closest('.tb-skryto');
    if (otevreny !== id || skryty) podrobnosti(CL.aktivni, id, { vse: skryty || (!!el && naMape(CL.aktivni).has(el.dataset.kotva)) });
  }
  function jdi(id) {
    if (id === '*harmonogram') { const n = Nastroje.podle(CL.aktivni, 'Harmonogram'); if (n) n.akce(CL.aktivni); return; }
    if (otevreny) zavriPodrobnosti();
    if (Tabule.maKartu(id)) Tabule.otevri(id); else podrobnosti(CL.aktivni, id, { vse: true });
  }

  // ---------- vzhled: Mapa, Cesta, Etapy ----------
  const znamy = (id) => !!id && Object.prototype.hasOwnProperty.call(window.Pohledy, id);
  function popisPohled() {
    const p = koren.dataset.pohled;
    $('rezim-pohled').textContent = window.Pohledy[p].nazev;
    document.querySelectorAll('input[name=tb-pohled]').forEach((x) => { x.checked = x.value === p; });
    document.querySelector('meta[name=theme-color]').content = zapnuto === false ? '#243F86' : { mapa: '#e4e9f7', cesta: '#ffd9b3', etapy: '#1c1a17' }[p];
  }
  /** uloz: false = jen náhled za úvodním oknem. */
  function nastavPohled(id, { uloz = true } = {}) {
    if (!znamy(id)) return;
    if (uloz) { CL.lsSet('pohled', id); uklidAdresu(); }
    if (koren.dataset.pohled === id) return;
    if (otevreny) zavriPodrobnosti();
    koren.dataset.pohled = id;
    popisPohled();
    if (zapnuto) Tabule.zmenPohled();
  }
  /** Vzhled z adresy zmizí, jakmile je kam ho uložit: po obnovení stránky pak platí naposledy vybraný. */
  function uklidAdresu() {
    const p = new URLSearchParams(location.search);
    if (!p.has('vzhled') || !CL.potvrzeno()) return;
    p.delete('vzhled'); const q = p.toString(); history.replaceState(history.state, '', location.pathname + (q ? `?${q}` : '') + location.hash);
  }
  /** Vzhled z adresy (?vzhled=cesta) má přednost před tím z minula. */
  function prvniPohled() {
    const z = new URLSearchParams(location.search).get('vzhled');
    if (znamy(z)) { zAdresy = true; CL.lsSet('pohled', z); }
    uklidAdresu();
    const id = [z, CL.lsGet('pohled')].find(znamy) || 'mapa';
    koren.dataset.pohled = id;
  }

  function nastav(ano) {
    if (otevreny) zavriPodrobnosti();
    const i = CL.stav[CL.aktivni].i || CL.aktivni, zpatky = ano && !zapnuto && kdeBylo && kdeBylo.i === i ? kdeBylo.ted : null;
    if (!ano && zapnuto) kdeBylo = { i, ted: Tabule.odejdi() };
    uklidAdresu();
    zapnuto = ano;
    CL.lsSet('rezim', ano ? 'mapa' : 'klasicky');
    vykresli();
    CL.emit('rezim');
    window.scrollTo({ top: 0 });
    if (ano) { Tabule.znovu(zpatky, !!zpatky); Tabule.zacatek(); } else document.getElementById('formular').focus({ preventScroll: true });
  }
  /** Bez uložené volby: vedoucí vidí vyplněný list celý, ostatní po otázkách. Kdo měl ve verzi 2 vypnutého průvodce, má dál klasický režim. */
  const vychozi = () => { const r = CL.lsGet('rezim'); return zAdresy ? true : r ? r === 'mapa' : CL.lsGet('pruvodce') === '0' ? false : (CL.mojeIdentita() || {}).r !== 'v' || CL.jePrazdny(CL.aktivni); };

  CL.modul({
    init() {
      const form = $('formular');
      zaver = h('section', { class: 'cast zaver', 'aria-label': 'Co dál', hidden: true });
      form.appendChild(zaver);
      document.querySelectorAll('input[name=rezim]').forEach((r) => r.addEventListener('change', () => nastav(r.value === 'mapa')));
      prvniPohled();
      for (const [id, p] of Object.entries(window.Pohledy)) {
        const l = h('label', {}, $('tb-vzhled')), r = h('input', { type: 'radio', name: 'tb-pohled', value: id }, l);
        h('span', { text: p.nazev }, l);
        r.addEventListener('change', () => nastavPohled(id));
        r.addEventListener('click', (e) => { if (e.detail > 0) setTimeout(() => { $('tb-vice').open = false; Tabule.zacatek(); }, 0); });      // šipkami jde vybírat dál
      }
      popisPohled();
      $('tb-list-zavrit').addEventListener('click', zavriPodrobnosti);
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && otevreny && !e.defaultPrevented && !document.querySelector('dialog[open]') && !e.target.closest('.komentar-pis')) { e.preventDefault(); e.stopImmediatePropagation(); zavriPodrobnosti(); } }, true);
      $('tb-zaclona').addEventListener('click', zavriPodrobnosti);
      CL.on('verze', () => {
        if (zapnuto === null) zapnuto = vychozi();
        if (otevreny) zavriPodrobnosti();
        vykresli();
        Tabule.znovu();
      });
      CL.on('identita', () => { if (!zapnuto) vykresliZaver(CL.aktivni); });
      CL.on('nacteno', (v) => { if (zapnuto !== null && v === CL.aktivni) vykresli(); });
      CL.on('oddily', (v, zmenilo) => { if (zmenilo && zapnuto !== null && v === CL.aktivni) oddilVidet(v); });
    },
  });

  /** Fokus po oznámení: na otázku, na hlavní tlačítko plánu, nebo na list. */
  const zaostriObsah = () => { if (zapnuto) Tabule.zacatek(); else $('formular').focus({ preventScroll: true }); };
  return { zaostriObsah, get zAdresy() { return zAdresy; }, nastav, nastavPohled, naOddil, jdi, ukazNaMape, podrobnosti, zavriPodrobnosti, maPodrobnosti, get zapnuto() { return !!zapnuto; }, get otevrenePodrobnosti() { return otevreny; } };
})();
