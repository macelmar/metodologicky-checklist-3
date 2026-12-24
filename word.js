/* Soubor pro Word (.docx) bez knihoven: ZIP (deflate-raw, nebo bez komprese), styly Nadpis 1–3, čeština, číslování stránek,
   obrázky jako PNG z SVG stránky. Položka „Stáhnout pro Word“ v nabídce Listy a soubory uloží celý viditelný list.
   Word.dokument(bloky, { nazev, autor, zahlavi, vpravo }) → Promise<Blob>. Bloky:
     { typ: 'titul', t }                          název dokumentu
     { typ: 'nadpis', u: 1|2|3, t }
     { typ: 'odstavec', t, styl: 'poznamka' }     t je text, nebo úseky [['text', 'b'|'i'|''], …]; každý řádek je odstavec
     { typ: 'popisek', nazev, text }              tučný popisek a text, krátké údaje na jednom řádku
     { typ: 'seznam', polozky, cislovany }        položka je text, nebo { t, u: 1 } (vnořená)
     { typ: 'tabulka', nazev, hlava, radky, sirky }   nazev nad tabulkou není povinný, sirky jsou poměrné
     { typ: 'obrazek', svg | png, sirkaCm, popis, alt }   popis se píše pod obrázek, alt je textová náhrada
     { typ: 'zaskrtavaci', polozky: [{ t, ano, pozn }] }
   Word.zBloku(v, blok) převede blok listu, Word.zDomu(prvek) hotovou část stránky (přílohy k tisku). Nic neukládá do stavu. */
