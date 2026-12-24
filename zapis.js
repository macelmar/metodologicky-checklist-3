/* Zápis výsledku: student opíše čísla z výstupu programu, stránka přepočítá p, dopočítá velikost efektu s 95% CI a složí zápis
   podle APA 7. Výsledky jsou seřazené podle hypotéz z listu. Výpočet stojí na rozděleních z power.js (Power.dist).

   Co se počítá (ověřeno proti R, skripty nejsou součástí webu):
     p     z testové statistiky a df; zapsané p smí být kdekoli v rozmezí, které připouští zaokrouhlení statistiky (jako statcheck)
     d     z t a velikostí skupin, dz z t a n; interval přes necentrální t (jako effectsize v R). U Welchova testu s nestejně
           velkými skupinami potřebuje i SD obou skupin (Delacre et al., 2021)
     r     Fisherova transformace
     b     b ± kritická hodnota t × SE
     η²p, ω²p  z F a df; interval přes necentrální F, λ / (λ + df1 + df2 + 1) (Steiger, 2004; stejně jako MBESS v R)
     V, w  z χ² a N; interval přes necentrální χ²

   Stav: CL.stav[v].vy = { r: [{ h, t, … }], c: '.' }   c jen u zápisu s desetinnou tečkou
     h  hypotéza ('H1') nebo '' u dalších výsledků, t  typ (klíč z TYPY); ostatní jsou texty z polí, prázdné se neukládají:
     s  testová statistika (t, r, F, χ², u regrese b), f  df (u F df1), g  df2, n a m  velikosti skupin (u χ² je n celkové N),
     a a b  SD skupin, e  SE, u  t u regresního koeficientu, w  β, p  p-hodnota z výstupu,
     j  '1' jednostranný test, výsledek v očekávaném směru, '2' v opačném, k  menší rozměr tabulky − 1, nebo 'g' u testu dobré shody,
     o  '1' = ω² místo η²
   Pro ostatní nástroje: Zapis.vysledky(v) → [{ h, typ, text, nesouhlasi }]. */
