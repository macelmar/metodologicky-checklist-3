/* Otázky na mapě: jedna otázka = pár polí listu, ukázaných obrázkem nebo jedním velkým polem. Které otázky to jsou, říká
   zakladni_otazky.json (sestav.py z něj píše otazky_data.js, window.OTAZKY); odpovědi se ukládají do týchž polí listu jako
   v klasickém režimu, takže odkazy, nástroje, tisk i komentáře zůstávají stejné.
   Tady je: viditelnost otázek podle designu, stav otázky (prázdná, část, hotová), vykreslení a krátká podoba do karty. */
'use strict';
window.Otazky = (function () {
  const { D, h } = CL;
  const O = window.OTAZKY, N = window.Nastroje;
  const NS = 'http://www.w3.org/2000/svg';
  const klid = window.matchMedia('(prefers-reduced-motion: reduce)');
  const VALIDACE = 'v4rrd';
  const velke = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');
  const male = (t) => (/^.[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
  const bezHacku = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const citelne = (t) => String(t).replace(/_/g, ' ');
  const bezRadku = (t) => t.replace(/\s*\n\s*/g, ' ');
  const text = (v, id) => (CL.stav[v].t[id] || '').trim();
  const ma = (v, id) => CL.stav[v].c.has(id);
  function svg(tag, vl = {}, rodic) {
    const e = document.createElementNS(NS, tag);
    for (const [k, x] of Object.entries(vl)) if (x !== null && x !== undefined) e.setAttribute(k, x);
    if (rodic) rodic.appendChild(e);
    return e;
  }

  // ---------- prvky listu: id → { druh, o oddíl, b blok, x prvek, t text } ----------
  const index = {};
  for (const v of CL.VERZE) {
    const m = index[v] = new Map();
    for (const o of D.listy[v].oddily) {
      for (const b of o.bloky) {
        if (b.b === 'radek') for (const x of b.prvky) m.set(x.id, { druh: x.b === 'check' ? 'check' : 'input', o, b, x, t: x.text });
        else if (b.b === 'mrizka') b.radky.forEach((r) => r.pole.forEach((x) => m.set(x.id, { druh: 'field', o, b, x, t: x.text })));
        else if (b.id) m.set(b.id, { druh: b.b === 'dag' ? 'dag' : 'field', o, b, x: b, t: b.text || '' });
      }
      for (const x of o.body) m.set(x.id, { druh: 'bod', o, b: null, x, t: x.t });
    }
  }
  const prvek = (v, id) => index[v].get(id);
  const vidi = (v, id) => { const e = prvek(v, id); return !!e && [e.o, e.b, e.x].every((x) => !x || CL.viditelny(v, x)); };
  /** Patří otázka k označenému designu (nebo je v ní už něco vyplněné)? */
  const videt = (v, q) => CL.plati(v, q) && (!q.zaroven || CL.plati(v, q.zaroven)) && (q.hlavni ? vidi(v, q.hlavni) : q.pole.some((id) => vidi(v, id)));
  /** Znění otázky nebo karty pro označený druh studie: první platná úprava z `jinak`. */
  const podle = (v, q) => { const j = (q.jinak || []).find((x) => CL.plati(v, x)); return j ? { ...q, ...j, popisky: { ...q.popisky, ...j.popisky }, ...(q.zamek ? { zamek: { ...q.zamek, ...j.zamek } } : {}), kdyz: q.kdyz, krom: q.krom } : q; };
  const nahodne = (v) => DagEditor.vstupZListu(v).nahodne;
  const nadpis = (v, q) => { if (q.typ !== 'dag') return q.o; const m = model(v); return m && (!m.X.length || !m.Y.length) ? q.prazdny : nahodne(v) ? q.nahodne : q.o; };
  const napoveda = (v, q) => { if (q.typ !== 'dag') return q.napoveda || ''; const m = model(v); return m && (!m.X.length || !m.Y.length) ? '' : nahodne(v) ? q.napovedaNahodne : q.napoveda; };
  /** Patří otázka k označenému designu, nebo je tu jen proto, že je v ní něco vyplněné? */
  const patri = (v, q) => q.pole.some((id) => vidi(v, id) && CL.patri(v, id));

  // ---------- z čeho se otázka skládá ----------
  /** Po sobě jdoucí možnosti jednoho řádku jsou jedna skupina, ostatní prvky stojí samy: [{ druh, ids, b }]. */
  function casti(q, v) {
    const out = [];
    for (const id of q.poradi || q.pole) {
      const e = prvek(v, id), posl = out[out.length - 1];
      if (!e || (q.skryt || []).includes(id)) continue;
      if (e.druh === 'check' && q.vzhled !== 'body' && posl && posl.druh === 'skupina' && posl.b === e.b) posl.ids.push(id);
      else out.push({ druh: e.druh === 'check' && q.vzhled !== 'body' ? 'skupina' : e.druh, ids: [id], b: e.b });
    }
    return out;
  }
  const nepovinne = (q, id) => (q.nepovinne || []).includes(id);

  const STAVY = {
    dag: (v) => { const m = model(v); return !m ? (CL.stav[v].g ? 'hotova' : 'prazdna') : !m.X.length || !m.Y.length ? (m.uzly.length ? 'cast' : 'prazdna') : m.uzly.length > m.X.length + m.Y.length ? 'hotova' : 'cast'; },
    sila: (v, q) => { const a = q.pole.filter((id) => text(v, id)).length; return !a ? 'prazdna' : a === q.pole.length ? 'hotova' : 'cast'; },
    mereni: (v) => { const r = mereni(v); if (!r) return 'cast'; const n = r.filter((x) => x.n.trim()); return !n.length && !r.some((x) => !x.zDagu && x.k.trim()) ? 'prazdna' : r.every((x) => x.n.trim()) && r.some((x) => x.zp) ? 'hotova' : 'cast'; },
    testy: (v, q) => { const t = Formular.rozdelHypotezy(CL.stav[v].t[q.pole[0]] || ''), hy = hypotezy(v); if (!t.some((r) => r.x.trim())) return 'prazdna'; return hy.every((x) => t.some((r) => r.h === x.h && r.x.trim())) || t.some((r) => !r.h && r.x.trim()) ? 'hotova' : 'cast'; },
    scenar: (v) => (Scenar.nacti(v).some((x) => x.q.trim()) ? 'hotova' : 'prazdna'),
  };
  /** 'prazdna' | 'cast' | 'hotova'; povinné je každé viditelné pole a každá skupina možností, kromě těch v nepovinne. */
  function stav(v, q) {
    if (STAVY[q.typ]) return STAVY[q.typ](v, q);
    let neco = false, vse = true;
    for (const c of casti(q, v)) {
      const ids = c.ids.filter((id) => vidi(v, id));
      if (!ids.length) continue;
      const ano = c.druh === 'skupina' || c.druh === 'check' || c.druh === 'bod' ? ids.some((id) => ma(v, id)) : c.druh === 'dag' ? !!CL.stav[v].g : !!text(v, ids[0]);
      if (ano) neco = true;
      else if (c.druh === 'bod' || (c.druh === 'skupina' && ids.length > 1) || c.druh === 'field' || c.druh === 'input') { if (!ids.some((id) => nepovinne(q, id)) && !prvek(v, ids[0]).x.volitelne) vse = false; }
    }
    return !neco ? 'prazdna' : vse ? 'hotova' : 'cast';
  }
  const nazevPole = (v, q, id) => { const e = prvek(v, id); return !e ? '' : (q.popisky && q.popisky[id]) || velke(String(e.druh === 'check' && e.b.popisek ? e.b.popisek : e.t).replace(/[\s:=]+$/, '')); };
  /** Co v rozepsané otázce chybí, pár slov do karty. */
  function chybi(v, q) {
    if (stav(v, q) !== 'cast') return '';
    if (q.typ === 'dag') { const m = model(v); return m && (!m.X.length || !m.Y.length) ? 'co má vliv a na co' : 'další vlivy'; }
    if (q.typ === 'sila') return { 0: 'velikost efektu', 1: 'z čeho efekt víte', 2: 'počet lidí' }[q.pole.findIndex((id) => !text(v, id))];
    if (q.typ === 'mereni') { const r = (mereni(v) || []).find((x) => !x.n.trim()); return r ? (holy(r.k) ? male(holy(r.k)) : 'závislá proměnná') : ''; }
    if (q.typ === 'testy') { const t = Formular.rozdelHypotezy(CL.stav[v].t[q.pole[0]] || ''), x = hypotezy(v).find((y) => !t.some((r) => r.h === y.h && r.x.trim())); return x ? `test pro ${x.h}` : ''; }
    for (const c of casti(q, v)) {
      const ids = c.ids.filter((id) => vidi(v, id));
      if (!ids.length || ids.some((id) => nepovinne(q, id)) || (c.druh === 'skupina' && ids.length < 2) || c.druh === 'check' || prvek(v, ids[0]).x.volitelne) continue;
      if (c.druh === 'field' || c.druh === 'input' ? !text(v, ids[0]) : !ids.some((id) => ma(v, id))) return c.druh === 'bod' ? { yabxz: 'informovaný souhlas', '79kj1': 'pilotní sběr', unuap: 'informovaný souhlas' }[ids[0]] || 'potvrzení' : male(nazevPole(v, q, ids[0]) || nadpis(v, q));
    }
    return '';
  }

  // ---------- ikony možností ----------
  const IK = {
    popis: '<path d="M8 36V24M18 36V12M28 36V18M38 36V28" stroke-width="6"/>',
    souvislost: '<circle cx="17" cy="24" r="10"/><circle cx="31" cy="24" r="10"/>',
    vliv: '<circle cx="11" cy="24" r="7"/><circle cx="37" cy="24" r="7" fill="currentColor"/><path d="M19 24h9M25 20l4 4-4 4"/>',
    prurez: '<rect x="12" y="8" width="24" height="32" rx="4"/><path d="M18 18h12M18 25h12M18 32h7"/>',
    skupiny: '<circle cx="14" cy="17" r="5"/><path d="M6 35c0-6 3-10 8-10s8 4 8 10"/><circle cx="34" cy="17" r="5" fill="currentColor"/><path d="M26 35c0-6 3-10 8-10s8 4 8 10" fill="currentColor"/>',
    cas: '<path d="M6 24h36"/><circle cx="10" cy="24" r="4" fill="currentColor"/><circle cx="24" cy="24" r="4" fill="currentColor"/><circle cx="38" cy="24" r="4" fill="currentColor"/>',
    experiment: '<path d="M6 24h10M16 24C24 24 24 12 34 12M16 24c8 0 8 12 18 12"/><circle cx="38" cy="12" r="4" fill="currentColor"/><circle cx="38" cy="36" r="4"/>',
    kvazi: '<path d="M6 13h24M6 35h24"/><circle cx="36" cy="13" r="5" fill="currentColor"/><circle cx="36" cy="35" r="5"/>',
    program: '<path d="M8 36h8V26h8v-8h8v-8h8"/><path d="M33 7l7 3-3 7"/>',
    nastroj: '<rect x="5" y="17" width="38" height="14" rx="3"/><path d="M12 17v6M19 17v8M26 17v6M33 17v8"/>',
    smiseny: '<rect x="6" y="10" width="17" height="25" rx="3"/><path d="M11 17h7M11 23h7M28 14h14v13h-8l-4 5v-5h-2z"/>',
    jine: '<circle cx="11" cy="24" r="3" fill="currentColor"/><circle cx="24" cy="24" r="3" fill="currentColor"/><circle cx="37" cy="24" r="3" fill="currentColor"/>',
    temata: '<circle cx="13" cy="15" r="6"/><circle cx="34" cy="13" r="6"/><circle cx="24" cy="34" r="8" fill="currentColor"/>',
    hloubka: '<circle cx="20" cy="20" r="12"/><path d="M29 29l12 12"/><circle cx="20" cy="20" r="4" fill="currentColor"/>',
    oblasti: '<rect x="7" y="7" width="15" height="15" rx="3"/><rect x="26" y="7" width="15" height="15" rx="3" fill="currentColor"/><rect x="7" y="26" width="15" height="15" rx="3" fill="currentColor"/><rect x="26" y="26" width="15" height="15" rx="3"/>',
    teorie: '<path d="M8 38h32M14 38V26M24 38V18M34 38V26M10 26h28M24 18l-9-8h18z"/>',
    kategorie: '<path d="M7 12h34M7 24h34M7 36h34"/><circle cx="14" cy="12" r="4" fill="currentColor"/><circle cx="30" cy="24" r="4" fill="currentColor"/><circle cx="20" cy="36" r="4" fill="currentColor"/>',
    pribeh: '<path d="M24 13c-4-4-10-5-17-5v28c7 0 13 1 17 5 4-4 10-5 17-5V8c-7 0-13 1-17 5zM24 13v28"/>',
    pripad: '<circle cx="24" cy="15" r="7" fill="currentColor"/><path d="M10 40c0-9 5-14 14-14s14 5 14 14"/>',
    mluveni: '<path d="M7 9h34v22H24l-9 8v-8H7z"/><path d="M14 17h20M14 23h13"/>',
  };
  function ikona(id) {
    const s = svg('svg', { viewBox: '0 0 48 48', class: 'tb-ik', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.innerHTML = IK[id] || IK.jine;
    return s;
  }

  // ---------- obyčejné části: text, možnosti, body ----------
  /** Pole, které roste s textem. zapis(val) ukládá, cti() vrací hodnotu ze stavu; obnov() ji převezme, když se tu zrovna nepíše. */
  function psani(rodic, { radku = 3, popis, popsano, cti, zapis, jednoradek, zastupny, cislo, id }) {
    const el = h(jednoradek ? 'input' : 'textarea', { type: jednoradek ? 'text' : null, rows: jednoradek ? null : radku, 'aria-label': popis || null, 'aria-labelledby': popsano || null, placeholder: zastupny || null,
      inputmode: cislo ? 'numeric' : null, autocomplete: 'off', spellcheck: 'true', 'data-id': id || null }, rodic);
    const roste = () => { if (jednoradek || !el.offsetParent) return; el.style.height = 'auto'; el.style.height = `${Math.max(el.scrollHeight + el.offsetHeight - el.clientHeight, 0)}px`; };
    el.value = cti();
    el.addEventListener('input', () => { roste(); zapis(el.value); });
    requestAnimationFrame(roste);
    return { el, roste, obnov: () => { const x = cti(); if (el.value !== x && !(document.activeElement === el && el.value.trim() === x.trim())) { el.value = x; roste(); } } };
  }
  function priklad(rodic, e, v) {
    const b = e.x, t = b.prikladValidace && ma(v, VALIDACE) ? b.prikladValidace : b.priklad;
    if (!t) return;
    const tl = h('button', { type: 'button', class: 'tb-tiche', 'aria-expanded': 'false', text: 'Příklad', 'aria-label': `Příklad: ${e.t}` }, rodic), p = h('p', { class: 'tb-priklad', hidden: true, text: t }, rodic);
    tl.addEventListener('click', () => { p.hidden = !p.hidden; tl.setAttribute('aria-expanded', String(!p.hidden)); });
    // u vyplněného pole příklad jen překáží; otevřený zůstane, dokud ho člověk nezavře
    const obnov = () => { tl.hidden = !!text(v, b.id) && p.hidden; };
    rodic.addEventListener('input', () => requestAnimationFrame(obnov)); obnov();
  }
  /** Komentovat jedno pole otázky; vidět je, jen když je zapnuté komentování. */
  function komentovat(kam, v, a) {
    const b = CL.tlacitko('Komentovat', 'bublina', kam, 'tb-kompole');
    b.setAttribute('aria-label', `Komentovat: ${Formular.popis(v, a)}`);
    b.addEventListener('click', () => Komentare.novy(v, a));
  }
  const kotvaCasti = (c) => (c.druh === 'skupina' || c.druh === 'check' ? `r-${c.b.prvky.find((x) => x.id).id}` : c.ids[0]);
  const popisekPole = (q, e, id, sam) => (q.popisky && id in q.popisky ? q.popisky[id] : sam ? '' : velke(String(e.t).replace(/\s*=\s*$/, '')));

  function vykresliCasti(telo, v, q, hid) {
    const cs = casti(q, v), textu = cs.filter((c) => c.druh === 'field' || c.druh === 'input').length, obnovy = [], skupin = cs.filter((c) => c.druh === 'skupina').length;
    for (const c of cs) {
      const obal = h('div', { class: `tb-cast tb-${c.druh}`, 'data-kotva': kotvaCasti(c) }, telo), id = c.ids[0], e = prvek(v, id);
      if (cs.length > 1 && c.druh !== 'bod') komentovat(obal, v, kotvaCasti(c));
      if (c.druh === 'field' || c.druh === 'input') {
        const po = popisekPole(q, e, id, textu === 1 && !skupin), kratke = c.druh === 'input' && (e.x.cislo || (e.x.sirka || 1) < 2);
        if (po) h('label', { class: 'tb-popisek', id: `${hid}-${id}`, text: po }, obal);
        const p = psani(obal, { id, radku: c.druh === 'input' ? 1 : textu > 1 ? 2 : 3, popsano: po ? `${hid}-${id}` : hid, jednoradek: kratke, cislo: e.x.cislo, cti: () => CL.stav[v].t[id] || '', zapis: (x) => CL.nastavText(v, id, c.druh === 'input' ? bezRadku(x) : x) });
        if (kratke) obal.classList.add('tb-kratke');
        if (!kratke) priklad(obal, e, v);
        obnovy.push(p.obnov);
      } else if (c.druh === 'skupina' && q.vzhled === 'karty' && c.ids.some((x) => O.nazvy[x])) obnovy.push(karticky(obal, v, q, c, hid));
      else if (c.druh === 'skupina') obnovy.push(pilulky(obal, v, q, c, skupin + textu > 1));
      else obnovy.push(fajfka(obal, v, id));
      obnovy.push(() => { obal.hidden = !c.ids.some((x) => vidi(v, x)); });
    }
    return () => obnovy.forEach((f) => f());
  }

  function zaskrtni(v, c, id, ano) {
    if (ano && c.b && c.b.vyber === 'jeden') CL.najednou(v, () => { for (const y of c.b.prvky) if (y.b === 'check' && y.id !== id) CL.nastavCheck(v, y.id, false); CL.nastavCheck(v, id, true); });
    else CL.nastavCheck(v, id, ano);
  }
  /** Možnosti jako obrázkové kartičky; méně časté se ukážou tlačítkem Další možnosti. */
  function karticky(obal, v, q, c, hid) {
    const m = h('div', { class: 'tb-karticky', role: 'group', 'aria-labelledby': hid }, obal), vstupy = new Map();
    const dalsi = (q.dalsi || []).filter((id) => c.ids.includes(id));
    c.ids.forEach((id, i) => {
      const e = prvek(v, id), n = O.nazvy[id] || { t: velke(e.t) };
      const l = h('label', { class: 'tb-karticka', style: { '--i': String(i) } }, m);
      l.style.setProperty('--i', String(i % 9));
      const inp = h('input', { type: 'checkbox', 'data-id': id }, l);
      l.appendChild(ikona(n.i));
      const s = h('span', { class: 'tb-kt' }, l);
      h('span', { text: n.t }, s);
      if (n.p) h('small', { text: n.p }, s);
      inp.addEventListener('change', () => { zaskrtni(v, c, id, inp.checked); if (inp.checked) requestAnimationFrame(() => requestAnimationFrame(() => { const el = obal.closest('.tb-otazka'); if (el && el.scrollHeight - el.clientHeight - el.scrollTop > 6) el.scrollBy({ top: Math.min(el.scrollHeight, 170), behavior: klid.matches ? 'auto' : 'smooth' }); })); });
      vstupy.set(id, { inp, l });
    });
    let vse = false;
    const tl = dalsi.length ? h('button', { type: 'button', class: 'tb-tiche', text: 'Další možnosti' }, obal) : null;
    const obnov = () => {
      const otevrit = vse || dalsi.some((id) => ma(v, id));
      let videt = 0;
      for (const [id, { inp, l }] of vstupy) { inp.checked = ma(v, id); l.hidden = !vidi(v, id) || (dalsi.includes(id) && !otevrit); if (!l.hidden) videt += 1; }
      m.dataset.n = String(videt);
      if (tl) tl.hidden = otevrit;
    };
    if (tl) tl.addEventListener('click', () => { vse = true; obnov(); vstupy.get(dalsi[0]).inp.focus(); });
    obnov();
    return obnov;
  }
  function pilulky(obal, v, q, c, sPopiskem) {
    const po = c.b.popisek ? c.b.popisek.replace(/[:\s]+$/, '') : '', gid = `tb-g-${c.ids[0]}`;
    if (sPopiskem && po) h('div', { class: 'tb-popisek', id: gid, text: po }, obal);
    const m = h('div', { class: 'tb-pilulky', role: 'group', 'aria-labelledby': sPopiskem && po ? gid : null, 'aria-label': sPopiskem && po ? null : po || nadpis(v, q) }, obal), vstupy = new Map();
    for (const id of c.ids) {
      const e = prvek(v, id), l = h('label', { class: 'tb-pilulka' }, m), inp = h('input', { type: 'checkbox', 'data-id': id }, l);
      h('span', { text: e.t }, l);
      if (e.x.napoveda) l.title = e.x.napoveda;
      inp.addEventListener('change', () => zaskrtni(v, c, id, inp.checked));
      vstupy.set(id, { inp, l });
    }
    const obnov = () => { for (const [id, { inp, l }] of vstupy) { inp.checked = ma(v, id); l.hidden = !vidi(v, id); } };
    obnov();
    return obnov;
  }
  const FAJFKA = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
  function fajfkaObr() { const s = svg('svg', { viewBox: '0 0 24 24', class: 'tb-faj', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); s.innerHTML = FAJFKA; return s; }
  function fajfka(obal, v, id, trida = '') {
    const e = prvek(v, id), l = h('label', { class: `tb-bod ${trida}`.trim() }, obal), inp = h('input', { type: 'checkbox', 'data-id': id }, l);
    h('span', { class: 'tb-ctv' }, l).appendChild(fajfkaObr());
    h('span', { text: velke(e.t) }, l);
    inp.checked = ma(v, id);
    inp.addEventListener('change', () => CL.nastavCheck(v, id, inp.checked));
    return () => { inp.checked = ma(v, id); };
  }

  // ---------- hypotézy a testy ----------
  const hypotezy = (v) => Formular.rozdelHypotezy(CL.stav[v].t[Formular.idDruhu(v, 'hypotezy')] || '').filter((r) => r.x.trim()).map((r) => ({ h: r.h || 'H1', x: r.x }));
  function poleHypotezy(telo, v, q, hid) {
    const id = q.pole[0], box = h('div', { class: 'tb-radky' }, telo);
    let r = [];
    const uloz = () => CL.nastavText(v, id, Formular.slozHypotezy(r));
    const nacti = () => { r = Formular.rozdelHypotezy(CL.stav[v].t[id] || ''); if (!r.length) r = [{ h: 'H1', x: '' }]; r.forEach((x) => { if (!x.h) x.h = 'H1'; }); };
    function kresli(fokus) {
      box.textContent = '';
      r.forEach((x, i) => {
        const d = h('div', { class: 'tb-radek' + (r.length > 1 ? ' vic' : '') }, box);
        if (r.length > 1) h('span', { class: 'tb-h', 'aria-hidden': 'true', text: x.h }, d);
        psani(d, { id: i ? null : id, radku: r.length > 1 ? 2 : 3, popis: `${nadpis(v, q)} ${x.h}`, zastupny: 'co čekám a z jaké teorie nebo studií to plyne', cti: () => x.x, zapis: (t) => { x.x = t; uloz(); } });
        if (r.length > 1) { const b = h('button', { type: 'button', class: 'tb-krizek', 'aria-label': `Odebrat ${x.h}`, text: '×' }, d); b.addEventListener('click', () => { r.splice(i, 1); const vrat = CL.najednou(v, uloz); kresli(Math.max(0, i - 1)); if (x.x.trim()) CL.zprava(`Hypotéza ${x.h} je odebraná.`, false, { text: 'Vrátit zpět', fn: vrat }); }); }
      });
      const p = h('button', { type: 'button', class: 'tb-tiche', text: 'Přidat další hypotézu' }, box);
      p.addEventListener('click', () => { if (!r[r.length - 1].x.trim()) { box.querySelectorAll('textarea')[r.length - 1].focus(); return; } r.push({ h: `H${Math.max(0, ...r.map((x) => parseInt(x.h.slice(1), 10) || 0)) + 1}`, x: '' }); kresli(r.length - 1); });
      if (r.length === 1) priklad(box, prvek(v, id), v);
      if (fokus !== undefined) box.querySelectorAll('textarea')[fokus].focus();
    }
    nacti(); kresli();
    return () => { if (Formular.slozHypotezy(r) !== (CL.stav[v].t[id] || '')) { nacti(); kresli(); } };
  }
  function poleTesty(telo, v, q, hid) {
    const id = q.pole[0], box = h('div', { class: 'tb-radky' }, telo), obnovy = [];
    const cti = () => Formular.rozdelHypotezy(CL.stav[v].t[id] || '');
    const zapis = (kdo, x) => { const r = cti(), m = r.find((y) => y.h === kdo); if (m) m.x = x; else r.push({ h: kdo, x }); r.sort((a, b) => (parseInt(a.h.slice(1), 10) || 0) - (parseInt(b.h.slice(1), 10) || 0)); CL.nastavText(v, id, Formular.slozHypotezy(r)); };
    let klic = '';
    function kresli() {
      const hy = hypotezy(v), spolecne = cti().some((r) => !r.h && r.x.trim());
      const radky = [...hy, ...(!hy.length || spolecne ? [{ h: '', x: '' }] : [])];
      const novy = JSON.stringify(radky);
      if (novy === klic) return;
      klic = novy; box.textContent = ''; obnovy.length = 0;
      radky.forEach((x, i) => {
        const d = h('div', { class: 'tb-test' }, box);
        if (x.h) h('p', { class: 'tb-hypoteza', text: `${hy.length > 1 ? `${x.h}: ` : ''}${CL.zkrat(x.x.replace(/\s+/g, ' '), 130)}` }, d);
        else if (hy.length) h('p', { class: 'tb-hypoteza', text: 'Společné pro všechny hypotézy' }, d);
        obnovy.push(psani(d, { id: i ? null : id, radku: 2, popis: `${nadpis(v, q)} ${x.h}`, zastupny: 'test nebo model a proměnné v něm', cti: () => (cti().find((r) => r.h === x.h) || { x: '' }).x, zapis: (t) => zapis(x.h, t) }).obnov);
      });
      priklad(box, prvek(v, id), v);
    }
    kresli();
    let zohl = null;
    if (q.pole[1] && vidi(v, q.pole[1])) {
      const d = h('div', { class: 'tb-cast tb-input' }, telo), kid = q.pole[1];
      h('label', { class: 'tb-popisek', id: `${hid}-k`, text: 'Kontroluji (podle DAGu)' }, d);
      const p = psani(d, { id: kid, radku: 1, jednoradek: true, popsano: `${hid}-k`, cti: () => CL.stav[v].t[kid] || '', zapis: (t) => CL.nastavText(v, kid, t) }), navrhy = h('div', { class: 'tb-navrhy' }, d);
      zohl = () => {
        p.obnov(); navrhy.textContent = '';
        if (text(v, kid)) return;
        for (const s of sady[v] || []) { const b = h('button', { type: 'button', class: 'tb-navrh', text: `Doplnit: ${s}` }, navrhy); b.addEventListener('click', () => { CL.nastavText(v, kid, s); p.el.focus(); }); }
      };
      zohl();
    }
    return () => { kresli(); obnovy.forEach((f) => f()); if (zohl) zohl(); };
  }

  // ---------- DAG ----------
  const sady = {}, rozbory = {};              // verze → sady ke kontrole a rozbor z DAGitty
  /** Model DAGu { uzly, sipky, X, Y } nebo null (prázdný kód dá prázdný model, nečitelný nebo velký null). */
  function model(v) {
    const m = DoplnitDag.zKodu(CL.stav[v].g);
    if (m.chyba || m.velky) return null;
    m.X = m.uzly.filter((u) => u.role.has('exposure'));
    m.Y = m.uzly.filter((u) => u.role.has('outcome') && !u.role.has('exposure'));
    m.jine = m.uzly.filter((u) => !m.X.includes(u) && !m.Y.includes(u));
    return m;
  }
  /** Dá se nakreslit jednoduše? Jeden prediktor, jedna závislá proměnná a věci, ze kterých šipky vedou jen do nich. */
  const jednoduchy = (m) => m.X.length === 1 && m.Y.length === 1 && m.jine.length <= 9 && m.sipky.every((s) => s.op === '->' && (s.a === m.X[0] ? s.b === m.Y[0] : m.jine.includes(s.a) && (s.b === m.X[0] || s.b === m.Y[0])));
  let citac = 0;
  /** Zkrácení názvů do obrázku; když by po něm dva vypadaly stejně, zkrátí se uprostřed. */
  function zkratky(uzly, delka) {
    const konec = (t) => (t.length > delka ? t.slice(0, delka - 1).trimEnd() + '…' : t), vse = uzly.map((u) => velke(citelne(u.n)));
    return (t) => (t.length > delka && vse.some((x) => x !== t && konec(x) === konec(t)) ? `${t.slice(0, Math.floor(delka / 2) - 1).trimEnd()}…${t.slice(-Math.ceil(delka / 2) + 1).trimStart()}` : konec(t));
  }
  function dagObrazek(m, novy) {
    const uz = innerWidth < 701, naRadek = uz ? 2 : 3, n = m.jine.length, radku = Math.ceil(n / naRadek), W = uz ? 390 : 600, stejne = m.jine.every((u) => [m.X[0], m.Y[0]].every((c) => m.sipky.some((q) => q.a === u && q.b === c) === m.sipky.some((q) => q.a === m.jine[0] && q.b === c))),
      H = radku > 1 && stejne ? radku * 62 + (uz ? 212 : 128) : (uz ? 216 : 170) + Math.max(1, radku) * 62, delka = uz ? 19 : 21;
    const zkrat = zkratky(m.uzly, delka), fs = uz ? 16 : 17, vys = uz ? 40 : 44, sir = (t) => zkrat(t).length * fs * 0.56 + (uz ? 24 : 30);
    const nx = velke(citelne(m.X[0].n)), ny = velke(citelne(m.Y[0].n)), zn = `tb-s${++citac}`;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'tb-dag', role: 'img', 'aria-label': `${nx} vede k: ${ny}. Další vlivy: ${m.jine.map((u) => citelne(u.n)).join(', ') || 'zatím žádné'}.` });
    s.dataset.uzlu = String(n);
    const defs = svg('defs', {}, s);
    for (const [id, tr] of [[zn, ''], [`${zn}h`, 'hl']]) svg('path', { d: 'M0 0L10 5L0 10z', class: `hrot ${tr}` }, svg('marker', { id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 16, markerHeight: 16, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, defs));
    const X = { x: (uz ? 6 : 20) + sir(nx) / 2, y: H - vys / 2 - (uz ? 92 : 8), w: sir(nx) }, Y = { x: W - (uz ? 6 : 20) - sir(ny) / 2, y: H - vys / 2 - 8, w: sir(ny) };
    const U = m.jine.map((u, i) => ({ u, i, r: Math.floor(i / naRadek), t: velke(citelne(u.n)), w: sir(citelne(u.n)) }));
    for (let r = 0; r < radku; r++) { const R = U.filter((p) => p.r === r), mez = (W - R.reduce((a, p) => a + p.w, 0)) / (R.length + 1); let x = mez; R.forEach((p) => { p.x = x + p.w / 2; p.y = 26 + r * 62; x += p.w + mez; }); }
    const hrana = (a, b, tr, zp) => {
      const dx = b.x - a.x, dy = b.y - a.y, kraj = (p) => Math.min(Math.abs((p.w / 2 + 5) / (dx || 1e-6)), Math.abs((vys / 2 + 5) / (dy || 1e-6))), ta = kraj(a), tb = kraj(b);
      svg('path', { d: `M${a.x + dx * ta} ${a.y + dy * ta}L${b.x - dx * tb} ${b.y - dy * tb}`, class: `hrana ${tr}`, 'marker-end': `url(#${zn}${tr === 'hlavni' ? 'h' : ''})`, pathLength: tr === 'nemerim' ? 40 : 1 }, s).style.setProperty('--zp', `${zp}ms`);
    };
    const uzel = (p, t, tr, zp) => { const g = svg('g', { class: `uzel ${tr}` }, s); g.style.setProperty('--zp', `${zp}ms`); g.style.transformOrigin = `${p.x}px ${p.y}px`; svg('rect', { x: p.x - p.w / 2, y: p.y - vys / 2, width: p.w, height: vys, rx: vys / 2 }, g); svg('text', { x: p.x, y: p.y + fs * 0.35, 'text-anchor': 'middle', 'font-size': fs }, g).textContent = zkrat(t); };
    const cas = (i) => (novy === undefined ? 300 + i * 160 : novy === m.jine[i] ? 120 : -9999), vede = (a, b) => m.sipky.some((q) => q.a === a && q.b === b);
    if (vede(m.X[0], m.Y[0])) hrana(X, Y, 'hlavni', novy === undefined ? 150 : -9999);
    if (radku > 1 && stejne) {
      // víc řad se stejnými šipkami: jeden rámeček a z něj šipky, aby šipky nevedly přes cizí názvy
      const box = { x: W / 2, y: 26 + ((radku - 1) * 62) / 2, w: W - 8 }, vyska = (radku - 1) * 62 + vys + 10;
      svg('rect', { x: 4, y: box.y - vyska / 2, width: W - 8, height: vyska, rx: 26, class: 'ramec' }, s);
      for (const [c, zp] of [[X, 120], [Y, 200]]) if (vede(U[0].u, c === X ? m.X[0] : m.Y[0])) { const dole = { x: c === X ? Math.max(60, c.x - 10) : Math.min(W - 60, c.x + 10), y: box.y + vyska / 2 + 3 }; svg('path', { d: `M${dole.x} ${dole.y}L${c.x} ${c.y - vys / 2 - 5}`, class: 'hrana', 'marker-end': `url(#${zn})`, pathLength: 1 }, s).style.setProperty('--zp', `${novy === undefined ? zp : -9999}ms`); }
    } else U.forEach((p) => { const tr = p.u.role.has('latent') ? 'nemerim' : 'merim'; if (vede(p.u, m.X[0])) hrana(p, X, tr, cas(p.i) + 120); if (vede(p.u, m.Y[0])) hrana(p, Y, tr, cas(p.i) + 200); });
    uzel(X, nx, 'x', novy === undefined ? 0 : -9999); uzel(Y, ny, 'y', novy === undefined ? 80 : -9999);
    U.forEach((p) => uzel(p, p.t, p.u.role.has('latent') ? 'nemerim' : 'merim', cas(p.i)));
    return s;
  }
  /** DAG s mediátory, výběrem nebo víc prediktory: místa podle souřadnic v kódu, stejný vzhled jako jednoduchý. */
  function dagObecny(m) {
    const uz = innerWidth < 701, W = uz ? 390 : 640, fs = uz ? 15 : 16.5, vys = uz ? 36 : 40, delka = uz ? 17 : 22, zkrat = zkratky(m.uzly, delka);
    const xs = m.uzly.map((u) => u.pos[0]), ys = m.uzly.map((u) => u.pos[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), sx = Math.max(...xs) - x0 || 1, sy = Math.max(...ys) - y0 || 1;
    const urovni = new Set(ys.map((y) => Math.round(((y - y0) / sy) * 8))).size, H = Math.max(180, Math.min(400, urovni * 66 + 20));
    const U = new Map(m.uzly.map((u) => { const t = zkrat(velke(citelne(u.n))), w = t.length * fs * 0.56 + 26; return [u, { t, w, x: w / 2 + 4 + ((u.pos[0] - x0) / sx) * (W - w - 8), y: vys / 2 + 4 + ((u.pos[1] - y0) / sy) * (H - vys - 8) }]; }));
    const P = [...U.values()];
    for (let krok = 0; krok < 60; krok++) {                            // rámečky, které se překrývají, se odsunou svisle
      let hnuto = false;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j], dy = b.y - a.y;
        if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 8 && Math.abs(dy) < vys + 10) { const d = (vys + 10 - Math.abs(dy)) / 2 + 0.5, s = dy >= 0 ? 1 : -1; a.y -= d * s; b.y += d * s; hnuto = true; }
      }
      if (!hnuto) break;
    }
    const nahore = Math.min(...P.map((p) => p.y)) - vys / 2 - 4, vyska = Math.max(...P.map((p) => p.y)) + vys / 2 + 4 - nahore, zn = `tb-s${++citac}`;
    const s = svg('svg', { viewBox: `0 ${nahore} ${W} ${vyska}`, class: 'tb-dag', role: 'img', 'aria-label': `DAG: ${m.sipky.map((e) => `${citelne(e.a.n)} ${e.op} ${citelne(e.b.n)}`).join(', ')}` }), defs = svg('defs', {}, s);
    for (const [id, tr] of [[zn, ''], [`${zn}h`, 'hl']]) svg('path', { d: 'M0 0L10 5L0 10z', class: `hrot ${tr}` }, svg('marker', { id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 14, markerHeight: 14, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, defs));
    for (const e of m.sipky) {
      const a = U.get(e.a), b = U.get(e.b), dx = b.x - a.x, dy = b.y - a.y, kraj = (p) => Math.min(Math.abs((p.w / 2 + 5) / (dx || 1e-6)), Math.abs((vys / 2 + 5) / (dy || 1e-6))), ta = kraj(a), tb = kraj(b), hl = m.X.includes(e.a) && m.Y.includes(e.b), hrot = `url(#${zn}${hl ? 'h' : ''})`;
      if (ta + tb >= 1) continue;
      const latent = e.a.role.has('latent') || e.op === '<->';
      svg('path', { d: `M${a.x + dx * ta} ${a.y + dy * ta}L${b.x - dx * tb} ${b.y - dy * tb}`, class: `hrana ${hl ? 'hlavni' : latent ? 'nemerim' : ''}`, pathLength: latent && !hl ? 40 : 1, 'marker-end': ['->', '<->', '@->'].includes(e.op) ? hrot : null, 'marker-start': e.op === '<->' ? hrot : null }, s);
    }
    for (const [u, p] of U) {
      const g = svg('g', { class: `uzel ${m.X.includes(u) ? 'x' : m.Y.includes(u) ? 'y' : u.role.has('selected') ? 'vyber' : u.role.has('latent') ? 'nemerim' : 'merim'}` }, s);
      svg('rect', { x: p.x - p.w / 2, y: p.y - vys / 2, width: p.w, height: vys, rx: vys / 2 }, g); svg('text', { x: p.x, y: p.y + fs * 0.35, 'text-anchor': 'middle', 'font-size': fs }, g).textContent = p.t;
    }
    return s;
  }
  /** Malý DAG bez popisků do karty. */
  function dagMaly(m) {
    const s = svg('svg', { viewBox: '0 0 300 190', class: 'tb-dag maly', 'aria-hidden': 'true' }), X = [46, 150], Y = [254, 150], R = 28, v = m.jine.slice(0, 4);
    const cara = (a, b, tr) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / d, y = (b[1] - a[1]) / d; svg('path', { d: `M${a[0] + x * (R + 4)} ${a[1] + y * (R + 4)}L${b[0] - x * (R + 14)} ${b[1] - y * (R + 14)}m${-x * 9 - y * 9} ${-y * 9 + x * 9}l${x * 9 + y * 9} ${y * 9 - x * 9}l${-x * 9 + y * 9} ${-y * 9 - x * 9}`, class: `cara ${tr}` }, s); };
    cara(X, Y, 'hl');
    v.forEach((u, i) => { const p = [300 * (i + 1) / (v.length + 1), 36], vede = (a, b) => m.sipky.some((q) => q.op === '->' && a.includes(q.a) && b.includes(q.b)); if (vede([u], m.X)) cara(p, X, ''); if (vede(m.X, [u])) cara(X, p, ''); if (vede([u], m.Y)) cara(p, Y, ''); if (vede(m.Y, [u])) cara(Y, p, ''); svg('circle', { cx: p[0], cy: p[1], r: R, class: u.role.has('latent') ? 'nemerim' : 'merim' }, s); });
    for (const p of [X, Y]) svg('circle', { cx: p[0], cy: p[1], r: R, class: 'xy' }, s);
    return s;
  }
  /** Jména napsaná do začátku grafu, dokud z nich graf není: { v, i id listu, a, b }. */
  let zacatekGrafu = null;
  function poleDag(telo, v, q, hid) {
    const misto = h('div', { class: 'tb-platno' }, telo), zacatek = h('form', { class: 'tb-dvojice' }, telo), pod = h('div', { class: 'tb-podgraf' }, telo), zprava = h('p', { class: 'tb-zprava', 'aria-live': 'polite' }, telo), akce = h('div', { class: 'tb-akce' }, telo);
    let uprava = false, pridana = '';
    // prázdný DAG: nejdřív prediktor a závislá proměnná
    const zv = [['tb-dx', 'Co má vliv', 'třeba čas na Instagramu'], ['tb-dy', 'Na co', 'třeba depresivní symptomy']].map(([id, t, z], i) => {
      if (i) h('span', { class: 'tb-spoj', 'aria-hidden': 'true' }, zacatek).appendChild(CL.ikona('sipkaVpravo'));
      const d = h('div', {}, zacatek); h('label', { class: 'tb-popisek', for: id, text: t }, d); return h('input', { type: 'text', id, maxlength: 60, placeholder: z, autocomplete: 'off', 'data-id': i ? null : q.pole[0] }, d);
    });
    const nakreslit = h('button', { type: 'submit', class: 'tb-druhe', text: 'Nakreslit' }, zacatek);
    const i = CL.stav[v].i || '';
    if (zacatekGrafu && zacatekGrafu.v === v && (zacatekGrafu.i === i || !zacatekGrafu.i) && !CL.stav[v].g) { zv[0].value = zacatekGrafu.a; zv[1].value = zacatekGrafu.b; }
    zacatek.addEventListener('input', () => { if (!uprava) zacatekGrafu = { v, i: CL.stav[v].i || '', a: zv[0].value, b: zv[1].value }; });
    const cisty = (t) => t.replace(/["\\<>\s]+/g, ' ').trim();
    const uloz = (m, novy) => { posl = novy; CL.nastavDag(v, DoplnitDag.doKodu(m)); kresli(); };
    const uzel = (n, role) => ({ id: `t${++citac}`, n, role: new Set(role), pos: null, auto: true });
    zacatek.addEventListener('submit', (e) => {
      e.preventDefault();
      const [a, b] = zv.map((x) => cisty(x.value));
      if (!a || !b) { (a ? zv[1] : zv[0]).focus(); return; }
      if (bezHacku(a) === bezHacku(b)) { zprava.textContent = 'Napište dvě různé proměnné.'; zv[1].focus(); return; }
      const m = model(v) || { typ: 'dag', uzly: [], sipky: [], X: [], Y: [] };
      if (uprava) {                                                   // přejmenování hlavních proměnných, šipky zůstanou
        const [x, y] = [m.X[0], m.Y[0]];
        if (m.uzly.some((u) => u !== x && u !== y && [a, b].some((n) => bezHacku(u.n) === bezHacku(n)))) { zprava.textContent = 'Takhle se už jmenuje jiná proměnná v grafu.'; return; }
        x.n = a; y.n = b; uprava = false; klic = null; uloz(m); pod.querySelector('input').focus(); return;
      }
      const x = m.uzly.find((u) => bezHacku(u.n) === bezHacku(a)) || uzel(a, []), y = m.uzly.find((u) => bezHacku(u.n) === bezHacku(b)) || uzel(b, []);
      x.role.add('exposure'); y.role.add('outcome');
      for (const u of [x, y]) if (!m.uzly.includes(u)) { m.uzly.push(u); DoplnitDag.umisti(m, u, x, y); }
      if (!m.sipky.some((s) => s.a === x && s.b === y)) m.sipky.push({ a: x, b: y, op: '->' });
      zacatekGrafu = null;
      uloz(m);
      const vst = pod.querySelector('input'); if (vst) vst.focus();
    });
    // hotový DAG: štítky a přidání další proměnné
    const f = h('form', { class: 'tb-pridat' }, pod), stitky = h('div', { class: 'tb-stitky' }, pod);
    const vst = h('input', { type: 'text', maxlength: 60, placeholder: 'třeba osamělost', 'aria-label': 'Další proměnná', autocomplete: 'off', 'data-id': q.pole[0] }, f);
    h('button', { type: 'submit', class: 'tb-druhe', text: 'Přidat' }, f);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = cisty(vst.value), m = model(v);
      if (!n || !m) { vst.focus(); return; }
      if (m.uzly.some((u) => bezHacku(u.n) === bezHacku(n))) { zprava.textContent = `„${n}“ už v grafu je.`; vst.select(); return; }
      const u = uzel(n, ['latent']), nahodne = DagEditor.vstupZListu(v).nahodne;
      m.uzly.push(u);
      for (const c of [...(nahodne ? [] : m.X.slice(0, 1)), ...m.Y.slice(0, 1)]) m.sipky.push({ a: u, b: c, op: '->' });
      DoplnitDag.umisti(m, u, m.X[0], m.Y[0]);
      vst.value = ''; pridana = n;
      uloz(m, n);
      vst.focus();
    });
    let posl, klic = null;
    function kresli() {
      const m = model(v), kod = CL.stav[v].g || '';
      const ma2 = !!m && m.X.length > 0 && m.Y.length > 0;
      if (!ma2) uprava = false;
      zacatek.hidden = !m || (ma2 && !uprava); nakreslit.textContent = uprava ? 'Uložit' : 'Nakreslit';
      misto.hidden = !kod || (!!m && !ma2 && !m.uzly.length); pod.hidden = !ma2;
      if (klic === kod) return;
      klic = kod; misto.textContent = ''; if (uprava) misto.hidden = pod.hidden = true; stitky.textContent = '';
      if (kod && m && ma2 && jednoduchy(m)) misto.appendChild(dagObrazek(m, posl === undefined ? undefined : m.jine.find((u) => u.n === posl) || null));
      else if (kod && m && m.uzly.length && m.uzly.length <= 14 && m.uzly.every((u) => u.pos)) misto.appendChild(dagObecny(m));
      else if (kod) { const r = Dag.parse(kod); if (r.graf) { const s = svg('svg', { class: 'tb-dag slozity', role: 'img', 'aria-label': `DAG: ${r.graf.hrany.map((x) => `${x.a} ${x.op} ${x.b}`).join(', ')}` }, misto); Dag.render(s, r.graf, 640, 300, { web: true }); } }
      posl = null;
      if (ma2) for (const u of m.jine) {
        const latent = u.role.has('latent'), st = h('span', { class: 'tb-stitek' + (u.role.has('selected') ? ' vyber' : latent ? '' : ' ano') }, stitky), jm = velke(citelne(u.n));
        const b = h('button', { type: 'button', 'aria-pressed': String(!latent), 'aria-label': `${jm}: ${latent ? 'neměřím' : 'měřím'}` }, st);
        h('b', { text: jm }, b); h('span', { text: latent ? 'neměřím' : 'měřím' }, b);
        if (u.role.has('selected')) { b.disabled = true; b.lastChild.textContent = 'výběr do studie'; b.removeAttribute('aria-pressed'); b.setAttribute('aria-label', `${jm}: výběr do studie`); }
        b.addEventListener('click', () => { const m2 = model(v), x = m2.uzly.find((y) => y.n === u.n); if (latent) x.role.delete('latent'); else { x.role.add('latent'); x.role.delete('adjusted'); } uloz(m2, null); const t = [...stitky.children].find((y) => y.dataset.n === u.n); if (t) t.firstChild.focus(); });
        st.dataset.n = u.n;
        const k = h('button', { type: 'button', class: 'tb-krizek', 'aria-label': `Odebrat: ${jm}`, text: '×' }, st);
        k.addEventListener('click', () => { const vrat = CL.najednou(v, () => { const m2 = model(v), x = m2.uzly.find((y) => y.n === u.n); m2.uzly = m2.uzly.filter((y) => y !== x); m2.sipky = m2.sipky.filter((s) => s.a !== x && s.b !== x); if (pridana === u.n) pridana = ''; uloz(m2, null); }); vst.focus(); CL.zprava(`${jm}: odebráno z grafu.`, false, { text: 'Vrátit zpět', fn: vrat }); });
      }
      veta();
    }
    const seznamSlov = (a) => a.map((x) => male(citelne(typeof x === 'string' ? x : x.n))).join(', ');
    function tlacitko(t, fn) { const b = h('button', { type: 'button', class: 'tb-tiche', text: t }, akce); b.addEventListener('click', fn); }
    function veta() {
      const m = model(v), r = rozbory[v], S = sady[v] || [];
      akce.textContent = '';
      if (m && m.X.length && m.Y.length && !uprava) nabidni(m);
      if (!CL.stav[v].g) { zprava.textContent = ''; return; }
      if (!m) { zprava.textContent = 'Tento graf je na náhled moc velký. Upravte ho v editoru DAGitty.'; return; }
      if (!m.X.length || !m.Y.length) { zprava.textContent = m.uzly.length ? 'V grafu ještě není označené, co má vliv a na co.' : ''; return; }
      if (!m.jine.length) { zprava.textContent = nahodne(v) ? 'Napište, co dalšího výsledek hodně ovlivňuje.' : 'Napište aspoň jednu věc, která může ovlivňovat obě proměnné.'; return; }
      const d = r && r.dvojice.find((x) => x.x === m.X[0].n && x.y === m.Y[0].n), vede = (a, b) => m.sipky.some((s) => s.op === '->' && s.a === a && s.b === b);
      const jenY = m.jine.filter((u) => !u.role.has('selected') && vede(u, m.Y[0]) && !vede(u, m.X[0]) && !vede(m.X[0], u));
      if (r && r.stav === 'cyklus') { zprava.textContent = 'Šipky vedou dokola, opravte je nástrojem Doplnit DAG.'; return; }
      if (!d) { zprava.textContent = ''; return; }
      if (d.smer === 'y-x') { zprava.textContent = 'Šipka vede od výsledku k tomu, co na něj má působit. Směr opravíte nástrojem Doplnit DAG.'; return; }
      zprava.textContent = [S.length ? `V analýze zohledněte: ${seznamSlov(S[0].split(', '))}.` : '',
        d.castecna && d.castecna.nemerene.length ? `Výsledek může zkreslit, co neměříte: ${seznamSlov(d.castecna.nemerene)}. Napište to do limitů práce.` : '',
        d.M.length ? `Mezi obojím leží: ${seznamSlov(d.M)}. Pro celkový vliv to nekontrolujte.` : '',
        d.vyberZkresluje ? `Výsledek může zkreslit i to, kdo se do studie dostane (${seznamSlov(d.vyber)}).` : '',
        nahodne(v) && jenY.length ? 'Co je tu navíc, výsledek nezkreslí. Když to změříte před začátkem, zachytíte menší efekt.' : ''].filter(Boolean).join(' ');
    }
    /** Jednoduché opravy grafu na jedno kliknutí; všechno ostatní umí Doplnit DAG. */
    function nabidni(m) {
      const [x, y] = [m.X[0], m.Y[0]], vede = (a, b) => m.sipky.some((s) => s.op === '->' && s.a === a && s.b === b), nah = nahodne(v);
      const u = m.jine.find((q) => q.n === pridana), doX = m.jine.filter((q) => vede(q, x)), jenY = m.jine.filter((q) => !q.role.has('selected') && vede(q, y) && !vede(q, x) && !vede(x, q));
      const zmen = (fn) => { const m2 = model(v), najdi = (q) => m2.uzly.find((z) => z.n === q.n); fn(m2, najdi); pridana = ''; uloz(m2, null); vst.focus(); };
      if (!nah && u && vede(u, x) && vede(u, y)) tlacitko(`${velke(citelne(u.n))} leží mezi nimi (mediátor)`, () => zmen((m2, n) => { for (const s of m2.sipky) if (s.a === n(u) && s.b === n(x)) { s.a = n(x); s.b = n(u); delete s.pos; } }));
      if (nah && doX.length) tlacitko('Odebrat šipky, které vedou do náhodně přidělené podmínky', () => zmen((m2, n) => { m2.sipky = m2.sipky.filter((s) => !(s.b === n(x) && doX.some((q) => n(q) === s.a))); }));
      if (!nah && jenY.length) tlacitko(`${velke(seznamSlov(jenY))}: přidat šipku i k první proměnné`, () => zmen((m2, n) => { for (const q of jenY) m2.sipky.push({ a: n(q), b: n(x), op: '->' }); }));
      tlacitko('Změnit hlavní proměnné', () => { uprava = true; zv[0].value = citelne(x.n); zv[1].value = citelne(y.n); klic = null; kresli(); zv[0].focus(); });
    }
    kresli();
    const obnovGraf = () => { kresli(); veta(); };
    const vyplneny = () => !uprava && !CL.stav[v].g && zv.every((x) => cisty(x.value));
    obnovGraf.rozepsano = vyplneny;
    /** Co je napsané a ještě ne v grafu, se při odchodu z otázky dopíše. Vrátí true, když se graf změnil. */
    obnovGraf.dopis = () => {
      const g = CL.stav[v].g;
      if (vyplneny()) zacatek.requestSubmit(); else if (g && !uprava && cisty(vst.value)) f.requestSubmit();
      return CL.stav[v].g !== g;
    };
    return obnovGraf;
  }

  // ---------- velikost efektu a počet lidí ----------
  function dav(canvas) {
    let ted = 0, cil = 0, raf = 0;
    const kresli = () => {
      const d = devicePixelRatio || 1, w = canvas.clientWidth, v = canvas.clientHeight;
      if (!w) return;
      if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(v * d); }
      const c = canvas.getContext('2d'), st = getComputedStyle(canvas), barvy = [1, 2, 3].map((i) => st.getPropertyValue(`--lid${i}`).trim() || '#555');
      c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, v);
      const n = Math.max(1, ted, cil);
      let b = Math.min(26, Math.sqrt((w * v) / n / 1.25)), sl = Math.max(1, Math.floor(w / b));
      while (Math.ceil(n / sl) * b * 1.25 > v) { b *= 0.97; sl = Math.max(1, Math.floor(w / b)); }
      for (let i = 0; i < Math.round(ted); i++) {
        const x = ((i % sl) + 0.5) * b + (w - sl * b) / 2, y = Math.floor(i / sl) * b * 1.25 + b * 0.62;
        c.fillStyle = barvy[(i * 7 + Math.floor(i / 5)) % 3];
        c.beginPath(); c.arc(x, y - b * 0.2, b * 0.19, 0, 7); c.fill();
        c.beginPath(); c.arc(x, y + b * 0.4, b * 0.33, Math.PI, 0); c.fill();
      }
    };
    const krok = () => { ted += (cil - ted) * 0.18; if (Math.abs(cil - ted) < 0.6) ted = cil; kresli(); raf = ted === cil ? 0 : requestAnimationFrame(krok); };
    if (window.ResizeObserver) new ResizeObserver(kresli).observe(canvas);
    return (n) => { cil = Math.min(n, 3000); if (klid.matches) { ted = cil; kresli(); } else if (!raf) raf = requestAnimationFrame(krok); };
  }
  function poleSila(telo, v, q, hid) {
    const [idEf, idZdroj, idN] = q.pole, tahlo = h('div', { class: 'tb-tahlo' }, telo), slovy = h('div', { class: 'tb-cast', hidden: true }, telo);
    const pos = h('input', { type: 'range', 'aria-labelledby': hid, 'data-id': idEf }, h('div', { class: 'tb-posuv' }, tahlo));
    const kraje = h('div', { class: 'tb-kraje' }, tahlo); h('span', { text: 'malý' }, kraje); h('span', { text: 'velký' }, kraje);
    const cteni = h('p', { class: 'tb-cteni' }, tahlo), er = h('b', {}, cteni), mez = h('span', {}, cteni), lidi = h('div', { class: 'tb-lidi' }, tahlo), kolik = h('p', { class: 'tb-kolik' }, lidi), enko = h('strong', {}, kolik), enkoT = h('span', {}, kolik);
    const nakresli = dav(h('canvas', { class: 'tb-dav', 'aria-hidden': 'true' }, lidi));
    const prepni = h('p', { class: 'tb-zprava', hidden: true }, tahlo);
    // vlastní zápis: efekt v jiné míře, víc efektů nebo počet, který je daný předem
    h('label', { class: 'tb-popisek', id: `${hid}-e`, text: 'Velikost efektu' }, slovy);
    const pe = psani(slovy, { radku: 1, jednoradek: true, popsano: `${hid}-e`, cti: () => CL.stav[v].t[idEf] || '', zapis: (t) => CL.nastavText(v, idEf, t) });
    const dole = h('div', { class: 'tb-dole' }, telo), dz = h('div', { class: 'tb-cast' }, dole), dn = h('div', { class: 'tb-cast tb-kratke' }, dole);
    h('label', { class: 'tb-popisek', id: `${hid}-z`, text: 'Z čeho to víte' }, dz);
    const pz = psani(dz, { id: idZdroj, radku: 1, popsano: `${hid}-z`, zastupny: 'metaanalýza nebo podobná studie, autoři a rok', cti: () => CL.stav[v].t[idZdroj] || '', zapis: (t) => CL.nastavText(v, idZdroj, bezRadku(t)) });
    h('label', { class: 'tb-popisek', id: `${hid}-n`, text: (q.popisky || {})[idN] || 'Kolik lidí plánuji' }, dn);
    for (const [kam, a] of [[slovy, idEf], [dz, idZdroj], [dn, idN]]) komentovat(kam, v, a);
    const pn = psani(dn, { id: idN, jednoradek: true, cislo: true, popsano: `${hid}-n`, cti: () => CL.stav[v].t[idN] || '', zapis: (t) => CL.nastavText(v, idN, t) });
    const pozn = h('p', { class: 'tb-zprava', 'aria-live': 'polite' }, telo);
    let s = null, tahne = false;
    function ukaz(x, zapsane) {
      const r = Sila.vypocetMapy(v, x);
      er.textContent = zapsane ? `${s.symbol} = ${N.cislo(x)}` : '';
      const kde = Sila.kratkeUmisteni(s.typ, x, r.d);
      mez.textContent = zapsane ? kde.t : 'Posuňte jezdec na efekt, který čekáte.';
      enko.textContent = zapsane && r.n ? String(r.n) : '?';
      enkoT.textContent = zapsane && r.n ? `${r.n < 5 ? 'lidé jsou' : 'lidí je'} potřeba${r.d.test === 't2' && r.r.nTotal === 2 * r.r.n ? `, ${r.r.n} v každé skupině` : r.d.test === 'anova' ? `, ${r.r.n} v každé skupině` : ''}` : 'lidí je potřeba';
      kolik.title = 'Při síle testu 80 % a hladině α = 0,05';
      pos.setAttribute('aria-valuetext', zapsane ? `${s.symbol} = ${N.cislo(x)}, je potřeba ${r.n} lidí` : 'zatím nevybráno');
      pos.style.setProperty('--p', `${((x - s.rozsah[0]) / (s.rozsah[1] - s.rozsah[0])) * 100}%`);
      nakresli(zapsane && r.n ? r.n : 0);
      const plan = parseInt(text(v, idN), 10);
      pozn.textContent = !zapsane || !r.n ? '' : plan && plan < r.n ? `V plánu máte ${CL.tvar(plan, 'člověka', 'lidi', 'lidí')}, na tento efekt je potřeba aspoň ${r.n}.` : kde.velky && !text(v, idZdroj) ? 'Tak velké efekty jsou v psychologii méně časté, uveďte k nim zdroj.' : '';
    }
    function obnov() {
      s = Sila.proMapu(v);
      tahlo.hidden = s.jinak; slovy.hidden = !s.jinak;
      pe.obnov(); pz.obnov(); pn.obnov();
      if (s.jinak) { pozn.textContent = s.rezim ? 'Počet lidí je daný předem, výpočet je v kalkulačce.' : 'Efekt je zapsaný jinou mírou, výpočet je v kalkulačce.'; return; }
      if (tahne) return;
      [pos.min, pos.max, pos.step] = s.rozsah;
      const x = s.x === null ? (s.rozsah[0] + s.rozsah[1]) / 2 : Math.min(s.rozsah[1], Math.max(s.rozsah[0], s.x));
      pos.value = x;
      pos.classList.toggle('nevybrano', s.x === null);
      ukaz(s.x === null ? x : s.x, s.x !== null);
      prepni.hidden = !s.navrh; prepni.textContent = '';
      if (s.navrh) { prepni.append(`Podle designu ${s.navrh.proc}. `); const b = h('button', { type: 'button', class: 'tb-tiche', text: `Počítat s ${s.navrh.symbol}` }, prepni); b.addEventListener('click', () => { Sila.prepniMapu(v); pos.focus(); }); }
    }
    pos.addEventListener('input', () => { tahne = true; pos.classList.remove('nevybrano'); ukaz(+pos.value, true); });
    const zapisEf = () => { if (!tahne) return; tahne = false; Sila.zapisMapu(v, +pos.value); obnov(); };
    pos.addEventListener('change', zapisEf);
    // jezdec vrácený na výchozí místo nebo jen ťuknutý událost change nepošle
    pos.addEventListener('pointerdown', () => { tahne = tahne || pos.classList.contains('nevybrano'); });
    for (const u of ['pointerup', 'keyup', 'blur']) pos.addEventListener(u, () => setTimeout(zapisEf, 0));
    obnov();
    return obnov;
  }

  // ---------- čím se co měří ----------
  const KONTR = ' (kontrolovaná)';
  const [ZP_K, ZP_N, OST_K, OST_N] = ['ak5wy', '6x8dh', 'sfznq', 'axcqp'];
  const holy = (k) => k.replace(/\s*\((kontrolovaná|prediktor|závislá proměnná|jiná)\)\s*$/i, '').trim();
  function dvojiceZ(v, idK, idN2, zp) {
    const k = (CL.stav[v].t[idK] || '').split('\n').map((x) => x.trim()), n = (CL.stav[v].t[idN2] || '').split('\n').map((x) => x.trim());
    const konec = (a) => { let i = a.length; while (i && !a[i - 1]) i -= 1; return i; }, delka = Math.max(konec(k), konec(n));
    if (konec(n) > k.length && konec(n) > 1) return null;                                  // nástrojů je víc řádků než proměnných: text není po dvojicích
    return Array.from({ length: delka }, (_, i) => {
      const nazev = holy(k[i] || ''), t = n[i] || '', d = t.indexOf(':');
      return { zp, k: k[i] || '', n: nazev && d >= 0 && bezHacku(t.slice(0, d)) === bezHacku(nazev) ? t.slice(d + 1).trim() : t };
    });
  }
  /** Řádky [{ zp, k, n, zDagu }] z listu a k nim proměnné z DAGu, které v něm ještě nejsou; null = text polí nejde rozdělit na dvojice. */
  function mereni(v) {
    const a = dvojiceZ(v, ZP_K, ZP_N, true), b = dvojiceZ(v, OST_K, OST_N, false);
    if (!a || !b) return null;
    const vse = [...a, ...b], podm = Mereni.podminky(v);
    for (const u of Mereni.promenneDagu(v)) {
      const n = citelne(u.n), zp = u.role === 'zp';
      if (podm.includes(u.n) || vse.some((x) => { const p = bezHacku(holy(x.k) || x.n), r = bezHacku(n); return p && (p.includes(r) || r.includes(p)); })) continue;
      vse.push({ zp, k: velke(n) + (Mereni.roleZDagu(v, u) === 'kontr' ? KONTR : ''), n: '', zDagu: true });
    }
    if (!vse.some((x) => x.zp)) vse.unshift({ zp: true, k: '', n: '', zDagu: true });
    return [...vse.filter((x) => x.zp), ...vse.filter((x) => !x.zp)];
  }
  function poleMereni(telo, v, q, hid) {
    const box = h('div', { class: 'tb-mereni' }, telo);
    let r = null, klic = '';
    const ze = () => JSON.stringify([ZP_K, ZP_N, OST_K, OST_N].map((id) => CL.stav[v].t[id] || '').concat(CL.stav[v].g || '', [...CL.stav[v].c].sort().join()));
    const uloz = () => {
      CL.najednou(v, () => {
        for (const [zp, idK, idN2] of [[true, ZP_K, ZP_N], [false, OST_K, OST_N]]) {
          const x = r.filter((y) => y.zp === zp && (y.k.trim() || y.n.trim()) && !(y.zDagu && !y.n.trim()));
          CL.nastavText(v, idK, x.map((y) => y.k.trim()).join('\n'));
          CL.nastavText(v, idN2, x.some((y) => y.n.trim()) ? x.map((y) => (x.length > 1 && holy(y.k) ? `${holy(y.k)}: ${y.n.trim()}`.trim() : y.n.trim())).join('\n') : '');
        }
      }, 'mereni');
      klic = ze();
    };
    let dalsiZp = null;
    const ukazDalsi = () => { if (dalsiZp) dalsiZp.hidden = !r.filter((x) => x.zp).every((x) => x.k.trim() && x.n.trim()); };
    function kresli(fokus) {
      dalsiZp = null; r = mereni(v); klic = ze(); box.textContent = '';
      if (!r) { obycejne(); return; }
      for (const zp of [true, false]) {
        const sk = r.filter((x) => x.zp === zp);
        h('p', { class: 'tb-popisek', text: zp ? 'Závislá proměnná' : 'Prediktory a to, co kontrolujete' }, box);
        sk.forEach((x) => radek(x, sk));
        if (!sk.length && !zp && Mereni.podminky(v).length) h('p', { class: 'tb-napoveda', text: 'Podmínky experimentu se sem nepíšou, vytváříte je vy.' }, box);
        { const b = h('button', { type: 'button', class: 'tb-tiche', text: zp ? 'Přidat závislou proměnnou' : 'Přidat proměnnou' }, box); b.addEventListener('click', () => { const n = { zp, k: '', n: '' }; r.push(n); const d = radek(n, sk); b.before(d); d.querySelector('textarea').focus(); ukazDalsi(); }); if (zp) dalsiZp = b; }
      }
      ukazDalsi();
      if (fokus) { const e = box.querySelector(`[data-id="${fokus}"]`); if (e) e.focus(); }
    }
    function radek(x) {
      const d = h('div', { class: 'tb-dv' }, box);
      const k = psani(d, { radku: 1, popis: 'Co měřím', zastupny: 'co měřím', id: x.zp ? ZP_K : OST_K, cti: () => x.k, zapis: (t) => { x.k = bezRadku(t); x.zDagu = false; popis(); uloz(); ukazDalsi(); } }).el;
      h('span', { class: 'tb-spoj', 'aria-hidden': 'true' }, d).appendChild(CL.ikona('sipkaVpravo'));
      const n = psani(d, { radku: 1, zastupny: 'dotazník, test, vlastní otázka', id: x.zp ? ZP_N : OST_N, cti: () => x.n, zapis: (t) => { x.n = bezRadku(t); uloz(); ukazDalsi(); } }).el;
      for (const e of [k, n]) e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); const vse = [...box.querySelectorAll('textarea')]; (vse[vse.indexOf(e) + 1] || e).focus(); } });
      const popis = () => n.setAttribute('aria-label', `Čím měřím: ${holy(k.value) || 'tuto proměnnou'}`);
      popis();
      const pryc = h('button', { type: 'button', class: 'tb-krizek', 'aria-label': `Odebrat: ${holy(x.k) || 'řádek'}`, text: '×', hidden: !!x.zDagu }, d);
      pryc.addEventListener('click', () => { r = r.filter((y) => y !== x); const vrat = CL.najednou(v, uloz); if (x.n.trim()) CL.zprava('Řádek je odebraný.', false, { text: 'Vrátit zpět', fn: vrat }); kresli(); const f = box.querySelector('textarea'); if (f) f.focus(); });
      return d;
    }
    let obnovy = [];
    function obycejne() {
      obnovy = [];
      for (const id of [ZP_K, ZP_N, OST_K, OST_N]) {
        const o = h('div', { class: 'tb-cast' }, box); h('label', { class: 'tb-popisek', id: `${hid}-${id}`, text: prvek(v, id).t }, o);
        obnovy.push(psani(o, { id, radku: 2, popsano: `${hid}-${id}`, cti: () => CL.stav[v].t[id] || '', zapis: (t) => { CL.nastavText(v, id, t); klic = ze(); } }).obnov);
      }
    }
    kresli();
    return () => { if (ze() === klic) return; if (!r) { obnovy.forEach((f) => f()); klic = ze(); return; } const a = document.activeElement; kresli(box.contains(a) ? a.dataset.id : null); };
  }

  // ---------- počty a scénář ----------
  function poleCisla(telo, v, q) {
    const box = h('div', { class: 'tb-cisla' }, telo), obnovy = [], vidim = q.pole.filter((id) => vidi(v, id)), pruh = h('div', { class: 'tb-pruh', 'aria-hidden': 'true' }, telo);
    for (const id of vidim) { const d = h('div', {}, box); h('label', { class: 'tb-popisek', id: `tb-c-${id}`, text: (q.popisky || {})[id] || velke(prvek(v, id).t.replace(/\s*n?\s*=\s*$/, '')) }, d); obnovy.push(psani(d, { id, jednoradek: true, cislo: true, popsano: `tb-c-${id}`, cti: () => CL.stav[v].t[id] || '', zapis: (t) => CL.nastavText(v, id, t) }).obnov); }
    const obnov = () => {
      obnovy.forEach((f) => f());
      const c = vidim.map((id) => parseInt(text(v, id).replace(/\s/g, ''), 10)), a = c[0], z = c[vidim.length - 1];
      pruh.hidden = !(vidim.length > 1 && a > 0 && z >= 0 && z <= a);
      pruh.style.setProperty('--podil', pruh.hidden ? '0' : String(z / a));
    };
    obnov();
    return obnov;
  }
  function poleScenar(telo, v, q) {
    const box = h('div', { class: 'tb-radky' }, telo);
    let r = [];
    // do stavu jde kopie: s týmž objektem by nastavData další psaní nepoznala jako změnu a neuložila ho
    const uloz = () => { const o = r.filter((x) => x.q.trim() || x.d.trim()).map((x) => ({ ...x, v: [...(x.v || [])] })); CL.najednou(v, () => CL.nastavData(v, 's', o.length ? { ...(CL.stav[v].s || {}), o } : null), 'scenar'); };
    const nacti = () => { r = Scenar.nacti(v); if (!r.length) r = [{ q: '', d: '', v: [] }]; };
    const klic = (x) => JSON.stringify(x.filter((y) => y.q.trim() || y.d.trim()));
    function kresli(fokus) {
      box.textContent = '';
      r.forEach((x, i) => {
        const d = h('div', { class: 'tb-radek vic' }, box); h('span', { class: 'tb-h', 'aria-hidden': 'true', text: String(i + 1) }, d);
        psani(d, { id: i ? null : q.pole[0], radku: 1, popis: `Otázka ${i + 1}`, zastupny: i ? '' : 'Jak…? Co…? Vyprávějte mi o…', cti: () => x.q, zapis: (t) => { x.q = t; uloz(); } });
        const b = h('button', { type: 'button', class: 'tb-krizek', 'aria-label': `Odebrat otázku ${i + 1}`, text: '×', hidden: r.length < 2 }, d); b.addEventListener('click', () => { r.splice(i, 1); const vrat = CL.najednou(v, uloz); if (x.q.trim()) CL.zprava('Otázka je odebraná.', false, { text: 'Vrátit zpět', fn: vrat }); kresli(Math.max(0, i - 1)); });
      });
      const p = h('button', { type: 'button', class: 'tb-tiche', text: 'Přidat otázku' }, box); p.addEventListener('click', () => { r.push({ q: '', d: '', v: [] }); kresli(r.length - 1); });
      if (fokus !== undefined) box.querySelectorAll('textarea')[fokus].focus();
    }
    nacti(); kresli();
    return () => { if (klic(r) !== klic(Scenar.nacti(v))) { nacti(); kresli(); } };
  }

  // ---------- celá otázka ----------
  const TYPY = { hypotezy: poleHypotezy, testy: poleTesty, dag: poleDag, sila: poleSila, mereni: poleMereni, cisla: poleCisla, scenar: poleScenar };
  /** { el, obnov } jedné otázky; hid = id nadpisu. */
  function vykresli(v, q) {
    const el = h('div', { class: `tb-otazka tb-typ-${q.typ || 'pole'}` }), hid = 'tb-otazka-nadpis';
    const n = h('h2', { class: 'tb-ot', id: hid, tabindex: '-1', text: nadpis(v, q) }, el);
    const np = h('p', { class: 'tb-napoveda', text: napoveda(v, q), hidden: !napoveda(v, q) }, el);
    const telo = h('div', { class: 'tb-telo' }, el);
    const obnov = (TYPY[q.typ] || vykresliCasti)(telo, v, q, hid);
    obnov();
    const na = (q.nastroje || []).map((t) => Nastroje.podle(v, t)).filter(Boolean);
    if (na.length) { const d = h('div', { class: 'tb-nastroje' }, telo); for (const x of na) { const b = h('button', { type: 'button', class: 'tb-pomucka', text: x.tlacitko || x.text }, d); b.prepend(CL.ikona(x.ikona)); b.addEventListener('click', () => x.akce(v)); } }
    if (q.verze) { const b = h('button', { type: 'button', class: 'tb-druhe', text: 'Otevřít kvalitativní verzi' }, h('div', { class: 'tb-nastroje' }, telo)); b.addEventListener('click', () => CL.prepniVerzi(q.verze)); }
    const pole = [...telo.querySelectorAll('textarea, input[type=text]')].filter((e) => !e.closest('[hidden]'));
    return { el, jedinePole: pole.length === 1 && !pole[0].value && !telo.querySelector('input[type=checkbox], input[type=range]') ? pole[0] : null, vicPoli: !!telo.querySelector('.tb-kompole'), dopis: obnov.dopis || (() => false), rozepsano: obnov.rozepsano || (() => false),
      obnov: () => { const t = nadpis(v, q); if (n.textContent !== t) n.textContent = t; np.textContent = napoveda(v, q); np.hidden = !np.textContent; obnov(); } };
  }

  // ---------- krátce do karty ----------
  const jmenoVolby = (v, id) => { const n = O.nazvy[id]; return n ? n.p || n.t : prvek(v, id).t; };
  function kratce(v, q) {
    if (q.typ === 'scenar') { const n = Scenar.nacti(v).filter((x) => x.q.trim()); return n.length ? `${CL.tvar(n.length, 'otázka', 'otázky', 'otázek')}: ${n[0].q}` : ''; }
    if (q.typ === 'testy') { const t = Formular.rozdelHypotezy(CL.stav[v].t[q.pole[0]] || '').find((r) => r.x.trim()); return t ? t.x : ''; }
    if (q.typ === 'hypotezy') { const t = hypotezy(v); return t.length ? (t.length > 1 ? `${CL.tvar(t.length, 'hypotéza', 'hypotézy', 'hypotéz')}. ` : '') + t[0].x : ''; }
    for (const c of casti(q, v)) {
      if (c.druh === 'skupina') { const a = c.ids.filter((id) => ma(v, id)).map((id) => jmenoVolby(v, id)); if (a.length) return velke(a.join(', ')); } else if (c.druh === 'field' || c.druh === 'input') { if (text(v, c.ids[0])) return text(v, c.ids[0]); }
    }
    return '';
  }
  const IKONY_KARET = { otazka: 'otaznik', design: 'rozcestnik', experiment: 'vetve', cas: 'hodiny', validace: 'dokument', propojeni: 'nit', hypotezy: 'zapis', dag: 'dag', mereni: 'meritko', vzorek: 'lide', participanti: 'lide', analyza: 'krivka', etika: 'kontrola',
    zaznam: 'tabulka', vyklad: 'bublina', reflexivita: 'oko', sber: 'bublina', kvalita: 'nit', reserse: 'lupa', udaje: 'tabulka', dukazy: 'meritko', synteza: 'mapa', metaanalyza: 'kalkulacka', vyber: 'vetve', navrh: 'dokument' };
  function ikonaKarty(id) {
    const s = CL.ikona(IKONY_KARET[id] || 'dokument');
    if (IKONY_KARET[id] === 'lide') s.innerHTML = '<circle cx="8" cy="8" r="3.2"/><path d="M2 19.5c0-4 2.3-6.5 6-6.5s6 2.500 6 6.500"/><circle cx="17" cy="9" r="2.6"/><path d="M16 13.2c3.5-.4 6 1.8 6 5.8"/>';
    return s;
  }
  function pilulkyKarty(n, polozky) { const p = h('span', { class: 'tb-kpil' }, n); for (const [t, ano] of polozky) h('span', { class: ano ? null : 'ne', text: t }, p); }
  /** První číslo nebo rozpětí v textu: „10–12“; slovo podle posledního čísla. */
  const rozsah = (t) => { const m = t.match(/\d+(?:\s?\d{3})*(?:\s*(?:[-–]|až)\s*\d+)?/); return m ? m[0].replace(/\s*(?:[-–]|až)\s*/, '–') : ''; };
  const slovo = (m, a, b, c) => CL.tvar(parseInt(m.split('–').pop().replace(/\s/g, ''), 10), a, b, c).replace(/^\d+\s/, '');
  /** Co je na kartě vidět z odpovědí. */
  function nahled(v, k) {
    const n = h('span', { class: 'tb-kobsah' }), odp = k.otazky.filter((q) => stav(v, q) !== 'prazdna');
    if (!odp.length) { n.classList.add('nic'); n.appendChild(ikonaKarty(k.id)); return n; }
    if (k.id === 'dag') { const m = model(v); if (m && m.X.length) { n.appendChild(dagMaly(m)); h('span', { text: velke([...m.jine].map((u) => male(citelne(u.n))).join(', ')) }, n); return n; } }
    if (k.id === 'vzorek' || k.id === 'participanti') {
      const id = k.id === 'vzorek' ? '8zhyt' : 'g7yuk', m = rozsah(text(v, id));
      if (m) { h('span', { class: 'tb-kcislo' + (m.length > 5 ? ' delsi' : ''), text: m }, n); h('span', { text: [slovo(m, 'člověk', 'lidé', 'lidí'), k.id === 'vzorek' && text(v, '0qzhs')].filter(Boolean).join(', ') }, n); return n; }
    }
    if (k.id === 'zaznam' || k.id === 'vyber') { const id = v === 'p' ? 'co7wx' : v === 'q' ? 'fuw96' : ['4dluc', 'cy9xq', 'j034i', 'm7pgk', 'uqhub'].find((x) => text(v, x)) || 'ffgtd', m = rozsah(text(v, id)); if (m) { h('span', { class: 'tb-kcislo' + (m.length > 5 ? ' delsi' : ''), text: m }, n); const t = { fuw96: ['v analýze'], '4dluc': ['rozhovor', 'rozhovory', 'rozhovorů'], cy9xq: ['skupina', 'skupiny', 'skupin'], j034i: ['odpověď', 'odpovědi', 'odpovědí'], m7pgk: ['zařazený text', 'zařazené texty', 'zařazených textů'], uqhub: ['pozorování'], ffgtd: ['osloveno'], co7wx: ['zařazený článek', 'zařazené články', 'zařazených článků'] }[id]; h('span', { text: slovo(m, t[0], t[1] || t[0], t[2] || t[0]) }, n); return n; } }
    if (k.id === 'design') { const id = prvkyVolby(v, odp[0])[0]; if (id && O.nazvy[id]) n.appendChild(ikona(O.nazvy[id].i)); h('span', { text: kratce(v, odp[0]) }, n); return n; }
    if (k.id === 'mereni') { const r = mereni(v); if (r) { pilulkyKarty(n, r.filter((x) => x.k.trim() || x.n.trim()).slice(0, 5).map((x) => (x.n.trim() ? [CL.zkrat(x.n.replace(/\s*\(.*$/, ''), 26), true] : [`chybí: ${male(holy(x.k))}`, false]))); return n; } }
    if (k.id === 'etika') { pilulkyKarty(n, v === 'q' ? [['souhlas participantů', ma(v, 'yabxz')], ['pilotní sběr', ma(v, '79kj1')], ['uložení dat', !!text(v, 'a8hfc')]].filter((_, i) => vidi(v, ['yabxz', '79kj1', 'a8hfc'][i])) : [['souhlas participantů', ma(v, 'unuap')], ['uložení dat', !!text(v, 'cpd06')]].filter((_, i) => vidi(v, ['unuap', 'cpd06'][i]))); return n; }
    h('span', { class: 'tb-ktext', text: CL.zkrat(kratce(v, odp[0]).replace(/\s+/g, ' '), 150) }, n);
    return n;
  }
  const prvkyVolby = (v, q) => q.pole.filter((id) => prvek(v, id) && prvek(v, id).druh === 'check' && ma(v, id));

  CL.modul({ init() { CL.on('dag-analyza', (v, info) => { rozbory[v] = info && info.rozbor; sady[v] = info ? DagEditor.sadyKVlozeni(info).map((x) => x.text) : []; CL.emit('tb-rozbor', v); }); } });

  return { dvojiceMereni: mereni, prvek, vidi, videt, podle, patri, stav, chybi, nazevPole, vykresli, nahled, nadpis, fajfka, fajfkaObr, velke };
})();
