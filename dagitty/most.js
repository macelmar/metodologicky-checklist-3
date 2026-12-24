/* Most mezi editorem DAGitty a stránkou Metodologický checklist (není součástí DAGitty).
   Editor běží v iframe se sandboxem bez allow-same-origin, takže se k listům v úložišti prohlížeče nedostane, ani kdyby
   název proměnné v cizím odkazu obsahoval HTML. Se stránkou si vyměňuje jen zprávy:
     stránka → editor: { most, id, typ: 'nacti', kod } nahraje kód; { most, id, typ: 'vrat' } vrátí kód modelu
     editor → stránka: { most, typ: 'pripraven' }, { most, id, ok, kod | chyba }, { most, typ: 'esc' }
   Názvy proměnných, které by DAGitty vypsalo jako HTML, zneškodní a kolem krajních uzlů nechá místo na jejich názvy.
   Skryje položky menu, které by model posílaly na dagitty.net, a pojmenuje prvky pro čtečky. */
'use strict';
(function () {
  const PRAZDNY = 'dag {\nbb="0,0,1,1"\n}';
  const posli = (x) => window.parent.postMessage({ most: 'dagitty', ...x }, '*');
  const el = (id) => document.getElementById(id);

  function uprav() {
    document.querySelectorAll('#menu a').forEach((a) => {
      const oc = a.getAttribute('onclick') || '';
      if (/loadOnlineForm|saveOnlineForm|updateOnlineForm|deleteOnlineForm|exportPDF/.test(oc)) a.closest('li').remove();
      if (a.getAttribute('href') === 'manual-3.x.pdf') { a.href = 'https://www.dagitty.net/manual-3.x.pdf'; a.target = '_blank'; a.rel = 'noopener'; }
    });
    if (el('adj_matrix')) el('adj_matrix').setAttribute('aria-label', 'Model code');
    if (el('causal_effect_kind')) el('causal_effect_kind').setAttribute('aria-label', 'Causal effect');
    if (el('canvas')) el('canvas').setAttribute('aria-label', 'Plocha DAGu, ovládá se myší. Klávesnicí jde DAG zapsat v poli Model code nebo na stránce nástrojem Doplnit DAG.');
  }
  // Názvy proměnných vypisuje DAGitty přes innerHTML: začátek HTML značky v názvu (z cizího odkazu) se zapíše znakem ‹.
  const parseGuess = window.GraphParser.parseGuess;
  window.GraphParser.parseGuess = function (...a) {
    const g = parseGuess.apply(this, a);
    for (const id of [...g.getVertexIDs()]) if (/<[a-z/!?]/i.test(id)) g.renameVertex(id, id.replace(/<(?=[a-z/!?])/gi, '\u2039'));
    return g;
  };
  /** Rozsah plochy (bb) s okrajem, aby názvy krajních proměnných nebyly uříznuté. */
  function sOkrajem(kod) {
    if (!kod || /\bbb\s*=/.test(kod)) return kod;
    const uzly = [...kod.matchAll(/^\s*(?:"([^"]*)"|([^\s"\[]+))\s*\[[^\]]*pos="(-?[\d.]+),(-?[\d.]+)"/gm)].map((m) => ({ n: m[1] || m[2], x: +m[3], y: +m[4] }));
    if (uzly.length < 2) return kod;
    const xs = uzly.map((u) => u.x), ys = uzly.map((u) => u.y), x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
    const W = el('canvas').clientWidth || 800, H = el('canvas').clientHeight || 500;
    const pul = Math.min(W / 3, Math.max(...uzly.map((u) => u.n.length)) * 4.1 + 4), okraj = (d, px, celkem) => (d || 1) * px / (celkem - 2 * px);
    const ox = okraj(x2 - x1, pul, W), oy = okraj(y2 - y1, 45, H), c = (z) => z.toFixed(3);
    return kod.replace(/^\s*dag\s*\{/, `dag {\nbb="${c(x1 - ox)},${c(y1 - oy)},${c(x2 + ox)},${c(y2 + oy)}"`);
  }
  function nacti(kod) {
    el('adj_matrix').value = sOkrajem(kod) || PRAZDNY;
    window.loadDAGFromTextData();
    window.dispatchEvent(new Event('resize'));
  }
  function vrat() {
    if (el('model_refresh').style.display !== 'none' && el('adj_matrix').value !== window.Model.dag_model_text_data) window.loadDAGFromTextData();
    const g = window.Model.dag;
    return g && g.getVertices().length ? g.toString().replace(/^bb="[^"]*"\n/m, '').replace(/\u2039(?=[a-z/!?])/gi, '<') : '';
  }

  window.addEventListener('message', (e) => {
    const d = e.data || {};
    if (e.source !== window.parent || d.most !== 'dagitty') return;
    try {
      if (d.typ === 'nacti') { nacti(d.kod); posli({ id: d.id, ok: true }); }
      else if (d.typ === 'vrat') posli({ id: d.id, ok: true, kod: vrat() });
    } catch (err) { posli({ id: d.id, ok: false, chyba: String((err && err.message) || err) }); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') posli({ typ: 'esc' }); });
  const hotovo = () => { uprav(); posli({ typ: 'pripraven' }); };
  if (document.readyState === 'complete') hotovo(); else window.addEventListener('load', hotovo);
})();
