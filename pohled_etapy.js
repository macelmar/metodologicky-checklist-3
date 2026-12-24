/* Pohled Etapy: fáze plánu jako barevné pásy vedle sebe. Otevřený je jeden, v něm vlevo seznam karet a vpravo okno s otázkou; ostatní
   jsou složené na hřbet s číslem a názvem. Na telefonu jsou hřbety v řadě nahoře a seznam karet pod nimi. Barvy fází jsou
   v pohled_etapy.css podle data-faze. Co pohled umí a kdy se co volá, je popsané ve VYVOJ.md (Pohledy). */
'use strict';
(window.Pohledy = window.Pohledy || {}).etapy = (function () {
  const { h } = CL;
  const $ = (id) => document.getElementById(id);
  const klid = window.matchMedia('(prefers-reduced-motion: reduce)');
  let panely = null, faze = [], klic = '';                   // obal pásů, fáze s kartami, z čeho jsou pásy postavené
  let pasy = new Map(), otevrena = -1;                       // číslo fáze → prvky pásu; otevřená fáze

  /** Pásy se postaví znovu, jen když přibude nebo zmizí fáze; jinak by se jejich pohyb přerušil. */
  function postav() {
    klic = faze.map((f) => `${f.i}${f.nazev}`).join('|');
    panely.textContent = ''; pasy = new Map();
    faze.forEach((f, n) => {
      const el = h('section', { class: 'et-pas', 'data-faze': f.i, 'aria-label': f.nazev }, panely);
      const hrbet = h('button', { type: 'button', class: 'et-hrbet' }, el);
      h('span', { class: 'et-cislo', 'aria-hidden': 'true', text: String(n + 1) }, hrbet);
      h('span', { class: 'et-nazev', text: f.nazev }, hrbet);
      const znak = h('span', { class: 'et-znak', 'aria-hidden': 'true' }, hrbet), popis = h('span', { class: 'sr' }, hrbet), tecka = h('span', { class: 'tb-tecka', 'aria-hidden': 'true' }, hrbet);
      hrbet.addEventListener('click', () => { const x = faze.find((y) => y.i === f.i); Tabule.otevri((Tabule.dalsiZ(x.karty) || x.karty[0]).id); });
      const vnitrek = h('div', { class: 'et-vnitrek' }, el);
      h('h2', { text: f.nazev }, vnitrek);
      const seznam = h('nav', { class: 'et-seznam', 'aria-label': f.nazev }, vnitrek);
      seznam.addEventListener('focusin', (e) => { const a = e.target.getBoundingClientRect(), b = seznam.getBoundingClientRect(); if (a.left < b.left + 24) seznam.scrollLeft += a.left - b.left - 24; else if (a.right > b.right - 24) seznam.scrollLeft += a.right - b.right + 24; });
      pasy.set(f.i, { el, hrbet, znak, popis, tecka, vnitrek, seznam });
    });
    rozmery();
  }
  /** Kde je bílá plocha s otázkou: vpravo od seznamu karet otevřeného pásu. */
  function rozmery() {
    const n = faze.findIndex((f) => f.i === otevrena), t = $('tabule').style;
    t.setProperty('--et-pred', Math.max(0, n)); t.setProperty('--et-za', n < 0 ? 0 : faze.length - 1 - n);
  }
  function kresliSeznam(f) {
    const p = pasy.get(f.i), kom = Tabule.komentareKaret(), t = Tabule.ted;
    Tabule.sFokusem(p.seznam, () => {
      p.seznam.textContent = '';
      for (const k of f.karty) {
        const x = Tabule.stavKarty(k, kom), je = !!t && t.k === k.id;
        const b = h('button', { type: 'button', 'data-karta': k.id, class: [je ? 'ted' : '', x.hot ? 'hot' : x.zac ? 'zac' : '', x.zam ? 'zam' : ''].filter(Boolean).join(' '), 'aria-current': je ? 'step' : null }, p.seznam);
        const kolo = h('span', { class: 'et-kolo', 'aria-hidden': 'true' }, b);
        if (x.hot) kolo.appendChild(Otazky.fajfkaObr()); else if (x.zam) kolo.appendChild(Tabule.zamek());
        b.append(k.nazev);
        if (x.kom || x.zmena) h('span', { class: 'tb-tecka' + (x.kom ? ' kom' : ''), 'aria-hidden': 'true', text: x.kom ? String(x.kom) : '' }, b);
        h('span', { class: 'sr', text: x.popis + (x.kom ? `, ${CL.tvar(x.kom, 'komentář', 'komentáře', 'komentářů')}` : '') + (x.zmena ? ', změněno' : '') }, b);
        b.addEventListener('click', () => Tabule.otevri(k.id));
      }
    });
  }
  function kresli() {
    faze = Tabule.faze();
    if (otevrena >= 0 && !faze.some((f) => f.i === otevrena)) otevrena = -1;      // karty jiného designu zmizely i s pásem
    if (faze.map((f) => `${f.i}${f.nazev}`).join('|') !== klic) postav();
    const kom = Tabule.komentareKaret();
    for (const f of faze) {
      const p = pasy.get(f.i), stavy = f.karty.map((k) => Tabule.stavKarty(k, kom)), komu = stavy.reduce((a, x) => a + x.kom, 0), zmena = stavy.some((x) => x.zmena), zam = stavy.every((x) => x.zam), hot = stavy.every((x) => x.hot), je = f.i === otevrena;
      p.el.classList.toggle('zamceny', zam); p.el.classList.toggle('otevreny', je);
      p.znak.textContent = ''; if (hot) p.znak.appendChild(Otazky.fajfkaObr()); else if (zam) p.znak.appendChild(Tabule.zamek());
      p.popis.textContent = (zam ? ', zatím zavřené' : hot ? ', hotovo' : '') + (komu ? `, ${CL.tvar(komu, 'komentář', 'komentáře', 'komentářů')}` : '') + (zmena ? ', změněno' : '');
      p.tecka.hidden = !komu && !zmena; p.tecka.classList.toggle('kom', !!komu); p.tecka.textContent = komu ? String(komu) : '';
      p.hrbet.inert = je; p.vnitrek.inert = !je;
      kresliSeznam(f);
    }
    if (!Tabule.ted) Tabule.kresliPlan();
  }
  function doStredu(hned) { const p = pasy.get(otevrena), e = p && p.seznam.querySelector('.ted'); if (e) p.seznam.scrollTo({ left: e.offsetLeft - (p.seznam.clientWidth - e.offsetWidth) / 2, top: e.offsetTop - (p.seznam.clientHeight - e.offsetHeight) / 2, behavior: hned || klid.matches ? 'auto' : 'smooth' }); }

  return {
    nazev: 'Etapy', popis: 'čtyři barevné části', zpet: 'Celý plán', zpetVsude: true, zacniOtazkou: true, sPlanem: true, tazeno: false,
    zapoj(plocha) { klic = ''; otevrena = -1; panely = h('div', { class: 'et-panely' }, plocha); },
    odpoj() { $('tb-editor').getAnimations().forEach((a) => a.cancel()); const t = $('tabule'); delete t.dataset.faze; for (const x of ['--et-pred', '--et-za']) t.style.removeProperty(x); panely = null; pasy = new Map(); },
    kresli,
    celek(hned) { if (hned) $('tb-plan').scrollTop = 0; },
    /** Otázka je otevřená: rozbalí se pás její fáze. smer: 0 bez pohybu, ±1 v téže kartě, ±2 na jinou kartu. */
    ukaz(k) {
      const zustane = Tabule.faze().some((f) => f.i === otevrena), nova = k.id === 'prace' ? (zustane ? otevrena : 0) : k.faze, prvni = otevrena < 0, jina = nova !== otevrena;
      otevrena = nova;
      $('tabule').dataset.faze = nova;
      panely.classList.toggle('hned', prvni);
      kresli(); rozmery(); doStredu(prvni);
      // okno s otázkou počká, až se pás rozbalí
      if (jina && !prvni && !klid.matches) $('tb-editor').animate([{ opacity: 0, transform: 'translateX(50px)' }, { opacity: 0, transform: 'translateX(50px)', offset: 0.6, easing: 'ease-out' }, { opacity: 1, transform: 'none' }], { duration: 760 });
    },
    otevreno(ano) { $('tb-plan').inert = ano; panely.inert = !ano; },
    velikost() { doStredu(true); },
  };
})();
