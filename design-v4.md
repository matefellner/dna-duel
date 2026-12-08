# DNS-párbaj v4 — bot-jellemek, új bázisbónuszok, magyar/angol, főoldali bemutató

*2026-12-08. Állapot: terv, jóváhagyásra vár. Az alapszabályok forrása `design.md` (v3), a többjátékos mód `design-multiplayer.md`; ez a dokumentum ezeket írja felül, ahol eltér.*

## Miről szól, és miért

Máté négy dolgot kért:
1. A botok legyenek nehezebbek, taktikusabbak, és legyenek **jellemeik** (nem nehézségi szintek).
2. A szemközti bázispárok bónuszai rosszul párosulnak: legyen **Céltávcső + Álca** és **Találat + Golyó** a két pár. A Golyó és a lőtáv-bónusz a meglévő fegyver- és burst-bónuszokon felül érvényesüljön.
3. A játék legyen **angolul is**, a jobb felső sarokban választható.
4. A többjátékos főoldalon legyen **animáció a játékról**.

Cél továbbra is a szórakozás: a botok ellen játszani legyen kihívás, és a stílusuk különbözzön.

## Célok

- Minden bot okosabb a mostaninál; négy jól megkülönböztethető jellem.
- Bázisbónuszok új párosítása, a betű–név egyezés megtartásával, mindkét nyelven.
- Teljes HU/EN felület mindkét módban (egyjátékos `index.html` és a React többjátékos app).
- Élő, önjáró bemutató a többjátékos főoldalon.
- A meglévő egyjátékos és többjátékos működés és tesztek nem romlanak.

## Nem célok

- Nehézségi szintek, választható bot-jellem (később jöhet).
- Más nyelvek, gépi fordítás.
- Tanuló vagy kereső (minimax, MCTS) botok.
- Hang, mobilra optimalizálás.

## Anti-célok

- A botok csalnak: rejtett információt használnak, vagy a szabálymotoron kívül döntenek.
- A botok lassítják a szervert (egy döntés legyen pár ezredmásodperc).
- „Okosabb” bot, ami mérhetően nem nyer többet a régi botnál.
- Egy jellem annyira erős, hogy szinte mindig ő nyer.
- Félig lefordított felület (vegyes nyelvű szövegek egy képernyőn).
- A bemutató terheli a szervert, vagy elvonja a figyelmet a belépés elől.

## Megkötések

- Az egyjátékos mód továbbra is egy HTML + egy klasszikus JS (`rules.js`), `file://`-ból is fut; a fordítások az `index.html`-ben élnek, a `rules.js` szövegmentes marad.
- A szabálymotor (`rules.js`) közös a szerverrel; a botok ott élnek, DOM nélkül, a véletlen a `rng`-n keresztül.
- Nincs új függőség (fordításhoz sem).
- A meglévő tesztek zöldek maradnak; ahol egy teszt a régi bázis- vagy botviselkedést rögzíti, az a régi viselkedés szándékos változása miatt frissül.

## Megközelítések

**Botok**
1. **Pontozó döntés jellemenkénti súlyokkal** — *választott.* Minden lehetséges lépés (hová menjek, onnan kire lőjek) pontszámot kap: várható sebzés, gyilkos lövés, a következő körben rám leselkedő veszély, bázis- és tárgyérték. A jellem csak a súlyokat és a kedvelt lőtávolságot adja. Gyors, jól hangolható, a jellemek természetesen különböznek.
2. Szabálylista bővítése jellemenként — elvetve: minden jellem külön elágazás-erdő, nehéz hangolni és tesztelni.
3. Keresés (minimax, MCTS) — elvetve: négy játékos és kockadobás mellett lassú és bonyolult, a szerveren minden bot-lépésnél futna.

**Nyelv**
1. **Saját kis szótár** (kulcs → HU/EN szöveg) mindkét felületen — *választott.* Nincs függőség, a szöveg mennyisége kicsi.
2. Fordítókönyvtár (pl. i18next) — elvetve: új függőség, az egyjátékos oldalon nem is használható.

**Főoldali animáció** (Máté választotta)
1. **Élő bemutató:** egy kis táblán 4 bot játszik gyorsítva, a valódi szabálymotorral és táblarajzolóval, csak a böngészőben — *választott.*
2. Kézzel rajzolt, ismétlődő jelenet — elvetve: minden szabály- vagy kinézetváltozásnál kézzel kellene frissíteni.

## 1. Bázisbónuszok

| Bázis | Magyar | Angol | Hatás |
|-|-|-|-|
| A (adenin) | Álca | Armor | a védő bónusza +1 (nehezebb eltalálni) |
| T (timin) | **Távcső** | Telescope | lőtáv +1 |
| C (citozin) | **Célzás** | Crosshair | a támadó bónusza +1 |
| G (guanin) | Golyó | Gunpowder | sebzés +1 |

