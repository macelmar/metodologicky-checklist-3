/* Převod listů ze starších verzí stránky. Obsah se převádí při čtení odkazu (app.js zObjektu): id prvků jsou stálá, dvouřádková pole
   z verze 28 se spojí (D.pripojit) a komentáře k řádkům najdou řádek, kde jejich možnost je teď. Tady se jen vysvětlí, co je jinak:
   kam se vyplněné přesunulo, které zaškrtnuté body mají nové znění, co už v listu není a co je nové k označenému designu.
   Data: CL.D.stare[verze stránky][verze listu] = { nove: 'id…' (po pěti znacích), jine: { id: [staré znění, starý oddíl] } },
   sestavuje je obsah_protokolu.py ze souboru stare_verze.json. Číslo původní verze nese list i odkaz (puvod, klíč pv), dokud
   vysvětlení nezavře autor/ka listu; že ho člověk v tomto prohlížeči už zavřel, je v přehledu listů (meta pr = 0). */
'use strict';
window.Prevod = (function () {
  const { h, D } = CL;
  let karta = null;
  const zavrene = new Set();                       // id listů, u kterých je karta zavřená, i když ji úložiště nemá kam zapsat
  const vedouci = () => (CL.mojeIdentita() || {}).r === 'v';

  /** Číslo verze stránky, ve které otevřený list vznikl, nebo 0. */
  function puvod(v) {
    const s = CL.stav[v];
    if (CL.jeUkazka(v) || zavrene.has(s.i)) return 0;
    const z = (CL.lsJson('meta', {})[s.i] || {}).pr;
    return Number(z === undefined ? s.puvod : z) || 0;
  }
  function data(v) {
    const n = puvod(v), znam = Object.keys(D.stare || {}).map(Number).sort((a, b) => a - b);
    if (!n || !znam.length) return null;
    const verze = znam.filter((x) => x >= n)[0];               // verze mezi zveřejněnými: platí nejbližší vyšší
    return verze ? (D.stare[verze] || {})[v] || null : null;
  }

  /** Co je v otevřeném listu jinak: { presunute, zneni, zrusene, nove, design }. */
  function rozdily(v) {
    const d = data(v), s = CL.stav[v];
    if (!d) return null;
    const ma = (id) => !!(s.t[id] || s.c.has(id) || (CL.prvky[v].get(id) || {}).k === 'dag' && s.g);
    const oddil = (id) => { const e = CL.prvky[v].get(id); return (D.listy[v].oddily.find((o) => o.id === (e || {}).oddil) || {}); };
    const bod = (id) => D.listy[v].oddily.some((o) => o.body.some((b) => b.id === id));
    const presunute = [], zneni = [], zrusene = [];
    for (const [id, [text, stary]] of Object.entries(d.jine || {})) {
      if (!CL.prvky[v].has(id)) { if (s.cizi.c.includes(id) || s.cizi.t[id]) zrusene.push({ text, hodnota: s.cizi.t[id] || '' }); continue; }
      if (!ma(id)) continue;
      if (stary) presunute.push({ id, z: stary, do: oddil(id).nadpis });
      if (text && bod(id) && s.c.has(id)) zneni.push({ id, text, ted: CL.prvky[v].get(id).text });
    }
    // nové prvky, které list při označeném designu nabízí a které jsou prázdné, po oddílech
    const nove = new Set((d.nove || '').match(/.{5}/g) || []), oddily = [];
    for (const o of D.listy[v].oddily) {
      if (!CL.viditelny(v, o)) continue;
      let prvni = null, n = 0;
      const pridej = (id) => { if (!nove.has(id)) return false; prvni = prvni || id; return true; };
      for (const b of o.bloky) {
        if (!CL.viditelny(v, b)) continue;
        if (b.b === 'radek') {
          const vid = b.prvky.filter((x) => x.id && CL.viditelny(v, x)), volby = vid.filter((x) => x.b === 'check');
          if (volby.length && volby.every((x) => nove.has(x.id)) && !volby.some((x) => ma(x.id)) && pridej(volby[0].id)) n++;
          for (const x of vid) if (x.b !== 'check' && !ma(x.id) && pridej(x.id)) n++;
        } else if (b.id && !ma(b.id) && pridej(b.id)) n++;
      }
      for (const b of o.body) if (CL.viditelny(v, b) && !ma(b.id) && pridej(b.id)) n++;
      if (n) oddily.push({ id: prvni, nazev: o.nadpis, n });
    }
    return { presunute, zneni, zrusene, nove: oddily, design: tipDesignu(v) };
  }

  /** Starý list neuměl rozlišit intervenci a srovnání skupin od ostatních designů. Vrátí { id, text }, když z listu design nejde poznat. */
  function tipDesignu(v) {
    if (v !== 'q') return null;
    const c = CL.stav.q.c, r = D.role.q || {}, je = (...ids) => ids.some((id) => c.has(id));
    const EXP = 'mbq2m', KVAZI = 'qze4h', LONG = '5haqu', INT = r['design-intervence'];
    const text = je('ypmbh') && !je(EXP, INT) ? (vedouci()
      ? 'V listu je označené náhodné zařazení do skupin, v oddílu Design ale není vybraný experiment ani intervence. Doporučte autorovi/autorce, ať design doplní. Ukážou se k němu další otázky.'
      : 'Máte označené náhodné zařazení do skupin. Vyberte v oddílu Design experiment nebo intervenci. Ukážou se k tomu další otázky.')
      : je('7nbel', 'rf2cu') && !je(EXP, KVAZI, LONG, INT) ? (vedouci()
        ? 'V listu je označené měření před a po nebo kontrolní skupina, v oddílu Design ale není vybraný experiment, kvaziexperiment, intervence ani opakované měření. Doporučte autorovi/autorce, ať design doplní.'
        : 'Máte označené měření před a po nebo kontrolní skupinu. Vyberte v oddílu Design, jestli jde o experiment, kvaziexperiment, intervenci, nebo opakované měření. Ukážou se k tomu další otázky.') : '';
    return text ? { id: INT || EXP, text } : null;
  }

  function okno(v) {
    const r = rozdily(v), box = h('div', { class: 'prevod' });
    if (!r) return;
    const skok = (id, text, kam) => h('button', { type: 'button', class: 'odkazove', text }, kam)
      .addEventListener('click', () => { Nastroje.zavri(); Formular.ukaz(v, id); });
    const cast = (nadpis, popis) => { h('h3', { text: nadpis }, box); if (popis) h('p', { class: 'poznamka', text: popis }, box); return h('ul', {}, box); };
    h('p', { text: 'Všechno, co bylo vyplněné v předchozí verzi stránky, v listu zůstalo.' }, box);
    if (r.design) { const u = cast('Design'); const li = h('li', { text: r.design.text + ' ' }, u); skok(r.design.id, 'Přejít na Design', li); }
    if (r.zneni.length) {
      const u = cast('Zaškrtnuté body s novým zněním', vedouci() ? 'Autor/ka listu je zaškrtl/a u dřívějšího znění. Ověřte, jestli platí i to nové.'
        : 'Přečtěte si je znovu. Pokud nové znění ve vaší práci neplatí, zaškrtnutí zrušte.');
      for (const x of r.zneni) { const li = h('li', {}, u); skok(x.id, x.ted, li); h('span', { class: 'prevod-drive', text: `Dříve: ${x.text}` }, li); }
    }
    if (r.presunute.length) {
      const u = cast('Co je teď v jiném oddílu'), skupiny = new Map();
      for (const x of r.presunute) { const k = `${x.z}|${x.do}`; if (!skupiny.has(k)) skupiny.set(k, []); skupiny.get(k).push(x); }
      for (const l of skupiny.values()) {
        const li = h('li', { text: `${l[0].do} (dříve ${l[0].z})` }, u), v2 = h('ul', {}, li);
        for (const x of l) skok(x.id, CL.prvky[v].get(x.id).k === 'dag' ? 'graf' : Formular.popis(v, x.id), h('li', {}, v2));
      }
    }
    if (r.nove.length) {
      const u = cast(vedouci() ? 'Nové otázky k této práci' : 'Nové otázky k vaší práci', 'V předchozí verzi stránky nebyly a zatím jsou prázdné. Které se ukazují, záleží na označeném designu nebo typu práce.');
      for (const x of r.nove) { const li = h('li', {}, u); skok(x.id, x.nazev, li); li.append(`: ${CL.tvar(x.n, 'nová položka', 'nové položky', 'nových položek')}`); }
    }
    if (r.zrusene.length) {
      const u = cast('Co už v listu není');
      for (const x of r.zrusene) h('li', { text: x.text + (x.hodnota ? `: ${x.hodnota}` : '') }, u);
    }
    const pata = h('div', { class: 'lista-akci' }, box);
    h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata).addEventListener('click', () => { Nastroje.zavri(); zavri(v); });
    Nastroje.otevri('Co je v listu jinak', box);
  }

  function zavri(v) {
    const s = CL.stav[v], m = CL.lsJson('meta', {});
    zavrene.add(s.i);
    if (m[s.i]) { m[s.i].pr = 0; CL.lsSet('meta', JSON.stringify(m)); }
    // vedoucí číslo původní verze v odkazu nechá: vysvětlení patří hlavně tomu, kdo list vyplňuje
    if (!vedouci()) { s.puvod = 0; CL.ulozHned(v); }
    ukaz(v);
  }

  /** Karta nad listem. Zůstává, dokud ji člověk nezavře. */
  function ukaz(v) {
    if (v !== CL.aktivni || !karta) return;
    const n = CL.potvrzeno() && !CL.jePrazdny(v) ? puvod(v) : 0;
    karta.hidden = !n;
    karta.innerHTML = '';
    if (!n) return;
    h('p', { text: 'Tento list vznikl v předchozí verzi stránky. Všechno, co je v něm vyplněné, zůstalo.' }, karta);
    const t = h('div', { class: 'pruh-tlacitka' }, karta);
    if (data(v)) h('button', { type: 'button', class: 'hlavni', text: 'Co je jinak' }, t).addEventListener('click', () => okno(v));
    h('button', { type: 'button', text: 'Zavřít' }, t).addEventListener('click', () => { zavri(v); Pruvodce.zaostriObsah(); });
  }

  CL.modul({
    init() {
      karta = document.getElementById('prevod');
      for (const u of ['nacteno', 'verze', 'ulozeni']) CL.on(u, () => ukaz(CL.aktivni));
    },
  });
  return { rozdily, okno, ukaz };
})();