'use strict';
window.Word = (function () {
  const { h } = CL;
  const TYP = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const SIRKA = 9070;                              // šířka textu v twipech: A4 s okraji 25 mm (1 twip = 1/20 bodu)
  const SIRKA_CM = 16, VYSKA_CM = 19;              // největší obrázek
  const dagInfo = {};                              // verze → výsledek analýzy DAGu

  // ---------- ZIP ----------
  const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  /** Zkomprimuje data; bez podpory v prohlížeči vrátí null a soubor se uloží bez komprese. */
  async function deflate(b) {
    try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (_) { return null; }
  }
  /** soubory: [{ n: cesta, d: text nebo Uint8Array }] → Blob */
  async function zip(soubory) {
    const d = new Date(), enc = new TextEncoder();
    const cas = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const den = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const casti = [], rejstrik = [];
    let posun = 0;
    // společná část místní hlavičky a záznamu v rejstříku archivu
    const spolecne = (z) => [20, 2, 0, 2, z.metoda, 2, cas, 2, den, 2, z.crc, 4, z.data.length, 4, z.puvodni, 4, z.n.length, 2, 0, 2];
    const bajty = (pole) => {
      const out = [];
      for (let i = 0; i < pole.length; i += 2) for (let k = 0; k < pole[i + 1]; k++) out.push(Math.floor(pole[i] / 256 ** k) % 256);
      return new Uint8Array(out);
    };
    for (const s of soubory) {
      const surova = typeof s.d === 'string' ? enc.encode(s.d) : s.d;
      const mensi = /\.png$/.test(s.n) ? null : await deflate(surova);
      const z = { n: enc.encode(s.n), crc: crc32(surova), puvodni: surova.length, metoda: mensi ? 8 : 0, data: mensi || surova, posun };
      const hlava = bajty([0x04034B50, 4, ...spolecne(z)]);
      casti.push(hlava, z.n, z.data);
      posun += hlava.length + z.n.length + z.data.length;
      rejstrik.push(bajty([0x02014B50, 4, 20, 2, ...spolecne(z), 0, 2, 0, 2, 0, 2, 0, 4, z.posun, 4]), z.n);
    }
    const delka = rejstrik.reduce((n, x) => n + x.length, 0);
    return new Blob([...casti, ...rejstrik, bajty([0x06054B50, 4, 0, 2, 0, 2, soubory.length, 2, soubory.length, 2, delka, 4, posun, 4, 0, 2])], { type: TYP });
  }

  // ---------- SVG → PNG ----------
  const VLASTNOSTI = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
    'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'paint-order'];
  /** Nakreslí SVG na bílé pozadí. Styly stránky se do obrázku nepřenesou samy, proto se zapíšou ke každému prvku. */
  async function svgNaPng(svg, sirkaCm = SIRKA_CM) {
    const box = svg.isConnected ? null : h('div', { 'aria-hidden': 'true', style: { position: 'absolute', left: '-30000px', top: '0', width: '640px' } }, document.body);
    if (box) box.appendChild(svg);
    let [x0, y0, w, v] = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (!w || !v) [x0, y0, w, v] = [0, 0, svg.clientWidth || 640, svg.clientHeight || 320];
    // popisek, který o kousek přesahuje okraj (jiné písmo), se do obrázku vejde
    const b = svg.getBBox();
    if (b.width && b.height) {
      const x1 = Math.max(x0 + w, b.x + b.width), y1 = Math.max(y0 + v, b.y + b.height);
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); w = x1 - x0; v = y1 - y0;
    }
    const cm = Math.min(sirkaCm, SIRKA_CM, VYSKA_CM * w / v);
    const kopie = svg.cloneNode(true);
    const puvodni = [svg, ...svg.querySelectorAll('*')], nove = [kopie, ...kopie.querySelectorAll('*')];
    puvodni.forEach((el, i) => {
      const st = getComputedStyle(el);
      nove[i].removeAttribute('class');
      nove[i].setAttribute('style', VLASTNOSTI.map((p) => `${p}:${st.getPropertyValue(p)}`).join(';') + (st.display === 'none' ? ';display:none' : ''));
    });
    if (box) { box.removeChild(svg); box.remove(); }
    const px = Math.round(cm / 2.54 * 220), py = Math.max(1, Math.round(px * v / w));      // 220 bodů na palec
    kopie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    kopie.setAttribute('viewBox', `${x0} ${y0} ${w} ${v}`);
    kopie.setAttribute('width', px);
    kopie.setAttribute('height', py);
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(kopie));
    await img.decode();
    const platno = h('canvas', { width: px, height: py }), c = platno.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, px, py);
    c.drawImage(img, 0, 0, px, py);
    const blob = await new Promise((ok) => platno.toBlob(ok, 'image/png'));
    return { png: new Uint8Array(await blob.arrayBuffer()), px, py, cm };
  }
  /** Rozměry PNG z hlavičky souboru. */
  const rozmerPng = (b) => { const d = new DataView(b.buffer, b.byteOffset); return [d.getUint32(16), d.getUint32(20)]; };

  // ---------- WordprocessingML ----------
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const HLAVA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  /** Text do XML: bez řídicích znaků, které XML nedovoluje. */
  const x = (t) => String(t === null || t === undefined ? '' : t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function usek(t, znak = '', font = '') {
    const pr = (font ? `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="MS Gothic" w:cs="${font}"/>` : '') +
      (/b/.test(znak) ? '<w:b/><w:bCs/>' : '') + (/i/.test(znak) ? '<w:i/><w:iCs/>' : '');
    return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${x(t).split('\t').map((s) => `<w:t xml:space="preserve">${s}</w:t>`).join('<w:tab/>')}</w:r>`;
  }
  const odstavecXml = (obsah, styl, vlastnosti = '') => `<w:p>${styl || vlastnosti ? `<w:pPr>${styl ? `<w:pStyle w:val="${styl}"/>` : ''}${vlastnosti}</w:pPr>` : ''}${obsah}</w:p>`;
  const radkyTextu = (t) => String(t === null || t === undefined ? '' : t).split(/\r?\n/).map((r) => r.trimEnd()).filter((r) => r.trim());
  /** Text nebo úseky → odstavce; nový řádek v textu začíná nový odstavec. */
  function odstavce(t, styl, znak = '') {
    if (!Array.isArray(t)) return radkyTextu(t).map((r) => odstavecXml(usek(r, znak), styl)).join('');
    const radky = [[]];
    for (const [text, zn] of t) String(text).split(/\r?\n/).forEach((cast, i) => { if (i) radky.push([]); if (cast) radky[radky.length - 1].push([cast, zn]); });
    return radky.filter((r) => r.some(([c]) => c.trim())).map((r) => odstavecXml(r.map(([c, zn]) => usek(c, (zn || '') + znak)).join(''), styl)).join('');
  }
  const kratky = (b) => !/\n/.test(b.text) && b.nazev.length + b.text.length <= 88;

  // rámeček a odsazení jsou i přímo u tabulky: některé programy styl tabulky nečtou
  const RAMECEK = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="B9C2D3"/>`).join('')}</w:tblBorders>`;
  const OKRAJE = '<w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar>';
  function tabulkaXml(b) {
    const sloupcu = Math.max(1, (b.hlava || []).length, ...b.radky.map((r) => r.length));
    const pomer = Array.from({ length: sloupcu }, (_, i) => Number((b.sirky || [])[i]) || 1), celkem = pomer.reduce((a, c) => a + c, 0);
    const sirky = pomer.map((p) => Math.round(p / celkem * SIRKA));
    const bunka = (t, i, hlava) => `<w:tc><w:tcPr><w:tcW w:w="${sirky[i]}" w:type="dxa"/>${hlava ? '<w:shd w:val="clear" w:color="auto" w:fill="E9EEF8"/>' : ''}</w:tcPr>` +
      `${odstavce(t, 'Bunka', hlava ? 'b' : '') || odstavecXml('', 'Bunka')}</w:tc>`;
    const radek = (r, hlava) => `<w:tr><w:trPr><w:cantSplit/>${hlava ? '<w:tblHeader/>' : ''}</w:trPr>${sirky.map((_, i) => bunka(r[i], i, hlava)).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblStyle w:val="Mrizka"/><w:tblW w:w="${SIRKA}" w:type="dxa"/>${RAMECEK}<w:tblLayout w:type="fixed"/>${OKRAJE}` +
      `<w:tblLook w:val="0020" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>` +
      `<w:tblGrid>${sirky.map((s) => `<w:gridCol w:w="${s}"/>`).join('')}</w:tblGrid>` +
      `${b.hlava ? radek(b.hlava, true) : ''}${b.radky.map((r) => radek(r, false)).join('')}</w:tbl>${odstavecXml('', 'Mezera')}`;
  }

  function obrazekXml(id, cm, pomer, alt) {
    const cx = Math.round(cm * 360000), cy = Math.round(cx * pomer);
    return `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0">` +
      `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Obrázek ${id}" descr="${x(alt)}"/>` +
      `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="obrazek${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="obr${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
      `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  // styly: jména jsou vestavěná anglická, Word je ukáže česky (Nadpis 1, Název…)
  function stylyXml() {
    const VLASTNI = ['Popisek', 'Poznamka', 'Bod', 'Bunka', 'Mezera', 'Obrazek'];
    const styl = (id, nazev, ppr, rpr, dalsi = '<w:basedOn w:val="Normal"/>') => `<w:style w:type="paragraph" w:styleId="${id}"${VLASTNI.includes(id) ? ' w:customStyle="1"' : ''}>` +
      `<w:name w:val="${nazev}"/>${dalsi}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    const nadpis = (u, pt, pred) => styl(`Heading${u}`, `heading ${u}`, `<w:keepNext/><w:keepLines/><w:spacing w:before="${pred}" w:after="80"/><w:outlineLvl w:val="${u - 1}"/>`,
      `<w:b/><w:bCs/><w:color w:val="1D3577"/><w:sz w:val="${pt * 2}"/><w:szCs w:val="${pt * 2}"/>`, '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>');
    return `${HLAVA}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Arial" w:cs="Arial"/>` +
      '<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="cs-CZ" w:eastAsia="cs-CZ" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="271" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Arial" w:cs="Arial"/></w:rPr></w:style>' +
      '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>' +
      '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>' +
      '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
      `<w:style w:type="table" w:styleId="Mrizka"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr>${RAMECEK}${OKRAJE}</w:tblPr></w:style>` +
      styl('Title', 'Title', '<w:keepNext/><w:spacing w:before="0" w:after="100" w:line="240" w:lineRule="auto"/>', '<w:b/><w:bCs/><w:color w:val="1D3577"/><w:sz w:val="40"/><w:szCs w:val="40"/>') +
      nadpis(1, 16, 360) + nadpis(2, 13, 260) + nadpis(3, 11.5, 200) +
      styl('Popisek', 'Popisek údaje', '<w:keepNext/><w:spacing w:before="100" w:after="20"/>', '<w:b/><w:bCs/>') +
      styl('Poznamka', 'Poznámka k listu', '', '<w:color w:val="4D586D"/><w:sz w:val="19"/><w:szCs w:val="19"/>') +
      styl('Bod', 'Zaškrtávací bod', '<w:tabs><w:tab w:val="left" w:pos="360"/></w:tabs><w:spacing w:after="40"/><w:ind w:left="360" w:hanging="360"/>', '') +
      styl('Bunka', 'Text v tabulce', '<w:spacing w:after="0" w:line="247" w:lineRule="auto"/>', '<w:sz w:val="20"/><w:szCs w:val="20"/>') +
      styl('Mezera', 'Mezera za tabulkou', '<w:spacing w:after="60" w:line="120" w:lineRule="exact"/>', '<w:sz w:val="8"/><w:szCs w:val="8"/>') +
      styl('Obrazek', 'Obrázek', '<w:keepNext/><w:spacing w:before="80" w:after="60" w:line="240" w:lineRule="auto"/>', '') +
      styl('Caption', 'caption', '<w:spacing w:after="160"/>', '<w:color w:val="4D586D"/><w:sz w:val="19"/><w:szCs w:val="19"/>') +
      styl('ListParagraph', 'List Paragraph', '<w:spacing w:after="40"/>', '') +
      styl('Header', 'header', `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="B9C2D3"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${SIRKA}"/></w:tabs><w:spacing w:after="0" w:line="240" w:lineRule="auto"/>`,
        '<w:color w:val="4D586D"/><w:sz w:val="18"/><w:szCs w:val="18"/>') +
      styl('Footer', 'footer', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>', '<w:color w:val="4D586D"/><w:sz w:val="18"/><w:szCs w:val="18"/>') +
      '</w:styles>';
  }

  /** Číslování: 1 = odrážky, 2 a dál = číslované seznamy (každý začíná od jedné). */
  function cislovaniXml(pocet) {
    const uroven = (i, format, text) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/>` +
      `<w:pPr><w:ind w:left="${360 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
    return `${HLAVA}<w:numbering ${NS}>` +
      `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${uroven(0, 'bullet', '•')}${uroven(1, 'bullet', '–')}</w:abstractNum>` +
      `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${uroven(0, 'decimal', '%1.')}${uroven(1, 'bullet', '–')}</w:abstractNum>` +
      '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
      Array.from({ length: pocet }, (_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('') +
      '</w:numbering>';
  }

  /** Složí .docx z bloků (popis nahoře). Obrázek, který se nepodaří nakreslit, se vynechá a dokument vznikne i tak. */
  async function dokument(bloky, o = {}) {
    const obrazky = [];
    let cislovanych = 0, telo = '';
    for (const b of (bloky || []).filter(Boolean)) {
      if (b.typ === 'titul') telo += odstavecXml(usek(b.t), 'Title');
      else if (b.typ === 'nadpis') telo += odstavecXml(usek(b.t), `Heading${Math.min(3, Math.max(1, b.u || 1))}`);
      else if (b.typ === 'odstavec') telo += odstavce(b.t, b.styl === 'poznamka' ? 'Poznamka' : '');
      else if (b.typ === 'popisek') {
        const p = { nazev: String(b.nazev || ''), text: String(b.text || '') };
        if (!p.nazev) telo += odstavce(p.text);
        else if (kratky(p)) telo += odstavecXml(usek(p.nazev + ': ', 'b') + usek(p.text));
        else telo += odstavecXml(usek(p.nazev), 'Popisek') + odstavce(p.text);
      } else if (b.typ === 'seznam') {
        const cislo = b.cislovany ? ++cislovanych + 1 : 1;
        for (const p of b.polozky || []) {
          const y = typeof p === 'object' && p ? p : { t: p };
          telo += odstavecXml(usek(String(y.t || '').replace(/\s*\n\s*/g, ' ')), 'ListParagraph', `<w:numPr><w:ilvl w:val="${y.u ? 1 : 0}"/><w:numId w:val="${cislo}"/></w:numPr>`);
        }
      } else if (b.typ === 'tabulka') { if ((b.radky || []).length) telo += (b.nazev ? odstavecXml(usek(b.nazev), 'Popisek') : '') + tabulkaXml(b); }
      else if (b.typ === 'zaskrtavaci') {
        for (const p of b.polozky || []) {
          telo += odstavecXml(usek(p.ano ? '☒' : '☐', '', 'Segoe UI Symbol') + '<w:r><w:tab/></w:r>' + usek(p.t) + (p.pozn ? usek(` (${p.pozn})`, 'b') : ''), 'Bod');
        }
      } else if (b.typ === 'obrazek') {
        try {
          let r;
          if (b.svg) r = await svgNaPng(b.svg, b.sirkaCm);
          else { const [px, py] = rozmerPng(b.png); r = { png: b.png, px, py, cm: Math.min(b.sirkaCm || SIRKA_CM, SIRKA_CM, VYSKA_CM * px / py) }; }
          obrazky.push(r.png);
          telo += odstavecXml(obrazekXml(obrazky.length, r.cm, r.py / r.px, b.alt || b.popis || ''), 'Obrazek') + (b.popis ? odstavecXml(usek(b.popis), 'Caption') : '');
        } catch (e) {
          console.warn('Obrázek se nepodařilo převést:', e);
          telo += odstavecXml(usek(`Obrázek se nepodařilo vložit${b.popis ? ': ' + b.popis : ''}.`), 'Poznamka');
        }
      }
    }
    const cislo = (pole) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${pole} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const VZTAH = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/', DOK = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    const vztahy = (r) => `${HLAVA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r.map(([id, typ, cil]) => `<Relationship Id="${id}" Type="${typ}" Target="${cil}"/>`).join('')}</Relationships>`;
    const kdy = new Date().toISOString().slice(0, 19) + 'Z';
    return zip([
      { n: '[Content_Types].xml', d: `${HLAVA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${DOK}document.main+xml"/>` +
        ['styles', 'settings', 'numbering'].map((k) => `<Override PartName="/word/${k}.xml" ContentType="${DOK}${k}+xml"/>`).join('') +
        `<Override PartName="/word/header1.xml" ContentType="${DOK}header+xml"/><Override PartName="/word/footer1.xml" ContentType="${DOK}footer+xml"/>` +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { n: '_rels/.rels', d: vztahy([['r1', VZTAH + 'officeDocument', 'word/document.xml'], ['r2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml']]) },
      { n: 'word/document.xml', d: `${HLAVA}<w:document ${NS}><w:body>${telo || odstavecXml('')}<w:sectPr><w:headerReference w:type="default" r:id="zahlavi"/><w:footerReference w:type="default" r:id="zapati"/>` +
        '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1304" w:left="1418" w:header="680" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>' },
      { n: 'word/_rels/document.xml.rels', d: vztahy([['styly', VZTAH + 'styles', 'styles.xml'], ['nastaveni', VZTAH + 'settings', 'settings.xml'], ['cislovani', VZTAH + 'numbering', 'numbering.xml'],
        ['zahlavi', VZTAH + 'header', 'header1.xml'], ['zapati', VZTAH + 'footer', 'footer1.xml'], ...obrazky.map((_, i) => [`obr${i + 1}`, VZTAH + 'image', `media/obrazek${i + 1}.png`])]) },
      { n: 'word/styles.xml', d: stylyXml() },
      { n: 'word/numbering.xml', d: cislovaniXml(cislovanych) },
      { n: 'word/settings.xml', d: `${HLAVA}<w:settings ${NS}><w:zoom w:percent="100"/><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat>` +
        '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="cs-CZ"/><w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/></w:settings>' },
      { n: 'word/header1.xml', d: `${HLAVA}<w:hdr ${NS}>${odstavecXml(usek(o.zahlavi || o.nazev || '') + (o.vpravo ? '<w:r><w:tab/></w:r>' + usek(o.vpravo) : ''), 'Header')}</w:hdr>` },
      { n: 'word/footer1.xml', d: `${HLAVA}<w:ftr ${NS}>${odstavecXml(usek('Strana ') + cislo('PAGE') + usek(' z ') + cislo('NUMPAGES'), 'Footer')}</w:ftr>` },
      { n: 'docProps/core.xml', d: `${HLAVA}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
        `<dc:title>${x(o.nazev)}</dc:title><dc:creator>${x(o.autor)}</dc:creator><dc:language>cs-CZ</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${kdy}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${kdy}</dcterms:modified></cp:coreProperties>` },
      ...obrazky.map((d, i) => ({ n: `word/media/obrazek${i + 1}.png`, d })),
    ]);
  }

  // ---------- list → bloky ----------
  const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const bezDvojtecky = (t) => (t || '').replace(/[\s:=]+$/, '');
  /** Popisek pole bez vysvětlivky v závorce („způsob sběru (online, papír…)“); jednotky a zkratky zůstanou. */
  const popisek = (t) => bezDvojtecky((t || '').replace(/\s*\((?!min)[^)]*[ ,…][^)]*\)/g, ''));
  const text = (v, id) => (typeof CL.stav[v].t[id] === 'string' ? CL.stav[v].t[id] : '').trim();

  /** Id, na které skočí Formular.ukaz u celého řádku (řádek s popiskem má vlastní kotvu). */
  const kotvaRadku = (b) => { const id = b.prvky.find((p) => p.id).id; return b.popisek ? `r-${id}` : id; };
  /** Jeden blok listu: { bloky, chybi: [{ id, nazev, po }] }. vynech = množina id, která už jsou jinde. */
  function zBloku(v, b, vynech = new Set()) {
    const bloky = [], chybi = [];
    const tady = (p) => p.id && !vynech.has(p.id) && CL.viditelny(v, p);
    if (!CL.viditelny(v, b)) return { bloky, chybi };
    if (b.b === 'pole' && tady(b)) {
      if (text(v, b.id)) bloky.push({ typ: 'popisek', nazev: velke(b.text), text: text(v, b.id) });
      else if (!b.volitelne) chybi.push({ id: b.id, nazev: velke(popisek(b.text)), po: !!b.po });
    } else if (b.b === 'mrizka') {
      const radky = b.radky.filter((r) => r.pole.some((p) => tady(p) && text(v, p.id)));
      if (radky.length) bloky.push({ typ: 'tabulka', hlava: ['', ...b.sloupce.map((s) => s.split(':')[0])], radky: radky.map((r) => [r.popisek, ...r.pole.map((p) => text(v, p.id))]), sirky: [2, 4, 4] });
      for (const r of b.radky) r.pole.forEach((p) => { if (tady(p) && !text(v, p.id) && !CL.nepovinny(v, p.id)) chybi.push({ id: p.id, nazev: velke(p.text) }); });
    } else if (b.b === 'radek') {
      const volby = b.prvky.filter((p) => p.b === 'check' && tady(p)), vstupy = b.prvky.filter((p) => p.b === 'vstup' && tady(p));
      const zvolene = volby.filter((p) => CL.stav[v].c.has(p.id)).map((p) => p.text), nazev = bezDvojtecky(b.popisek);
      const udaje = vstupy.filter((p) => text(v, p.id));
      if (nazev) {
        const casti = [zvolene.join(', '), ...udaje.map((p) => `${popisek(p.text)}: ${text(v, p.id)}`)].filter(Boolean);
        const najednou = casti.join('; ');
        // dlouhé údaje z jednoho řádku listu se čtou líp každý na svém řádku
        if (casti.length) bloky.push({ typ: 'popisek', nazev, text: casti.length > 1 && najednou.length > 110 ? casti.map(velke).join('\n') : najednou });
      } else {
        for (const p of udaje) bloky.push({ typ: 'popisek', nazev: velke(popisek(p.text)), text: text(v, p.id) });
        if (zvolene.length) bloky.push({ typ: 'odstavec', t: velke(zvolene.join(', ')) });
      }
      const prazdne = vstupy.filter((p) => !p.volitelne && !text(v, p.id)), bezVolby = volby.length > 1 && !zvolene.length && !b.volitelne;
      // celý prázdný řádek je jeden chybějící údaj, jinak se vypíšou jednotlivá políčka
      if (nazev && !zvolene.length && !udaje.length && (bezVolby || prazdne.length)) { if (!b.volitelne) chybi.push({ id: kotvaRadku(b), nazev }); }
      else {
        if (bezVolby) chybi.push({ id: kotvaRadku(b), nazev: nazev || volby.map((p) => popisek(p.text)).join(' / ') });
        for (const p of prazdne) chybi.push({ id: p.id, nazev: nazev ? `${nazev}: ${popisek(p.text)}` : velke(popisek(p.text)) });
      }
    }
    return { bloky, chybi };
  }

  /** Obrázek DAGu pro tisk (vysvětlivky jsou uvnitř), nebo null. */
  function dagSvg(v) {
    const r = CL.stav[v].g && window.Dag ? Dag.parse(CL.stav[v].g) : null;
    if (!r || r.chyba) return null;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.style.fontFamily = 'Arial, "Liberation Sans", Helvetica, sans-serif';
    Dag.render(svg, r.graf, 475, Math.min(260, 150 + 9 * r.graf.uzly.size));
    return { svg, alt: 'DAG: ' + r.graf.hrany.map((e) => `${e.a} ${e.op} ${e.b}`).join(', ') };
  }

  /** Část stránky (příloha k tisku) → bloky: nadpisy, odstavce, seznamy, tabulky a obrázky. */
  function zDomu(prvek) {
    const out = [];
    const cisty = (el) => el.textContent.replace(/[ \t]+/g, ' ').trim();
    const bunka = (c) => [...c.childNodes].map((n) => (n.nodeName === 'BR' ? '\n' : /^(P|DIV|LI|UL|OL)$/.test(n.nodeName) ? `\n${bunka(n)}\n` : n.textContent)).join('').trim();
    const styl = (el) => (/(^|\s)(meta|poznamka|kotva-tisk)(\s|$)/.test(el.getAttribute('class') || '') ? 'poznamka' : '');
    const useky = (el) => [...el.childNodes].map((n) => [n.textContent, n.nodeType === 1 && (/^(B|STRONG)$/.test(n.tagName) || n.classList.contains('b')) ? 'b' : n.nodeType === 1 && /^(I|EM)$/.test(n.tagName) ? 'i' : '']);
    const polozky = (ul, u, kam) => { for (const li of ul.children) {
      const t = [...li.childNodes].filter((n) => !/^(UL|OL)$/.test(n.nodeName)).map((n) => n.textContent).join('').trim();
      if (t) kam.push(u ? { t, u } : t);
      li.querySelectorAll(':scope > ul, :scope > ol').forEach((x2) => polozky(x2, 1, kam));
    } return kam; };
    (function projdi(el) {
      const tag = el.tagName.toUpperCase();
      if (el.hidden || el.classList.contains('no-print') || /^(BUTTON|INPUT|SELECT|TEXTAREA|SCRIPT|STYLE)$/.test(tag)) return;
      if (tag === 'SVG') out.push({ typ: 'obrazek', svg: el, sirkaCm: SIRKA_CM, alt: el.getAttribute('aria-label') || '' });
      else if (/^H[1-6]$/.test(tag)) out.push({ typ: 'nadpis', u: Math.min(3, +tag[1]), t: cisty(el) });
      else if (tag === 'UL' || tag === 'OL') out.push({ typ: 'seznam', cislovany: tag === 'OL', polozky: polozky(el, 0, []) });
      else if (tag === 'TABLE') {
        const radky = [...el.rows].map((r) => ({ hlava: [...r.cells].every((c) => c.tagName === 'TH'), t: [...r.cells].map(bunka) }));
        const prvni = radky.length && radky[0].hlava ? radky.shift().t : null;
        const n = Math.max(1, (prvni || []).length, ...radky.map((r) => r.t.length));
        // šířka sloupců podle nejdelšího textu, v mezích, aby úzký sloupec zůstal čitelný
        const sirky = Array.from({ length: n }, (_, i) => Math.min(40, Math.max(9, ...[prvni || [], ...radky.map((r) => r.t)].map((r) => (r[i] || '').length))));
        if (radky.length) out.push({ typ: 'tabulka', hlava: prvni, radky: radky.map((r) => r.t), sirky });
      } else if (tag === 'P' || tag === 'PRE' || ![...el.children].some((c) => !/^(SPAN|B|STRONG|I|EM|A|BR)$/.test(c.tagName))) {
        if (cisty(el)) out.push({ typ: 'odstavec', t: useky(el), styl: styl(el) });
      } else [...el.children].forEach(projdi);
    })(prvek);
    return out;
  }

  /** Celý viditelný list verze v a přílohy (stejné jako v tisku). */
  function zListu(v) {
    const st = CL.stav[v];
    const bloky = [{ typ: 'titul', t: `Metodologický checklist: ${CL.NAZEV[v].toLowerCase()}` }];
    let cislo = 0;                                   // oddíly se číslují jako na stránce: jen viditelné, Práce bez čísla
    for (const od of CL.D.listy[v].oddily.filter((o) => CL.viditelny(v, o))) {
      const prazdne = [];
      bloky.push({ typ: 'nadpis', u: 1, t: (od.id === 'prace' ? '' : `${++cislo} · `) + od.nadpis });
      let podnadpis = null;                         // napíše se, až když pod ním něco je
      const pridej = (seznam) => { if (seznam.length && podnadpis) { bloky.push(podnadpis); podnadpis = null; } bloky.push(...seznam); };
      for (const b of od.bloky) {
        if (b.b === 'podnadpis' && CL.viditelny(v, b)) podnadpis = { typ: 'nadpis', u: 2, t: b.t };
        else if (b.b === 'dag') {
          const d = CL.viditelny(v, b) && dagSvg(v);
          if (d) pridej([{ typ: 'obrazek', ...d, sirkaCm: SIRKA_CM, popis: 'DAG: co podle mě co ovlivňuje' }, ...(dagInfo[v] && dagInfo[v].tisk ? [{ typ: 'popisek', nazev: 'Kontrolovat podle DAGitty', text: dagInfo[v].tisk }] : [])]);
          else if (CL.viditelny(v, b)) prazdne.push('DAG');
        } else {
          const r = zBloku(v, b);
          pridej(r.bloky);
          prazdne.push(...r.chybi.map((y) => y.nazev));
        }
      }
      if (prazdne.length) bloky.push({ typ: 'odstavec', styl: 'poznamka', t: [['Zatím nevyplněno: ', 'b'], [prazdne.join('; '), '']] });
      const body = od.body.filter((y) => CL.viditelny(v, y));
      if (body.length) {
        bloky.push({ typ: 'nadpis', u: 2, t: od.bodyNadpis });
        bloky.push({ typ: 'zaskrtavaci', polozky: body.map((y) => ({ t: y.t, ano: st.c.has(y.id), pozn: st.f.has(y.id) ? 'k probrání' : '' })) });
      }
    }
    // přílohy skládají jednotlivé nástroje; když některá kvůli vadným datům z odkazu selže, list se uloží bez nich
    try { Tisk.obnovPrilohy(v); } catch (e) {
      console.warn('Přílohy se nepodařilo složit:', e);
      return [...bloky, { typ: 'odstavec', styl: 'poznamka', t: 'Přílohy se nepodařilo vložit.' }];
    }
    const prilohy = document.querySelector(`#tisk .verze[data-verze="${v}"] .prilohy`);
    if (prilohy && !prilohy.hidden) {
      bloky.push({ typ: 'nadpis', u: 1, t: 'Přílohy' });
      prilohy.querySelectorAll(':scope > section').forEach((s) => bloky.push(...zDomu(s)));
    }
    return bloky;
  }

  /** Jméno a název práce do záhlaví a vlastností souboru. */
  function udaje(v, co) {
    const jmeno = text(v, 'h48ld'), nazev = text(v, 'n8f9a');
    const kratce = nazev.length > 85 ? nazev.slice(0, 84).trimEnd() + '…' : nazev;
    return { autor: jmeno, nazev: [nazev, co].filter(Boolean).join(': '), zahlavi: [jmeno, kratce].filter(Boolean).join(' · ') || co, vpravo: CL.datum(CL.tedMin()) };
  }
  /** Složí a stáhne soubor; vrátí true, když se to povedlo. */
  async function stahni(v, bloky, co, nazevSouboru) {
    try {
      CL.stahni(await dokument(bloky, udaje(v, co)), CL.nazevSouboru(v, 'docx', nazevSouboru));
      CL.zprava('Soubor pro Word je ve složce pro stažené soubory.');
      return true;
    } catch (e) {
      console.error(e);
      CL.zprava('Soubor pro Word se nepodařilo vytvořit. Zkuste jiný prohlížeč, nebo Tisk a PDF.', true);
      return false;
    }
  }
  async function stahniList(v = CL.aktivni) {
    if (CL.jePrazdny(v)) { CL.zprava('List je prázdný, není co stáhnout.', true); return; }
    await stahni(v, zListu(v), 'Metodologický checklist', '');
  }

  CL.modul({
    init() {
      CL.on('dag-analyza', (v, info) => { dagInfo[v] = info; });
      const b = document.getElementById('stahnout-word');
      if (b) b.addEventListener('click', () => stahniList());
    },
  });

  return { dokument, zBloku, kotvaRadku, popisek, zDomu, zListu, dagSvg, svgNaPng, stahni, stahniList };
})();
