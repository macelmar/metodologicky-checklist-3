/* Příprava konzultace (všechny verze listu): z listu nabídne, co probrat (Kde si nejsem jistý/á, body s vlajkou, otevřené komentáře,
   upozornění kontroly, změny proti uzavřenému plánu), z vybraného složí program, text e-mailu s odkazem a stránku k tisku.
   Po konzultaci zapíše, na čem se domluvili, do deníku a program smaže. Pro vedoucí jsou texty obrácené.
   Příprava autora/autorky je v listu, příprava vedoucích jen v prohlížeči (klíč konzultace:<id listu>), jinak by ji s odkazem
   dostal/a i student/ka. Obojí má tvar CL.stav[v].dn.k = { p: ['f:<id>' | ['k:<id>', 'upravený text'] | ['', 'vlastní bod']], r: potřebuji rozhodnout, z: rozepsaný zápis }.
   Klíče bodů: n řádek pole Kde si nejsem jistý/á, s co si připravil/a autor/ka listu (oba otisk textu), f bod s vlajkou, k komentář, c upozornění kontroly, p změna plánu. */
'use strict';
window.Konzultace = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const NEJISTY = 'uwawn', DOST = 5;
  const STAVY = ['bzpar', 'jlxr3', 'ni6v0', 'z6bft'];
  const vedouci = () => (CL.mojeIdentita() || {}).r === 'v';
  const zkrat = (t, n = 200) => { const s = String(t || '').trim().replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n).trimEnd() + '…' : s; };
  const otisk = (t) => [...t].reduce((a, z) => (a * 33 + z.charCodeAt(0)) >>> 0, 5381).toString(36);
  const hodnota = (v, id) => (CL.stav[v].t[id] || '').trim();

  const retezec = (x, max = 2000) => (typeof x === 'string' ? x : '').slice(0, max);

  // ---------- co se dá probrat ----------
  /** Skupiny kandidátů: [{ nazev, body: [{ k: klíč, x: text v nabídce, t: text do programu }] }]. */
  function kandidati(v) {
    const ved = vedouci(), st = CL.stav[v];
    const nejiste = hodnota(v, NEJISTY).split('\n').map((x) => x.trim()).filter(Boolean);
    const odlozena = Kontrola.odlozena(v), upozorneni = CL.jePrazdny(v) ? [] : Kontrola.nalezy(v);
    const autor = (ved && st.dn && st.dn.k) || {}, rozhodnout = retezec(autor.r).trim();
    const pripravene = [...(Array.isArray(autor.p) ? autor.p : []).slice(0, 60).map((x) => retezec(Array.isArray(x) ? x[1] : '').trim()).filter((x) => x && !nejiste.includes(x)),
      ...(rozhodnout ? [`Autor/ka listu potřebuje rozhodnout: ${rozhodnout}`] : [])];
    return [
      { nazev: 'Co si na konzultaci připravil/a autor/ka listu', body: pripravene.map((x) => ({ k: 's:' + otisk(x), x: zkrat(x), t: x })) },
      { nazev: ved ? 'Kde si autor/ka listu není jistý/á' : 'Kde si nejsem jistý/á',
        body: nejiste.map((x) => ({ k: 'n:' + otisk(x), x, t: x })) },
      { nazev: ved ? 'Body s vlajkou k probrání' : 'Body s vlajkou „chci probrat“',
        body: [...st.f].filter((id) => CL.prvky[v].has(id)).map((id) => { const x = CL.prvky[v].get(id).text; return { k: 'f:' + id, x, t: ved ? `„${x}“` : x }; }) },
      { nazev: 'Otevřené komentáře',
        body: st.k.filter((c) => !c.z).map((c) => {
          const kde = c.a === '*' ? 'celému listu' : `„${zkrat(Formular.popis(v, c.a) || 'listu', 80)}“`;
          const x = c.x.trim() ? zkrat(c.x) : 'návrh nového znění';
          return { k: 'k:' + c.i, x: `${c.n || 'Bez jména'} k ${kde}: ${x}`, t: `Komentář k ${kde}: ${x}` };
        }) },
      { nazev: 'Upozornění kontroly listu',
        body: upozorneni.filter((x) => odlozena[Kontrola.klic(x)] === undefined && !nejiste.includes(x.nadpis))
          .map((x) => ({ k: 'c:' + Kontrola.klic(x), x: x.nadpis, t: ved ? x.nadpis : `Kontrola listu upozorňuje: „${x.nadpis}“` })) },
      { nazev: 'Změny proti plánu bez zapsaného důvodu',
        body: (window.Plan ? Plan.nevyrizene(v) : []).map((x) => ({ k: 'p:' + x.id, x: `${x.nazev}. V plánu: ${zkrat(x.stare) || 'nevyplněno'}`,
          t: `Změna proti plánu: ${x.nazev}. V plánu bylo: ${zkrat(x.stare) || 'nevyplněno'}` })) },
    ].filter((s) => s.body.length);
  }

  // ---------- data ----------
  const vPameti = {};                              // příprava vedoucích v ukázce a v prohlížeči, kam se nevešla: do zavření stránky
  const pripravaVedoucich = (i) => vPameti[i] || CL.lsJson('konzultace:' + i, {});
  function ulozVedoucich(i, k) {
    if (!CL.UKAZKY.includes(i) && CL.lsSet('konzultace:' + i, JSON.stringify(k))) delete vPameti[i]; else vPameti[i] = k;
  }
  const ulozene = (v) => (vedouci() ? pripravaVedoucich(CL.stav[v].i) : (CL.stav[v].dn || {}).k) || {};
  /** Rozpracovaný program. Bod, který mezitím z listu zmizel, zůstane, jen když má uložený text. */
  function nacti(v, nabidka) {
    const k = ulozene(v), vse = new Map(nabidka.flatMap((s) => s.body).map((b) => [b.k, b]));
    const program = [];
    for (const x of Array.isArray(k.p) ? k.p.slice(0, 60) : []) {
      const klic = retezec(Array.isArray(x) ? x[0] : x, 60), text = retezec(Array.isArray(x) ? x[1] : ''), b = vse.get(klic);
      if (program.some((y) => klic && y.k === klic) || (!b && !text.trim())) continue;
      program.push({ k: b ? klic : '', t: text || b.t, puvodni: b ? b.t : '' });
    }
    return { program, r: retezec(k.r), z: retezec(k.z, 3000) };
  }
  function uloz(v, d) {
    const k = {};
    // bod poznaný podle otisku textu by po opravě textu v listu zmizel, proto se ukládá i s ním
    const p = d.program.filter((x) => x.t.trim()).map((x) => (x.k && x.t === x.puvodni && !/^[ns]:/.test(x.k) ? x.k : [x.k, x.t.trim()]));
    if (p.length) k.p = p;
    if (d.r.trim()) k.r = d.r.trim();
    if (d.z.trim()) k.z = d.z;
    if (vedouci()) { if (CL.stav[v].i) ulozVedoucich(CL.stav[v].i, k); return; }
    const { z } = CL.stav[v].dn || {};
    const dn = { ...(z ? { z } : {}), ...(Object.keys(k).length ? { k } : {}) };
    CL.nastavData(v, 'dn', Object.keys(dn).length ? dn : null);
  }

  // ---------- výstupy ----------
  const stavPrace = (v) => STAVY.filter((id) => CL.stav[v].c.has(id)).map((id) => CL.prvky[v].get(id).text).pop() || '';
  const body = (d) => d.program.map((x) => x.t.trim().replace(/\s*\n\s*/g, ' ')).filter(Boolean);
  /** Text e-mailu; odkaz je na vlastním řádku, protože bývá dlouhý. */
  function email(v, d, odkaz) {
    const nazev = hodnota(v, 'n8f9a'), st = stavPrace(v), b = body(d);
    const kdo = vedouci() ? (CL.mojeIdentita() || {}).n : hodnota(v, 'h48ld') || (CL.mojeIdentita() || {}).n;
    const prace = nazev ? ` k práci „${nazev}“` : '';
    return ['Dobrý den,', '',
      ...(b.length ? [vedouci() ? `navrhuji na konzultaci${prace} probrat:` : `na konzultaci${prace} potřebuji probrat:`, '', ...b.map((x, i) => `${i + 1}. ${x}`), ''] : [`posílám podklad ke konzultaci${prace}.`, '']),
      ...(d.r.trim() ? [`${vedouci() ? 'Do konzultace si prosím připravte' : 'Potřebuji rozhodnout'}: ${d.r.trim()}`, ''] : []),
      ...(st ? [`Stav práce: ${st}.`, ''] : []),
      vedouci() ? 'Odkaz na list s komentáři:' : 'Odkaz na můj list:', odkaz, '', 'S pozdravem', kdo || ''].join('\n').trim();
  }

  /** Vytiskne jen jednu stránku s programem: místo na poznámky u bodů a na domluvené. */
  function tisk(v, d) {
    const stary = document.getElementById('konzultace-tisk');
    if (stary) stary.remove();
    const s = h('div', { id: 'konzultace-tisk' }, document.body), b = body(d), html = document.documentElement;
    const linky = (n) => { for (let i = 0; i < n; i++) h('div', { class: 'kt-linka' }, s); };
    h('h1', { text: 'Konzultace' }, s);
    const udaje = [hodnota(v, 'n8f9a'), hodnota(v, 'h48ld'), hodnota(v, 'wcb1p') && `vedoucí ${hodnota(v, 'wcb1p')}`, stavPrace(v) && `stav: ${stavPrace(v)}`].filter(Boolean);
    if (udaje.length) h('p', { class: 'kt-udaje', text: udaje.join(' · ') }, s);
    b.forEach((x, i) => { h('p', { class: 'kt-bod', text: `${i + 1}. ${x}` }, s); linky(b.length > DOST ? 1 : 2); });
    if (d.r.trim()) { h('h2', { text: vedouci() ? 'Student/ka si připraví' : 'Potřebuji rozhodnout' }, s); h('p', { text: d.r.trim() }, s); }
    h('h2', { text: 'Na čem jsme se domluvili' }, s);
    if (d.z.trim()) h('p', { text: d.z.trim() }, s);
    linky(5);
    html.classList.add('tisk-konzultace');
    window.addEventListener('afterprint', () => { html.classList.remove('tisk-konzultace'); s.remove(); }, { once: true });
    window.print();
  }

  // ---------- okno ----------
  function priprava(v) {
    const ved = vedouci(), nabidka = kandidati(v);
    const d = nacti(v, nabidka);
    const pozdeji = N.prubezne(() => uloz(v, d));
    const box = h('div', { class: 'konzultace' });
    h('p', { class: 'poznamka', text: ved ? 'Přípravu uvidíte jen vy, ukládá se do tohoto prohlížeče. Co zapíšete do deníku, uvidí i autor/ka listu.' :
      'Příprava je součástí listu. Uvidí ji každý, komu pošlete odkaz.' }, box);

    // poslední domluva z deníku jako připomínka
    const minule = window.Denik && Denik.zapisy(v).filter((z) => z.y === 'k').sort((a, b) => a.d.localeCompare(b.d)).pop();
    if (minule) { const m = h('p', { class: 'konzultace-minule' }, box); h('b', { text: `Domluvené ${Denik.datum(minule.d)}: ` }, m); m.append(minule.x); }

    const mrizka = h('div', { class: 'konzultace-mrizka' }, box);
    const vyber = h('div', {}, mrizka), pravy = h('div', { class: 'konzultace-program' }, mrizka);

    // levý sloupec: z čeho vybrat
    h('h3', { text: ved ? 'Co se studentem nebo studentkou probrat' : 'Co chci probrat' }, vyber);
    if (!nabidka.length) h('p', { class: 'poznamka', text: 'V listu zatím není nic, co by se tu nabídlo. Objeví se tu řádky z pole „Kde si nejsem jistý/á“, body označené vlajkou, otevřené komentáře a upozornění kontroly.' }, vyber);
    const zaskrtavatka = new Map();                // klíč bodu → zaškrtávátko
    for (const s of nabidka) {
      const f = h('fieldset', { class: 'konzultace-skupina' }, vyber);
      h('legend', { text: s.nazev }, f);
      for (const b of s.body) {
        const l = h('label', { class: 'volba' }, f), c = h('input', { type: 'checkbox' }, l);
        h('span', { text: b.x }, l);
        c.checked = d.program.some((x) => x.k === b.k);
        c.addEventListener('change', () => {
          if (c.checked) d.program.push({ k: b.k, t: b.t, puvodni: b.t }); else d.program = d.program.filter((x) => x.k !== b.k);
          zmena(true);
        });
        zaskrtavatka.set(b.k, c);
      }
    }
    // vlastní bod
    const vf = h('form', { class: 'konzultace-vlastni' }, vyber);
    h('label', { for: 'kz-vlastni', text: 'Vlastní bod' }, vf);
    const vlastni = h('input', { type: 'text', id: 'kz-vlastni', maxlength: '1000', autocomplete: 'off' }, vf);
    h('button', { type: 'submit', text: 'Přidat' }, vf);
    const pridejVlastni = () => {
      if (!vlastni.value.trim()) return;
      d.program.push({ k: '', t: vlastni.value.trim(), puvodni: '' });
      vlastni.value = '';
      zmena(true);
    };
    vf.addEventListener('submit', (e) => { e.preventDefault(); pridejVlastni(); vlastni.focus(); });

    // pravý sloupec: program v pořadí, v jakém se bude probírat
    h('h3', { text: 'Program' }, pravy);
    const pocet = h('p', { class: 'poznamka', role: 'status' }, pravy);
    const seznam = h('ol', { class: 'konzultace-body' }, pravy);
    h('label', { for: 'kz-rozhodnout', text: ved ? 'Co si má student/ka připravit' : 'Potřebuji rozhodnout' }, pravy);
    const rozhodnout = h('textarea', { id: 'kz-rozhodnout', rows: 2, maxlength: '2000' }, pravy);
    rozhodnout.value = d.r;
    rozhodnout.addEventListener('input', () => { d.r = rozhodnout.value; Formular.roztahni(rozhodnout); zmena(); });
    const nahled = h('details', { class: 'konzultace-nahled' }, pravy);
    h('summary', { text: 'Text e-mailu' }, nahled);
    const nahledText = h('p', {}, nahled);

    function souhrn() {
      nahledText.textContent = email(v, d, '[odkaz na list]');
      const n = body(d).length;
      pocet.textContent = !n ? 'Zatím nic nevybráno.' : `${CL.tvar(n, 'bod', 'body', 'bodů')}.${n > DOST ? ' Na jednu konzultaci jich obvykle stačí asi pět.' : ''}`;
    }
    function zmena(prekreslit) { if (prekreslit) kresliProgram(); souhrn(); pozdeji(); }
    function kresliProgram() {
      seznam.innerHTML = '';
      d.program.forEach((x, i) => {
        const li = h('li', {}, seznam);
        h('span', { class: 'konzultace-cislo', 'aria-hidden': 'true', text: `${i + 1}.` }, li);
        const ta = h('textarea', { rows: 1, maxlength: '2000', 'aria-label': `Bod ${i + 1}` }, li);
        ta.value = x.t;
        ta.addEventListener('input', () => { x.t = ta.value; Formular.roztahni(ta); zmena(); });
        const a = h('div', { class: 'konzultace-akce' }, li);
        const tl = (popis, znak, fn, zakazane) => {
          const b = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': `${popis}: bod ${i + 1}`, title: popis, text: znak, disabled: zakazane }, a);
          b.addEventListener('click', fn);
        };
        const posun = (o) => {
          d.program.splice(i + o, 0, d.program.splice(i, 1)[0]);
          zmena(true);
          const b = seznam.children[i + o].querySelectorAll('.konzultace-akce button');
          (o < 0 ? (b[0].disabled ? b[1] : b[0]) : (b[1].disabled ? b[0] : b[1])).focus();
        };
        tl('Posunout nahoru', '↑', () => posun(-1), i === 0);
        tl('Posunout dolů', '↓', () => posun(1), i === d.program.length - 1);
        tl('Odebrat', '×', () => {
          d.program.splice(i, 1);
          if (zaskrtavatka.has(x.k)) zaskrtavatka.get(x.k).checked = false;
          zmena(true);
          const dal = seznam.children[Math.min(i, d.program.length - 1)];
          (dal ? dal.querySelector('.konzultace-akce button:last-child') : vlastni).focus();
          CL.zprava('Bod je odebraný z programu.', false, { text: 'Vrátit zpět', fn: () => {
            if (!box.isConnected) return;
            d.program.splice(i, 0, x);
            if (zaskrtavatka.has(x.k)) zaskrtavatka.get(x.k).checked = true;
            zmena(true);
            seznam.children[i].querySelector('textarea').focus();
          } });
        });
      });
      seznam.querySelectorAll('textarea').forEach(Formular.roztahni);
    }

    // po konzultaci: zápis do deníku
    const po = h('div', { class: 'nastroj-karta konzultace-po' }, box);
    h('h3', { text: 'Po konzultaci' }, po);
    h('label', { for: 'kz-domluveno', text: 'Na čem jsme se domluvili' }, po);
    const domluveno = h('textarea', { id: 'kz-domluveno', rows: 3, maxlength: '3000' }, po);
    domluveno.value = d.z;
    domluveno.addEventListener('input', () => { d.z = domluveno.value; Formular.roztahni(domluveno); zmena(); });
    const radek = h('div', { class: 'konzultace-ulozit' }, po);
    const den = h('div', {}, radek);
    h('label', { for: 'kz-datum', text: 'Datum konzultace' }, den);
    const datum = h('input', { type: 'date', id: 'kz-datum', value: Denik.dnes() }, den);
    CL.tlacitko('Zapsat do deníku', 'kniha', radek).addEventListener('click', () => {
      if (!domluveno.value.trim()) { CL.zprava('Nejdřív napište, na čem jste se domluvili.', true); domluveno.focus(); return; }
      const probrane = d.program.filter((x) => x.k.startsWith('f:')).map((x) => x.k.slice(2));
      uloz(v, d);                                   // i to, co se ještě nestihlo uložit průběžně, ať se to dá vrátit
      const { i } = CL.stav[v], pred = ved && i && pripravaVedoucich(i);
      Object.assign(d, { program: [], r: '', z: '' });
      const vrat = CL.najednou(v, () => { uloz(v, d); Denik.pridej(v, 'k', domluveno.value.trim(), datum.value || Denik.dnes()); });
      N.zavri();
      if (probrane.length) nabidniVlajky(v, probrane);
      else CL.zprava('Domluvené je v deníku, program konzultace je vyprázdněný.', false, { text: 'Vrátit zpět', fn: () => { if (pred) ulozVedoucich(i, pred); vrat(); } });
    });

    const pata = h('div', { class: 'lista-akci' }, box);
    CL.tlacitko('Zkopírovat e-mail', 'kopirovat', pata, 'hlavni').addEventListener('click', async () => {
      if ((await Komentare.dopis(v)) === false) return;
      uloz(v, d);
      await CL.ulozHned(v);                         // odkaz musí obsahovat i poslední změny
      const ok = await CL.doSchranky(email(v, d, CL.odkazListu));
      if (ok) await CL.poKopirovani(v);             // odkaz v e-mailu je kopie listu, hlavička stránky ji má znát
      CL.zprava(ok ? 'E-mail s odkazem na list je zkopírovaný. Vložte ho do zprávy a upravte.' : 'E-mail se nepodařilo zkopírovat.', !ok);
    });
    CL.tlacitko('Vytisknout program', 'tisk', pata).addEventListener('click', () => tisk(v, d));

    // rozepsaný vlastní bod se při zavření přidá do programu, aby se neztratil
    N.otevri('Příprava konzultace', box, () => { if (vlastni.value.trim()) { pridejVlastni(); uloz(v, d); } });
    kresliProgram();
    [rozhodnout, domluveno].forEach(Formular.roztahni);
    souhrn();
  }

  /** Po zápisu do deníku: body s vlajkou, které byly v programu, jde rovnou odznačit. */
  function nabidniVlajky(v, ids) {
    CL.zprava(`Domluvené je v deníku. ${ids.length === 1 ? 'Bod' : 'Body'} z programu ${ids.length === 1 ? 'má' : 'mají'} dál vlajku „chci probrat“.`, false,
      { text: ids.length === 1 ? 'Zrušit vlajku' : 'Zrušit vlajky', fn: () => { ids.forEach((id) => CL.nastavProbrat(v, id, false)); CL.zprava('Vlajky jsou zrušené.'); } });
  }

  N.registruj({ verze: '*', skupina: 'vystupy', text: 'Příprava konzultace', tlacitko: 'Připravit konzultaci', ikona: 'bublina', akce: priprava, poradi: 30,
    kotva: (v) => (CL.prvky[v].has(NEJISTY) ? NEJISTY : null),
    vysledek: (v) => { const { p } = ulozene(v), n = Array.isArray(p) && p.length ? nacti(v, kandidati(v)).program.length : 0; return n ? `v programu ${CL.tvar(n, 'bod', 'body', 'bodů')}` : ''; } });
  return { priprava, kandidati, email };
})();