- A pálya, a párok (A–T, C–G) és a színek nem változnak; a T és a C hatása cserél helyet, új névvel, hogy a kezdőbetű maradjon. A szemközti párok így **Álca + Távcső** és **Célzás + Golyó** (Máté kérése szerint: a lőtáv-bónusz a védelemmel, a találat a sebzéssel párosul).
- Halmozódás (már most is így működik, marad): lőtáv = 3 + Távcső 1 + fegyver 1 (legfeljebb 5); sebzés = (1 + Golyó 1) × 2 burst alatt (legfeljebb 4).
- Minden felirat, tooltip, tutorial-lap, README és a `design.md` bázistáblája frissül.
- **Kezdő élet (v4, menet közben kért módosítás):** a `rules.js` `MAX_HP = 5` konstanst vezet be; mindenki 5 élettel indul (volt: 4). A bot-formulák és a felületek `MAX_HP`-t használnak a hard-coded 4 helyett.

## 2. Bot-jellemek

### Minden botra érvényes alap
- **Lépés + lövés együtt:** minden elérhető mezőre (a mostani is) kiszámolja, onnan kire lőhetne, hányszor, milyen eséllyel, és a lépés árát is beszámítja.
- **Gyilkos lövés elsőbbsége:** ha egy célt ebben a körben ki tud ejteni (várható találattal és a sebzéssel), azt erősen előnyben részesíti; utána a sebesültet.
- **Veszély:** minden célmezőre becsli, a többi élő játékos a következő körében mekkora eséllyel lőhet rá (távolság, az ő lőtávjuk, várható lépésszámuk, a találati szabály); ezt a jellem kockázattűrése szerint levonja.
- **Bázis és tárgy:** a bázis bónusza és a felvehető tárgyak értéke (a jellem szerinti súllyal, az aktuális állapottól függően: élet csak sérülten ér valamit) beszámít.
- **Nem pazarol:** az ingyen lépéseket elhasználja, ha van jobb mező; nem lép, ha a helye már a legjobb.
- Csak nyilvános információt használ (amit a felületen bárki lát). A döntés determinisztikus az állapotból; döntetlennél a mostani sorrendi szabály.
- Egy döntés legfeljebb ~20 ms ezen a gépen (a 98 mezős pályán az összes távolság egyszer kiszámolható).
- Megmarad: soha nem ad olyan akciót, amit a motor elutasít; mindig véget ér a köre.

### A négy jellem

| Azonosító | Magyar | Angol | Stílus | Kedvelt bázis / tárgy |
|-|-|-|-|-|
| `sniper` | Mesterlövész | Sniper | a lőtáv szélén marad, távolról lő, közelharcot kerül | Távcső, fegyver |
| `rusher` | Rohamozó | Rusher | közel megy, sokat kockáztat, sokat lő | Golyó, burst, gyorsítás |
| `cautious` | Óvatos | Cautious | kerüli a veszélyt, sérülten visszahúzódik, gyógyul | Álca, pajzs, élet |
| `hunter` | Vadász | Hunter | a leggyengébbet üldözi és befejezi | Célzás |

- Egyjátékos módban a 3 bot a négyből három különböző jellemet kap véletlenszerűen; többjátékosban a szabad helyek ugyanígy.
- A bot neve a jellem neve az aktuális nyelven (pl. „Mesterlövész”); ha kettő azonos lenne, nem lehet — különbözőek.
- Többjátékosban egy lecsatlakozott ember helyét az **Óvatos** jellem viszi; a név marad a játékosé, „(bot)” jelzéssel.
- A jellem a játékállapotban a figura adata (`profile`), így a felületek mutatják (név, tooltip).
- A jellemet a `newGame` osztja ki a kapott `rng`-ből (determinisztikus, tesztelhető): minden kezdettől bot hely (`human: false`) kap egyet, különbözőt; az ember helyeké `null`. Lecsatlakozáskor a szerver állítja `cautious`-ra, visszatéréskor vissza `null`-ra. *(az én döntésem)*
- A bot `name` mezője semleges tartalék marad (pl. „Bot 1”, naplózáshoz); a felületek minden `human: false` figurát a jellem lefordított nevével mutatnak, a lecsatlakozott embert a saját nevével + „(bot)”. *(az én döntésem)*

