# DNS-párbaj — terv

*Munkacím. 2026-12-08. Állapot: terv, jóváhagyásra vár.*

## Miről szól, és miért

Böngészős, körökre osztott lövöldözős játék, egyedül játszható gépi ellenfelek ellen. A pálya egy DNS-szakasz szerkezeti képlete (a kiinduló kép: a klasszikus 4 bázispáros ábra, két antiparallel szál, cukor–foszfát gerinc, A–T / C–G párok hidrogénkötésekkel).

Cél: **szórakozás**. A DNS hangulat és pálya, nem tananyag. A játék magja a **lövöldözés**: helyezkedés, távolság, mozgás vagy lövés közti döntés. A Bang-féle műfajból a lövöldözés-érzés jön át, semmi más.

## Célok

- Egyedül játszható, 1 ember + 3 bot, mindenki mindenki ellen, utolsó álló nyer.
- A kockadobás adta akciók elköltése (lépés vagy lövés) legyen érdekes döntés minden körben.
- A pálya zónái (gerinc, bázisszobák, foszfátok) eltérő taktikát adjanak.
- Egy fájl duplakattintással megnyitva fusson.

## Nem célok (v1)

- Online vagy egy gépen többjátékos mód (később jöhet; ezért a szabálymotor különálló).
- Rejtett szerepek, karakterek, kártyák.
- Biológiai pontosság a szabályokban.
- Hang, mentés, nehézségi szintek, mobilra optimalizálás.

## Anti-célok (akkor is kudarc, ha technikailag működik)

- Szerver, telepítés vagy build lépés kell az indításhoz.
- A botok köre követhetetlen: a játékos nem látja, ki hova lépett és kire lőtt.
- Tananyag-érzés: a biológia szabályokat kényszerít a játékra a móka rovására.
- A Bang nevei, lapjai, grafikája megjelenik. Csak a műfaj közös.

## Megkötések

- Egy HTML-fájl + legfeljebb egy mellé tett klasszikus `<script src>` JS-fájl, ami `file://`-ból is betölt (ES modul nem, az `file://`-on nem megy). Nincs külső függőség, nincs CDN.
- Látható Auto / Világos / Sötét téma-kapcsoló (Máté minden HTML-oldalnál ezt kéri).
- Magyar nyelvű felület.

## Megközelítések

1. **Sima JS + SVG, egy fájl** — *választott.* Körökre osztott, kattintós táblajáték: az SVG minden atomja/szobája natívan kattintható, és pontosan úgy rajzolható, mint a kép. Nincs függőség, nincs build.
2. Játékmotor (Phaser, canvas) — elvetve: valós idejű animációra való, itt csak függőség és tanulnivaló.
3. React / build lépéses keretrendszer — elvetve: egy oldalnyi állapothoz fölösleges, és a build miatt nem nyílik meg duplakattintással.

A szabálymotor (állapot, lépés, lövés, bónuszok, botok) a rajzolástól külön, tiszta függvényekként, hogy tesztelhető legyen és egy későbbi online mód újrahasznosíthassa.

## A pálya

### Felépítés
A pálya egy gráf: **mezők** (csúcsok) és **kötések** (élek). Minden kötés 1 lépés.

Egy nukleotid gerince, a képet követve:
- **Foszfát:** a P atom 4 oxigénnel. Kettő hídoxigén (összeköti a szomszédos cukrokkal), kettő kilógó (O⁻ és =O) — ezek **zsákutca-mezők**. A szál 5' végén a P-nek három kilógó oxigénje van.
- **Cukor (ötszög):** 5 gyűrűatom — a gyűrű-O és 4 szénatom (felirat nélküli sarkok) — plusz a gyűrűn kívüli CH₂ szén, ami a foszfát hídoxigénjéhez köt. Minden csúcs mező, felirat nélküli is.
- A cukor egyik szene (C1') köti a bázist; egy másik (C3') a következő foszfáthoz vezető hídoxigént, a 3' végen az OH-t (zsákutca).

