/* Úvodní okno (první návštěva) a okno „O stránce“. První návštěva: druh práce, režim a povinné oznámení o ukládání; do
   potvrzení stránka nic neukládá a okno nejde zavřít. Když se stránka otevře odkazem na vyplněný list, místo druhu práce
   se ptá, jestli člověk list vyplňuje, nebo práci vede. */
'use strict';
window.Uvod = (function () {
  const { h } = CL;
  // druh práce → verze listu a možnost v řádku Design, která ukáže příslušné oddíly
  const DRUHY = [
    { id: 'dotaznik', v: 'q', ikona: 'krivka', t: 'Dotazníky, testy, měření', p: 'souvislosti, srovnání skupin, vývoj v čase' },
    { id: 'experiment', v: 'q', c: 'mbq2m', ikona: 'vetve', t: 'Experiment', p: 'srovnání podmínek, které určujete vy' },
    { id: 'intervence', v: 'q', role: 'design-intervence', ikona: 'krivka', t: 'Intervence nebo program', p: 'co se změní po kurzu, terapii nebo tréninku' },
    { id: 'validace', v: 'q', c: 'v4rrd', ikona: 'meritko', t: 'Validace nástroje', p: 'ověření nebo překlad dotazníku či testu' },
    { id: 'kvali', v: 'k', ikona: 'bublina', t: 'Rozhovory, texty, pozorování', p: 'kvalitativní výzkum' },
    { id: 'prehled', v: 'p', ikona: 'kniha', t: 'Přehled literatury', p: 'systematický nebo narativní přehled, teoretická práce' },
  ];
  const UKLADANI = ['Stránka nepoužívá cookies ani měření návštěvnosti a na server neposílá nic z toho, co vyplníte. Do úložiště tohoto ' +
    'prohlížeče ukládá listy, které vyplníte nebo otevřete z odkazu, jejich starší verze, jméno pro komentáře, rozepsané komentáře, ' +
    'poznámky ke kontrole listu a ke konzultaci, u rozhovorů i to, které otázky už zazněly, a volby zobrazení. Bez toho by se list při zavření stránky ztratil, proto ukládání nejde vypnout.',
    'Uložené listy smažete v nabídce Listy a soubory. Celý list je i v adrese stránky, takže zůstává také v historii prohlížeče. Na ' +
    'sdíleném počítači pracujte v anonymním okně.',
    'Z toho, co vyplníte, odejde z prohlížeče jen DOI, a to když si u měřicího nástroje nebo v tabulce studií necháte načíst citaci. ' +
    'Dostane ho služba Crossref (api.crossref.org).'];
  const dlg = () => document.getElementById('uvod');

  /** Obrázek vzhledu do výběru: Mapa, Cesta, Etapy, celý list. */
  const OBRAZKY = {
    mapa: '<rect width="96" height="54" rx="6" fill="#e4e9f7"/><path d="M27 17h8M57 17h8M46 24v7" stroke="#2743d2" stroke-width="2"/><rect x="8" y="10" width="19" height="15" rx="3" fill="#ffc23d"/><rect x="36" y="10" width="20" height="15" rx="3" fill="#fff"/><rect x="66" y="10" width="20" height="15" rx="3" fill="#fff"/><rect x="8" y="30" width="19" height="15" rx="3" fill="#fff"/><rect x="36" y="30" width="20" height="15" rx="3" fill="#fff"/><rect x="66" y="30" width="20" height="15" rx="3" fill="#fff"/>',
    cesta: '<rect width="96" height="54" rx="6" fill="#a9dbe8"/><circle cx="80" cy="13" r="6" fill="#fff6d6"/><path d="M0 34q24-14 48-5t48-5v24a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z" fill="#4f9b86"/><path d="M0 43q26-6 50 0t46-3v8a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z" fill="#0f5a49"/><path d="M0 45q26-6 50 0t46-3" fill="none" stroke="#f6dcae" stroke-width="3"/><path d="M75 43V28" stroke="#6b4a2f" stroke-width="2.5"/><path d="M68 25h15l4 4-4 4H68z" fill="#ffd79c"/><rect x="8" y="9" width="42" height="27" rx="4" fill="#fffdf8"/>',
    etapy: '<rect width="96" height="54" rx="6" fill="#1c1a17"/><path d="M0 8h60v46H6a6 6 0 0 1-6-6z" fill="#f2643d"/><path d="M60 8h12v46H60z" fill="#0f6f74"/><path d="M72 8h12v46H72z" fill="#f5b92e"/><path d="M84 8h12v40a6 6 0 0 1-6 6h-6z" fill="#2f3f8f"/><rect x="20" y="13" width="36" height="36" rx="4" fill="#fff"/>',
    klasicky: '<rect width="96" height="54" rx="6" fill="#eef1f7"/><rect x="22" y="6" width="66" height="42" rx="3" fill="#fff"/><path d="M7 11h9M7 18h9M7 25h9M7 32h9M28 13h30M28 20h54M28 26h54M28 32h40M28 39h54" stroke="#7f8cb5" stroke-width="2.5" stroke-linecap="round"/>',
  };
  function obrazek(id) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [k, x] of [['viewBox', '0 0 96 54'], ['class', 'vzhled-obr'], ['aria-hidden', 'true']]) s.setAttribute(k, x);
    s.innerHTML = OBRAZKY[id];
    return s;
  }

  function volba(box, name, value, t, p, ikona, vybrano = false) {
    const l = h('label', { class: 'karta-volba' }, box);
    const r = h('input', { type: 'radio', name, value }, l);
    r.checked = vybrano;
    if (ikona) l.appendChild(CL.ikona(ikona));
    const s = h('span', { class: 'karta-text' }, l);
    h('b', { text: t }, s);
    h('span', { text: p }, s);
    return r;
  }

  function otevri({ zOdkazu }) {
    const d = dlg();
    d.innerHTML = '';
    const f = h('form', { class: 'uvod' }, d);
    const hlava = h('div', { class: 'uvod-hlava' }, f);
    h('h2', { id: 'uvod-titulek', tabindex: '-1', autofocus: true, text: CL.D.nazev }, hlava);
    h('p', { text: 'Protokol výzkumu pro bakalářskou nebo diplomovou práci. Provede vás od výzkumné otázky k interpretaci výsledků a upozorní ' +
      'na místa, kde si části plánu odporují. Vedoucí do něj mohou psát komentáře.' }, hlava);
    const telo = h('div', { class: 'uvod-telo' }, f);
    let jmeno = null, chybaRole = null;
    if (zOdkazu) {
      const v = CL.aktivni, n = (CL.stav[v].t.n8f9a || '').trim();
      h('p', { class: 'uvod-odkaz', text: CL.jeUkazka(v) ? 'Otevíráte ukázku vyplněného listu.' : `Otevíráte vyplněný list${n ? ` „${n}“` : ''}.` }, telo);
      if (!CL.jeUkazka(v)) {
        const fs = h('fieldset', {}, telo);
        h('legend', { text: 'Co s ním budete dělat?' }, fs);
        const m = h('div', { class: 'karty dve' }, fs);
        volba(m, 'uvod-role', 'a', 'Vyplňuji ho', 'je to moje práce', 'zapis');
        volba(m, 'uvod-role', 'v', 'Komentuji ho', 'práci vedu nebo oponuji', 'bublina');
        jmeno = h('div', { class: 'uvod-jmeno', hidden: true }, fs);
        h('label', { for: 'uvod-jm', class: 'stitek', text: 'Jméno, které bude u komentářů' }, jmeno);
        h('input', { type: 'text', id: 'uvod-jm', autocomplete: 'name' }, jmeno);
        chybaRole = h('p', { class: 'chyba-text', role: 'alert' }, fs);
        // kdo list vyplňuje, začne na mapě, kdo ho komentuje, uvidí ho celý
        fs.addEventListener('change', (e) => { const v = f.elements['uvod-role'].value === 'v'; jmeno.hidden = !v; chybaRole.textContent = ''; if (e.target.name === 'uvod-role') f.elements['uvod-rezim'].value = v && !Pruvodce.zAdresy ? 'klasicky' : document.documentElement.dataset.pohled; });
      }
    } else {
      const fs = h('fieldset', {}, telo);
      h('legend', { text: 'Co je základem vaší práce?' }, fs);
      const m = h('div', { class: 'karty' }, fs);
      DRUHY.forEach((x) => volba(m, 'uvod-druh', x.id, x.t, x.p, x.ikona, x.v === CL.aktivni && !x.c && !x.role));
      h('p', { class: 'poznamka', text: 'Druh práce i design jde kdykoli změnit.' }, fs);
    }
    const fr = h('fieldset', {}, telo);
    h('legend', { text: 'Jak chcete list vidět?' }, fr);
    const mr = h('div', { class: 'karty vzhledy' }, fr);
    for (const [id, p] of [...Object.entries(window.Pohledy), ['klasicky', { nazev: 'Klasický režim', popis: 'celý list najednou' }]]) {
      const r = volba(mr, 'uvod-rezim', id, p.nazev, p.popis, null, zOdkazu && !Pruvodce.zAdresy ? id === 'klasicky' : id === document.documentElement.dataset.pohled);
      r.after(obrazek(id));
      r.addEventListener('change', () => { if (id !== 'klasicky') Pruvodce.nastavPohled(id, { uloz: false }); });      // za oknem je hned vidět, jak vypadá
    }
    const u = h('details', { class: 'uvod-ukladani' }, telo);
    h('summary', { text: 'Co stránka ukládá do tohoto prohlížeče' }, u);
    UKLADANI.forEach((t) => h('p', { text: t }, u));
    const pata = h('div', { class: 'uvod-pata' }, f);
    const tlacitko = zOdkazu ? 'Otevřít list' : 'Začít';
    h('p', { text: `Listy se ukládají jen do tohoto prohlížeče. Kliknutím na „${tlacitko}“ to berete na vědomí.` }, pata);
    h('button', { type: 'submit', class: 'hlavni', text: tlacitko }, pata);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (chybaRole && !f.elements['uvod-role'].value) {
        chybaRole.textContent = 'Vyberte, jestli list vyplňujete, nebo komentujete.';
        f.elements['uvod-role'][0].focus();
        return;
      }
      CL.potvrdUvod();
      d.close();
      const druh = DRUHY.find((x) => f.elements['uvod-druh'] && x.id === f.elements['uvod-druh'].value);
      const rezim = f.elements['uvod-rezim'].value;
      if (druh) {
        if (druh.v !== CL.aktivni) CL.prepniVerzi(druh.v);
        const design = druh.c || (CL.D.role[druh.v] || {})[druh.role];
        if (design && CL.jePrazdny(druh.v)) CL.nastavCheck(druh.v, design, true);
      }
      // na jméno, které tu chybí, se stránka zeptá u prvního komentáře
      if (chybaRole) CL.nastavIdentitu(jmeno.hidden ? '' : document.getElementById('uvod-jm').value.trim(), f.elements['uvod-role'].value);
      if (rezim !== 'klasicky') Pruvodce.nastavPohled(rezim);
      Pruvodce.nastav(rezim !== 'klasicky');
      CL.poPotvrzeni();
    });
    d.showModal();
    d.scrollTop = 0;
  }

  // ---------- O stránce ----------
  const ZDROJE = [
    ['DAG se kreslí v editoru DAGitty 3.1 (Johannes Textor, Benito van der Zander; licence GNU GPL), který je součástí stránky.',
      'Textor, J., van der Zander, B., Gilthorpe, M. S., Liśkiewicz, M., & Ellison, G. T. H. (2016). Robust causal inference using directed acyclic graphs: The R package ‘dagitty’. International Journal of Epidemiology, 45(6), 1887–1894.', 'https://doi.org/10.1093/ije/dyw341'],
    ['Kalkulačka síly testu počítá stejně jako balíček pwr pro R.',
      'Champely, S. (2020). pwr: Basic functions for power analysis (R package version 1.3-0).', 'https://doi.org/10.32614/CRAN.package.pwr'],
    ['Doba přepisu v odhadu časové náročnosti.', 'Coolican, H. (2024). Research methods and statistics in psychology (8th ed.). Routledge, s. 340.', ''],
    ['Hodnocení kvality u scoping review je nepovinné (přehledová verze).', 'Tricco, A. C., Lillie, E., Zarin, W., O’Brien, K. K., Colquhoun, H., Levac, D., Moher, D., Peters, M. D. J., Horsley, T., Weeks, L., Hempel, S., Akl, E. A., Chang, C., McGowan, J., Stewart, L., Hartling, L., Aldcroft, A., Wilson, M. G., Garritty, C., … Straus, S. E. (2018). PRISMA Extension for Scoping Reviews (PRISMA-ScR): Checklist and explanation. Annals of Internal Medicine, 169(7), 467–473.', 'https://doi.org/10.7326/M18-0850'],
    ['Popis rešerše a síla důkazů u narativního přehledu.', 'Baethge, C., Goldbeck-Wood, S., & Mertens, S. (2019). SANRA—a scale for the quality assessment of narrative review articles. Research Integrity and Peer Review, 4, Article 5.', 'https://doi.org/10.1186/s41073-019-0064-8'],
    ['Počet fokusních skupin.', 'Hennink, M. M., Kaiser, B. N., & Weber, M. B. (2019). What influences saturation? Estimating sample sizes in focus group research. Qualitative Health Research, 29(10), 1483–1496.', 'https://doi.org/10.1177/1049732318821692'],
    ['Podoby tematické analýzy a kvalita témat.', 'Braun, V., & Clarke, V. (2021). One size fits all? What counts as quality practice in (reflexive) thematic analysis? Qualitative Research in Psychology, 18(3), 328–352.', 'https://doi.org/10.1080/14780887.2020.1769238'],
    ['Podoby obsahové analýzy.', 'Hsieh, H.-F., & Shannon, S. E. (2005). Three approaches to qualitative content analysis. Qualitative Health Research, 15(9), 1277–1288.', 'https://doi.org/10.1177/1049732305276687'],
    ['Postup reflexivní tematické analýzy v ukázce.', 'Braun, V., & Clarke, V. (2022). Thematic analysis: A practical guide. SAGE.', ''],
    ['Metaanalýza zmíněná v ukázce přehledové práce.', 'Yılmazer, E., Hamamci, Z., & Türk, F. (2024). Effects of mindfulness on test anxiety: A meta-analysis. Frontiers in Psychology, 15, Article 1401467.', 'https://doi.org/10.3389/fpsyg.2024.1401467'],
  ];
  function oStrance() {
    const b = h('div', { class: 'o-strance' });
    const odd = (nadpis, odstavce) => { h('h3', { text: nadpis }, b); odstavce.forEach((t) => h('p', { text: t }, b)); };
    odd('K čemu list je', ['List je protokol výzkumu: máte v něm na jednom místě otázku, plán, průběh sběru a to, co z výsledků půjde tvrdit. ' +
      'Vyplňujte ho postupně a vracejte se k němu. Co se týká jen některých designů, se objeví, až design označíte.']);
    odd('Kde je uložený', ['Celý list je v odkazu v adresním řádku a v tomto prohlížeči. Odkaz si po práci zkopírujte: otevřete ho na jiném ' +
      'počítači nebo ho pošlete vedoucím. Zkopírovaný odkaz se nemění, další úpravy v něm nebudou.',
      'Vedoucí do listu píšou komentáře a pošlou vám nový odkaz. Stránka komentáře spojí s vaším listem a ukáže, co přibylo.']);
    odd('Co stránka ukládá', UKLADANI);
    h('h3', { text: 'Klávesové zkratky' }, b);
    const dl = h('dl', { class: 'zkratky' }, b);
    for (const [k, t] of [['Ctrl/⌘ + K', 'najít pole, bod nebo nástroj'], ['Ctrl/⌘ + Z', 'vrátit poslední změnu (mimo rozepsané pole)'], ['Ctrl/⌘ + S', 'uložit hned']]) { h('dt', { text: k }, dl); h('dd', { text: t }, dl); }
    odd('Autor a licence', [`Autor: ${CL.D.autor || 'Mgr. Martin Máčel'}. Kód stránky má licenci GNU GPL verze 2 nebo pozdější. Verze listu ${CL.D.verze}.`]);
    h('a', { href: 'https://github.com/macelmar/metodologicky-checklist-3', target: '_blank', rel: 'noopener', text: 'Zdrojový kód na GitHubu' }, h('p', {}, b));
    h('h3', { text: 'Zdroje' }, b);
    const videne = new Set();
    for (const [k, c, url] of [...ZDROJE, ...(window.ZDROJE_NASTROJU || [])]) {
      if (videne.has(url || c)) continue;          // stejný zdroj z víc nástrojů jen jednou
      videne.add(url || c);
      const p = h('p', { class: 'zdroj' }, b);
      h('span', { class: 'zdroj-k', text: k.replace(/[.:]$/, '') }, p);
      h('span', { text: c + ' ' }, p);
      if (url) h('a', { href: url, target: '_blank', rel: 'noopener', text: url }, p);
    }
    Nastroje.otevri('O stránce', b);
  }

  CL.modul({
    init() {
      // oznámení o ukládání je povinné: bez tlačítka dole se okno nezavře
      dlg().addEventListener('cancel', (e) => { if (!CL.potvrzeno()) e.preventDefault(); });
      dlg().addEventListener('close', () => { if (!CL.potvrzeno()) setTimeout(() => dlg().showModal(), 0); });
      CL.on('start', (x) => { if (!CL.potvrzeno()) otevri(x); else CL.poPotvrzeni(); });
    },
  });
  return { oStrance, otevri };
})();
