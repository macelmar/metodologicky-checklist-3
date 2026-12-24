# Metodologický checklist 3

Webový protokol výzkumu pro bakalářské a diplomové práce v psychologii: od výzkumné otázky po interpretaci výsledků.
Stránka upozorní na místa, kde plán nesedí, a vedoucí do listu píšou komentáře.

**Stránka:** https://macelmar.github.io/metodologicky-checklist-3/

Starší verze zůstávají beze změny: https://macelmar.github.io/metodologicky-checklist-2/ a https://macelmar.github.io/metodologicky-checklist/.
Odkazy na listy z obou jdou otevřít i tady: stačí v odkazu vyměnit adresu před znakem `#`. S verzí 2 má stránka společné úložiště, listy
rozpracované v jednom prohlížeči jsou proto vidět v obou. Rozpracovaný list z první verze stránka nabídne převzít, jde to i později v nabídce Listy a soubory.

## Jak to funguje

Stránka je statická, bez serveru a bez účtů. Celý vyplněný list je v odkazu za znakem `#` (tuto část prohlížeč na server neposílá)
a v úložišti prohlížeče. Cookies ani měření návštěvnosti stránka nepoužívá. Do úložiště ukládá až po potvrzení oznámení v úvodním
okně a uložené listy smaže „Smazat data z tohoto prohlížeče“. Adresa s celým listem zůstává v historii prohlížeče. Ven odchází jen
DOI na api.crossref.org, a to když si člověk u měřicího nástroje nebo v tabulce studií nechá načíst citaci.

- Tři verze listu: kvantitativní, kvalitativní a přehledová. Oddíly k experimentu, validaci nástroje a dalším designům se objeví,
  až se design v listu označí.
- Jedna otázka po druhé, zbytek oddílu pod Podrobnostmi. Vypadat to může jako Mapa (karty na ploše), Cesta (krajina), nebo Etapy (barevné
  části); vzhled se vybírá v úvodním okně a v nabídce Více. Klasický režim ukáže celý list najednou.
- V jednom prohlížeči může být listů víc. Stránka ukládá starší verze, umí krok zpět a dvě verze téhož listu sloučí po polích.
- Kontrola listu, komentáře a návrhy znění, příklady z ukázky vyplněného listu u polí.
- Nástroje: DAG v editoru DAGitty a průvodce, který pomáhá DAG doplnit, měřicí nástroje s citací z DOI, kalkulačka síly testu a
  simulace z DAGu, výběr testu, předregistrace, zápis výsledků, scénář a přehled rozhovorů, cesta od úryvku k tématu, tematická
  mapa, rešerše, tabulka studií, diagramy toku, harmonogram, deník výzkumu.
- Výstupy: přehled listu, podklady pro kapitolu Metoda, příprava konzultace, Word, tisk a PDF.

Odkaz `?ukazka` (také `?ukazka=q`, `k`, `p`) otevře ukázku vyplněného listu, `?verze=kvanti`, `kvali` nebo `prehled` rovnou danou verzi,
`?vzhled=mapa`, `cesta` nebo `etapy` daný vzhled.

## Soubory

- `index.html`, `style.css`, `nastroje.css`, `tisk.css`: stránka a vzhled.
- `app.js`: stav listu, odkaz, ukládání, starší verze, slučování. `formular.js`: formulář. `navigace.js`: rejstřík a rozvržení.
  `tabule.js`, `otazky.js`, `otazky_data.js`: otázky po jedné; `pohled_mapa.js`, `pohled_cesta.js`, `pohled_etapy.js`: tři vzhledy. `pruvodce.js`: přepínání režimů a Podrobnosti. `komentare.js`: komentáře. `kontrola.js`: kontrola listu. `tisk.js`: tisk. `uvod.js`: úvodní okno.
- `nastroje.js`: rám nástrojů; každý nástroj má vlastní soubor.
- `list_data.js`, `nastroje.css`: generované soubory, ručně se needitují.
- `dagitty/`: editor DAGitty 3.1; běží v odděleném rámu (sandbox), podrobnosti v `dagitty/ZDROJ.txt`.

## Zdroje

DAG se kreslí v editoru DAGitty 3.1 (Johannes Textor, Benito van der Zander), https://github.com/jtextor/dagitty,
licence GNU GPL verze 2 nebo pozdější.

Textor, J., van der Zander, B., Gilthorpe, M. S., Liśkiewicz, M., & Ellison, G. T. H. (2016). Robust causal inference
using directed acyclic graphs: The R package ‘dagitty’. *International Journal of Epidemiology, 45*(6), 1887–1894.
https://doi.org/10.1093/ije/dyw341

Champely, S. (2020). *pwr: Basic functions for power analysis* (R package version 1.3-0).
https://doi.org/10.32614/CRAN.package.pwr

Další zdroje jsou na stránce v okně „O stránce“ a u jednotlivých nástrojů.

## Autor a licence

Autor: Mgr. Martin Máčel. GNU General Public License verze 2 nebo pozdější, plné znění v souboru `LICENSE`.
