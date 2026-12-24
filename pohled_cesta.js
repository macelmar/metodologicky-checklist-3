/* Pohled Cesta: krajina, kterou se jde zleva doprava. Každá karta má u cesty rozcestník, hotová na něm vyvěsí praporek, postava
   popojde s každou otázkou. Nahoře se podle fáze mění denní doba, dole je pruh s názvy karet. Krajina je jen obrázek (čtečka ji
   přeskočí), všechno jde ovládat z pruhu a z okna s otázkou. Co pohled umí a kdy se co volá, je popsané ve VYVOJ.md (Pohledy). */
'use strict';
(window.Pohledy = window.Pohledy || {}).cesta = (function () {
  const { h } = CL;
  const $ = (id) => document.getElementById(id);
  const V = 900, ROZ = 430, ZAC = 330;                               // výška krajiny, vzdálenost rozcestníků, první rozcestník
  const klid = window.matchMedia('(prefers-reduced-motion: reduce)');
  const s = (jm, at, ...deti) => { const e = document.createElementNS('http://www.w3.org/2000/svg', jm); for (const [k, x] of Object.entries(at || {})) e.setAttribute(k, x); e.append(...deti.filter(Boolean)); return e; };
  let P = null;                                                       // prvky pohledu
  let klic = '', karty = [], stanice = [], sber = 1, sirka = 0;       // z čeho je krajina nakreslená
  let xT = ZAC - 40, bezi = 0;                                        // kde postava stojí
  let ted = null;                                                     // { k: index karty, q: index otázky }

  // ---------- terén: jemné vlny, od sběru dat stoupá k vrcholu ----------
  const xSt = (i) => ZAC + ROZ * i;
  const stoupani = (x) => { const t = Math.max(0, Math.min(1, (x - xSt(sber - 0.4)) / (ROZ * 2.2))); return t * t * (3 - 2 * t) * 150; };
  const zem = (x) => 728 + 22 * Math.sin(x / 330) + 11 * Math.sin(x / 140 + 1) - stoupani(x);
  const kopec = (x) => 652 + 46 * Math.sin(x / 210 + 2) + 16 * Math.sin(x / 83) - stoupani(x) * 0.6;
  const obrys = (f, krok) => { let d = `M-2400 ${V + 40}`; for (let x = -2400; x <= sirka + 400; x += krok) d += `L${x} ${f(x).toFixed(1)}`; return `${d}L${sirka + 400} ${V + 40}Z`; };
  const misto = (x, y) => ({ transform: `translate(${x.toFixed(0)} ${y.toFixed(1)})` });
  const smrk = (x, y, v, b) => s('g', misto(x, y), s('rect', { x: -4, y: -16, width: 8, height: 20, fill: '#6b4a2f' }), s('path', { d: `M0 ${-v}L${v * 0.3} ${-v * 0.42}H${v * 0.16}L${v * 0.38} -10H${-v * 0.38}L${-v * 0.16} ${-v * 0.42}H${-v * 0.3}Z`, fill: b }));
  const listnac = (x, y, v, b) => s('g', misto(x, y), s('rect', { x: -4, y: -v * 0.5, width: 8, height: v * 0.5 + 4, fill: '#7a5638' }), s('circle', { cx: 0, cy: -v * 0.72, r: v * 0.33, fill: b }), s('circle', { cx: v * 0.2, cy: -v * 0.55, r: v * 0.23, fill: b }), s('circle', { cx: -v * 0.22, cy: -v * 0.54, r: v * 0.22, fill: b }));
  const dum = (x, y, b, st) => s('g', misto(x, y), s('rect', { x: -30, y: -54, width: 60, height: 60, fill: b }), s('path', { d: 'M-38 -52L0 -88L38 -52Z', fill: st }), s('rect', { x: -18, y: -40, width: 14, height: 16, fill: '#ffe9a8' }), s('rect', { x: 6, y: -40, width: 14, height: 16, fill: '#ffe9a8' }), s('rect', { x: -7, y: -18, width: 14, height: 24, fill: '#5b3b2a' }));

  function krajina() {
    let sem = 7; const nah = () => (sem = (sem * 16807) % 2147483647) / 2147483647;      // stejná krajina při každém otevření
    const n = karty.length;
    sirka = xSt(n - 1) + ROZ + 900;
    const platno = () => s('svg', { viewBox: `0 0 ${sirka} ${V}`, width: sirka, height: V, class: 'ce-platno' });
    const dalka = platno(), stred = platno(), popredi = platno();
    dalka.append(s('path', { d: obrys((x) => 560 + 70 * Math.sin(x / 260 + 0.6) + 30 * Math.sin(x / 97), 30), fill: '#7fb8b0', opacity: 0.62 }));
    stred.append(s('path', { d: obrys(kopec, 24), fill: '#4f9b86' }));
    for (let x = -300; x < sirka; x += 70 + nah() * 150) stred.append(smrk(x, kopec(x), 60 + nah() * 46, nah() > 0.5 ? '#3c8672' : '#347a67'));
    // u cesty: na začátku listnáče, pak les, u sběru dat vesnice, k vrcholu už jen skály
    for (let i = 0; i < 8 * n + 8; i++) {
      const x = -260 + nah() * (sirka + 200), f = (x - ZAC) / ROZ, a = nah(), b = nah();
      if (Math.abs(f - Math.round(f)) < 0.2 && f > -0.5) continue;                        // u rozcestníků nic nepřekáží
      const y = zem(x) + 4;
      if (f < 1.6) popredi.append(listnac(x, y, 90 + a * 50, b > 0.4 ? '#8fc26b' : '#f0a24e'));
      else if (f < sber - 0.5) popredi.append(a > 0.35 ? smrk(x, y, 105 + b * 60, b > 0.5 ? '#1f6b56' : '#2a7d64') : listnac(x, y, 90 + b * 40, '#5fae74'));
      else if (f < sber + 0.7) popredi.append(dum(x, y, ['#f3e3cf', '#f7cda9', '#dfe8df'][i % 3], ['#c8553d', '#9c3f33'][i % 2]));
      else if (a > 0.5) popredi.append(s('path', { d: `M${(x - 26).toFixed(0)} ${(y + 6).toFixed(0)}l14 -${(18 + b * 16).toFixed(0)}l16 -4l20 ${(20 + b * 10).toFixed(0)}z`, fill: b > 0.5 ? '#6f8f86' : '#5d7f76' }));
    }
    popredi.append(s('path', { d: obrys(zem, 12), fill: '#0f5a49' }));
    const konec = xSt(n - 1) + ROZ * 0.62; let c = '';
    for (let x = -2400; x <= konec; x += 16) c += `${c ? 'L' : 'M'}${x} ${(zem(x) + 15).toFixed(1)}`;
    popredi.append(s('path', { d: c, fill: 'none', stroke: '#f6dcae', 'stroke-width': 20, 'stroke-linecap': 'round' }), s('path', { d: c, fill: 'none', stroke: '#dcb878', 'stroke-width': 3, 'stroke-dasharray': '2 16', 'stroke-linecap': 'round' }));
    const prapor = (y, w) => s('g', { class: 'ce-prapor' }, s('path', { d: `M4 ${y}h${w}l-${w * 0.24} ${w * 0.32}l${w * 0.24} ${w * 0.32}h-${w}z`, fill: '#ff7a45' }));
    // cíl: vlajka na konci cesty
    P.vlajka = s('g', { class: 'ce-stanice ce-vlajka', ...misto(konec, zem(konec) + 6) }, s('path', { d: 'M-34 10l22 -26h26l22 26z', fill: '#6f8f86' }), s('rect', { x: -4, y: -176, width: 8, height: 166, rx: 3, fill: '#6b4a2f' }), prapor(-176, 74));
    popredi.append(P.vlajka);
    stanice = karty.map((k, i) => {
      const x = xSt(i), w = k.nazev.length * 11.5 + 44;
      const e = s('g', { class: 'ce-stanice', ...misto(x + 12 + w / 2, zem(x) + 4) },
        s('rect', { x: -5, y: -186, width: 6, height: 60, fill: '#6b4a2f', class: 'ce-zerd' }), s('rect', { x: -5, y: -140, width: 10, height: 148, rx: 4, fill: '#6b4a2f' }), prapor(-186, 40),
        s('g', { class: 'ce-cedule' }, s('path', { d: `M${-w / 2} -148h${w - 10}l18 21l-18 21h${-(w - 10)}z` }), s('text', { x: 0, y: -120, 'text-anchor': 'middle' }, k.nazev)));
      e.addEventListener('click', () => Tabule.otevri(k.id));
      popredi.append(e);
      return e;
    });
    [dalka, stred, popredi].forEach((g, i) => { const v = P.vrstvy[i], stare = v.querySelector('.ce-platno'); if (stare) stare.remove(); v.prepend(g); });
  }

  // ---------- postava a kamera ----------
  const mer = () => innerHeight / V;
  const uzky = () => innerWidth < 951;                               // okno s otázkou je uprostřed a krajina pod ním
  /** Kde v okně postava stojí: na počítači v místě, které zbývá vedle okna s otázkou. */
  function kotva() {
    if (uzky()) return innerWidth * 0.42;
    const ed = $('tb-editor'), r = ed.offsetLeft + ed.offsetWidth;
    return Math.min(innerWidth - 60, r + (innerWidth - r) * 0.3);
  }
  function kamera(x, hned) {
    const m = mer(), a = kotva();
    P.vrstvy.forEach((v, i) => { const p = [0.22, 0.5, 1][i]; v.style.transitionDuration = hned ? '0s' : ''; v.style.transform = `translateX(${(-(x * m - a) * p - (1 - p) * (uzky() ? 0 : 200)).toFixed(1)}px)`; });
    const f = Math.max(0, Math.min(1, (x - ZAC) / (ROZ * Math.max(1, karty.length - 1))));
    P.slunce.style.transitionDuration = hned ? '0s' : '';
    P.slunce.style.transform = `translate(${((uzky() ? 0.08 + f * 0.7 : 0.7 + f * 0.2) * innerWidth).toFixed(0)}px, ${((0.11 + (f - 0.35) ** 2 * 0.42) * innerHeight).toFixed(0)}px)`;
  }
  function postav(x) { const m = mer(); P.postava.style.transform = `translate(${(x * m).toFixed(1)}px, ${((zem(x) + 10) * m).toFixed(1)}px) scale(${Math.max(0.62, Math.min(1.1, m * 1.12)).toFixed(3)})`; }
  function dojdi(x, hned) {
    cancelAnimationFrame(bezi);
    kamera(x, hned);
    P.postava.classList.remove('jde', 'zpatky');
    if (hned || klid.matches || document.hidden || Math.abs(x - xT) < 2) { xT = x; postav(x); return; }
    const od = xT, t0 = performance.now(), d = Math.min(1500, 420 + Math.abs(x - od) * 2);
    P.postava.classList.add('jde');
    P.postava.classList.toggle('zpatky', x < od);
    const krok = (t) => {
      if (!P) return;
      const p = Math.max(0, Math.min(1, (t - t0) / d)), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      xT = od + (x - od) * e; postav(xT);
      if (p < 1) bezi = requestAnimationFrame(krok); else P.postava.classList.remove('jde', 'zpatky');
    };
    bezi = requestAnimationFrame(krok);
  }
  /** Kde má postava stát: před rozcestníkem karty, s dalšími otázkami karty o kus za ním. */
  const cil = () => xSt(ted.k) - 40 + (ROZ - 90) * (ted.q / karty[ted.k].otazky.length);

  // ---------- pruh s názvy karet ----------
  function kresliPruh() {
    const kom = Tabule.komentareKaret(), prace = Tabule.ted && Tabule.ted.k === 'prace';
    Tabule.sFokusem(P.pruh, () => {
      P.pruh.textContent = '';
      karty.forEach((k, i) => {
        const x = Tabule.stavKarty(k, kom), je = !!ted && ted.k === i && !prace;
        const b = h('button', { type: 'button', 'data-karta': k.id, class: [je ? 'ted' : '', x.hot ? 'hot' : x.zac ? 'zac' : '', x.zam ? 'zam' : '', k.mimo ? 'mimo' : ''].filter(Boolean).join(' '), 'aria-current': je ? 'step' : null }, P.pruh);
        if (x.hot) b.appendChild(Otazky.fajfkaObr()); else if (x.zam) b.appendChild(Tabule.zamek());
        b.append(k.nazev);
        if (x.kom || x.zmena) h('span', { class: 'tb-tecka' + (x.kom ? ' kom' : ''), 'aria-hidden': 'true', text: x.kom ? String(x.kom) : '' }, b);
        h('span', { class: 'sr', text: x.popis + (x.kom ? `, ${CL.tvar(x.kom, 'komentář', 'komentáře', 'komentářů')}` : '') + (x.zmena ? ', změněno' : '') }, b);
        b.addEventListener('click', () => Tabule.otevri(k.id));
      });
    });
  }
  /** Kde pruh pokračuje za okraj, tam se názvy rozplynou. */
  function okraje() { const p = P.pruh; p.classList.toggle('vlevo', p.scrollLeft > 4); p.classList.toggle('vpravo', p.scrollWidth - p.clientWidth - p.scrollLeft > 4); }
  function doStredu(hned) { const e = P.pruh.querySelector('.ted'); if (e) P.pruh.scrollTo({ left: e.offsetLeft - (P.pruh.clientWidth - e.offsetWidth) / 2, behavior: hned || klid.matches ? 'auto' : 'smooth' }); }

  function kresli() {
    karty = Tabule.karty();
    const novy = karty.map((k) => `${k.id}|${k.nazev}|${k.faze}`).join();
    if (novy !== klic) {
      // jiný design má jiné karty: krajina se nakreslí znovu a postava zůstane u téže karty
      klic = novy;
      const i = karty.findIndex((k) => k.faze >= 2), t = Tabule.ted, kde = t ? karty.findIndex((k) => k.id === t.k) : -1;
      sber = i < 0 ? karty.length : i;
      krajina();
      if (ted) { ted = kde >= 0 ? { k: kde, q: t.q } : { k: Math.min(ted.k, karty.length - 1), q: 0 }; dojdi(cil(), true); }
    }
    const stavy = karty.map((k) => Tabule.stavKarty(k));
    stanice.forEach((e, i) => { e.classList.toggle('hotova', stavy[i].hot); e.classList.toggle('ted', !!ted && ted.k === i); e.classList.toggle('zam', stavy[i].zam || !!karty[i].mimo); });
    P.vlajka.classList.toggle('hotova', karty.every((k, i) => k.mimo || stavy[i].hot));
    if (!ted) { kamera(xT, true); postav(xT); }                        // stránka začala celým plánem
    kresliPruh(); okraje();
    if (!Tabule.ted) Tabule.kresliPlan();
  }

  return {
    nazev: 'Cesta', popis: 'krajinou krok za krokem', zpet: 'Celý plán', zpetVsude: true, zacniOtazkou: true, sPlanem: true, tazeno: false,
    zapoj(plocha) {
      klic = ''; ted = null; xT = ZAC - 40;
      P = { svet: h('div', { class: 'ce-svet', 'data-faze': '0', 'aria-hidden': 'true' }, plocha) };
      for (let i = 0; i < 4; i++) h('div', { class: `ce-nebe n${i}` }, P.svet);
      P.slunce = h('div', { class: 'ce-slunce' }, P.svet);
      P.vrstvy = [0, 1, 2].map(() => h('div', { class: 'ce-vrstva' }, P.svet));
      P.postava = h('div', { class: 'ce-postava' }, P.vrstvy[2]);
      P.postava.appendChild(s('svg', { viewBox: '0 0 58 84', width: 58, height: 84 }, s('g', { class: 'ce-telo' }, s('path', { d: 'M22 60v20M36 60v20', stroke: '#17352f', 'stroke-width': 8, 'stroke-linecap': 'round' }), s('rect', { x: 8, y: 33, width: 17, height: 27, rx: 7, fill: '#ff7a45' }), s('rect', { x: 17, y: 30, width: 25, height: 36, rx: 11, fill: '#fffdf8' }),
        s('path', { d: 'M36 40l10 12', stroke: '#fffdf8', 'stroke-width': 7, 'stroke-linecap': 'round' }), s('path', { d: 'M48 46v34', stroke: '#6b4a2f', 'stroke-width': 4, 'stroke-linecap': 'round' }), s('circle', { cx: 31, cy: 18, r: 13, fill: '#f3c39c' }), s('path', { d: 'M17 17c0-10 6-15 14-15s13 5 13 11c-8 1-14-1-17-4-1 5-4 8-10 8z', fill: '#5b2f1d' }))));
      // pruh je v pořadí za otázkou: klávesnicí se nemusí projít všechny karty, než se dojde k poli
      P.pruh = h('nav', { class: 'ce-pruh', 'aria-label': 'Oddíly plánu' });
      $('tb-editor').after(P.pruh);
      P.pruh.addEventListener('scroll', okraje, { passive: true });
      P.pruh.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || P.pruh.scrollWidth <= P.pruh.clientWidth) return; e.preventDefault(); P.pruh.scrollLeft += e.deltaY; }, { passive: false });
      P.pruh.addEventListener('focusin', (e) => { const a = e.target.getBoundingClientRect(); if (a.left < 40) P.pruh.scrollLeft += a.left - 40; else if (a.right > innerWidth - 40) P.pruh.scrollLeft += a.right - innerWidth + 40; });
    },
    odpoj() { cancelAnimationFrame(bezi); $('tb-editor').getAnimations().forEach((a) => a.cancel()); $('tabule').classList.remove('ce-noc'); P.pruh.remove(); P = null; },
    kresli,
    celek(hned) { if (hned) $('tb-plan').scrollTop = 0; },
    /** Otázka je otevřená: postava dojde k ní. smer: 0 bez pohybu okna, ±1 v téže kartě, ±2 na jinou kartu. */
    ukaz(k, q, smer) {
      const prvni = !ted, i = karty.findIndex((x) => x.id === k.id);
      if (i >= 0) ted = { k: i, q }; else if (!ted) ted = { k: 0, q: 0 };
      const f = Math.min(3, karty[ted.k].faze);
      P.svet.dataset.faze = f; $('tabule').classList.toggle('ce-noc', f === 3);
      dojdi(cil(), prvni);
      kresli(); doStredu(prvni);
      if (Math.abs(smer) === 2 && !klid.matches) $('tb-editor').animate([{ transform: `translateX(${smer > 0 ? 130 : -130}px) rotate(${smer > 0 ? 2 : -2}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.15,.9,.3,1.05)' });
    },
    otevreno(ano) { $('tb-plan').inert = ano; P.pruh.inert = !ano; },
    velikost() { if (ted) dojdi(cil(), true); else { kamera(xT, true); postav(xT); } okraje(); },
  };
})();
