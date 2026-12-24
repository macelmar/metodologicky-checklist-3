/* Scénář rozhovoru (kvalitativní verze): otázky a doplňující otázky, vazba na dílčí otázky z listu, odhad návodných,
   uzavřených a dvojitých otázek (kontrolaOtazky, používá ji i kontrola.js), čtecí zobrazení při rozhovoru a tisk s místem
   na poznámky.
   Stav: CL.stav[v].s = { o: [{ q: hlavní otázka, d: doplňující po řádcích, v?: [čísla dílčích otázek] nebo [0] = úvodní
   nebo závěrečná }] }. Co už bylo při rozhovoru položeno, do odkazu nepatří: drží se 12 hodin v prohlížeči (klíč polozene:<id listu>). */
'use strict';
window.Scenar = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { najdi, vstupPodle, policko, hodnota } = N;

  // ---------- kontrola otázky: odhad podle slov, vždy jen „možná“ ----------
  const TAZACI = new RegExp('^(co|čeho|čemu|čem|čím|kdo|koho|komu|kom|kým|kdy|odkdy|dokdy|kde|kam|kudy|odkud|proč|kolik|nakolik|kolikrát|' +
    'čí|nač|zač|jak|jak(ý|á|é|ou|ého|ému|ém|ým|ých|ými)|kter(ý|á|é|í|ou|ého|ému|ém|ým|ých|ými))$');
  const VYZVA = /^(popi[šs]|vypráv[ěe]j|povyprávěj|řekn[iě]|pověz|přibliž|zkus(te)?$|představ|vzpome[ňn]|vysvětl|uveď|ukaž|pokračuj|rozveď|zamysl|vybavte|shrň|dejte|jmenuj|porovnej|srovnej|doplň)/;
  // zdvořilá prosba: „Mohl/a byste mi popsat…“, „Řekl/a byste mi…“; počítá se jen spolu se slovesem mluvení
  const PROSBA = /^(ne)?(můžete|můžeš|mohl|mohla|mohli|mohly|řekl|řekla|popsal|popsala|zkusil|zkusila|chtěl|chtěla|chcete|chceš|dokážete|dokážeš|dokázal|dokázala|umíte|umíš|uměl|uměla|přiblížil|přiblížila|vysvětlil|vysvětlila|vyprávěl|vyprávěla|pověděl|pověděla|uvedl|uvedla|povíte|řeknete)$/;
  const MLUVENI = /^(popsat|popsal|popsala|říct|říci|řekl|řekla|řeknete|povědět|povíte|pověděl|pověděla|vyprávět|vyprávěl|vyprávěla|povyprávět|přiblížit|přiblížil|přiblížila|vysvětlit|vysvětlil|vysvětlila|ukázat|uvést|uvedl|uvedla|rozvést|představit|shrnout|doplnit|dodat|nastínit|jmenovat|porovnat|srovnat|zmínit|upřesnit|popovídat)$/;
  const PAMET = /^(vzpom|vybav|pamatuj)/;                        // „Vzpomenete si, jak to začalo?“
  const VEDLEJSI = new Set(['když', 'pokud', 'kdyby', 'kdybyste', 'kdybys', 'až', 'jakmile', 'jestliže', 'než', 'zatímco', 'dokud', 'ačkoli', 'přestože']);
  const VYCPAVKY = new Set(['a', 'tak', 'takže', 'no', 'teď', 'nyní', 'prosím', 'ještě', 'dobře', 'nakonec', 'potom', 'i']);
  const PREDLOZKY = new Set(['v', 've', 's', 'se', 'z', 'ze', 'k', 'ke', 'na', 'o', 'u', 'pro', 'od', 'do', 'za', 'po', 'před', 'při']);
  const NEZAPOR = /^(nebo|nej|než|nech|nedávno|nedaleko|několik|někd|něco|něja|něk)/;      // slova na ne-, která nejsou zápor
  const PRIPOJENE = new Set(['že ano', 'že jo', 'že ne', 'že', 'viďte', 'viď', 'ne', 'no ne', 'nemám pravdu', 'nemyslíte', 'není to tak']);
  const ZLE = /^(z|po)?nič(í|il|ila|ilo|ily|ili)$|^(u|po)?škod(í|il|ila|ilo|ily|ili)$|^poškozuj|^(z|po)?kaz(í|il|ila|ilo|ily|ili)$|^negativně$|^špatně$|^zhorš(uje|ují|il|ila|ilo|ily)|^škodliv|^toxick/;
  const DOBRE = /^pozitivně$|^pom(ohl|ohla|ohlo|ohly|ohli|áhá|áhají|áhal|áhala|áhalo)$|^prosp(ívá|ívají|ěl|ěla|ělo)$|^zlepš(uje|ují|il|ila|ilo|ily)|^obohat/;
  const MIRNE = /^pom|^zlepš|^zhorš/;                            // „Co vám pomohlo?“ je běžná otázka, „Jak vám to pomohlo?“ předpokládá, že ano
  const PRIDAVNE = /^(špatn|škodliv|nebezpečn|hrozn|skvěl)/;     // „Proč je … tak špatné?“, „Jak hrozné to bylo?“

  const slova = (t) => t.replace(/[^a-záčďéěíňóřšťúůýž0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const bezVycpavek = (w) => { let i = 0; while (i < w.length - 1 && VYCPAVKY.has(w[i])) i++; return w.slice(i); };

  /** Rozebere jednu větu: části mezi čárkami, první hlavní část a jestli je otázka otevřená. */
  function veta(t) {
    const casti = t.split(/[,;:–—]|\s-\s/).map((x) => bezVycpavek(slova(x))).filter((w) => w.length);
    let i = 0;
    while (i < casti.length - 1 && VEDLEJSI.has(casti[i][0])) i++;
    const hlavni = casti[i] || [], dalsi = casti[i + 1] || [];
    const zjistovaci = ['jestli', 'zda', 'zdali', 'že'].includes(dalsi[0]) || hlavni.includes('jestli') || hlavni.includes('zda');
    const otevrena = hlavni.some((w) => TAZACI.test(w)) || VYZVA.test(hlavni[0] || '') ||
      (PROSBA.test(hlavni[0] || '') && hlavni.some((w) => MLUVENI.test(w)) && !zjistovaci) ||
      (PAMET.test(hlavni[0] || '') && TAZACI.test(dalsi[0] || '')) ||
      (hlavni[0] === 'je' && hlavni.includes('něco'));                                  // „Je ještě něco, co byste chtěl/a dodat?“
    return { casti, hlavni, otevrena, otaznik: t.includes('?'), vse: slova(t) };
  }

  /** Slovo, které už samo hodnotí. Když otázka nabízí obě strany (zlepšilo i zhoršilo), je vyvážená. */
  function hodnoticiSlovo(x) {
    let zle = '', dobre = '';
    for (const c of x.casti) {
      c.forEach((w, i) => {
        if (MIRNE.test(w) && c.slice(0, i).some((y) => ['co', 'kdo', 'kdy', 'kde', 'čím', 'čem'].includes(y))) return;
        if (w === 'špatně' && c.some((y) => /^cít/.test(y))) return;                    // „cítit se špatně“ popisuje stav
        if (ZLE.test(w) || (PRIDAVNE.test(w) && ['tak', 'jak'].includes(c[i - 1]))) zle = zle || w;
        if (DOBRE.test(w)) dobre = dobre || w;
      });
    }
    return zle && dobre ? '' : zle || dobre;
  }

  function dveVJedne(x) {
    const w = x.vse, casAMisto = ['kdy', 'kde', 'kam'], jeNeco = x.hlavni[0] === 'je' && x.hlavni.includes('něco');
    return w.some((s, i) => {
      if (i === 0 || !['a', 'nebo'].includes(s)) return false;
      const dalsi = PREDLOZKY.has(w[i + 1]) ? w[i + 2] : w[i + 1];
      if (casAMisto.includes(w[i - 1]) && casAMisto.includes(dalsi)) return false;      // „kdy a kde se to stalo“
      if (jeNeco && /^(co|čeho|čemu|čem|čím)$/.test(dalsi || '')) return false;          // „Je něco, na co jsem se nezeptala a co byste chtěl/a dodat?“
      return TAZACI.test(dalsi || '') || ['jestli', 'zda'].includes(dalsi);
    });
  }

  /** Vrátí seznam upozornění k otázce (prázdný = nic nápadného). krajni = úvodní nebo závěrečná otázka, ta uzavřená být může. */
  function kontrolaOtazky(text, krajni) {
    const t = String(text || '').trim().replace(/^\d+\s*[.)]\s*/, '').toLowerCase()
      .replace(/([a-záčďéěíňóřšťúůýž])(\/[aiy]|\([aiy]\))+(?![a-záčďéěíňóřšťúůýž])/g, '$1');      // mohl/a, mohl(a) → mohl
    if (!t) return [];
    const vety = (t.match(/[^.!?…]+[.!?…]*/g) || []).map(veta).filter((x) => x.vse.length);
    const otazky = vety.filter((x) => x.otaznik);
    const out = [];
    let hodnoti = '', navodna = false;
    for (const x of vety) {
      hodnoti = hodnoti || hodnoticiSlovo(x);
      const prvni = x.hlavni[0] || '', posledni = (x.casti[x.casti.length - 1] || []).join(' ');
      if (x.vse.some((w, i) => w === 'přece' && !['jen', 'jenom'].includes(x.vse[i + 1]))) navodna = true;
      if (!x.otaznik) continue;
      if (x.casti.length > 1 && PRIPOJENE.has(posledni)) navodna = true;                // „…, že ano?“
      if (!x.otevrena && /^ne/.test(prvni) && !NEZAPOR.test(prvni)) navodna = true;     // „Nemyslíte, že…?“
      if (!x.otevrena && x.vse.some((w) => ['určitě', 'jistě', 'samozřejmě'].includes(w))) navodna = true;
      if (/^souhlas/.test(prvni) && x.casti.some((c) => c[0] === 'že')) navodna = true;
    }
    if (navodna) out.push('Možná návodná otázka: napovídá odpověď.');
    else if (hodnoti) out.push(`Možná návodná otázka: slovo „${hodnoti}“ už hodnotí.`);
    else {
      const uzavrena = otazky.find((x) => !x.otevrena);
      if (uzavrena && !krajni) {
        const nabidka = uzavrena.vse.some((w) => ['nebo', 'anebo', 'či'].includes(w));
        out.push(`Možná uzavřená otázka: ${nabidka ? 'nabízí hotové odpovědi' : 'dá se na ni odpovědět ano, nebo ne'}. Zkuste začít slovem „Jak“, „Co“ nebo „Popište“.`);
      }
    }
    if (otazky.length > 1 || vety.some(dveVJedne)) out.push('Možná dvě otázky v jedné.');
    return out;
  }

  // ---------- čtení stavu a listu (data mohou být z cizího odkazu) ----------
  const text = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
  /** Otázky ze stavu: jen známé klíče a správné typy. */
  function nacti(v) {
    const s = CL.stav[v].s;
    return (s && Array.isArray(s.o) ? s.o : []).filter((x) => x && typeof x === 'object').slice(0, 200).map((x) => {
      const vazby = [...new Set((Array.isArray(x.v) ? x.v : []).filter((n) => Number.isInteger(n) && n >= 0 && n < 100))].sort((a, b) => a - b);
      return { q: text(x.q), d: text(x.d), v: vazby.includes(0) ? [0] : vazby };
    });
  }
  const vyplnene = (o) => o.filter((x) => x.q.trim() || x.d.trim());
  const doplnujici = (x) => x.d.split('\n').map((y) => y.trim()).filter(Boolean);
  const pevne = (t) => t.trim().replace(/(^|\s)([ksvzouai])\s+/gi, '$1$2\u00a0');              // předložka nezůstane na konci řádku
  const nazevVazby = (n) => (n ? `VO${n}` : 'úvodní nebo závěrečná');

  const poleDilcich = (v) => najdi(v, (e) => e.k === 'field' && (e.label || '').trim() === 'DÍLČÍ OTÁZKY');
  /** Dílčí otázky z listu: řádky „VO1: …“, „1. …“ i bez čísel; řádek bez čísla pod očíslovaným k němu patří. */
  function dilciOtazky(v) {
    const out = [];
    let cislovane = false;
    for (const radek of hodnota(v, poleDilcich(v)).split('\n')) {
      const r = radek.trim().replace(/^[-–•*]\s*/, '');
      if (!r) continue;
      const m = r.match(/^VO\s*(\d{1,2})\s*[:.)–-]?\s*(.*)$/i) || r.match(/^(\d{1,2})\s*[:.)]\s*(.*)$/);
      if (m && +m[1] > 0) {
        cislovane = true;
        const mam = out.find((x) => x.n === +m[1]);
        if (mam) mam.x += ' ' + m[2]; else out.push({ n: +m[1], x: m[2] });
      } else if (cislovane) out[out.length - 1].x += ' ' + r;
      else out.push({ n: out.length + 1, x: r });
    }
    return out.map((x) => ({ n: x.n, x: x.x.trim() })).filter((x) => x.x).slice(0, 12);
  }

  /** „60“ → [60, 60], „8–10“ → [8, 10]; bez čísla null. */
  function rozsah(t) {
    const m = text(t).replace(/,/g, '.').match(/(\d+(?:\.\d+)?)(?:\s*(?:[-–—]|až|do)\s*(\d+(?:\.\d+)?))?/);
    if (!m) return null;
    const a = parseFloat(m[1]), b = m[2] ? parseFloat(m[2]) : a;
    return [Math.min(a, b), Math.max(a, b)];
  }
  /** Délka rozhovoru z listu v minutách, nebo null, když z pole nejde poznat. */
  function delkaRozhovoru(v) {
    const t = hodnota(v, vstupPodle(v, 'délka rozhovoru (min)')), r = rozsah(t);
    if (!r) return null;
    const m = r.map((x) => (/hod|\d\s*h(\s|$)/i.test(t) ? x * 60 : x));
    return m[0] >= 10 && m[1] <= 600 ? m : null;
  }
  const naPul = (x) => String(x >= 10 ? Math.round(x) : Math.round(x * 2) / 2).replace('.', ',');
  const rozpeti = (a, b) => (naPul(a) === naPul(b) ? naPul(a) : `${naPul(a)}\u2060–\u2060${naPul(b)}`);

  /** Nástroje k rozhovorům se v nabídce neukazují, když jsou data v listu jen něco jiného. */
  function maRozhovory(v) {
    const ma = (id) => !!id && CL.stav[v].c.has(id);
    return ma('kf7vl') || ma('8zoaq') || !['zm9fq', '0ejoo', 'nw0mc', (CL.D.role[v] || {})['data-otevrene']].some(ma);
  }

  const roste = (ta) => { const d = ta.closest('dialog'), y = d ? d.scrollTop : 0; Formular.roztahni(ta); if (d) d.scrollTop = y; };

  // ---------- okno nástroje ----------
  function scenar(v) {
    const o = nacti(v);
    if (!o.length) o.push({ q: '', d: '', v: [] });
    const vo = dilciOtazky(v), delka = delkaRozhovoru(v);
    const karty = new Map();                         // otázka → { el, q: pole, upozorni, cisluj }
    let vratit = false;                              // je vidět oznámení s tlačítkem Vrátit zpět
    const uloz = N.prubezne(() => {
      const ciste = vyplnene(o).map((x) => (x.v.length ? { q: x.q, d: x.d, v: x.v } : { q: x.q, d: x.d }));
      CL.nastavData(v, 's', ciste.length ? { o: ciste } : null);
    });

    const box = h('div', { class: 'scenar-okno' });
    h('p', { class: 'poznamka', text: 'Hlavní otázky pište po jedné, doplňující otázky pod ně, každou na nový řádek. Upozornění pod otázkou ' +
      'je odhad podle jejích slov. Když nesedí, nechte otázku, jak je.' }, box);
    const souhrn = h('div', { class: 'vysledek', role: 'status' }, box);
    const pokryti = h('div', { class: 'scenar-pokryti' }, box);
    const akce = h('div', { class: 'scenar-akce' }, box);
    const cist = CL.tlacitko('Použít při rozhovoru', 'oko', akce);
    const tisk = CL.tlacitko('Vytisknout s místem na poznámky', 'tisk', akce);
    const seznam = h('div', { class: 'scenar-seznam' }, box);
    const hlaseni = h('p', { class: 'sr', role: 'status' }, box);
    const pata = h('div', { class: 'lista-akci' }, box);
    const hotovo = h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata);
    const pridat = CL.tlacitko('Přidat otázku', 'plus', pata);

    function ukazSouhrn() {
      const hl = o.filter((x) => x.q.trim()).length, dopl = o.reduce((n, x) => n + doplnujici(x).length, 0);
      let cas = '';
      if (hl && delka) {
        cas = `Při délce rozhovoru ${rozpeti(...delka)} min vychází na jednu hlavní otázku i s doplňujícími průměrně ${rozpeti(delka[0] / hl, delka[1] / hl)} min.` +
          (delka[1] / hl < 5 ? ' Stačí to na odpověď i na doplňující otázky?' : '');
      } else if (hl) cas = 'Až v listu vyplníte délku rozhovoru, ukáže se tu průměrný čas na jednu hlavní otázku.';
      const pocty = !hl && !dopl ? 'Zatím žádná otázka' : `${CL.tvar(hl, 'hlavní otázka', 'hlavní otázky', 'hlavních otázek')}, ${CL.tvar(dopl, 'doplňující', 'doplňující', 'doplňujících')}`;
      if (souhrn.dataset.t === pocty + cas) return;                                     // stejný text se znovu nehlásí
      souhrn.dataset.t = pocty + cas;
      souhrn.innerHTML = '';
      h('div', { class: 'scenar-pocet', text: pocty }, souhrn);
      if (cas) h('div', { text: cas }, souhrn);
      cist.disabled = tisk.disabled = !vyplnene(o).length;
    }

    function ukazPokryti() {
      pokryti.innerHTML = '';
      if (!vo.length) {
        const p = h('p', { class: 'poznamka', text: 'Až v listu vyplníte dílčí otázky, půjde u každé otázky scénáře označit, ke které z nich patří. ' }, pokryti);
        const e = poleDilcich(v);
        if (e) h('button', { type: 'button', class: 'odkazove', text: 'Vyplnit dílčí otázky' }, p)
          .addEventListener('click', () => { N.zavri(); Formular.ukaz(v, e.id); });
        return;
      }
      h('h3', { text: 'Kolik otázek patří k dílčím otázkám' }, pokryti);
      const ul = h('ul', {}, pokryti), psane = vyplnene(o), neco = psane.some((x) => x.v.length);
      for (const d of vo) {
        const n = psane.filter((x) => x.v.includes(d.n)).length;
        const li = h('li', { class: neco && !n ? 'chybi' : null }, ul);
        h('span', { class: 'scenar-vo', text: `VO${d.n}` }, li);
        h('span', { text: d.x }, li);
        h('span', { class: 'scenar-kolik', text: CL.tvar(n, 'otázka', 'otázky', 'otázek') }, li);
      }
      const uvodni = psane.filter((x) => x.v.includes(0)).length, bez = psane.filter((x) => !x.v.length).length;
      if (psane.length) h('p', { class: 'poznamka', text: `Úvodní nebo závěrečné: ${uvodni}. Zatím neoznačené: ${bez}.` }, pokryti);
    }

    /** Přepínače pod otázkou: dílčí otázky, nebo „úvodní nebo závěrečná“ (jedno vylučuje druhé). */
    function vazby(x, kam) {
      const cisla = [...new Set([...vo.map((d) => d.n), ...x.v.filter((n) => n)])];     // i vazba na otázku, která už v listu není
      if (!cisla.length && !x.v.length) return null;
      h('p', { class: 'scenar-popisek', 'aria-hidden': 'true', text: 'K čemu otázka patří' }, kam);
      const sk = h('div', { class: 'scenar-vazby', role: 'group' }, kam), tl = [];
      const stav = () => tl.forEach(([n, b]) => b.setAttribute('aria-pressed', String(x.v.includes(n))));
      for (const n of [...cisla, 0]) {
        const d = vo.find((y) => y.n === n), popis = n ? `VO${n}: ${d ? d.x : 'v listu není'}` : nazevVazby(0);
        const b = h('button', { type: 'button', class: 'scenar-vazba', title: popis, 'aria-label': popis }, sk);
        if (n) h('b', { text: `VO${n}` }, b);
        h('span', { text: n ? (d ? d.x : 'v listu není') : popis }, b);
        b.addEventListener('click', () => {
          x.v = x.v.includes(n) ? x.v.filter((y) => y !== n) : n ? [...x.v.filter((y) => y), n].sort((p, q) => p - q) : [0];
          stav();
          karty.get(x).upozorni();
          uloz();
          ukazPokryti();
        });
        tl.push([n, b]);
      }
      stav();
      return sk;
    }

    function karta(x) {
      const el = h('div', { class: 'scenar-karta', role: 'group', tabindex: '-1' });
      const id = 'sc-' + CL.noveId(5);
      const telo = h('div', { class: 'scenar-telo' }, el);
      const lq = h('label', { class: 'scenar-cislo', for: id }, telo);
      const q = h('textarea', { rows: 1, id, spellcheck: 'true' }, telo);
      q.value = x.q;
      const wq = h('div', { class: 'scenar-upozorneni' }, telo);
      h('label', { class: 'scenar-popisek', for: id + 'd', text: 'Doplňující otázky, každá na nový řádek' }, telo);
      const d = h('textarea', { rows: 1, id: id + 'd', class: 'scenar-doplnujici', spellcheck: 'true' }, telo);
      d.value = x.d;
      const wd = h('div', { class: 'scenar-upozorneni' }, telo);
      const sk = vazby(x, telo);
      const ovl = h('div', { class: 'scenar-ovladani' }, el);
      const tl = (znak, popis) => { const b = h('button', { type: 'button' }, ovl); h('span', { text: znak, 'aria-hidden': 'true' }, b); h('span', { class: 'scenar-tl-text', text: popis }, b); return b; };
      const nahoru = tl('↑', 'Nahoru'), dolu = tl('↓', 'Dolů'), pryc = tl('×', 'Odebrat');

      const upozorni = () => {
        wq.innerHTML = '';
        wd.innerHTML = '';
        for (const w of kontrolaOtazky(x.q, x.v.includes(0))) h('p', { class: 'upozorneni-otazky', text: w }, wq);
        doplnujici(x).forEach((r, i) => { for (const w of kontrolaOtazky(r, x.v.includes(0))) h('p', { class: 'upozorneni-otazky', text: `Doplňující ${i + 1}: ${w}` }, wd); });
      };
      for (const [ta, k] of [[q, 'q'], [d, 'd']]) {
        ta.addEventListener('input', () => { x[k] = ta.value; roste(ta); upozorni(); uloz(); ukazSouhrn(); ukazPokryti(); });
      }
      nahoru.addEventListener('click', () => posun(x, -1, nahoru, dolu));
      dolu.addEventListener('click', () => posun(x, 1, dolu, nahoru));
      pryc.addEventListener('click', () => odeber(x));
      upozorni();
      karty.set(x, { el, q, upozorni, cisluj(i) {
        lq.textContent = `${i + 1}. hlavní otázka`;
        el.setAttribute('aria-label', `Otázka ${i + 1}`);
        d.setAttribute('aria-label', `Doplňující otázky k otázce ${i + 1}, každá na nový řádek`);
        if (sk) sk.setAttribute('aria-label', `K čemu patří otázka ${i + 1}`);
        nahoru.setAttribute('aria-label', `Posunout otázku ${i + 1} nahoru`);
        dolu.setAttribute('aria-label', `Posunout otázku ${i + 1} dolů`);
        pryc.setAttribute('aria-label', `Odebrat otázku ${i + 1}`);
        nahoru.disabled = i === 0;
        dolu.disabled = i === o.length - 1;
      } });
      return el;
    }

    const vloz = (x, i) => seznam.insertBefore(karty.has(x) ? karty.get(x).el : karta(x), seznam.children[i] || null);
    const poZmene = () => { o.forEach((x, i) => karty.get(x).cisluj(i)); ukazSouhrn(); ukazPokryti(); };
    const roztahniVse = () => seznam.querySelectorAll('textarea').forEach(roste);

    /** Posune otázku o jedno místo; tlačítko zůstane pod prstem i s fokusem, na kraji ho převezme druhé. */
    function posun(x, smer, tlacitko, druhe) {
      const i = o.indexOf(x), kam = i + smer;
      if (kam < 0 || kam >= o.length) return;
      const okno = seznam.closest('dialog'), pred = tlacitko.getBoundingClientRect().top;
      o.splice(kam, 0, o.splice(i, 1)[0]);
      const el = karty.get(x).el;
      el.remove();
      seznam.insertBefore(el, seznam.children[kam] || null);
      poZmene();
      uloz();
      (tlacitko.disabled ? druhe : tlacitko).focus({ preventScroll: true });
      okno.scrollTop += tlacitko.getBoundingClientRect().top - pred;
      hlaseni.textContent = `Otázka je teď ${kam + 1}. z ${o.length}.`;
    }

    function odeber(x) {
      const i = o.indexOf(x), prazdna = !x.q.trim() && !x.d.trim();
      o.splice(i, 1);
      karty.get(x).el.remove();
      if (!o.length) { o.push({ q: '', d: '', v: [] }); vloz(o[0], 0); }
      poZmene();
      uloz();
      const dal = karty.get(o[Math.min(i, o.length - 1)]);
      dal.el.focus({ preventScroll: true });
      dal.el.scrollIntoView({ block: 'nearest' });
      if (prazdna) return;
      vratit = true;
      CL.zprava(`Otázka ${i + 1} je odebraná.`, false, { text: 'Vrátit zpět', fn: () => {
        vratit = false;
        if (!box.isConnected) return;
        if (o.length === 1 && !vyplnene(o).length) { karty.get(o[0]).el.remove(); o.length = 0; }   // náhradní prázdná otázka
        const kam = Math.min(i, o.length);
        o.splice(kam, 0, x);
        vloz(x, kam);
        poZmene();
        uloz();
        karty.get(x).el.scrollIntoView({ block: 'nearest' });
        karty.get(x).el.focus({ preventScroll: true });
      } });
    }

    pridat.addEventListener('click', () => {
      const x = { q: '', d: '', v: [] };
      o.push(x);
      vloz(x, o.length - 1);
      poZmene();
      seznam.lastChild.querySelectorAll('textarea').forEach(roste);
      karty.get(x).q.focus({ preventScroll: true });
      seznam.lastChild.scrollIntoView({ block: 'nearest' });
    });
    hotovo.addEventListener('click', () => N.zavri());
    cist.addEventListener('click', () => cteni(v, vyplnene(o)));
    tisk.addEventListener('click', () => vytiskni(vyplnene(o)));

    o.forEach(vloz);
    poZmene();
    N.otevri('Scénář rozhovoru', box, () => {
      window.removeEventListener('resize', roztahniVse);
      if (vratit) CL.zprava('');                      // tlačítko Vrátit zpět by patřilo k zavřenému oknu
    });
    window.addEventListener('resize', roztahniVse);
    roztahniVse();
  }

  // ---------- použití při rozhovoru: jedna otázka přes celou obrazovku ----------
  let polozene = { list: '', texty: new Set() };      // otázky, které už zazněly; telefon může stránku během rozhovoru zahodit, proto i v prohlížeči
  function cteni(v, o) {
    if (!o.length) return;
    const list = CL.stav[v].i;
    if (polozene.list !== list) {
      const u = CL.lsJson('polozene:' + list, null);
      polozene = { list, texty: new Set(u && CL.tedMin() - u.d < 720 && Array.isArray(u.t) ? u.t : []) };
    }
    const ulozPolozene = () => { if (!CL.jeUkazka(v)) CL.lsSet('polozene:' + list, JSON.stringify({ d: CL.tedMin(), t: [...polozene.texty] })); };
    const klic = (x) => `${x.q}\n${x.d}`, jePolozena = (x) => polozene.texty.has(klic(x));
    let i = Math.max(0, o.findIndex((x) => !jePolozena(x))), zamek = null;

    const okno = h('dialog', { class: 'cteni no-print', 'aria-labelledby': 'cteni-otazka' }, document.body);
    const hlava = h('div', { class: 'cteni-hlava' }, okno);
    const kde = h('p', { class: 'cteni-kde', role: 'status' }, hlava);
    const znovu = h('button', { type: 'button', class: 'male', text: 'Nový rozhovor' }, hlava);
    const zavrit = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': 'Zpět do scénáře' }, hlava);
    zavrit.appendChild(CL.ikona('krizek'));
    const cisla = h('div', { class: 'cteni-cisla', role: 'group', 'aria-label': 'Přejít na otázku' }, okno);
    const telo = h('div', { class: 'cteni-telo' }, okno);
    const stred = h('div', { class: 'cteni-stred' }, telo);
    const otazka = h('h2', { id: 'cteni-otazka', tabindex: '-1' }, stred);
    const dopl = h('ul', {}, stred);
    const pata = h('div', { class: 'cteni-pata' }, okno);
    const zpet = CL.tlacitko('Předchozí', 'sipkaVlevo', pata);
    const hotova = CL.tlacitko('Položeno', 'fajfka', pata, 'cteni-polozeno');
    const dalsi = CL.tlacitko('Další', null, pata, 's-ikonou');
    dalsi.appendChild(CL.ikona('sipkaVpravo'));
    const tlCisla = o.map((x, j) => {
      const b = h('button', { type: 'button', text: String(j + 1) }, cisla);
      b.addEventListener('click', () => jdi(j));
      return b;
    });

    function vykresli() {
      const x = o[i], hotovo = o.filter(jePolozena).length;
      kde.textContent = `Otázka ${i + 1} z ${o.length}`;
      h('span', { text: `, položeno ${hotovo}` }, kde);
      znovu.hidden = !hotovo;
      otazka.textContent = pevne(x.q) || 'Bez hlavní otázky';
      dopl.innerHTML = '';
      for (const y of doplnujici(x)) h('li', { text: pevne(y) }, dopl);
      dopl.hidden = !dopl.children.length;
      stred.classList.toggle('polozena', jePolozena(x));
      hotova.setAttribute('aria-pressed', String(jePolozena(x)));
      // na kraji zůstane tlačítko dosažitelné, aby se neztratil fokus
      zpet.setAttribute('aria-disabled', String(i === 0));
      dalsi.setAttribute('aria-disabled', String(i === o.length - 1));
      tlCisla.forEach((b, j) => {
        b.classList.toggle('polozena', jePolozena(o[j]));
        b.setAttribute('aria-label', `Otázka ${j + 1}${jePolozena(o[j]) ? ', položeno' : ''}`);
        if (j === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
    }
    function jdi(kam) {
      if (kam < 0 || kam >= o.length) return;
      i = kam;
      vykresli();
      telo.scrollTop = 0;
      tlCisla[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    zpet.addEventListener('click', () => jdi(i - 1));
    dalsi.addEventListener('click', () => jdi(i + 1));
    hotova.addEventListener('click', () => {
      const k = klic(o[i]);
      if (polozene.texty.has(k)) polozene.texty.delete(k); else polozene.texty.add(k);
      ulozPolozene();
      vykresli();
    });
    znovu.addEventListener('click', () => {
      const dosud = polozene.texty;
      polozene.texty = new Set();
      ulozPolozene();
      jdi(0);
      otazka.focus({ preventScroll: true });
      CL.zprava('Označení „položeno“ je smazané.', false, { text: 'Vrátit zpět', fn: () => { polozene.texty = dosud; ulozPolozene(); vykresli(); } });
    });
    zavrit.addEventListener('click', () => okno.close());
    okno.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') jdi(i + 1); else if (e.key === 'ArrowLeft') jdi(i - 1);
    });
    // displej při rozhovoru nezhasne (kde to prohlížeč umí); po návratu na stránku se o to požádá znovu
    const nezhasinat = async () => { try { if (document.visibilityState === 'visible') zamek = await navigator.wakeLock.request('screen'); } catch (_) { zamek = null; } };
    if (navigator.wakeLock) { nezhasinat(); document.addEventListener('visibilitychange', nezhasinat); }
    okno.addEventListener('close', () => {
      document.removeEventListener('visibilitychange', nezhasinat);
      if (zamek) zamek.release().catch(() => {});
      const z = document.getElementById('zprava');
      if (okno.contains(z)) { CL.zprava(''); document.body.appendChild(z); }            // společné oznámení se nesmí smazat s oknem
      okno.remove();
    });
    vykresli();
    okno.showModal();
    otazka.focus({ preventScroll: true });
  }

  // ---------- tisk scénáře s místem na poznámky ----------
  /** Místo listu se vytiskne scénář; s prvním klepnutím nebo klávesou po tisku platí zase tisk celého listu.
      Na telefonu se na afterprint nespoléhá, může přijít dřív, než se stránky připraví. */
  function jenScenar() {
    const root = document.documentElement;
    const konec = () => {
      root.classList.remove('tisk-scenare');
      for (const u of ['pointerdown', 'keydown']) document.removeEventListener(u, konec, true);
      window.removeEventListener('afterprint', konec);
    };
    root.classList.add('tisk-scenare');
    for (const u of ['pointerdown', 'keydown']) document.addEventListener(u, konec, true);
    if (!window.matchMedia('(pointer: coarse)').matches) window.addEventListener('afterprint', konec);
  }
  function vytiskni(o) {
    if (!o.length) return;
    let list = document.getElementById('tisk-scenar');
    if (!list) list = h('div', { id: 'tisk-scenar' }, document.body);
    list.innerHTML = '';
    h('h1', { text: 'Scénář rozhovoru' }, list);
    const udaje = h('div', { class: 'ts-udaje' }, list);
    for (const u of ['Kód', 'Datum', 'Začátek', 'Konec']) h('span', { text: u }, h('div', {}, udaje));
    o.forEach((x, i) => {
      const s = h('section', {}, list);
      const hl = h('div', { class: 'ts-otazka' }, s);
      h('span', { class: 'ts-cislo', text: `${i + 1}.` }, hl);
      h('p', { text: pevne(x.q) }, hl);
      if (x.v.length && x.v[0]) h('span', { class: 'ts-vo', text: x.v.map(nazevVazby).join(', ') }, hl);
      const dopl = doplnujici(x);
      if (dopl.length) { const ul = h('ul', {}, s); for (const y of dopl) h('li', { text: pevne(y) }, ul); }
      for (let j = 0; j < 4; j++) h('div', { class: 'ts-linka' }, s);
    });
    jenScenar();
    window.print();
  }

  // ---------- příloha k tisku ----------
  function prilohaScenar(v) {
    const o = vyplnene(nacti(v));
    if (!o.length) return null;
    const sek = h('section', { class: 'scenar-priloha' });
    h('h2', { text: 'Scénář rozhovoru' }, sek);
    const ol = h('ol', {}, sek);
    for (const x of o) {
      const li = h('li', { text: x.q.trim() }, ol);
      if (x.v.length) h('span', { class: 'meta', text: `  (${x.v.map(nazevVazby).join(', ')})` }, li);
      const dopl = doplnujici(x);
      if (dopl.length) { const ul = h('ul', {}, li); for (const y of dopl) h('li', { text: y }, ul); }
    }
    const vo = dilciOtazky(v);
    if (vo.length && o.some((x) => x.v.length)) {
      const t = h('table', {}, sek), hl = h('tr', {}, h('thead', {}, t)), tb = h('tbody', {}, t);
      for (const x of ['Dílčí otázka', 'Otázky ve scénáři']) h('th', { text: x }, hl);
      for (const d of vo) {
        const r = h('tr', {}, tb), cisla = o.map((x, i) => (x.v.includes(d.n) ? i + 1 : 0)).filter(Boolean);
        h('td', { text: `VO${d.n}: ${d.x}` }, r);
        h('td', { text: cisla.join(', ') || 'žádná' }, r);
      }
    }
    return sek;
  }

  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(['Vazba otázek scénáře na dílčí otázky',
    'Castillo-Montoya, M. (2016). Preparing for interview research: The interview protocol refinement framework. The Qualitative Report, 21(5), 811–831.',
    'https://doi.org/10.46743/2160-3715/2016.2337']);
  N.registruj({ verze: 'k', text: 'Scénář rozhovoru', ikona: 'bublina', akce: scenar, poradi: 20,
    kotva: (v) => (policko(v, 'rozhovory') || {}).id, kdy: (v) => maRozhovory(v) || nacti(v).length > 0,
    vysledek: (v) => { const n = nacti(v).filter((x) => x.q.trim()).length; return n ? CL.tvar(n, 'hlavní otázka', 'hlavní otázky', 'hlavních otázek') : ''; } });
  CL.modul({ init() {
    Tisk.priloha(prilohaScenar);
    CL.on('odchod-listu', () => document.querySelectorAll('dialog.cteni').forEach((d) => d.close()));
  } });
  return { scenar, kontrolaOtazky, nacti, dilciOtazky, rozsah, delkaRozhovoru, maRozhovory, roste };
})();
