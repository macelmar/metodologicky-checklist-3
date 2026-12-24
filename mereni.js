/* Měřicí nástroje (kvantitativní verze): karta ke každému nástroji, převzetí proměnných z DAGu, citace podle DOI, vložení
   do oddílu Měření po řádcích „konstrukt: nástroj“, u validační studie do oddílu Validace nástroje, a tabulka k tisku. Styly jsou v casti/mereni.css.
   Stav: CL.stav[v].m = { n: [{ role: 'zp' | 'pred' | 'kontr' | 'jina' | 'over' | 'srov', konstrukt, nazev, doi, zdroj, polozky, skala,
   rel reliabilita podle literatury, rm reliabilita v mých datech, verze, lic licence nebo svolení, dag proměnná v DAGu }] }.
   Prázdné klíče se neukládají. Na api.crossref.org se posílá jen DOI, a to až po stisku tlačítka. */
'use strict';
window.Mereni = (function () {
  const { h } = CL;
  const N = window.Nastroje;
  const { polePodleKlice, hodnota } = N;

  const ROLE = { zp: 'závislá proměnná', pred: 'prediktor', kontr: 'kontrolovaná proměnná', jina: 'jiná (například mediátor)', over: 'ověřovaný nástroj', srov: 'srovnávací nástroj' };
  const VALIDACNI = ['over', 'srov'];                // role, které se nabízejí jen u validační studie
  const ROLE_KRATCE = { ...ROLE, jina: 'jiná proměnná' };
  const TEXTY = ['konstrukt', 'nazev', 'doi', 'zdroj', 'polozky', 'skala', 'rel', 'rm', 'verze', 'lic', 'dag'];
  const Z_DAGU = [['outcome', 'zp'], ['exposure', 'pred'], ['adjusted', 'kontr']];      // značka v DAGu → role nástroje

  // ---------- čtení stavu (data mohou být z cizího odkazu) ----------
  const text = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
  const novy = (role, dalsi) => ({ role, ...Object.fromEntries(TEXTY.map((k) => [k, ''])), ...dalsi });
  const prazdny = (x) => !TEXTY.some((k) => x[k].trim());
  const jedenRadek = (t) => t.replace(/\s+/g, ' ').trim();
  /** Nástroje ze stavu: jen známé klíče a správné typy, prázdné vynechá. */
  function nacti(v) {
    const m = CL.stav[v].m;
    return (m && Array.isArray(m.n) ? m.n : []).filter((x) => x && typeof x === 'object').slice(0, 100)
      .map((x) => novy(Object.keys(ROLE).includes(x.role) ? x.role : 'zp', Object.fromEntries(TEXTY.map((k) => [k, text(x[k])]))))
      .filter((x) => !prazdny(x));
  }
  const kUlozeni = (n) => n.filter((x) => !prazdny(x))
    .map((x) => ({ role: x.role, ...Object.fromEntries(TEXTY.filter((k) => x[k].trim()).map((k) => [k, x[k].trim()])) }));

  /** Citace podle APA 7 → „Kroenke et al., 2001“; '' když z ní nejde poznat autor a rok. */
  function kratkaCitace(apa) {
    const m = text(apa).match(/^([^]*?)\s*\((\d{4}[a-z]?)/);
    if (!m) return '';
    const autori = m[1].split(/\.,\s*(?:&\s*)?|\.\s*&\s*/).map((a) => a.split(',')[0].trim()).filter(Boolean);
    if (!autori.length) return '';
    const kdo = autori.length === 1 ? autori[0].replace(/\.$/, '') : autori.length === 2 ? `${autori[0]} & ${autori[1]}` : `${autori[0]} et al.`;
    return `${kdo}, ${m[2]}`;
  }
  /** „PHQ-9 (Kroenke et al., 2001)“; krátkou citaci nepřidá, když už v názvu rok je. */
  function nazevSCitaci(x) {
    const n = jedenRadek(x.nazev), c = kratkaCitace(x.zdroj);
    if (!c || (n && n.includes(c.slice(-4)))) return n;
    return n ? `${n} (${c})` : c;
  }
  /** Vidí list oddíl s daným id? Oddíl Měření u čistě validační studie chybí, oddíl Validace nástroje u ostatních designů. */
  const oddilVidet = (v, id) => CL.D.listy[v].oddily.some((o) => o.id === id && CL.viditelny(v, o));
  const vlastniNastroj = (x) => /vlastn/i.test(x.nazev + ' ' + x.verze);
  const pocetPolozek = (x) => (/^\d+$/.test(x.polozky.trim()) ? parseInt(x.polozky, 10) : NaN);
  function polozkySlovy(x) {
    const n = pocetPolozek(x);
    return Number.isNaN(n) ? x.polozky.trim() : CL.tvar(n, 'položka', 'položky', 'položek');
  }
  /** Co v kartě ještě chybí. Vlastní nástroj zdroj mít nemusí. */
  const chybi = (x) => [!x.konstrukt.trim() && 'konstrukt', !x.nazev.trim() && 'nástroj', !x.polozky.trim() && 'počet položek', !x.skala.trim() && 'škála',
    !x.rel.trim() && !x.rm.trim() && x.role !== 'over' && 'reliabilita', !x.zdroj.trim() && !vlastniNastroj(x) && 'zdroj'].filter(Boolean);

  /** Citace podle APA 7 z Crossrefu; posílá se jen DOI. */
  async function nactiDoi(doi) {
    const ciste = text(doi).trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
    if (!ciste) throw new Error('Nejdřív vyplňte DOI.');
    if (!/^10\.\d{4,9}\/\S+$/.test(ciste)) throw new Error('DOI má tvar 10.xxxx/… Najdete ho na první straně článku.');
    const stop = new AbortController(), limit = setTimeout(() => stop.abort(), 15000);
    try {
      const r = await fetch(`https://api.crossref.org/v1/works/${encodeURIComponent(ciste)}/transform`,
        { headers: { Accept: 'text/x-bibliography; style=apa' }, signal: stop.signal });
      if (!r.ok) throw new Error(r.status === 404 ? 'Crossref tento DOI nezná.' : `Crossref odpověděl chybou ${r.status}.`);
      const t = jedenRadek((await r.text()).replace(/<\/?[a-z][^>]*>/gi, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      if (!t) throw new Error('Crossref vrátil prázdnou citaci.');
      return t;
    } catch (e) {
      if (e.name === 'AbortError' || e.name === 'TypeError') throw new Error('Crossref neodpovídá. Zkuste to později, nebo citaci napište.');
      throw e;
    } finally { clearTimeout(limit); }
  }

  // ---------- proměnné z DAGu ----------
  /** Proměnné, které jde měřit: bez neměřených (latent) a bez uzlů, které znamenají výběr (selected). */
  function promenneDagu(v) {
    if (!CL.stav[v].g) return [];
    const { graf } = Dag.parse(CL.stav[v].g);
    return graf ? [...graf.uzly.values()].filter((u) => !u.role.has('latent') && !u.role.has('selected'))
      .map((u) => ({ n: u.name, role: (Z_DAGU.find(([znacka]) => u.role.has(znacka)) || [])[1] || '' })) : [];
  }
  /** Prediktory z DAGu, které jsou podmínkou: participantům se přiřazují, neměří se. Jediný prediktor u experimentu, kvaziexperimentu
      a intervence, u víc prediktorů ty, o kterých to říká odpověď v nástroji Doplnit DAG. */
  function podminky(v) {
    const X = promenneDagu(v).filter((u) => u.role === 'pred').map((u) => u.n), ma = (id) => CL.stav[v].c.has(id);
    if (X.length === 1 && (ma('mbq2m') || ma('qze4h') || ma(((CL.D.role || {})[v] || {})['design-intervence']))) return X;
    const dvojice = X.length ? DagEditor.rozbor(CL.stav[v].g, DagEditor.vstupZListu(v)).dvojice : [];
    return X.filter((n) => dvojice.some((d) => d.x === n && d.nahodne));
  }
  const citelne = (nazev) => nazev.replace(/_/g, ' ');
  const sediNazev = (nazev, x) => !!(window.Prehled && Prehled.shoda) && Prehled.shoda(nazev, `${x.konstrukt} ${x.nazev}`);
  /** Která proměnná z DAGu ke kartě podle názvu patří, dokud ji nikdo nevybral. */
  const podleNazvu = (x, uzly) => (x.dag ? null : uzly.find((u) => sediNazev(u.n, x)) || null);
  const bezNastroje = (n, uzly) => uzly.filter((u) => !n.some((x) => x.dag === u.n || (!x.dag && sediNazev(u.n, x))));

  /** Role proměnné podle DAGu; společná příčina prediktoru a závislé proměnné je kontrolovaná. */
  function roleZDagu(v, u) {
    if (u.role || !CL.stav[v].g) return u.role;
    return DagEditor.rozbor(CL.stav[v].g, DagEditor.vstupZListu(v)).dvojice.some((d) => d.spolecnePriciny.includes(u.n)) ? 'kontr' : '';
  }
  /** Co je v listu o měření zapsané a v nástroji ještě ne: karty se doplní, aby vložení zpátky nic nesmazalo. */
  function doplnZListu(v, n) {
    const uzly = promenneDagu(v), bez = (t) => t.replace(/\s*\([^)]*\)\s*$/, '').trim();
    for (const r of (window.Otazky && oddilVidet(v, 'mereni') && Otazky.dvojiceMereni(v)) || []) {
      if (r.zDagu || !(r.k.trim() || r.n.trim())) continue;
      const jm = bez(r.k), u = uzly.find((x) => jm && (citelne(x.n).toLowerCase() === jm.toLowerCase() || sediNazev(x.n, { konstrukt: jm, nazev: '' })));
      const mam = n.find((x) => (u && x.dag === u.n) || (jm && jedenRadek(x.konstrukt).toLowerCase() === jm.toLowerCase()) || (!jm && jedenRadek(x.nazev) === r.n.trim()));
      if (mam) { if (!mam.nazev.trim()) mam.nazev = r.n.trim(); continue; }
      n.push(novy(r.zp ? 'zp' : /kontrol/i.test(r.k) || (u && roleZDagu(v, u) === 'kontr') ? 'kontr' : 'pred', { konstrukt: jm, nazev: r.n.trim(), dag: u ? u.n : '' }));
    }
    return n;
  }

  // ---------- vložení do oddílu Měření ----------
  /** Řádky pro obě pole jedné skupiny. Stejný počet řádků v obou polích, takže se dvojice nerozejdou; co chybí,
      zůstane za dvojtečkou prázdné. Jediný nástroj se píše bez opakování konstruktu. */
  function radkySkupiny(n) {
    const dodatek = { ...ROLE_KRATCE, kontr: 'kontrolovaná', zp: '', pred: '' };
    const r = n.map((x) => ({ k: jedenRadek(x.konstrukt) || citelne(x.dag), n: nazevSCitaci(x), role: x.role })).filter((x) => x.k || x.n);
    if (!r.length) return null;
    return { konstrukty: r.map((x) => (x.k ? x.k + (dodatek[x.role] && !/kontrol/i.test(x.k) ? ` (${dodatek[x.role]})` : '') : `${x.n}:`)).join('\n'),
      nastroje: r.map((x) => (r.length > 1 && x.k ? `${x.k}: ${x.n}`.trim() : x.n)).join('\n') };
  }
  const jmeno = (x) => jedenRadek(x.nazev) || jedenRadek(x.konstrukt) || citelne(x.dag);
  const spoj = (casti, mezi = '; ') => casti.filter(Boolean).join(mezi);
  /** Texty pro pole o skóre a o reliabilitě v mých datech (klíče = jména rolí v listu). */
  function texty(v, n) {
    const validace = oddilVidet(v, 'validace'), merene = n.filter((x) => !(validace && VALIDACNI.includes(x.role)));
    return { skore: merene.map((x) => [jmeno(x), spoj([polozkySlovy(x), jedenRadek(x.skala), x.rel.trim() && `reliabilita: ${jedenRadek(x.rel)}`])])
      .filter((x) => x[1]).map((x) => spoj(x, ': ')).join('\n'),
    'rel-moje': merene.filter((x) => x.rm.trim()).map((x) => spoj([jmeno(x), jedenRadek(x.rm)], ': ')).join('\n') };
  }
  /** Co se v listu změní: [{ id, popis, t, jenPrazdne }]; jenPrazdne = pole, které mohlo být dopsané ručně. Skupiny bez nástrojů se nechají být. Bez oddílu Měření
      (list jen ověřuje nástroj) patří všechny ostatní nástroje mezi srovnávací. */
  function doListu(v, n) {
    const mereni = oddilVidet(v, 'mereni'), validace = oddilVidet(v, 'validace'), role = (CL.D.role && CL.D.role[v]) || {}, zRole = (jm) => CL.prvky[v].has(role[jm]) && role[jm];
    const zp = mereni && radkySkupiny(n.filter((x) => x.role === 'zp')), ost = mereni && radkySkupiny(n.filter((x) => x.role !== 'zp' && !(validace && VALIDACNI.includes(x.role))));
    const over = n.filter((x) => validace && x.role === 'over'), srov = n.filter((x) => validace && (x.role === 'srov' || (!mereni && x.role !== 'over')));
    const { skore, 'rel-moje': moje } = mereni ? texty(v, n) : {};
    const pole = (re) => (polePodleKlice(v, re) || {}).id;
    return [
      { id: zRole('val-nastroj'), popis: 'ověřovaný nástroj', t: over.map((x) => spoj([nazevSCitaci(x), jedenRadek(x.verze)])).filter(Boolean).join('\n') },
      { id: zRole('val-polozky'), popis: 'počet položek', t: over.length === 1 && over[0].polozky.trim(), jenPrazdne: true },
      { id: zRole('val-konstrukt'), popis: 'konstrukt a očekávaná struktura', t: over.map((x) => spoj([jedenRadek(x.konstrukt), polozkySlovy(x), jedenRadek(x.skala)])).filter(Boolean).join('\n'), jenPrazdne: true },
      { id: zRole('val-srovnani'), popis: 'srovnávací nástroje', t: srov.map((x) => spoj([spoj([jedenRadek(x.konstrukt) || citelne(x.dag), nazevSCitaci(x)], ': '),
        x.rel.trim() && `reliabilita: ${jedenRadek(x.rel)}`])).filter(Boolean).join('\n') },
      { id: pole(/^Měření – Závislá proměnná – konstrukt/), popis: 'konstrukt závislé proměnné', t: zp && zp.konstrukty },
      { id: pole(/^Měření – Závislá proměnná – nástroj/), popis: 'nástroj závislé proměnné', t: zp && zp.nastroje },
      { id: pole(/^Měření – Prediktory – konstrukt/), popis: 'konstrukty prediktorů', t: ost && ost.konstrukty },
      { id: pole(/^Měření – Prediktory – nástroj/), popis: 'nástroje prediktorů', t: ost && ost.nastroje },
      { id: zRole('skore'), popis: 'skóre a reliabilita podle literatury', t: skore, jenPrazdne: true },
      { id: zRole('rel-moje'), popis: 'reliabilita v mých datech', t: moje, jenPrazdne: true },
    ].filter((x) => x.id && x.t && (CL.stav[v].t[x.id] || '') !== x.t);
  }

  const HLASKA_PRAZDNO = 'Nejdřív vyplňte aspoň jeden nástroj.';
  async function vlozit(v, n, pokracuj) {
    const ciste = n.filter((x) => !prazdny(x));
    if (!ciste.length) { CL.zprava(HLASKA_PRAZDNO, true); return; }
    // vyplněné pole o skóre, reliabilitě, položkách a struktuře se přepíše, až když se nic jiného neliší
    const vse = doListu(v, ciste), vynechane = vse.filter((x) => x.jenPrazdne && hodnota(v, x)), ostatni = vse.filter((x) => !vynechane.includes(x));
    const cile = ostatni.length ? ostatni : vynechane;
    if (!cile.length) { CL.zprava('V listu už tyto údaje jsou.'); return; }
    const plne = cile.filter((x) => hodnota(v, x));
    if (plne.length) {
      // řádky listu, které mezi nástroji nejsou, by přepsáním zmizely
      const novyText = cile.map((x) => x.t).join('\n');
      const zmizi = [...new Set(plne.flatMap((x) => hodnota(v, x).split('\n').map((r) => r.trim())))].filter((r) => r && !novyText.includes(r));
      const ukazka = zmizi.slice(0, 3).map((r) => `„${r.length > 90 ? r.slice(0, 90) + '…' : r}“`).join(', ');
      // ptá se, jen když by něco zmizelo; jinak stačí „Vrátit zpět“ v oznámení
      if (zmizi.length && !await CL.potvrd({ nadpis: 'Přepsat údaje v listu?', ano: 'Přepsat', ne: 'Nechat, jak je',
        text: `V listu už je vyplněné: ${plne.map((x) => x.popis).join(', ')}.` +
          (zmizi.length ? ` Z listu zmizí ${ukazka}${zmizi.length > 3 ? ` a další (${zmizi.length - 3})` : ''}.` : '') + ' Přepsání půjde vrátit.' })) return;
    }
    if (!pokracuj()) return;
    const vrat = CL.najednou(v, () => { for (const x of cile) CL.nastavText(v, x.id, x.t); });
    N.zavri();
    Formular.ukaz(v, cile[0].id);
    CL.zprava('Měřicí nástroje jsou v listu.' + (ostatni.length && vynechane.length ? ` Beze změny ${vynechane.length > 1 ? 'zůstala pole' : 'zůstalo pole'}: ` +
      `${vynechane.map((x) => x.popis).join(', ')}. ${vynechane.length > 1 ? 'Přepíšou' : 'Přepíše'} se, když kliknete na Vložit do listu ještě jednou.` : ''), false, { text: 'Vrátit zpět', fn: vrat });
  }

  // ---------- okno nástroje ----------
  /** Jen názvy koeficientů, které jde podle počtu položek uvést. */
  function napovedaReliability(x) {
    const n = pocetPolozek(x);
    if (n === 1) return 'U jedné položky jde uvést korelaci nebo ICC z opakovaného měření. Koeficienty ω a α se z jedné položky spočítat nedají.';
    if (n === 2) return 'U dvou položek jde uvést Spearmanův-Brownův koeficient, případně korelaci nebo ICC z opakovaného měření.';
    if (n > 2) return 'U škály z více položek jde uvést ω nebo α, případně korelaci nebo ICC z opakovaného měření.';
    return 'U škály z více položek jde uvést ω nebo α, u dvou položek Spearmanův-Brownův koeficient, u posuzovatelů ICC nebo Cohenovu κ. Z opakovaného měření jde uvést korelaci nebo ICC.';
  }

  const roste = (ta) => { const d = ta.closest('dialog'), y = d ? d.scrollTop : 0; Formular.roztahni(ta); if (d) d.scrollTop = y; };

  function mericiNastroje(v) {
    const n = doplnZListu(v, nacti(v)), uzly = promenneDagu(v), prirazene = podminky(v), validace = oddilVidet(v, 'validace'), mereni = oddilVidet(v, 'mereni');
    /** Role nového nástroje: u validace nejdřív ověřovaný, pak srovnávací; jinak závislá proměnná a prediktory. */
    const dalsiRole = () => {
      const chybiRole = (r) => !n.some((y) => y.role === r && !prazdny(y));
      return validace && chybiRole('over') ? 'over' : !mereni ? 'srov' : chybiRole('zp') ? 'zp' : 'pred';
    };
    if (!n.length) n.push(novy(dalsiRole()));
    const karty = new Map();                         // nástroj → { el, hlava, poleKonstrukt, poleNastroj, otevri(ano) }
    let vratit = false;                              // je vidět oznámení s tlačítkem Vrátit
    const uloz = N.prubezne(() => { const k = kUlozeni(n); CL.nastavData(v, 'm', k.length ? { n: k } : null); });

    const box = h('div', { class: 'mn-okno' });
    h('p', { class: 'poznamka', text: (mereni ? 'Ke každé proměnné napište, čím ji změříte.' : 'Zapište nástroj, který ověřujete, a nástroje, se kterými ho srovnáte.') + ' Citaci jde načíst podle DOI. Na api.crossref.org se přitom pošle jen DOI.' }, box);
    const dagBox = h('div', { class: 'mn-dag', role: 'group', 'aria-label': 'Proměnné z DAGu bez nástroje' }, box);
    const seznam = h('div', { class: 'mn-seznam' }, box);
    const pridat = CL.tlacitko('Přidat nástroj', 'plus', box, 'mn-pridat');
    const hlaseni = h('p', { class: 'sr', role: 'status' }, box);
    const pata = h('div', { class: 'lista-akci' }, box);
    const vlozitTl = h('button', { type: 'button', class: 'hlavni', text: 'Vložit do plánu' }, pata);
    const hotovo = h('button', { type: 'button', text: 'Hotovo' }, pata);

    /** Které proměnné z DAGu tu ještě nejsou; každou jde přidat zvlášť, ty s rolí i najednou. */
    function ukazDag() {
      const bez = bezNastroje(n, uzly), tvorene = bez.filter((u) => prirazene.includes(u.n)), chybejici = bez.filter((u) => !tvorene.includes(u)), klic = JSON.stringify(bez);
      if (dagBox.dataset.klic === klic) return;
      dagBox.dataset.klic = klic;
      dagBox.hidden = !bez.length;
      dagBox.innerHTML = '';
      if (tvorene.length) {
        const vic = tvorene.length > 1;
        h('p', { text: `${vic ? 'Podmínky' : 'Podmínku'} ${tvorene.map((u) => `„${citelne(u.n)}“`).join(' a ')} vytváříte, měřit ${vic ? 'je' : 'ji'} nemusíte. ` +
          `Popište ${vic ? 'je' : 'ji'} v oddílu ${oddilVidet(v, 'experiment') ? 'Experiment' : oddilVidet(v, 'cas') ? 'Měření v čase' : 'Design'}.` }, dagBox);
      }
      if (!chybejici.length) return;
      const sRoli = chybejici.filter((u) => u.role);
      h('p', { text: 'Proměnné z DAGu, které tu nemají nástroj:' }, dagBox);
      const ul = h('div', { class: 'mn-promenne' }, dagBox);
      for (const u of chybejici) {
        const b = CL.tlacitko(citelne(u.n), 'plus', ul);
        b.setAttribute('aria-label', `Přidat nástroj pro proměnnou ${citelne(u.n)}${u.role ? ` (${ROLE_KRATCE[u.role]})` : ''}`);
        if (u.role) h('span', { class: 'mn-role-dag', text: ROLE_KRATCE[u.role] }, b);
        b.addEventListener('click', () => prevzit([u]));
      }
      if (sRoli.length) CL.tlacitko('Převzít proměnné z DAGu', 'dag', dagBox, 'mn-prevzit').addEventListener('click', () => prevzit(sRoli));
      if (sRoli.length < chybejici.length) {
        h('p', { class: 'poznamka', text: sRoli.length ? 'Tlačítko „Převzít proměnné z DAGu“ přidá ty, které mají v DAGu roli. Ostatní přidejte, když je budete měřit.' :
          'Přidejte ty, které budete měřit.' }, dagBox);
      }
    }
    function prevzit(co) {
      const nove = co.map((u) => novy(roleZDagu(v, u) || 'jina', { konstrukt: citelne(u.n), dag: u.n }));
      // jediný nástroj zapsaný v oddílu Měření patří k jediné závislé proměnné
      const zapsany = hodnota(v, polePodleKlice(v, /^Měření – Závislá proměnná – nástroj/)), zavisle = nove.filter((x) => x.role === 'zp');
      const doplneny = zapsany && !zapsany.includes('\n') && zavisle.length === 1 && uzly.filter((u) => u.role === 'zp').length === 1 && !n.some((x) => x.role === 'zp' && !prazdny(x));
      if (doplneny) zavisle[0].nazev = zapsany;
      if (n.length === 1 && prazdny(n[0])) odstran(n[0]);
      for (const x of nove) { n.push(x); seznam.appendChild(karta(x)); }
      poZmene();
      karty.get(nove[0]).otevri(true);
      naKartu(nove[0], karty.get(nove[0]).poleNastroj);
      hlaseni.textContent = `Přidáno: ${nove.map((x) => x.konstrukt).join(', ')}.`;
      if (doplneny) CL.zprava(`Nástroj u proměnné „${zavisle[0].konstrukt}“ je z oddílu Měření.`);
    }

    function karta(x) {
      const id = 'mn-' + CL.noveId(5);
      const el = h('div', { class: 'mn-karta' });
      const hlava = h('button', { type: 'button', class: 'mn-hlava', 'aria-expanded': 'false', 'aria-controls': id }, h('h3', {}, el));
      const nazvy = h('span', { class: 'mn-nazvy' }, hlava);
      const nazev = h('span', { class: 'mn-nazev' }, nazvy), podnazev = h('span', { class: 'mn-podnazev' }, nazvy);
      const roleStitek = h('span', { class: 'mn-role' }, hlava);
      const stav = h('span', { class: 'mn-stav' }, hlava);
      const telo = h('div', { class: 'mn-telo', id, hidden: true }, el);
      const mrizka = h('div', { class: 'mn-mrizka' }, telo);

      const obal = (key, popisek, trida, kam = mrizka) => {
        const d = h('div', { class: trida }, kam);
        h('label', { for: `${id}-${key}`, text: popisek }, d);
        return d;
      };
      /** Textové pole, které roste s textem. */
      const pole = (key, popisek, trida, napoveda) => {
        const ta = h('textarea', { id: `${id}-${key}`, rows: 1, spellcheck: 'true', placeholder: napoveda }, obal(key, popisek, trida));
        ta.value = x[key];
        ta.addEventListener('input', () => { x[key] = ta.value; roste(ta); zmena(); });
        return ta;
      };
      const vyber = (key, popisek, trida, moznosti) => {
        const s = h('select', { id: `${id}-${key}` }, obal(key, popisek, trida));
        for (const [hod, t] of moznosti) h('option', { value: hod, text: t }, s);
        s.value = x[key];
        s.addEventListener('change', () => { x[key] = s.value; zmena(); });
        return s;
      };
      const kratke = (key, popisek, trida, attrs) => {
        const i = h('input', { type: 'text', id: `${id}-${key}`, autocomplete: 'off', ...attrs }, obal(key, popisek, trida));
        i.value = x[key];
        i.addEventListener('input', () => { x[key] = i.value; zmena(); });
        return i;
      };

      const poleKonstrukt = pole('konstrukt', 'Konstrukt', 'mn-6', 'co přesně tím myslím');
      const poleNastroj = pole('nazev', 'Nástroj', 'mn-6', 'název a zkratka');
      const maDag = uzly.length || x.dag;
      // role podle toho, jaké oddíly list ukazuje; role, kterou karta už má, zůstane v nabídce vždycky
      vyber('role', 'Role', 'mn-4', Object.entries(ROLE).filter(([r]) => r === x.role || (VALIDACNI.includes(r) ? validace : mereni)));
      let nevybrano = null, poznDag = null;
      if (maDag) {
        const moznosti = uzly.map((u) => [u.n, citelne(u.n)]);
        if (x.dag && !uzly.some((u) => u.n === x.dag)) moznosti.push([x.dag, `${citelne(x.dag)} (v DAGu není)`]);
        nevybrano = vyber('dag', 'Proměnná v DAGu', 'mn-5', [['', ''], ...moznosti]).options[0];
      }
      kratke('polozky', 'Počet položek', 'mn-3', { inputmode: 'numeric' });
      if (maDag) poznDag = h('p', { class: 'poznamka mn-12', hidden: true }, mrizka);
      pole('skala', 'Škála odpovědí a skóre', maDag ? 'mn-12' : 'mn-5', 'možnosti odpovědí a jak se počítá skóre');
      pole('verze', 'Verze, překlad, úpravy', 'mn-6', 'jazyk, kdo překládal, co je upravené');
      pole('lic', 'Licence nebo svolení k použití', 'mn-6', 'kdo použití dovoluje a za jakých podmínek');
      pole('rel', 'Reliabilita podle literatury', 'mn-6', 'koeficient, u koho a zdroj');
      pole('rm', 'Reliabilita v mých datech', 'mn-6', 'koeficient s 95% CI, až budou data');
      const napoveda = h('p', { class: 'poznamka mn-12' }, mrizka);
      const doi = kratke('doi', 'DOI zdroje', 'mn-6', { placeholder: '10.xxxx/…', spellcheck: 'false' });
      const nacist = h('button', { type: 'button', text: 'Načíst citaci z DOI' }, h('div', { class: 'mn-6 mn-dole' }, mrizka));
      const stavDoi = h('p', { class: 'mn-12 mn-stav-doi', role: 'status' }, mrizka);
      const zdroj = pole('zdroj', 'Zdroj (citace podle APA 7)', 'mn-12');
      const odebrat = h('button', { type: 'button', class: 'male', text: 'Odebrat nástroj' }, h('div', { class: 'mn-pata' }, telo));

      /** Hlava karty, nápovědy a upozornění podle toho, co je zrovna vyplněné. */
      function obnov() {
        const nz = jedenRadek(x.nazev), k = jedenRadek(x.konstrukt), co = chybi(x);
        nazev.textContent = nz || k || 'Nový nástroj';
        podnazev.textContent = nz ? k : '';
        roleStitek.textContent = ROLE_KRATCE[x.role];
        stav.textContent = prazdny(x) ? '' : co.length ? `Chybí: ${co.join(', ')}` : 'Vyplněno';
        stav.classList.toggle('hotovo', !co.length);
        if (!co.length) stav.prepend(CL.ikona('fajfka'));
        napoveda.textContent = napovedaReliability(x);
        if (nevybrano) {
          const u = podleNazvu(x, uzly), vybrana = uzly.find((y) => y.n === x.dag);
          nevybrano.textContent = u ? `podle názvu: ${citelne(u.n)}` : 'nevybráno';
          const jina = vybrana && vybrana.role && vybrana.role !== x.role;
          poznDag.hidden = !jina;
          poznDag.textContent = jina ? `V DAGu má ${citelne(vybrana.n)} jinou roli: ${ROLE_KRATCE[vybrana.role]}.` : '';
        }
      }
      function zmena() { obnov(); uloz(); ukazDag(); }
      function otevri(ano) {
        telo.hidden = !ano;
        hlava.setAttribute('aria-expanded', String(ano));
        el.classList.toggle('otevrena', ano);
        if (ano) telo.querySelectorAll('textarea').forEach(roste);
      }

      function hlasDoi(t, chyba, puvodni) {
        stavDoi.textContent = t;
        stavDoi.classList.toggle('chyba-text', !!chyba);
        if (!puvodni) return;
        h('button', { type: 'button', class: 'odkazove', text: 'Vrátit původní citaci' }, stavDoi).addEventListener('click', () => {
          x.zdroj = zdroj.value = puvodni;
          roste(zdroj);
          zmena();
          hlasDoi('Původní citace je zpátky.');
          zdroj.focus();
        });
      }
      async function nacistCitaci() {
        if (nacist.getAttribute('aria-disabled')) return;
        nacist.setAttribute('aria-disabled', 'true');                                  // disabled by sebral fokus
        hlasDoi('Načítám citaci…');
        try {
          const t = await nactiDoi(doi.value), puvodni = x.zdroj.trim();
          if (!box.isConnected || !n.includes(x)) return;                              // okno se mezitím zavřelo nebo nástroj zmizel
          x.zdroj = zdroj.value = t;
          roste(zdroj);
          zmena();
          hlasDoi('Citace je načtená. Porovnejte s článkem rok, ročník a stránky. Crossref někdy uvádí rok vydání online.', false, puvodni && puvodni !== t ? puvodni : '');
        } catch (e) { hlasDoi(e.message || 'Citaci se nepodařilo načíst.', true); } finally { nacist.removeAttribute('aria-disabled'); }
      }

      hlava.addEventListener('click', () => otevri(telo.hidden));
      nacist.addEventListener('click', nacistCitaci);
      doi.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nacistCitaci(); } });
      odebrat.addEventListener('click', () => odeber(x));
      obnov();
      karty.set(x, { el, hlava, poleKonstrukt, poleNastroj, otevri });
      return el;
    }

    const poZmene = () => { uloz(); ukazDag(); };
    function odstran(x) { n.splice(n.indexOf(x), 1); karty.get(x).el.remove(); karty.delete(x); }
    function naKartu(x, prvek) {
      (prvek || karty.get(x).hlava).focus({ preventScroll: true });
      karty.get(x).el.scrollIntoView({ block: 'nearest' });
    }

    function odeber(x) {
      const i = n.indexOf(x), jmeno = jedenRadek(x.nazev) || jedenRadek(x.konstrukt);
      odstran(x);
      if (!n.length) { n.push(novy(dalsiRole())); seznam.appendChild(karta(n[0])); karty.get(n[0]).otevri(true); }
      poZmene();
      naKartu(n[Math.min(i, n.length - 1)]);
      if (prazdny(x)) return;
      vratit = true;
      CL.zprava(jmeno ? `Odebraný nástroj: ${jmeno.length > 60 ? jmeno.slice(0, 60) + '…' : jmeno}` : 'Nástroj je odebraný.', false, { text: 'Vrátit zpět', fn: () => {
        vratit = false;
        if (!box.isConnected) return;
        if (n.length === 1 && prazdny(n[0])) odstran(n[0]);                            // náhradní prázdná karta
        const kam = Math.min(i, n.length);
        n.splice(kam, 0, x);
        seznam.insertBefore(karta(x), seznam.children[kam] || null);
        karty.get(x).otevri(true);
        poZmene();
        naKartu(x);
      } });
    }

    pridat.addEventListener('click', () => {
      const x = novy(dalsiRole());
      n.push(x);
      seznam.appendChild(karta(x));
      karty.get(x).otevri(true);
      poZmene();
      naKartu(x, karty.get(x).poleKonstrukt);
    });
    hotovo.addEventListener('click', () => N.zavri());
    vlozitTl.addEventListener('click', () => vlozit(v, n, () => { if (!box.closest('dialog[open]')) return false; vratit = false; return true; }));

    for (const x of n) seznam.appendChild(karta(x));
    ukazDag();
    const roztahniVse = () => seznam.querySelectorAll('.mn-karta.otevrena textarea').forEach(roste);
    N.otevri('Měřicí nástroje', box, () => {
      window.removeEventListener('resize', roztahniVse);
      if (vratit) CL.zprava('');                     // tlačítko Vrátit by patřilo k zavřenému oknu
    });
    window.addEventListener('resize', roztahniVse);
    // vyplněné karty jsou sbalené, otevře se první, ve které něco chybí
    const prvniOtevrena = n.length === 1 ? n[0] : n.find((x) => chybi(x).length);
    if (prvniOtevrena) karty.get(prvniOtevrena).otevri(true);
  }

  // ---------- příloha k tisku ----------
  function prilohaNastroje(v) {
    const n = nacti(v);
    if (!n.length) return null;
    const s = h('section');
    h('h2', { text: 'Měřicí nástroje' }, s);
    const sPopisem = (popis, t) => t.trim() && `${popis}: ${t.trim()}`;
    // sloupec, který by byl celý prázdný, se netiskne
    const sloupce = [
      ['Proměnná', 24, (x) => [x.konstrukt.trim() || citelne(x.dag), ROLE_KRATCE[x.role]]],
      ['Nástroj', 32, (x) => [nazevSCitaci(x), sPopisem('Verze', x.verze), sPopisem('Licence', x.lic)]],
      ['Položky a škála', 20, (x) => [polozkySlovy(x), x.skala.trim()]],
      ['Reliabilita', 24, (x) => [sPopisem('Podle literatury', x.rel), sPopisem('V mých datech', x.rm)]],
    ].filter(([, , bunka]) => n.some((x) => bunka(x).some(Boolean)));
    const celkem = sloupce.reduce((a, x) => a + x[1], 0);
    const t = h('table', { class: 'mn-tisk' }, s);
    const hr = h('tr', {}, h('thead', {}, t));
    for (const [nazev, sirka] of sloupce) h('th', { text: nazev, scope: 'col', style: { width: `${(100 * sirka / celkem).toFixed(1)}%` } }, hr);
    const tb = h('tbody', {}, t);
    for (const x of n) {
      const r = h('tr', {}, tb);
      for (const [nazev, , bunka] of sloupce) {
        const td = h('td', {}, r);
        bunka(x).filter(Boolean).forEach((radek, i) => h('p', { class: nazev === 'Proměnná' && i ? 'meta' : null, text: radek }, td));
      }
    }
    const zdroje = [...new Set(n.map((x) => jedenRadek(x.zdroj)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'cs'));
    if (zdroje.length) {
      h('p', { class: 'meta', text: 'Zdroje' }, s);
      for (const z of zdroje) h('p', { class: 'mn-zdroj', text: z }, s);
    }
    return s;
  }

  N.registruj({ verze: 'q', text: 'Měřicí nástroje', ikona: 'meritko', akce: mericiNastroje, poradi: 20,
    kotva: (v) => (polePodleKlice(v, /^Měření – Prediktory – nástroj/) || {}).id,
    vysledek: (v) => { const p = nacti(v).length; return p ? CL.tvar(p, 'nástroj', 'nástroje', 'nástrojů') : ''; } });
  // oddíl Měření se u validační studie bez dalších hypotéz neukazuje, proto má tlačítko druhé místo; v nabídce je nástroj jednou
  N.registruj({ verze: 'q', text: 'Měřicí nástroje', ikona: 'meritko', akce: mericiNastroje, jenTlacitko: true,
    kotva: (v) => ((CL.D.role || {})[v] || {})['val-nastroj'],
    vysledek: (v) => { const p = nacti(v).length; return p ? CL.tvar(p, 'nástroj', 'nástroje', 'nástrojů') : ''; } });
  CL.modul({ init() { Tisk.priloha(prilohaNastroje); } });
  (window.ZDROJE_NASTROJU = window.ZDROJE_NASTROJU || []).push(
    ['Koeficient ω vedle α v nápovědě k reliabilitě (Měřicí nástroje).', 'McNeish, D. (2018). Thanks coefficient alpha, we’ll take it from here. ' +
      'Psychological Methods, 23(3), 412–433.', 'https://doi.org/10.1037/met0000144'],
    ['Reliabilita škály ze dvou položek (Měřicí nástroje).', 'Eisinga, R., te Grotenhuis, M., & Pelzer, B. (2013). The reliability of a two-item scale: ' +
      'Pearson, Cronbach, or Spearman-Brown? International Journal of Public Health, 58(4), 637–642.', 'https://doi.org/10.1007/s00038-012-0416-3']);
  return { roleZDagu, mericiNastroje, kratkaCitace, nazevSCitaci, polozkySlovy, nactiDoi, nacti, texty, promenneDagu, podminky, ROLE_KRATCE };
})();