### Mérés (a „kész” feltétele)
Gépi, felület nélküli szimuláció (szkript a repóban), legalább 500 meccs mindegyik összeállításban, fix magokkal:
- **1 új jellem + 3 régi bot** (a régi bot a jelenlegi `main` `rules.js`-éből töltve), jellemenként: az új bot győzelmi aránya. A véletlen szint 25%. Elvárás: minden jellem **legalább 40%**.
- **4 új jellem együtt** (a négyből bármely 3 + mind a 4 változat): győzelmi arány jellemenként. Elvárás: egyik sem **50% fölött**, egyik sem **10% alatt**.
- Átlagos meccshossz körökben és döntési idő (átlag, p95).
- Minden számot jelenteni kell, a gyengéket is; ha egy elvárás nem teljesül, a súlyokat hangolni kell, nem a mércét.

## 3. Magyar / angol

- Kapcsoló: „HU | EN” a fejléc jobb oldalán, a témaváltó mellett, mindkét felületen.
- Kezdő nyelv: a böngésző nyelve (`hu…` → magyar, minden más → angol); a választás a `localStorage`-ban (`dnaGame.lang`), közös kulcs, így a fly.io-n a `/` és a `/solo/` ugyanazt használja. A `<html lang>` követi.
- Fordul minden látható szöveg: gombok, panel, eseménynapló, tooltipek, tutorial (mind a 7 lap), bázis- és tárgynevek, bot-jellemek, hibaüzenetek, végképernyő, főoldal, várószoba, a „Te” (EN: „You”) felirat. A játékosnevek nem fordulnak.
- Váltáskor azonnal átvált, újratöltés nélkül; a napló meglévő sorai is (a napló eseményekből épül, nem kész szövegből).
- A React app táblarajzolója (`web/src/board.js`) egy fordító függvényt kap a hívótól (`createBoard(svg, { t, … })`), és nyelvváltáskor újrarajzol; az egyjátékos `index.html` a saját szótárát használja a saját rajzolókódjában. *(az én döntésem)*
- A szerver nem küld megjelenítendő szöveget: a hibáknál a `code` számít (a `msg` mező maradhat, a kliens nem használja), a botoknál a `profile` azonosító.
- README: angol fő változat + magyar (`README.hu.md`), egymásra hivatkozva.

## 4. Főoldali bemutató

- A többjátékos főoldal tetején egy kisebb tábla, amin 4 bot (a négy jellem) játszik egymás ellen, gyorsítva (akciónként ~300–400 ms), a játék megszokott animációival (lépés, lövés, kocka, tárgyfelvétel).
- Teljesen a böngészőben fut, a `rules.js`-szel és a játék táblarajzolójával; nem kapcsolódik a szerverhez.
- A meccs végén rövid szünet, aztán új meccs.
- Felirat a nyelv szerint, pl. „Négy bot játszik — lépj be, és szállj be te is.” / „Four bots are playing — join in.”
- Rejtett lapon megáll. Ha a böngészőben be van kapcsolva a mozgáscsökkentés (`prefers-reduced-motion`), csak egy álló tábla látszik.
- Nem nyomja le a belépést: a név, az „Új szoba”, a kódos belépés és a szobalista első ránézésre látszik (asztali méreten a bemutató mellett vagy fölött, kis magasságban).

## 5. Aktív szobák a főoldalon

- Máté kérése: a főoldal mutassa a futó meccseket is. A „Nyitott szobák” lista alatt egy „Folyamatban lévő meccsek” / "Games in progress" lista: a **nyilvános**, éppen játszott szobák kóddal, házigazdával, emberek számával (pl. „2 ember + 2 bot”) és a körszámmal. Élőben frissül, mint a nyitott szobák.
- Belépés vagy nézés nincs (a nézőmód továbbra sem cél); a privát szobák nem látszanak. *(az én döntésem)*
- A szerver a meglévő `lobby` üzenetben küldi (`active` lista), szöveg nélkül.

## Tesztelés

- Meglévő tesztek zöldek (a régi bázis- és botviselkedést rögzítő tesztek frissülnek az új szabályra).
- Új motortesztek: T lőtáv +1, C találat +1; a jellemek kiosztása (különbözők, egyjátékos 3, többjátékos szabad helyek, lecsatlakozott → `cautious`); a bot soha nem ad elutasított akciót, és mindig véget ér a köre (sok véletlen állapotból); gyilkos lövés elsőbbsége egy összeállított helyzetben; a mesterlövész a lőtáv szélét, a rohamozó a közelséget választja egy összeállított helyzetben.
- A mérés szkriptje és eredménye (szöveges összefoglaló a repóban).
- Böngészőben: mindkét nyelv mindkét felületen, mindkét témában; a bemutató fut, rejtett lapon megáll; többjátékos két füllel vegyes nyelvvel.

## Az építőre bízva

- A pontozás pontos képlete és a súlyok (a mérés dönti el, jók-e).
- A szótárak szerkezete, kulcsnevek.
- A bemutató pontos mérete, elrendezése, sebessége.
- Az angol szövegek megfogalmazása (természetes, rövid, a magyarral azonos tartalom).
