/* Pohled Mapa: karty oddílů na ploše zleva doprava, přiblížení na kartu s otevřenou otázkou, posun plochy tahem.
   Co pohled umí a kdy se co volá, je popsané ve VYVOJ.md (Pohledy). */
'use strict';
(window.Pohledy = window.Pohledy || {}).mapa = (function () {
  const { h } = CL;
  const $ = (id) => document.getElementById(id);
  const KW = 350, KH = 392, KZ = 292, MX = 58, MY = 62, X0 = 36, Y0 = 168;      // karta, zavřená karta, mezery, okraje plochy
  let mista = [], BW = 0, BH = 0;                                               // místa karet, rozměr plochy
  const uzky = () => innerWidth < 701;

  // ---------- rozmístění: fáze vedle sebe, v každé sloupce po dvou kartách ----------
  function rozmisti() {
    mista = []; let x = X0;
    for (const { nazev, i: fi, karty: moje } of Tabule.faze()) {
      mista.push({ faze: nazev, x, y: moje.length === 1 ? Y0 + 0.5 * (KH + MY) - 70 : 62 });
      for (let i = 0; i < moje.length; i += 2) {
        const sl = moje.slice(i, i + 2), uzke = sl.every(Tabule.zamcena), w = uzke ? KZ : KW;
        sl.forEach((k, j) => mista.push({ k, x, y: Y0 + (sl.length === 1 && (moje.length === 1 || fi > 1) ? 0.5 : j) * (KH + MY), w }));
        x += w + MX;
      }
    }
    BW = x - MX + X0; BH = Y0 + 2 * KH + MY + 70;
  }
  const misto = (id) => mista.find((m) => m.k && m.k.id === id);

  function kresli() {
    const deska = $('tb-deska'), sirka = BW;
    rozmisti();
    deska.style.width = `${BW}px`; deska.style.height = `${BH}px`;
    Tabule.sFokusem(deska, () => {
      deska.querySelectorAll('.tb-karta, .tb-faze').forEach((e) => e.remove());
      for (const m of mista) {
        if (m.faze) h('h2', { class: 'tb-faze', text: m.faze, style: { left: `${m.x}px`, top: `${m.y}px` } }, deska);
        else Tabule.kartaEl(m.k, deska, { style: { left: `${m.x}px`, top: `${m.y}px`, width: `${m.w}px`, height: `${KH}px` } });
      }
    });
    nitky();
    if (sirka && BW !== sirka && !Tabule.ted) celek();                           // přibyl nebo ubyl sloupec karet
  }
  function nitky() {
    const s = $('tb-nitky'); s.textContent = ''; s.setAttribute('width', BW); s.setAttribute('height', BH);
    const m = mista.filter((x) => x.k && !x.k.mimo);
    for (let i = 0; i + 1 < m.length; i++) {
      const a = m[i], b = m[i + 1], plna = !Tabule.zamcena(a.k) && Tabule.hotova(a.k), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', a.x === b.x ? `M${a.x + a.w / 2} ${a.y + KH}V${b.y}` : `M${a.x + a.w} ${a.y + KH / 2}C${a.x + a.w + MX * 0.7} ${a.y + KH / 2} ${b.x - MX * 0.7} ${b.y + KH / 2} ${b.x} ${b.y + KH / 2}`);
      p.setAttribute('class', 'tb-nit' + (plna ? ' plna' : ''));
      if (plna) p.setAttribute('pathLength', '1');
      s.appendChild(p);
    }
  }

  // ---------- kamera ----------
  let mer = 1, px = 0, py = 0;
  function pohled(x, y, m, hned) {
    mer = m; px = x; py = y;
    const d = $('tb-deska'); d.classList.toggle('hned', !!hned); d.style.transform = `translate(${x}px,${y}px) scale(${m})`;
    $('tb-plocha').style.backgroundPosition = `${x}px ${y}px`;
  }
  function celek(hned) {
    // když by se text na kartách zmenšil pod čitelnou velikost, mapa se nezmenšuje dál a posouvá se
    const W = innerWidth, H = innerHeight, m = Math.max(uzky() || H < 560 ? 0.5 : 0.44, uzky() ? Math.min(0.62, (H - 190) / BH) : Math.min((W - 30) / BW, (H - 150) / BH)), a = misto(Tabule.naposledy) || mista.find((x) => x.k);
    const x = BW * m <= W ? (W - BW * m) / 2 : Math.max(W - BW * m, Math.min(0, -(a.x - 60) * m)), vejde = BH * m <= H - 60;
    pohled(x, vejde ? (uzky() ? 64 : Math.max(66, (H - BH * m) / 2 - 6)) : mez(0, 64 - (a.y - Y0) * m, 1), m, hned);
  }
  /** Kam až jde mapu posunout; smer 0 vodorovně, 1 svisle (nahoře je hlavička, dole tlačítko Pokračovat). */
  const mez = (x, y, smer) => (smer ? (BH * mer <= innerHeight - 60 ? py : Math.max(innerHeight - BH * mer - 60, Math.min(64, y))) : BW * mer <= innerWidth ? px : Math.max(innerWidth - BW * mer, Math.min(0, x)));
  const posouva = () => BW * mer > innerWidth || BH * mer > innerHeight - 60;
  function priblizit(id, hned) {
    const m = misto(id);
    if (!m) return;
    const z = Math.min(760 / KW, (innerWidth / KW) * 0.95, 1.9);
    pohled(innerWidth / 2 - (m.x + m.w / 2) * z, innerHeight / 2 - (m.y + KH / 2) * z, z, hned);
  }
  let tah = null, tazeno = false, konec = null;
  function tazeni(plocha, deska, signal) {
    plocha.addEventListener('pointerdown', (e) => { if (!Tabule.ted && posouva()) { tah = { x: e.clientX, y: e.clientY, px, py }; tazeno = false; } }, { signal });
    addEventListener('pointermove', (e) => { if (!tah) return; const d = e.clientX - tah.x, s = e.clientY - tah.y; if (Math.hypot(d, s) > 6) { tazeno = true; pohled(mez(tah.px + d, 0, 0), mez(0, tah.py + s, 1), mer, true); } }, { signal });
    for (const u of ['pointerup', 'pointercancel']) addEventListener(u, () => { tah = null; setTimeout(() => { tazeno = false; }, 0); }, { signal });
    plocha.addEventListener('wheel', (e) => { if (Tabule.ted || !posouva()) return; const svisle = BH * mer > innerHeight - 60; pohled(mez(px - (svisle ? e.deltaX : e.deltaX || e.deltaY), 0, 0), svisle ? mez(0, py - e.deltaY, 1) : py, mer, true); }, { passive: true, signal });
    // karta, na kterou se dojde klávesnicí, se posune do okna
    deska.addEventListener('focusin', (e) => { const m = misto(e.target.dataset.karta); if (!m || Tabule.ted || tah || !e.target.matches(':focus-visible')) return; const l = px + m.x * mer, p = l + m.w * mer, n = py + m.y * mer, d = n + KH * mer; if (l < 10 || p > innerWidth - 10 || n < 60 || d > innerHeight - 70) pohled(mez(innerWidth / 2 - (m.x + m.w / 2) * mer, 0, 0), mez(0, innerHeight / 2 - (m.y + KH / 2) * mer, 1), mer); }, { signal });
  }

  return {
    nazev: 'Mapa', popis: 'karty na ploše', ikona: 'karty', zpet: 'Na mapu', zpetVsude: false, zacniOtazkou: false, sPlanem: false,
    zapoj(plocha) {
      const deska = h('div', { id: 'tb-deska', class: 'tb-deska' }, plocha), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.id = 'tb-nitky'; s.setAttribute('aria-hidden', 'true'); deska.appendChild(s);
      konec = new AbortController(); BW = 0;
      tazeni(plocha, deska, konec.signal);
    },
    odpoj() { konec.abort(); tah = null; tazeno = false; },
    kresli, celek,
    ukaz(k) { if (k.id !== 'prace') priblizit(k.id); },
    otevreno(ano) { $('tb-plocha').inert = ano; },
    velikost(id, jenVyska) { if (id && jenVyska) return; if (id && id !== 'prace') priblizit(id, true); else if (!id) celek(true); },
    get tazeno() { return tazeno; },
  };
})();
