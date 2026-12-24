/* Porovnání dvou verzí jednoho listu po polích: oba texty vedle sebe se zvýrazněnými slovy, která se liší, a volba, co zůstane.
   Porovnani.otevri({ v, strany, zaklad, nazevA, nazevB, casA, casB, hotovo, tlacitka })
     v verze listu, strany() vrátí { a, b } (tvar CL.stav[v]), zaklad společný předek obou stran nebo null, nazevA a nazevB
     „V prohlížeči“, „V odkazu“, časy v minutách (0 = neznámý), hotovo(stav) dostane sloučený stav.
   Bez hotovo okno rozdíly jen ukazuje (starší verze); tlacitka = [{ text, hlavni, fn }] jsou pak v patce okna.
   Komentáře, vlajky, odložená upozornění a deník sečetlo jádro předem, v obou stranách jsou stejné. Do listu okno nezapisuje.
   Když se zavře bez sloučení, zůstane nad listem pruh, ze kterého jde pokračovat i s volbami. */
'use strict';
window.Porovnani = (function () {
  const { h } = CL;
  const N = window.Nastroje;

  // jména příloh, jak se jmenují nástroje, které je tvoří
  const NAZVY = { p: 'Kalkulačka síly testu', s: 'Scénář rozhovoru', r: 'Koncept předregistrace', m: 'Měřicí nástroje', tm: 'Tematická mapa',
    od: 'Odhad časové náročnosti', gt: 'Harmonogram', sp: 'Simulace síly testu z DAGu', rs: 'Rešerše', st: 'Tabulka studií',
    kd: 'Od úryvku k tématu', rz: 'Přehled rozhovorů', vy: 'Zápis výsledku', vt: 'Výběr testu', dn: 'Deník výzkumu', pl: 'Uzavřený plán',
    vu: 'Odložená upozornění', da: 'Odpovědi z nástroje Doplnit DAG' };
  const VSE = { 'V prohlížeči': 'Vše z prohlížeče', 'V odkazu': 'Vše z odkazu', 'V souboru': 'Vše ze souboru' };

  // ---------- rozdíl dvou textů po slovech ----------
  const slova = (t) => t.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
  /** Vrátí [kousky a, kousky b]; kousek = { t: text, r: liší se }. Texty, které nemají skoro nic společného, se nezvýrazní. */
  function rozdilSlov(a, b) {
    const x = slova(a), y = slova(b);
    let z = 0, k = 0;
    while (z < x.length && z < y.length && x[z] === y[z]) z++;
    while (k < x.length - z && k < y.length - z && x[x.length - 1 - k] === y[y.length - 1 - k]) k++;
    const n = x.length - z - k, m = y.length - z - k;
    const jenA = new Uint8Array(x.length).fill(1, z, z + n), jenB = new Uint8Array(y.length).fill(1, z, z + m);
    if (n && m && n * m <= 4e6) {                   // nejdelší společná posloupnost; u velmi dlouhých textů se zvýrazní celý střed
      const s = m + 1, d = new Uint16Array((n + 1) * s);
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) d[i * s + j] = x[z + i] === y[z + j] ? d[(i + 1) * s + j + 1] + 1 : Math.max(d[(i + 1) * s + j], d[i * s + j + 1]);
      for (let i = 0, j = 0; i < n && j < m;) {
        if (x[z + i] === y[z + j]) { jenA[z + i++] = 0; jenB[z + j++] = 0; } else if (d[(i + 1) * s + j] >= d[i * s + j + 1]) i++; else j++;
      }
    }
    const spolecne = x.reduce((c, t, i) => c + (jenA[i] || !t.trim() ? 0 : t.length), 0);
    const delka = Math.min(a.replace(/\s/g, '').length, b.replace(/\s/g, '').length);
    if (delka && spolecne / delka < 0.25) { jenA.fill(0); jenB.fill(0); }
    return [spoj(x, jenA), spoj(y, jenB)];
  }
  function spoj(t, jen) {
    for (let i = 1; i < t.length - 1; i++) if (!jen[i] && !t[i].trim() && jen[i - 1] && jen[i + 1]) jen[i] = 1;   // mezera mezi dvěma zvýrazněnými slovy
    const out = [];
    t.forEach((x, i) => { const r = !!jen[i], p = out[out.length - 1]; if (p && p.r === r) p.t += x; else out.push({ t: x, r }); });
    return out;
  }

  // ---------- co se liší ----------
  /** Obě verze mají stejně uzavřený plán: liší se jen tím, u kterých polí si pamatují původní znění, a to se sečte. */
  const stejnyPlan = (a, b) => !!(a.pl && b.pl && a.pl.d === b.pl.d);
  const jeText = (e) => e.k === 'field' || e.k === 'input';

  /** Seznam rozdílů v pořadí listu: pole po jednom, možnosti, body, DAG a každý nástroj jako jedna položka. */
  function polozky(v, a, b) {
    const out = [];
    const oddily = Object.fromEntries(CL.D.listy[v].oddily.map((o) => [o.id, o.nadpis]));
    const moznosti = [], body = [];
    for (const [id, e] of CL.prvky[v]) {
      if (jeText(e)) {
        const ta = a.t[id] || '', tb = b.t[id] || '';
        if (ta !== tb) out.push({ klic: 't:' + id, typ: 'text', id, oddil: oddily[e.oddil], nazev: Formular.popis(v, id) || e.text, a: ta, b: tb,
          oboji: e.k === 'field' && !e.druh && !!ta.trim() && !!tb.trim() });
      } else if (e.k === 'dag') {
        if ((a.g || '') !== (b.g || '')) out.push({ klic: 'g', typ: 'dag', oddil: oddily[e.oddil], nazev: 'DAG', a: a.g || '', b: b.g || '' });
      } else if (a.c.has(id) !== b.c.has(id)) (e.b === 'bod' ? body : moznosti).push({ id, typ: 'c', t: Formular.popis(v, id) || e.text });
    }
    for (const id of new Set([...a.f, ...b.f])) if (a.f.has(id) !== b.f.has(id)) body.push({ id, typ: 'f', t: `Chci probrat: ${(CL.prvky[v].get(id) || {}).text || 'bod'}` });
    if (moznosti.length) out.push({ klic: 'moznosti', typ: 'volby', oddil: 'Zaškrtnuté možnosti a body', nazev: 'Možnosti', rozdily: moznosti });
    if (body.length) out.push({ klic: 'body', typ: 'volby', oddil: 'Zaškrtnuté možnosti a body', nazev: 'Body k rozmyšlení', rozdily: body, oboji: true });
    for (const k of CL.DATA_KLICE) {
      if (JSON.stringify(a[k]) === JSON.stringify(b[k]) || (k === 'pl' && stejnyPlan(a, b))) continue;
      out.push({ klic: 'd:' + k, typ: 'data', id: k, oddil: 'Nástroje', nazev: NAZVY[k] || 'Data nástroje', a: a[k], b: b[k] });
    }
    return out;
  }

  /** Která strana místo změnila proti společnému základu z: 'a', 'b', 's' = u skupiny zaškrtnutí každá něco jiného, '' = obě nebo se to neví. */
  function zmenila(p, z) {
    if (!z) return '';
    if (p.typ === 'volby') {
      const a = p.rozdily.filter((r) => zmenilaBod(p, r, z) === 'a').length;
      return !a ? 'b' : a === p.rozdily.length ? 'a' : 's';
    }
    const j = (x) => JSON.stringify(x || ''), puvodni = j(p.typ === 'text' ? z.t[p.id] : p.typ === 'dag' ? z.g : z[p.id]);
    return j(p.a) === puvodni ? 'b' : j(p.b) === puvodni ? 'a' : '';
  }
  const zmenilaBod = (p, r, z) => (p.strany.a[r.typ].has(r.id) === z[r.typ].has(r.id) ? 'b' : 'a');

  /** Věty a názvy uvnitř dat nástroje (víc slov, bez interních kódů), aby šlo poznat, čím se dvě verze liší. */
  function textyDat(x, out = [], hloubka = 0) {
    if (typeof x === 'string') { const t = x.trim().replace(/\s+/g, ' '); if (/\p{L}{2}.*\s.*\p{L}/u.test(t) && !out.includes(t)) out.push(t); }
    else if (x && typeof x === 'object' && hloubka < 8) for (const y of Object.values(x)) textyDat(y, out, hloubka + 1);
    return out;
  }
  const zkrat = (t, n = 140) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
  function popisDat(x, druhe) {
    if (!x) return { hlavni: '(nevyplněno)', navic: [] };
    const jine = new Set(textyDat(druhe));
    const navic = textyDat(x).filter((t) => !jine.has(t));
    const pocet = Math.max(0, ...Object.values(x).filter(Array.isArray).map((p) => p.length));
    return { hlavni: pocet ? CL.tvar(pocet, 'položka', 'položky', 'položek') : 'vyplněno', navic };
  }
  function popisDagu(kod, druhy) {
    if (!kod) return { hlavni: '(není nakreslený)', navic: [] };
    const cti = (k) => { try { return Dag.parse(k || '').graf || null; } catch (_) { return null; } };
    const g = cti(kod), g2 = cti(druhy);
    if (!g) return { hlavni: 'kód, který nejde přečíst', navic: [] };
    const sipky = (x) => (x ? x.hrany.map((e) => (e.op === '<-' ? `${e.b} → ${e.a}` : e.op === '->' ? `${e.a} → ${e.b}` : `${e.a} ${e.op.replace('<->', '↔')} ${e.b}`)) : []);
    const rozdil = (x, y) => (x && y ? [...x.uzly.keys()].filter((u) => !y.uzly.has(u)).map((u) => `proměnná ${u}`).concat(sipky(x).filter((s) => !sipky(y).includes(s))) : []);
    const navic = rozdil(g, g2);
    return { hlavni: `${CL.tvar(g.uzly.size, 'proměnná', 'proměnné', 'proměnných')}, ${CL.tvar(g.hrany.length, 'šipka', 'šipky', 'šipek')}`,
      navic, poznamka: g2 && !navic.length && !rozdil(g2, g).length ? 'Proměnné a šipky jsou stejné, liší se jejich označení nebo rozložení.' : '' };
  }

  // ---------- sloučení ----------
  function oboji(a, b) {
    if (a.includes(b.trim())) return a;
    if (b.includes(a.trim())) return b;
    const mam = new Set(a.split('\n').map((x) => x.trim()));
    return a.trimEnd() + '\n' + b.split('\n').filter((x) => !mam.has(x.trim())).join('\n');
  }
  /** Sloučený stav podle voleb: klíč položky → 'a' | 'b' | 'o' (obojí) | 's' (z každé strany to, co změnila). */
  function sloz(v, a, b, seznam, volby, vychozi, zaklad) {
    const s = CL.zObjektu(CL.doObjektu(v, vychozi === 'a' ? a : b)), jiny = vychozi === 'a' ? b : a;
    for (const p of seznam) {
      const w = volby.get(p.klic) || vychozi, strana = w === 'a' ? a : b;
      if (p.typ === 'text') { const t = w === 'o' ? oboji(p.a, p.b) : strana.t[p.id] || ''; if (t) s.t[p.id] = t; else delete s.t[p.id]; }
      else if (p.typ === 'dag') s.g = strana.g || '';
      else if (p.typ === 'data') s[p.id] = strana[p.id];
      else for (const r of p.rozdily) {
        const platna = w === 's' ? { a, b }[zmenilaBod(p, r, zaklad)] : strana;
        if (w === 'o' || platna[r.typ].has(r.id)) s[r.typ].add(r.id); else s[r.typ].delete(r.id);
      }
    }
    if (stejnyPlan(a, b)) s.pl = { ...s.pl, z: { ...(jiny.pl.z || {}), ...(s.pl.z || {}) } };
    // co tato verze stránky nezná, se neztratí z žádné strany
    s.cizi.t = { ...jiny.cizi.t, ...s.cizi.t };
    s.cizi.c = [...new Set([...s.cizi.c, ...jiny.cizi.c])];
    s.cizi.x = { ...jiny.cizi.x, ...s.cizi.x };
    s.i = a.i || b.i;
    s.sm = [...new Set([...a.sm, ...b.sm])];
    s.k = CL.slucKomentare(a.k, b.k, s.sm);
    return CL.zObjektu(CL.doObjektu(v, s));
  }

  // ---------- karty ----------
  function text(kam, kousky) {
    const p = h('div', { class: 'por-text' }, kam);
    if (!kousky.length) { h('span', { class: 'por-prazdne', text: '(prázdné)' }, p); return; }
    for (const k of kousky) if (k.r) h('mark', { text: k.t }, p); else p.appendChild(document.createTextNode(k.t));
  }
  function seznamek(kam, polozkyT) {
    const ul = h('ul', { class: 'por-seznam' }, kam);
    for (const t of polozkyT.slice(0, 6)) h('li', { text: zkrat(t) }, ul);
    if (polozkyT.length > 6) h('li', { class: 'por-prazdne', text: `a další (${polozkyT.length - 6})` }, ul);
  }
  /** Obsah jedné strany karty. */
  function strana(kam, p, ktera, kousky) {
    if (p.typ === 'text') { text(kam, kousky); return; }
    const t = h('div', { class: 'por-text' }, kam);
    if (p.typ === 'volby') {
      const moje = p.rozdily.filter((r) => p.strany[ktera][r.typ].has(r.id));
      if (!moje.length) { h('span', { class: 'por-prazdne', text: '(nic navíc)' }, t); return; }
      h('p', { class: 'por-popis', text: 'Jen tady je zaškrtnuté:' }, t);
      const ul = h('ul', { class: 'por-seznam' }, t);
      for (const r of moje) h('li', { text: r.t }, ul);
      return;
    }
    const druha = ktera === 'a' ? 'b' : 'a';
    const d = p.typ === 'dag' ? popisDagu(p[ktera], p[druha]) : popisDat(p[ktera], p[druha]);
    h('p', { class: p[ktera] ? 'por-popis' : 'por-prazdne', text: d.hlavni }, t);
    if (d.navic.length) { h('p', { class: 'por-popis', text: 'Jen tady:' }, t); seznamek(t, d.navic); }
    if (d.poznamka) h('p', { class: 'por-popis', text: d.poznamka }, t);
  }

  function karta(kam, p, x) {
    const { hotovo, volby, novejsi } = x;
    const id = 'por-' + CL.noveId(5);
    const k = h(hotovo ? 'fieldset' : 'section', { class: 'por-karta', 'aria-labelledby': id }, kam);
    h(hotovo ? 'legend' : 'h4', { id, class: 'por-nazev', text: p.nazev }, k);
    const strany = h('div', { class: 'por-strany' }, k);
    const casti = p.typ === 'text' ? rozdilSlov(p.a, p.b) : [null, null];
    const el = {};
    const oznac = () => { const w = volby.get(p.klic); for (const s of ['a', 'b']) el[s].classList.toggle('vybrana', !!hotovo && [s, 'o', 's'].includes(w)); };
    const radio = (rodic, w, popisek, popsanoId) => {
      const l = h('label', { class: 'volba por-volba' }, rodic);
      const r = h('input', { type: 'radio', name: id, value: w, 'aria-describedby': popsanoId }, l);
      h('span', { text: popisek }, l);
      r.checked = volby.get(p.klic) === w;
      r.addEventListener('change', () => { volby.set(p.klic, w); oznac(); });
      return r;
    };
    ['a', 'b'].forEach((s, i) => {
      const box = h('div', { class: 'por-strana' }, strany);
      el[s] = box;
      const nazev = x.nazvy[s] + (novejsi === s ? ' (novější)' : '');
      const r = hotovo ? radio(box, s, nazev, `${id}-${s}`) : (h('p', { class: 'por-hlava', text: nazev }, box), null);
      const telo = h('div', { id: `${id}-${s}` }, box);
      strana(telo, p, s, casti[i]);
      // kliknutí kamkoli do textu ho vybere; označování textu myší volbu nemění
      if (r) box.addEventListener('click', (e) => { if (e.target.closest('label') || String(window.getSelection())) return; r.checked = true; r.dispatchEvent(new Event('change')); });
    });
    const spolu = (w, popisek) => radio(k, w, popisek).parentNode.classList.add('por-oboji');
    if (hotovo && x.zmenila(p) === 's') spolu('s', 'Změny z obou verzí');
    if (hotovo && p.oboji) spolu('o', p.typ === 'text' ? 'Obojí, texty pod sebou' : 'Obojí, zaškrtnuté v kterékoli verzi');
    oznac();
  }

  // ---------- okno ----------
  function otevri(x) {
    const { v, hotovo, zaklad } = x;
    /** Obě strany a jejich rozdíly teď: na jedné z nich mohl člověk na stránce mezitím psát. */
    const nacti = () => {
      const { a, b } = x.strany(), seznam = polozky(v, a, b);
      for (const p of seznam) p.strany = { a, b };
      return { a, b, seznam };
    };
    const { a, b, seznam } = nacti();
    const casA = x.casA || 0, casB = x.casB || 0;
    const novejsi = casA && casB && casA !== casB ? (casA > casB ? 'a' : 'b') : '';
    const vychozi = novejsi || 'b';
    const volby = x.volby || new Map();
    // předem je vybraná strana, která místo změnila, jinak novější; bez známých časů ta, na které něco je
    for (const p of seznam) if (!volby.has(p.klic)) volby.set(p.klic, zmenila(p, zaklad) || novejsi || (p.typ !== 'volby' && !p.b && p.a ? 'a' : vychozi));
    const nazvy = { a: x.nazevA, b: x.nazevB };
    const o = { hotovo, volby, novejsi, nazvy, zmenila: (p) => zmenila(p, zaklad) };

    const box = h('div', { class: 'porovnani' });
    const casy = h('dl', { class: 'por-casy' }, box);
    for (const [s, z] of [['a', casA], ['b', casB]]) { h('dt', { text: nazvy[s] }, casy); h('dd', { text: (z ? `změněno ${CL.kdy(z)}` : 'čas změny není známý') + (novejsi === s ? ', novější' : '') }, casy); }
    if (!seznam.length) h('p', { class: 'vysledek', text: 'Text, zaškrtnutí i nástroje jsou v obou verzích stejné.' }, box);
    else if (hotovo) {
      const predem = zaklad ? `Předem je vybraná ta verze, která místo změnila${novejsi ? '; když ho změnily obě, ta novější' : ''}. ` : novejsi ? 'Předem je vybraná novější verze. ' : '';
      h('p', { text: `U každého místa vyberte, co v listu zůstane. ${predem}Komentáře zůstanou z obou verzí, z těch se nevybírá.` }, box);
      const t = h('div', { class: 'dialog-tlacitka por-vse' }, box);
      for (const s of ['a', 'b']) {
        h('button', { type: 'button', text: VSE[nazvy[s]] }, t).addEventListener('click', () => {
          for (const p of seznam) volby.set(p.klic, s);
          kresli();
          CL.zprava(`Je vybráno ${VSE[nazvy[s]].toLowerCase()}.`);
        });
      }
    }
    const karty = h('div', {}, box);
    function kresli() {
      karty.innerHTML = '';
      let oddil = '';
      for (const p of seznam) {
        if (p.oddil !== oddil) { oddil = p.oddil; h('h3', { text: oddil }, karty); }
        karta(karty, p, o);
      }
    }
    kresli();

    let vyrizeno = !hotovo;
    const pata = h('div', { class: 'lista-akci' }, box);
    if (hotovo) {
      h('button', { type: 'button', class: 'hlavni', text: 'Sloučit podle výběru' }, pata).addEventListener('click', () => {
        const s = sloz(v, a, b, seznam, volby, vychozi, zaklad);
        vyrizeno = true;
        N.zavri();
        hotovo(s);
        document.getElementById('formular').focus({ preventScroll: true });
      });
      h('button', { type: 'button', text: 'Rozhodnout později' }, pata).addEventListener('click', () => N.zavri());
    } else {
      for (const t of x.tlacitka || []) h('button', { type: 'button', class: t.hlavni ? 'hlavni' : null, text: t.text }, pata).addEventListener('click', t.fn);
      h('button', { type: 'button', text: 'Zavřít' }, pata).addEventListener('click', () => N.zavri());
    }

    /** Zavřeno bez sloučení: rozhodnutí zůstane v pruhu nad listem, i s tím, co už je vybrané. */
    function odlozeno() {
      if (vyrizeno) return;
      const vse = (s) => { const t = nacti(); hotovo(sloz(v, t.a, t.b, t.seznam, new Map(t.seznam.map((y) => [y.klic, s])), s)); };
      CL.pruh('Sloučení dvou verzí listu není hotové. Váš výběr si stránka pamatuje, dokud ji nezavřete.', [
        { text: 'Pokračovat ve výběru', hlavni: true, akce: () => otevri({ ...x, volby }) },
        { text: VSE[nazvy.a], akce: () => vse('a') },
        { text: VSE[nazvy.b], akce: () => vse('b') },
      ], true);
      setTimeout(() => { const t = document.querySelector('#pruh button'); if (t && !document.querySelector('dialog[open]')) t.focus(); }, 0);
    }
    N.otevri(hotovo ? 'Vybrat text po polích' : 'Rozdíly mezi verzemi', box, odlozeno);
  }

  return { otevri, polozky, sloz, rozdilSlov };
})();