### Bázisszobák
- Minden bázis (8 db) **egyetlen mező**, nem atomokra bontva.
- Kötései: a saját cukrának C1' szene, és a párja (a hidrogénkötések együtt egyetlen kötés).
- Átkelés szálról szálra csak bázispáron át: C1' → bázis → párbázis → túloldali C1' = 3 lépés.

### Sorrendből generálva
A pályát egy bázissorrend írja le (v1: bal szál felülről `ACTG`, a jobb a komplementere, antiparallel — mint a képen). A rajzoló és a gráf ebből épül, így más sorrend vagy hosszabb szakasz új pálya, külön munka nélkül. (A v1 csak ezt a 4 párost használja; véletlen pálya nem cél, de ne legyen kizárva.)

### Kinézet
A képet követi: színes bázisok (A zöld, T lila, G kék, C piros), narancs cukorötszögek, sárga foszfátok, atomfeliratok. A hidrogénkötések pontozott vonallal.

### Kezdőpontok
*(v2)* A játékosok foszfáton (P) kezdenek: soronként váltakozva, szálanként kettő — `L0.P`, `L{n/2}.P`, `R0.P`, `R{n/2}.P` (a v1 pályán az 1. és 3. sor bal, a 2. és 4. sor jobb oldalán). Ki melyiken kezd, véletlenszerű.

## Szabályok

### Kör
- Sorrend: játékos, majd a 3 bot, rögzített sorrendben.
- Kör elején 1 kockadobás (k6) = ennyi akció. Ami megmarad, elvész.
- **Lépés:** 1 akció kötésenként.
- **Lövés:** 2 akció.
- Lépés és lövés szabadon keverhető egy körön belül (pl. lép 1, lő, lép 2 — 5 akció).
- A kör bármikor befejezhető. Ha minden elérhető mező foglalt, lőni és kört zárni akkor is lehet.
- Nincs visszavonás. A misklikk ellen: ráhúzáskor látszik az út és az ára, lövésnél a távolság és az esély. *(az én döntésem)*

### Lövés
- Távolság = legrövidebb út kötésekben (gráftávolság). Más figurák nem takarnak.
- Alap lőtáv: 3. Növeli: Távcső bázis +1, fegyver +1.
- Találati szabály: k6 dobás + támadó bónusz **>** távolság + védő bónusz. A 6-os mindig talál, ha lőtávon belül van a cél. *(a 6-os szabály az én döntésem: lőtávon belül ne legyen lehetetlen lövés)*
- Sebzés: 1 (Golyó bázisról 2; burst alatt duplázva). Kezdő élet: 5 (v4-től). 0 életnél kiesik.

### Bázisbónuszok (csak amíg a figura a bázison áll)
| Bázis | Név | Hatás |
|-|-|-|
| A (adenin) | Álca | a védő bónusza +1 (nehezebb eltalálni) |
| T (timin) | Távcső | lőtáv +1 |
| C (citozin) | Célzás | a támadó bónusza +1 |
| G (guanin) | Golyó | sebzés +1 |