'use strict';
window.Zapis = (function () {
  const { h } = CL;
  const N = window.Nastroje;

  const TYPY = {
    ti: 't-test pro dvě nezávislé skupiny', tp: 'párový t-test', t1: 'jednovýběrový t-test', r: 'Pearsonova korelace',
    b: 'regresní koeficient', F: 'F-test (ANOVA, blok prediktorů)', c: 'chí-kvadrát test',
  };
  const KLICE = ['s', 'f', 'g', 'n', 'm', 'a', 'b', 'e', 'u', 'w', 'p', 'j', 'k', 'o'];

  // ---------- čísla z polí ----------
  /** Číslo z pole s počtem desetinných míst: { x, d } nebo null. Snese čárku i tečku, minus, mezery, vynechanou nulu (.026) a zápis 2.1e-05. */
  function cislo(s) {
    const t = String(s === undefined || s === null ? '' : s).split('=').pop().replace(/[−–]/g, '-').replace(/\s/g, '').replace(',', '.');
    const m = t.match(/^[-+]?(\d+\.?\d*|\.\d+)(?:e([-+]?\d{1,3}))?$/i);
    if (!m) return null;
    const x = parseFloat(t), d = Math.min(20, Math.max(0, (m[1].split('.')[1] || '').length - (Number(m[2]) || 0)));
    return Number.isFinite(x) && Math.abs(x) < 1e9 ? { x, d } : null;
  }
  /** p-hodnota z výstupu: „0,026“, „.026“, „< .001“; { op, x, d }. */
  function cisloP(s) {
    const m = String(s === undefined || s === null ? '' : s).trim().replace(/^p\s*/i, '').match(/^([<>=≤≥]?)\s*(.+)$/);
    const c = m && cislo(m[2]);
    return c && c.x >= 0 && c.x <= 1 ? { op: { '≤': '<', '≥': '>' }[m[1]] || m[1] || '=', ...c } : null;
  }

  // ---------- meze necentrálních rozdělení ----------
  /** Kořen klesající funkce f na [a, b] půlením. */
  function koren(f, a, b) {
    for (let i = 0; i < 200 && b - a > 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)); i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
    return (a + b) / 2;
  }
  /** Meze parametru necentrality δ, při kterých by takové t bylo na 97,5. a 2,5. percentilu. */
  function mezeT(t, df, uroven = 0.95) {
    const D = Power.dist, a = (1 - uroven) / 2;
    const najdi = (p) => {
      const f = (d) => D.pt(t, df, d, true) - p;                   // klesá s δ
      let krok = 4 * Math.sqrt(1 + (t * t) / (2 * df)) + 1, lo = t - krok, hi = t + krok;
      while (f(lo) < 0 && krok < 1e7) { krok *= 2; lo = t - krok; }
      while (f(hi) > 0 && krok < 1e7) { krok *= 2; hi = t + krok; }
      return koren(f, lo, hi);
    };
    return [najdi(1 - a), najdi(a)];
  }
  /** Meze λ pro F a χ²; cdf(λ) klesá s λ. Když ani λ = 0 nedá tak malou statistiku, je mez 0. Nad milion se nehledá (NaN). */
  function mezeL(cdf, uroven = 0.95) {
    const a = (1 - uroven) / 2;
    return [1 - a, a].map((p) => {
      if (cdf(0) <= p) return 0;
      let hi = 4;
      while (hi < 1e6 && cdf(hi) > p) hi *= 2;
      return hi >= 1e6 ? NaN : koren((l) => cdf(l) - p, 0, hi);
    });
  }

  // ---------- výpočet ----------
  /** Popisky polí podle typu; pořadí = pořadí v kartě. Pole v závorce [klíč, popisek, široké?]. */
  const POLE = {
    ti: [['s', 't'], ['f', 'df'], ['n', 'n v 1. skupině'], ['m', 'n ve 2. skupině'], ['a', 'SD 1. skupiny'], ['b', 'SD 2. skupiny'], ['p', 'p z výstupu']],
    tp: [['s', 't'], ['f', 'df'], ['p', 'p z výstupu']],
    t1: [['s', 't'], ['f', 'df'], ['p', 'p z výstupu']],
    r: [['s', 'r'], ['f', 'df (počet lidí − 2)'], ['p', 'p z výstupu']],
    b: [['s', 'b'], ['e', 'SE'], ['f', 'df reziduí'], ['u', 't (nepovinné)'], ['w', 'β (nepovinné)'], ['p', 'p z výstupu']],
    F: [['s', 'F'], ['f', 'df1'], ['g', 'df2'], ['p', 'p z výstupu']],
    c: [['s', 'χ²'], ['f', 'df'], ['n', 'N celkem'], ['p', 'p z výstupu']],
  };

  /** Tvary tabulky, které dávají dané df: [[menší rozměr − 1, '2 × 4'], …]. */
  function tvary(df) {
    const out = [];
    if (Number.isInteger(df) && df >= 1 && df <= 400) for (let i = 1; i * i <= df; i++) if (df % i === 0) out.push([String(i), `${i + 1} × ${df / i + 1}`]);
    return out;
  }
  const tvarTabulky = (z, df) => {
    const t = tvary(df);
    return z.k === 'g' || t.some(([k]) => k === z.k) ? z.k : t.length === 1 ? t[0][0] : '';
  };
  /** Je to podle df Welchův test? Studentův má df přesně n1 + n2 − 2. */
  const jeWelch = (df, n1, n2) => Math.abs(df.x - (n1 + n2 - 2)) > 0.5 * 10 ** -df.d + 1e-9;
  /** Mají se u Welchova testu ukázat pole pro SD? Jen u nestejně velkých skupin, tam na nich d závisí. */
  function chceSd(z) {
    const df = cislo(z.f), n1 = cislo(z.n), n2 = cislo(z.m);
    return z.t === 'ti' && !!df && !!n1 && !!n2 && n1.x !== n2.x && jeWelch(df, n1.x, n2.x);
  }

  /** Celý výpočet jednoho zápisu. Vrátí { chyby: [{ pole, text }], chybi: [popisky], p, pMin, pMax, es, lo, hi, … }.
      Hotové výsledky si pamatuje, protože při psaní se ptá patka okna i tlačítko v listu na všechny zápisy. */
  const pamet = new Map();
  function spocti(z) {
    const klic = JSON.stringify([tecka, z.t, ...KLICE.map((k) => z[k] || '')]);
    if (!pamet.has(klic)) { if (pamet.size > 300) pamet.clear(); pamet.set(klic, vypocet(z)); }
    return pamet.get(klic);
  }
  function vypocet(z) {
    const D = Power.dist, out = { chyby: [], chybi: [], pozor: [], poznamky: [] };
    const popisek = (k) => (POLE[z.t].find((x) => x[0] === k) || ['', k])[1];
    const cti = (k, plati, chyba, povinne = true) => {
      if (!String(z[k] || '').trim()) { if (povinne) out.chybi.push(popisek(k)); return null; }
      const c = cislo(z[k]);
      if (!c || !plati(c.x)) { out.chyby.push({ pole: k, text: chyba }); return null; }
      return c;
    };
    const kladne = (x) => x > 0, cele = (x) => Number.isInteger(x) && x >= 2;
    // stropy drží výpočet krátký i u nesmyslných čísel z cizího odkazu
    const dfPlati = (x) => x >= 1 && x <= 1e5, tPlati = (x) => Math.abs(x) <= 300, kvadrat = (x) => x >= 0 && x <= 1e4;
    const s = cti('s', { r: (x) => Math.abs(x) < 1, F: kvadrat, c: kvadrat, b: () => true }[z.t] || tPlati,
      { r: 'Korelace je číslo mezi −1 a 1.', F: 'F je nula nebo kladné číslo, nejvýš 10 000.', c: 'χ² je nula nebo kladné číslo, nejvýš 10 000.', b: 'b zapište jako jedno číslo.' }[z.t] || 't zapište jako jedno číslo, nejvýš 300.');
    const df = cti('f', dfPlati, `${z.t === 'F' ? 'df1' : 'df'} je číslo od 1 do 100 000.`);
    const df2 = z.t === 'F' ? cti('g', dfPlati, 'df2 je číslo od 1 do 100 000.') : null;
    const se = z.t === 'b' ? cti('e', kladne, 'SE je kladné číslo.') : null;
    const tB = z.t === 'b' ? cti('u', () => true, 't zapište jako jedno číslo.', false) : null;
    out.beta = z.t === 'b' ? cti('w', () => true, 'β zapište jako jedno číslo.', false) : null;
    out.s = s; out.df = df; out.df2 = df2; out.se = se;
    const strana = z.t === 'F' || z.t === 'c' ? '' : z.j === '1' || z.j === '2' ? z.j : '';
    out.strana = strana;

    // --- p z testové statistiky a rozmezí, které připouští její zaokrouhlení ---
    const pzT = (t, d) => { const dvou = 2 * D.pt(Math.abs(t), d, 0, false); return strana === '1' ? dvou / 2 : strana === '2' ? 1 - dvou / 2 : dvou; };
    const zR = (r, d) => (Math.abs(r) >= 1 ? Infinity : r * Math.sqrt(d / (1 - r * r)));
    if (s && df && (z.t !== 'F' || df2) && (z.t !== 'b' || se)) {
      let p = null, meze = [];
      const pul = 0.5 * 10 ** -s.d, dolu = Math.max(0, Math.abs(s.x) - pul), nahoru = Math.abs(s.x) + pul;
      if (z.t === 'F') { p = (x) => D.pf(x, df.x, df2.x, 0, false); out.stat = s.x; } else if (z.t === 'c') { p = (x) => D.pchisq(x, df.x, 0, false); out.stat = s.x; } else if (z.t === 'r') { p = (x) => pzT(zR(x, df.x), df.x); out.stat = Math.abs(s.x); } else { p = (x) => pzT(x, df.x); out.stat = Math.abs(s.x); }
      meze = [dolu, nahoru];
      if (z.t === 'b') {
        const pulSe = 0.5 * 10 ** -se.d;
        const podil = [dolu / (se.x + pulSe), se.x > pulSe ? nahoru / (se.x - pulSe) : Infinity];
        out.t = tB ? tB.x : s.x / se.x;
        out.tMista = tB ? tB.d : 9;
        if (tB) {
          const pulT = 0.5 * 10 ** -tB.d;
          meze = [Math.max(0, Math.abs(tB.x) - pulT), Math.abs(tB.x) + pulT];
          if (meze[1] < podil[0] || meze[0] > podil[1] || (tB.x * s.x < 0)) out.pozor.push(`Zapsané t neodpovídá podílu b a SE, který je ${f(s.x / se.x, 2)}. Zkontrolujte opis.`);
        } else meze = podil;
        out.stat = Math.abs(out.t);
      }
      out.p = p(out.stat);
      const kraje = meze.map((x) => (x === Infinity ? (strana === '2' ? 1 : 0) : p(x)));
      out.pMin = Math.min(...kraje);
      out.pMax = Math.max(...kraje);
    }

    // --- velikost efektu a interval ---
    if (z.t === 'ti') {
      const n1 = cti('n', cele, 'Počet lidí v 1. skupině je celé číslo, aspoň 2.'), n2 = cti('m', cele, 'Počet lidí ve 2. skupině je celé číslo, aspoň 2.');
      const sd = chceSd(z), s1 = sd ? cti('a', kladne, 'SD je kladné číslo.', false) : null, s2 = sd ? cti('b', kladne, 'SD je kladné číslo.', false) : null;
      if (n1 && n2) out.vahy = [n1.x, n2.x];
      if (s && df && n1 && n2) {
        const [a, b] = [n1.x, n2.x], max = a + b - 2, tol = 0.5 * 10 ** -df.d + 1e-9;
        out.welch = jeWelch(df, a, b);
        if (df.x > max + tol) out.pozor.push(`Při ${a} a ${b} lidech ve skupinách může být df nejvýš ${max}. Zkontrolujte počty lidí a df.`);
        else if (df.x < Math.min(a, b) - 1 - tol) out.pozor.push(`Při ${a} a ${b} lidech ve skupinách má Welchův test df aspoň ${Math.min(a, b) - 1}. Zkontrolujte počty lidí a df.`);
        const v1 = s1 && s2 ? s1.x ** 2 : 1, v2 = s1 && s2 ? s2.x ** 2 : 1;
        // bez SD totéž co 1/n1 + 1/n2; přesné u Studentova testu a u stejně velkých skupin
        const hn = (2 * (b * v1 + a * v2)) / (a * b * (v1 + v2));
        const m = mezeT(s.x, df.x);
        out.es = s.x * Math.sqrt(hn); out.lo = m[0] * Math.sqrt(hn); out.hi = m[1] * Math.sqrt(hn);
        if (sd && !(s1 && s2)) out.poznamky.push('Je to Welchův test s nestejně velkými skupinami. Doplňte SD obou skupin, jinak je d jen přibližné.');
      }
    } else if (z.t === 'tp' || z.t === 't1') {
      if (s && df) {
        const n = df.x + 1, m = mezeT(s.x, df.x);
        out.es = s.x / Math.sqrt(n); out.lo = m[0] / Math.sqrt(n); out.hi = m[1] / Math.sqrt(n);
        if (!Number.isInteger(df.x)) out.chyby.push({ pole: 'f', text: 'U tohoto testu je df celé číslo, počet lidí minus 1.' });
      }
    } else if (z.t === 'r') {
      if (s && df) {
        out.es = s.x;
        if (df.x >= 2) { const zf = Math.atanh(s.x), q = D.qnorm(0.975, true) / Math.sqrt(df.x - 1); out.lo = Math.tanh(zf - q); out.hi = Math.tanh(zf + q); }
      }
    } else if (z.t === 'b') {
      if (s && se && df) { const q = D.qt(0.975, df.x, true); out.es = s.x; out.lo = s.x - q * se.x; out.hi = s.x + q * se.x; }
    } else if (z.t === 'F') {
      if (s && df && df2) {
        const nn = df.x + df2.x + 1, podil = (l) => l / (l + nn), cdf = (l) => D.pf(s.x, df.x, df2.x, l, true);
        out.es = z.o === '1' ? Math.max(0, ((s.x - 1) * df.x) / ((s.x - 1) * df.x + nn)) : (s.x * df.x) / (s.x * df.x + df2.x);
        [out.lo, out.hi] = mezeL(cdf).map(podil);
        [out.lo90, out.hi90] = mezeL(cdf, 0.9).map(podil);
      }
    } else if (z.t === 'c') {
      const n = cti('n', cele, 'N je celé číslo, aspoň 2.');
      out.n = n;
      if (df && !Number.isInteger(df.x)) out.chyby.push({ pole: 'f', text: 'df chí-kvadrát testu je celé číslo.' });
      else if (df) {
        out.k = tvarTabulky(z, df.x);
        if (!out.k) out.chybi.push('velikost tabulky');
        else if (s && n) {
          const deleni = n.x * (out.k === 'g' ? 1 : Number(out.k)), mira = (x) => Math.sqrt(x / deleni), cdf = (l) => D.pchisq(s.x, df.x, l, true);
          out.es = mira(s.x);
          const strop = (x) => (out.k === 'g' ? x : Math.min(1, x));
          [out.lo, out.hi] = mezeL(cdf).map((l) => strop(mira(l)));
          [out.lo90, out.hi90] = mezeL(cdf, 0.9).map((l) => strop(mira(l)));
          if (out.k !== 'g' && out.es > 1 + 1e-9) { out.chyby.push({ pole: 's', text: `Při N = ${n.x} nemůže být χ² větší než ${f(deleni, 0)}. Zkontrolujte čísla.` }); out.es = undefined; }
        }
      }
    }
    if (out.p !== undefined) kontrolaP(z, out);
    return out;
  }

  // ---------- kontrola zapsaného p (postup statcheck, Nuijten et al., 2016) ----------
  const zaokr = (x, d) => Math.round(x * 10 ** d + 1e-9) / 10 ** d;
  /** Vejde se zapsané p do rozmezí lo až hi? */
  function sedi(p, lo, hi) {
    if (p.op === '<') return p.x >= lo;
    if (p.op === '>') return p.x <= hi;
    return p.x >= zaokr(lo, p.d) - 1e-12 && p.x <= zaokr(hi, p.d) + 1e-12;
  }
  function kontrolaP(z, out) {
    const t = String(z.p || '').trim();
    if (!t) return;
    const p = cisloP(t);
    if (!p) { out.chyby.push({ pole: 'p', text: 'p je číslo od 0 do 1, třeba 0,026 nebo < 0,001.' }); return; }
    out.pZap = p;
    if (p.op === '=' && p.x === 0) {
      if (out.pMin < 0.5 * 10 ** -p.d) { out.poznamky.push('Program ukazuje nulu, protože p zaokrouhluje. Do textu patří p < 0,001.'); return; }
    } else if (sedi(p, out.pMin, out.pMax)) { out.souhlasi = true; return; }
    out.nesouhlasi = true;
    const st = { ti: 't a df', tp: 't a df', t1: 't a df', r: 'r a df', b: z.u && String(z.u).trim() ? 't a df' : 'b, SE a df', F: 'F a df', c: 'χ² a df' }[z.t];
    const zapsane = `p ${p.op} ${f(p.x, p.d)}`;
    if (!out.strana && z.t !== 'F' && z.t !== 'c' && sedi(p, out.pMin / 2, out.pMax / 2)) {
      out.pozor.push(`Zapsané ${zapsane} odpovídá jednostrannému testu, oboustranné ${pText(out.p)}. Pokud máte jednostranný test určený předem, vyberte ho v poli Směr testu. Jinak uveďte oboustranné p.`);
      return;
    }
    if (out.strana && sedi(p, ...(out.strana === '1' ? [out.pMin * 2, out.pMax * 2] : [2 - 2 * out.pMax, 2 - 2 * out.pMin]))) {
      out.pozor.push(`Zapsané ${zapsane} odpovídá oboustrannému testu. Zkontrolujte, jestli je test v programu nastavený jako jednostranný.`);
      return;
    }
    const obrat = (p.x <= 0.05 && p.op !== '>') !== (out.p <= 0.05);
    out.pozor.push(`Zapsané ${zapsane} nesedí. Z ${st} vychází ${pText(out.p)}. Zkontrolujte opis čísel.${obrat ? ' Na hladině 0,05 by se změnil i závěr.' : ''}`);
  }

  // ---------- čísla v textu ----------
  let tecka = false;                                               // desetinná tečka podle APA; nastavuje se před skládáním zápisu
  /** Číslo na d míst; do1 = hodnota nemůže přesáhnout 1 (v zápisu s tečkou bez úvodní nuly). */
  function f(x, d = 2, do1 = false) {
    if (x === Infinity || x === -Infinity) return x > 0 ? '∞' : '−∞';
    const nula = Math.abs(x) < 0.5 * 10 ** -d;
    let t = Math.abs(x).toFixed(d);
    if (do1 && tecka) t = t.replace(/^0\./, '.');
    return (x < 0 && !nula ? '−' : '') + (tecka ? t : t.replace('.', ','));
  }
  const pText = (p) => (p < 0.001 ? `p < ${f(0.001, 3, true)}` : p > 0.999 ? `p > ${f(0.999, 3, true)}` : `p = ${f(p, 3, true)}`);
  const mista = (c) => Math.min(c.d, 2);                           // tolik míst, kolik student opsal, nejvýš dvě
  const dfT = (c) => f(c.x, mista(c));

  /** Je p nejvýš 0,05? Přednost má p opsané z programu, protože je z nezaokrouhlené statistiky. null = zaokrouhlená čísla to neurčí. */
  function vyznamny(x) {
    const z = x.souhlasi ? x.pZap : null;
    if (z && z.op === '<' && z.x <= 0.05) return true;
    if (z && z.op === '>' && z.x >= 0.05) return false;
    if (z && z.op === '=' && (z.d >= 3 || Math.abs(z.x - 0.05) > 0.5 * 10 ** -z.d)) return z.x <= 0.05;
    return (x.pMin <= 0.05) === (x.pMax <= 0.05) ? x.p <= 0.05 : null;
  }

  /** Zápis podle APA 7 jako text se značkami: *kurzíva*, ~dolní index~. */
  function veta(z, x) {
    if (x.p === undefined || x.chyby.length) return '';
    const od = tecka ? ', ' : '; ';
    // zapsané p je z nezaokrouhlené statistiky, proto má přednost, když souhlasí a má aspoň tři místa
    const p = x.souhlasi && x.pZap.op === '=' && x.pZap.d >= 3 ? x.pZap.x : x.p, vyzn = vyznamny(x);
    const holy = vyzn !== null && vyzn !== (p <= 0.05) ? `p ${x.pZap.op} ${f(x.pZap.x, x.pZap.d, true)}` : pText(p);      // přepočtené p by opsanému odporovalo
    const pt = holy.replace('p', '*p*') + (x.strana ? ' (jednostranný test)' : '');
    const es = x.es !== undefined && Number.isFinite(x.es);
    const ci = (d, do1) => (es && x.lo !== undefined && Number.isFinite(x.lo) && Number.isFinite(x.hi) ? `, 95% CI [${f(x.lo, d, do1)}${od}${f(x.hi, d, do1)}]` : '');
    const stat = f(x.s.x, mista(x.s), z.t === 'r');
    if (z.t === 'ti') return `*t*(${dfT(x.df)}) = ${stat}, ${pt}${es ? `, *d* = ${f(x.es)}${ci(2)}` : ''}`;
    if (z.t === 'tp' || z.t === 't1') return `*t*(${dfT(x.df)}) = ${stat}, ${pt}${es ? `, *d*${z.t === 'tp' ? '~z~' : ''} = ${f(x.es)}${ci(2)}` : ''}`;
    if (z.t === 'r') return `*r*(${dfT(x.df)}) = ${stat}${ci(2, true)}, ${pt}`;
    if (z.t === 'b') {
      const d = Math.max(2, Math.min(4, Math.max(x.s.d, x.se.d)));
      return `*b* = ${f(x.s.x, d)}${ci(d)}, *t*(${dfT(x.df)}) = ${f(x.t, Math.min(2, x.tMista))}, ${pt}${x.beta ? `, β = ${f(x.beta.x, Math.min(2, x.beta.d))}` : ''}`;
    }
    if (z.t === 'F') return `*F*(${dfT(x.df)}${od}${dfT(x.df2)}) = ${stat}, ${pt}, ${z.o === '1' ? 'ω²' : 'η²'}~p~ = ${f(x.es, 2, true)}${ci(2, true)}`;
    const n = x.n ? `${od}*N* = ${x.n.x}` : '';
    return `χ²(${x.df.x}${n}) = ${stat}, ${pt}${es ? `, *${x.k === 'g' ? 'w' : 'V'}* = ${f(x.es, 2, x.k !== 'g')}${ci(2, x.k !== 'g')}` : ''}`;
  }
  const casti = (t) => t.split(/(\*[^*]+\*|~[^~]+~)/).filter(Boolean);
  /** Vloží zápis do prvku; pevne = na obrazovce a v tisku se řádek nezalomí kolem rovnítka (do schránky jdou běžné mezery). */
  function doPrvku(t, el, pevne = true) {
    for (const c of casti(pevne ? t.replace(/ ([=<>]) /g, '\u00a0$1\u00a0').replace(/95% CI /g, '95%\u00a0CI\u00a0') : t)) {
      if (c[0] === '*') h('i', { text: c.slice(1, -1) }, el); else if (c[0] === '~') h('sub', { text: c.slice(1, -1) }, el); else el.appendChild(document.createTextNode(c));
    }
    return el;
  }
  const doTextu = (t) => t.replace(/[*~]/g, '');

  // ---------- co interval říká (bez interpretace studie) ----------
  function vyklad(v, z, x) {
    if (x.es === undefined || !Number.isFinite(x.lo) || !Number.isFinite(x.hi) || x.p === undefined || x.chyby.length) return '';
    const obsahujeNulu = x.lo <= 0 && x.hi >= 0, vyzn = vyznamny(x);
    const uvod = vyzn === null ? 'Z takto zaokrouhlených čísel nejde poznat, jestli je p pod 0,05. Opište p z výstupu na tři desetinná místa. ' : vyzn ? '' : 'Výsledek není statisticky významný. ';
    const sd = (y) => `${f(Math.abs(y))} směrodatné odchylky`;
    let t = '';
    // u párového testu rozhoduje pořadí, v jakém se proměnné zadaly do programu: v R bývá první měření po, v jamovi před
    const smery = { ti: ['s vyšším průměrem v první skupině', 's vyšším průměrem ve druhé skupině'], tp: ['s vyššími hodnotami v první zadané proměnné', 's vyššími hodnotami ve druhé zadané proměnné'],
      t1: ['nad srovnávanou hodnotou', 'pod srovnávanou hodnotou'] }[z.t];
    if (smery) {
      const strany = { ti: ['vyšší průměr má první skupina', 'vyšší průměr má druhá skupina'], tp: ['vyšší hodnoty má první zadaná proměnná', 'vyšší hodnoty má druhá zadaná proměnná'], t1: smery }[z.t];
      if (obsahujeNulu) t = `S daty je slučitelný nulový rozdíl, rozdíl až ${sd(x.hi)} (${strany[0]}) i rozdíl až ${sd(x.lo)} (${strany[1]}).`;
      else t = `S daty jsou slučitelné rozdíly od ${f(Math.min(Math.abs(x.lo), Math.abs(x.hi)))} do ${sd(Math.max(Math.abs(x.lo), Math.abs(x.hi)))} ${x.es > 0 ? smery[0] : smery[1]}.`;
    } else if (z.t === 'r') t = `S daty jsou slučitelné korelace od ${f(x.lo, 2, true)} do ${f(x.hi, 2, true)}${obsahujeNulu ? ', tedy i nulová' : ''}.`;
    else if (z.t === 'b') {
      const d = Math.max(2, Math.min(4, Math.max(x.s.d, x.se.d))), interakce = z.h && (VyberTestu.uzel(v, z.h) || {}).interakce;
      t = `S daty jsou slučitelné hodnoty b od ${f(x.lo, d)} do ${f(x.hi, d)}${obsahujeNulu ? ', tedy i nula' : ''}. ${interakce ? 'U interakce b říká, o kolik se podle modelu liší vliv jedné proměnné, když je druhá o jednotku vyšší.' :
        'Hodnota b říká, o kolik se podle modelu liší závislá proměnná, když je prediktor o jednotku vyšší a ostatní prediktory jsou stejné.'}`;
    } else if (z.t === 'F') {
      t = x.hi === 0 ? '' : `S daty je slučitelný podíl vysvětleného rozptylu od ${f(100 * x.lo, 0)} do ${f(100 * x.hi, 0)} %${x.lo === 0 && !vyzn ? ', tedy i nulový' : ''}. Které průměry se liší, F-test neříká.`;
    } else t = x.hi === 0 ? '' : `S daty jsou slučitelné hodnoty ${x.k === 'g' ? 'w' : 'V'} od ${f(x.lo, 2, x.k !== 'g')} do ${f(x.hi, 2, x.k !== 'g')}${x.lo === 0 && !vyzn ? ', tedy i nulová souvislost' : ''}.`;
    return uvod + t + zPlanu(v, z, x);
  }
  /** Efekt, který list čeká (Sila.efekt), jen když jde převést na stejnou míru; to, co vzorek zachytí, očekávaný efekt není. */
  function zPlanu(v, z, x) {
    let e = null;
    try { e = window.Sila && Sila.efekt(v); } catch (_) { return ''; }
    if (!e || !Number.isFinite(e.hodnota) || !e.hodnota || e.jen) return '';
    const y = Math.abs(e.hodnota), na = {
      ti: { d: y }, tp: { dz: y }, t1: { dz: y, d: y }, r: { r: y }, b: {}, F: { f: (y * y) / (1 + y * y), f2: y / (1 + y) },
      c: x.k === 'g' ? { w: y } : { w: y / Math.sqrt(Number(x.k) || 1), phi: x.k === '1' ? y : undefined },
    }[z.t][e.typ];
    if (na === undefined) return '';
    const jak = `${{ d: 'd', dz: 'dz', r: 'r', f: 'f', f2: 'f²', w: 'w', phi: 'φ' }[e.typ]} = ${f(y, 2, e.typ === 'r')}`;
    const hyp = VyberTestu.hypotezy(v);
    if (hyp.length > 1) {                                          // výpočet v listu je jen jeden: patří k této hypotéze?
      const moje = hyp.find((q) => q.h === z.h), vlastni = moje && Sila.zListu(moje.x);
      if (vlastni && (vlastni.typ !== e.typ || Math.abs(Math.abs(vlastni.hodnota) - y) > 1e-9)) return '';
      if (!vlastni) return ` Výpočet v listu počítal s ${jak}. Pokud patří k této hypotéze, srovnejte ho s intervalem.`;
    }
    const uvnitr = (na >= x.lo && na <= x.hi) || (z.t !== 'F' && z.t !== 'c' && -na >= x.lo && -na <= x.hi);
    return ` Efekt, se kterým počítá plán v listu (${jak}), ${uvnitr ? 'v intervalu leží, data ho nevylučují.' : 'v intervalu neleží.'}`;
  }
  /** Poznámky k zápisu: hraniční případy a co doplnit. */
  function poznamky(z, x) {
    const out = [...x.poznamky];
    if (x.p === undefined || x.es === undefined || x.chyby.length) return out;
    const jmeno = z.t === 'F' ? 'F-testu' : 'chí-kvadrát testu';
    if ((z.t === 'F' || z.t === 'c') && x.lo === 0 && vyznamny(x)) {
      out.push(`Interval začíná nulou, i když je výsledek významný. ${z.t === 'F' ? 'F-test' : 'Chí-kvadrát test'} hlídá jen velké hodnoty, proto mu odpovídá 90% CI [${f(x.lo90, 2, x.k !== 'g')}${tecka ? ', ' : '; '}${f(x.hi90, 2, x.k !== 'g')}] (Steiger, 2004). Uveďte, který interval používáte.`);
    }
    if ((z.t === 'F' || z.t === 'c') && x.hi === 0) out.push(`Statistika ${jmeno} je nezvykle malá a interval se z ní nedá rozumně určit. Zkontrolujte opis čísel.`);
    if (x.strana) out.push('Interval spolehlivosti je oboustranný.');
    if (['r', 'ti', 'tp', 't1', 'b'].includes(z.t) && x.lo !== undefined && !x.strana && vyznamny(x) === (x.lo <= 0 && x.hi >= 0)) {
      out.push(z.t === 'r' ? 'U hraničních výsledků se p a interval mohou o kousek rozejít, protože se počítají jiným postupem.' :
        'Interval vychází ze zaokrouhlené statistiky, proto se u hraničních výsledků může s p o kousek rozejít. Opište statistiku na víc desetinných míst.');
    }
    return out;
  }

  // ---------- čtení stavu (data mohou být z cizího odkazu) ----------
  const text = (x, max) => (typeof x === 'string' ? x.slice(0, max) : typeof x === 'number' && Number.isFinite(x) ? String(x) : '');
  function nacti(v) {
    const s = CL.stav[v].vy, out = [];
    for (const z of s && Array.isArray(s.r) ? s.r.slice(0, 60) : []) {
      if (!z || typeof z !== 'object') continue;
      const r = { h: text(z.h, 8), t: Object.prototype.hasOwnProperty.call(TYPY, z.t) ? z.t : 'ti' };
      for (const k of KLICE) r[k] = text(z[k], 24);
      out.push(r);
    }
    return out;
  }
  const vyplneny = (z) => KLICE.some((k) => !['j', 'k', 'o'].includes(k) && (z[k] || '').trim());
  const sTeckou = (v) => !!(CL.stav[v].vy && CL.stav[v].vy.c === '.');
  /** Hotové zápisy v pořadí hypotéz: [{ h, typ, znacky, text, nesouhlasi, x }]. */
  function vysledky(v) {
    if (!window.Power) return [];
    const bylo = tecka, poradi = VyberTestu.hypotezy(v).map((r) => r.h);
    tecka = sTeckou(v);
    const misto = (z) => (z.h ? (poradi.includes(z.h) ? poradi.indexOf(z.h) : 500) : 1000);
    const out = nacti(v).map((z) => { const x = spocti(z); return { z, h: z.h, typ: TYPY[z.t], znacky: veta(z, x), nesouhlasi: x.pozor }; })
      .filter((r) => r.znacky).map((r) => ({ ...r, text: doTextu(r.znacky) })).sort((a, b) => misto(a.z) - misto(b.z));
    tecka = bylo;
    return out;
  }

  // ---------- schránka: kurzíva do Wordu, prostý text jinam ----------
  /** radky = [{ uvod: 'H1', znacky }]. */
  async function kopiruj(radky) {
    const el = h('div');
    for (const r of radky) { const p = h('p', {}, el); if (r.uvod) p.appendChild(document.createTextNode(`${r.uvod}: `)); doPrvku(r.znacky, p, false); }
    const html = radky.length === 1 && !radky[0].uvod ? el.firstChild.innerHTML : el.innerHTML;
    const prosty = radky.map((r) => (r.uvod ? `${r.uvod}: ` : '') + doTextu(r.znacky)).join('\n');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([prosty], { type: 'text/plain' }) })]);
      return true;
    } catch (_) { /* zkusí se událost kopírování */ }
    let ok = false;
    const pri = (e) => { e.preventDefault(); e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', prosty); ok = true; };
    document.addEventListener('copy', pri, true);
    try { document.execCommand('copy'); } catch (_) { ok = false; }
    document.removeEventListener('copy', pri, true);
    return ok || CL.doSchranky(prosty);
  }

  // ---------- okno ----------
  function otevri(v) {
    if (!window.Power) { CL.zprava('Výpočet se nenačetl. Obnovte stránku.', true); return; }
    const r = nacti(v), hyp = VyberTestu.hypotezy(v);
    let vratit = false;                                            // je vidět oznámení, které umí vrátit jen otevřené okno
    tecka = sTeckou(v);
    const uloz = N.prubezne(() => {
      const cisto = r.filter(vyplneny).map((z) => { const o = { h: z.h, t: z.t }; for (const k of KLICE) if ((z[k] || '').trim()) o[k] = z[k].trim(); return o; });
      CL.nastavData(v, 'vy', cisto.length ? { r: cisto, ...(tecka ? { c: '.' } : {}) } : null);
    });

    const box = h('div', { class: 'vy' });
    h('p', { class: 'poznamka', text: 'Opište čísla z výstupu programu. Stránka přepočítá p, dopočítá velikost efektu s 95% CI a složí zápis podle APA 7.' }, box);
    const styl = h('fieldset', { class: 'radek vy-styl' }, box);
    h('legend', { class: 'stitek', text: 'Čísla v zápisu' }, styl);
    const volby = h('div', { class: 'volby' }, styl);
    for (const [val, t] of [[false, 'desetinná čárka (0,026)'], [true, 'desetinná tečka podle APA (.026)']]) {
      const l = h('label', { class: 'volba' }, volby);
      const i = h('input', { type: 'radio', name: 'vy-styl' }, l);
      h('span', { text: t }, l);
      i.checked = tecka === val;
      i.addEventListener('change', () => { tecka = val; uloz(); for (const k of karty.values()) k.obnov(); });
    }
    const kSkupiny = h('div', { class: 'vy-skupiny' }, box);
    predem(v, box);
    jakSePocita(box);
    const pata = h('div', { class: 'lista-akci' }, box);
    h('button', { type: 'button', class: 'hlavni', text: 'Hotovo' }, pata).addEventListener('click', () => N.zavri());
    const vse = CL.tlacitko('Zkopírovat všechny zápisy', 'kopirovat', pata);
    vse.addEventListener('click', async () => {
      const radky = skupiny.flatMap((s) => r.filter((z) => z.h === s.h).map((z) => ({ uvod: z.h, znacky: veta(z, spocti(z)) }))).filter((y) => y.znacky);
      const ok = await kopiruj(radky);
      CL.zprava(ok ? `${CL.tvar(radky.length, 'zápis je', 'zápisy jsou', 'zápisů je')} ve schránce.` : 'Zkopírovat se nepodařilo. Označte text a zkopírujte ho ručně.', !ok);
    });

    const karty = new Map();                                       // zápis → { el, obnov }
    // skupiny: hypotézy z listu, hypotézy, které už v listu nejsou, a další výsledky
    const skupiny = hyp.map((y) => ({ h: y.h, x: y.x }));
    for (const z of r) if (z.h && !skupiny.some((s) => s.h === z.h)) skupiny.push({ h: z.h, x: 'tato hypotéza už v listu není' });
    skupiny.push({ h: '', x: '' });
    for (const s of skupiny) skupina(s);
    obnovPatu();
    N.otevri('Zápis výsledku', box, () => { if (vratit) CL.zprava(''); });

    function skupina(s) {
      const sek = h('section', { class: 'vy-skupina' }, kSkupiny);
      const n = h('h3', {}, sek);
      if (s.h) { h('b', { text: `${s.h} ` }, n); h('span', { text: s.x.split('\n')[0] }, n); } else h('span', { text: hyp.length ? 'Další výsledky' : 'Výsledky' }, n);
      const plan = s.h && VyberTestu.vListu(v, s.h);
      if (plan) h('p', { class: 'poznamka', text: `V plánu: ${plan.split('\n')[0]}` }, sek);
      const vybrany = s.h && VyberTestu.uzel(v, s.h);
      if (vybrany && !vybrany.zapis) h('p', { class: 'poznamka', text: `Zápis pro „${vybrany.nazev}“ tento nástroj neskládá.${vybrany.efekt ? ` Co uvést ve výsledcích: ${vybrany.efekt}` : ''}` }, sek);
      s.seznam = h('div', {}, sek);
      for (const z of r.filter((y) => y.h === s.h)) s.seznam.appendChild(karta(z, s));
      s.pridat = CL.tlacitko(!s.h ? 'Přidat výsledek' : vybrany && !vybrany.zapis ? `Přidat k ${s.h} jiný výsledek` : `Přidat výsledek k ${s.h}`, 'plus', sek, 'vy-pridat');
      s.pridat.addEventListener('click', () => {
        const z = { h: s.h, t: (vybrany && vybrany.zapis) || 'ti' };
        for (const k of KLICE) z[k] = '';
        r.push(z);
        const el = karta(z, s, true);
        s.seznam.appendChild(el);
        el.querySelector('select').focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest' });
        obnovPatu();
      });
    }
    function obnovPatu() { vse.disabled = !r.some((z) => veta(z, spocti(z))); }

    function karta(z, s, nova) {
      const id = 'vy-' + CL.noveId(5);
      const el = h('div', { class: 'nastroj-karta vy-karta', role: 'group', 'aria-label': `Výsledek${z.h ? ` k ${z.h}` : ''}`, tabindex: '-1' });
      const hlava = h('div', { class: 'vy-hlava' }, el);
      const jmeno = h('p', { class: 'vy-jmeno' }, hlava);
      const akce = h('div', { class: 'vy-akce' }, hlava);
      const upravit = h('button', { type: 'button', class: 'male', 'aria-expanded': 'true', 'aria-controls': id + 'z' }, akce);
      const pryc = h('button', { type: 'button', class: 'jen-ikona', 'aria-label': 'Odebrat tento výsledek' }, akce);
      pryc.appendChild(CL.ikona('krizek'));
      const zadani = h('div', { class: 'vy-zadani', id: id + 'z' }, el);
      const lt = h('div', { class: 'vy-typ' }, zadani);
      h('label', { for: id + 't', text: 'Test' }, lt);
      const typ = h('select', { id: id + 't' }, lt);
      for (const [k, t] of Object.entries(TYPY)) h('option', { value: k, text: t }, typ);
      typ.value = z.t;
      const pole = h('div', { class: 'vy-pole' }, zadani);
      const chyba = h('p', { class: 'vy-chyba', id: id + 'c', role: 'status' }, zadani);
      const vystup = h('div', { class: 'vy-vystup' }, el);

      function ukaz(ano) {
        zadani.hidden = !ano;
        upravit.textContent = ano ? 'Skrýt čísla' : 'Upravit čísla';
        upravit.setAttribute('aria-expanded', String(ano));
      }
      upravit.addEventListener('click', () => ukaz(zadani.hidden));
      pryc.addEventListener('click', () => odeber(z, s));

      const P = {};                                                // klíč → { d, el }
      function postavPole() {
        pole.innerHTML = '';
        for (const k of Object.keys(P)) delete P[k];
        const pridej = (k, popisek, prvek, trida) => {
          const d = h('div', { class: 'vy-pole-1' + (trida ? ' ' + trida : '') }, pole);
          h('label', { for: id + k, text: popisek }, d);
          prvek.id = id + k;
          prvek.setAttribute('aria-describedby', id + 'c');
          d.appendChild(prvek);
          prvek.value = z[k];
          prvek.addEventListener(prvek.tagName === 'SELECT' ? 'change' : 'input', () => { z[k] = prvek.value; uloz(); obnov(); });
          P[k] = { d, el: prvek };
        };
        for (const [k, popisek] of POLE[z.t]) pridej(k, popisek, h('input', { type: 'text', inputmode: k === 'p' || k === 's' || k === 'u' || k === 'w' ? 'text' : 'decimal', autocomplete: 'off', maxlength: '24' }));
        const vyber = (moznosti) => { const x = h('select'); for (const [val, t] of moznosti) h('option', { value: val, text: t }, x); return x; };
        if (z.t !== 'F' && z.t !== 'c') pridej('j', 'Směr testu', vyber([['', 'oboustranný'], ['1', 'jednostranný, výsledek má očekávaný směr'], ['2', 'jednostranný, výsledek má opačný směr']]), 'siroke');
        if (z.t === 'F') pridej('o', 'Velikost efektu', vyber([['', 'parciální η²'], ['1', 'parciální ω²']]), 'siroke');
        if (z.t === 'c') pridej('k', 'Tabulka', h('select'), 'siroke');
      }
      function obnovTvar() {
        if (z.t !== 'c') return;
        const df = cislo(z.f), t = df ? tvary(df.x) : [], sel = P.k.el, ma = tvarTabulky(z, df ? df.x : NaN);
        const chtene = [...(t.length > 1 || !t.length ? [['', t.length ? 'vyberte podle své tabulky' : 'nejdřív zadejte df']] : []), ...t.map(([k, x]) => [k, x]), ['g', 'jedna proměnná (test dobré shody)']];
        if (sel.dataset.klic !== JSON.stringify(chtene)) {
          sel.dataset.klic = JSON.stringify(chtene);
          sel.innerHTML = '';
          for (const [val, x] of chtene) h('option', { value: val, text: x }, sel);
        }
        sel.value = ma;
      }

      function obnov() {
        obnovTvar();
        if (z.t === 'ti') { const sd = chceSd(z) || !!(z.a.trim() || z.b.trim()); P.a.d.hidden = P.b.d.hidden = !sd; }
        const x = spocti(z), v1 = veta(z, x);
        jmeno.textContent = z.t === 'ti' && x.welch ? 'Welchův t-test' : z.t === 'ti' ? TYPY.ti : TYPY[z.t].charAt(0).toUpperCase() + TYPY[z.t].slice(1);   // malé t je název statistiky
        for (const [k, { el: e }] of Object.entries(P)) { if (x.chyby.some((c) => c.pole === k)) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid'); }
        const ch = x.chyby.map((c) => c.text).join(' ');
        if (chyba.textContent !== ch) chyba.textContent = ch;
        chyba.hidden = !ch;
        vystup.innerHTML = '';
        if (!v1) {
          if (!ch) h('p', { class: 'poznamka', text: vyplneny(z) ? `Ještě doplňte: ${x.chybi.join(', ')}.` : 'Až čísla doplníte, objeví se tu zápis.' }, vystup);
          obnovPatu();
          return;
        }
        const ram = h('div', { class: 'vysledek vy-zapis' }, vystup);
        doPrvku(v1, h('p', { class: 'vy-veta' }, ram));
        const kop = CL.tlacitko('Zkopírovat', 'kopirovat', ram, 'male');
        kop.setAttribute('aria-label', 'Zkopírovat zápis');
        kop.addEventListener('click', async () => {
          const ok = await kopiruj([{ uvod: '', znacky: veta(z, spocti(z)) }]);
          CL.zprava(ok ? 'Zápis je ve schránce.' : 'Zkopírovat se nepodařilo. Označte text a zkopírujte ho ručně.', !ok);
        });
        for (const w of x.pozor) h('p', { class: 'vy-pozor', text: w }, vystup);
        if (x.chybi.length) h('p', { class: 'poznamka', text: `Pro velikost efektu ještě doplňte: ${x.chybi.join(', ')}.` }, vystup);
        const co = x.nesouhlasi ? '' : vyklad(v, z, x);
        if (co) h('p', { class: 'vy-vyklad', text: co }, vystup);
        for (const w of poznamky(z, x)) h('p', { class: 'poznamka', text: w }, vystup);
        obnovPatu();
      }

      typ.addEventListener('change', () => {
        z.t = typ.value;
        const nechat = POLE[z.t].map((x) => x[0]);
        for (const k of KLICE) if (!nechat.includes(k)) z[k] = '';  // čísla, která k novému testu nepatří
        uloz();
        postavPole();
        obnov();
      });
      postavPole();
      karty.set(z, { el, obnov });
      obnov();
      ukaz(!!nova || !veta(z, spocti(z)));
      return el;
    }

    function odeber(z, s) {
      const i = r.indexOf(z), vSkupine = r.filter((y) => y.h === s.h).indexOf(z);
      r.splice(i, 1);
      karty.get(z).el.remove();
      karty.delete(z);
      uloz();
      obnovPatu();
      const dal = r.filter((y) => y.h === s.h)[vSkupine] || r.filter((y) => y.h === s.h).pop();
      (dal ? karty.get(dal).el : s.pridat).focus({ preventScroll: true });
      if (!vyplneny(z)) return;
      vratit = true;
      CL.zprava('Výsledek je odebraný.', false, { text: 'Vrátit zpět', fn: () => {
        vratit = false;
        if (!box.isConnected) return;
        r.splice(i, 0, z);
        const el = karta(z, s);
        s.seznam.insertBefore(el, s.seznam.children[vSkupine] || null);
        uloz();
        obnovPatu();
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest' });
      } });
    }
  }

  /** Co si student napsal do listu předem: ať má výsledek a plánované tvrzení vedle sebe. */
  function predem(v, kam) {
    const pole = [/^Výklad 1\.1/, /^Výklad 1\.2/].map((re) => N.polePodleKlice(v, re)).filter((e) => e && N.hodnota(v, e));
    if (!pole.length) return;
    const d = h('details', { class: 'vy-predem' }, kam);
    h('summary', { text: 'Co máte předem napsané k interpretaci' }, d);
    for (const e of pole) { h('p', { class: 'vy-predem-popis', text: e.text }, d); h('p', { class: 'vy-predem-text', text: N.hodnota(v, e) }, d); }
  }
  function jakSePocita(kam) {
    const d = h('details', { class: 'vy-predem' }, kam);
    h('summary', { text: 'Jak se to počítá' }, d);
    for (const t of ['p-hodnota se počítá z testové statistiky a stupňů volnosti. Zapsané p nemusí sedět přesně, protože statistika je zaokrouhlená. Stránka upozorní, až když ho zaokrouhlení nevysvětlí (Nuijten et al., 2016).',
      'Cohenovo d vychází z t a velikostí skupin, interval z necentrálního t rozdělení. U Welchova testu se rozdíl dělí směrodatnou odchylkou z průměru obou rozptylů (Delacre et al., 2021).',
      'Interval pro r používá Fisherovu transformaci. Intervaly pro η², ω², V a w vycházejí z necentrálního F a χ² rozdělení (Steiger, 2004).',
      'Interval pro b je b ± kritická hodnota t × SE ze zaokrouhlených čísel. Když ho program vypisuje, uveďte ten z programu. I u velikosti efektu se může program lišit o pár setin podle postupu, který používá.']) h('p', { class: 'poznamka', text: t }, d);
  }

  // ---------- příloha k tisku ----------
  function priloha(v) {
    const vse = vysledky(v);
    if (!vse.length) return null;
    const s = h('section'), hyp = VyberTestu.hypotezy(v);
    h('h2', { text: 'Zápis výsledků' }, s);
    let posledni = null;
    for (const r of vse) {
      if (r.h !== posledni) {
        const y = hyp.find((x) => x.h === r.h), p = h('p', {}, s);
        h('b', { text: r.h ? `${r.h}${y ? ':' : ''}` : 'Další výsledky' }, p);
        if (y) p.appendChild(document.createTextNode(` ${y.x.split('\n')[0]}`));
        posledni = r.h;
      }
      doPrvku(r.znacky, h('p', {}, s));
      for (const w of r.nesouhlasi) h('p', { class: 'meta', text: w }, s);
    }
    return s;
  }

  // ---------- zdroje ----------
  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Zápis výsledku: podoba čísel a statistik.', 'American Psychological Association. (2024). APA Style numbers and statistics guide.', 'https://apastyle.apa.org/instructional-aids/numbers-statistics-guide.pdf'],
    ['Zápis výsledku: kontrola p-hodnoty z testové statistiky.', 'Nuijten, M. B., Hartgerink, C. H. J., van Assen, M. A. L. M., Epskamp, S., & Wicherts, J. M. (2016). The prevalence of statistical reporting errors in psychology (1985–2013). Behavior Research Methods, 48(4), 1205–1226.', 'https://doi.org/10.3758/s13428-015-0664-2'],
    ['Zápis výsledku: intervaly pro η² a ω².', 'Steiger, J. H. (2004). Beyond the F test: Effect size confidence intervals and tests of close fit in the analysis of variance and contrast analysis. Psychological Methods, 9(2), 164–182.', 'https://doi.org/10.1037/1082-989X.9.2.164'],
    ['Zápis výsledku: Cohenovo d u Welchova testu.', 'Delacre, M., Lakens, D., Ley, C., Liu, L., & Leys, C. (2021). Why Hedges’ g*s based on the non-pooled standard deviation should be reported with Welch’s t-test. PsyArXiv.', 'https://doi.org/10.31234/osf.io/tu6mp']);

  N.registruj({ verze: 'q', text: 'Zápis výsledku', ikona: 'zapis', akce: otevri, poradi: 70,
    kotva: (v) => (N.polePodleKlice(v, /^Výklad 1\.1/) || {}).id,
    vysledek: (v) => { const n = vysledky(v).length; return n ? CL.tvar(n, 'zápis', 'zápisy', 'zápisů') : ''; } });
  CL.modul({ init() { Tisk.priloha((v) => (v === 'q' ? priloha(v) : null)); } });
  return { otevri, vysledky, spocti, TYPY };
})();