### Tárgyak a foszfátok oxigénjein *(v2)*
- Tárgyhelyek: minden foszfát két szélső (kilógó) oxigénje — `OP1`, `OP2` — összesen 16 hely. A szálvégi harmadik oxigén (`OP3`) nem tárgyhely.
- Induláskor mindegyiken van tárgy; a típus helyhez kötött, véletlen elosztás: 4 **+1 élet**, 3 **fegyver**, 3 **burst**, 3 **gyorsítás**, 3 **pajzs**. *(v3)*
- Felvétel: amikor a figura a mezőre lép, ingyen. A felvett tárgy **4 kör** múlva újratermelődik ugyanott, ugyanolyan típussal. Egy kör = minden élő játékos egyszer sorra került. Amíg nincs ott tárgy, az oxigénen visszaszámláló jelzi, hány kör van még hátra.
- +1 élet: legfeljebb a kezdő 5-ig. Teli élettel nem veszi fel, a tárgy marad.
- Fegyver: +1 lőtáv. Egyszerre egy; ha már van, nem veszi fel, a tárgy marad.
- **Burst** *(v3)*: +3 töltet, legfeljebb 9-ig halmozható. Minden lövés (a mellé ment is) elhasznál egyet, és amíg van töltet, a lövés dupla sebzést ad (a Golyó bónusszal együtt: 2×2 = 4). 9 töltetnél nem veszi fel.
- **Gyorsítás** *(v3)*: +1 ingyen lépés körönként, 5 saját körön át (a felvétel köre az első). Halmozható: minden felvett gyorsítás külön számol, a körönkénti ingyen lépés = az aktív gyorsítások száma. Csak lépésre, lövésre nem; ami a kör végéig megmarad, elvész. Mindig felvehető.
- **Pajzs** *(v3)*: a következő találatot teljesen elnyeli (sebzés 0), majd megsemmisül; a mellé ment lövés nem fogyasztja. Ára: amíg nálad van, a kördobásod 1-gyel kevesebb akciót ad (de legalább 1). Egyszerre egy; ha már van, nem veszi fel. Ha a pajzs a saját körödben semmisül meg, a már kidobott akciók nem változnak.
- **Kijelzés** *(v3)*: minden játékosnál látszik (oldalsó panel + kis jelvények a figurán), mennyi bónusza van: fegyver, burst-töltet, aktív gyorsítások (és hátralévő körök), pajzs.

### Figurák *(v2)*
A figurák legyenek jól láthatók: nagyobbak, mint az atomok, vastag, kontrasztos (sötét + világos dupla) körvonallal, egymástól jól elütő színekkel, mindkét témában.

### Mezők foglaltsága
Egy mezőn egy figura. Foglalt mezőn át lehet haladni, de megállni nem. *(az én döntésem: így egy figura nem tudja végleg elzárni a bázispár-hidat)*

### Vége
Az nyer, aki utolsóként áll. Ha a játékos kiesik, a végzetes lövés animációja után azonnal vereség-képernyő; a bot aktuális körének maradéka és a többi bot köre nem fut le. Új játék gomb.

## Botok

Egy szint, egyszerű szabályok. A bot minden egyes akciója (lépés vagy lövés) után újra lefut a teljes döntés a maradék akciókkal, így két lövés között közelebb is léphet. *(az én döntésem)*
1. Ha a jelenlegi akciókból (lépéssel együtt) elérhető olyan állás, ahonnan lőhet: a legnagyobb találati esélyű célra lő (döntetlennél a kevesebb életűre). Ha több lövésre is futja, többször lő.
2. Ha nem: a legközelebbi ellenfél felé lép, útba ejtve egy bázist vagy tárgyat, ha nem kerül sokkal többe.

A bot lépései és lövései egyenként, látható késleltetéssel jelenjenek meg (mozgó figura, lövés vonala, dobás eredménye), és bekerüljenek az eseménynaplóba.

## Felület

- Középen a pálya (SVG). Oldalt: játékosok élete, fegyvere, aktuális akciók, eseménynapló, „Kör vége” gomb, téma-kapcsoló.
- A játékos körében: a dobás után kiemelve az elérhető mezők; mezőre kattintás = odalépés (legrövidebb úton, a megfelelő akcióért).
- Ellenfélre kattintás = lövés, ha lőtávon belül van és van 2 akció. Ráhúzáskor mutassa a távolságot és a találati esélyt.

## Tesztelés

A szabálymotor fusson Node-ban is (pl. `if (typeof module !== 'undefined') module.exports = …`), és legyen hozzá egy kis assert-alapú tesztszkript: gráftávolság egy bázispáron át, találati szabály a bónuszokkal, tárgyfelvétel, foglalt mező.

## Az építőre bízva

- A pontos koordináták és az elrendezés (a képhez hasonlítson, sorrendből számolva).
- Ikonok, animációk, színárnyalatok a fenti színeken belül.
- A bot „nem kerül sokkal többe” küszöbe és a késleltetés hossza.
- Fájlnevek a `experiments/dna_game/` mappán belül.
